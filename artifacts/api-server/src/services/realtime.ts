import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, type WebSocket } from "ws";
import type { UserRow } from "@workspace/db";
import { logger } from "../lib/logger";
import { AREA_ROLES, SESSION_COOKIE, demoUserFor, userFromToken, type Area } from "./auth";
import { getMode } from "./settings";

/**
 * Realtime channel: one WebSocket per browser tab at /api/realtime.
 *
 * Auth uses the same session cookie as REST (or ?token= for mobile). In test
 * mode an anonymous socket runs as the demo persona of the requested area,
 * mirroring requireArea(). Each socket joins:
 *   - user:<id>  — events for that person (e.g. their emergency status)
 *   - org:<id>   — events for everyone at that organization (emergency offers)
 *
 * Events are hints: clients refetch over REST on receipt and also poll as a
 * fallback, so a dropped socket never loses information. Delivery is
 * in-process; running several API replicas would need a shared bus
 * (e.g. Postgres LISTEN/NOTIFY).
 */
export const REALTIME_PATH = "/api/realtime";

export type RealtimeEvent = { type: string; [k: string]: unknown };

const channels = new Map<string, Set<WebSocket>>();

function join(channel: string, ws: WebSocket) {
  let set = channels.get(channel);
  if (!set) channels.set(channel, (set = new Set()));
  set.add(ws);
}

function leaveAll(ws: WebSocket) {
  for (const [name, set] of channels) {
    set.delete(ws);
    if (!set.size) channels.delete(name);
  }
}

export function publish(channel: string, event: RealtimeEvent) {
  const set = channels.get(channel);
  if (!set?.size) return 0;
  const data = JSON.stringify({ ...event, at: new Date().toISOString() });
  for (const ws of set) if (ws.readyState === ws.OPEN) ws.send(data);
  return set.size;
}

export const toOrg = (orgId: number, event: RealtimeEvent) => publish(`org:${orgId}`, event);
export const toUser = (userId: number, event: RealtimeEvent) => publish(`user:${userId}`, event);

function cookieValue(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

export async function authenticateUpgrade(req: IncomingMessage, url: URL): Promise<UserRow | null> {
  const token = url.searchParams.get("token") ?? cookieValue(req.headers.cookie, SESSION_COOKIE);
  const area = (url.searchParams.get("area") ?? "patient") as Area;
  const { user } = await userFromToken(token);
  const allowed = AREA_ROLES[area] ?? AREA_ROLES.patient;
  if (user && allowed.includes(user.role)) return user;
  if ((await getMode()) === "test") return demoUserFor(area in AREA_ROLES ? area : "patient");
  return user;
}

export function attachRealtime(server: Server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== REALTIME_PATH) return;
    authenticateUpgrade(req, url)
      .then((user) => {
        if (!user) {
          socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
          socket.destroy();
          return;
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
          join(`user:${user.id}`, ws);
          if (user.organizationId) join(`org:${user.organizationId}`, ws);
          (ws as WebSocket & { alive?: boolean }).alive = true;
          ws.on("pong", () => ((ws as WebSocket & { alive?: boolean }).alive = true));
          ws.on("close", () => leaveAll(ws));
          ws.on("error", () => leaveAll(ws));
          ws.on("message", (raw) => {
            if (raw.toString() === "ping") ws.send(JSON.stringify({ type: "pong" }));
          });
          ws.send(JSON.stringify({ type: "hello", userId: user.id, organizationId: user.organizationId ?? null }));
        });
      })
      .catch((err) => {
        logger.warn({ err: String(err) }, "Realtime auth failed");
        socket.destroy();
      });
  });

  // Drop dead connections so channels don't leak.
  const timer = setInterval(() => {
    for (const ws of wss.clients) {
      const w = ws as WebSocket & { alive?: boolean };
      if (w.alive === false) {
        w.terminate();
        continue;
      }
      w.alive = false;
      w.ping();
    }
  }, 25_000);
  timer.unref();
  logger.info({ path: REALTIME_PATH }, "Realtime channel ready");
}

import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer } from "ws";
import { logger } from "../../lib/logger";
import { authenticateUpgrade } from "../../services/realtime";
import { CallSession } from "./session";

/** Live voice call socket: /api/ai/voice/call (session cookie, patients only). */
export const VOICE_CALL_PATH = "/api/ai/voice/call";

export function attachVoiceCalls(server: Server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });

  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== VOICE_CALL_PATH) return;
    url.searchParams.set("area", "patient");
    authenticateUpgrade(req, url)
      .then((user) => {
        if (!user || user.role !== "patient") {
          socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
          socket.destroy();
          return;
        }
        const raw = Number(url.searchParams.get("conversationId"));
        const conversationId = Number.isInteger(raw) && raw > 0 ? raw : null;
        wss.handleUpgrade(req, socket, head, (ws) => {
          const session = new CallSession(ws, user, { conversationId });
          session.start().catch((err) => {
            logger.error({ err: String(err) }, "Voice call failed to start");
            try {
              ws.send(JSON.stringify({ type: "error", code: "connect_failed", message: "Couldn't start the call." }));
            } catch {
              /* socket gone */
            }
            void session.end("start failed", "error");
          });
        });
      })
      .catch((err) => {
        logger.warn({ err: String(err) }, "Voice call auth failed");
        socket.destroy();
      });
  });
  logger.info({ path: VOICE_CALL_PATH }, "Voice call channel ready");
}

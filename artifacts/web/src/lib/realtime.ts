"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Realtime events from the API (/api/realtime websocket).
 *
 * Events are hints ("something changed, refetch"). Callers should also keep a
 * slow REST poll as a fallback, because proxies or networks can drop
 * websockets. The socket reconnects with backoff.
 */
export type RealtimeEvent = { type: string; emergencyId?: number; offerId?: number; appointmentId?: number; callId?: number; phase?: string; status?: string };

export function useRealtime(area: "patient" | "org", onEvent: (e: RealtimeEvent) => void, enabled = true) {
  const [connected, setConnected] = useState(false);
  const handler = useRef(onEvent);
  handler.current = onEvent;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    let ws: WebSocket | null = null;
    let stopped = false;
    let attempt = 0;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let ping: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      try {
        ws = new WebSocket(`${proto}//${window.location.host}/api/realtime?area=${area}`);
      } catch {
        schedule();
        return;
      }
      ws.onopen = () => {
        attempt = 0;
        setConnected(true);
        ping = setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send("ping"), 30_000);
      };
      ws.onmessage = (m) => {
        try {
          const data = JSON.parse(String(m.data)) as RealtimeEvent;
          if (data.type !== "hello" && data.type !== "pong") handler.current(data);
        } catch {
          /* ignore malformed frames */
        }
      };
      ws.onclose = () => {
        setConnected(false);
        if (ping) clearInterval(ping);
        schedule();
      };
      ws.onerror = () => ws?.close();
    };
    const schedule = () => {
      if (stopped) return;
      attempt += 1;
      retry = setTimeout(connect, Math.min(15_000, 1000 * 2 ** Math.min(attempt, 4)));
    };
    connect();
    return () => {
      stopped = true;
      if (retry) clearTimeout(retry);
      if (ping) clearInterval(ping);
      ws?.close();
    };
  }, [area, enabled]);

  return { connected };
}

/** One-shot browser geolocation with a short timeout; resolves null when unavailable or denied. */
export function getPosition(timeoutMs = 4000): Promise<{ latitude: number; longitude: number } | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), timeoutMs + 500);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        clearTimeout(t);
        resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude });
      },
      () => {
        clearTimeout(t);
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 120_000 },
    );
  });
}

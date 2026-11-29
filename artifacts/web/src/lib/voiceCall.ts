"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentAction, Appointment, HospitalCard, TriageResult } from "@workspace/api-client-react";
import { MicStream, PcmPlayer } from "./callAudio";

/**
 * Live voice call with the PulseLine agent over /api/ai/voice/call.
 * Binary frames are audio (16 kHz up, 24 kHz down); text frames are events.
 */
export type CallStatus = "idle" | "connecting" | "live" | "ended" | "failed";
export type AgentState = "listening" | "thinking" | "speaking";

export type CallCard =
  | { kind: "action"; action: AgentAction }
  | { kind: "hospitals"; hospitals: HospitalCard[]; locationSource: string }
  | { kind: "appointment"; appointment: Appointment }
  | { kind: "triage"; triage: TriageResult }
  | { kind: "emergency"; emergencyId: number; status: string; hospitalsContacted: number };

export type CallItem =
  | { id: string; type: "line"; role: "user" | "assistant"; text: string; screen?: boolean }
  | { id: string; type: "card"; card: CallCard };

type ServerEvent =
  | { type: "ready"; conversationId: number; model: string; voice: string; keyMissing: string[] }
  | { type: "state"; state: AgentState }
  | { type: "user_speaking" }
  | { type: "agent_audio_done" }
  | { type: "transcript"; role: "user" | "assistant"; content: string; injected?: boolean; behavior?: string }
  | { type: "tool"; id: string; name: string; label: string; status: "running" | "done" | "error" }
  | { type: "card"; card: CallCard }
  | { type: "notice"; message: string }
  | { type: "error"; code: string; message: string }
  | { type: "ended"; reason: string; conversationId: number | null; runId: number | null; seconds: number }
  | { type: "pong" };

let seq = 0;
const nid = () => `i${++seq}`;

export function useVoiceCall(opts: { onEmergency?: (emergencyId: number) => void; onEnded?: (conversationId: number | null) => void } = {}) {
  const [status, setStatus] = useState<CallStatus>("idle");
  const [agentState, setAgentStateRaw] = useState<AgentState>("listening");
  const stateRef = useRef<AgentState>("listening");
  const setAgentState = (st: AgentState) => {
    stateRef.current = st;
    setAgentStateRaw(st);
  };
  const [items, setItems] = useState<CallItem[]>([]);
  const [tool, setTool] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [model, setModel] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const micLevel = useRef(0);
  const convRef = useRef<number | null>(null);

  const ws = useRef<WebSocket | null>(null);
  const mic = useRef<MicStream | null>(null);
  const player = useRef<PcmPlayer | null>(null);
  const audioDone = useRef(true);
  const dropAudio = useRef(false);
  /** Bumped by end/unmount so a start() still awaiting permission gives up instead of opening the mic. */
  const attempt = useRef(0);
  const pendingMic = useRef<MicStream | null>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const statusRef = useRef<CallStatus>("idle");
  const setS = (s: CallStatus) => {
    statusRef.current = s;
    setStatus(s);
  };

  const teardown = useCallback(() => {
    mic.current?.stop();
    mic.current = null;
    pendingMic.current?.stop();
    pendingMic.current = null;
    player.current?.close();
    player.current = null;
    const sock = ws.current;
    ws.current = null;
    if (sock && sock.readyState <= WebSocket.OPEN) {
      try {
        sock.close(1000);
      } catch {
        /* ignore */
      }
    }
    setTool(null);
    micLevel.current = 0;
  }, []);

  useEffect(
    () => () => {
      attempt.current += 1;
      teardown();
    },
    [teardown],
  );

  const addLine = (role: "user" | "assistant", text: string, screen?: boolean) =>
    setItems((prev) => {
      const last = prev[prev.length - 1];
      // Agent sentences stream in pieces: keep them in one bubble until the patient speaks.
      if (role === "assistant" && last?.type === "line" && last.role === "assistant") {
        return [...prev.slice(0, -1), { ...last, text: `${last.text} ${text}` }];
      }
      return [...prev, { id: nid(), type: "line", role, text, screen }];
    });

  const addCard = (card: CallCard) =>
    setItems((prev) => {
      if (card.kind === "action") {
        const i = prev.findIndex((x) => x.type === "card" && x.card.kind === "action" && x.card.action.id === card.action.id);
        if (i >= 0) return prev.map((x, j) => (j === i ? { ...x, card } : x));
      }
      return [...prev, { id: nid(), type: "card", card }];
    });

  const onEvent = (ev: ServerEvent) => {
    switch (ev.type) {
      case "ready":
        setS("live");
        setStartedAt(Date.now());
        setConversationId(ev.conversationId);
        convRef.current = ev.conversationId;
        setModel(ev.model);
        setAgentState("speaking");
        break;
      case "state":
        if (ev.state === "thinking") dropAudio.current = false;
        setAgentState(ev.state);
        if (ev.state === "speaking") audioDone.current = false;
        break;
      case "user_speaking":
        // Barge-in: stop now and ignore audio still in flight from the abandoned reply.
        dropAudio.current = true;
        player.current?.interrupt();
        setAgentState("listening");
        break;
      case "agent_audio_done":
        audioDone.current = true;
        if (!player.current?.playing) setAgentState("listening");
        break;
      case "transcript":
        if (ev.behavior && ev.behavior !== "default") break;
        addLine(ev.role, ev.content, ev.injected);
        break;
      case "tool":
        setTool(ev.status === "running" ? ev.label : null);
        break;
      case "card":
        addCard(ev.card);
        if (ev.card.kind === "emergency") optsRef.current.onEmergency?.(ev.card.emergencyId);
        break;
      case "notice":
        setNotice(ev.message);
        setTimeout(() => setNotice(null), 5000);
        break;
      case "error":
        setError({ code: ev.code, message: ev.message });
        break;
      case "ended":
        if (ev.conversationId) {
          setConversationId(ev.conversationId);
          convRef.current = ev.conversationId;
        }
        break;
      default:
        break;
    }
  };

  const start = useCallback(
    async (continueConversationId?: number | null) => {
      if (statusRef.current === "connecting" || statusRef.current === "live") return;
      teardown();
      const my = ++attempt.current;
      const cancelled = () => attempt.current !== my;
      setError(null);
      setNotice(null);
      setItems([]);
      setMuted(false);
      dropAudio.current = false;
      setConversationId(continueConversationId ?? null);
      convRef.current = continueConversationId ?? null;
      setS("connecting");

      // Audio output must be created inside the tap for iOS/Safari.
      const out = new PcmPlayer();
      player.current = out;
      out.onDrained = () => {
        if (audioDone.current) setAgentState("listening");
      };
      try {
        await out.unlock();
      } catch {
        /* resumes on first audio */
      }
      if (cancelled()) {
        out.close();
        return;
      }

      const m = new MicStream(
        (pcm) => {
          if (ws.current?.readyState === WebSocket.OPEN && statusRef.current === "live") ws.current.send(pcm);
        },
        (lvl) => {
          micLevel.current = lvl;
        },
      );
      pendingMic.current = m;
      try {
        await m.start();
      } catch {
        if (pendingMic.current === m) pendingMic.current = null;
        if (cancelled()) return;
        teardown();
        setError({ code: "mic_blocked", message: "Microphone access was blocked. Allow it in your browser settings, or switch to typing." });
        setS("failed");
        return;
      }
      if (pendingMic.current === m) pendingMic.current = null;
      // Hung up (or left the page) while the permission prompt was open.
      if (cancelled()) {
        m.stop();
        return;
      }
      mic.current = m;

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const qs = continueConversationId ? `?conversationId=${continueConversationId}` : "";
      const sock = new WebSocket(`${proto}//${window.location.host}/api/ai/voice/call${qs}`);
      sock.binaryType = "arraybuffer";
      ws.current = sock;
      let gotReady = false;
      sock.onmessage = (e) => {
        if (typeof e.data !== "string") {
          if (dropAudio.current) return;
          player.current?.push(e.data as ArrayBuffer);
          // Deepgram doesn't always announce speech; audio arriving is the reliable signal.
          if (stateRef.current !== "speaking") {
            audioDone.current = false;
            setAgentState("speaking");
          }
          return;
        }
        let ev: ServerEvent;
        try {
          ev = JSON.parse(e.data) as ServerEvent;
        } catch {
          return;
        }
        if (ev.type === "ready") gotReady = true;
        onEvent(ev);
      };
      sock.onclose = () => {
        if (ws.current !== sock) return;
        teardown();
        if (!gotReady) {
          setError((prev) => prev ?? { code: "connect_failed", message: "Couldn't connect the call." });
          setS("failed");
        } else {
          setS("ended");
        }
        optsRef.current.onEnded?.(convRef.current);
      };
      sock.onerror = () => undefined;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [teardown],
  );

  const end = useCallback(() => {
    attempt.current += 1;
    const sock = ws.current;
    if (sock?.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ type: "end" }));
    // Give the server a moment to save the call, then hang up locally regardless.
    mic.current?.stop();
    mic.current = null;
    pendingMic.current?.stop();
    pendingMic.current = null;
    player.current?.interrupt();
    setTimeout(() => {
      if (ws.current === sock) {
        teardown();
        setS("ended");
        optsRef.current.onEnded?.(convRef.current);
      }
    }, 1500);
  }, [teardown]);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const next = !m;
      if (mic.current) mic.current.muted = next;
      return next;
    });
  }, []);

  /** Tell the agent the patient tapped Approve / Not now on a card. */
  const actionDecided = useCallback((action: AgentAction) => {
    addCard({ kind: "action", action });
    const sock = ws.current;
    if (sock?.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ type: "action_decided", actionId: action.id }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Read every animation frame by the orb (kept out of React state on purpose). */
  const levels = useCallback(() => ({ mic: micLevel.current, out: player.current?.outputLevel() ?? 0, playing: !!player.current?.playing }), []);

  return { status, agentState, items, tool, muted, error, notice, conversationId, model, startedAt, start, end, toggleMute, actionDecided, levels };
}

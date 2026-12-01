/**
 * Live voice call with the PulseLine agent, the same as the website's call:
 * audio streams both ways, you can talk over it, and it shows cards (hospitals,
 * bookings, approvals, SOS) as the agent works.
 *
 * The audio runs in a hidden page (components/call/CallEngine); this hook keeps
 * the call state for the screen.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useSharedValue, withTiming } from 'react-native-reanimated';
import { requestRecordingPermissionsAsync, setAudioModeAsync } from 'expo-audio';
import type { AgentAction } from '@workspace/api-client-react';
import type { AgentState, CallCard, CallEngineHandle, CallStatus, EngineCommand, EngineMessage } from '@/components/call/types';
import { getToken } from '@/lib/session';

export type CallItem =
  | { id: string; type: 'line'; role: 'user' | 'assistant'; text: string }
  | { id: string; type: 'card'; card: CallCard };

let seq = 0;
const nid = () => `c${Date.now()}-${++seq}`;

export function useLiveCall(opts: { onEmergency?: (emergencyId: number) => void; onEnded?: (conversationId: number | null) => void } = {}) {
  const engine = useRef<CallEngineHandle>(null);
  const loaded = useRef(false);
  const queued = useRef<EngineCommand | null>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const [status, setStatusState] = useState<CallStatus>('idle');
  const statusRef = useRef<CallStatus>('idle');
  const setStatus = (s: CallStatus) => {
    statusRef.current = s;
    setStatusState(s);
  };
  const [agentState, setAgentState] = useState<AgentState>('listening');
  const [items, setItems] = useState<CallItem[]>([]);
  const [tool, setTool] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [keyMissing, setKeyMissing] = useState<string[]>([]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const convRef = useRef<number | null>(null);
  const [conversationId, setConversationIdState] = useState<number | null>(null);
  const setConversationId = (id: number | null) => {
    convRef.current = id;
    setConversationIdState(id);
  };

  // 0..1 loudness of you (mic) and of the agent (out), for the avatar halo.
  const micLevel = useSharedValue(0);
  const outLevel = useSharedValue(0);

  const send = (c: EngineCommand) => {
    if (loaded.current) engine.current?.send(c);
    else if (c.cmd === 'start') queued.current = c;
  };

  const addLine = (role: 'user' | 'assistant', text: string) =>
    setItems((prev) => {
      const last = prev[prev.length - 1];
      // The agent's sentences arrive in pieces: keep them in one bubble until you speak.
      if (role === 'assistant' && last?.type === 'line' && last.role === 'assistant') {
        return [...prev.slice(0, -1), { ...last, text: `${last.text} ${text}` }];
      }
      return [...prev, { id: nid(), type: 'line', role, text }];
    });

  const addCard = (card: CallCard) =>
    setItems((prev) => {
      if (card.kind === 'action') {
        const i = prev.findIndex((x) => x.type === 'card' && x.card.kind === 'action' && x.card.action.id === card.action.id);
        if (i >= 0) return prev.map((x, j) => (j === i ? { ...x, card } : x));
      }
      return [...prev, { id: nid(), type: 'card', card }];
    });

  const finish = (s: 'ended' | 'failed') => {
    setStatus(s);
    setTool(null);
    micLevel.value = withTiming(0);
    outLevel.value = withTiming(0);
    if (Platform.OS !== 'web') setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
    optsRef.current.onEnded?.(convRef.current);
  };

  const onMessage = useCallback((m: EngineMessage) => {
    switch (m.type) {
      case 'loaded':
        loaded.current = true;
        if (queued.current) {
          engine.current?.send(queued.current);
          queued.current = null;
        }
        break;
      case 'status':
        if (m.status === 'live') {
          setStatus('live');
          setStartedAt(Date.now());
          if (m.conversationId) setConversationId(m.conversationId);
        } else if (m.status === 'connecting') {
          setStatus('connecting');
        } else if (m.status === 'failed') {
          setError((prev) => prev ?? { code: m.code ?? 'failed', message: m.message ?? "Couldn't connect the call." });
          finish('failed');
        } else if (m.status === 'ended' && statusRef.current !== 'idle') {
          finish('ended');
        }
        break;
      case 'agent':
        setAgentState(m.state);
        break;
      case 'level':
        micLevel.value = withTiming(m.mic, { duration: 90 });
        outLevel.value = withTiming(m.out, { duration: 90 });
        break;
      case 'event': {
        const ev = m.ev;
        switch (ev.type) {
          case 'ready':
            setConversationId(ev.conversationId);
            setKeyMissing(ev.keyMissing ?? []);
            break;
          case 'transcript':
            if (ev.behavior && ev.behavior !== 'default') break;
            addLine(ev.role, ev.content);
            break;
          case 'tool':
            setTool(ev.status === 'running' ? ev.label : null);
            break;
          case 'card':
            addCard(ev.card);
            if (ev.card.kind === 'emergency') optsRef.current.onEmergency?.(ev.card.emergencyId);
            break;
          case 'notice':
            setNotice(ev.message);
            setTimeout(() => setNotice(null), 5000);
            break;
          case 'error':
            setError({ code: ev.code, message: ev.message });
            break;
          case 'ended':
            if (ev.conversationId) setConversationId(ev.conversationId);
            break;
          default:
            break;
        }
        break;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = useCallback(async (continueConversationId?: number | null) => {
    if (statusRef.current === 'connecting' || statusRef.current === 'live') return;
    setError(null);
    setNotice(null);
    setItems([]);
    setTool(null);
    setMuted(false);
    setKeyMissing([]);
    setStartedAt(null);
    setAgentState('listening');
    setConversationId(continueConversationId ?? null);
    setStatus('connecting');

    if (Platform.OS !== 'web') {
      const perm = await requestRecordingPermissionsAsync().catch(() => null);
      if (!perm?.granted) {
        setError({ code: 'mic_blocked', message: 'Microphone access is off. Allow it for Expo Go in Settings, then call again.' });
        setStatus('failed');
        return;
      }
      // Speaker (not the earpiece), and still audible on silent mode.
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, shouldRouteThroughEarpiece: false }).catch(() => undefined);
    }
    send({ cmd: 'start', token: getToken() ?? '', conversationId: continueConversationId ?? null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const end = useCallback(() => {
    queued.current = null;
    if (statusRef.current === 'connecting' && !loaded.current) {
      finish('ended');
      return;
    }
    send({ cmd: 'end' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((was) => {
      const next = !was;
      send({ cmd: 'mute', muted: next });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Tell the agent you tapped Approve / Not now on a card. */
  const actionDecided = useCallback((action: AgentAction) => {
    addCard({ kind: 'action', action });
    send({ cmd: 'decided', actionId: action.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Leaving the screen hangs up.
  useEffect(
    () => () => {
      if (statusRef.current === 'live' || statusRef.current === 'connecting') engine.current?.send({ cmd: 'end' });
      if (Platform.OS !== 'web') setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
    },
    [],
  );

  return {
    engine,
    onMessage,
    status,
    agentState,
    items,
    tool,
    muted,
    error,
    notice,
    keyMissing,
    startedAt,
    conversationId,
    micLevel,
    outLevel,
    start,
    end,
    toggleMute,
    actionDecided,
  };
}

export type LiveCall = ReturnType<typeof useLiveCall>;

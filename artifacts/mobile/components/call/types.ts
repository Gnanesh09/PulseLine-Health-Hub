/**
 * Messages between the app and the hidden call page (served by the API at
 * /api/ai/voice/engine). The page runs the microphone, the live call socket
 * and the speaker; the app only draws the call screen.
 */
import type { AgentAction, Appointment, HospitalCard, TriageResult } from '@workspace/api-client-react';

export type CallStatus = 'idle' | 'connecting' | 'live' | 'ended' | 'failed';
export type AgentState = 'listening' | 'thinking' | 'speaking';

export type CallCard =
  | { kind: 'action'; action: AgentAction }
  | { kind: 'hospitals'; hospitals: HospitalCard[]; locationSource: string }
  | { kind: 'appointment'; appointment: Appointment }
  | { kind: 'triage'; triage: TriageResult }
  | { kind: 'emergency'; emergencyId: number; status: string; hospitalsContacted: number };

export type ServerEvent =
  | { type: 'ready'; conversationId: number; model: string; voice: string; keyMissing: string[] }
  | { type: 'state'; state: AgentState }
  | { type: 'user_speaking' }
  | { type: 'agent_audio_done' }
  | { type: 'transcript'; role: 'user' | 'assistant'; content: string; injected?: boolean; behavior?: string }
  | { type: 'tool'; id: string; name: string; label: string; status: 'running' | 'done' | 'error' }
  | { type: 'card'; card: CallCard }
  | { type: 'notice'; message: string }
  | { type: 'error'; code: string; message: string }
  | { type: 'ended'; reason: string; conversationId: number | null; runId: number | null; seconds: number }
  | { type: 'pong' };

export type EngineMessage =
  | { type: 'loaded' }
  | { type: 'status'; status: CallStatus; code?: string; message?: string; conversationId?: number }
  | { type: 'agent'; state: AgentState }
  | { type: 'event'; ev: ServerEvent }
  | { type: 'level'; mic: number; out: number };

export type EngineCommand =
  | { cmd: 'start'; token: string; conversationId?: number | null }
  | { cmd: 'end' }
  | { cmd: 'mute'; muted: boolean }
  | { cmd: 'decided'; actionId: number };

export type CallEngineHandle = { send: (c: EngineCommand) => void };
export type CallEngineProps = { onMessage: (m: EngineMessage) => void };

export const ENGINE_PATH = '/api/ai/voice/engine';

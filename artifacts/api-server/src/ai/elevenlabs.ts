import { env } from "../config/env";
import { logger } from "../lib/logger";
import { KeyMissingError } from "./groq";

/**
 * ElevenLabs client for all in-app voice.
 *
 * - Scribe v2 Realtime (WebSocket) listens on live calls; its VAD commit ends a turn.
 * - Scribe v2 (batch) transcribes recorded voice notes.
 * - Flash v2.5 (multilingual, low latency) speaks English, Hindi, Hinglish and
 *   Tamil; Eleven v3 speaks the other Indian languages (see ttsModelFor in
 *   language.ts). Streamed as raw PCM on calls and as MP3 for voice-note replies.
 */
/** Overridable only so the mocked-provider check script can stand in for ElevenLabs. */
const API = (process.env.ELEVENLABS_BASE_URL ?? "https://api.elevenlabs.io").replace(/\/+$/, "");
export const SCRIBE_REALTIME_MODEL = "scribe_v2_realtime";
export const SCRIBE_BATCH_MODEL = "scribe_v2";
export const TTS_MODEL = "eleven_flash_v2_5";
export type TtsModel = "eleven_flash_v2_5" | "eleven_v3";

/**
 * Voices tried in order. Anika is a multilingual Indian voice (the same one
 * the phone calls use); Sarah is a stock voice every account can use, kept as
 * a fallback for plans that can't use shared-library voices over the API.
 */
const VOICES = [
  { id: "jUjRbhZWoMK4aDciW36V", name: "Anika" },
  { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah" },
];
let voiceIndex = 0;

export class ElevenLabsError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function requireKey(): string {
  if (!env.elevenlabsApiKey) throw new KeyMissingError("ELEVENLABS_API_KEY");
  return env.elevenlabsApiKey;
}

function voiceList(): { id: string; name: string }[] {
  if (env.elevenlabsVoiceId) return [{ id: env.elevenlabsVoiceId, name: env.elevenlabsVoiceId }];
  return VOICES.slice(voiceIndex);
}

/** Name of the voice that is currently speaking (for traces and the call's ready event). */
export function currentVoiceName(): string {
  return voiceList()[0]?.name ?? "default";
}

// ------------------------------------------------------------------ speech-to-text
/**
 * `languageHint`: Scribe's realtime language detection leans towards Hindi for
 * languages that sound close to it (Gujarati, Punjabi, Odia...), and writes them
 * in Devanagari. A hint fixes that and still transcribes English and Hindi as spoken.
 */
export function scribeRealtimeUrl(sampleRate: number, languageHint?: string | null): string {
  const q = new URLSearchParams({
    model_id: SCRIBE_REALTIME_MODEL,
    audio_format: `pcm_${sampleRate}`,
    commit_strategy: "vad",
    // A turn ends after this much silence. Short enough to feel live, long enough not to cut people off mid-thought.
    vad_silence_threshold_secs: "0.7",
    include_language_detection: "true",
    ...(languageHint ? { language_code: languageHint } : {}),
  });
  return `${API.replace(/^http/, "ws")}/v1/speech-to-text/realtime?${q.toString()}`;
}

export async function transcribeFile(audio: Buffer, mimeType: string): Promise<{ text: string; languageCode: string | null }> {
  const key = requireKey();
  const form = new FormData();
  form.append("model_id", SCRIBE_BATCH_MODEL);
  form.append("tag_audio_events", "false");
  const ext = mimeType.includes("wav") ? "wav" : mimeType.includes("mp4") || mimeType.includes("m4a") ? "m4a" : mimeType.includes("mpeg") ? "mp3" : mimeType.includes("ogg") ? "ogg" : "webm";
  form.append("file", new Blob([new Uint8Array(audio)], { type: mimeType || "audio/webm" }), `voice.${ext}`);
  const res = await fetch(`${API}/v1/speech-to-text`, {
    method: "POST",
    headers: { "xi-api-key": key },
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new ElevenLabsError(res.status, `ElevenLabs speech-to-text failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { text?: string; language_code?: string | null };
  return { text: (data.text ?? "").trim(), languageCode: data.language_code ?? null };
}

// ------------------------------------------------------------------ text-to-speech
export type TtsFormat = "pcm_24000" | "pcm_16000" | "mp3_44100_128";

/** Strip markdown and symbols that would be read aloud. */
export function speakable(text: string): string {
  return text
    .replace(/[*_#`>|]/g, "")
    .replace(/\[(.*?)\]\((.*?)\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2400);
}

/**
 * Start a streamed synthesis. Resolves once ElevenLabs has accepted the
 * request (headers received); the caller reads `body` chunk by chunk.
 * A voice this account can't use is skipped for the rest of the process.
 */
export async function ttsStream(text: string, format: TtsFormat, signal?: AbortSignal, model: TtsModel = TTS_MODEL): Promise<ReadableStream<Uint8Array>> {
  const key = requireKey();
  const voices = voiceList();
  let last: ElevenLabsError | null = null;
  for (const voice of voices) {
    const timeout = AbortSignal.timeout(30_000);
    const res = await fetch(`${API}/v1/text-to-speech/${voice.id}/stream?output_format=${format}`, {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: format.startsWith("pcm") ? "application/octet-stream" : "audio/mpeg" },
      body: JSON.stringify({
        text,
        model_id: model,
        voice_settings: { stability: 0.5, similarity_boost: 0.75, speed: 1.0 },
      }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (res.ok && res.body) return res.body;
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    last = new ElevenLabsError(res.status, `ElevenLabs text-to-speech failed (${res.status}): ${detail}`);
    // Bad key, out of credit, or rate limited: another voice won't help.
    if (res.status === 401 || res.status === 429 || /quota|credits/i.test(detail)) throw last;
    if (!env.elevenlabsVoiceId && VOICES[voiceIndex]?.id === voice.id && voiceIndex < VOICES.length - 1) {
      logger.warn({ voice: voice.name, status: res.status }, "ElevenLabs voice unavailable; using the next voice");
      voiceIndex += 1;
    }
  }
  throw last ?? new ElevenLabsError(500, "ElevenLabs text-to-speech failed");
}

export async function ttsBuffer(text: string, format: TtsFormat, model: TtsModel = TTS_MODEL): Promise<Buffer> {
  const body = await ttsStream(text, format, undefined, model);
  const chunks: Buffer[] = [];
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

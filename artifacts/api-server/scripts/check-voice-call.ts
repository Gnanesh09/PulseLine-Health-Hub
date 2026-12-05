/**
 * End-to-end check of the live voice call pipeline with a mocked ElevenLabs
 * (fake Scribe realtime socket + fake streaming TTS) and the real Groq agent,
 * tools and database. Needs GROQ_API_KEY; ElevenLabs is never contacted.
 *
 * Covers: Hindi and English calls (greeting, reply language, tool use, audio
 * frames back), barge-in stopping audio mid-reply, one traced run per call,
 * and the voice-note helpers (batch speech-to-text, text-to-speech).
 * Rows it creates (conversations, runs) are deleted at the end.
 *
 * Run: pnpm --filter @workspace/api-server run check:voice
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocket, WebSocketServer } from "ws";
import { aiRunsTable, conversationsTable, db, usersTable } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";
import { env } from "../src/config/env";
import { CallSession } from "../src/ai/voiceAgent/session";
import { speak, transcribe } from "../src/ai/voice";
import { detectLanguage } from "../src/ai/language";

const MOCK_PORT = Number(new URL(process.env.ELEVENLABS_BASE_URL ?? "http://127.0.0.1:18765").port);
if (!env.groqApiKey) {
  console.log("SKIP: GROQ_API_KEY is not set");
  process.exit(0);
}

let failures = 0;
const check = (name: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? ` · ${extra}` : ""}`);
  if (!ok) failures++;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DEVANAGARI = /[\u0900-\u097F]/;

// ------------------------------------------------------------------ mock ElevenLabs
const ttsTexts: string[] = [];
/** Utterances the fake Scribe "hears" once enough mic audio has arrived. */
const scribeQueue: { text: string; lang: string; partialOnly?: boolean; commitOnly?: boolean }[] = [];
let audioChunks = 0;
let badChunks = 0;
let scribeSocket: WebSocket | null = null;

const mock = http.createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = Buffer.concat(chunks);
  if (req.headers["xi-api-key"] !== "mock") {
    res.writeHead(401).end("bad key");
    return;
  }
  if (req.url?.startsWith("/v1/text-to-speech/")) {
    const { text } = JSON.parse(body.toString()) as { text: string };
    ttsTexts.push(text);
    const pcm = req.url.includes("pcm_24000");
    res.writeHead(200, { "Content-Type": pcm ? "application/octet-stream" : "audio/mpeg" });
    // Stream ~1.5 s in odd-sized chunks (so sample carry-over is exercised), slow enough to barge in on.
    for (let i = 0; i < 6 && !res.destroyed; i++) {
      res.write(Buffer.alloc(4801, i));
      await sleep(250);
    }
    res.end();
    return;
  }
  if (req.url === "/v1/speech-to-text" && req.method === "POST") {
    const hindi = body.includes(Buffer.from("hindi-note"));
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(hindi ? { text: "मुझे सिर दर्द है", language_code: "hin" } : { text: "I have a headache", language_code: "eng" }));
    return;
  }
  res.writeHead(404).end();
});
const scribe = new WebSocketServer({ noServer: true });
mock.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url ?? "", "http://x");
  const okUrl =
    url.pathname === "/v1/speech-to-text/realtime" &&
    url.searchParams.get("model_id") === "scribe_v2_realtime" &&
    url.searchParams.get("audio_format") === "pcm_16000" &&
    url.searchParams.get("commit_strategy") === "vad";
  if (req.headers["xi-api-key"] !== "mock" || !okUrl) {
    socket.destroy();
    return;
  }
  scribe.handleUpgrade(req, socket, head, (ws) => {
    scribeSocket = ws;
    ws.send(JSON.stringify({ message_type: "session_started", session_id: "mock", config: {} }));
    let sinceLast = 0;
    ws.on("message", (data) => {
      const msg = JSON.parse(data.toString()) as { message_type: string; audio_base_64: string; sample_rate: number };
      if (msg.message_type !== "input_audio_chunk") return;
      const pcm = Buffer.from(msg.audio_base_64, "base64");
      if (msg.sample_rate !== 16000 || pcm.length % 2) badChunks++;
      audioChunks++;
      sinceLast++;
      // About 0.8 s of speech, then the VAD commits.
      if (sinceLast < 8 || !scribeQueue.length) return;
      sinceLast = 0;
      const u = scribeQueue.shift()!;
      if (!u.commitOnly) ws.send(JSON.stringify({ message_type: "partial_transcript", text: u.text.split(" ").slice(0, 2).join(" ") }));
      if (u.partialOnly) return;
      ws.send(JSON.stringify({ message_type: "committed_transcript", text: u.text }));
      ws.send(JSON.stringify({ message_type: "committed_transcript_with_timestamps", text: u.text, language_code: u.lang, words: [] }));
    });
  });
});
await new Promise<void>((r) => mock.listen(MOCK_PORT, "127.0.0.1", r));

// ------------------------------------------------------------------ fake app server (like /api/ai/voice/call)
const appWss = new WebSocketServer({ port: 0, host: "127.0.0.1" });
let callUserId = 0;
appWss.on("connection", async (ws) => {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, callUserId));
  void new CallSession(ws, user!, { conversationId: null }).start();
});
await new Promise<void>((r) => appWss.once("listening", () => r()));
const appPort = (appWss.address() as AddressInfo).port;

// ------------------------------------------------------------------ fake browser
type Event = Record<string, unknown> & { type: string };
class FakeBrowser {
  ws: WebSocket;
  events: { at: number; e: Event }[] = [];
  audio: { at: number; bytes: number }[] = [];
  private mic: ReturnType<typeof setInterval> | null = null;
  constructor() {
    this.ws = new WebSocket(`ws://127.0.0.1:${appPort}`);
    this.ws.on("message", (data, isBinary) => {
      if (isBinary) this.audio.push({ at: Date.now(), bytes: (data as Buffer).length });
      else this.events.push({ at: Date.now(), e: JSON.parse(data.toString()) as Event });
    });
  }
  async waitFor(pred: (e: Event) => boolean, ms: number, after = 0): Promise<{ at: number; e: Event } | null> {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      const hit = this.events.find((x) => x.at >= after && pred(x.e));
      if (hit) return hit;
      await sleep(50);
    }
    return null;
  }
  /** Stream a 220 Hz tone as the "mic": 100 ms frames of 16 kHz 16-bit PCM. */
  startMic() {
    let t = 0;
    this.mic = setInterval(() => {
      const buf = Buffer.alloc(3200);
      for (let i = 0; i < 1600; i++, t++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * t) / 16000) * 6000), i * 2);
      if (this.ws.readyState === WebSocket.OPEN) this.ws.send(buf);
    }, 100);
  }
  stopMic() {
    if (this.mic) clearInterval(this.mic);
  }
}

const conversations: number[] = [];
const runs: number[] = [];

async function runCall(label: string, userId: number, utterance: string, sttLang: string, expectHindi: boolean) {
  callUserId = userId;
  const b = new FakeBrowser();
  const ready = await b.waitFor((e) => e.type === "ready", 15_000);
  check(`${label}: call connects`, !!ready, ready ? `voice ${String(ready.e.voice)} · model ${String(ready.e.model)}` : "no ready event");
  if (!ready) return;
  if (typeof ready.e.conversationId === "number") conversations.push(ready.e.conversationId);

  const greet = await b.waitFor((e) => e.type === "agent_audio_done", 10_000);
  const greetText = b.events.find((x) => x.e.type === "transcript" && x.e.role === "assistant")?.e.content as string | undefined;
  check(`${label}: greeting spoken`, !!greet && b.audio.length > 0, greetText);
  check(`${label}: greeting in profile language`, expectHindi ? DEVANAGARI.test(greetText ?? "") : !DEVANAGARI.test(greetText ?? ""));
  check(`${label}: audio frames are whole 16-bit samples`, b.audio.every((a) => a.bytes % 2 === 0));

  // Patient asks something that needs a tool.
  const before = b.audio.length;
  scribeQueue.push({ text: utterance, lang: sttLang });
  b.startMic();
  const heard = await b.waitFor((e) => e.type === "transcript" && e.role === "user", 10_000);
  check(`${label}: speech committed as a turn`, !!heard, heard?.e.content as string);
  const tool = await b.waitFor((e) => e.type === "tool" && e.status === "done", 25_000);
  check(`${label}: agent used a tool`, !!tool, tool ? String(tool.e.name) : JSON.stringify(b.events.filter((x) => x.at >= (heard?.at ?? 0)).map((x) => x.e).slice(0, 6)).slice(0, 400));
  const speaking = await b.waitFor((e) => e.type === "state" && e.state === "speaking", 25_000, heard?.at ?? 0);
  const done = await b.waitFor((e) => e.type === "agent_audio_done", 25_000, speaking?.at ?? Date.now());
  const answer = b.events.filter((x) => x.at >= (heard?.at ?? 0) && x.e.type === "transcript" && x.e.role === "assistant").map((x) => String(x.e.content)).join(" ");
  check(`${label}: reply spoken with audio`, !!done && b.audio.length > before, answer.slice(0, 160));
  check(`${label}: reply in ${expectHindi ? "Hindi" : "English"}`, expectHindi ? DEVANAGARI.test(answer) : !DEVANAGARI.test(answer) && /[a-z]{3}/i.test(answer));
  if (heard && speaking) console.log(`     commit -> first audio ${((speaking.at - heard.at) / 1000).toFixed(2)}s (Groq + tool; mock TTS is instant)`);

  await sleep(8_000); // pace Groq turns
  // Barge-in: ask for something longer, then talk over the reply.
  scribeQueue.push({ text: expectHindi ? "मुझे अपनी अगली दवा के बारे में बताइए" : "Tell me about my next medicine dose", lang: sttLang });
  const firstAudio = await b.waitFor((e) => e.type === "state" && e.state === "speaking", 25_000, done?.at ?? Date.now());
  if (firstAudio) {
    scribeQueue.push({ text: expectHindi ? "रुकिए एक मिनट" : "wait a second please", lang: sttLang, partialOnly: true });
    const spoke = await b.waitFor((e) => e.type === "user_speaking", 5_000, firstAudio.at);
    await sleep(300);
    const cut = b.audio.length;
    await sleep(1_200);
    check(`${label}: barge-in stops agent audio`, !!spoke && b.audio.length === cut, `${b.audio.length - cut} frames after barge-in`);
  } else {
    check(`${label}: barge-in stops agent audio`, false, `second reply never started ${recent(b)}`);
  }
  b.stopMic();

  b.ws.send(JSON.stringify({ type: "end" }));
  const ended = await b.waitFor((e) => e.type === "ended", 10_000);
  const runId = ended?.e.runId as number | undefined;
  if (runId) runs.push(runId);
  const [run] = runId ? await db.select().from(aiRunsTable).where(eq(aiRunsTable.id, runId)) : [];
  check(`${label}: one traced run (voice_call_agent)`, run?.agent === "voice_call_agent", run ? `run ${run.id} · ${run.status}` : "no run");
  b.ws.close();
}

const recent = (b: FakeBrowser) => JSON.stringify(b.events.slice(-8).map((x) => ({ ...x.e, content: String(x.e.content ?? "").slice(0, 60) })));

/** Ask one question in an open call; returns the agent's full reply once it has gone quiet. */
async function ask(b: FakeBrowser, text: string, lang: string): Promise<string> {
  // Free-tier Groq: each voice turn is ~2.5k tokens of an 8k-a-minute budget, so pace turns.
  await sleep(8_000);
  const t0 = Date.now();
  scribeQueue.push({ text, lang });
  const heard = await b.waitFor((e) => e.type === "transcript" && e.role === "user" && e.content === text, 10_000, t0);
  if (!heard) return "";
  await b.waitFor((e) => e.type === "agent_audio_done", 30_000, heard.at);
  // A tool turn can speak a short "let me check" first; wait until the agent has gone quiet.
  let last = 0;
  while (b.events.length !== last) {
    last = b.events.length;
    await sleep(1_500);
  }
  return b.events.filter((x) => x.at >= heard.at && x.e.type === "transcript" && x.e.role === "assistant").map((x) => String(x.e.content)).join(" ");
}

/** One call that switches Hindi -> English -> Hindi, then is interrupted with a one-word Hindi "stop". */
async function runSwitchCall() {
  callUserId = 2;
  const b = new FakeBrowser();
  const ready = await b.waitFor((e) => e.type === "ready", 15_000);
  if (typeof ready?.e.conversationId === "number") conversations.push(ready.e.conversationId);
  await b.waitFor((e) => e.type === "agent_audio_done", 10_000);
  b.startMic();
  const r1 = await ask(b, "मुझे आज सुबह से सिर में दर्द है", "hin");
  check("switch: Hindi turn answered in Hindi", DEVANAGARI.test(r1), r1.slice(0, 120));
  const r2 = await ask(b, "Which medicines am I taking right now?", "eng");
  check("switch: English turn after Hindi answered in English", !!r2 && !DEVANAGARI.test(r2), r2.slice(0, DEVANAGARI.test(r2) ? 600 : 120));
  const r3 = await ask(b, "मेरी अगली दवा कब लेनी है?", "hin");
  check("switch: back to Hindi answered in Hindi", DEVANAGARI.test(r3), r3.slice(0, 120));

  await sleep(8_000); // pace Groq turns
  // "रुको" (vowel signs are combining marks) as a partial while the agent talks.
  scribeQueue.push({ text: "Tell me about my medicines and my schedule for today", lang: "eng" });
  const talking = await b.waitFor((e) => e.type === "state" && e.state === "speaking", 30_000, Date.now());
  if (talking) {
    scribeQueue.push({ text: "रुको", lang: "hin", partialOnly: true });
    const spoke = await b.waitFor((e) => e.type === "user_speaking", 5_000, talking.at);
    await sleep(300);
    const cut = b.audio.length;
    await sleep(1_200);
    check('interrupt: partial "रुको" stops agent audio', !!spoke && b.audio.length === cut, `${b.audio.length - cut} frames after`);
  } else check('interrupt: partial "रुको" stops agent audio', false, `reply never started ${recent(b)}`);

  // A short word that commits with no partial at all still tells the browser to stop playback.
  await sleep(1_000);
  await sleep(8_000); // pace Groq turns
  scribeQueue.push({ text: "What is my blood pressure medicine called?", lang: "eng" });
  const talking2 = await b.waitFor((e) => e.type === "state" && e.state === "speaking", 30_000, Date.now());
  if (talking2) {
    scribeQueue.push({ text: "रुको", lang: "hin", commitOnly: true });
    const spoke = await b.waitFor((e) => e.type === "user_speaking", 5_000, talking2.at);
    const heard = await b.waitFor((e) => e.type === "transcript" && e.role === "user" && e.content === "रुको", 5_000, talking2.at);
    check('interrupt: commit-only "रुको" stops playback', !!spoke && !!heard && spoke.at <= heard.at);
  } else check('interrupt: commit-only "रुको" stops playback', false, "reply never started");
  b.stopMic();
  b.ws.send(JSON.stringify({ type: "end" }));
  const ended = await b.waitFor((e) => e.type === "ended", 10_000);
  if (typeof ended?.e.runId === "number") runs.push(ended.e.runId);
  b.ws.close();
}

try {
  await runSwitchCall();
  // Free-tier Groq allows only so many tokens a minute; let the bucket refill between calls.
  await sleep(30_000);
  await runCall("Hindi", 2, "मेरी दवाइयाँ कौन कौन सी हैं?", "hin", true);
  await sleep(30_000);
  await runCall("English", 3, "Which medicines am I taking right now?", "eng", false);
  check("mic audio reached Scribe as 16 kHz base64 PCM", audioChunks > 0 && badChunks === 0, `${audioChunks} chunks`);

  // Voice notes / step-by-step call: batch speech-to-text and text-to-speech.
  const hi = await transcribe(Buffer.concat([Buffer.from("RIFF"), Buffer.from("hindi-note")]), "audio/wav");
  check("voice note: Hindi transcribed with language", hi.text === "मुझे सिर दर्द है" && hi.languageCode === "hin");
  const mp3 = await speak("नमस्ते, आप कैसे हैं?");
  check("voice note: reply spoken as MP3", mp3.mime === "audio/mpeg" && mp3.audioBase64.length > 0 && ttsTexts.includes("नमस्ते, आप कैसे हैं?"));

  // Per-turn language detection, including romanised Hinglish.
  const cases: [string, string | null, string][] = [
    ["mujhe kal subah 8 baje dawai ka reminder chahiye", "eng", "hinglish"],
    ["मुझे बुखार है", null, "hi"],
    ["I have had a fever since yesterday", "eng", "en"],
    // A Hindi code from speech-to-text must not turn a clear English sentence into Hinglish.
    ["Which medicines am I taking right now", "hin", "en"],
    ["haan theek", "hin", "hinglish"],
  ];
  for (const [text, code, want] of cases) {
    const got = detectLanguage(text, { sttCode: code, fallback: "en" });
    check(`language: "${text}" -> ${want}`, got === want, got);
  }
} finally {
  if (conversations.length) await db.delete(conversationsTable).where(inArray(conversationsTable.id, conversations));
  if (runs.length) await db.delete(aiRunsTable).where(inArray(aiRunsTable.id, runs));
  scribeSocket?.terminate();
  appWss.close();
  mock.close();
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll voice checks passed");
process.exit(failures ? 1 : 0);

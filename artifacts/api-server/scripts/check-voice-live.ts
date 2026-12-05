/**
 * Live check against the real ElevenLabs and Groq services: speaks a Hindi and
 * an English request with ElevenLabs TTS (16 kHz PCM), streams it as the "mic"
 * into the running API's live call (/api/ai/voice/call), and checks that the
 * request is heard, a tool runs, and the reply comes back as audio in the
 * same language. Needs ELEVENLABS_API_KEY and GROQ_API_KEY on the API, and the
 * API workflow running (test mode, for the demo-persona test login).
 *
 * Run: pnpm --filter @workspace/api-server run check:voice:live
 */
import { WebSocket } from "ws";

const BASE = process.env.PULSELINE_CHECK_URL ?? "http://localhost:80";
const KEY = process.env.ELEVENLABS_API_KEY;
if (!KEY) {
  console.log("SKIP: ELEVENLABS_API_KEY is not set");
  process.exit(0);
}
let failures = 0;
const check = (name: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? ` · ${extra}` : ""}`);
  if (!ok) failures++;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DEVANAGARI = /[\u0900-\u097F]/;

async function speech(text: string): Promise<Buffer> {
  const res = await fetch("https://api.elevenlabs.io/v1/text-to-speech/EXAVITQu4vr4xnSDxMaL?output_format=pcm_16000", {
    method: "POST",
    headers: { "xi-api-key": KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({ text, model_id: "eleven_flash_v2_5" }),
  });
  if (!res.ok) throw new Error(`TTS ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return Buffer.from(await res.arrayBuffer());
}

async function call(label: string, userId: number, request: string, hindi: boolean) {
  const pcm = await speech(request);
  const login = (await (await fetch(`${BASE}/api/auth/test-login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId }) })).json()) as { token: string };
  const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/api/ai/voice/call`, { headers: { authorization: `Bearer ${login.token}` } });
  const events: Record<string, unknown>[] = [];
  let audioBytes = 0;
  ws.on("message", (d, bin) => (bin ? (audioBytes += (d as Buffer).length) : events.push(JSON.parse(d.toString()))));
  const waitFor = async (pred: (e: Record<string, unknown>) => boolean, ms: number) => {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      if (events.some(pred)) return true;
      await sleep(50);
    }
    return false;
  };
  const silence = Buffer.alloc(3200);
  const stream = async (buf: Buffer) => {
    for (let i = 0; i < buf.length; i += 3200) {
      ws.send(buf.subarray(i, Math.min(i + 3200, buf.length)));
      await sleep(100);
    }
  };

  check(`${label}: connected`, await waitFor((e) => e.type === "ready", 15_000), String(events.find((e) => e.type === "error")?.message ?? ""));
  await waitFor((e) => e.type === "agent_audio_done", 15_000);
  const sentAt = Date.now();
  await stream(Buffer.concat([pcm, ...Array(15).fill(silence)]));
  const heard = await waitFor((e) => e.type === "transcript" && e.role === "user", 10_000);
  const userLine = String(events.find((e) => e.type === "transcript" && e.role === "user")?.content ?? "");
  check(`${label}: heard the request`, heard, userLine);
  const replied = await waitFor((e) => e.type === "agent_audio_done" && events.indexOf(e) > events.findIndex((x) => x.role === "user"), 30_000);
  const reply = events.filter((e) => e.type === "transcript" && e.role === "assistant").map((e) => String(e.content)).slice(1).join(" ");
  check(`${label}: tool used`, events.some((e) => e.type === "tool" && e.status === "done"), String(events.find((e) => e.type === "tool")?.name ?? ""));
  check(`${label}: reply spoken`, replied && audioBytes > 0, reply.slice(0, 160));
  check(`${label}: reply in ${hindi ? "Hindi" : "English"}`, hindi ? DEVANAGARI.test(reply) : !DEVANAGARI.test(reply));
  console.log(`     request sent -> reply done in ${((Date.now() - sentAt) / 1000).toFixed(1)}s`);
  ws.send(JSON.stringify({ type: "end" }));
  check(`${label}: ended with a traced run`, await waitFor((e) => e.type === "ended" && typeof e.runId === "number", 10_000));
  ws.close();
}

await call("Hindi", 2, "मेरी दवाइयाँ कौन कौन सी हैं?", true);
await call("English", 3, "Which medicines am I taking right now?", false);
console.log(failures ? `\n${failures} check(s) failed` : "\nLive voice checks passed");
process.exit(failures ? 1 : 0);

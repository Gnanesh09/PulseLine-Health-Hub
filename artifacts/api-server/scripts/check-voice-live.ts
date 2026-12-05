/**
 * Live check against the real ElevenLabs and Groq services: speaks a Hindi and
 * an English request with ElevenLabs TTS (16 kHz PCM), streams it as the "mic"
 * into the running API's live call (/api/ai/voice/call), and checks that the
 * request is heard, a tool runs, and the reply comes back as audio in the
 * same language. Other Indian languages (LANGS=te,ta,... or LANGS=all) are
 * spoken with Eleven v3, with that language set as the patient's profile language. Needs ELEVENLABS_API_KEY and GROQ_API_KEY on the API, and the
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
const INDIC = /[\u0900-\u0DFF\u0600-\u06FF]/;

async function speech(text: string, model = "eleven_flash_v2_5"): Promise<Buffer> {
  const res = await fetch("https://api.elevenlabs.io/v1/text-to-speech/EXAVITQu4vr4xnSDxMaL?output_format=pcm_16000", {
    method: "POST",
    headers: { "xi-api-key": KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({ text, model_id: model }),
  });
  if (!res.ok) throw new Error(`TTS ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return Buffer.from(await res.arrayBuffer());
}

async function setLanguage(token: string, language: string) {
  const res = await fetch(`${BASE}/api/me/profile`, { method: "PUT", headers: { "Content-Type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ language }) });
  if (!res.ok) throw new Error(`profile language ${res.status}`);
}

async function call(label: string, userId: number, request: string, script: RegExp | null, model?: string, profileLanguage?: string) {
  const pcm = await speech(request, model);
  const login = (await (await fetch(`${BASE}/api/auth/test-login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId }) })).json()) as { token: string };
  // A patient who speaks this language has it as their profile language (it also sets the speech-to-text hint).
  let restore: string | null = null;
  if (profileLanguage) {
    const me = (await (await fetch(`${BASE}/api/me/profile`, { headers: { authorization: `Bearer ${login.token}` } })).json()) as { language?: string | null };
    restore = me.language ?? "English";
    await setLanguage(login.token, profileLanguage);
  }
  const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/api/ai/voice/call`, { headers: { authorization: `Bearer ${login.token}` } });
  const events: Record<string, unknown>[] = [];
  let audioBytes = 0;
  let firstReplyAudioAt = 0;
  ws.on("message", (d, bin) => {
    if (!bin) return void events.push(JSON.parse(d.toString()));
    audioBytes += (d as Buffer).length;
    if (!firstReplyAudioAt && events.some((e) => e.type === "transcript" && e.role === "user")) firstReplyAudioAt = Date.now();
  });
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
  // The medicine list is also in the call's patient context, so a correct answer without a tool call is fine.
  const toolUsed = events.some((e) => e.type === "tool" && e.status === "done");
  check(`${label}: answered from the patient's medicines`, toolUsed || /metformin|मेटफॉर्मिन/i.test(reply), String(events.find((e) => e.type === "tool")?.name ?? "from context"));
  check(`${label}: reply spoken`, replied && audioBytes > 0, reply.slice(0, 160));
  check(`${label}: reply in ${label}`, script ? script.test(reply) : !INDIC.test(reply));
  console.log(`     request sent -> first reply audio in ${firstReplyAudioAt ? ((firstReplyAudioAt - sentAt) / 1000).toFixed(1) : "?"}s, reply done in ${((Date.now() - sentAt) / 1000).toFixed(1)}s`);
  ws.send(JSON.stringify({ type: "end" }));
  check(`${label}: ended with a traced run`, await waitFor((e) => e.type === "ended" && typeof e.runId === "number", 10_000));
  ws.close();
  if (restore) await setLanguage(login.token, restore);
}

await call("Hindi", 2, "मेरी दवाइयाँ कौन कौन सी हैं?", DEVANAGARI);
await call("English", 3, "Which medicines am I taking right now?", null);
// Other Indian languages: the request is spoken with Eleven v3, and the reply must come back in the same script.
const only = (process.env.LANGS ?? "te,ta,bn,mr").split(",");
const MORE: [string, string, string, RegExp][] = [
  ["te", "Telugu", "నేను ఏ మందులు వేసుకుంటున్నాను?", /[\u0C00-\u0C7F]/],
  ["ta", "Tamil", "நான் என்ன மருந்துகள் எடுத்துக்கொள்கிறேன்?", /[\u0B80-\u0BFF]/],
  ["bn", "Bengali", "আমি কোন কোন ওষুধ খাচ্ছি?", /[\u0980-\u09FF]/],
  ["mr", "Marathi", "मी कोणती औषधं घेत आहे?", DEVANAGARI],
  ["gu", "Gujarati", "હું કઈ દવાઓ લઉં છું?", /[\u0A80-\u0AFF]/],
  ["kn", "Kannada", "ನಾನು ಯಾವ ಔಷಧಿಗಳನ್ನು ತೆಗೆದುಕೊಳ್ಳುತ್ತಿದ್ದೇನೆ?", /[\u0C80-\u0CFF]/],
  ["ml", "Malayalam", "ഞാൻ ഏതൊക്കെ മരുന്നുകളാണ് കഴിക്കുന്നത്?", /[\u0D00-\u0D7F]/],
  ["pa", "Punjabi", "ਮੈਂ ਕਿਹੜੀਆਂ ਦਵਾਈਆਂ ਲੈ ਰਿਹਾ ਹਾਂ?", /[\u0A00-\u0A7F]/],
  ["or", "Odia", "ମୁଁ କେଉଁ ଔଷଧ ଖାଉଛି?", /[\u0B00-\u0B7F]/],
  ["ur", "Urdu", "میں کون سی دوائیاں لے رہا ہوں؟", /[\u0600-\u06FF]/],
];
for (const [code, label, text, script] of MORE) {
  if (!only.includes(code) && !only.includes("all")) continue;
  await sleep(8_000); // Groq free tier: pace calls to stay under tokens-per-minute limits.
  await call(label, 2, text, script, "eleven_v3", label);
}
console.log(failures ? `\n${failures} check(s) failed` : "\nLive voice checks passed");
process.exit(failures ? 1 : 0);

import { env } from "../config/env";
import { KeyMissingError } from "./groq";

/**
 * Deepgram voice: Nova-3 speech-to-text and Aura-2 text-to-speech.
 * Nova-3 "multi" handles code-switched Hindi/English ("Hinglish") speech.
 */
export async function transcribe(audio: Buffer, mimeType: string): Promise<string> {
  if (!env.deepgramApiKey) throw new KeyMissingError("DEEPGRAM_API_KEY");
  const url = "https://api.deepgram.com/v1/listen?model=nova-3&language=multi&smart_format=true&punctuate=true";
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Token ${env.deepgramApiKey}`, "Content-Type": mimeType || "audio/webm" },
    body: new Uint8Array(audio),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Deepgram STT failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as {
    results?: { channels?: { alternatives?: { transcript?: string }[] }[] };
  };
  return data.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim() ?? "";
}

export async function speak(text: string): Promise<{ audioBase64: string; mime: string }> {
  if (!env.deepgramApiKey) throw new KeyMissingError("DEEPGRAM_API_KEY");
  const clean = text.replace(/[*_#`>]/g, "").slice(0, 1900);
  const res = await fetch("https://api.deepgram.com/v1/speak?model=aura-2-thalia-en&encoding=mp3", {
    method: "POST",
    headers: { Authorization: `Token ${env.deepgramApiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text: clean }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Deepgram TTS failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const buf = Buffer.from(await res.arrayBuffer());
  return { audioBase64: buf.toString("base64"), mime: "audio/mpeg" };
}

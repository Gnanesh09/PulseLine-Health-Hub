import { speakable, transcribeFile, ttsBuffer } from "./elevenlabs";

/**
 * Voice notes and spoken replies (record-and-send and the step-by-step call):
 * ElevenLabs Scribe speech-to-text and multilingual text-to-speech.
 * Scribe detects the language per recording, including Hindi and Hinglish.
 */
export async function transcribe(audio: Buffer, mimeType: string): Promise<{ text: string; languageCode: string | null }> {
  return transcribeFile(audio, mimeType);
}

export async function speak(text: string): Promise<{ audioBase64: string; mime: string }> {
  const buf = await ttsBuffer(speakable(text).slice(0, 1900), "mp3_44100_128");
  return { audioBase64: buf.toString("base64"), mime: "audio/mpeg" };
}

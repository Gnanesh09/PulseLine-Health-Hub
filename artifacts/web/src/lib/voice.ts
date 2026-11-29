"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Records microphone audio as a webm blob and exposes a live level (0..1). */
export function useRecorder() {
  const [recording, setRecording] = useState(false);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  // Set when stop() is called while the microphone permission prompt is still open.
  const startingRef = useRef(false);
  const cancelRef = useRef(false);

  const cleanup = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    ctxRef.current?.close().catch(() => undefined);
    streamRef.current = null;
    ctxRef.current = null;
    setLevel(0);
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const start = useCallback(async () => {
    setError(null);
    startingRef.current = true;
    cancelRef.current = false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      startingRef.current = false;
      streamRef.current = stream;
      if (cancelRef.current) {
        cleanup();
        return;
      }
      const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.start();
      recRef.current = rec;
      const ctx = new AudioContext();
      ctxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += Math.abs(v - 128);
        setLevel(Math.min(1, sum / buf.length / 30));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
      setRecording(true);
    } catch {
      startingRef.current = false;
      setError("Microphone access was blocked. Allow it in your browser settings, or switch to typing.");
      cleanup();
    }
  }, [cleanup]);

  const stop = useCallback(
    () =>
      new Promise<Blob | null>((resolve) => {
        const rec = recRef.current;
        if (!rec || rec.state === "inactive") {
          if (startingRef.current) cancelRef.current = true;
          resolve(null);
          return;
        }
        rec.onstop = () => {
          const blob = new Blob(chunks.current, { type: rec.mimeType || "audio/webm" });
          cleanup();
          setRecording(false);
          resolve(blob.size > 0 ? blob : null);
        };
        rec.stop();
      }),
    [cleanup],
  );

  return { recording, level, error, start, stop };
}

export function playBase64Audio(b64?: string | null, mime?: string | null) {
  if (!b64) return null;
  try {
    const audio = new Audio(`data:${mime || "audio/mpeg"};base64,${b64}`);
    audio.play().catch(() => undefined);
    return audio;
  } catch {
    return null;
  }
}

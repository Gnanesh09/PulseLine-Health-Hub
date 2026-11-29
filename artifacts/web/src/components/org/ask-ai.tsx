"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Mic, Square, Send, Sparkles, FileText, Loader2 } from "lucide-react";
import { useAiChat, useAiVoiceTurn, type AiTurn } from "@workspace/api-client-react";
import { KeyMissing, Pill, errMsg } from "./kit";
import { cn } from "@/lib/utils";

type Msg = { role: "doctor" | "ai"; text: string; turn?: AiTurn };

export function AskAi({ encounterId, suggestions }: { encounterId: number; suggestions: string[] }) {
  const chat = useAiChat();
  const voice = useAiVoiceTurn();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [recording, setRecording] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const convId = useRef<number | undefined>(undefined);
  const busy = chat.isPending || voice.isPending;

  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }); }, [msgs, busy]);

  const onTurn = (t: AiTurn, asked?: string) => {
    convId.current = t.conversationId;
    setMsgs((m) => [...m, ...(asked ? [{ role: "doctor" as const, text: asked }] : []), { role: "ai", text: t.reply, turn: t }]);
    if (t.audioBase64) {
      try { void new Audio(`data:${t.audioMime ?? "audio/mpeg"};base64,${t.audioBase64}`).play(); } catch { /* autoplay blocked */ }
    }
  };

  const ask = (q: string) => {
    if (!q.trim() || busy) return;
    setErr(null);
    setMsgs((m) => [...m, { role: "doctor", text: q }]);
    setText("");
    chat.mutate({ data: { message: q, encounterId, mode: "text", conversationId: convId.current } }, { onSuccess: (t) => onTurn(t), onError: (e) => setErr(errMsg(e)) });
  };

  const startRec = async () => {
    setErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : undefined });
      chunks.current = [];
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: "audio/webm" });
        voice.mutate({ data: { audio: blob, encounterId, speak: true, conversationId: convId.current } }, { onSuccess: (t) => onTurn(t, t.transcript ?? "(voice question)"), onError: (e) => setErr(errMsg(e)) });
      };
      rec.start();
      recRef.current = rec;
      setRecording(true);
    } catch {
      setErr("Microphone not available — type your question instead.");
    }
  };
  const stopRec = () => { recRef.current?.stop(); setRecording(false); };

  const last = [...msgs].reverse().find((m) => m.turn)?.turn;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[22px] border border-[#f1e3da] bg-gradient-to-b from-[#fffaf3] to-white" data-testid="panel-ask-ai">
      <div className="flex items-center gap-2 border-b border-[#f4e6dc] px-4 py-3">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#f53b2a] text-white"><Sparkles className="h-3.5 w-3.5" /></span>
        <div className="font-semibold">Ask PulseLine AI</div>
        <span className="ml-auto text-[11px] text-muted-foreground">about this patient</span>
      </div>
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4" style={{ maxHeight: 460, minHeight: 220 }}>
        {msgs.length === 0 && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Ask anything grounded in this patient's records.</p>
            {suggestions.slice(0, 4).map((s) => (
              <button key={s} onClick={() => ask(s)} className="block w-full rounded-xl border border-[#f1e3da] bg-white px-3 py-2 text-left text-sm hover:border-[#f53b2a]/40 hover:bg-[#fff6f2]" data-testid="button-suggestion">{s}</button>
            ))}
          </div>
        )}
        <AnimatePresence initial={false}>
          {msgs.map((m, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cn("flex", m.role === "doctor" && "justify-end")}>
              {m.role === "doctor" ? (
                <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#2a1813] px-3.5 py-2 text-sm text-white">{m.text}</div>
              ) : (
                <div className="w-full rounded-2xl rounded-bl-md border border-[#f1e3da] bg-white p-3.5" data-testid="ai-answer">
                  <KeyMissing keys={m.turn?.keyMissing} />
                  <div className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#2a1813]">{m.text}</div>
                  {!!m.turn?.citations.length && (
                    <div className="mt-3 border-t border-dashed border-[#f1e3da] pt-2">
                      <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Sources used</div>
                      <div className="flex flex-wrap gap-1.5">
                        {m.turn.citations.map((c, j) => (
                          <span key={j} title={c.snippet ?? ""} className="inline-flex items-center gap-1 rounded-lg bg-[#fff4d6] px-2 py-0.5 text-[11px] text-[#6b4700]"><FileText className="h-3 w-3" />{c.title}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  {m.turn?.model && <div className="mt-2 font-mono text-[10px] text-muted-foreground">{m.turn.model}</div>}
                </div>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
        {busy && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin text-[#f53b2a]" /> Reading the Pulse Line...</div>
        )}
        {err && <div className="rounded-xl bg-[#fff0ea] px-3 py-2 text-xs text-[#c4271a]">{err}</div>}
        {last?.suggestions?.length ? (
          <div className="flex flex-wrap gap-1.5">{last.suggestions.slice(0, 3).map((s) => <button key={s} onClick={() => ask(s)} className="rounded-full"><Pill tone="sun">{s}</Pill></button>)}</div>
        ) : null}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(text); }} className="flex items-center gap-2 border-t border-[#f4e6dc] p-3">
        <button type="button" onClick={recording ? stopRec : startRec} disabled={busy && !recording} data-testid="button-voice"
          className={cn("relative grid h-10 w-10 shrink-0 place-items-center rounded-full transition active:scale-90", recording ? "bg-[#f53b2a] text-white" : "bg-[#fff0ea] text-[#f53b2a] hover:bg-[#ffe3d9]")} aria-label={recording ? "Stop recording" : "Ask by voice"}>
          {recording && <span className="absolute inset-0 animate-ping rounded-full bg-[#f53b2a]/40" />}
          {recording ? <Square className="relative h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={recording ? "Listening..." : "Last creatinine trend? Any NSAID allergy?"} className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#b8a29a]" data-testid="input-ask" />
        <button disabled={!text.trim() || busy} className="grid h-10 w-10 place-items-center rounded-full bg-[#2a1813] text-white disabled:opacity-30" data-testid="button-ask" aria-label="Send"><Send className="h-4 w-4" /></button>
      </form>
    </div>
  );
}

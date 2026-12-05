"use client";

import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { ArrowLeft, ArrowUp, History, Keyboard, Loader2, Mic, MessageSquare, Phone, Plus, ShieldCheck, Square } from "lucide-react";
import {
  getGetConversationQueryKey,
  getListAgentActionsQueryKey,
  getListConversationsQueryKey,
  useAiChat,
  useAiVoiceTurn,
  useGetConversation,
  useGetSystemStatus,
  useListAgentActions,
  useListConversations,
  type AiTurn,
} from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { useRecorder, playBase64Audio } from "@/lib/voice";
import { EmptyState, ErrorState, KeyMissingNote, PillButton, Shimmer, errMsg } from "@/components/patient/kit";
import { ActionCard, AgentTrace, Citations, SuggestionChips, TriageCard } from "@/components/ai/parts";
import { CallLanding, CallScreen } from "@/components/ai/call";
import { useSos } from "@/components/patient/sos";
import { useVoiceCall } from "@/lib/voiceCall";
import { PhoneCallPanel } from "@/components/patient/phone-calls";

type Tab = "voice" | "type" | "history" | "approvals";
type Msg = { role: "user" | "assistant"; content: string; turn?: AiTurn };

function TurnExtras({ turn, onSuggest }: { turn: AiTurn; onSuggest: (s: string) => void }) {
  return (
    <div className="space-y-2.5 mt-2.5">
      {turn.triage && <TriageCard triage={turn.triage} />}
      {turn.actions.map((a) => <ActionCard key={a.id} action={a} />)}
      <Citations items={turn.citations} />
      <SuggestionChips items={turn.suggestions} onPick={onSuggest} />
      <KeyMissingNote keys={turn.keyMissing} />
      <AgentTrace steps={turn.steps} toolCalls={turn.toolCalls} model={turn.model} />
    </div>
  );
}

function TypingMode({ conversationId, setConversationId }: { conversationId?: number; setConversationId: (id?: number) => void }) {
  const qc = useQueryClient();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const loadedFor = useRef<number | undefined>(undefined);
  const endRef = useRef<HTMLDivElement>(null);
  const convo = useGetConversation(conversationId ?? 0, { query: { enabled: !!conversationId && loadedFor.current !== conversationId, queryKey: getGetConversationQueryKey(conversationId ?? 0) } });

  useEffect(() => {
    if (convo.data && conversationId && loadedFor.current !== conversationId) {
      loadedFor.current = conversationId;
      setMsgs(convo.data.messages.map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.content })));
    }
  }, [convo.data, conversationId]);

  const chat = useAiChat({
    mutation: {
      onSuccess: (turn) => {
        loadedFor.current = turn.conversationId;
        setConversationId(turn.conversationId);
        setMsgs((m) => [...m, { role: "assistant", content: turn.reply, turn }]);
        qc.invalidateQueries({ queryKey: getListConversationsQueryKey() });
        qc.invalidateQueries({ queryKey: getListAgentActionsQueryKey({ status: "pending" }) });
      },
      onError: (e) => setMsgs((m) => [...m, { role: "assistant", content: errMsg(e, "I couldn't reach PulseLine just now. Please try again.") }]),
    },
  });

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs.length, chat.isPending]);

  const send = (message: string) => {
    if (!message.trim() || chat.isPending) return;
    setMsgs((m) => [...m, { role: "user", content: message }]);
    setText("");
    chat.mutate({ data: { message, conversationId, mode: "text" } });
  };

  return (
    <div className="flex flex-col">
      {msgs.length === 0 && !convo.isLoading && (
        <div className="py-6">
          <h2 className="font-domine text-2xl font-bold leading-snug">What&apos;s on your mind?</h2>
          <p className="text-sm text-muted-foreground mt-1">Ask about a report, a symptom, or your father&apos;s medicines. PulseLine reads your records before it answers.</p>
          <div className="mt-4">
            <SuggestionChips items={["Explain my last lab report", "Papa feels dizzy after his BP tablet", "What should I ask the doctor tomorrow?", "Remind me about insulin at 9 PM"]} onPick={send} />
          </div>
        </div>
      )}
      {convo.isLoading && <div className="space-y-3 py-4"><Shimmer className="h-12 w-2/3" /><Shimmer className="h-20 w-5/6 ml-auto" /></div>}
      <div className="space-y-4 pb-4">
        {msgs.map((m, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")} data-testid={`msg-${m.role}-${i}`}>
            <div className={cn("max-w-[88%]", m.role === "user" && "rounded-[22px] rounded-br-md bg-[#f53b2a] px-4 py-2.5 text-white text-[14.5px]")}>
              {m.role === "user" ? m.content : (
                <div>
                  <div className="text-[15px] leading-relaxed whitespace-pre-wrap">{m.content}</div>
                  {m.turn && <TurnExtras turn={m.turn} onSuggest={send} />}
                </div>
              )}
            </div>
          </motion.div>
        ))}
        {chat.isPending && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="status-thinking">
            <span className="flex gap-1">{[0, 1, 2].map((d) => <motion.span key={d} className="h-1.5 w-1.5 rounded-full bg-[#f53b2a]" animate={{ y: [0, -4, 0] }} transition={{ repeat: Infinity, duration: 0.8, delay: d * 0.12 }} />)}</span>
            Reading your health line...
          </div>
        )}
        <div ref={endRef} />
      </div>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); send(text); }} className="sticky bottom-[calc(var(--pl-dock,0px)+12px)] z-20 flex items-end gap-2 rounded-[26px] bg-white border border-[#efe2da] p-1.5 pl-4 shadow-[0_10px_30px_-18px_rgba(120,40,20,0.4)]">
        <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }} rows={1} placeholder="Type to PulseLine..." className="flex-1 resize-none bg-transparent py-2.5 text-[15px] focus:outline-none max-h-32" data-testid="input-chat" />
        <motion.button whileTap={{ scale: 0.9 }} type="submit" disabled={!text.trim() || chat.isPending} className="grid h-10 w-10 place-items-center rounded-full bg-[#f53b2a] text-white disabled:opacity-40" data-testid="button-send-chat"><ArrowUp className="h-5 w-5" /></motion.button>
      </form>
    </div>
  );
}

function VoiceMode({ conversationId, setConversationId, switchToType }: { conversationId?: number; setConversationId: (id?: number) => void; switchToType: () => void }) {
  const qc = useQueryClient();
  const rec = useRecorder();
  const [turn, setTurn] = useState<AiTurn | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const onTurn = (t: AiTurn) => {
    setTurn(t);
    setConversationId(t.conversationId);
    playBase64Audio(t.audioBase64, t.audioMime);
    qc.invalidateQueries({ queryKey: getListConversationsQueryKey() });
    qc.invalidateQueries({ queryKey: getListAgentActionsQueryKey({ status: "pending" }) });
  };
  const voice = useAiVoiceTurn({ mutation: { onSuccess: onTurn, onError: (e) => setErr(errMsg(e)) } });
  const chat = useAiChat({ mutation: { onSuccess: onTurn, onError: (e) => setErr(errMsg(e)) } });
  const busy = voice.isPending || chat.isPending;
  const voiceKeyMissing = turn?.keyMissing.includes("ELEVENLABS_API_KEY");

  const toggle = async () => {
    setErr(null);
    if (rec.recording) {
      const blob = await rec.stop();
      if (blob) voice.mutate({ data: { audio: blob, conversationId, speak: true } });
    } else {
      await rec.start();
    }
  };

  const state = rec.recording ? "Listening" : busy ? "Thinking" : turn ? "Tap to reply" : "Tap and speak";
  const scale = 1 + rec.level * 0.35;

  return (
    <div className="flex flex-col items-center pt-6">
      <div className="relative grid h-[280px] w-[280px] place-items-center">
        {[0, 1, 2].map((i) => (
          <motion.span key={i} className="absolute rounded-full" style={{ inset: i * 26, background: i === 0 ? "radial-gradient(circle,#ffe39a55,#ffc83d22 60%,transparent 70%)" : i === 1 ? "radial-gradient(circle,#ff8a6a44,transparent 70%)" : "transparent" }}
            animate={{ scale: rec.recording ? scale + i * 0.05 : busy ? [1, 1.06, 1] : [1, 1.03, 1], opacity: rec.recording ? 1 : 0.8 }}
            transition={rec.recording ? { type: "spring", stiffness: 300, damping: 20 } : { repeat: Infinity, duration: busy ? 1.1 : 3.2, delay: i * 0.2 }} />
        ))}
        <motion.button onClick={toggle} disabled={busy} whileTap={{ scale: 0.92 }} animate={{ scale: rec.recording ? scale : 1 }} className="relative grid h-36 w-36 place-items-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#ff8a6a,#f53b2a_55%,#c71f12)] text-white shadow-[0_30px_60px_-20px_rgba(245,59,42,0.8),inset_0_-10px_30px_rgba(0,0,0,0.15)] disabled:opacity-90" data-testid="button-voice-orb" aria-label={state}>
          {busy ? <Loader2 className="h-10 w-10 animate-spin" /> : rec.recording ? <Square className="h-9 w-9 fill-white" /> : <Mic className="h-11 w-11" />}
        </motion.button>
      </div>
      <div className="font-righteous text-xl text-[#231f24] -mt-2" data-testid="text-voice-state">{state}</div>
      <p className="text-[13px] text-muted-foreground text-center max-w-xs mt-1">Speak in English or Hindi. You&apos;ll only see what needs your attention.</p>

      <div className="mt-6 w-full space-y-3">
        {(rec.error || err) && <ErrorState message={rec.error || err || undefined} onRetry={switchToType} />}
        {voiceKeyMissing && (
          <div className="rounded-3xl bg-[#fff6db] p-4 text-[13.5px] text-[#5c4300]" data-testid="note-voice-key">
            Voice key not set (ELEVENLABS_API_KEY). Typing works fully in the meantime.
            <div className="mt-3"><PillButton variant="ink" onClick={switchToType} testId="button-switch-typing"><Keyboard className="h-4 w-4" /> Switch to typing</PillButton></div>
          </div>
        )}
        {turn && (
          <AnimatePresence>
            <motion.div key={turn.runId ?? turn.conversationId} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
              {turn.triage && <TriageCard triage={turn.triage} />}
              {turn.actions.map((a) => <ActionCard key={a.id} action={a} />)}
              {turn.suggestions.length > 0 && (
                <div className="rounded-3xl bg-white border border-[#f1e4dc] p-4">
                  <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground mb-2">You could ask</div>
                  <SuggestionChips items={turn.suggestions} onPick={(s) => chat.mutate({ data: { message: s, conversationId, mode: "voice" } })} />
                </div>
              )}
              {!turn.triage && !turn.actions.length && !turn.suggestions.length && !voiceKeyMissing && (
                <div className="text-center text-[13px] text-muted-foreground">Nothing needs your approval. Speak again anytime.</div>
              )}
              {!voiceKeyMissing && <KeyMissingNote keys={turn.keyMissing} />}
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}

/**
 * Voice tab: live call (ElevenLabs listen and speak, Groq agent, through our server) by default,
 * with the older record-and-send mode kept as a fallback.
 */
function VoiceTab({ conversationId, setConversationId, switchToType }: { conversationId?: number; setConversationId: (id?: number) => void; switchToType: (conversationId?: number) => void }) {
  const qc = useQueryClient();
  const sos = useSos();
  const status = useGetSystemStatus();
  const [mode, setMode] = useState<"call" | "record">("call");
  const [overlay, setOverlay] = useState(false);
  const [emergencyRaised, setEmergencyRaised] = useState(false);
  const [lastCall, setLastCall] = useState<number | null>(null);
  const afterEnd = useRef<"type" | null>(null);

  const call = useVoiceCall({
    onEmergency: (id) => {
      setEmergencyRaised(true);
      sos.showEmergency(id);
    },
    onEnded: (id) => {
      setOverlay(false);
      setEmergencyRaised(false);
      qc.invalidateQueries({ queryKey: getListConversationsQueryKey() });
      qc.invalidateQueries({ queryKey: getListAgentActionsQueryKey({ status: "pending" }) });
      if (id) {
        setLastCall(id);
        qc.invalidateQueries({ queryKey: getGetConversationQueryKey(id) });
      }
      if (afterEnd.current === "type") {
        afterEnd.current = null;
        switchToType(id ?? undefined);
      }
    },
  });

  // After an SOS is raised mid-call, let the agent finish its sentence, then hang up; the SOS screen takes over.
  const { agentState, end, status: callStatus } = call;
  useEffect(() => {
    if (!emergencyRaised || callStatus !== "live") return;
    const t = setTimeout(end, agentState === "listening" ? 1500 : 20000);
    return () => clearTimeout(t);
  }, [emergencyRaised, agentState, callStatus, end]);

  const voiceService = status.data?.services.find((s) => s.envVar === "ELEVENLABS_API_KEY");
  const keyMissing = !!voiceService && !voiceService.configured;

  const startCall = () => {
    setOverlay(true);
    void call.start(null);
  };
  const toText = () => {
    if (call.status === "live" || call.status === "connecting") {
      afterEnd.current = "type";
      call.end();
    } else {
      setOverlay(false);
      switchToType(call.conversationId ?? undefined);
    }
  };
  const toRecord = () => {
    setOverlay(false);
    setMode("record");
  };

  return (
    <>
      {mode === "call" ? (
        <>
        <CallLanding
          onCall={startCall}
          keyMissing={keyMissing}
          checking={status.isLoading}
          onFallback={() => setMode("record")}
          onType={() => switchToType()}
          lastCall={lastCall ? { conversationId: lastCall, onOpen: () => switchToType(lastCall) } : null}
        />
        <div className="mx-auto mt-8 max-w-md"><PhoneCallPanel /></div>
        </>
      ) : (
        <div>
          {!keyMissing && (
            <button onClick={() => setMode("call")} className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground" data-testid="button-back-to-call">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to live call
            </button>
          )}
          <VoiceMode conversationId={conversationId} setConversationId={setConversationId} switchToType={() => switchToType()} />
        </div>
      )}
      {/* Portal: the tab content animates with transforms, which would trap a fixed overlay. */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {overlay && call.status !== "idle" && call.status !== "ended" && (
              <CallScreen call={call} onSwitchToText={toText} onFallback={toRecord} onOpenEmergency={(id) => sos.showEmergency(id)} />
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}

function HistoryList({ onOpen }: { onOpen: (id: number) => void }) {
  const { data, isLoading, isError, refetch } = useListConversations();
  if (isLoading) return <div className="space-y-2">{[0, 1, 2].map((i) => <Shimmer key={i} className="h-16" />)}</div>;
  if (isError) return <ErrorState onRetry={() => refetch()} />;
  if (!data?.length) return <EmptyState icon={MessageSquare} title="No conversations yet" body="Your talks with PulseLine will be kept here." />;
  return (
    <div className="space-y-2">
      {data.map((c, i) => (
        <motion.button key={c.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: { delay: i * 0.03 } }} onClick={() => onOpen(c.id)} className="flex w-full items-center gap-3 rounded-2xl bg-white border border-[#f1e4dc] p-3.5 text-left" data-testid={`button-conversation-${c.id}`}>
          <div className={cn("grid h-10 w-10 place-items-center rounded-xl", c.channel === "call" ? "bg-[#231f24] text-white" : c.channel === "voice" ? "bg-[#ffc83d] text-[#3a2a00]" : "bg-[#fff1ee] text-[#f53b2a]")}>{c.channel === "call" ? <Phone className="h-4 w-4" /> : c.channel === "voice" ? <Mic className="h-4 w-4" /> : <MessageSquare className="h-4 w-4" />}</div>
          <div className="min-w-0 flex-1"><div className="font-medium text-[14px] truncate">{c.title}</div><div className="text-[12px] text-muted-foreground">{format(parseISO(c.updatedAt), "d MMM, h:mm a")}</div></div>
        </motion.button>
      ))}
    </div>
  );
}

function Approvals() {
  const { data, isLoading, isError, refetch } = useListAgentActions({ status: "pending" }, { query: { queryKey: getListAgentActionsQueryKey({ status: "pending" }) } });
  if (isLoading) return <div className="space-y-2">{[0, 1].map((i) => <Shimmer key={i} className="h-32" />)}</div>;
  if (isError) return <ErrorState onRetry={() => refetch()} />;
  if (!data?.length) return <EmptyState icon={ShieldCheck} title="All caught up" body="When PulseLine wants to book, remind or share something, it asks you here first." />;
  return <div className="space-y-3">{data.map((a) => <ActionCard key={a.id} action={a} />)}</div>;
}

function AiInner() {
  const params = useSearchParams();
  const router = useRouter();
  const initial = (params.get("tab") as Tab) || "voice";
  const [tab, setTab] = useState<Tab>(initial);
  const [conversationId, setConversationId] = useState<number | undefined>(undefined);
  const [chatKey, setChatKey] = useState(0);
  const pending = useListAgentActions({ status: "pending" }, { query: { queryKey: getListAgentActionsQueryKey({ status: "pending" }) } });

  const go = (t: Tab) => { setTab(t); router.replace(`/app/ai?tab=${t}`, { scroll: false }); };
  const tabs: { id: Tab; label: string; Icon: typeof Mic }[] = [
    { id: "voice", label: "Voice", Icon: Mic },
    { id: "type", label: "Type", Icon: Keyboard },
    { id: "history", label: "History", Icon: History },
    { id: "approvals", label: "Approvals", Icon: ShieldCheck },
  ];

  return (
    <div className="pt-1">
      <div className="flex items-center gap-2 mb-4">
        <div className="flex flex-1 rounded-full bg-[#f4e9e2] p-1">
          {tabs.map(({ id, label, Icon }) => (
            <button key={id} onClick={() => go(id)} className="relative flex-1 rounded-full py-2 text-[12.5px] font-medium" data-testid={`tab-ai-${id}`}>
              {tab === id && <motion.span layoutId="ai-tab" className="absolute inset-0 rounded-full bg-white shadow-sm" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
              <span className={cn("relative inline-flex items-center gap-1", tab === id ? "text-[#c4281a]" : "text-[#7d7177]")}>
                <Icon className="h-3.5 w-3.5" />{label}
                {id === "approvals" && (pending.data?.length ?? 0) > 0 && <span className="ml-0.5 rounded-full bg-[#f53b2a] px-1.5 text-[10px] text-white">{pending.data?.length}</span>}
              </span>
            </button>
          ))}
        </div>
        {(tab === "type" || tab === "voice") && conversationId && (
          <button onClick={() => { setConversationId(undefined); setChatKey((k) => k + 1); }} className="grid h-9 w-9 place-items-center rounded-full bg-white border border-[#efe2da]" aria-label="New conversation" data-testid="button-new-conversation"><Plus className="h-4 w-4" /></button>
        )}
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={tab + chatKey} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
          {tab === "type" && <TypingMode conversationId={conversationId} setConversationId={setConversationId} />}
          {tab === "voice" && (
            <VoiceTab
              conversationId={conversationId}
              setConversationId={setConversationId}
              switchToType={(id) => {
                if (id) {
                  setConversationId(id);
                  setChatKey((k) => k + 1);
                }
                go("type");
              }}
            />
          )}
          {tab === "history" && <HistoryList onOpen={(id) => { setConversationId(id); setChatKey((k) => k + 1); go("type"); }} />}
          {tab === "approvals" && <Approvals />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export default function AiPage() {
  return (
    <Suspense fallback={<Shimmer className="h-64" />}>
      <AiInner />
    </Suspense>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Scanner } from "@yudiel/react-qr-scanner";
import { Camera, CameraOff, Keyboard, ArrowRight, Loader2 } from "lucide-react";
import { useScanPatient } from "@workspace/api-client-react";
import { PageHeader, field, btn, errMsg } from "@/components/org/kit";
import { cn } from "@/lib/utils";

export default function ScanPage() {
  const router = useRouter();
  const scan = useScanPatient();
  const [mode, setMode] = useState<"camera" | "manual">("camera");
  const [pulseId, setPulseId] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [camError, setCamError] = useState(false);

  const go = (id: string) => {
    if (!id.trim() || scan.isPending) return;
    setError(null);
    scan.mutate(
      { data: { pulseId: id.trim(), reason: reason.trim() || undefined } },
      { onSuccess: (enc) => router.push(`/org/encounters/${enc.id}`), onError: (e) => setError(errMsg(e)) },
    );
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Patient check-in" title="Scan a PulseLine" sub="Point the camera at the patient's PulseLine QR, or type their ID. The visit opens with an AI brief of their entire history." />
      <div className="grid gap-6 md:grid-cols-[1.2fr_1fr]">
        <div className="rounded-[28px] border border-[#f1e3da] bg-white p-3">
          <div className="mb-3 flex gap-1 rounded-full bg-[#fbf1eb] p-1">
            {(["camera", "manual"] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)} data-testid={`tab-${m}`} className={cn("relative flex-1 rounded-full py-2 text-sm font-medium", mode === m ? "text-[#c4271a]" : "text-muted-foreground")}>
                {mode === m && <motion.span layoutId="scan-tab" className="absolute inset-0 rounded-full bg-white shadow-sm" />}
                <span className="relative inline-flex items-center gap-2">{m === "camera" ? <Camera className="h-4 w-4" /> : <Keyboard className="h-4 w-4" />}{m === "camera" ? "Camera" : "Type ID"}</span>
              </button>
            ))}
          </div>
          <AnimatePresence mode="wait">
            {mode === "camera" ? (
              <motion.div key="cam" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative aspect-square overflow-hidden rounded-[22px] bg-[#2a1410]">
                {camError ? (
                  <div className="grid h-full place-items-center p-8 text-center text-white/80">
                    <div><CameraOff className="mx-auto mb-3 h-8 w-8" />Camera unavailable. Use "Type ID" instead.</div>
                  </div>
                ) : (
                  <Scanner
                    onScan={(results) => { const v = results?.[0]?.rawValue; if (v) go(v); }}
                    onError={() => setCamError(true)}
                    paused={scan.isPending}
                    components={{ finder: false }}
                    styles={{ container: { width: "100%", height: "100%" }, video: { objectFit: "cover" } }}
                  />
                )}
                {!camError && (
                  <div className="pointer-events-none absolute inset-10">
                    {["left-0 top-0 border-l-4 border-t-4 rounded-tl-3xl", "right-0 top-0 border-r-4 border-t-4 rounded-tr-3xl", "left-0 bottom-0 border-l-4 border-b-4 rounded-bl-3xl", "right-0 bottom-0 border-r-4 border-b-4 rounded-br-3xl"].map((c) => (
                      <span key={c} className={`absolute h-10 w-10 border-[#ffc83d] ${c}`} />
                    ))}
                    <motion.span className="absolute inset-x-2 h-0.5 bg-[#f53b2a]" animate={{ top: ["8%", "92%", "8%"] }} transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }} />
                  </div>
                )}
                {scan.isPending && (
                  <div className="absolute inset-0 grid place-items-center bg-[#2a1410]/70 text-white"><div className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /> Opening visit...</div></div>
                )}
              </motion.div>
            ) : (
              <motion.form key="man" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onSubmit={(e) => { e.preventDefault(); go(pulseId); }} className="flex aspect-square flex-col justify-center gap-4 rounded-[22px] bg-[#fffaf5] p-6">
                <label className="text-xs font-medium text-[#5b3a30]">PulseLine ID</label>
                <input autoFocus value={pulseId} onChange={(e) => setPulseId(e.target.value.toUpperCase())} placeholder="PL-7K2M-9QX4" className={`${field} text-center font-mono text-2xl tracking-widest`} data-testid="input-pulse-id" />
                <button disabled={!pulseId.trim() || scan.isPending} className={btn.primary} data-testid="button-open-visit">
                  {scan.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />} Open visit
                </button>
              </motion.form>
            )}
          </AnimatePresence>
        </div>
        <div className="space-y-4">
          <div className="rounded-[22px] border border-[#f1e3da] bg-white p-5">
            <label className="text-xs font-semibold uppercase tracking-[0.12em] text-[#5b3a30]">Visit reason (optional)</label>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Follow-up for HbA1c, breathlessness on climbing stairs" className={`${field} mt-2 resize-none`} data-testid="input-reason" />
          </div>
          {error && <div className="rounded-xl bg-[#fff0ea] px-4 py-3 text-sm text-[#c4271a]" data-testid="text-scan-error">{error}</div>}
          <div className="rounded-[22px] bg-[#fff4d6] p-5 text-sm text-[#5c3d00]">
            <div className="font-semibold">What you'll see in under 5 seconds</div>
            <ul className="mt-2 space-y-1.5 text-[#7a5200]">
              <li>Allergies and conditions, front and centre</li>
              <li>Current medicines and recent lab findings</li>
              <li>Risks and questions worth asking today</li>
              <li>Every past visit, from every hospital</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import { AnimatePresence, motion, type PanInfo } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import {
  getGetPatientHomeQueryKey,
  getListNudgesQueryKey,
  useListNudges,
  useRespondToNudge,
  type Nudge,
} from "@workspace/api-client-react";
import { cn } from "@/lib/utils";

const PRIO: Record<string, string> = { low: "bg-[#d9d0ca]", normal: "bg-[#ffc83d]", high: "bg-[#ff8a3d]", critical: "bg-[#f53b2a]" };

export function NudgeDock() {
  const qc = useQueryClient();
  const { data } = useListNudges();
  const respond = useRespondToNudge({
    mutation: {
      onMutate: async ({ id }) => {
        await qc.cancelQueries({ queryKey: getListNudgesQueryKey() });
        const prev = qc.getQueryData<Nudge[]>(getListNudgesQueryKey());
        qc.setQueryData<Nudge[]>(getListNudgesQueryKey(), (old) => (old ? old.filter((n) => n.id !== id) : old));
        return { prev };
      },
      onError: (_e, _v, ctx) => {
        const c = ctx as { prev?: Nudge[] } | undefined;
        if (c?.prev) qc.setQueryData(getListNudgesQueryKey(), c.prev);
      },
      onSettled: () => {
        qc.invalidateQueries({ queryKey: getListNudgesQueryKey() });
        qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
      },
    },
  });
  const top = (data ?? []).find((n) => n.status === "open");

  const onDragEnd = (n: Nudge) => (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) > 110 || Math.abs(info.velocity.x) > 600) {
      respond.mutate({ id: n.id, data: { action: "dismiss" } });
    }
  };

  return (
    <AnimatePresence mode="popLayout">
      {top && (
        <motion.div
          key={top.id}
          drag="x"
          dragSnapToOrigin
          dragElastic={0.6}
          onDragEnd={onDragEnd(top)}
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, x: 160, transition: { duration: 0.25 } }}
          className="pointer-events-auto touch-pan-y cursor-grab active:cursor-grabbing rounded-[22px] bg-[#231f24] text-[#fbf5ef] p-3.5 shadow-[0_18px_40px_-18px_rgba(35,31,36,0.7)]"
          data-testid={`card-nudge-${top.id}`}
        >
          <div className="flex items-start gap-3">
            <div className="relative mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#ffc83d] text-[#3a2a00]">
              <Sparkles className="h-4 w-4" />
              <span className={cn("absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#231f24]", PRIO[top.priority])} data-testid="indicator-nudge-priority" title={`${top.priority} priority`} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-semibold leading-snug">{top.title}</div>
              <div className="text-[12.5px] text-[#cfc4bd] leading-snug mt-0.5 line-clamp-2">{top.body}</div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {top.options.length > 0 ? (
                  top.options.map((o, i) => (
                    <motion.button
                      key={o.id}
                      whileTap={{ scale: 0.93 }}
                      onClick={() => respond.mutate({ id: top.id, data: { action: top.kind === "question" ? "answer" : "accept", optionId: o.id, answer: o.label } })}
                      className={cn("rounded-full px-3 py-1.5 text-[12.5px] font-medium", i === 0 ? "bg-[#f53b2a] text-white" : "bg-white/10 text-[#fbf5ef]")}
                      data-testid={`button-nudge-option-${o.id}`}
                    >
                      {o.label}
                    </motion.button>
                  ))
                ) : (
                  <motion.button whileTap={{ scale: 0.93 }} onClick={() => respond.mutate({ id: top.id, data: { action: "accept" } })} className="rounded-full bg-[#f53b2a] px-3 py-1.5 text-[12.5px] font-medium text-white" data-testid="button-nudge-accept">
                    Okay
                  </motion.button>
                )}
              </div>
            </div>
          </div>
          <div className="mt-2 text-center text-[10px] text-[#8f8489]">swipe to dismiss</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

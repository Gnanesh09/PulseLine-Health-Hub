"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { Sparkles, X } from "lucide-react";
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
  if (!top) return null;

  return (
    <AnimatePresence mode="popLayout">
      <motion.div
        key={top.id}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8, transition: { duration: 0.2 } }}
        className="rounded-2xl border border-line bg-surface p-3 shadow-card"
        data-testid={`card-nudge-${top.id}`}
      >
        <div className="flex items-start gap-3">
          <div className="relative mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-warn-soft text-warn">
            <Sparkles className="h-4 w-4" />
            <span className={cn("absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white", PRIO[top.priority])} data-testid="indicator-nudge-priority" title={`${top.priority} priority`} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold leading-snug text-ink">{top.title}</div>
            <div className="mt-0.5 line-clamp-1 text-[13px] text-ink-3">{top.body}</div>
          </div>
          <button
            type="button"
            onClick={() => respond.mutate({ id: top.id, data: { action: "dismiss" } })}
            className="-mr-1 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-subtle"
            aria-label="Dismiss"
            data-testid="button-nudge-dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pl-12">
          {top.options.length > 0 ? (
            top.options.map((o, i) => (
              <motion.button
                key={o.id}
                whileTap={{ scale: 0.95 }}
                onClick={() => respond.mutate({ id: top.id, data: { action: top.kind === "question" ? "answer" : "accept", optionId: o.id, answer: o.label } })}
                className={cn("tap h-9 shrink-0 whitespace-nowrap rounded-full px-4 text-[13px] font-medium", i === 0 ? "bg-[#f53b2a] text-white" : "bg-subtle text-ink")}
                data-testid={`button-nudge-option-${o.id}`}
              >
                {o.label}
              </motion.button>
            ))
          ) : (
            <motion.button whileTap={{ scale: 0.95 }} onClick={() => respond.mutate({ id: top.id, data: { action: "accept" } })} className="tap h-9 rounded-full bg-[#f53b2a] px-4 text-[13px] font-medium text-white" data-testid="button-nudge-accept">
              Okay
            </motion.button>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

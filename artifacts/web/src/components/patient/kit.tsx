"use client";

import Image from "next/image";
import Link from "next/link";
import { icons, Circle, KeyRound, type LucideIcon } from "lucide-react";
import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

export const BRAND = "#f53b2a";
export const SUN = "#ffc83d";

export function errMsg(e: unknown, fallback = "Something went wrong. Please try again.") {
  if (!e) return fallback;
  const anyE = e as { data?: { error?: string }; message?: string };
  return anyE.data?.error || anyE.message || fallback;
}

export function iconByName(name?: string | null): LucideIcon {
  if (!name) return Circle;
  const pascal = name
    .split(/[-_\s]/)
    .filter(Boolean)
    .map((s) => s[0].toUpperCase() + s.slice(1))
    .join("");
  const map = icons as unknown as Record<string, LucideIcon>;
  return map[pascal] || map[name] || Circle;
}

export function Wordmark({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <Link href="/app" className={cn("flex items-center gap-2 w-fit", className)} data-testid="link-wordmark">
      <Image src="/pulselinelogo2.png" alt="PulseLine" width={size} height={size} className="object-contain" priority />
      <span className="font-museo font-bold tracking-tight text-[#f53b2a]" style={{ fontSize: size * 0.72 }}>
        pulseline
      </span>
    </Link>
  );
}

/** A small ECG squiggle used as a brand ornament. */
export function PulseGlyph({ className, color = BRAND, animate = false }: { className?: string; color?: string; animate?: boolean }) {
  return (
    <svg viewBox="0 0 120 24" className={className} fill="none" aria-hidden>
      <motion.path
        d="M0 12 H38 L44 4 L50 20 L56 2 L62 16 L66 12 H120"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={animate ? { pathLength: 0 } : false}
        animate={animate ? { pathLength: 1 } : undefined}
        transition={{ duration: 1.4, ease: "easeInOut" }}
      />
    </svg>
  );
}

export function SectionHeader({ title, action, eyebrow }: { title: string; action?: ReactNode; eyebrow?: string }) {
  return (
    <div className="flex items-end justify-between mb-3 px-1">
      <div>
        {eyebrow && <div className="text-[10px] uppercase tracking-[0.2em] text-[#f53b2a]/80 font-medium mb-0.5">{eyebrow}</div>}
        <h2 className="font-domine text-[17px] font-bold text-foreground">{title}</h2>
      </div>
      {action}
    </div>
  );
}

export function Shimmer({ className }: { className?: string }) {
  return <div className={cn("rounded-2xl bg-[linear-gradient(90deg,#f6ece6_0%,#fbf4ef_50%,#f6ece6_100%)] bg-[length:200%_100%] animate-[pl-shimmer_1.4s_ease-in-out_infinite]", className)} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-4 p-1" data-testid="skeleton-page">
      <Shimmer className="h-8 w-40" />
      <Shimmer className="h-32" />
      <Shimmer className="h-20" />
      <Shimmer className="h-20" />
    </div>
  );
}

export function EmptyState({ title, body, action, icon: Icon = Circle }: { title: string; body?: string; action?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="rounded-3xl border border-dashed border-[#f2d9cf] bg-[#fffaf6] px-6 py-8 text-center" data-testid="empty-state">
      <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[#fff1d6] text-[#c98a00]">
        <Icon className="h-5 w-5" />
      </div>
      <div className="font-domine font-bold text-[15px]">{title}</div>
      {body && <p className="mt-1 text-sm text-muted-foreground max-w-xs mx-auto">{body}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorState({ onRetry, message }: { onRetry?: () => void; message?: string }) {
  return (
    <div className="rounded-3xl bg-[#fff1ee] px-5 py-6 text-center" data-testid="error-state">
      <div className="font-domine font-bold">We couldn&apos;t load this right now</div>
      <p className="text-sm text-muted-foreground mt-1">{message || "Check your connection and try again."}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-3 rounded-full bg-[#f53b2a] px-4 py-2 text-sm text-white font-medium" data-testid="button-retry">
          Try again
        </button>
      )}
    </div>
  );
}

export function KeyMissingNote({ keys }: { keys?: string[] | null }) {
  if (!keys || keys.length === 0) return null;
  return (
    <div className="flex items-start gap-2 rounded-2xl bg-[#fff6db] px-3.5 py-2.5 text-[12.5px] text-[#7a5a00]" data-testid="note-key-missing">
      <KeyRound className="h-3.5 w-3.5 mt-0.5 shrink-0" />
      <span>
        AI key not set ({keys.join(", ")}) — running in limited mode.
      </span>
    </div>
  );
}

export function PillButton({
  children,
  onClick,
  variant = "brand",
  className,
  disabled,
  type = "button",
  testId,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "brand" | "soft" | "ghost" | "sun" | "ink";
  className?: string;
  disabled?: boolean;
  type?: "button" | "submit";
  testId?: string;
}) {
  const styles = {
    brand: "bg-[#f53b2a] text-white shadow-[0_8px_20px_-8px_rgba(245,59,42,0.6)] hover:bg-[#e2301f]",
    soft: "bg-[#fff1ee] text-[#c4281a] hover:bg-[#ffe5df]",
    ghost: "bg-transparent text-foreground hover:bg-[#f7efe9]",
    sun: "bg-[#ffc83d] text-[#4a3500] hover:bg-[#ffbf1f]",
    ink: "bg-[#231f24] text-[#fdf8f3] hover:bg-[#35303a]",
  }[variant];
  return (
    <motion.button
      whileTap={{ scale: 0.96 }}
      type={type}
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
      className={cn("inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none", styles, className)}
    >
      {children}
    </motion.button>
  );
}

export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  elevated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  /** Stack above full-screen overlays such as the SOS screen. */
  elevated?: boolean;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className={cn("bg-[#fffbf7] border-[#f2e4dc] max-w-lg mx-auto", elevated && "z-[100]")} overlayClassName={elevated ? "z-[95]" : undefined}>
        <DrawerHeader className="text-left">
          <DrawerTitle className="font-domine text-xl">{title}</DrawerTitle>
          {description && <DrawerDescription>{description}</DrawerDescription>}
        </DrawerHeader>
        <div className="px-4 pb-8 max-h-[70dvh] overflow-y-auto">{children}</div>
      </DrawerContent>
    </Drawer>
  );
}

export const fieldCls =
  "w-full rounded-2xl bg-white border border-[#efe2da] px-4 py-3 text-[15px] placeholder:text-[#b9aaa2] focus:outline-none focus:border-[#f53b2a] focus:ring-4 focus:ring-[#f53b2a]/10 transition";

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="block text-[13px] font-medium text-[#5c5158] mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground mt-1">{hint}</span>}
    </label>
  );
}

export function Chip({ active, children, onClick, testId }: { active?: boolean; children: ReactNode; onClick?: () => void; testId?: string }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.94 }}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        "rounded-full border px-3.5 py-2 text-sm transition-colors",
        active ? "bg-[#f53b2a] border-[#f53b2a] text-white" : "bg-white border-[#efe2da] text-[#4a3f45] hover:border-[#f5b3a9]",
      )}
    >
      {children}
    </motion.button>
  );
}

export const fadeUp = {
  hidden: { opacity: 0, y: 14 },
  show: (i: number = 0) => ({ opacity: 1, y: 0, transition: { delay: i * 0.06, duration: 0.45, ease: [0.22, 1, 0.36, 1] as const } }),
};

export function initials(name?: string | null) {
  return (name || "?")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");
}

export function GlobalKeyframes() {
  return (
    <style>{`
      @keyframes pl-shimmer { 0% { background-position: 200% 0 } 100% { background-position: -200% 0 } }
      @keyframes pl-breathe { 0%,100% { transform: scale(1); opacity: .55 } 50% { transform: scale(1.08); opacity: .9 } }
      @keyframes pl-dash { to { stroke-dashoffset: -400 } }
    `}</style>
  );
}

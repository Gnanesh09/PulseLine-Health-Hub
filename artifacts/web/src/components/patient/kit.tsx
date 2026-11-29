"use client";

import Image from "next/image";
import Link from "next/link";
import { icons, ChevronLeft, ChevronRight, Circle, KeyRound, type LucideIcon } from "lucide-react";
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

/* ------------------------------------------------------------------ */
/* Patient app kit. Every patient screen is built from these pieces so  */
/* spacing, type and states stay identical across the app.             */
/*                                                                      */
/* Spacing: 4 / 8 / 12 / 16 / 24.  Radius: 12 controls, 16 cards,       */
/* 24 sheets.  Type: 22 title, 15 body, 13 secondary, 12 caption.       */
/* ------------------------------------------------------------------ */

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

export function Wordmark({ size = 28, className, href = "/app" }: { size?: number; className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2 w-fit rounded-lg", className)} data-testid="link-wordmark">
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

/* ------------------------------- layout ------------------------------- */

/** Screen title row: optional back link, title, one trailing action. */
export function PageHeader({ title, back, action, meta }: { title: ReactNode; back?: { href: string; label: string }; action?: ReactNode; meta?: ReactNode }) {
  return (
    <div className="mb-4">
      {back && (
        <Link href={back.href} className="-ml-2 mb-1 inline-flex h-11 items-center gap-0.5 rounded-xl px-2 text-[14px] font-medium text-ink-2 hover:text-ink" data-testid="link-back">
          <ChevronLeft className="h-5 w-5" /> {back.label}
        </Link>
      )}
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h1 className="min-w-0 font-domine text-[22px] font-bold leading-tight text-ink lg:text-[26px]">{title}</h1>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </div>
      {meta && <div className="mt-0.5 text-[13px] text-ink-3">{meta}</div>}
    </div>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: ReactNode; eyebrow?: string }) {
  return (
    <div className="mb-2 flex min-h-8 items-center justify-between px-1">
      <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
      {action}
    </div>
  );
}

/** "See all" style link used in section headers. */
export function SeeAll({ href, onClick, label = "See all", testId }: { href?: string; onClick?: () => void; label?: string; testId?: string }) {
  const cls = "tap inline-flex items-center gap-0.5 rounded-lg text-[13px] font-medium text-brand-ink";
  return href ? (
    <Link href={href} className={cls} data-testid={testId}>{label}<ChevronRight className="h-3.5 w-3.5" /></Link>
  ) : (
    <button type="button" onClick={onClick} className={cls} data-testid={testId}>{label}<ChevronRight className="h-3.5 w-3.5" /></button>
  );
}

export function Card({ children, className, testId }: { children: ReactNode; className?: string; testId?: string }) {
  return <div className={cn("rounded-2xl border border-line bg-surface shadow-card", className)} data-testid={testId}>{children}</div>;
}

/** A card holding stacked list rows separated by hairlines. */
export function ListGroup({ children, className, testId }: { children: ReactNode; className?: string; testId?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-line bg-surface shadow-card divide-y divide-line", className)} data-testid={testId}>
      {children}
    </div>
  );
}

const ICON_TONES = {
  brand: "bg-brand-soft text-[#e0321f]",
  sun: "bg-warn-soft text-warn",
  ok: "bg-ok-soft text-ok",
  info: "bg-info-soft text-info",
  ink: "bg-subtle text-ink-2",
} as const;
export type IconTone = keyof typeof ICON_TONES;

export function IconTile({ icon: Icon, tone = "brand", size = "md" }: { icon: LucideIcon; tone?: IconTone; size?: "sm" | "md" }) {
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-xl", size === "md" ? "h-10 w-10" : "h-8 w-8 rounded-lg", ICON_TONES[tone])}>
      <Icon className={size === "md" ? "h-[18px] w-[18px]" : "h-4 w-4"} />
    </span>
  );
}

/** The standard list row: leading icon, title, one line of meta, trailing slot. */
export function ListRow({
  icon,
  tone,
  leading,
  title,
  subtitle,
  trailing,
  href,
  onClick,
  chevron = true,
  testId,
  className,
}: {
  icon?: LucideIcon;
  tone?: IconTone;
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  href?: string;
  onClick?: () => void;
  chevron?: boolean;
  testId?: string;
  className?: string;
}) {
  const interactive = !!(href || onClick);
  const inner = (
    <>
      {leading ?? (icon && <IconTile icon={icon} tone={tone} />)}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-medium text-ink">{title}</div>
        {subtitle && <div className="truncate text-[13px] text-ink-3">{subtitle}</div>}
      </div>
      {trailing}
      {interactive && chevron && <ChevronRight className="h-4 w-4 shrink-0 text-ink-3/70" />}
    </>
  );
  const cls = cn(
    "flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left",
    interactive && "transition-colors hover:bg-subtle/60 active:bg-subtle focus-visible:-outline-offset-2",
    className,
  );
  if (href) return <Link href={href} className={cls} data-testid={testId}>{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cls} data-testid={testId}>{inner}</button>;
  return <div className={cls} data-testid={testId}>{inner}</div>;
}

/** Two or three way segmented control used for tabs inside a screen. */
export function Segmented<T extends string>({ value, onChange, options, layoutId }: { value: T; onChange: (v: T) => void; options: { value: NoInfer<T>; label: ReactNode }[]; layoutId: string }) {
  return (
    <div className="flex rounded-xl bg-subtle p-1" role="tablist">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className="relative h-9 flex-1 rounded-[10px] text-[14px] font-medium"
            data-testid={`tab-${o.value}`}
          >
            {active && <motion.span layoutId={layoutId} className="absolute inset-0 rounded-[10px] bg-surface shadow-card" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
            <span className={cn("relative", active ? "text-ink" : "text-ink-3")}>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Horizontal scrolling row of filter chips. */
export function ChipRow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1", className)}>{children}</div>;
}

/* ------------------------------- states ------------------------------- */

export function Shimmer({ className }: { className?: string }) {
  return <div className={cn("rounded-2xl bg-[linear-gradient(90deg,#f3ede9_0%,#faf6f3_50%,#f3ede9_100%)] bg-[length:200%_100%] animate-[pl-shimmer_1.4s_ease-in-out_infinite]", className)} />;
}

export function RowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="skeleton-rows">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
          <Shimmer className="h-10 w-10 rounded-xl" />
          <div className="flex-1 space-y-2"><Shimmer className="h-3.5 w-2/3 rounded-md" /><Shimmer className="h-3 w-1/3 rounded-md" /></div>
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-4 pt-2" data-testid="skeleton-page">
      <Shimmer className="h-7 w-40 rounded-lg" />
      <Shimmer className="h-24" />
      <RowsSkeleton rows={3} />
    </div>
  );
}

export function EmptyState({ title, body, action, icon: Icon = Circle }: { title: string; body?: string; action?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="rounded-2xl border border-dashed border-line-strong bg-surface px-6 py-8 text-center" data-testid="empty-state">
      <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl bg-subtle text-ink-2">
        <Icon className="h-5 w-5" />
      </div>
      <div className="text-[15px] font-semibold text-ink">{title}</div>
      {body && <p className="mx-auto mt-1 max-w-xs text-[13px] text-ink-3">{body}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorState({ onRetry, message }: { onRetry?: () => void; message?: string }) {
  return (
    <div className="rounded-2xl border border-[#ffd6cf] bg-[#fff6f4] px-5 py-6 text-center" data-testid="error-state">
      <div className="text-[15px] font-semibold text-ink">Couldn&apos;t load</div>
      <p className="mt-1 text-[13px] text-ink-3">{message || "Check your connection."}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-3 h-10 rounded-full bg-[#f53b2a] px-5 text-[14px] font-medium text-white" data-testid="button-retry">
          Try again
        </button>
      )}
    </div>
  );
}

export function KeyMissingNote({ keys }: { keys?: string[] | null }) {
  if (!keys || keys.length === 0) return null;
  return (
    <div className="flex items-center gap-2 rounded-xl bg-warn-soft px-3 py-2 text-[12.5px] text-warn" data-testid="note-key-missing">
      <KeyRound className="h-3.5 w-3.5 shrink-0" />
      <span>Limited mode · {keys.join(", ")} not set</span>
    </div>
  );
}

/* ------------------------------ controls ------------------------------ */

export function PillButton({
  children,
  onClick,
  variant = "brand",
  size = "md",
  className,
  disabled,
  type = "button",
  testId,
  ariaLabel,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "brand" | "soft" | "ghost" | "sun" | "ink" | "outline";
  size?: "sm" | "md" | "lg";
  className?: string;
  disabled?: boolean;
  type?: "button" | "submit";
  testId?: string;
  ariaLabel?: string;
}) {
  const styles = {
    brand: "bg-[#f53b2a] text-white hover:bg-[#e2301f]",
    soft: "bg-brand-soft text-brand-ink hover:bg-[#ffe5df]",
    ghost: "bg-transparent text-ink hover:bg-subtle",
    outline: "border border-line-strong bg-surface text-ink hover:bg-subtle",
    sun: "bg-[#ffc83d] text-[#4a3500] hover:bg-[#ffbf1f]",
    ink: "bg-ink text-white hover:bg-[#35303a]",
  }[variant];
  const sizes = { sm: "tap h-9 px-3.5 text-[13px]", md: "h-11 px-4 text-[15px]", lg: "h-12 px-5 text-[15px]" }[size];
  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      type={type}
      disabled={disabled}
      onClick={onClick}
      aria-label={ariaLabel}
      data-testid={testId}
      className={cn("inline-flex items-center justify-center gap-1.5 rounded-full font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none", sizes, styles, className)}
    >
      {children}
    </motion.button>
  );
}

/** Round icon-only button with a 44px target. */
export function IconButton({ icon: Icon, label, onClick, href, variant = "plain", testId, className }: { icon: LucideIcon; label: string; onClick?: () => void; href?: string; variant?: "plain" | "brand" | "soft"; testId?: string; className?: string }) {
  const cls = cn(
    "grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors",
    variant === "brand" && "bg-[#f53b2a] text-white hover:bg-[#e2301f]",
    variant === "soft" && "bg-subtle text-ink hover:bg-line",
    variant === "plain" && "text-ink-2 hover:bg-subtle",
    className,
  );
  if (href) return <Link href={href} aria-label={label} className={cls} data-testid={testId}><Icon className="h-5 w-5" /></Link>;
  return <button type="button" aria-label={label} onClick={onClick} className={cls} data-testid={testId}><Icon className="h-5 w-5" /></button>;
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
    <Drawer open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
      <DrawerContent className={cn("pl-app mx-auto max-w-lg rounded-t-3xl border-line bg-surface", elevated && "z-[100]")} overlayClassName={elevated ? "z-[95]" : undefined}>
        <DrawerHeader className="px-5 pb-2 pt-3 text-left">
          <DrawerTitle className="text-[18px] font-semibold text-ink">{title}</DrawerTitle>
          {description && <DrawerDescription className="truncate text-[13px] text-ink-3">{description}</DrawerDescription>}
        </DrawerHeader>
        <div className="max-h-[75dvh] overflow-y-auto px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-2">{children}</div>
      </DrawerContent>
    </Drawer>
  );
}

export const fieldCls =
  "w-full h-12 rounded-xl bg-surface border border-line-strong px-4 text-[15px] text-ink placeholder:text-[#a89c95] focus:outline-none focus:border-[#f53b2a] focus:ring-4 focus:ring-[#f53b2a]/10 transition";

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-ink-2">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[12px] text-ink-3">{hint}</span>}
    </label>
  );
}

export function Chip({ active, children, onClick, testId }: { active?: boolean; children: ReactNode; onClick?: () => void; testId?: string }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.95 }}
      onClick={onClick}
      aria-pressed={active}
      data-testid={testId}
      className={cn(
        "tap inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[14px] transition-colors",
        active ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink-2 hover:border-ink-3",
      )}
    >
      {children}
    </motion.button>
  );
}

export function StatusBadge({ tone = "ink", children, testId }: { tone?: "brand" | "sun" | "ok" | "info" | "ink"; children: ReactNode; testId?: string }) {
  const map = {
    brand: "bg-brand-soft text-brand-ink",
    sun: "bg-warn-soft text-warn",
    ok: "bg-ok-soft text-ok",
    info: "bg-info-soft text-info",
    ink: "bg-subtle text-ink-2",
  };
  return <span className={cn("inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium", map[tone])} data-testid={testId}>{children}</span>;
}

export const fadeUp = {
  hidden: { opacity: 0, y: 8 },
  show: (i: number = 0) => ({ opacity: 1, y: 0, transition: { delay: i * 0.04, duration: 0.35, ease: [0.22, 1, 0.36, 1] as const } }),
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
      @keyframes pl-breathe { 0%,100% { transform: scale(1); opacity: .55 } 50% { transform: scale(1.08); opacity: .9 } }
      @keyframes pl-dash { to { stroke-dashoffset: -400 } }
    `}</style>
  );
}

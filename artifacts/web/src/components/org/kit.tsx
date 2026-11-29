"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { LogOut, Menu, X, KeyRound, Inbox, type LucideIcon } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useLogout, type User } from "@workspace/api-client-react";
import { cn } from "@/lib/utils";

export function Wordmark({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <Link href="/" className="flex items-center gap-2" data-testid="link-wordmark">
      <Image src="/pulselinelogo.png" alt="PulseLine" width={size === "sm" ? 28 : 34} height={size === "sm" ? 28 : 34} className="object-contain" />
      <span className={cn("font-museo font-bold tracking-tight text-[#f53b2a]", size === "sm" ? "text-lg" : "text-2xl")}>pulseline</span>
    </Link>
  );
}

/** The heartbeat line motif used across the org + admin surfaces. */
export function PulseTrace({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 40" className={cn("w-full", className)} fill="none" preserveAspectRatio="none" aria-hidden>
      <path
        d="M0 20 H70 L80 20 L88 6 L98 34 L108 12 L116 20 H240"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pl-trace"
      />
      <style>{`.pl-trace{stroke-dasharray:300;stroke-dashoffset:300;animation:pltrace 2.4s cubic-bezier(.6,.1,.2,1) forwards}@keyframes pltrace{to{stroke-dashoffset:0}}`}</style>
    </svg>
  );
}

export type NavItem = { href: string; label: string; icon: LucideIcon; exact?: boolean; badge?: number };

export function Shell({
  nav,
  user,
  area,
  topRight,
  children,
}: {
  nav: NavItem[];
  user: User | null;
  area: string;
  topRight?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const logout = useLogout();
  const [open, setOpen] = useState(false);

  const isActive = (n: NavItem) => (n.exact ? pathname === n.href : pathname === n.href || pathname.startsWith(n.href + "/"));

  const doLogout = () =>
    logout.mutate(undefined, {
      onSettled: () => {
        qc.clear();
        router.replace("/signin");
      },
    });

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="px-5 pt-6 pb-4">
        <Wordmark />
        <div className="mt-3 flex items-center gap-2">
          <span className="rounded-full bg-[#ffc83d]/30 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#8a5a00]">{area}</span>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 px-3 py-2">
        {nav.map((n) => {
          const active = isActive(n);
          return (
            <Link
              key={n.href}
              href={n.href}
              onClick={() => setOpen(false)}
              data-testid={`nav-${n.label.toLowerCase().replace(/\s+/g, "-")}`}
              className={cn(
                "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
                active ? "text-[#c4271a]" : "text-foreground/70 hover:text-foreground hover:bg-[#fff1ec]",
              )}
            >
              {active && (
                <motion.span layoutId={`nav-pill-${area}`} className="absolute inset-0 rounded-xl bg-[#fff0ea] ring-1 ring-[#f53b2a]/15" transition={{ type: "spring", stiffness: 420, damping: 34 }} />
              )}
              <n.icon className="relative h-[18px] w-[18px]" strokeWidth={active ? 2.2 : 1.8} />
              <span className={cn("relative", active && "font-medium")}>{n.label}</span>
              {!!n.badge && (
                <span className="relative ml-auto rounded-full bg-[#f53b2a] px-1.5 text-[10px] font-semibold leading-5 text-white">{n.badge}</span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="m-3 rounded-2xl border border-[#f3e4dc] bg-white/70 p-3">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-[#ffc83d] to-[#ff8a5c] text-sm font-semibold text-white">
            {(user?.name ?? "?").split(" ").map((s) => s[0]).slice(0, 2).join("")}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium" data-testid="text-user-name">{user?.name}</div>
            <div className="truncate text-xs text-muted-foreground">{user?.organizationName ?? user?.email}</div>
          </div>
          <button onClick={doLogout} className="rounded-lg p-2 text-muted-foreground hover:bg-[#fff0ea] hover:text-[#f53b2a]" data-testid="button-logout" aria-label="Sign out">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] bg-[#fdf9f6]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-[#f1e3da] bg-[#fbf5f0] lg:block">{sidebar}</aside>
      <AnimatePresence>
        {open && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-[#2a1410]/30 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
            <motion.aside className="fixed inset-y-0 left-0 z-50 w-72 bg-[#fbf5f0] lg:hidden" initial={{ x: -300 }} animate={{ x: 0 }} exit={{ x: -300 }} transition={{ type: "spring", damping: 30, stiffness: 300 }}>
              <button className="absolute right-3 top-5 p-2" onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
              {sidebar}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-[#f1e3da]/70 bg-[#fdf9f6]/80 px-4 backdrop-blur-md sm:px-8">
          <button className="rounded-lg p-2 lg:hidden" onClick={() => setOpen(true)} data-testid="button-menu" aria-label="Open menu"><Menu className="h-5 w-5" /></button>
          <div className="lg:hidden"><Wordmark size="sm" /></div>
          <div className="ml-auto flex items-center gap-2">{topRight}</div>
        </header>
        <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-8 sm:py-8">{children}</main>
      </div>
    </div>
  );
}

export function PageHeader({ eyebrow, title, sub, actions }: { eyebrow?: string; title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#f53b2a]">{eyebrow}</div>}
        <h1 className="font-domine text-[28px] font-bold leading-tight tracking-tight text-[#24130f] sm:text-[34px]">{title}</h1>
        {sub && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </motion.div>
  );
}

export function Panel({ title, icon: Icon, action, children, className, tone = "plain", testId }: { title?: ReactNode; icon?: LucideIcon; action?: ReactNode; children: ReactNode; className?: string; tone?: "plain" | "sun" | "rose"; testId?: string }) {
  return (
    <section
      data-testid={testId}
      className={cn(
        "rounded-[20px] border p-5",
        tone === "plain" && "border-[#f1e3da] bg-white shadow-[0_1px_0_#f1e3da,0_12px_30px_-22px_rgba(140,50,20,0.25)]",
        tone === "sun" && "border-[#ffe3a3] bg-[#fffaf0]",
        tone === "rose" && "border-[#ffd6cf] bg-[#fff5f2]",
        className,
      )}
    >
      {(title || action) && (
        <div className="mb-4 flex items-center gap-2">
          {Icon && <Icon className="h-4 w-4 text-[#f53b2a]" />}
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-[#5b3a30]">{title}</h2>
          <div className="ml-auto">{action}</div>
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, icon: Icon, accent = "red", i = 0, testId }: { label: string; value: ReactNode; hint?: ReactNode; icon?: LucideIcon; accent?: "red" | "sun" | "ink" | "mint"; i?: number; testId?: string }) {
  const tones = {
    red: "bg-[#fff0ea] text-[#f53b2a]",
    sun: "bg-[#fff4d6] text-[#b07600]",
    ink: "bg-[#f3ece8] text-[#3d2a24]",
    mint: "bg-[#e7f6ef] text-[#1f8a5b]",
  };
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: i * 0.05, duration: 0.4 }}
      className="rounded-[20px] border border-[#f1e3da] bg-white p-4 shadow-[0_12px_30px_-24px_rgba(140,50,20,0.3)]"
      data-testid={testId}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        {Icon && <span className={cn("grid h-8 w-8 place-items-center rounded-xl", tones[accent])}><Icon className="h-4 w-4" /></span>}
      </div>
      <div className="mt-2 font-domine text-3xl font-bold tabular-nums text-[#24130f]">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </motion.div>
  );
}

const PILL_TONES: Record<string, string> = {
  red: "bg-[#ffe5df] text-[#c4271a] ring-[#f53b2a]/20",
  sun: "bg-[#fff1c9] text-[#8a5a00] ring-[#ffc83d]/40",
  mint: "bg-[#def4e9] text-[#17704a] ring-[#1f8a5b]/20",
  sky: "bg-[#e2f0fb] text-[#1f5f8f] ring-[#2a7bbf]/20",
  ink: "bg-[#f1ebe7] text-[#4b3530] ring-[#4b3530]/10",
  plum: "bg-[#f1e6f7] text-[#6c3a8a] ring-[#6c3a8a]/15",
};

export function Pill({ tone = "ink", children, className, testId }: { tone?: keyof typeof PILL_TONES | string; children: ReactNode; className?: string; testId?: string }) {
  return (
    <span data-testid={testId} className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset", PILL_TONES[tone] ?? PILL_TONES.ink, className)}>
      {children}
    </span>
  );
}

export function urgencyTone(u?: string | null) {
  return u === "emergency" ? "red" : u === "urgent" ? "sun" : u === "routine" ? "sky" : "mint";
}

export function statusTone(s?: string | null) {
  switch (s) {
    case "ok": case "approved": case "succeeded": case "resolved": case "closed": case "ready": case "executed":
      return "mint";
    case "error": case "failed": case "rejected": case "escalated":
      return "red";
    case "pending": case "queued": case "running": case "degraded": case "rate_limited": case "new":
      return "sun";
    case "open": case "acknowledged": case "scheduled":
      return "sky";
    default:
      return "ink";
  }
}

export function KeyMissing({ keys }: { keys?: string[] | null }) {
  if (!keys || keys.length === 0) return null;
  return (
    <div className="flex items-center gap-2 rounded-xl border border-[#ffe3a3] bg-[#fffaf0] px-3 py-2 text-xs text-[#7a5200]" data-testid="notice-key-missing">
      <KeyRound className="h-3.5 w-3.5 shrink-0" />
      AI key not set ({keys.join(", ")}) — running in limited mode
    </div>
  );
}

export function Empty({ title, sub, icon: Icon = Inbox, action }: { title: string; sub?: string; icon?: LucideIcon; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[20px] border border-dashed border-[#efd9cd] bg-[#fffaf7] px-6 py-12 text-center" data-testid="empty-state">
      <div className="relative mb-4">
        <div className="absolute inset-0 -m-3 rounded-full bg-[#ffc83d]/20 blur-md" />
        <div className="relative grid h-12 w-12 place-items-center rounded-2xl bg-white ring-1 ring-[#f1e3da]"><Icon className="h-5 w-5 text-[#f53b2a]" /></div>
      </div>
      <div className="font-domine text-lg font-semibold text-[#24130f]">{title}</div>
      {sub && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{sub}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skel({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-[#f4e9e2]", className)} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-6" data-testid="loading-skeleton">
      <Skel className="h-10 w-72" />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skel key={i} className="h-28" />)}</div>
      <Skel className="h-72" />
    </div>
  );
}

export function ErrorState({ onRetry, message }: { onRetry?: () => void; message?: string }) {
  return (
    <div className="rounded-[20px] border border-[#ffd6cf] bg-[#fff5f2] p-6 text-center" data-testid="error-state">
      <div className="font-domine text-lg font-semibold text-[#8f1d12]">Something didn't load</div>
      <p className="mt-1 text-sm text-[#8f1d12]/70">{message ?? "The line went quiet for a moment."}</p>
      {onRetry && <button onClick={onRetry} className="mt-4 rounded-full bg-[#f53b2a] px-4 py-2 text-sm font-medium text-white hover:bg-[#e0301f]" data-testid="button-retry">Try again</button>}
    </div>
  );
}

export function FullLoader({ label = "Opening your line" }: { label?: string }) {
  return (
    <div className="grid min-h-[100dvh] place-items-center bg-[#fdf9f6]">
      <div className="flex w-56 flex-col items-center gap-4">
        <Image src="/pulselinelogo.png" alt="" width={56} height={56} className="animate-[bounce_2s_ease-in-out_infinite]" />
        <PulseTrace className="h-8 text-[#f53b2a]" />
        <div className="text-sm text-muted-foreground">{label}</div>
      </div>
    </div>
  );
}

export const btn = {
  primary: "inline-flex items-center justify-center gap-2 rounded-full bg-[#f53b2a] px-4 py-2 text-sm font-medium text-white shadow-[0_8px_20px_-10px_rgba(245,59,42,0.8)] transition active:scale-[0.97] hover:bg-[#e0301f] disabled:opacity-50 disabled:pointer-events-none",
  ghost: "inline-flex items-center justify-center gap-2 rounded-full border border-[#efd9cd] bg-white px-4 py-2 text-sm font-medium text-[#3d2a24] transition active:scale-[0.97] hover:bg-[#fff4ef] disabled:opacity-50 disabled:pointer-events-none",
  sun: "inline-flex items-center justify-center gap-2 rounded-full bg-[#ffc83d] px-4 py-2 text-sm font-semibold text-[#3d2400] transition active:scale-[0.97] hover:bg-[#ffbd1f] disabled:opacity-50 disabled:pointer-events-none",
};

export const field = "w-full rounded-xl border border-[#efd9cd] bg-white px-3.5 py-2.5 text-sm placeholder:text-[#b8a29a] focus:border-[#f53b2a] focus:outline-none focus:ring-4 focus:ring-[#f53b2a]/10 transition";

export function fmtUsd(n?: number | null) {
  if (n == null) return "—";
  return n < 0.01 && n > 0 ? `$${n.toFixed(5)}` : `$${n.toFixed(n < 1 ? 4 : 2)}`;
}
export function fmtMs(n?: number | null) {
  if (n == null) return "—";
  return n >= 1000 ? `${(n / 1000).toFixed(2)}s` : `${Math.round(n)}ms`;
}
export function errMsg(e: unknown) {
  const x = e as { data?: { error?: string }; message?: string } | null;
  return x?.data?.error ?? x?.message ?? "Something went wrong";
}

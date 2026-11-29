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
    <Link href="/" className="flex items-center gap-2 rounded-lg" data-testid="link-wordmark">
      <Image src="/pulselinelogo.png" alt="PulseLine" width={size === "sm" ? 26 : 34} height={size === "sm" ? 26 : 34} className="object-contain" priority />
      <span className={cn("font-museo font-bold tracking-tight text-[#f53b2a]", size === "sm" ? "text-[18px]" : "text-2xl")}>pulseline</span>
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
      <div className="flex h-16 items-center gap-2 px-5">
        <Wordmark size="sm" />
        <span className="rounded-md bg-subtle px-1.5 py-0.5 text-[11px] font-medium text-ink-2">{area}</span>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
        {nav.map((n) => {
          const active = isActive(n);
          return (
            <Link
              key={n.href}
              href={n.href}
              onClick={() => setOpen(false)}
              aria-current={active ? "page" : undefined}
              data-testid={`nav-${n.label.toLowerCase().replace(/\s+/g, "-")}`}
              className={cn(
                "flex h-11 items-center gap-3 rounded-xl px-3 text-[14px] transition-colors",
                active ? "bg-brand-soft font-semibold text-brand-ink" : "text-ink-2 hover:bg-subtle hover:text-ink",
              )}
            >
              <n.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={active ? 2.2 : 1.8} />
              <span className="truncate">{n.label}</span>
              {!!n.badge && <span className="ml-auto rounded-full bg-[#f53b2a] px-1.5 text-[11px] font-semibold leading-5 text-white">{n.badge}</span>}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-line p-3">
        <div className="flex items-center gap-3 px-1">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-[13px] font-semibold text-white">
            {(user?.name ?? "?").split(" ").map((s) => s[0]).slice(0, 2).join("")}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-medium text-ink" data-testid="text-user-name">{user?.name}</div>
            <div className="truncate text-[12px] text-ink-3">{user?.organizationName ?? user?.email}</div>
          </div>
          <button onClick={doLogout} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-subtle hover:text-brand-ink" data-testid="button-logout" aria-label="Sign out">
            <LogOut className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="pl-app min-h-[100dvh] bg-canvas text-ink">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-line bg-surface lg:block">{sidebar}</aside>
      <AnimatePresence>
        {open && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-ink/30 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
            <motion.aside role="dialog" aria-modal="true" aria-label="Menu" className="fixed inset-y-0 left-0 z-50 w-[min(288px,85vw)] bg-surface shadow-float lg:hidden" initial={{ x: -300 }} animate={{ x: 0 }} exit={{ x: -300 }} transition={{ type: "spring", damping: 32, stiffness: 320 }}>
              <button className="absolute right-2 top-2.5 grid h-11 w-11 place-items-center rounded-full hover:bg-subtle" onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
              {sidebar}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-canvas/90 px-2 backdrop-blur-md sm:px-6 lg:px-8">
          <button className="grid h-11 w-11 place-items-center rounded-full hover:bg-subtle lg:hidden" onClick={() => setOpen(true)} data-testid="button-menu" aria-label="Open menu"><Menu className="h-5 w-5" /></button>
          <div className="lg:hidden"><Wordmark size="sm" /></div>
          <div className="ml-auto flex min-w-0 items-center gap-2 pr-2 sm:pr-0">{topRight}</div>
        </header>
        <main className="mx-auto w-full max-w-[1280px] px-4 py-5 sm:px-6 lg:px-8 lg:py-7">{children}</main>
      </div>
    </div>
  );
}

/** Page title row. Title left, primary actions right; `sub` is a short meta line. */
export function PageHeader({ eyebrow, title, sub, actions }: { eyebrow?: string; title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        {eyebrow && <div className="mb-0.5 truncate text-[13px] font-medium text-ink-3">{eyebrow}</div>}
        <h1 className="font-domine text-[22px] font-bold leading-tight text-ink sm:text-[26px]">{title}</h1>
        {sub && <div className="mt-1 text-[13px] text-ink-3">{sub}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, icon: Icon, action, children, className, tone = "plain", testId, flush }: { title?: ReactNode; icon?: LucideIcon; action?: ReactNode; children: ReactNode; className?: string; tone?: "plain" | "sun" | "rose"; testId?: string; flush?: boolean }) {
  return (
    <section
      data-testid={testId}
      className={cn(
        "min-w-0 rounded-2xl border",
        flush ? "overflow-hidden" : "p-4",
        tone === "plain" && "border-line bg-surface shadow-card",
        tone === "sun" && "border-[#f6e2ad] bg-[#fffbf0]",
        tone === "rose" && "border-[#fbd9d2] bg-[#fff8f6]",
        className,
      )}
    >
      {(title || action) && (
        <div className={cn("flex min-h-8 items-center gap-2", flush ? "border-b border-line px-4 py-2.5" : "mb-3")}>
          {Icon && <Icon className="h-4 w-4 shrink-0 text-ink-3" />}
          <h2 className="truncate text-[15px] font-semibold text-ink">{title}</h2>
          <div className="ml-auto shrink-0">{action}</div>
        </div>
      )}
      {children}
    </section>
  );
}

/** Small link used in panel headers. */
export function PanelLink({ href, children, testId }: { href: string; children: ReactNode; testId?: string }) {
  return <Link href={href} className="tap inline-flex items-center rounded-lg text-[13px] font-medium text-brand-ink hover:underline" data-testid={testId}>{children}</Link>;
}

export function Stat({ label, value, hint, icon: Icon, accent = "red", testId }: { label: string; value: ReactNode; hint?: ReactNode; icon?: LucideIcon; accent?: "red" | "sun" | "ink" | "mint"; i?: number; testId?: string }) {
  const tones = {
    red: "text-[#e0321f]",
    sun: "text-warn",
    ink: "text-ink-2",
    mint: "text-ok",
  };
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-surface px-4 py-3 shadow-card" data-testid={testId}>
      <div className="flex items-center gap-1.5">
        {Icon && <Icon className={cn("h-4 w-4 shrink-0", tones[accent])} />}
        <span className="truncate text-[13px] text-ink-3">{label}</span>
      </div>
      <div className="mt-1 truncate text-[24px] font-semibold leading-tight tabular-nums text-ink">{value}</div>
      {hint && <div className="truncate text-[12px] text-ink-3">{hint}</div>}
    </div>
  );
}

/** Grid for Stat tiles: 2 columns on phones, up to `cols` on desktop. */
export function StatGrid({ children, cols = 4 }: { children: ReactNode; cols?: 3 | 4 | 5 | 6 }) {
  const lg = { 3: "lg:grid-cols-3", 4: "lg:grid-cols-4", 5: "lg:grid-cols-5", 6: "lg:grid-cols-6" }[cols];
  return <div className={cn("no-scrollbar -mx-4 mb-5 flex gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:px-0 sm:pb-0 [&>*]:w-[148px] [&>*]:shrink-0 sm:[&>*]:w-auto", lg)}>{children}</div>;
}

const PILL_TONES: Record<string, string> = {
  red: "bg-brand-soft text-brand-ink",
  sun: "bg-warn-soft text-warn",
  mint: "bg-ok-soft text-ok",
  sky: "bg-info-soft text-info",
  ink: "bg-subtle text-ink-2",
  plum: "bg-[#f3eaf8] text-[#6c3a8a]",
};

export function Pill({ tone = "ink", children, className, testId }: { tone?: keyof typeof PILL_TONES | string; children: ReactNode; className?: string; testId?: string }) {
  return (
    <span data-testid={testId} className={cn("inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium", PILL_TONES[tone] ?? PILL_TONES.ink, className)}>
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
    <div className="flex items-center gap-2 rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-warn" data-testid="notice-key-missing">
      <KeyRound className="h-3.5 w-3.5 shrink-0" />
      Limited mode · {keys.join(", ")} not set
    </div>
  );
}

export function Empty({ title, sub, icon: Icon = Inbox, action }: { title: string; sub?: string; icon?: LucideIcon; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line-strong bg-surface px-6 py-10 text-center" data-testid="empty-state">
      <div className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-subtle text-ink-2"><Icon className="h-5 w-5" /></div>
      <div className="text-[15px] font-semibold text-ink">{title}</div>
      {sub && <p className="mt-1 max-w-sm text-[13px] text-ink-3">{sub}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skel({ className }: { className?: string }) {
  return <div className={cn("rounded-xl bg-[linear-gradient(90deg,#f3ede9_0%,#faf6f3_50%,#f3ede9_100%)] bg-[length:200%_100%] animate-[pl-shimmer_1.4s_ease-in-out_infinite]", className)} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-5" data-testid="loading-skeleton">
      <Skel className="h-8 w-56" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skel key={i} className="h-[76px] rounded-2xl" />)}</div>
      <Skel className="h-72 rounded-2xl" />
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="loading-skeleton">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
          <Skel className="h-9 w-9 rounded-full" />
          <div className="flex-1 space-y-2"><Skel className="h-3.5 w-1/3 rounded-md" /><Skel className="h-3 w-1/4 rounded-md" /></div>
          <Skel className="h-5 w-16 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function ErrorState({ onRetry, message }: { onRetry?: () => void; message?: string }) {
  return (
    <div className="rounded-2xl border border-[#fbd9d2] bg-[#fff8f6] p-6 text-center" data-testid="error-state">
      <div className="text-[15px] font-semibold text-ink">Couldn&apos;t load</div>
      <p className="mt-1 text-[13px] text-ink-3">{message ?? "Check your connection."}</p>
      {onRetry && <button onClick={onRetry} className={cn(btn.primary, "mt-4")} data-testid="button-retry">Try again</button>}
    </div>
  );
}

export function FullLoader({ label }: { label?: string }) {
  return (
    <div className="grid min-h-[100dvh] place-items-center bg-canvas">
      <div className="flex w-48 flex-col items-center gap-3">
        <Image src="/pulselinelogo.png" alt="" width={48} height={48} className="animate-[bounce_2s_ease-in-out_infinite]" />
        <PulseTrace className="h-6 text-[#f53b2a]" />
        {label && <div className="sr-only">{label}</div>}
      </div>
    </div>
  );
}

/* ------------------------- responsive table ------------------------- */

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Extra classes for both th and td (e.g. width, alignment). */
  className?: string;
  /** Hide this column inside the mobile card (e.g. it's already in the card title). */
  hideOnCard?: boolean;
};

/**
 * A table at md and up, a stack of cards below. `cardTitle` renders the top of
 * each card; the remaining columns become label/value pairs.
 */
export function ResponsiveTable<T>({
  rows,
  columns,
  rowKey,
  cardTitle,
  rowHref,
  onRowClick,
  rowTestId,
  testId,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string | number;
  cardTitle: (row: T) => ReactNode;
  rowHref?: (row: T) => string;
  onRowClick?: (row: T) => void;
  rowTestId?: (row: T) => string;
  testId?: string;
}) {
  const router = useRouter();
  const go = (r: T) => {
    if (onRowClick) onRowClick(r);
    else if (rowHref) router.push(rowHref(r));
  };
  const clickable = !!(onRowClick || rowHref);
  const cardCols = columns.filter((c) => !c.hideOnCard);

  return (
    <div data-testid={testId}>
      <div className="hidden overflow-hidden rounded-2xl border border-line bg-surface shadow-card md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]">
            <thead>
              <tr className="border-b border-line bg-subtle/60 text-left">
                {columns.map((c) => <th key={c.key} className={cn("whitespace-nowrap px-4 py-2.5 text-[12px] font-medium text-ink-3", c.className)}>{c.header}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr
                  key={rowKey(r)}
                  onClick={clickable ? () => go(r) : undefined}
                  className={cn(clickable && "cursor-pointer hover:bg-subtle/50")}
                  data-testid={rowTestId?.(r)}
                >
                  {columns.map((c, ci) => (
                    <td key={c.key} className={cn("px-4 py-3 align-middle", c.className)}>
                      {ci === 0 && rowHref && !onRowClick ? (
                        <Link href={rowHref(r)} onClick={(e) => e.stopPropagation()} className="block rounded-lg outline-offset-2" data-testid={rowTestId ? `${rowTestId(r)}-link` : undefined}>{c.cell(r)}</Link>
                      ) : ci === 0 && onRowClick ? (
                        <button type="button" onClick={(e) => { e.stopPropagation(); onRowClick(r); }} className="block w-full rounded-lg text-left outline-offset-2">{c.cell(r)}</button>
                      ) : c.cell(r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <ul className="space-y-2 md:hidden">
        {rows.map((r) => {
          const body = (
            <>
              <div className="min-w-0">{cardTitle(r)}</div>
              {cardCols.length > 0 && (
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-line pt-2 sm:grid-cols-3">
                  {cardCols.map((c) => (
                    <div key={c.key} className="min-w-0">
                      <dt className="text-[12px] text-ink-3">{c.header}</dt>
                      <dd className="min-w-0 break-words text-[13px] text-ink">{c.cell(r)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </>
          );
          const cls = "block w-full rounded-2xl border border-line bg-surface p-3.5 text-left shadow-card";
          return (
            <li key={rowKey(r)} data-testid={rowTestId ? `${rowTestId(r)}-card` : undefined}>
              {rowHref && !onRowClick ? (
                <Link href={rowHref(r)} className={cn(cls, "hover:border-line-strong")}>{body}</Link>
              ) : onRowClick ? (
                <button type="button" onClick={() => onRowClick(r)} className={cn(cls, "hover:border-line-strong")}>{body}</button>
              ) : (
                <div className={cls}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Horizontal filter chips used above lists. */
export function FilterChips<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: NoInfer<T>; label: ReactNode; count?: number }[] }) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:flex-wrap sm:px-0">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={active}
            className={cn("tap inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] transition-colors", active ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink-2 hover:border-ink-3")}
            data-testid={`filter-${o.value}`}
          >
            {o.label}
            {o.count != null && <span className={cn("tabular-nums", active ? "text-white/70" : "text-ink-3")}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export const btn = {
  primary: "inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[#f53b2a] px-4 text-[14px] font-medium text-white transition hover:bg-[#e2301f] active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none",
  ghost: "inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-line-strong bg-surface px-4 text-[14px] font-medium text-ink transition hover:bg-subtle active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none",
  sun: "inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[#ffc83d] px-4 text-[14px] font-semibold text-[#3d2400] transition hover:bg-[#ffbd1f] active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none",
  icon: "grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-2 transition hover:bg-subtle hover:text-ink disabled:opacity-50",
};

export const field = "w-full h-11 rounded-xl border border-line-strong bg-surface px-3.5 text-[14px] text-ink placeholder:text-[#a89c95] focus:border-[#f53b2a] focus:outline-none focus:ring-4 focus:ring-[#f53b2a]/10 transition";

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

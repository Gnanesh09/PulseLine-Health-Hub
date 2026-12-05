"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ShieldCheck } from "lucide-react";
import {
  getListAgentActionsQueryKey,
  useGetMyProfile,
  useGetUiConfig,
  useListAgentActions,
} from "@workspace/api-client-react";
import { useAreaGuard } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { GlobalKeyframes, PulseGlyph, Wordmark, iconByName, initials } from "@/components/patient/kit";
import { SosHeaderButton, SosProvider } from "@/components/patient/sos";

const FALLBACK_NAV = [
  { id: "home", label: "Home", icon: "house", route: "/app", visible: true },
  { id: "timeline", label: "Pulse Line", icon: "activity", route: "/app/timeline", visible: true },
  { id: "ai", label: "Ask AI", icon: "sparkles", route: "/app/ai", visible: true },
  { id: "records", label: "Records", icon: "folder-heart", route: "/app/records", visible: true },
  { id: "care", label: "Care", icon: "stethoscope", route: "/app/care", visible: true },
];

function Loading() {
  return (
    <div className="grid min-h-[100dvh] place-items-center bg-canvas">
      <GlobalKeyframes />
      <div className="flex flex-col items-center gap-3">
        <Image src="/pulselinelogo2.png" alt="" width={56} height={56} className="animate-[pl-breathe_1.8s_ease-in-out_infinite]" />
        <PulseGlyph className="h-6 w-32" animate />
      </div>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const nav = useGetUiConfig("patient_nav");
  const profile = useGetMyProfile();
  const pending = useListAgentActions({ status: "pending" }, { query: { queryKey: getListAgentActionsQueryKey({ status: "pending" }), refetchInterval: 30000 } });
  const items = (nav.data?.navItems?.length ? nav.data.navItems : FALLBACK_NAV).filter((n) => n.visible);
  const pendingCount = pending.data?.length ?? 0;
  const isActive = (r: string) => (r === "/app" ? pathname === "/app" : !!pathname?.startsWith(r));
  const name = profile.data?.name;

  const approvals = pendingCount > 0 && (
    <Link href="/app/ai?tab=approvals" data-testid="pill-pending-approvals" className="tap inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-warn-soft px-3 text-[13px] font-medium text-warn">
      <ShieldCheck className="h-4 w-4 shrink-0" /> {pendingCount}<span className="max-[420px]:sr-only"> to approve</span>
    </Link>
  );

  return (
    <div className="pl-app min-h-[100dvh] bg-canvas text-ink [--pl-dock:76px] lg:[--pl-dock:0px]">
      <GlobalKeyframes />

      {/* Desktop: compact sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-surface lg:flex" data-testid="nav-side">
        <div className="flex items-center justify-between gap-2 px-5 pb-4 pt-5"><Wordmark size={28} /><SosHeaderButton /></div>
        <nav className="flex-1 space-y-1 px-3">
          {items.map((it) => {
            const Icon = iconByName(it.icon);
            const active = isActive(it.route);
            return (
              <Link
                key={it.id}
                href={it.route}
                aria-current={active ? "page" : undefined}
                className={cn("flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors", active ? "bg-brand-soft font-semibold text-brand-ink" : "text-ink-2 hover:bg-subtle")}
                data-testid={`nav-side-${it.id}`}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.2 : 1.8} />
                {it.label}
              </Link>
            );
          })}
        </nav>
        <div className="space-y-2 border-t border-line p-3">
          {approvals}
          <Link href="/app/profile" className={cn("flex h-14 items-center gap-3 rounded-xl px-2 hover:bg-subtle", isActive("/app/profile") && "bg-subtle")} data-testid="link-side-profile">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#f53b2a] text-[14px] font-semibold text-white">{initials(name)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium text-ink">{name ?? "Profile"}</span>
              <span className="block text-[12px] text-ink-3">Profile</span>
            </span>
          </Link>
        </div>
      </aside>

      <div className="lg:pl-60">
        {/* Phone: slim top bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line/60 bg-canvas/90 px-4 backdrop-blur-xl lg:hidden" data-testid="bar-top">
          <div className="min-w-0 shrink"><Wordmark size={26} /></div>
          <div className="flex shrink-0 items-center gap-2">
            <SosHeaderButton />
            {approvals}
            <Link href="/app/profile" data-testid="link-avatar" aria-label="Profile" className="grid h-11 w-11 place-items-center rounded-full">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-[#f53b2a] text-[13px] font-semibold text-white">{initials(name)}</span>
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[720px] px-4 pb-[calc(var(--pl-dock)+24px)] pt-3 lg:px-8 lg:pb-12 lg:pt-8">{children}</main>
      </div>

      {/* Phone: bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden" data-testid="nav-bottom">
        <div className="mx-auto flex max-w-[560px]">
          {items.map((it) => {
            const Icon = iconByName(it.icon);
            const active = isActive(it.route);
            return (
              <Link key={it.id} href={it.route} aria-current={active ? "page" : undefined} className="relative flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1" data-testid={`nav-${it.id}`}>
                {active && <motion.span layoutId="nav-pill" className="absolute top-0 h-0.5 w-8 rounded-full bg-[#f53b2a]" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <Icon className={cn("h-[22px] w-[22px]", active ? "text-[#f53b2a]" : "text-ink-3")} strokeWidth={active ? 2.2 : 1.8} />
                <span className={cn("max-w-full truncate px-1 text-[11px]", active ? "font-semibold text-brand-ink" : "text-ink-3")}>{it.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default function PatientLayout({ children }: { children: ReactNode }) {
  const { ready, user } = useAreaGuard("patient");
  const router = useRouter();
  // Same rule as the mobile app: a patient who hasn't finished setup goes back to onboarding.
  const needsOnboarding = ready && !!user && !user.onboardingComplete;
  useEffect(() => {
    if (needsOnboarding) router.replace("/onboarding");
  }, [needsOnboarding, router]);
  if (!ready || needsOnboarding) return <Loading />;
  return (
    <SosProvider>
      <Shell>{children}</Shell>
    </SosProvider>
  );
}

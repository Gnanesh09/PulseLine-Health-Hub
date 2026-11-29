"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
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
import { NudgeDock } from "@/components/patient/NudgeCard";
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
    <div className="min-h-[100dvh] grid place-items-center bg-[#fdf8f4]">
      <GlobalKeyframes />
      <div className="flex flex-col items-center gap-4">
        <Image src="/pulselinelogo2.png" alt="" width={64} height={64} className="animate-[pl-breathe_1.8s_ease-in-out_infinite]" />
        <PulseGlyph className="w-40 h-8" animate />
        <div className="text-sm text-muted-foreground">Opening your health line</div>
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
  const isActive = (r: string) => (r === "/app" ? pathname === "/app" : pathname?.startsWith(r));

  return (
    <div className="min-h-[100dvh] bg-[#f6eee8] lg:bg-[radial-gradient(circle_at_15%_20%,#ffe9c2_0,transparent_40%),radial-gradient(circle_at_85%_80%,#ffd9d2_0,transparent_45%),#f6eee8]">
      <GlobalKeyframes />
      <div className="relative mx-auto min-h-[100dvh] max-w-[560px] bg-[#fdf8f4] lg:my-0 lg:shadow-[0_0_80px_-30px_rgba(120,40,20,0.35)]">
        <header className="sticky top-0 z-30 flex items-center justify-between px-5 pt-4 pb-3 bg-[#fdf8f4]/85 backdrop-blur-xl" data-testid="bar-top">
          <Wordmark size={30} />
          <div className="flex items-center gap-2">
            <SosHeaderButton />
            {pendingCount > 0 && (
              <Link href="/app/ai?tab=approvals" data-testid="pill-pending-approvals" className="inline-flex items-center gap-1 rounded-full bg-[#fff1cc] px-2.5 py-1.5 text-[12px] font-medium text-[#7a5a00]">
                <ShieldCheck className="h-3.5 w-3.5" /> {pendingCount} to approve
              </Link>
            )}
            <Link href="/app/profile" data-testid="link-avatar" className="grid h-10 w-10 place-items-center rounded-full bg-[#f53b2a] text-white font-museo font-bold ring-4 ring-[#ffe8a3]">
              {initials(profile.data?.name)}
            </Link>
          </div>
        </header>

        <main className="px-4 pb-48">{children}</main>

        <div className="fixed inset-x-0 bottom-0 z-40 pointer-events-none">
          <div className="mx-auto max-w-[560px] px-3 pb-[max(12px,env(safe-area-inset-bottom))] space-y-2">
            <NudgeDock />
            <nav className="pointer-events-auto flex items-center justify-around rounded-[28px] bg-white/90 backdrop-blur-xl border border-[#f0e2d9] px-2 py-2 shadow-[0_20px_40px_-20px_rgba(120,40,20,0.35)]" data-testid="nav-bottom">
              {items.map((it) => {
                const Icon = iconByName(it.icon);
                const active = isActive(it.route);
                return (
                  <Link key={it.id} href={it.route} className="relative flex flex-1 flex-col items-center gap-0.5 py-1.5" data-testid={`nav-${it.id}`}>
                    {active && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-[20px] bg-[#fff1ee]" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                    <Icon className={cn("relative h-[21px] w-[21px] transition-colors", active ? "text-[#f53b2a]" : "text-[#8b7f85]")} strokeWidth={active ? 2.3 : 1.8} />
                    <span className={cn("relative text-[10.5px]", active ? "text-[#c4281a] font-semibold" : "text-[#8b7f85]")}>{it.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PatientLayout({ children }: { children: ReactNode }) {
  const { ready } = useAreaGuard("patient");
  if (!ready) return <Loading />;
  return (
    <SosProvider>
      <Shell>{children}</Shell>
    </SosProvider>
  );
}

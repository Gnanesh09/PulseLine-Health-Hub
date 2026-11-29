"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import Grainient from "@/components/landing/Grainient";

export function AuthFrame({ children, headline, eyebrow }: { children: ReactNode; headline: string; eyebrow: string }) {
  return (
    <main className="min-h-[100dvh] bg-[#fdf8f4] text-[#231f24] grid lg:grid-cols-2">
      <div className="hidden lg:flex relative overflow-hidden p-12 flex-col justify-between border-r border-[#f1e4dc]">
        <div className="absolute inset-0 z-0">
          <Grainient colors={["#120f17", "#450311", "#b40922", "#fb245c", "#f7bcbc"]} lightMode={true} angle={23} flow={1.2} silk={0} grainAmount={0} bands={2} scale={0.8} grainSize={0.5} contrast={1.08} saturation={1.25} />
        </div>
        <Link href="/" className="relative z-10 flex items-center gap-3 w-fit" data-testid="link-home">
          <Image src="/pulselinelogo2.png" alt="PulseLine" width={38} height={38} priority className="object-contain" />
          <span className="font-museo text-2xl font-bold tracking-tight text-[#f53b2a]">pulseline</span>
        </Link>
        <div className="relative z-10 max-w-lg">
          <span className="font-museo uppercase tracking-[0.22em] text-xs font-semibold text-rose-700 block mb-4">{eyebrow}</span>
          <h2 className="font-domine text-4xl xl:text-5xl font-bold leading-[1.15] mb-5">{headline}</h2>
          <p className="font-homemade_apple text-lg text-[#4a3f45]">Healthcare shouldn&apos;t restart every time you change hospitals.</p>
        </div>
        <div className="relative z-10 flex items-center gap-6 text-xs font-medium text-[#4a3f45]">
          <span>ABHA Ready</span><span className="h-1 w-1 rounded-full bg-[#4a3f45]/50" />
          <span>Encrypted</span><span className="h-1 w-1 rounded-full bg-[#4a3f45]/50" />
          <span>Voice first</span>
        </div>
      </div>
      <div className="flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-20">
        <div className="w-full max-w-md mx-auto">
          <Link href="/" className="lg:hidden flex items-center gap-2.5 mb-10 w-fit" data-testid="link-home-mobile">
            <Image src="/pulselinelogo2.png" alt="PulseLine" width={34} height={34} priority className="object-contain" />
            <span className="font-museo text-xl font-bold tracking-tight text-[#f53b2a]">pulseline</span>
          </Link>
          {children}
        </div>
      </div>
    </main>
  );
}

export const authInput =
  "w-full rounded-2xl bg-white border border-[#efe2da] px-4 py-3.5 placeholder:text-[#b9aaa2] focus:outline-none focus:border-[#f53b2a] focus:ring-4 focus:ring-[#f53b2a]/10 transition-all";

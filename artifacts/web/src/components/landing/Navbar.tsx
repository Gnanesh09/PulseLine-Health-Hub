"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";

export default function Navbar() {
  const router = useRouter();
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const handleClick = () => {
    router.push("/signin");
  };

  return (
    <header
      className={`fixed top-0 left-0 w-full z-50 transition-all duration-300 ${
        isScrolled
          ? "bg-white/95 backdrop-blur-md text-slate-900 shadow-sm border-b border-slate-200/70 py-3"
          : "bg-transparent text-slate-900 py-4"
      }`}
    >
      <div className="max-w-7xl mx-auto px-6 flex items-center justify-between">
        {/* Left Side: Brand Logo + Brand Name */}
        <Link href="/" className="flex items-center gap-2.5">
          <Image
            src="/pulselinelogo.png"
            alt="pulseline logo"
            width={34}
            height={34}
            priority
            className="object-contain"
          />
          <span className="font-museo text-[#f53b2a] text-2xl font-bold tracking-tight">
            pulseline
          </span>
        </Link>

        {/* Center Navigation Links (Synced to Page Sections) */}
        <nav className="hidden md:flex items-center space-x-8 text-sm font-medium text-slate-700">
          <Link
            href="#vision"
            className="hover:text-[#f53b2a] transition-colors"
          >
            Mission
          </Link>
          <Link href="#film" className="hover:text-[#f53b2a] transition-colors">
            OPD Scan
          </Link>
          <Link
            href="#pulseline-ai"
            className="hover:text-[#f53b2a] transition-colors"
          >
            Pulseline AI
          </Link>
        </nav>

        {/* Right CTA Button */}
        <button
          type="button"
          onClick={handleClick}
          className={`px-5 py-2 rounded-full text-sm font-medium border transition-colors cursor-pointer ${
            isScrolled
              ? "border-slate-900 bg-slate-900 text-white hover:bg-[#f53b2a] hover:border-[#f53b2a]"
              : "border-slate-900 text-slate-900 hover:bg-slate-900 hover:text-white"
          }`}
        >
          Get Started
        </button>
      </div>
    </header>
  );
}

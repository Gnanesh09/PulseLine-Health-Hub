"use client";

import { useRef, useState, useLayoutEffect, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

interface PulselineAISectionProps {
  videoSrc?: string;
  poster?: string;
}

interface AgenticCard {
  id: string;
  tag: string;
  title: string;
  description: string;
  illustration: ReactNode;
}

const AGENTIC_CARDS: AgenticCard[] = [
  {
    id: "voice-intent",
    tag: "Natural Symptom Intake",
    title: "Just speak or type what you feel",
    description:
      "Describe symptoms in everyday English, Hindi, or Hinglish—no medical jargon needed. Pulseline AI captures duration, severity, and context naturally.",
    /* Replace with your animated logo / illustration */
    illustration: (
      <svg
        viewBox="0 0 80 80"
        fill="none"
        className="w-16 h-16"
        aria-hidden="true"
      >
        <circle
          cx="40"
          cy="40"
          r="28"
          stroke="#fb245c"
          strokeOpacity="0.2"
          strokeWidth="2.5"
        />
        <path
          d="M24 40H30L35 26L42 54L47 34L51 40H56"
          stroke="#fb245c"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: "multi-agent",
    tag: "Autonomous Triage & Routing",
    title: "Multi-agent clinical coordination",
    description:
      "Specialized AI agents cross-check your medical history, flag red-flag symptoms, match the right specialist, and prepare a structured clinical brief before you arrive.",
    /* Replace with your animated logo / illustration */
    illustration: (
      <svg
        viewBox="0 0 80 80"
        fill="none"
        className="w-16 h-16"
        aria-hidden="true"
      >
        <circle cx="40" cy="20" r="7" stroke="#0f172a" strokeWidth="2.5" />
        <circle cx="22" cy="56" r="7" stroke="#fb245c" strokeWidth="2.5" />
        <circle cx="58" cy="56" r="7" stroke="#fb245c" strokeWidth="2.5" />
        <path
          d="M36 26L26 50M44 26L54 50M29 56H51"
          stroke="#0f172a"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: "booking-labs",
    tag: "End-to-End Execution",
    title: "Diagnostics, slots & follow-ups synced",
    description:
      "From booking nearby blood tests to locking an OPD slot and sending automated medication reminders, the agentic loop closes every step without back-and-forth calls.",
    /* Replace with your animated logo / illustration */
    illustration: (
      <svg
        viewBox="0 0 80 80"
        fill="none"
        className="w-16 h-16"
        aria-hidden="true"
      >
        <rect
          x="16"
          y="18"
          width="48"
          height="44"
          rx="12"
          stroke="#0f172a"
          strokeWidth="2.5"
        />
        <path
          d="M30 41L37 48L51 33"
          stroke="#fb245c"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: "doctor-handoff",
    tag: "Zero-Friction Doctor Handoff",
    title: "Your doctor sees the full picture first",
    description:
      "Every symptom log, past report, and AI-synthesized timeline lands cleanly in the doctor’s view—turning a rushed 5-minute visit into focused treatment.",
    /* Replace with your animated logo / illustration */
    illustration: (
      <svg
        viewBox="0 0 80 80"
        fill="none"
        className="w-16 h-16"
        aria-hidden="true"
      >
        <rect
          x="18"
          y="14"
          width="44"
          height="52"
          rx="10"
          stroke="#0f172a"
          strokeWidth="2.5"
        />
        <path
          d="M40 27V39M34 33H46"
          stroke="#fb245c"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M28 49H52M28 56H44"
          stroke="#0f172a"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
];

export default function PulselineAISection({
  videoSrc = "/videos/pulseline-ai.mp4",
  poster,
}: PulselineAISectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const videoStageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const horizontalWrapperRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  const [isMuted, setIsMuted] = useState(true);
  const [videoEnded, setVideoEnded] = useState(false);

  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      // 1. Full-viewport video stage subtle scale-in as it enters
      if (videoStageRef.current) {
        gsap.fromTo(
          videoStageRef.current.querySelector(".ai-video-frame"),
          { scale: 0.94, borderRadius: "2.5rem" },
          {
            scale: 1,
            borderRadius: "1.75rem",
            ease: "power2.out",
            scrollTrigger: {
              trigger: videoStageRef.current,
              start: "top 85%",
              end: "top top",
              scrub: 0.5,
            },
          },
        );
      }

      // 2. Vertical scroll -> Horizontal cards track after video stage
      const wrapper = horizontalWrapperRef.current;
      const track = trackRef.current;

      if (wrapper && track) {
        const getScrollDistance = () =>
          Math.max(0, track.scrollWidth - wrapper.clientWidth + 48);

        gsap.to(track, {
          x: () => -getScrollDistance(),
          ease: "none",
          scrollTrigger: {
            trigger: wrapper,
            start: "top top",
            end: () => `+=${getScrollDistance() + window.innerHeight * 0.35}`,
            pin: true,
            scrub: 0.8,
            invalidateOnRefresh: true,
            anticipatePin: 1,
          },
        });
      }
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  const handleVideoEnded = () => {
    setVideoEnded(true);
    // Smoothly nudge scroll down to the horizontal feature cards once video finishes
    horizontalWrapperRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const handleToggleSound = () => {
    const video = videoRef.current;
    if (!video) return;

    if (isMuted) {
      video.currentTime = 0;
      video.muted = false;
      video.play();
      setIsMuted(false);
      setVideoEnded(false);
    } else {
      video.muted = true;
      setIsMuted(true);
    }
  };

  const handleVideoClick = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play();
      setVideoEnded(false);
    } else {
      video.pause();
    }
  };

  return (
    <section
      ref={sectionRef}
      id="pulseline-ai"
      className="relative bg-primary text-slate-900 border-t border-rose-200/70"
    >
      {/* Ambient Vibrant AI Glow Accents */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 h-[34rem] w-[56rem] rounded-full bg-gradient-to-r from-rose-300/30 via-primary/20 to-amber-200/30 blur-3xl"
      />

      {/* PART 1: Full-Viewport Video Stage */}
      <div
        ref={videoStageRef}
        className="relative min-h-screen flex flex-col justify-center px-5 sm:px-8 lg:px-12 py-12 lg:py-16"
      >
        <div className="max-w-6xl mx-auto w-full">
          {/* Vibrant AI Header */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 lg:mb-8">
            <div>
              <h2 className="font-domine text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-[1.1]">
                Share how you feel. AI coordinates the rest.
              </h2>
            </div>
          </div>

          {/* Full-Section Cinema Frame */}
          {/* Full-Section Netflix Curved Theater Screen */}
          <div className="curved-screen-stage relative w-full">
            <div className="ai-video-frame curved-screen-frame relative w-full h-[64vh] sm:h-[70vh] lg:h-[74vh] overflow-hidden bg-slate-950">
              <video
                ref={videoRef}
                src={videoSrc}
                poster={poster}
                autoPlay
                muted
                playsInline
                preload="metadata"
                onEnded={handleVideoEnded}
                onClick={handleVideoClick}
                className="h-full w-full object-cover cursor-pointer"
              />

              {/* Subtle Edge Curvature Shading */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 shadow-[inset_28px_0_45px_-20px_rgba(0,0,0,0.45),inset_-28px_0_45px_-20px_rgba(0,0,0,0.45)]"
              />

              {/* Bottom Controls */}
              <div className="absolute bottom-6 right-5 sm:bottom-7 sm:right-7 z-20 flex items-center gap-2.5">
                {videoEnded && (
                  <button
                    type="button"
                    onClick={() => {
                      if (videoRef.current) {
                        videoRef.current.currentTime = 0;
                        videoRef.current.play();
                        setVideoEnded(false);
                      }
                    }}
                    className="rounded-full bg-white/95 hover:bg-white text-slate-900 px-4 py-2 text-xs font-semibold shadow-md transition-colors cursor-pointer"
                  >
                    Replay Film
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleToggleSound}
                  aria-label={isMuted ? "Unmute video" : "Mute video"}
                  className="flex items-center gap-2 rounded-full bg-black/55 hover:bg-black/75 text-white backdrop-blur-md border border-white/15 px-4 py-2 text-xs font-medium transition-colors cursor-pointer"
                >
                  {isMuted ? (
                    <>
                      <svg
                        className="h-3.5 w-3.5 text-rose-400"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
                        />
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"
                        />
                      </svg>
                      <span>Unmute</span>
                    </>
                  ) : (
                    <>
                      <svg
                        className="h-3.5 w-3.5 text-rose-400"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
                        />
                      </svg>
                      <span>Sound on</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Curved Screen Ambient Floor Glow */}
            <div
              aria-hidden="true"
              className="mx-auto -mt-3 h-6 w-[88%] rounded-full bg-gradient-to-r from-transparent via-primary/35 to-transparent blur-xl"
            />
          </div>

          {/* Subtle Scroll Cue */}
        </div>
      </div>

      {/* PART 2: Vertical Scroll -> Horizontal Feature Cards Rail */}
      <div
        ref={horizontalWrapperRef}
        className="relative min-h-screen flex flex-col justify-center overflow-hidden py-16"
      >
        <div className="max-w-6xl mx-auto w-full px-5 sm:px-8 lg:px-12 mb-8">
          <span className="font-museo text-xs font-semibold uppercase tracking-[0.22em] text-primary block mb-2">
            How Pulseline AI Orchestrates Care
          </span>
          <h3 className="font-domine text-2xl sm:text-3xl lg:text-4xl font-bold text-slate-900">
            Every step coordinated automatically.
          </h3>
        </div>

        {/* Horizontal Moving Track */}
        <div
          ref={trackRef}
          className="flex items-stretch gap-6 lg:gap-8 px-5 sm:px-8 lg:px-[max(3rem,calc((100vw-72rem)/2+3rem))] w-max"
        >
          {AGENTIC_CARDS.map((card) => (
            <article
              key={card.id}
              className="w-[86vw] sm:w-[34rem] lg:w-[40rem] shrink-0 rounded-[2rem] bg-white/95 backdrop-blur-md border border-rose-200/80 p-6 sm:p-8 lg:p-9 shadow-[0_18px_45px_-15px_rgba(251,36,92,0.12)] hover:border-primary/40 transition-colors"
            >
              <div className="h-full flex flex-col sm:flex-row sm:items-center gap-6 sm:gap-8">
                {/* LEFT: Animated Logo / Illustration Slot */}
                <div className="shrink-0 sm:w-44 lg:w-48 aspect-square rounded-2xl bg-gradient-to-br from-rose-50 via-[#fff1f4] to-amber-50/70 border border-rose-100 flex items-center justify-center p-6">
                  {card.illustration}
                </div>

                {/* RIGHT: Card Content */}
                <div className="flex-1">
                  <span className="font-museo text-[11px] font-semibold uppercase tracking-[0.18em] text-primary block mb-2">
                    {card.tag}
                  </span>
                  <h4 className="font-domine text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-snug mb-2.5">
                    {card.title}
                  </h4>
                  <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                    {card.description}
                  </p>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

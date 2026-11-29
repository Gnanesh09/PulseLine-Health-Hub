"use client";

import { useRef, useState, useLayoutEffect } from "react";
import Image from "next/image";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

interface VideoShowcaseProps {
  src?: string;
  poster?: string;
}

interface FeatureItem {
  id: string;
  title: string;
  description: string;
  image: string;
  imageAlt: string;
}

const FEATURES: FeatureItem[] = [
  {
    id: "recall",
    title: "No more forgotten prescriptions",
    description:
      "Patients walk in without paper files or guesswork—every past medicine and dosage stays ready on their phone.",
    image: "/model-1.png",
    imageAlt: "Digital prescription timeline illustration",
  },
  {
    id: "scan",
    title: "Instant QR consultation sync",
    description:
      "A single scan links the patient’s health record straight to the doctor’s screen with zero manual entry.",
    image: "/model-1.png",
    imageAlt: "QR consultation sync illustration",
  },
  {
    id: "summary",
    title: "Complete history in one place",
    description:
      "Diagnoses, blood reports, and AI-organized medication timelines appear clearly so doctors can focus on care.",
    image: "/model-1.png",
    imageAlt: "Complete medical history summary illustration",
  },
];

export default function VideoShowcase({
  src = "/videos/healthcare-ad.mp4",
  poster,
}: VideoShowcaseProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const videoContainerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isMuted, setIsMuted] = useState(true);

  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      if (videoContainerRef.current) {
        gsap.fromTo(
          videoContainerRef.current,
          { y: 28, scale: 0.97, opacity: 0.85 },
          {
            y: 0,
            scale: 1,
            opacity: 1,
            ease: "power2.out",
            scrollTrigger: {
              trigger: videoContainerRef.current,
              start: "top 88%",
              end: "top 40%",
              scrub: 0.5,
            },
          },
        );
      }

      const cards = gsap.utils.toArray<HTMLElement>(".minimal-feature-card");
      cards.forEach((card) => {
        const iconSlot = card.querySelector<HTMLElement>(".illustration-slot");

        gsap.fromTo(
          card,
          { y: 36, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.75,
            ease: "power3.out",
            scrollTrigger: {
              trigger: card,
              start: "top 86%",
              toggleActions: "play none none reverse",
            },
          },
        );

        if (iconSlot) {
          gsap.fromTo(
            iconSlot,
            { scale: 0.88, opacity: 0 },
            {
              scale: 1,
              opacity: 1,
              duration: 0.85,
              delay: 0.1,
              ease: "power3.out",
              scrollTrigger: {
                trigger: card,
                start: "top 84%",
                toggleActions: "play none none reverse",
              },
            },
          );
        }
      });
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  const handleVideoClick = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play();
    } else {
      video.pause();
    }
  };

  const handleToggleSound = () => {
    const video = videoRef.current;
    if (!video) return;

    if (isMuted) {
      video.currentTime = 0;
      video.muted = false;
      video.play();
      setIsMuted(false);
    } else {
      video.muted = true;
      setIsMuted(true);
    }
  };

  return (
    <section
      ref={sectionRef}
      id="film"
      className="bg-[#faf9f6] border-t border-stone-200/70 py-20 lg:py-28 px-5 sm:px-8 lg:px-12"
    >
      <div className="max-w-5xl mx-auto">
        <div className="max-w-2xl mb-10 lg:mb-12">
          <h2 className="font-domine text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12] mb-3">
            Ek Scan. Poori Medical History.
          </h2>
          <p className="text-base sm:text-lg text-slate-500">
            Less time searching. More time caring.
          </p>
        </div>

        <div
          ref={videoContainerRef}
          className="relative aspect-video max-h-[66vh] w-full overflow-hidden rounded-[1.75rem] lg:rounded-[2rem] bg-slate-950 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.14)]"
        >
          <video
            ref={videoRef}
            src={src}
            poster={poster}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            onClick={handleVideoClick}
            className="h-full w-full object-cover cursor-pointer"
          />

          <button
            type="button"
            onClick={handleToggleSound}
            aria-label={isMuted ? "Unmute video" : "Mute video"}
            className="absolute bottom-4 right-4 sm:bottom-5 sm:right-5 z-10 flex items-center gap-2 rounded-full bg-black/50 hover:bg-black/70 text-white/95 backdrop-blur-md border border-white/15 px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer"
          >
            {isMuted ? (
              <>
                <svg
                  className="h-3.5 w-3.5"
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
                <span>Sound off</span>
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

        <div className="mt-14 lg:mt-20 space-y-5 lg:space-y-6">
          {FEATURES.map((feature) => (
            <div
              key={feature.id}
              className="minimal-feature-card rounded-[1.75rem] bg-white border border-stone-200/80 p-6 sm:p-8 lg:p-9 transition-shadow hover:shadow-[0_12px_36px_-12px_rgba(15,23,42,0.07)]"
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-6 sm:gap-9 lg:gap-12">
                <div className="shrink-0 sm:w-44 lg:w-52 aspect-square sm:aspect-[4/3] rounded-2xl bg-stone-50 border border-stone-100 flex items-center justify-center overflow-hidden">
                  <div className="illustration-slot relative flex items-center justify-center w-full h-full p-4">
                    <Image
                      src={feature.image}
                      alt={feature.imageAlt}
                      fill
                      sizes="(max-width: 640px) 100vw, 208px"
                      className="object-contain "
                    />
                  </div>
                </div>

                <div className="flex-1 max-w-xl">
                  <h3 className="font-domine text-xl sm:text-2xl font-bold text-slate-900 tracking-tight mb-2.5">
                    {feature.title}
                  </h3>
                  <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                    {feature.description}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

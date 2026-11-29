import Navbar from "@/components/landing/Navbar";
import Hero from "@/components/landing/Hero";
import ScrollReveal from "@/components/landing/ScrollReveal";
import VideoShowcase from "@/components/landing/VideoShowcase";
import PulselineAISection from "@/components/landing/PulselineAISection";

export default function Home() {
  return (
    <main>
      {/* Separate Navbar Section */}
      <Navbar />

      {/* Hero Section */}
      <Hero />

      {/* Extra section to enable scrolling */}
      <section
        id="vision"
        className="relative   min-h-screen flex items-center py-32 md:py-48 px-6 md:px-16 text-black"
      >
        <div className="max-w-7xl mx-auto w-full">
          <span className="font-museo uppercase tracking-[0.25em] text-xs md:text-sm text-[#f53b2a] block mb-8">
            Our Mission — Bharat Health Infrastructure
          </span>

          <ScrollReveal
            highlightColor="#f53b2a"
            mode="scrub"
            splitBy="words"
            effect="fade"
            stagger={0.05}
            baseOpacity={0.12}
            baseRotation={2}
            enableBlur={true}
            blurStrength={10}
            wordAnimationEnd="bottom 75%"
            rotationEnd="bottom 75%"
            textClassName="font-museo text-[clamp(2.4rem,5.8vw,5.25rem)] leading-[1.12] tracking-tight font-medium text-black"
          >
            Reimagining healthcare for 1.4 billion lives. From remote village
            clinics to metropolitan hospitals, we are uniting patients, doctors,
            and diagnostics into one connected ecosystem — making quality care
            instant, accessible, and deeply human across every corner of India.
          </ScrollReveal>
        </div>
      </section>

      <VideoShowcase src="/videos/healthcare-ad.mp4" />
      <PulselineAISection videoSrc="/videos/patient_use.mp4" />
    </main>
  );
}

import Grainient from "@/components/landing/Grainient";
import Aurora from "./Aurora";

export default function Hero() {
  return (
    <section className="relative min-h-screen flex items-center justify-center overflow-hidden px-6 pt-24">
      {/* Interactive WebGL Gradient Background */}
      <div className="absolute inset-0 z-0">
        <Aurora
          colorStops={["#ff3f6c", "#ee2432", "#ffd37d"]}
          amplitude={1.4}
          blend={0.5}
          height={0.45}
          speed={9}
          glow={1.2}
          scale={1}
          brightness={1}
          layers={3}
          direction="bottom"
          opacity={1}
          mouseInteraction
          intro
          lightMode={false}
        />
      </div>

      {/* Hero Foreground Content */}
      <div className="relative z-10 max-w-4xl text-center">
        {/* Ribeye Marrow Accent */}
        {/* <span className="font-homemade_apple inline-block px-4 py-1.5 mb-5 font-extrabold text-2xl tracking-wider text-rose-600">
          Launching soon !!
        </span> */}

        {/* Domine Main Headline */}
        <h1 className="font-domine text-5xl md:text-5xl font-semibold text-zinc-800 tracking-tight mb-6">
          Connected Health Care for India
        </h1>

        {/* Default Rubik Body Copy */}
        {/* <p className="text-lg md:text-xl text-white/85 max-w-2xl mx-auto mb-6">
          This body copy uses Rubik by default, paired with custom display and
          handwritten accents across sections.
        </p> */}

        {/* Homemade Apple Cursive Accent */}
        <p className="font-museo text-xl text-rose-800 mb-10">
          Crafted for everyone
        </p>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <button className="font-righteous tracking-wide w-full sm:w-auto px-8 py-4 bg-white text-black rounded-lg hover:bg-rose-50 transition-colors">
            Explore Now
          </button>
          <button className="w-full sm:w-auto px-8 py-4 bg-white/10 text-white font-semibold rounded-lg border border-white/30 backdrop-blur-sm hover:bg-white/20 transition-colors">
            Learn More
          </button>
        </div>
      </div>
    </section>
  );
}

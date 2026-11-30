export default function WhyNow() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-bg text-text font-body">
      <div className="absolute left-[6vw] right-[6vw] top-[7vh]">
        <h1 className="text-[2.9vw] font-bold leading-[1.15] tracking-tight [text-wrap:balance] max-w-[84vw]">The digital rails now exist, but families still lack one readable story and a fast emergency path</h1>
        <div className="mt-[5vh] grid grid-cols-2 gap-x-[4vw] gap-y-[4vh] text-[1.95vw] leading-snug">
          <div className="border-t-[0.4vh] border-primary pt-[2vh]"><div className="text-[1.6vw] font-bold uppercase tracking-[0.1em] text-primary">The rails</div><p className="mt-[1.2vh]">100 crore+ health records are linked to ABHA, and 450+ health tech solutions are integrated with ABDM (PIB, May 2026)</p></div>
          <div className="border-t-[0.4vh] border-text pt-[2vh]"><div className="text-[1.6vw] font-bold uppercase tracking-[0.1em] text-muted">The gap</div><p className="mt-[1.2vh]">Today's apps store files. They do not read them, act on them, or connect a patient to a hospital in an emergency</p></div>
          <div className="border-t-[0.4vh] border-text pt-[2vh]"><div className="text-[1.6vw] font-bold uppercase tracking-[0.1em] text-muted">The emergency</div><p className="mt-[1.2vh]">In an emergency, families call hospitals one by one, and staff learn allergies and medicines only on arrival</p></div>
          <div className="border-t-[0.4vh] border-primary pt-[2vh]"><div className="text-[1.6vw] font-bold uppercase tracking-[0.1em] text-primary">The enabler</div><p className="mt-[1.2vh]">Low-cost LLMs and real-time voice AI now make an always-on care assistant affordable</p></div>
        </div>
      </div>
      <div className="absolute left-[6vw] right-[6vw] bottom-[3.5vh] flex justify-between text-[1.5vw] text-muted">
        <span>PulseLine · Scaler Hackathon 2026</span>
        <span>3</span>
      </div>
    </div>
  );
}
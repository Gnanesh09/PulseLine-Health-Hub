export default function Product() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-bg text-text font-body">
      <div className="absolute left-[6vw] right-[6vw] top-[7vh]">
        <h1 className="text-[2.9vw] font-bold leading-[1.15] tracking-tight [text-wrap:balance] max-w-[84vw]">PulseLine turns every report, visit and medicine into one timeline that AI keeps up to date</h1>
        <div className="mt-[6vh] relative">
          <div className="absolute left-0 right-0 top-[1.2vw] h-[0.5vh] bg-primary"></div>
          <div className="grid grid-cols-4 gap-[2vw] text-[1.9vw] leading-snug">
            <div><div className="relative w-[2.4vw] h-[2.4vw] rounded-full bg-primary"></div><div className="mt-[3vh] text-[2.3vw] font-bold">Pulse Line</div><p className="mt-[1.2vh]">One lifetime timeline per person, year by year</p></div>
            <div><div className="relative w-[2.4vw] h-[2.4vw] rounded-full bg-bg border-[0.5vh] border-primary"></div><div className="mt-[3vh] text-[2.3vw] font-bold">Snap a report</div><p className="mt-[1.2vh]">AI reads it, extracts the values, flags abnormal results and adds it to the timeline</p></div>
            <div><div className="relative w-[2.4vw] h-[2.4vw] rounded-full bg-bg border-[0.5vh] border-primary"></div><div className="mt-[3vh] text-[2.3vw] font-bold">Pulse ID and QR card</div><p className="mt-[1.2vh]">A doctor scans it and gets an AI brief before the patient sits down</p></div>
            <div><div className="relative w-[2.4vw] h-[2.4vw] rounded-full bg-bg border-[0.5vh] border-primary"></div><div className="mt-[3vh] text-[2.3vw] font-bold">Family circle</div><p className="mt-[1.2vh]">Caregivers follow and manage a parent's health line with consent</p></div>
          </div>
        </div>
      </div>
      <div className="absolute left-[6vw] right-[6vw] bottom-[3.5vh] flex justify-between text-[1.5vw] text-muted">
        <span>PulseLine · Scaler Hackathon 2026</span>
        <span>5</span>
      </div>
    </div>
  );
}
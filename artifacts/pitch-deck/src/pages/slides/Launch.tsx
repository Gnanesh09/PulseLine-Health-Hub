export default function Launch() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-bg text-text font-body">
      <div className="absolute left-0 top-0 w-full h-[21vh] bg-primary"></div>
      <div className="absolute left-[6vw] right-[6vw] top-[5vh] text-bg">
        <h1 className="text-[2.9vw] font-bold leading-[1.15] tracking-tight [text-wrap:balance]">Launch in Bengaluru: start with the people who use it, learn from their feedback, then scale</h1>
      </div>
      <div className="absolute left-[6vw] right-[6vw] top-[25vh] grid grid-cols-3 gap-[2.4vw] text-[1.9vw] leading-[1.28]">
        <div className="border-t-[0.5vh] border-primary pt-[1.4vh]"><div className="text-[2.2vw] font-bold">Phase 1 <span className="text-primary">· months 0-3</span></div><p className="mt-[0.8vh]">Meet hospitals, clinics and diagnostic centres in Bengaluru. Show them PulseLine, explain the need and onboard a first pilot group</p></div>
        <div className="border-t-[0.5vh] border-primary pt-[1.4vh]"><div className="text-[2.2vw] font-bold">Phase 2 <span className="text-primary">· months 3-6</span></div><p className="mt-[0.8vh]">Collect structured feedback from doctors, hospital management and patients living with chronic diseases and their families. Improve the product and add what they ask for</p></div>
        <div className="border-t-[0.5vh] border-primary pt-[1.4vh]"><div className="text-[2.2vw] font-bold">Phase 3 <span className="text-primary">· months 6-12</span></div><p className="mt-[0.8vh]">ABHA and ABDM integration to import existing records, more Indian languages for voice, and expansion across Bengaluru, then other metros</p></div>
      </div>
      <div className="absolute left-[6vw] right-[6vw] bottom-[9vh] grid grid-cols-2 gap-[2.4vw] text-[1.9vw] leading-snug">
        <p className="bg-accent px-[1.6vw] py-[1.1vh]"><span className="font-bold">Revenue:</span> free for patients. Hospitals pay a subscription for the portal, SOS and AI briefs. Labs and pharmacies pay for verified referrals</p>
        <p className="bg-accent px-[1.6vw] py-[1.1vh]"><span className="font-bold">Success metrics:</span> time from SOS to hospital acceptance, records digitised per family, monthly active families, doctor feedback scores</p>
      </div>
      <div className="absolute left-[6vw] right-[6vw] bottom-[3.5vh] flex justify-between text-[1.5vw] text-muted">
        <span>PulseLine · Scaler Hackathon 2026</span>
        <span>10</span>
      </div>
    </div>
  );
}
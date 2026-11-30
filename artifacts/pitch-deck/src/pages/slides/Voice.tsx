export default function Voice() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-primary text-bg font-body">
      <div className="absolute left-[6vw] right-[6vw] top-[7vh]">
        <div className="text-[1.6vw] font-bold uppercase tracking-[0.12em] text-bg/80">Voice AI</div>
        <h1 className="mt-[1.2vh] text-[2.9vw] font-bold leading-[1.15] tracking-tight [text-wrap:balance]">Voice AI makes PulseLine usable by people who will never type: a live care call in English and Hindi</h1>
        <div className="mt-[4.5vh] grid grid-cols-2 gap-x-[4vw] gap-y-[2.6vh] text-[1.9vw] leading-snug">
          <p className="border-t border-bg/40 pt-[1.4vh]"><span className="font-bold">Call PulseLine:</span> a real-time voice call with no button to hold. It replies in about a second and can be interrupted</p>
          <p className="border-t border-bg/40 pt-[1.4vh]">It understands the patient's own medicine and condition names</p>
          <p className="border-t border-bg/40 pt-[1.4vh]">It reads out records, medicines and today's schedule, and finds nearby hospitals with call and directions</p>
          <p className="border-t border-bg/40 pt-[1.4vh]">It adds reminders, medicines and visits only after the patient says "yes, add it"</p>
          <p className="border-t border-bg/40 pt-[1.4vh]">It recognises an emergency mid-call and raises the SOS</p>
          <p className="border-t border-bg/40 pt-[1.4vh]">Doctors can ask a patient's history by voice during a visit</p>
        </div>
      </div>
      <div className="absolute left-[6vw] right-[6vw] bottom-[3.5vh] flex justify-between text-[1.5vw] text-bg/80">
        <span>PulseLine · Scaler Hackathon 2026</span>
        <span>7</span>
      </div>
    </div>
  );
}
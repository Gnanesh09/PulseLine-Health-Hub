const base = import.meta.env.BASE_URL;

export default function Sos() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-bg text-text font-body">
      <div className="absolute left-[6vw] right-[6vw] top-[7vh]">
        <h1 className="text-[2.9vw] font-bold leading-[1.15] tracking-tight [text-wrap:balance] max-w-[84vw]">One tap reaches the nearest 24x7 hospitals in seconds, with the patient's history already on their screen</h1>
      </div>
      <div className="absolute left-[6vw] top-[26vh] w-[45vw] flex flex-col gap-[1.1vh] text-[1.9vw] leading-[1.28]">
        <p>Hold SOS and speak. Safety rules triage first, so AI never delays a red flag</p>
        <p className="border-t border-text/15 pt-[1.1vh]">The 3 nearest 24x7 hospitals are alerted at once. The first to accept gets the case</p>
        <p className="border-t border-text/15 pt-[1.1vh]">Before accepting, the hospital sees the patient's words, voice note, AI brief, allergies, medicines and location</p>
        <p className="border-t border-text/15 pt-[1.1vh]">No answer in 2 minutes passes the SOS to the next hospital. 108 and 112 stay one tap away</p>
        <p className="border-t border-text/15 pt-[1.1vh]">Mild symptoms become a booked visit, not an alarm</p>
      </div>
      <div className="absolute right-[6vw] top-[27vh] w-[39vw]">
        <img src={`${base}shots/sos-hospital-alert.png`} crossOrigin="anonymous" alt="PulseLine hospital-side emergency SOS alert showing patient words, AI brief, allergies, medicines and a 2-minute countdown" className="w-full border border-text/15 shadow-[0_1vh_4vh_rgba(35,31,36,0.15)]" />
        <p className="mt-[1.2vh] text-[1.5vw] text-muted">Hospital view of a live SOS alert</p>
      </div>
      <div className="absolute left-[6vw] right-[6vw] bottom-[3.5vh] flex justify-between text-[1.5vw] text-muted">
        <span>PulseLine · Scaler Hackathon 2026</span>
        <span>6</span>
      </div>
    </div>
  );
}
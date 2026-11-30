export default function Users() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-bg text-text font-body">
      <div className="absolute left-[6vw] right-[6vw] top-[7vh]">
        <h1 className="text-[2.9vw] font-bold leading-[1.15] tracking-tight [text-wrap:balance] max-w-[84vw]">Built for the three people who meet at the moment of care</h1>
        <div className="mt-[5vh] text-[2vw] leading-snug">
          <div className="grid grid-cols-12 gap-[2vw] border-t border-text/20 py-[2.4vh]"><div className="col-span-3 text-[3vw] font-bold text-primary leading-none">Patients</div><p className="col-span-9">Adults with chronic conditions such as diabetes, hypertension and heart disease, and the elderly</p></div>
          <div className="grid grid-cols-12 gap-[2vw] border-t border-text/20 py-[2.4vh]"><div className="col-span-3 text-[3vw] font-bold text-primary leading-none">Caregivers</div><p className="col-span-9">Sons and daughters managing a parent's care, often from another city</p></div>
          <div className="grid grid-cols-12 gap-[2vw] border-t border-text/20 py-[2.4vh]"><div className="col-span-3 text-[3vw] font-bold text-primary leading-none">Providers</div><p className="col-span-9">Hospitals, clinics, diagnostic labs and pharmacies that need a trusted brief and verified patients</p></div>
          <div className="grid grid-cols-12 gap-[2vw] bg-accent px-[1.6vw] py-[2.4vh] mt-[1vh]"><div className="col-span-3 text-[2vw] font-bold uppercase tracking-[0.08em]">First users</div><p className="col-span-9 font-medium">Families of patients over 50 with a chronic condition in Bengaluru</p></div>
        </div>
      </div>
      <div className="absolute left-[6vw] right-[6vw] bottom-[3.5vh] flex justify-between text-[1.5vw] text-muted">
        <span>PulseLine · Scaler Hackathon 2026</span>
        <span>4</span>
      </div>
    </div>
  );
}
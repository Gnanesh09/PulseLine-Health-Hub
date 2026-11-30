export default function Risks() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-bg text-text font-body">
      <div className="absolute left-[6vw] right-[6vw] top-[7vh]">
        <h1 className="text-[2.9vw] font-bold leading-[1.15] tracking-tight [text-wrap:balance] max-w-[84vw]">What PulseLine depends on, and how we reduce each risk</h1>
        <table className="mt-[4vh] w-full text-left text-[1.9vw] leading-snug border-collapse">
          <thead><tr className="border-b-[0.4vh] border-primary text-[1.6vw] uppercase tracking-[0.1em] text-primary"><th className="w-[26%] py-[1.4vh] font-bold">Dependency</th><th className="py-[1.4vh] font-bold">How we reduce the risk</th></tr></thead>
          <tbody>
            <tr className="border-b border-text/15"><td className="py-[2vh] font-bold align-top">Hospital adoption</td><td className="py-[2vh]">The portal is free to start, and SOS brings hospitals verified, pre-briefed patients</td></tr>
            <tr className="border-b border-text/15"><td className="py-[2vh] font-bold align-top">AI providers</td><td className="py-[2vh]">Automatic fallback across models, and a rules engine if every model fails</td></tr>
            <tr className="border-b border-text/15"><td className="py-[2vh] font-bold align-top">Accurate hospital data</td><td className="py-[2vh]">Verified profiles, 24x7 flag and a distance limit for SOS</td></tr>
            <tr className="border-b border-text/15"><td className="py-[2vh] font-bold align-top">Privacy</td><td className="py-[2vh]">Consent-based sharing, built to align with ABDM and the DPDP Act 2023</td></tr>
            <tr><td className="py-[2vh] font-bold align-top">Clinical safety</td><td className="py-[2vh]">PulseLine never diagnoses. It informs and routes, and 108/112 is always available</td></tr>
          </tbody>
        </table>
      </div>
      <div className="absolute left-[6vw] right-[6vw] bottom-[3.5vh] flex justify-between text-[1.5vw] text-muted">
        <span>PulseLine · Scaler Hackathon 2026</span>
        <span>9</span>
      </div>
    </div>
  );
}
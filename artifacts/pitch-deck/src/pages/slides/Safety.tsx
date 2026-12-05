export default function Safety() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-bg text-text font-body">
      <div className="absolute left-[6vw] right-[6vw] top-[7vh]">
        <h1 className="text-[2.9vw] font-bold leading-[1.15] tracking-tight [text-wrap:balance] max-w-[84vw]">Safe by design: AI proposes, people approve, and every AI step is traced</h1>
        <div className="mt-[4.5vh] grid grid-cols-12 gap-[2vw]">
          <div className="col-span-7 flex flex-col gap-[2vh] text-[1.9vw] leading-snug">
            <p>Rule-based safety triage runs first and works even with no API keys</p>
            <p className="border-t border-text/15 pt-[2vh]">Any AI action that changes data waits for the patient's approval</p>
            <p className="border-t border-text/15 pt-[2vh]">Every run is logged with model, fallbacks, latency, cost and eval scores for safety, helpfulness and faithfulness</p>
            <p className="border-t border-text/15 pt-[2vh]"><span className="font-bold">Stack:</span> Next.js, Express, PostgreSQL, Groq (LLMs and vision OCR), ElevenLabs (voice), Pinecone (record search). Runs with one command: docker compose up</p>
          </div>
          <div className="col-span-5 bg-accent px-[2.4vw] py-[3vh]">
            <div className="text-[1.6vw] font-bold uppercase tracking-[0.1em] text-muted">Measured in our build</div>
            <div className="mt-[2.4vh] text-[6.5vw] font-bold text-primary leading-none">3.1 s</div>
            <p className="mt-[1vh] text-[1.9vw]">average AI latency</p>
            <div className="mt-[3vh] text-[5vw] font-bold text-primary leading-none">$0.00015</div>
            <p className="mt-[1vh] text-[1.9vw]">about, per AI run</p>
          </div>
        </div>
      </div>
      <div className="absolute left-[6vw] right-[6vw] bottom-[3.5vh] flex justify-between text-[1.5vw] text-muted">
        <span>PulseLine · Scaler Hackathon 2026</span>
        <span>8</span>
      </div>
    </div>
  );
}
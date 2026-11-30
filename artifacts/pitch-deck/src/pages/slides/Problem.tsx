export default function Problem() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-bg text-text font-body">
      <div className="absolute left-[6vw] right-[6vw] top-[7vh]">
        <h1 className="text-[2.9vw] font-bold leading-[1.15] tracking-tight [text-wrap:balance] max-w-[84vw]">Chronic illness is everywhere in India, but a patient's history is scattered when it matters most</h1>
        <div className="mt-[4vh] grid grid-cols-12 gap-[2vw]">
          <div className="col-span-5 bg-accent px-[2vw] py-[3vh]">
            <div className="flex items-baseline gap-[1.6vw]"><span className="text-[7vw] font-bold text-primary leading-none">101M</span><span className="text-[1.9vw] font-medium">with diabetes</span></div>
            <div className="mt-[3vh] flex items-baseline gap-[1.6vw]"><span className="text-[7vw] font-bold text-primary leading-none">315M</span><span className="text-[1.9vw] font-medium">with high blood pressure</span></div>
          </div>
          <div className="col-span-7 flex flex-col gap-[2.4vh] text-[1.9vw] leading-snug">
            <p>101 million Indians live with diabetes and 315 million with high blood pressure (ICMR-INDIAB, Lancet Diabetes & Endocrinology, 2023)</p>
            <p className="border-t border-text/15 pt-[2.4vh]">Reports sit in paper files, phone photos and separate hospital and lab systems. Nobody holds the whole story</p>
            <p className="border-t border-text/15 pt-[2.4vh]">A primary care visit in India lasts about 2 minutes (BMJ Open, 2017), too short to rebuild a history</p>
            <p className="border-t border-text/15 pt-[2.4vh]">In a heart attack, Indian registries record more than <span className="font-bold text-primary">5 hours</span> from first symptom to a treatment-ready centre</p>
          </div>
        </div>
      </div>
      <div className="absolute left-[6vw] right-[6vw] bottom-[3.5vh] flex justify-between text-[1.5vw] text-muted">
        <span>PulseLine · Scaler Hackathon 2026</span>
        <span>2</span>
      </div>
    </div>
  );
}
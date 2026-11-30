export default function Cover() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-primary text-bg font-body">
      <div className="absolute left-[6vw] top-[8vh] text-[1.6vw] font-medium tracking-[0.1em] uppercase">Scaler Hackathon 2026</div>
      <div className="absolute left-[6vw] right-[6vw] top-[30vh]">
        <h1 className="text-[11vw] font-bold leading-none tracking-tight">PulseLine</h1>
        <div className="mt-[4vh] h-[0.4vh] w-[30vw] bg-bg"></div>
        <p className="mt-[4vh] text-[3.4vw] font-medium leading-tight">One line for your whole health story.</p>
        <p className="mt-[2.4vh] text-[2.1vw] leading-snug max-w-[62vw] text-bg/90">An AI health record, one-tap emergency SOS and voice care agent for Indian families.</p>
      </div>
    </div>
  );
}
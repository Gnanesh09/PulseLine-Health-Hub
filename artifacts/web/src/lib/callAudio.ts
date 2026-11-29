"use client";

/**
 * Browser audio for live voice calls.
 *
 * MicStream: echo-cancelled, noise-suppressed microphone -> AudioWorklet that
 * downsamples to 16 kHz mono and emits linear16 (PCM16 LE) frames of ~40 ms.
 *
 * PcmPlayer: gapless playback of 24 kHz linear16 chunks with an interruptible
 * queue (barge-in stops everything immediately).
 */

export const MIC_RATE = 16_000;
export const SPEAKER_RATE = 24_000;

const WORKLET = `
class PulseMic extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.target = options.processorOptions.target;
    this.ratio = sampleRate / this.target;
    this.frame = Math.round(this.target * 0.04);
    this.buf = new Int16Array(this.frame);
    this.n = 0;
    this.pos = 0;
    this.sum = 0;
    this.count = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    // Linear-interpolating resampler from the device rate to 16 kHz.
    while (this.pos < ch.length) {
      const i = Math.floor(this.pos);
      const f = this.pos - i;
      const a = ch[i];
      const b = i + 1 < ch.length ? ch[i + 1] : a;
      let s = a + (b - a) * f;
      s = s < -1 ? -1 : s > 1 ? 1 : s;
      this.buf[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      this.sum += s * s;
      this.count++;
      if (this.n === this.frame) {
        const out = this.buf.slice(0);
        this.port.postMessage({ pcm: out.buffer, rms: Math.sqrt(this.sum / this.count) }, [out.buffer]);
        this.n = 0; this.sum = 0; this.count = 0;
      }
      this.pos += this.ratio;
    }
    this.pos -= ch.length;
    return true;
  }
}
registerProcessor("pulse-mic", PulseMic);
`;

export class MicStream {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private stopped = false;
  muted = false;

  constructor(
    private onFrame: (pcm: ArrayBuffer) => void,
    private onLevel: (rms: number) => void,
  ) {}

  /** Throws if stop() was called while starting; any acquired tracks are released. */
  async start() {
    try {
      await this.init();
    } catch (err) {
      this.stop();
      throw err;
    }
    if (this.stopped) {
      this.stop();
      throw new Error("Microphone stopped before it started");
    }
  }

  private async init() {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    this.stream = stream;
    if (this.stopped) return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    try {
      await ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    if (this.stopped) return;
    const src = ctx.createMediaStreamSource(this.stream);
    const node = new AudioWorkletNode(ctx, "pulse-mic", { processorOptions: { target: MIC_RATE }, numberOfOutputs: 0 });
    node.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer; rms: number }>) => {
      if (this.muted) {
        this.onLevel(0);
        return;
      }
      this.onLevel(Math.min(1, e.data.rms * 6));
      this.onFrame(e.data.pcm);
    };
    src.connect(node);
    this.node = node;
    if (ctx.state === "suspended") await ctx.resume();
  }

  stop() {
    this.stopped = true;
    this.node?.port.close();
    this.node?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => undefined);
    this.node = null;
    this.stream = null;
    this.ctx = null;
  }
}

export class PcmPlayer {
  private ctx: AudioContext;
  private gain: GainNode;
  private analyser: AnalyserNode;
  private sources = new Set<AudioBufferSourceNode>();
  private nextAt = 0;
  private level = new Uint8Array(256);
  onDrained: (() => void) | null = null;

  constructor() {
    const Ctor = window.AudioContext;
    let ctx: AudioContext;
    try {
      ctx = new Ctor({ sampleRate: SPEAKER_RATE, latencyHint: "interactive" });
    } catch {
      ctx = new Ctor({ latencyHint: "interactive" });
    }
    this.ctx = ctx;
    this.gain = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.gain.connect(this.analyser);
    this.analyser.connect(ctx.destination);
  }

  /** Must run inside the user's tap so mobile browsers allow sound. */
  async unlock() {
    if (this.ctx.state === "suspended") await this.ctx.resume();
  }

  get playing() {
    return this.sources.size > 0;
  }

  push(chunk: ArrayBuffer) {
    const samples = new Int16Array(chunk, 0, Math.floor(chunk.byteLength / 2));
    if (!samples.length) return;
    const buf = this.ctx.createBuffer(1, samples.length, SPEAKER_RATE);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < samples.length; i++) ch[i] = samples[i]! / 0x8000;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.gain);
    const now = this.ctx.currentTime;
    // Small lead-in when starting fresh absorbs network jitter.
    if (this.nextAt < now) this.nextAt = now + 0.06;
    src.start(this.nextAt);
    this.nextAt += buf.duration;
    this.sources.add(src);
    src.onended = () => {
      this.sources.delete(src);
      if (!this.sources.size) this.onDrained?.();
    };
  }

  /** Barge-in: drop everything queued right now. */
  interrupt() {
    for (const s of this.sources) {
      s.onended = null;
      try {
        s.stop();
      } catch {
        /* not started */
      }
    }
    this.sources.clear();
    this.nextAt = 0;
  }

  outputLevel() {
    if (!this.sources.size) return 0;
    this.analyser.getByteTimeDomainData(this.level);
    let sum = 0;
    for (const v of this.level) sum += Math.abs(v - 128);
    return Math.min(1, sum / this.level.length / 24);
  }

  close() {
    this.interrupt();
    this.ctx.close().catch(() => undefined);
  }
}

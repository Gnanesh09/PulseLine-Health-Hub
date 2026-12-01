import { Router, type IRouter } from "express";

/**
 * GET /api/ai/voice/engine
 *
 * A tiny, invisible web page the phone app loads inside a WebView (or an
 * iframe in the browser preview) to run a live voice call. React Native has
 * no way to stream microphone PCM and play PCM back as it arrives inside Expo
 * Go, but the WebView's browser engine can, so the app reuses exactly what the
 * website does: mic -> 16 kHz PCM -> /api/ai/voice/call -> 24 kHz PCM -> speaker.
 *
 * The page draws nothing. It talks to the app with small JSON messages:
 *   app -> page: {cmd:"start", token, conversationId} | {cmd:"end"} | {cmd:"mute", muted} | {cmd:"decided", actionId}
 *   page -> app: {type:"loaded"} | {type:"status", status, code?, message?} | {type:"agent", state}
 *                | {type:"event", ev} (server events) | {type:"level", mic, out}
 */
const router: IRouter = Router();

const ENGINE = String.raw`<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PulseLine call</title></head>
<body style="margin:0;background:transparent">
<script>
(function () {
  var MIC_RATE = 16000, SPEAKER_RATE = 24000;
  var RN = window.ReactNativeWebView;
  function post(m) {
    try {
      if (RN) RN.postMessage(JSON.stringify(m));
      else if (window.parent && window.parent !== window) window.parent.postMessage(Object.assign({ __pulseline: 1 }, m), "*");
    } catch (e) {}
  }

  var WORKLET = [
    "class PulseMic extends AudioWorkletProcessor {",
    "  constructor(o){super();this.target=o.processorOptions.target;this.ratio=sampleRate/this.target;this.frame=Math.round(this.target*0.04);this.buf=new Int16Array(this.frame);this.n=0;this.pos=0;this.sum=0;this.count=0;}",
    "  process(inputs){var ch=inputs[0]&&inputs[0][0];if(!ch)return true;",
    "    while(this.pos<ch.length){var i=Math.floor(this.pos),f=this.pos-i,a=ch[i],b=i+1<ch.length?ch[i+1]:a,s=a+(b-a)*f;s=s<-1?-1:s>1?1:s;",
    "      this.buf[this.n++]=s<0?s*0x8000:s*0x7fff;this.sum+=s*s;this.count++;",
    "      if(this.n===this.frame){var out=this.buf.slice(0);this.port.postMessage({pcm:out.buffer,rms:Math.sqrt(this.sum/this.count)},[out.buffer]);this.n=0;this.sum=0;this.count=0;}",
    "      this.pos+=this.ratio;}",
    "    this.pos-=ch.length;return true;}",
    "}",
    "registerProcessor('pulse-mic', PulseMic);"
  ].join("\n");

  /* ---------------- microphone -> 16 kHz PCM16 frames ---------------- */
  function MicStream(onFrame, onLevel) { this.onFrame = onFrame; this.onLevel = onLevel; this.muted = false; this.stopped = false; }
  MicStream.prototype.start = async function () {
    var self = this;
    var stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    this.stream = stream;
    if (this.stopped) { this.stop(); throw new Error("stopped"); }
    var Ctor = window.AudioContext || window.webkitAudioContext;
    var ctx = new Ctor();
    this.ctx = ctx;
    var src = ctx.createMediaStreamSource(stream);
    var emit = function (pcm, rms) {
      if (self.muted) { self.onLevel(0); return; }
      self.onLevel(Math.min(1, rms * 6));
      self.onFrame(pcm);
    };
    if (ctx.audioWorklet && window.AudioWorkletNode) {
      var url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
      try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
      var node = new AudioWorkletNode(ctx, "pulse-mic", { processorOptions: { target: MIC_RATE }, numberOfOutputs: 0 });
      node.port.onmessage = function (e) { emit(e.data.pcm, e.data.rms); };
      src.connect(node);
      this.node = node;
    } else {
      // Older WebViews: ScriptProcessor fallback with the same resampler.
      var proc = ctx.createScriptProcessor(2048, 1, 1);
      var ratio = ctx.sampleRate / MIC_RATE, pos = 0;
      proc.onaudioprocess = function (e) {
        var ch = e.inputBuffer.getChannelData(0), out = [], sum = 0;
        while (pos < ch.length) {
          var i = Math.floor(pos), f = pos - i, a = ch[i], b = i + 1 < ch.length ? ch[i + 1] : a, s = a + (b - a) * f;
          s = s < -1 ? -1 : s > 1 ? 1 : s; out.push(s < 0 ? s * 0x8000 : s * 0x7fff); sum += s * s; pos += ratio;
        }
        pos -= ch.length;
        if (out.length) emit(new Int16Array(out).buffer, Math.sqrt(sum / out.length));
      };
      var sink = ctx.createGain(); sink.gain.value = 0;
      src.connect(proc); proc.connect(sink); sink.connect(ctx.destination);
      this.node = proc;
    }
    if (ctx.state === "suspended") await Promise.race([ctx.resume().catch(function () {}), new Promise(function (r) { setTimeout(r, 400); })]);
  };
  MicStream.prototype.stop = function () {
    this.stopped = true;
    try { if (this.node && this.node.port) this.node.port.close(); } catch (e) {}
    try { if (this.node) this.node.disconnect(); } catch (e) {}
    if (this.stream) this.stream.getTracks().forEach(function (t) { t.stop(); });
    if (this.ctx) this.ctx.close().catch(function () {});
    this.node = null; this.stream = null; this.ctx = null;
  };

  /* ---------------- 24 kHz PCM16 chunks -> speaker, gapless ---------------- */
  function PcmPlayer() {
    var Ctor = window.AudioContext || window.webkitAudioContext;
    try { this.ctx = new Ctor({ sampleRate: SPEAKER_RATE, latencyHint: "interactive" }); } catch (e) { this.ctx = new Ctor(); }
    this.gain = this.ctx.createGain();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.gain.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
    this.sources = new Set();
    this.nextAt = 0;
    this.level = new Uint8Array(256);
    this.onDrained = null;
  }
  // resume() can stay pending forever without a tap (embedded pages), so never block the call on it.
  PcmPlayer.prototype.unlock = function () {
    var ctx = this.ctx;
    if (ctx.state !== "suspended") return Promise.resolve();
    return Promise.race([ctx.resume().catch(function () {}), new Promise(function (r) { setTimeout(r, 400); })]);
  };
  PcmPlayer.prototype.playing = function () { return this.sources.size > 0; };
  PcmPlayer.prototype.push = function (chunk) {
    var self = this;
    var samples = new Int16Array(chunk, 0, Math.floor(chunk.byteLength / 2));
    if (!samples.length) return;
    if (this.ctx.state === "suspended") this.ctx.resume().catch(function () {});
    var buf = this.ctx.createBuffer(1, samples.length, SPEAKER_RATE);
    var ch = buf.getChannelData(0);
    for (var i = 0; i < samples.length; i++) ch[i] = samples[i] / 0x8000;
    var src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.gain);
    var now = this.ctx.currentTime;
    if (this.nextAt < now) this.nextAt = now + 0.06;
    src.start(this.nextAt);
    this.nextAt += buf.duration;
    this.sources.add(src);
    src.onended = function () { self.sources.delete(src); if (!self.sources.size && self.onDrained) self.onDrained(); };
  };
  PcmPlayer.prototype.interrupt = function () {
    this.sources.forEach(function (s) { s.onended = null; try { s.stop(); } catch (e) {} });
    this.sources.clear();
    this.nextAt = 0;
  };
  PcmPlayer.prototype.outputLevel = function () {
    if (!this.sources.size) return 0;
    this.analyser.getByteTimeDomainData(this.level);
    var sum = 0;
    for (var i = 0; i < this.level.length; i++) sum += Math.abs(this.level[i] - 128);
    return Math.min(1, sum / this.level.length / 24);
  };
  PcmPlayer.prototype.close = function () { this.interrupt(); this.ctx.close().catch(function () {}); };

  /* ---------------- the call ---------------- */
  var ws = null, mic = null, player = null, levelTimer = null;
  var status = "idle", agent = "listening", audioDone = true, dropAudio = false, micLevel = 0, attempt = 0;

  function setStatus(s, extra) { status = s; post(Object.assign({ type: "status", status: s }, extra || {})); }
  function setAgent(s) { if (agent === s) return; agent = s; post({ type: "agent", state: s }); }

  function teardown() {
    if (levelTimer) { clearInterval(levelTimer); levelTimer = null; }
    if (mic) { mic.stop(); mic = null; }
    if (player) { player.close(); player = null; }
    var sock = ws; ws = null;
    if (sock && sock.readyState <= 1) { try { sock.close(1000); } catch (e) {} }
    micLevel = 0;
  }

  async function start(opts) {
    if (status === "connecting" || status === "live") return;
    teardown();
    var my = ++attempt;
    var cancelled = function () { return attempt !== my; };
    dropAudio = false; audioDone = true; agent = "listening";
    setStatus("connecting");

    var out = new PcmPlayer();
    player = out;
    out.onDrained = function () { if (audioDone) setAgent("listening"); };
    try { await out.unlock(); } catch (e) {}
    if (cancelled()) { out.close(); return; }

    var m = new MicStream(
      function (pcm) { if (ws && ws.readyState === 1 && status === "live") ws.send(pcm); },
      function (lvl) { micLevel = lvl; }
    );
    try { await m.start(); }
    catch (err) {
      if (cancelled()) return;
      teardown();
      setStatus("failed", { code: "mic_blocked", message: "Microphone access is off. Allow it for PulseLine in Settings, then call again." });
      return;
    }
    if (cancelled()) { m.stop(); return; }
    mic = m;

    var qs = "?token=" + encodeURIComponent(opts.token || "") + (opts.conversationId ? "&conversationId=" + opts.conversationId : "");
    var proto = location.protocol === "https:" ? "wss:" : "ws:";
    var sock = new WebSocket(proto + "//" + location.host + "/api/ai/voice/call" + qs);
    sock.binaryType = "arraybuffer";
    ws = sock;
    var gotReady = false;
    sock.onmessage = function (e) {
      if (typeof e.data !== "string") {
        if (dropAudio || !player) return;
        player.push(e.data);
        // Deepgram doesn't always announce speech; audio arriving is the reliable signal.
        if (agent !== "speaking") { audioDone = false; setAgent("speaking"); }
        return;
      }
      var ev;
      try { ev = JSON.parse(e.data); } catch (x) { return; }
      switch (ev.type) {
        case "ready":
          gotReady = true;
          setStatus("live", { conversationId: ev.conversationId });
          setAgent("speaking");
          break;
        case "state":
          if (ev.state === "thinking") dropAudio = false;
          if (ev.state === "speaking") audioDone = false;
          setAgent(ev.state);
          break;
        case "user_speaking":
          // Barge-in: stop now and ignore audio still in flight from the abandoned reply.
          dropAudio = true;
          if (player) player.interrupt();
          setAgent("listening");
          break;
        case "agent_audio_done":
          audioDone = true;
          if (!player || !player.playing()) setAgent("listening");
          break;
      }
      post({ type: "event", ev: ev });
    };
    sock.onclose = function () {
      if (ws !== sock) return;
      teardown();
      if (!gotReady) setStatus("failed", { code: "connect_failed", message: "Couldn't connect the call." });
      else setStatus("ended");
    };
    sock.onerror = function () {};

    levelTimer = setInterval(function () {
      post({ type: "level", mic: micLevel, out: player ? player.outputLevel() : 0 });
    }, 90);
  }

  function end() {
    attempt++;
    var sock = ws;
    if (sock && sock.readyState === 1) sock.send(JSON.stringify({ type: "end" }));
    if (mic) { mic.stop(); mic = null; }
    if (player) player.interrupt();
    // Give the server a moment to save the call, then hang up regardless.
    setTimeout(function () {
      if (ws === sock) { teardown(); setStatus("ended"); }
      else if (status === "connecting") { teardown(); setStatus("ended"); }
    }, 1500);
  }

  function handle(d) {
    if (!d || !d.cmd) return;
    if (d.cmd === "start") start(d);
    else if (d.cmd === "end") end();
    else if (d.cmd === "mute") { if (mic) mic.muted = !!d.muted; if (d.muted) micLevel = 0; }
    else if (d.cmd === "decided") { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: "action_decided", actionId: d.actionId })); }
  }

  window.__pulselineCall = handle;
  window.addEventListener("message", function (e) {
    var d = e.data;
    if (typeof d === "string") { try { d = JSON.parse(d); } catch (x) { return; } }
    if (d && d.__pulselineCmd) handle(d);
  });
  window.addEventListener("pagehide", teardown);
  post({ type: "loaded" });
})();
</script>
</body></html>`;

router.get("/ai/voice/engine", (_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.send(ENGINE);
});

export default router;

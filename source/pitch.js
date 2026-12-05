/* ============================================================
   pitch.js — on-device listening. Nothing here leaves the browser:
   the microphone feeds an analyser, a YIN pitch tracker reads it, frames are kept in memory.
   ============================================================ */
class PitchTracker {
  constructor(sampleRate) {
    this.sr = sampleRate;
    this.dec = sampleRate >= 40000 ? 2 : 1;
    this.srd = sampleRate / this.dec;
    this.W = 1024;
    this.x = new Float32Array(2048);
    this.d = new Float32Array(1025);
    this.tauMin = Math.max(4, Math.floor(this.srd / 2200));
  }
  /* buf: the latest 4096 raw samples. Returns { freq, clarity, lag (s) } or null. */
  detect(buf) {
    const x = this.x, N = x.length, dec = this.dec, W = this.W;
    const off = buf.length - N * dec;
    if (dec === 2) for (let i = 0; i < N; i++) x[i] = 0.5 * (buf[off + 2 * i] + buf[off + 2 * i + 1]);
    else for (let i = 0; i < N; i++) x[i] = buf[off + i];
    const d = this.d, tauMax = N - W, last = N - 1;
    let running = 0, best = -1, bestVal = 1, found = false;
    const TH = 0.13;
    d[0] = 1;
    let prev2 = 1, prev1 = 1; // cmnd at tau-2, tau-1
    for (let tau = 1; tau <= tauMax; tau++) {
      let s = 0;
      for (let j = 0; j < W; j++) { const diff = x[last - j] - x[last - j - tau]; s += diff * diff; }
      running += s;
      const c = running > 0 ? (s * tau) / running : 1;
      d[tau] = c;
      if (tau > this.tauMin + 1) {
        // prev1 is a local minimum?
        if (prev1 < prev2 && prev1 <= c) {
          if (prev1 < TH) { best = tau - 1; bestVal = prev1; found = true; break; }
          if (prev1 < bestVal) { best = tau - 1; bestVal = prev1; }
        }
      }
      prev2 = prev1; prev1 = c;
    }
    if (best < 2 || bestVal > 0.32) return null;
    // parabolic refinement
    let tau = best;
    const a = d[best - 1], b = d[best], c2 = d[Math.min(best + 1, tauMax)];
    const den = a - 2 * b + c2;
    if (den !== 0) tau = best + (a - c2) / (2 * den);
    let freq = this.srd / tau;
    if (freq > 650 && dec === 2) freq = this.refine(buf, freq) || freq;
    return { freq, clarity: 1 - bestVal, lag: (W + tau) / (2 * this.srd) };
  }
  /* high notes: redo the search around the estimate at the full sample rate */
  refine(buf, freq) {
    const t0 = this.sr / freq, W = 768, last = buf.length - 1;
    const lo = Math.max(2, Math.floor(t0) - 3), hi = Math.ceil(t0) + 3;
    const vals = []; let bi = -1, bv = Infinity;
    for (let tau = lo; tau <= hi; tau++) {
      let s = 0;
      for (let j = 0; j < W; j++) { const diff = buf[last - j] - buf[last - j - tau]; s += diff * diff; }
      vals.push(s); if (s < bv) { bv = s; bi = tau - lo; }
    }
    if (bi <= 0 || bi >= vals.length - 1) return null;
    const a = vals[bi - 1], b = vals[bi], c = vals[bi + 1], den = a - 2 * b + c;
    const tau = lo + bi + (den ? (a - c) / (2 * den) : 0);
    return this.sr / tau;
  }
}

const Mic = {
  stream: null, analyser: null, src: null, tracker: null, buf: null, timer: null,
  frames: [], onsets: [], listeners: new Set(), level: 0, noiseFloor: 0.004, last: null,
  source: 'mic', // 'mic' | 'midi'
  midiHeld: [], midiAccess: null, midiPending: false,
  recorder: null, chunks: [], recNode: null, recMute: null, recKind: null, pcm: null, pcmLen: 0, pcmT0: null, pcmFull: false, pcmDone: null, recStamp: null,

  get active() { return !!this.timer; },

  async start(useSpeakers) {
    if (this.source === 'midi') return this.startMidi();
    const ctx = Sound.ensure();
    if (!this.stream) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nomic');
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: !!useSpeakers, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
      this.src = ctx.createMediaStreamSource(this.stream);
      this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 4096; this.analyser.smoothingTimeConstant = 0;
      this.src.connect(this.analyser);
      await this.addRecorder(ctx);
      this.buf = new Float32Array(4096);
      this.tracker = new PitchTracker(ctx.sampleRate);
      this.prevShort = [0, 0, 0, 0]; this.lastOnset = -1;
    }
    if (!this.timer) this.timer = setInterval(() => this.tick(), 16);
  },

  async startMidi() {
    Sound.ensure();
    if (!navigator.requestMIDIAccess) throw new Error('nomidi');
    if (!this.midiAccess) {
      this.midiAccess = await navigator.requestMIDIAccess();
      const hook = () => { for (const inp of this.midiAccess.inputs.values()) inp.onmidimessage = e => this.onMidi(e); };
      hook(); this.midiAccess.onstatechange = hook;
    }
    if (!this.timer) this.timer = setInterval(() => this.tick(), 16);
  },
  onMidi(e) {
    const [st, n, v] = e.data, hi = st & 0xf0;
    if (hi === 0x90 && v > 0) { this.midiHeld.push(n); this.midiPending = true; }
    else if (hi === 0x80 || (hi === 0x90 && v === 0)) this.midiHeld = this.midiHeld.filter(x => x !== n);
  },

  stop() {
    clearInterval(this.timer); this.timer = null;
    if (this.stream) { this.stream.getTracks().forEach(t => t.stop()); this.stream = null; }
    if (this.src) { try { this.src.disconnect(); } catch (e) { } this.src = null; }
    this.analyser = null; this.level = 0; this.last = null;
    if (this.recNode) { try { this.recNode.disconnect(); this.recMute.disconnect(); } catch (e) { } this.recNode = this.recMute = null; }
  },

  clear() { this.frames = []; this.onsets = []; },

  tick() {
    const ctx = Sound.ctx; if (!ctx) return;
    const now = ctx.currentTime;
    let frame;
    if (this.source === 'midi') {
      const m = this.midiHeld.length ? this.midiHeld[this.midiHeld.length - 1] : null;
      frame = { t: now, midi: m, freq: m != null ? midiToFreq(m, Sound.a4) : 0, clarity: 1, rms: m != null ? 0.3 : 0 };
      if (this.midiPending) { this.onsets.push(now); this.midiPending = false; }
      this.level = frame.rms;
    } else {
      if (!this.analyser) return;
      const buf = this.buf; this.analyser.getFloatTimeDomainData(buf);
      // loudness: whole tracker window, and the newest 10 ms for attacks
      let s = 0; for (let i = 2048; i < 4096; i++) s += buf[i] * buf[i];
      const rms = Math.sqrt(s / 2048);
      let ss = 0; for (let i = 4096 - 512; i < 4096; i++) ss += buf[i] * buf[i];
      const shortRms = Math.sqrt(ss / 512);
      this.noiseFloor = Math.min(this.noiseFloor * 1.003 + 1e-6, Math.max(rms, 0.0008));
      const gate = Math.max(0.006, this.noiseFloor * 3);
      const p = this.prevShort, before = Math.max(p[0], p[1]);
      if (shortRms > gate * 1.5 && shortRms > before * 2.2 && now - this.lastOnset > 0.09) {
        this.lastOnset = now; this.onsets.push(now - 0.008);
      }
      p.shift(); p.push(shortRms);
      let midi = null, freq = 0, clarity = 0, lag = 0.03;
      if (rms > gate) {
        const r = this.tracker.detect(buf);
        if (r && r.freq > 28 && r.freq < 4400) { freq = r.freq; clarity = r.clarity; lag = r.lag; midi = freqToMidi(freq, Sound.a4); }
      }
      frame = { t: now - lag, midi, freq, clarity, rms };
      this.level = rms;
    }
    this.last = frame;
    this.frames.push(frame);
    if (this.frames.length > 40000) this.frames.splice(0, 10000);
    for (const fn of this.listeners) fn(frame);
  },

  /* Optional take recording, kept in memory only.
     The sound is taken from the same audio graph the marking listens to, so every sample has a known place on the audio clock.
     That is what lets Listen back play the band in step with the take. Where the browser cannot do that, the browser's own
     recorder is used and the start is time-stamped as closely as it allows. */
  async addRecorder(ctx) {
    if (!ctx.audioWorklet || !window.AudioWorkletNode) return;
    try {
      if (!Sound.recModule) Sound.recModule = ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([REC_WORKLET], { type: 'application/javascript' })));
      await Sound.recModule;
      if (!this.src) return;
      const n = new AudioWorkletNode(ctx, 'fc-rec', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
      const mute = ctx.createGain(); mute.gain.value = 0;
      this.src.connect(n); n.connect(mute); mute.connect(ctx.destination);
      n.port.onmessage = e => this.onPcm(e.data);
      this.recNode = n; this.recMute = mute;
    } catch (e) { Sound.recModule = null; this.recNode = null; }
  },
  onPcm(d) {
    if (d.done) { const f = this.pcmDone; this.pcmDone = null; if (f) f(); return; }
    if (!this.pcm) return;
    if (this.pcmT0 == null) this.pcmT0 = d.t;
    if (this.pcmLen + d.c.length > REC_MAX_SEC * Sound.ctx.sampleRate) { this.pcmFull = true; return; }
    this.pcm.push(d.c); this.pcmLen += d.c.length;
  },
  startRecording() {
    if (!this.stream) return false;
    if (this.recNode) {
      this.pcm = []; this.pcmLen = 0; this.pcmT0 = null; this.pcmFull = false; this.recKind = 'pcm';
      this.recNode.port.postMessage('start');
      return true;
    }
    if (!window.MediaRecorder) return false;
    try {
      this.chunks = []; this.recStamp = null; this.recKind = 'media';
      this.recorder = new MediaRecorder(this.stream);
      this.recorder.onstart = () => { this.recStamp = Sound.ctx.currentTime; };
      this.recorder.ondataavailable = e => { if (e.data.size) this.chunks.push(e.data); };
      this.recorder.start();
      return true;
    } catch (e) { this.recorder = null; this.recKind = null; return false; }
  },
  /* resolves to { blob, ext, buf, t0, full } or null. buf is the take as sound ready to play; t0 is the audio-clock time of its first sample. */
  stopRecording() {
    return new Promise(res => {
      if (this.recKind === 'pcm' && this.pcm) {
        const finish = () => {
          const chunks = this.pcm, n = this.pcmLen, t0 = this.pcmT0; this.pcm = null; this.recKind = null;
          if (!chunks || !n || t0 == null) return res(null);
          const ctx = Sound.ctx, buf = ctx.createBuffer(1, n, ctx.sampleRate), ch = buf.getChannelData(0);
          let o = 0; for (const c of chunks) { ch.set(c, o); o += c.length; }
          res({ blob: wavBlob(ch, ctx.sampleRate), ext: 'wav', buf, t0, full: this.pcmFull });
        };
        this.pcmDone = finish;
        if (this.recNode) this.recNode.port.postMessage('stop'); else { this.pcmDone = null; return finish(); }
        setTimeout(() => { if (this.pcmDone === finish) { this.pcmDone = null; finish(); } }, 500);
        return;
      }
      const r = this.recorder; this.recKind = null; if (!r || r.state === 'inactive') return res(null);
      r.onstop = () => {
        if (!this.chunks.length) return res(null);
        const blob = new Blob(this.chunks, { type: r.mimeType || 'audio/webm' });
        res({ blob, ext: /mp4|aac/.test(blob.type) ? 'm4a' : 'webm', buf: null, t0: this.recStamp, full: false });
      };
      r.stop(); this.recorder = null;
    });
  },
};
const REC_MAX_SEC = 600; // ten minutes of one take is kept
const REC_WORKLET = `class FCRec extends AudioWorkletProcessor {
  constructor() { super(); this.on = false; this.buf = new Float32Array(4096); this.n = 0; this.t0 = 0;
    this.port.onmessage = e => { if (e.data === 'start') { this.n = 0; this.on = true; } else if (e.data === 'stop') { this.flush(); this.on = false; this.port.postMessage({ done: true }); } }; }
  flush() { if (this.n) { const c = this.buf.slice(0, this.n); this.port.postMessage({ c, t: this.t0 }, [c.buffer]); this.n = 0; } }
  process(inputs) {
    if (!this.on) return true;
    const ch = inputs[0] && inputs[0][0], len = ch ? ch.length : 128;
    if (this.n + len > this.buf.length) this.flush();
    if (this.n === 0) this.t0 = currentTime;
    if (ch) this.buf.set(ch, this.n); else this.buf.fill(0, this.n, this.n + len);
    this.n += len; return true;
  }
}
registerProcessor('fc-rec', FCRec);`;
function wavBlob(samples, rate) {
  const n = samples.length, dv = new DataView(new ArrayBuffer(44 + n * 2)), put = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  put(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); put(8, 'WAVE'); put(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); put(36, 'data'); dv.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const v = Math.max(-1, Math.min(1, samples[i])); dv.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
  return new Blob([dv], { type: 'audio/wav' });
}

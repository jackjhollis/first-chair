/* ============================================================
   audio.js — Web Audio: synth voices for backing playback, metronome click, per-part mixer
   ============================================================ */
const TIMBRES = {
  piano: { osc: [['triangle', 1, 0.7], ['sine', 2, 0.22], ['sine', 3, 0.07]], a: 0.004, d: 1.5, s: 0.0, r: 0.14, lp: 3200 },
  mallet: { osc: [['sine', 1, 0.8], ['sine', 4, 0.28]], a: 0.002, d: 0.45, s: 0, r: 0.1 },
  organ: { osc: [['sine', 1, 0.5], ['sine', 2, 0.3], ['sine', 4, 0.14]], a: 0.012, d: 0.1, s: 0.9, r: 0.06 },
  pluck: { osc: [['sawtooth', 1, 0.5]], a: 0.003, d: 0.8, s: 0.0, r: 0.1, lp: 1500, lpEnv: 2200 },
  bass: { osc: [['triangle', 1, 0.95], ['sine', 2, 0.18]], a: 0.006, d: 0.9, s: 0.3, r: 0.08, lp: 900, gain: 1.5 },
  strings: { osc: [['sawtooth', 1, 0.34], ['sawtooth', 1.004, 0.34]], a: 0.07, d: 0.2, s: 0.85, r: 0.16, lp: 2600 },
  brass: { osc: [['sawtooth', 1, 0.62]], a: 0.035, d: 0.18, s: 0.78, r: 0.07, lp: 700, lpEnv: 1500, vib: 1 },
  sax: { osc: [['sawtooth', 1, 0.42], ['square', 1, 0.2]], a: 0.028, d: 0.12, s: 0.82, r: 0.07, lp: 1100, lpEnv: 900, vib: 1 },
  clarinet: { osc: [['square', 1, 0.42], ['sine', 1, 0.2]], a: 0.03, d: 0.1, s: 0.86, r: 0.07, lp: 1700 },
  reed: { osc: [['sawtooth', 1, 0.36], ['square', 1, 0.2]], a: 0.022, d: 0.1, s: 0.85, r: 0.07, lp: 2300 },
  flute: { osc: [['sine', 1, 0.8], ['triangle', 1, 0.14], ['sine', 2, 0.07]], a: 0.045, d: 0.1, s: 0.9, r: 0.08, vib: 1 },
};

const Sound = {
  ctx: null, master: null, bus: [], clickBus: null, noise: null, voices: new Set(), a4: 440,

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('This browser has no Web Audio support.');
      this.ctx = new AC({ latencyHint: 'interactive' });
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
      this.master = this.ctx.createGain(); this.master.gain.value = 0.9;
      this.master.connect(comp); comp.connect(this.ctx.destination);
      this.clickBus = this.ctx.createGain(); this.clickBus.gain.value = 0.8; this.clickBus.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5, nb = this.ctx.createBuffer(1, len, this.ctx.sampleRate), ch = nb.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      this.noise = nb;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  get outputLatency() { const c = this.ctx; return c ? (c.outputLatency || c.baseLatency || 0.02) : 0.02; },

  setParts(n) {
    this.ensure();
    this.bus.forEach(b => b.disconnect());
    this.bus = [];
    for (let i = 0; i < n; i++) { const g = this.ctx.createGain(); g.connect(this.master); this.bus.push(g); }
  },
  setPartGain(i, v) { if (this.bus[i]) this.bus[i].gain.setTargetAtTime(v, this.ctx.currentTime, 0.02); },

  /* ---- sampled instruments (FluidR3 GM): loaded per chart, with the synth below as the fallback ---- */
  samples: new Map(), sampleState: new Map(), useSamples: true,
  sampleKey(instKey, perc) { return perc ? 'drums' : ({ bassclarinet: 'clarinet', euphonium: 'trombone', viola: 'violin', other: null }[instKey] !== undefined ? { bassclarinet: 'clarinet', euphonium: 'trombone', viola: 'violin', other: null }[instKey] : instKey); },
  async loadSample(key) {
    if (!key || this.sampleState.get(key)) return;
    this.sampleState.set(key, 'loading');
    try {
      const r = await fetch('sounds/' + key + '.json'); if (!r.ok) throw new Error('missing');
      const data = await r.json(); this.ensure(); const ctx = this.ctx;
      const zones = data.zones || Object.values(data.notes);
      await Promise.all(zones.map(async z => {
        const bin = atob(z.file || z.pcm), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        if (z.file) z.buffer = await ctx.decodeAudioData(u8.buffer);
        else { const n = u8.length >> 1, b = ctx.createBuffer(1, n, z.rate), ch = b.getChannelData(0), dv = new DataView(u8.buffer); for (let i = 0; i < n; i++) ch[i] = dv.getInt16(i * 2, true) / 32768; z.buffer = b; }
        delete z.file; delete z.pcm;
      }));
      this.samples.set(key, data); this.sampleState.set(key, 'ready');
    } catch (e) { this.sampleState.set(key, 'failed'); }
  },
  loadFor(parts) { return Promise.all([...new Set(parts.map(p => this.sampleKey(p.instKey, p.perc)))].map(k => this.loadSample(k))); },
  sampleNote(out, key, midi, t, dur, vel) {
    const inst = this.samples.get(key); if (!inst) return false;
    const ctx = this.ctx, perc = key === 'drums';
    let z;
    if (perc) z = inst.notes[midi] || inst.notes[{ 39: 38, 54: 42, 56: 51, 58: 49 }[midi]];
    else z = inst.zones.find(q => midi >= q.lo && midi <= q.hi) || inst.zones.reduce((a, q) => (Math.abs((q.lo + q.hi) / 2 - midi) < Math.abs((a.lo + a.hi) / 2 - midi) ? q : a), inst.zones[0]);
    if (!z || !z.buffer) return false;
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = z.buffer;
    const struck = { piano: 1.6, guitar: 1.0, bass: 1.3, mallets: 0.9 }[key];
    const peak = (perc ? 0.75 : struck ? 0.62 : 0.5) * vel;
    if (perc) { g.gain.setValueAtTime(peak, t); src.connect(g); g.connect(out); src.start(t); src.stop(t + z.buffer.duration + 0.05); }
    else {
      src.playbackRate.value = Math.pow(2, (100 * midi - z.base) / 1200) * (this.a4 / 440);
      if (z.ls > 1 && z.le > z.ls) { src.loop = true; src.loopStart = z.ls / z.rate; src.loopEnd = z.le / z.rate; }
      const hold = Math.max(0.05, dur - Math.min(0.03, dur * 0.1)), end = t + hold;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.012);
      if (struck) g.gain.setTargetAtTime(peak * 0.2, t + 0.03, struck); // struck and plucked strings die away while held
      g.gain.setTargetAtTime(0, end, 0.035);
      src.connect(g); g.connect(out); src.start(t); src.stop(end + 0.25);
    }
    const voice = { amp: g, oscs: [src], end: t + dur + 0.3 };
    this.voices.add(voice);
    src.onended = () => { this.voices.delete(voice); try { g.disconnect(); } catch (e) { } };
    return true;
  },

  note(part, timbreName, midi, t, dur, vel = 0.8, instKey) {
    const ctx = this.ctx, out = this.bus[part] || this.master;
    if (this.useSamples && this.sampleNote(out, this.sampleKey(instKey, timbreName === 'perc'), midi, t, dur, vel)) return;
    if (timbreName === 'perc') return this.drum(out, midi, t, vel);
    const T = TIMBRES[timbreName] || TIMBRES.piano;
    const f = midiToFreq(midi, this.a4);
    const peak = 0.2 * vel * (T.gain || 1) * (midi < 48 ? 1.25 : 1);
    const amp = ctx.createGain(); amp.gain.value = 0;
    let dest = amp;
    if (T.lp) {
      const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = 0.7;
      const base = Math.min(12000, T.lp * Math.pow(f / 261.6, 0.55));
      if (T.lpEnv) {
        filt.frequency.setValueAtTime(base, t);
        filt.frequency.linearRampToValueAtTime(Math.min(14000, base + T.lpEnv * Math.pow(f / 261.6, 0.4)), t + Math.max(0.02, T.a * 1.6));
        if (T.s === 0) filt.frequency.setTargetAtTime(base, t + T.a * 2, T.d / 2);
      } else filt.frequency.value = base;
      filt.connect(amp); dest = filt;
    }
    const hold = Math.max(0.03, dur - Math.min(0.035, dur * 0.12)); // a little air between notes
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(peak, t + T.a);
    amp.gain.setTargetAtTime(peak * T.s, t + T.a, T.d / 3);
    amp.gain.setTargetAtTime(0, t + hold, T.r / 3);
    const end = t + hold + T.r * 2;
    const oscs = [];
    let vib = null;
    if (T.vib && dur > 0.45) {
      vib = ctx.createOscillator(); vib.frequency.value = 5.2;
      const vg = ctx.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.004, t + 0.4);
      vib.connect(vg); vib._g = vg; vib.start(t); vib.stop(end);
    }
    for (const [type, mult, g] of T.osc) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f * mult;
      const og = ctx.createGain(); og.gain.value = g;
      if (vib) vib._g.connect(o.frequency);
      o.connect(og); og.connect(dest); o.start(t); o.stop(end); oscs.push(o);
    }
    amp.connect(out);
    const voice = { amp, oscs, end };
    this.voices.add(voice);
    oscs[0].onended = () => { this.voices.delete(voice); try { amp.disconnect(); } catch (e) { } };
  },

  drum(out, gm, t, vel) { // General MIDI drum numbers
    const ctx = this.ctx, g = ctx.createGain(); g.connect(out);
    const noise = (type, freq, q, len, level) => { const n = ctx.createBufferSource(); n.buffer = this.noise; n.loop = true; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(level * vel, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); n.connect(f); f.connect(g); n.start(t); n.stop(t + len + 0.02); };
    const thump = (f0, f1, len, level, dest) => { const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len * 0.6); og.gain.setValueAtTime(level * vel, t); og.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(og); og.connect(dest || out); o.start(t); o.stop(t + len + 0.02); };
    if (gm <= 36) thump(130, 45, 0.2, 0.7);                                   // bass drum
    else if (gm === 37) noise('bandpass', 2600, 4, 0.05, 0.35);               // side stick
    else if (gm <= 40) { noise('bandpass', 1900, 0.9, 0.14, 0.5); thump(190, 170, 0.08, 0.3); } // snare
    else if (gm === 42 || gm === 44) noise('highpass', 7500, 0.7, 0.05, 0.22); // closed hi-hat
    else if (gm === 46) noise('highpass', 7000, 0.7, 0.3, 0.22);              // open hi-hat
    else if (gm === 51 || gm === 53 || gm === 59) { noise('highpass', 6000, 0.7, 0.35, 0.12); thump(3400, 3300, 0.12, 0.05); } // ride
    else if (gm === 49 || gm === 52 || gm === 55 || gm === 57) noise('highpass', 4500, 0.5, 1.1, 0.3); // crash
    else if (gm <= 50) { const f = { 41: 85, 43: 100, 45: 120, 47: 145, 48: 170, 50: 200 }[gm] || 130; thump(f * 1.3, f, 0.28, 0.55); } // toms
    else noise('highpass', 5000, 0.7, 0.08, 0.2);
  },

  click(t, accent, vol = 1) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(accent ? 1760 : 1175, t);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime((accent ? 0.55 : 0.38) * vol, t + 0.001);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g); g.connect(this.clickBus); o.start(t); o.stop(t + 0.06);
  },

  tone(midi, on) { // drone for the tuner
    this.ensure();
    if (this._drone) { const d = this._drone; d.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03); d.o.stop(this.ctx.currentTime + 0.2); this._drone = null; }
    if (!on) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'triangle'; o.frequency.value = midiToFreq(midi, this.a4);
    g.gain.value = 0; g.gain.setTargetAtTime(0.16, this.ctx.currentTime, 0.05);
    o.connect(g); g.connect(this.ctx.destination); o.start();
    this._drone = { o, g };
  },

  silence() { // stop everything already scheduled
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const v of this.voices) {
      try {
        v.amp.gain.cancelScheduledValues(now); v.amp.gain.setTargetAtTime(0, now, 0.012);
        v.oscs.forEach(o => o.stop(now + 0.08));
      } catch (e) { }
    }
    this.voices.clear();
  },
};

/* ============================================================
   assess.js — compares what the microphone heard with the notes in the part
   ============================================================ */
const MARK = { good: 'good', timing: 'timing', wrong: 'wrong', missed: 'missed' };
const TIMING_TOL = { relaxed: 0.16, standard: 0.11, strict: 0.07 };

function lowerBound(frames, t) {
  let lo = 0, hi = frames.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (frames[mid].t < t) lo = mid + 1; else hi = mid; }
  return lo;
}
function median(arr) { const s = arr.slice().sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; }

/* One note. n = { a0, a1, midi, prevSame, nextSame }, times on the audio clock. */
function evaluateNote(n, frames, onsets, opt) {
  const dur = n.a1 - n.a0, tol = opt.tol;
  const res = { mark: MARK.missed, timing: 'ok', short: false, offset: 0, cents: null, played: null };
  if (opt.rhythmOnly) {
    let best = null;
    const win = Math.min(0.28, Math.max(0.12, n.gapBefore / 2 || 0.28));
    for (const o of onsets) { if (o.used) continue; const d = o.t - n.a0; if (Math.abs(d) <= win && (best == null || Math.abs(d) < Math.abs(best.t - n.a0))) best = o; }
    if (!best) return res;
    best.used = true; res.offset = best.t - n.a0;
    res.timing = res.offset < -tol ? 'early' : res.offset > tol ? 'late' : 'ok';
    res.mark = res.timing === 'ok' ? MARK.good : MARK.timing;
    return res;
  }
  const early = n.prevSame ? 0 : Math.min(0.2, n.gapBefore != null ? Math.max(0.06, n.gapBefore * 0.45) : 0.2);
  const late = n.nextSame ? 0 : Math.min(0.16, dur * 0.5);
  const w0 = n.a0 - early, w1 = n.a1 + late;
  const c0 = n.a0 + Math.min(0.07, dur * 0.25), c1 = n.a1 - Math.min(0.05, dur * 0.2);
  const match = f => { let d = f.midi - n.midi; if (opt.octaves) d -= 12 * Math.round(d / 12); return Math.abs(d) <= opt.semis ? d : null; };
  let core = 0, coreVoiced = 0, matched = 0, centsSum = 0, firstRun = null, run = 0, runStart = 0, heldAfter = 0, framesAfter = 0;
  const wrongs = [];
  const i0 = lowerBound(frames, w0);
  for (let i = i0; i < frames.length && frames[i].t <= w1; i++) {
    const f = frames[i], inCore = f.t >= c0 && f.t <= c1;
    if (inCore) core++;
    let d = null;
    if (f.midi != null) {
      d = match(f);
      if (inCore) { coreVoiced++; if (d == null) wrongs.push(f.midi); }
    }
    if (d != null) {
      matched++; centsSum += d * 100;
      if (run === 0) runStart = f.t; run++;
      if (firstRun == null && run >= 2) firstRun = runStart;
    } else run = 0;
    if (firstRun != null && f.t <= c1) { framesAfter++; if (d != null) heldAfter++; }
  }
  if (firstRun == null && matched > 0 && dur < 0.14) firstRun = n.a0; // very short note caught by a single frame
  const need = Math.max(2, Math.min(8, Math.round(Math.max(core, 3) * 0.4))); // about an eighth of a second of the right pitch
  if (matched >= need || (core <= 3 && matched >= 1 && coreVoiced >= 0 && firstRun != null)) {
    res.cents = centsSum / matched;
    let on = firstRun != null ? firstRun : n.a0;
    if (n.prevSame) { // repeated pitch: use the attack, if one was heard
      let bo = null; for (const o of onsets) { const d = o.t - n.a0; if (d > -0.2 && d < Math.min(0.3, dur * 0.7) && (bo == null || Math.abs(d) < Math.abs(bo - n.a0))) bo = o.t; }
      on = bo != null ? bo : n.a0;
    }
    res.offset = on - n.a0;
    res.timing = res.offset < -tol ? 'early' : res.offset > tol ? 'late' : 'ok';
    if (dur >= 0.45 && framesAfter >= 6 && heldAfter / framesAfter < 0.55) res.short = true;
    res.mark = res.timing === 'ok' && !res.short ? MARK.good : MARK.timing;
  } else if (core > 0 && coreVoiced >= Math.max(2, core * 0.3)) {
    res.mark = MARK.wrong; res.played = Math.round(median(wrongs));
  }
  return res;
}

class Assessor {
  constructor(doc, part, opt) {
    this.doc = doc; this.part = part; this.opt = opt; this.expected = doc.expected(part.index);
    this.passes = []; this.marks = new Map(); // expected idx -> result (latest pass)
    this.onMark = null; this.onPass = null; this.onPassStart = null;
  }
  addSegment(seg, roundTrip) {
    const notes = [];
    for (const n of this.expected) {
      if (n.t < seg.scoreT0 - 1e-6 || n.t >= seg.scoreEnd - 1e-6) continue;
      const a0 = seg.audioT0 + (n.t - seg.scoreT0) / seg.rate + roundTrip;
      notes.push({ exp: n, midi: n.midi, a0, a1: a0 + Math.min(n.dur, seg.scoreEnd - n.t) / seg.rate, res: null });
    }
    notes.forEach((x, i) => {
      const p = notes[i - 1], q = notes[i + 1];
      x.gapBefore = p ? x.a0 - p.a0 : null;
      x.prevSame = !!p && Math.abs(p.midi - x.midi) < 0.5 && x.a0 - p.a1 < 0.25;
      x.nextSame = !!q && Math.abs(q.midi - x.midi) < 0.5 && q.a0 - x.a1 < 0.25;
    });
    if (seg.replant && this.passes.length) { // tempo changed mid-take: carry on in the same pass
      const cur = this.passes[this.passes.length - 1];
      cur.notes = cur.notes.slice(0, cur.next).concat(notes); cur.end = seg.audioEnd + roundTrip; cur.seg = seg; return;
    }
    this.passes.push({ seg, notes, next: 0, started: false, done: false, start: seg.audioT0 + roundTrip, end: seg.audioEnd + roundTrip, onsetIdx: 0 });
  }
  tick() {
    const now = Sound.ctx ? Sound.ctx.currentTime : 0;
    const frames = Mic.frames, heard = Mic.last ? Mic.last.t : now;
    for (const pass of this.passes) {
      if (pass.done) continue;
      if (!pass.started) { if (now < pass.start - 0.05) break; pass.started = true; pass.onsets = []; if (this.onPassStart) this.onPassStart(pass); }
      while (pass.onsetIdx < Mic.onsets.length) pass.onsets.push({ t: Mic.onsets[pass.onsetIdx++], used: false });
      while (pass.next < pass.notes.length && pass.notes[pass.next].a1 + 0.2 < heard) {
        const x = pass.notes[pass.next++];
        x.res = evaluateNote(x, frames, pass.onsets, this.opt);
        this.marks.set(x.exp.idx, x.res);
        if (this.onMark) this.onMark(x.exp, x.res);
      }
      if (pass.next >= pass.notes.length && heard > pass.end + 0.1) { pass.done = true; if (this.onPass) this.onPass(this.summarise(pass, false)); }
      break; // one pass at a time
    }
  }
  /* stop mid-pass: return what was marked so far, if it is worth showing */
  finishEarly() {
    this.tick();
    const pass = this.passes.find(p => !p.done && p.started);
    if (!pass || pass.next < 3) return null;
    pass.done = true; return this.summarise(pass, true);
  }
  summarise(pass, partial) {
    const done = pass.notes.filter(x => x.res);
    const c = { good: 0, timing: 0, wrong: 0, missed: 0, early: 0, late: 0, short: 0 };
    let cents = 0, centsN = 0, flat = 0, sharp = 0;
    const bars = new Map();
    for (const x of done) {
      const r = x.res; c[r.mark]++;
      if (r.mark === MARK.timing) { if (r.timing === 'early') c.early++; else if (r.timing === 'late') c.late++; else if (r.short) c.short++; }
      if (r.cents != null) { cents += Math.abs(r.cents); centsN++; if (r.cents < -20) flat++; if (r.cents > 20) sharp++; }
      const b = bars.get(x.exp.occ) || { n: 0, pts: 0, wrong: 0, missed: 0, timing: 0 };
      b.n++; b.pts += r.mark === MARK.good ? 1 : r.mark === MARK.timing ? 0.5 : 0; if (r.mark !== MARK.good) b[r.mark]++;
      bars.set(x.exp.occ, b);
    }
    const n = done.length || 1, played = c.good + c.timing;
    return {
      partial, total: done.length, counts: c,
      score: Math.round(((c.good + 0.5 * c.timing) / n) * 100),
      pitchPct: Math.round((played / n) * 100),
      rhythmPct: played ? Math.round((c.good / played) * 100) : 0,
      avgCents: centsN ? Math.round(cents / centsN) : null, flat, sharp,
      bars, rate: pass.seg.rate, firstOcc: done.length ? done[0].exp.occ : 0, lastOcc: done.length ? done[done.length - 1].exp.occ : 0,
      rhythmOnly: !!this.opt.rhythmOnly,
    };
  }
}

/* Fingerings for brass. Others show the note name only. */
const TRUMPET_VALVES = { 54: '123', 55: '13', 56: '23', 57: '12', 58: '1', 59: '2', 60: '0', 61: '123', 62: '13', 63: '23', 64: '12', 65: '1', 66: '2', 67: '0', 68: '23', 69: '12', 70: '1', 71: '2', 72: '0', 73: '12', 74: '1', 75: '2', 76: '0', 77: '1', 78: '2', 79: '0', 80: '23', 81: '12', 82: '1', 83: '2', 84: '0' };
const TROMBONE_POS = { 40: 7, 41: 6, 42: 5, 43: 4, 44: 3, 45: 2, 46: 1, 47: 7, 48: 6, 49: 5, 50: 4, 51: 3, 52: 2, 53: 1, 54: 5, 55: 4, 56: 3, 57: 2, 58: 1, 59: 4, 60: 3, 61: 2, 62: 1, 63: 3, 64: 2, 65: 1, 66: 3, 67: 2, 68: 3, 69: 2, 70: 1 };
function fingeringFor(instKey, written, sounding) {
  let v = null;
  if (instKey === 'trumpet') v = TRUMPET_VALVES[written];
  else if (instKey === 'euphonium') v = TRUMPET_VALVES[sounding + 14];
  else if (instKey === 'tuba') v = TRUMPET_VALVES[sounding + 26];
  else if (instKey === 'trombone') { const p = TROMBONE_POS[sounding]; return p ? { kind: 'slide', pos: p } : null; }
  return v != null ? { kind: 'valves', down: [v.includes('1'), v.includes('2'), v.includes('3')] } : null;
}

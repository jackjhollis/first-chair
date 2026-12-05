/* ============================================================
   engine.js — ScoreDoc (notation, parts, timeline, layout) and Transport (scheduling)
   ============================================================ */
function parseXmlMeta(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('This file could not be read as MusicXML.');
  if (doc.documentElement.nodeName === 'score-timewise') throw new Error('This MusicXML file is "timewise". Export it again as a standard (partwise) MusicXML file.');
  if (doc.documentElement.nodeName !== 'score-partwise') throw new Error('This XML file is not MusicXML.');
  const txt = (root, sel) => { const e = root.querySelector(sel); return e ? e.textContent.trim() : ''; };
  const meta = { title: txt(doc, 'work > work-title') || txt(doc, 'movement-title'), composer: txt(doc, 'identification > creator[type="composer"]'), parts: {}, partNames: [], repeats: [], qpm: [] };
  doc.querySelectorAll('part-list > score-part').forEach(sp => {
    const id = sp.getAttribute('id');
    meta.parts[id] = { name: txt(sp, 'part-name'), program: +txt(sp, 'midi-instrument > midi-program') || 0, channel: +txt(sp, 'midi-instrument > midi-channel') || 0 };
    meta.partNames.push(txt(sp, 'part-name') || id);
  });
  const partEls = [...doc.documentElement.children].filter(e => e.nodeName === 'part');
  partEls.forEach(p => {
    const m = meta.parts[p.getAttribute('id')] || (meta.parts[p.getAttribute('id')] = {});
    const tr = p.querySelector('attributes > transpose');
    m.transpose = tr ? (+txt(tr, 'chromatic') || 0) + 12 * (+txt(tr, 'octave-change') || 0) : 0;
    m.perc = m.channel === 10 || txt(p, 'clef > sign') === 'percussion' || (!!p.querySelector('unpitched') && !p.querySelector('pitch'));
    const k = p.querySelector('attributes > key > fifths'); m.fifths = k ? +k.textContent : 0;
    // Bars printed as a repeat sign. For each such bar: how many bars the sign covers, and the first bar of that sign.
    { const reps = new Map(), cur = new Map(); // staff number (0 = every staff of the part) -> the sign now running
      [...p.children].filter(e => e.nodeName === 'measure').forEach((me, i) => {
        const marks = [...me.querySelectorAll(':scope > attributes > measure-style > measure-repeat')];
        for (const mr of marks) if (mr.getAttribute('type') === 'stop') cur.delete(+mr.parentElement.getAttribute('number') || 0);
        for (const mr of marks) if (mr.getAttribute('type') === 'start') { const n = Math.max(1, Math.min(8, parseInt(mr.textContent, 10) || 1)); cur.set(+mr.parentElement.getAttribute('number') || 0, { n, start: i }); }
        if (cur.size) { const o = {}; for (const [st, c] of cur) { const k = i - c.start; o[st] = { n: c.n, first: c.start + Math.floor(k / c.n) * c.n }; } reps.set(i, o); }
      });
      m.reps = reps; }
    // where each printed line began in the original part
    // Tempo, bar by bar, in quarter notes a minute. A mark such as "half note = 102" means 204 quarter notes: the chart's own
    // sound tempo says so, and where there is none the note value in the mark does.
    [...p.children].filter(e => e.nodeName === 'measure').forEach((me, i) => {
      if (meta.qpm[i]) return;
      const snd = [...me.querySelectorAll('sound')].find(x => +x.getAttribute('tempo') > 0);
      if (snd) { meta.qpm[i] = +snd.getAttribute('tempo'); return; }
      const met = me.querySelector('direction-type > metronome'), pm = met && +txt(met, 'per-minute');
      if (pm > 0) { const u = txt(met, 'beat-unit'), f = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 }[u] || 1; meta.qpm[i] = pm * f * (met.querySelector('beat-unit-dot') ? 1.5 : 1); }
    });
    m.breaks = new Set(); [...p.children].filter(e => e.nodeName === 'measure').forEach((me, i) => { const pr = me.querySelector(':scope > print'); if (pr && (pr.getAttribute('new-system') === 'yes' || pr.getAttribute('new-page') === 'yes')) m.breaks.add(i); });
  });
  // repeat structure, read from the first part
  if (partEls[0]) {
    let cur = null, tocodaSeen = false;
    [...partEls[0].children].filter(e => e.nodeName === 'measure').forEach(me => {
      const r = { forward: false, backward: 0, endings: null };
      me.querySelectorAll('barline').forEach(bl => {
        const rep = bl.querySelector('repeat');
        if (rep) { if (rep.getAttribute('direction') === 'forward') r.forward = true; else r.backward = +rep.getAttribute('times') || 2; }
      });
      const ends = [...me.querySelectorAll('barline > ending')];
      const st = ends.find(e => e.getAttribute('type') === 'start');
      if (st) cur = (st.getAttribute('number') || '1').split(/[,\s]+/).map(Number).filter(Boolean);
      if (cur) r.endings = cur.slice();
      if (ends.some(e => /stop|discontinue/.test(e.getAttribute('type')))) cur = null;
      me.querySelectorAll('sound').forEach(s => {
        if (s.getAttribute('dacapo') === 'yes') r.dacapo = true;
        if (s.getAttribute('dalsegno')) r.dalsegno = true;
        if (s.getAttribute('segno')) r.segno = true;
        if (s.getAttribute('coda')) r.coda = true;
        if (s.getAttribute('tocoda')) r.tocoda = true;
        if (s.getAttribute('fine')) r.fine = true;
      });
      me.querySelectorAll('direction-type > words').forEach(w => {
        const t = w.textContent;
        // with the dots, or followed by "al Coda" / "al Fine", or spelt out: two bare letters are more often chord symbols
        if (/(^|[^a-z])d\.\s?c\.|(^|[^a-z])d\.?\s?c\.?\s+al\b|da capo/i.test(t)) r.dacapo = true;
        if (/(^|[^a-z])d\.\s?s\.|(^|[^a-z])d\.?\s?s\.?\s+al\b|dal segno/i.test(t)) r.dalsegno = true;
        if (/to coda/i.test(t)) r.tocoda = true;
        else if (/^\s*fine\s*$/i.test(t)) r.fine = true;
      });
      if (me.querySelector('direction-type > segno')) r.segno = true;
      if (me.querySelector('direction-type > coda')) { if (tocodaSeen) r.coda = true; else if (!r.tocoda && !r.coda) r.tocoda = true; }
      if (r.tocoda) tocodaSeen = true;
      meta.repeats.push(r);
    });
  }
  return meta;
}

const GHOST_MARK = '#000001', GHOST_VEL = 0.3; // a ghost note is played well under the notes round it
/* Play order of bars after following repeats, endings, D.C. and D.S. */
function unrollMeasures(reps, n) {
  const order = []; let i = 0, start = 0, pass = 1, jumped = false, guard = 0, afterEnd = false;
  const counts = {};
  const segno = reps.findIndex(r => r && r.segno), coda = reps.findIndex(r => r && r.coda);
  while (i < n && guard++ < 4000) {
    const r = reps[i] || {};
    if (r.forward && start !== i) { start = i; pass = 1; }
    if (r.endings) {
      const want = jumped ? Math.max(...r.endings, 2) : pass;
      const top = Math.max(...r.endings);
      if (!(r.endings.includes(want) || (jumped && r.endings.includes(top) && top >= 2))) { if (r.backward) afterEnd = true; i++; continue; }
    } else if (afterEnd) { afterEnd = false; pass = 1; start = i; } // past the last ending: a new section begins here
    order.push(i);
    if (jumped && r.fine) break;
    if (jumped && r.tocoda && coda > i) { i = coda; continue; }
    if (r.backward && !jumped) {
      counts[i] = (counts[i] || 0) + 1;
      if (counts[i] < r.backward) { pass++; i = start; continue; }
      pass = 1; start = i + 1;
    }
    if (r.dacapo && !jumped) { jumped = true; i = 0; continue; }
    if (r.dalsegno && !jumped && segno >= 0) { jumped = true; i = segno; continue; }
    i++;
  }
  return order.length ? order : [...Array(n).keys()];
}

// A drum-staff note to a General MIDI drum, by where it sits on the staff and the shape of its head:
//   bottom space bass drum, second space floor tom, third space snare, fourth line tom 2, top space tom 1,
//   cross on the top line ride, cross above the staff closed hi-hat (circled: open hi-hat),
//   cross below the staff hi-hat pedal, cross on the ledger line above crash.
// Notes below middle C are taken to be MIDI drum numbers already (drum tracks from MIDI files).
function drumNoteFor(w, x, circle) {
  if (w < 60) return w;
  if (w <= 63) return x ? 44 : 36;          // below the staff: hi-hat pedal (a plain note there is a low bass drum)
  if (w <= 65) return x ? 44 : 36;          // bottom line and space: bass drum
  if (w <= 70) return 43;                   // second space: floor tom
  if (w <= 73) return x ? 37 : 38;          // third space: snare (cross: side stick)
  if (w <= 75) return 47;                   // fourth line: tom 2
  if (w === 76) return x ? 51 : 50;         // top space: tom 1
  if (w === 77) return x || circle ? 51 : 50; // top line: ride
  if (w <= 80) return circle ? 46 : 42;     // above the staff: hi-hat, open when circled
  return 49;                                // ledger line above and higher: crash
}

class ScoreDoc {
  constructor(host) { this.host = host; this.osmd = null; this.swing = false; this.swingAt = []; this.swingMap = null; this.zoom = 1; this.repeatSigns = true; this.uncovered = new Set(); }
  /* Swing: on or off at the start, then any changes by bar number ([bar, 1 for swung or 0 for straight]). */
  setSwing(base, changes) {
    this.swing = !!base; this.swingAt = Array.isArray(changes) ? changes.slice() : []; this.swingMap = null;
    if (!this.measures || !this.swingAt.length) return;
    const map = this.measures.map(() => this.swing);
    for (const [bar, on] of this.swingAt.slice().sort((a, b) => a[0] - b[0])) { const from = this.measures.findIndex(m => m.number >= bar); if (from >= 0) for (let i = from; i < map.length; i++) map[i] = !!on; }
    this.swingMap = map;
  }

  async load(xml) {
    this.meta = parseXmlMeta(xml);
    this.host.innerHTML = '';
    this.osmd = new opensheetmusicdisplay.OpenSheetMusicDisplay(this.host, {
      autoResize: false, backend: 'svg', drawTitle: true, drawSubtitle: false, drawComposer: true, drawCredits: false,
      drawPartNames: true, drawPartAbbreviations: false, drawMeasureNumbers: true, drawMeasureNumbersOnlyAtSystemStart: true, autoBeam: !/<beam[\s>]/.test(xml), followCursor: false,
      drawingParameters: 'default', pageFormat: 'Endless',
    });
    // keep staff spacing on the plain canvas path: the WebGL path mis-measures some systems
    const R = this.osmd.EngravingRules;
    R.AlwaysSetPreferredSkyBottomLineBackendAutomatically = false; R.PreferredSkyBottomLineBatchCalculatorBackend = 0; R.SkyBottomLineWebGLMinMeasures = Infinity;
    // A ghost note is written with brackets round its notehead. The notation library keeps no record of the brackets, so each such
    // notehead is also given a colour one step off black: that travels with the note, and marks it for the player and for drawing.
    await this.osmd.load(xml.replace(/<notehead\b([^>]*)>/g, (m, at) => (/parentheses="yes"/.test(at) && !/color=/.test(at) ? `<notehead${at} color="${GHOST_MARK}">` : m)));
    const sheet = this.osmd.Sheet;
    // The library refuses to fold rests into a multi-bar rest when any part, even a hidden one, has a dynamic or
    // text in that bar. Only what is printed in the part on screen should count.
    if (sheet.SourceMeasures.length) {
      const proto = Object.getPrototypeOf(sheet.SourceMeasures[0]);
      if (!proto.fcPatched) {
        proto.fcPatched = true;
        proto.canBeReducedToMultiRest = function () {
          if (this.firstRepetitionInstructions.length > 0 || this.lastRepetitionInstructions.length > 0) return false;
          for (const c of this.verticalSourceStaffEntryContainers) if (c) for (const se of c.StaffEntries) if (se && se.ParentStaff.ParentInstrument.Visible) {
            if (se.ChordContainers.length > 0 || se.ParentStaff.hasLyrics) return false;
            for (const ve of se.VoiceEntries) for (const n of ve.Notes) if (!n.isRest()) return false;
          }
          if (this.hasMoodExpressions) return false;
          const st = this.fcStaves || [];
          for (let i = 0; i < this.staffLinkedExpressions.length; i++) { const ex = this.staffLinkedExpressions[i]; if (ex && ex.length > 0 && (!st[i] || st[i].ParentInstrument.Visible)) return false; }
          for (const t of this.lastInstructionsStaffEntries) for (let e = 0, n = t ? t.Instructions.length : 0; e < n; ++e) if (t.Instructions[e] instanceof opensheetmusicdisplay.ClefInstruction) return false;
          return !this.Duration || !this.ActiveTimeSignature || this.Duration.RealValue === this.ActiveTimeSignature.RealValue;
        };
      }
      sheet.SourceMeasures.forEach(sm => { sm.fcStaves = sheet.Staves; });
    }
    this.parts = sheet.Instruments.map((ins, i) => {
      const m = this.meta.parts[ins.IdString] || {};
      const inst = instrumentFor(ins.Name);
      return {
        index: i, name: (ins.Name || 'Part ' + (i + 1)).trim(), transpose: m.transpose || 0, perc: !!m.perc, fifths: m.fifths || 0, breaks: m.breaks || new Set(), reps: m.reps || new Map(),
        timbre: m.perc ? 'perc' : inst.key !== 'other' ? inst.timbre : timbreForProgram(m.program), instKey: m.perc ? 'drums' : inst.key,
      };
    });
    let qpmNow = null;
    this.measures = sheet.SourceMeasures.map((m, i) => {
      const ts = m.ActiveTimeSignature, q = this.meta && this.meta.qpm; if (q && q[i]) qpmNow = q[i];
      return { mi: i, number: m.MeasureNumber, abs: m.AbsoluteTimestamp.RealValue, dur: m.Duration.RealValue, bpm: qpmNow || (m.TempoInBPM > 0 ? m.TempoInBPM : 120), beats: ts ? ts.Numerator : 4, beatType: ts ? ts.Denominator : 4 };
    });
    this.readSteps();
    this.order = unrollMeasures(this.meta.repeats, this.measures.length);
    this.setSwing(this.swing, this.swingAt);
    this.buildTimeline();
  }

  readSteps() {
    const sheet = this.osmd.Sheet, insts = sheet.Instruments, NH = opensheetmusicdisplay.NoteHeadShape;
    const it = sheet.MusicPartManager.getIterator(); it.SkipInvisibleNotes = false;
    this.steps = this.measures.map(() => []); this.ghosts = [];
    let guard = 0;
    while (!it.EndReached && guard++ < 200000) {
      const mi = it.CurrentMeasureIndex, m = this.measures[mi];
      if (m) {
        const entries = [], graces = [];
        const isGhost = n => String(n.NoteheadColorXml || n.noteheadColorXml || '').toLowerCase().startsWith(GHOST_MARK);
        for (const ve of it.CurrentVoiceEntries || []) {
          const pi = insts.indexOf(ve.ParentSourceStaffEntry.ParentStaff.ParentInstrument);
          const part = this.parts[pi]; if (!part) continue;
          if (ve.IsGrace) { // flams, drags and other grace notes: played just ahead of the note they lean on, never marked
            for (const n of ve.Notes) {
              if (n.isRest() || !n.Pitch) continue;
              const shape = n.Notehead ? n.Notehead.Shape : null, written = n.halfTone + 12;
              graces.push({ part: pi, midi: part.perc ? drumNoteFor(written, !!NH && (shape === NH.X || shape === NH.CIRCLEX), !!NH && shape === NH.CIRCLEX) : written + part.transpose, ve });
            }
            continue;
          }
          for (const n of ve.Notes) {
            if (n.isRest() || !n.Pitch) continue;
            // slashes and rhythm diamonds tell a player to comp or solo over the changes: nothing to play back or to mark
            const shape = n.Notehead ? n.Notehead.Shape : null;
            if (shape != null && NH && (shape === NH.SLASH || (shape === NH.DIAMOND && !part.perc))) continue;
            let len = n.Length.RealValue, notes = [n];
            if (n.NoteTie) {
              if (n.NoteTie.StartNote !== n) continue;
              notes = n.NoteTie.Notes.slice(); len = notes.reduce((s, x) => s + x.Length.RealValue, 0);
            }
            const written = n.halfTone + 12;
            // a roll: strokes across the stem. Tied notes that carry on the roll are part of the same one.
            const roll = notes.reduce((k, x) => Math.max(k, (x.TremoloInfo && x.TremoloInfo.tremoloStrokes) || x.TremoloStrokes || 0), 0);
            const ghost = isGhost(n); if (ghost) this.ghosts.push(n);
            entries.push({ part: pi, written, midi: part.perc ? drumNoteFor(written, !!NH && (shape === NH.X || shape === NH.CIRCLEX), !!NH && shape === NH.CIRCLEX) : written + part.transpose, len, notes, roll, ghost });
          }
        }
        if (entries.length || graces.length) this.steps[mi].push({ rel: it.currentTimeStamp.RealValue - m.abs, entries, graces });
      }
      it.moveToNext();
    }
  }

  warp(rel, m) { // swing: push the off-beat eighth back to two-thirds of the beat
    // (in 4/4 and in cut time: the eighths are the same notes in both)
    if (!(this.swingMap ? this.swingMap[m.mi] : this.swing) || (m.beatType !== 4 && m.beatType !== 2)) return rel;
    const pos = rel * 4, b = Math.floor(pos + 1e-9), f = pos - b, r = 2 / 3;
    const g = f < 0.5 ? f * (r / 0.5) : r + (f - 0.5) * ((1 - r) / 0.5);
    return (b + g) / 4;
  }

  buildTimeline() {
    let t = 0;
    this.occ = this.order.map((mi, k) => {
      const m = this.measures[mi], spw = 240 / m.bpm, o = { k, mi, t0: t, t1: t + m.dur * spw, spw, number: m.number };
      t = o.t1; return o;
    });
    this.duration = t;
    const events = [], beats = [], extras = [];
    for (const o of this.occ) {
      const m = this.measures[o.mi];
      for (const st of this.steps[o.mi]) {
        const a = o.t0 + this.warp(st.rel, m) * o.spw;
        for (const e of st.entries) {
          const b = o.t0 + this.warp(st.rel + e.len, m) * o.spw;
          events.push({ t: a, dur: Math.max(0.03, b - a), midi: e.midi, written: e.written, part: e.part, occ: o.k, notes: e.notes, vel: e.ghost ? GHOST_VEL : 0.8 });
          // A roll is played as a run of strokes for as long as the note lasts: three strokes on the stem is a buzz or 32nd-note roll,
          // two is sixteenths, one is eighths. The spacing follows the tempo but stays between a fast buzz and a slow rattle.
          if (e.roll) {
            const unit = o.spw / (e.roll >= 3 ? 32 : e.roll === 2 ? 16 : 8), gap = e.roll >= 3 ? Math.min(0.085, Math.max(0.05, unit)) : Math.max(0.05, unit);
            for (let t = a + gap; t < b - gap * 0.4; t += gap) extras.push({ t, dur: Math.min(0.2, gap * 1.6), midi: e.midi, part: e.part, vel: this.parts[e.part].perc ? 0.5 : 0.6 });
          }
        }
        // grace notes sit just ahead of the beat: a flam about a thirtieth of a second, a drag or ruff a little wider apart
        const gs = st.graces || [];
        if (gs.length) {
          const groups = new Map(); for (const g of gs) { if (!groups.has(g.ve)) groups.set(g.ve, groups.size); }
          const byPart = new Map(); for (const g of gs) { const k = g.part; if (!byPart.has(k)) byPart.set(k, []); if (!byPart.get(k).includes(g.ve)) byPart.get(k).push(g.ve); }
          for (const g of gs) { const order = byPart.get(g.part), n = order.length, i = order.indexOf(g.ve), gap = n > 1 ? 0.045 : 0.032; extras.push({ t: Math.max(0, a - (n - i) * gap), dur: 0.09, midi: g.midi, part: g.part, vel: 0.45 }); }
        }
      }
      const bw = this.beatWhole(m), nominal = m.beats / m.beatType;
      const nb = Math.max(1, Math.round(m.dur / bw)), short = m.dur < nominal - 1e-6;
      for (let i = 0; i < nb; i++) beats.push({ t: o.t1 - (nb - i) * bw * o.spw, accent: i === 0 && !short, occ: o.k });
    }
    events.sort((x, y) => x.t - y.t || x.part - y.part); extras.sort((x, y) => x.t - y.t);
    this.events = events; this.beats = beats; this.extras = extras; // extras are heard but never marked: grace notes and the strokes of a roll
  }
  beatWhole(m) { return m.beatType === 8 && m.beats % 3 === 0 && m.beats > 3 ? 3 / 8 : 1 / m.beatType; }

  occAt(t) {
    const o = this.occ; let lo = 0, hi = o.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (o[mid].t0 <= t + 1e-6) lo = mid; else hi = mid - 1; }
    return o[lo];
  }
  countIn(t) {
    const o = this.occAt(t), m = this.measures[o.mi], bw = this.beatWhole(m), nominal = m.beats / m.beatType;
    let n = Math.max(1, Math.round(nominal / bw));
    if (Math.abs(t - o.t0) < 1e-3 && m.dur < nominal - 1e-6) n += Math.round((nominal - m.dur) / bw);
    else if (t > o.t0 + 1e-3) { // starting inside a bar: count to the same place in the bar before
      const into = (t - o.t0) / o.spw; n = Math.max(1, Math.round(into / bw)) + (into / bw < 1.5 ? Math.round(nominal / bw) : 0);
    }
    return { n, beatSec: bw * o.spw, perBar: Math.round(nominal / bw) };
  }
  bpmAt(t) { const m = this.measures[this.occAt(t).mi]; const bw = this.beatWhole(m); return m.bpm / (bw * 4); }

  /* the notes one part is expected to play, top note of any chord */
  expected(pi) {
    const out = []; let last = null;
    for (const e of this.events) {
      if (e.part !== pi) continue;
      if (last && Math.abs(last.t - e.t) < 1e-4) { last.notes = last.notes.concat(e.notes); if (e.midi > last.midi) { last.midi = e.midi; last.written = e.written; last.dur = e.dur; } continue; }
      last = { t: e.t, dur: e.dur, midi: e.midi, written: e.written, occ: e.occ, notes: e.notes.slice(), idx: out.length };
      out.push(last);
    }
    return out;
  }

  render(visible, zoom) {
    const insts = this.osmd.Sheet.Instruments;
    let count = 0;
    insts.forEach((ins, i) => { ins.Visible = !visible || visible.has(i); if (ins.Visible) count++; });
    this.zoom = zoom || 1; this.osmd.zoom = this.zoom;
    this.osmd.setOptions({ drawPartNames: count > 1 });
    // One part on its own is laid out like the printed part: the same bars on each line (when the screen is wide
    // enough to hold them) and rests gathered into multi-bar rests. The full score flows freely.
    const sms = this.osmd.Sheet.SourceMeasures, solo = count === 1 ? this.parts.find((p, i) => insts[i].Visible) : null;
    const wide = this.host.clientWidth / this.zoom >= 700;
    const lines = on => { this.osmd.EngravingRules.NewSystemAtXMLNewSystemAttribute = on; sms.forEach((sm, i) => { sm.printNewSystemXml = on && solo.breaks.has(i); sm.isReducedToMultiRest = false; sm.multipleRestMeasures = 0; sm.multipleRestMeasureNumber = 0; }); };
    const printed = !!(solo && wide && solo.breaks.size);
    lines(printed);
    const key = [...insts.map(i => (i.Visible ? 1 : 0))].join('');
    if (this.shownKey !== key) { this.shownKey = key; try { this.osmd.updateGraphic(); } catch (e) { console.warn('updateGraphic', e); } }
    this.osmd.render();
    // If a printed line holds more bars than fit across the screen, the leftover bar would sit alone on a line of its own before the
    // next printed line starts. Then the chart is too dense for this width: let it flow freely instead.
    if (printed) {
      const n = this.osmd.GraphicSheet.MusicPages.reduce((a, pg) => a + pg.MusicSystems.length, 0);
      if (n > solo.breaks.size + 1) { lines(false); this.osmd.render(); }
    }
    this.computeLayout();
    this.drawGhosts();
    this.drawRepeats();
  }

  /* Bars the chart prints as a repeat sign are shown as the sign, as on the page, with the written-out notes underneath still played
     and marked. A bar in `uncovered` (the player slipped there) shows its notes instead, along with the rest of its sign. */
  repeatOf(pi, staffNo, mi) { const o = this.parts[pi] && this.parts[pi].reps.get(mi); return o ? (o[staffNo] || o[0] || null) : null; }
  hasRepeatSigns() { return this.parts.some(p => p.reps.size > 0); }
  uncover(list) { // bar indexes to show in full: each brings the whole of its sign with it
    for (const mi of list) for (const p of this.parts) { const o = p.reps.get(mi); if (!o) continue; for (const k in o) for (let j = 0; j < o[k].n; j++) this.uncovered.add(o[k].first + j); }
  }
  drawRepeats() {
    const svg = this.host.querySelector('svg'); if (!svg) return;
    svg.querySelectorAll('.fc-repeat').forEach(el => el.remove());
    if (!this.repeatSigns || !this.hasRepeatSigns()) return;
    const NS = 'http://www.w3.org/2000/svg', ml = this.osmd.GraphicSheet.MeasureList, insts = this.osmd.Sheet.Instruments;
    // one staff space in the picture's own units (the picture may be scaled to the zoom)
    const vb = svg.viewBox && svg.viewBox.baseVal, wide = svg.getBoundingClientRect().width, u = 10 * this.zoom * (vb && vb.width && wide ? vb.width / wide : 1);
    let paper = '#fff'; for (let el = this.host; el; el = el.parentElement) { const c = getComputedStyle(el).backgroundColor; if (c && c !== 'transparent' && !/rgba\(0, 0, 0, 0\)/.test(c)) { paper = c; break; } }
    const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'fc-repeat'); g.setAttribute('pointer-events', 'none');
    const add = (name, attrs) => { const el = document.createElementNS(NS, name); for (const k in attrs) el.setAttribute(k, attrs[k]); g.appendChild(el); return el; };
    const boxes = new Map(); // "part:staff:bar" -> where that bar sits
    for (let mi = 0; mi < this.measures.length; mi++) {
      if (this.uncovered.has(mi)) continue;
      for (const gm of ml[mi] || []) {
        if (!gm || !gm.ParentStaff || !gm.ParentStaff.ParentInstrument.Visible || !gm.ParentMusicSystem || !(gm.PositionAndShape.Size.width > 0)) continue;
        const ins = gm.ParentStaff.ParentInstrument, pi = insts.indexOf(ins), staffNo = ins.Staves.indexOf(gm.ParentStaff) + 1, rep = this.repeatOf(pi, staffNo, mi); if (!rep) continue;
        const line = gm.ParentStaffLine, sys = gm.ParentMusicSystem; if (!line) continue;
        const top = (sys.PositionAndShape.AbsolutePosition.y + line.PositionAndShape.RelativePosition.y) * u;
        // from just left of the bar's first note (so a clef at the start of a line stays) to just short of its closing bar line
        const gx = gm.PositionAndShape.AbsolutePosition.x, firstNote = Math.min(...(gm.staffEntries || []).map(se => se.PositionAndShape.AbsolutePosition.x + Math.min(0, se.PositionAndShape.BorderLeft || 0)).filter(v => v > 0));
        const x0 = Math.max(gx * u + 0.15 * u, (isFinite(firstNote) ? Math.min(firstNote - 0.6, gx + (gm.beginInstructionsWidth || 0)) : gx + (gm.beginInstructionsWidth || 0)) * u), x1 = (gx + gm.PositionAndShape.Size.width - (gm.endInstructionsWidth || 0)) * u - 0.15 * u;
        if (!(x1 > x0)) continue;
        add('rect', { x: x0, y: top - 4.6 * u, width: x1 - x0, height: 13.2 * u, fill: paper });
        for (let k = 0; k < 5; k++) add('path', { d: `M ${x0 - 0.3 * u} ${top + k * u} H ${x1 + 0.3 * u}`, stroke: '#000', 'stroke-width': Math.max(0.8, 0.1 * u), fill: 'none' });
        boxes.set(pi + ':' + staffNo + ':' + mi, { x0, x1, top, sys: sys.Id, rep, mi });
      }
    }
    // the signs: one slash and two dots for one or two bars, two slashes for four; over a bar line, with its number, when it covers more than one bar
    const sign = (cx, top, n) => {
      const cy = top + 2 * u, slashes = n >= 4 ? 2 : 1, gap = 0.75 * u, w = 1.05 * u, t = 0.55 * u, span = (slashes - 1) * gap;
      for (let k = 0; k < slashes; k++) { const x = cx - span / 2 + k * gap; add('path', { d: `M ${x - w / 2 - t / 2} ${cy + u} L ${x - w / 2 + t / 2} ${cy + u} L ${x + w / 2 + t / 2} ${cy - u} L ${x + w / 2 - t / 2} ${cy - u} Z`, fill: '#000' }); }
      add('circle', { cx: cx - span / 2 - 0.85 * u, cy: cy - 0.5 * u, r: 0.24 * u, fill: '#000' }); add('circle', { cx: cx + span / 2 + 0.85 * u, cy: cy + 0.5 * u, r: 0.24 * u, fill: '#000' });
      if (n > 1) { const tx = add('text', { x: cx, y: top - 0.9 * u, 'text-anchor': 'middle', 'font-size': 1.9 * u, 'font-weight': '700', 'font-family': 'Georgia, "Times New Roman", serif', fill: '#000' }); tx.textContent = String(n); }
    };
    const done = new Set();
    for (const [key, b] of boxes) {
      const [pi, staffNo] = key.split(':'), n = b.rep.n, id = pi + ':' + staffNo + ':' + b.rep.first; if (done.has(id)) continue; done.add(id);
      if (n === 1) { sign((b.x0 + b.x1) / 2, b.top, 1); continue; }
      const left = boxes.get(pi + ':' + staffNo + ':' + (b.rep.first + n / 2 - 1)), right = boxes.get(pi + ':' + staffNo + ':' + (b.rep.first + n / 2));
      if (left && right && left.sys === right.sys) sign((left.x1 + right.x0) / 2, left.top, n); // across the middle bar line, as printed
      else if (left) sign(left.x1 - 1.9 * u, left.top, n); // the sign's two halves fell on different lines: it closes the first line
      else if (right) sign(right.x0 + 1.9 * u, right.top, n);
      else sign((b.x0 + b.x1) / 2, b.top, n);
    }
    svg.appendChild(g);
  }

  /* brackets round ghost notes: the notation library does not draw them, so they are added to the picture after each drawing */
  drawGhosts() {
    const svg = this.host.querySelector('svg'); if (!svg || !this.ghosts || !this.ghosts.length) return;
    svg.querySelectorAll('.fc-ghost').forEach(el => el.remove());
    const NS = 'http://www.w3.org/2000/svg', box = svg.getBoundingClientRect(), vb = svg.viewBox && svg.viewBox.baseVal, kx = vb && vb.width ? vb.width / box.width : 1, ky = vb && vb.height ? vb.height / box.height : 1;
    const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'fc-ghost'); g.setAttribute('fill', 'none'); g.setAttribute('stroke', '#000'); g.setAttribute('stroke-linecap', 'round');
    for (const n of this.ghosts) {
      let head = null;
      try { const gn = this.osmd.rules.GNote(n), el = gn && gn.getSVGGElement ? gn.getSVGGElement() : null; head = el && el.isConnected ? (el.querySelector('.vf-notehead') || el) : null; } catch (e) { head = null; }
      if (!head) continue;
      const r = head.getBoundingClientRect(); if (!r.width || !r.height) continue;
      const x0 = (r.left - box.left) * kx + (vb ? vb.x : 0), x1 = (r.right - box.left) * kx + (vb ? vb.x : 0), cy = (r.top + r.height / 2 - box.top) * ky + (vb ? vb.y : 0);
      const hh = Math.max(5, Math.min(9, r.height * ky * 0.75)), bow = hh * 0.45, pad = hh * 0.28;
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', `M ${x0 - pad} ${cy - hh} Q ${x0 - pad - bow} ${cy} ${x0 - pad} ${cy + hh} M ${x1 + pad} ${cy - hh} Q ${x1 + pad + bow} ${cy} ${x1 + pad} ${cy + hh}`);
      p.setAttribute('stroke-width', String(Math.max(0.9, hh * 0.16)));
      g.appendChild(p);
    }
    svg.appendChild(g);
  }

  computeLayout() {
    const unit = 10 * this.zoom, ml = this.osmd.GraphicSheet.MeasureList, layout = [];
    for (let mi = 0; mi < this.measures.length; mi++) {
      const row = (ml[mi] || []).filter(g => g && g.ParentStaff && g.ParentStaff.ParentInstrument.Visible && g.ParentMusicSystem && g.ParentMusicSystem.StaffLines.length && g.PositionAndShape.Size.width > 0);
      if (!row.length) { layout.push(null); continue; }
      const g0 = row[0], sys = g0.ParentMusicSystem, lines = sys.StaffLines;
      const top = sys.PositionAndShape.AbsolutePosition.y + lines[0].PositionAndShape.RelativePosition.y;
      const lastLine = lines[lines.length - 1];
      const bottom = sys.PositionAndShape.AbsolutePosition.y + lastLine.PositionAndShape.RelativePosition.y + (lastLine.StaffHeight || 4);
      const pts = new Map();
      for (const g of row) for (const se of g.staffEntries) {
        const rel = Math.round(se.relInMeasureTimestamp.RealValue * 1e6) / 1e6, x = se.PositionAndShape.AbsolutePosition.x;
        if (x > 0 && (!pts.has(rel) || x < pts.get(rel))) pts.set(rel, x);
      }
      const x0 = g0.PositionAndShape.AbsolutePosition.x, w = g0.PositionAndShape.Size.width;
      layout.push({
        sys: sys.Id, y: (top - 1.5) * unit, h: (bottom - top + 3) * unit, x0: x0 * unit, x1: (x0 + w) * unit,
        pts: [...pts.entries()].sort((a, b) => a[0] - b[0]).map(([rel, x]) => [rel, x * unit]),
      });
    }
    // bars folded into one multi-bar rest share its box: each takes an equal slice, so the playhead crosses it steadily
    const sms = this.osmd.Sheet.SourceMeasures;
    for (let mi = 0; mi < layout.length; mi++) {
      const n = sms[mi] && sms[mi].isReducedToMultiRest ? sms[mi].multipleRestMeasures : 0, base = layout[mi];
      if (!(n > 1) || !base) continue;
      for (let j = 0; j < n && mi + j < layout.length; j++) layout[mi + j] = Object.assign({}, base, { x0: base.x0 + ((base.x1 - base.x0) * j) / n, x1: base.x0 + ((base.x1 - base.x0) * (j + 1)) / n, pts: [] });
      mi += n - 1;
    }
    this.layout = layout;
    const anchors = [];
    for (const o of this.occ) {
      const L = layout[o.mi], m = this.measures[o.mi]; if (!L) continue;
      if (!L.pts.length || L.pts[0][0] > 1e-6) anchors.push({ t: o.t0, x: L.pts.length ? Math.max(L.x0, L.pts[0][1] - 14) : L.x0 + 8, y: L.y, h: L.h, sys: L.sys, occ: o.k });
      for (const [rel, x] of L.pts) anchors.push({ t: o.t0 + this.warp(rel, m) * o.spw, x, y: L.y, h: L.h, sys: L.sys, occ: o.k });
      anchors.push({ t: o.t1 - 1e-4, x: L.x1 - 4, y: L.y, h: L.h, sys: L.sys, occ: o.k });
    }
    this.anchors = anchors;
  }

  posAt(t) {
    const a = this.anchors; if (!a || !a.length) return null;
    let lo = 0, hi = a.length - 1;
    if (t <= a[0].t) return a[0];
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (a[mid].t <= t) lo = mid; else hi = mid - 1; }
    const p = a[lo], q = a[lo + 1];
    if (!q || q.sys !== p.sys || q.t <= p.t || q.x < p.x) return p;
    const f = (t - p.t) / (q.t - p.t);
    return { x: p.x + (q.x - p.x) * f, y: p.y, h: p.h, sys: p.sys, occ: p.occ };
  }
  /* nearest playable time to a click on the page */
  timeAtPoint(x, y) {
    let best = null, bd = Infinity;
    for (const a of this.anchors || []) {
      if (y < a.y - 30 || y > a.y + a.h + 30) continue;
      const d = Math.abs(a.x - x); if (d < bd) { bd = d; best = a; }
    }
    return best ? this.occ[best.occ].t0 : null;
  }

  noteEl(n) {
    try { const g = this.osmd.rules.GNote(n), el = g && g.getSVGGElement ? g.getSVGGElement() : null; return el && el.isConnected ? el : null; } catch (e) { return null; }
  }
  paint(notes, color) {
    for (const n of notes) {
      const el = this.noteEl(n); if (!el) continue;
      el.querySelectorAll('path, rect').forEach(p => {
        const f = p.getAttribute('fill'), s = p.getAttribute('stroke');
        if (f && f !== 'none') p.setAttribute('fill', color);
        if (s && s !== 'none') p.setAttribute('stroke', color);
      });
    }
  }
}

/* ---------- Transport: schedules notes and clicks slightly ahead of the audio clock ---------- */
class Transport {
  constructor(doc) {
    this.doc = doc; this.state = 'stopped'; this.pos = 0; this.rate = 1; this.loop = null;
    this.opts = { countIn: true, click: true, autoSpeed: 0, maxRate: 1.5 };
    this.segs = []; this.handlers = {}; this.timer = null; this.endTimer = null; this.count = null; this.queue = null;
  }
  on(ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); }
  emit(ev, arg) { (this.handlers[ev] || []).forEach(fn => fn(arg)); }
  range() {
    const d = this.doc;
    if (this.loop) return [d.occ[this.loop.a].t0, d.occ[this.loop.b].t1];
    return [0, d.duration];
  }
  get playing() { return this.state !== 'stopped'; }

  now() {
    if (this.state === 'stopped' || !this.segs.length) return this.pos;
    const ct = Sound.ctx.currentTime; let seg = this.segs[0];
    for (const s of this.segs) { if (s.audioT0 <= ct) seg = s; else break; }
    return Math.max(seg.scoreT0, Math.min(seg.scoreEnd, seg.scoreT0 + (ct - seg.audioT0) * seg.rate));
  }
  currentSeg() {
    const ct = Sound.ctx.currentTime; let seg = this.segs[0];
    for (const s of this.segs) { if (s.audioT0 <= ct) seg = s; else break; }
    return seg;
  }

  play(skipCountIn) {
    const ctx = Sound.ensure(); this.halt();
    const [ra, rb] = this.range();
    let start = this.pos; if (start < ra - 1e-6 || start >= rb - 0.02) start = ra;
    let audioStart = ctx.currentTime + 0.12;
    this.count = null;
    if (this.opts.countIn && !skipCountIn) {
      const ci = this.doc.countIn(start), step = ci.beatSec / this.rate;
      for (let i = 0; i < ci.n; i++) Sound.click(audioStart + i * step, i % ci.perBar === 0, 1);
      this.count = { t0: audioStart, step, n: ci.n, perBar: ci.perBar };
      audioStart += ci.n * step;
    }
    this.state = 'playing';
    this.pushSeg({ audioT0: audioStart, scoreT0: start, scoreEnd: rb, rate: this.rate, pass: 0 });
    this.timer = setInterval(() => this.schedule(), 25);
    this.schedule();
    this.emit('start');
  }
  /* Play a planned list of stretches, each { audioT0, scoreT0, scoreEnd, rate } with its own place on the audio clock.
     Listen back uses this to put the band under a recorded take exactly as it ran: same bars, same tempo, same loops. */
  replay(plan) {
    Sound.ensure(); this.halt();
    if (!plan.length) return false;
    this.queue = plan.slice(1); this.state = 'playing';
    this.pushSeg(Object.assign({ pass: 0, replay: true }, plan[0]));
    this.timer = setInterval(() => this.schedule(), 25);
    this.schedule();
    this.emit('start');
    return true;
  }
  pushSeg(seg) {
    const ev = this.doc.events, bt = this.doc.beats, xv = this.doc.extras || [];
    let i = 0; while (i < ev.length && ev[i].t < seg.scoreT0 - 1e-6) i++;
    let x = 0; while (x < xv.length && xv[x].t < seg.scoreT0 - 1e-6) x++; seg.xv = x;
    let j = 0; while (j < bt.length && bt[j].t < seg.scoreT0 - 1e-6) j++;
    seg.ev = i; seg.bt = j; seg.audioEnd = seg.audioT0 + (seg.scoreEnd - seg.scoreT0) / seg.rate;
    this.segs.push(seg); if (this.segs.length > 4) this.segs.shift();
    this.emit('segment', seg);
  }
  schedule() {
    const ctx = Sound.ctx, horizon = ctx.currentTime + 0.2, ev = this.doc.events, bt = this.doc.beats, xv = this.doc.extras || [], parts = this.doc.parts;
    let seg = this.segs[this.segs.length - 1], guard = 0;
    while (seg && guard++ < 8) {
      const toAudio = t => seg.audioT0 + (t - seg.scoreT0) / seg.rate;
      while (seg.ev < ev.length && ev[seg.ev].t < seg.scoreEnd - 1e-6 && toAudio(ev[seg.ev].t) < horizon) {
        const e = ev[seg.ev++];
        Sound.note(e.part, parts[e.part].timbre, e.midi, Math.max(toAudio(e.t), ctx.currentTime), Math.min(e.dur, seg.scoreEnd - e.t) / seg.rate, e.vel || 0.8, parts[e.part].instKey);
      }
      while (seg.xv < xv.length && xv[seg.xv].t < seg.scoreEnd - 1e-6 && toAudio(xv[seg.xv].t) < horizon) {
        const e = xv[seg.xv++];
        Sound.note(e.part, parts[e.part].timbre, e.midi, Math.max(toAudio(e.t), ctx.currentTime), Math.min(e.dur, seg.scoreEnd - e.t) / seg.rate, e.vel, parts[e.part].instKey);
      }
      while (seg.bt < bt.length && bt[seg.bt].t < seg.scoreEnd - 1e-6 && toAudio(bt[seg.bt].t) < horizon) {
        const b = bt[seg.bt++];
        if (this.opts.click) Sound.click(Math.max(toAudio(b.t), ctx.currentTime), b.accent, 0.8);
      }
      if (seg.audioEnd >= horizon) break;
      if (this.queue) {
        if (!this.queue.length) { if (!this.endTimer) this.endTimer = setTimeout(() => this.finish(), Math.max(0, (seg.audioEnd - ctx.currentTime) * 1000 + 60)); break; }
        seg = Object.assign({ pass: seg.pass + 1, replay: true }, this.queue.shift());
        this.pushSeg(seg);
      } else if (this.loop) {
        let rate = seg.rate;
        if (this.opts.autoSpeed > 0) rate = Math.min(Math.max(seg.rate, this.opts.maxRate), seg.rate + this.opts.autoSpeed);
        const [ra, rb] = this.range();
        if (rate !== this.rate) { this.rate = rate; this.emit('rate', rate); }
        seg = { audioT0: seg.audioEnd, scoreT0: ra, scoreEnd: rb, rate, pass: seg.pass + 1 };
        this.pushSeg(seg);
      } else {
        if (!this.endTimer) this.endTimer = setTimeout(() => this.finish(), Math.max(0, (seg.audioEnd - ctx.currentTime) * 1000 + 60));
        break;
      }
    }
  }
  halt() {
    clearInterval(this.timer); clearTimeout(this.endTimer); this.timer = this.endTimer = null;
    Sound.silence(); this.segs = []; this.count = null; this.queue = null;
  }
  pause() { if (!this.playing) return; this.pos = this.now(); this.halt(); this.state = 'stopped'; this.emit('stop', { ended: false }); }
  finish() { this.pos = this.range()[0]; this.halt(); this.state = 'stopped'; this.emit('stop', { ended: true }); }
  seek(t) {
    const was = this.playing; if (was) { this.halt(); this.state = 'stopped'; this.emit('stop', { ended: false, seeking: true }); }
    this.pos = Math.max(0, Math.min(this.doc.duration - 0.01, t)); this.emit('seek');
  }
  setRate(r) {
    r = Math.max(0.3, Math.min(2, r));
    if (this.queue) this.pause(); // a take being played back keeps the tempo it was played at
    if (this.playing) { const p = this.now(); this.halt(); this.rate = r; this.pos = p; this.state = 'playing'; this.pushSeg({ audioT0: Sound.ctx.currentTime + 0.06, scoreT0: p, scoreEnd: this.range()[1], rate: r, pass: 0, replant: true }); this.timer = setInterval(() => this.schedule(), 25); this.schedule(); }
    else this.rate = r;
    this.emit('rate', r);
  }
  countBeat() { // which count-in number is sounding, or 0
    const c = this.count; if (!c) return 0;
    const ct = Sound.ctx.currentTime; if (ct >= c.t0 + c.n * c.step) return 0;
    const i = Math.floor((ct - c.t0) / c.step); if (i < 0) return 0;
    return (i % c.perBar) + 1;
  }
}

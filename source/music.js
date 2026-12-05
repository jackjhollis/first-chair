/* ============================================================
   music.js — pitch helpers, instrument table, score model -> MusicXML,
   tiny text notation for the starter pieces, MIDI file -> score model
   ============================================================ */
const DIV = 12; // divisions per quarter note in generated MusicXML
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLAT_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

const mod = (n, m) => ((n % m) + m) % m;
const midiToFreq = (m, a4 = 440) => a4 * Math.pow(2, (m - 69) / 12);
const freqToMidi = (f, a4 = 440) => 69 + 12 * Math.log2(f / a4);
function midiName(m, flats = true) {
  const r = Math.round(m);
  return (flats ? FLAT_NAMES : SHARP_NAMES)[mod(r, 12)] + (Math.floor(r / 12) - 1);
}
function midiNameNoOct(m, flats = true) {
  return (flats ? FLAT_NAMES : SHARP_NAMES)[mod(Math.round(m), 12)];
}

/* Spell a MIDI pitch for a key signature (fifths), by scale degree. */
const DEGREE_SPELL = [[0, 0], [0, 1], [1, 0], [2, -1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [6, -1], [6, 0]];
function spell(midi, fifths) {
  const tonicPc = mod(7 * fifths, 12);
  const tonicLetter = mod(4 * fifths, 7);
  const deg = mod(midi - tonicPc, 12);
  const letter = mod(tonicLetter + DEGREE_SPELL[deg][0], 7);
  let alter = mod(midi - LETTER_PC[letter], 12);
  if (alter > 6) alter -= 12;
  if (Math.abs(alter) > 1) { // fall back to a plain spelling rather than a double accidental
    const pc = mod(midi, 12);
    const useFlat = fifths < 0;
    for (let l = 0; l < 7; l++) {
      if (LETTER_PC[l] === pc) return { step: LETTERS[l], alter: 0, octave: Math.floor(midi / 12) - 1 };
    }
    for (let l = 0; l < 7; l++) {
      if (mod(LETTER_PC[l] + (useFlat ? -1 : 1), 12) === pc) {
        const a = useFlat ? -1 : 1;
        return { step: LETTERS[l], alter: a, octave: Math.floor((midi - a) / 12) - 1 };
      }
    }
  }
  return { step: LETTERS[letter], alter, octave: Math.floor((midi - alter) / 12) - 1 };
}

/* ---------- Instruments: how each one reads and sounds ----------
   transpose = sounding minus written, in semitones (B♭ trumpet = -2). */
const INSTRUMENTS = [
  { re: /piccolo/i, key: 'piccolo', clef: 'treble', transpose: 12, timbre: 'flute', gm: 73 },
  { re: /flute/i, key: 'flute', clef: 'treble', transpose: 0, timbre: 'flute', gm: 74 },
  { re: /oboe/i, key: 'oboe', clef: 'treble', transpose: 0, timbre: 'reed', gm: 69 },
  { re: /bass\s*clar/i, key: 'bassclarinet', clef: 'treble', transpose: -14, timbre: 'clarinet', gm: 72 },
  { re: /clar/i, key: 'clarinet', clef: 'treble', transpose: -2, timbre: 'clarinet', gm: 72 },
  { re: /bassoon/i, key: 'bassoon', clef: 'bass', transpose: 0, timbre: 'reed', gm: 71 },
  { re: /sop(rano)?\.?\s*sax/i, key: 'sopranosax', clef: 'treble', transpose: -2, timbre: 'sax', gm: 65 },
  { re: /alto\s*sax|a\.\s*sax/i, key: 'altosax', clef: 'treble', transpose: -9, timbre: 'sax', gm: 66 },
  { re: /ten(or)?\.?\s*sax|t\.\s*sax/i, key: 'tenorsax', clef: 'treble', transpose: -14, timbre: 'sax', gm: 67 },
  { re: /bari(tone)?\.?\s*sax|b\.\s*sax/i, key: 'barisax', clef: 'treble', transpose: -21, timbre: 'sax', gm: 68 },
  { re: /sax/i, key: 'altosax', clef: 'treble', transpose: -9, timbre: 'sax', gm: 66 },
  { re: /trumpet|cornet|flugel|tpt/i, key: 'trumpet', clef: 'treble', transpose: -2, timbre: 'brass', gm: 57 },
  { re: /horn/i, key: 'horn', clef: 'treble', transpose: -7, timbre: 'brass', gm: 61 },
  { re: /trombone|tbn/i, key: 'trombone', clef: 'bass', transpose: 0, timbre: 'brass', gm: 58 },
  { re: /euph|baritone/i, key: 'euphonium', clef: 'bass', transpose: 0, timbre: 'brass', gm: 59 },
  { re: /tuba|sousa/i, key: 'tuba', clef: 'bass', transpose: 0, timbre: 'brass', gm: 59 },
  { re: /drum|perc|kit|snare|cymbal/i, key: 'drums', clef: 'percussion', transpose: 0, timbre: 'perc', gm: 0, perc: true },
  { re: /glock|bells|xylo|vibra|marimba|mallet/i, key: 'mallets', clef: 'treble', transpose: 0, timbre: 'mallet', gm: 10 },
  { re: /(double|upright|string|electric|e\.)\s*bass|bass\s*guitar|^bass$|contrabass/i, key: 'bass', clef: 'bass', transpose: -12, timbre: 'bass', gm: 33 },
  { re: /guitar|gtr/i, key: 'guitar', clef: 'treble', transpose: -12, timbre: 'pluck', gm: 26 },
  { re: /violin|fiddle/i, key: 'violin', clef: 'treble', transpose: 0, timbre: 'strings', gm: 41 },
  { re: /viola/i, key: 'viola', clef: 'alto', transpose: 0, timbre: 'strings', gm: 42 },
  { re: /cello/i, key: 'cello', clef: 'bass', transpose: 0, timbre: 'strings', gm: 43 },
  { re: /voice|vocal|sopran|alto|tenor|choir|sing/i, key: 'voice', clef: 'treble', transpose: 0, timbre: 'flute', gm: 53 },
  { re: /piano|keys|keyboard|rhodes/i, key: 'piano', clef: 'treble', transpose: 0, timbre: 'piano', gm: 1 },
];
function instrumentFor(name) {
  // part names on real charts are abbreviated ("Trpt. 2", "Bari", "Alto 1"): the band library's reader knows them
  if (typeof partIdOf === 'function') { const fam = partIdOf(name).fam, key = { basstrombone: 'trombone', percussion: 'drums' }[fam] || fam, hit = key && INSTRUMENTS.find(i => i.key === key); if (hit) return hit; }
  for (const i of INSTRUMENTS) if (i.re.test(name || '')) return i;
  return { key: 'other', clef: 'treble', transpose: 0, timbre: 'piano', gm: 1 };
}
function timbreForProgram(p) { // p is 1-based General MIDI program
  const z = (p || 1) - 1;
  if (z < 8) return 'piano';
  if (z < 16) return 'mallet';
  if (z < 24) return 'organ';
  if (z < 32) return 'pluck';
  if (z < 40) return 'bass';
  if (z < 56) return 'strings';
  if (z < 64) return 'brass';
  if (z < 68) return 'sax';
  if (z < 72) return z === 71 ? 'clarinet' : 'reed';
  if (z < 80) return 'flute';
  return 'piano';
}
const GM_FAMILY_NAMES = ['Piano', 'Mallets', 'Organ', 'Guitar', 'Bass', 'Strings', 'Ensemble', 'Brass', 'Reed', 'Flute', 'Synth lead', 'Synth pad', 'Synth', 'World', 'Percussion', 'Effects'];

/* ---------- Score model -> MusicXML ----------
   model = { title, composer, tempo, beats, beatType, fifths, pickup (divisions, optional),
             parts: [{ name, clef, transpose, gm, perc, events: [{ p: [midi…] | null, d: divisions }] }] }
   Events are in concert pitch, laid end to end; the writer bars them, ties across barlines
   and writes each part in its own transposition. */
const TRIPLET_TYPES = { 8: 'quarter', 4: 'eighth', 2: '16th' };

function splitDuration(pos, len, barLen) {
  // break a length that starts at `pos` (divisions from the barline) into engravable values
  const out = [];
  const push = (d, type, dots) => { out.push({ d, type, dots: dots || 0 }); pos += d; len -= d; };
  while (len > 0) {
    const off = pos % 12;
    if (len < 3) { push(len, '16th'); continue; }
    if (off !== 0) {
      if (off === 6 && len === 12) { push(12, 'quarter'); continue; } // off-beat quarter
      const chunk = Math.min(len, 12 - off);
      if (chunk >= 6 && off % 6 === 0) push(6, 'eighth');
      else if (chunk >= 6 && off === 3 && chunk === 9) push(3, '16th');
      else if (chunk >= 6) push(6, 'eighth');
      else push(3, '16th');
      continue;
    }
    if (len >= 48 && pos % 48 === 0) push(48, 'whole');
    else if (len >= 36 && (pos % 48 === 0)) push(36, 'half', 1);
    else if (len >= 24 && (pos % 24 === 0 || barLen === 36)) push(24, 'half');
    else if (len >= 18) push(18, 'quarter', 1);
    else if (len >= 12) push(12, 'quarter');
    else if (len >= 9) push(9, 'eighth', 1);
    else if (len >= 6) push(6, 'eighth');
    else push(3, '16th');
  }
  return out;
}

const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const TRANSPOSE_DIATONIC = { 0: 0, '-1': -1, '-2': -1, '-3': -2, '-4': -2, '-5': -3, '-6': -4, '-7': -4, '-8': -5, '-9': -5, '-10': -6, '-11': -6 };

function modelToMusicXML(model) {
  const barLen = (model.beats * 4 * DIV) / model.beatType;
  const pickup = model.pickup || 0;
  let partList = '', partsXml = '';
  model.parts.forEach((part, pi) => {
    const id = 'P' + (pi + 1);
    const tr = part.perc ? 0 : (part.transpose || 0);
    partList += `<score-part id="${id}"><part-name>${xmlEsc(part.name)}</part-name>` +
      `<score-instrument id="${id}-I1"><instrument-name>${xmlEsc(part.name)}</instrument-name></score-instrument>` +
      `<midi-instrument id="${id}-I1"><midi-channel>${part.perc ? 10 : (pi % 9) + 1}</midi-channel><midi-program>${part.gm || 1}</midi-program></midi-instrument></score-part>`;
    // written key for this part
    let shift = mod(mod(-tr, 12) * 7, 12); if (shift > 6) shift -= 12;
    let wFifths = model.fifths + shift;
    if (wFifths > 6) wFifths -= 12; if (wFifths < -6) wFifths += 12;
    // bar the events
    const bars = []; let cur = [], room = pickup || barLen, pos = 0;
    const pushBar = () => { bars.push(cur); cur = []; room = barLen; pos = 0; };
    for (const ev of part.events) {
      let left = ev.d, first = true;
      while (left > 0) {
        const take = Math.min(left, room);
        cur.push({ p: ev.p, d: take, pos, tieIn: !first && !!ev.p, tieOut: left > take && !!ev.p, tri: ev.tri });
        left -= take; room -= take; pos += take; first = false;
        if (room === 0) pushBar();
      }
    }
    if (cur.length) { // pad the last bar with rest
      if (room > 0) cur.push({ p: null, d: room, pos });
      bars.push(cur);
    }
    let xml = '';
    bars.forEach((bar, bi) => {
      const isPickup = pickup && bi === 0;
      xml += `<measure number="${pickup ? bi : bi + 1}"${isPickup ? ' implicit="yes"' : ''}>`;
      if (bi === 0) {
        xml += `<attributes><divisions>${DIV}</divisions><key><fifths>${part.perc ? 0 : wFifths}</fifths></key>` +
          `<time><beats>${model.beats}</beats><beat-type>${model.beatType}</beat-type></time>`;
        const clef = part.clef || 'treble';
        xml += clef === 'bass' ? '<clef><sign>F</sign><line>4</line></clef>'
          : clef === 'alto' ? '<clef><sign>C</sign><line>3</line></clef>'
            : clef === 'percussion' ? '<clef><sign>percussion</sign><line>2</line></clef>'
              : '<clef><sign>G</sign><line>2</line></clef>';
        if (tr) {
          const oct = Math.trunc(tr / 12), chrom = tr - oct * 12;
          xml += `<transpose><diatonic>${TRANSPOSE_DIATONIC[chrom] || 0}</diatonic><chromatic>${chrom}</chromatic>${oct ? `<octave-change>${oct}</octave-change>` : ''}</transpose>`;
        }
        xml += '</attributes>';
        xml += `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${model.tempo}</per-minute></metronome></direction-type><sound tempo="${model.tempo}"/></direction>`;
      }
      const wholeRest = bar.length === 1 && !bar[0].p && !isPickup;
      // cut every event into engravable values, then work out the beams for the bar
      const cells = [];
      for (const ev of bar) {
        if (wholeRest) { cells.push({ ev, whole: true }); continue; }
        const pieces = ev.tri ? [{ d: ev.d, type: TRIPLET_TYPES[ev.d] || 'eighth', dots: 0, triplet: true }] : splitDuration(ev.pos, ev.d, barLen);
        let pos = ev.pos;
        pieces.forEach((pc, k) => { cells.push({ ev, pc, k, last: k === pieces.length - 1, pos }); pos += pc.d; });
      }
      const has16 = cells.some(c => c.pc && c.pc.type === '16th');
      const win = model.beatType === 8 && model.beats % 3 === 0 ? 18 : (model.beatType === 4 && model.beats % 2 === 0 && !has16 ? 24 : 12);
      let group = [];
      const closeGroup = () => { if (group.length > 1) group.forEach((c, i) => { c.beam = i === 0 ? 'begin' : i === group.length - 1 ? 'end' : 'continue'; }); group = []; };
      for (const c of cells) {
        const beamable = c.pc && c.ev.p && !part.perc && (c.pc.type === 'eighth' || c.pc.type === '16th');
        if (!beamable) { closeGroup(); continue; }
        if (group.length && Math.floor(group[0].pos / win) !== Math.floor(c.pos / win)) closeGroup();
        group.push(c);
      }
      closeGroup();
      let tripletRun = 0;
      for (const c of cells) {
        const ev = c.ev;
        if (c.whole) { xml += `<note><rest measure="yes"/><duration>${ev.d}</duration><voice>1</voice></note>`; continue; }
        const pc = c.pc, k = c.k;
        {
          const tieIn = ev.p && (ev.tieIn || k > 0), tieOut = ev.p && (ev.tieOut || !c.last);
          const pitches = ev.p || [null];
          let tupletMark = '';
          if (pc.triplet) {
            tripletRun += pc.d;
            const unit = pc.d * 3;
            if (tripletRun === pc.d) tupletMark = '<tuplet type="start" bracket="yes"/>';
            if (tripletRun % unit === 0) { tupletMark = '<tuplet type="stop"/>'; tripletRun = 0; }
          }
          pitches.forEach((m, ci) => {
            xml += '<note>' + (ci > 0 ? '<chord/>' : '');
            if (m == null) xml += '<rest/>';
            else if (part.perc) xml += `<unpitched><display-step>${m >= 49 ? 'G' : m >= 40 ? 'C' : 'F'}</display-step><display-octave>${m >= 40 ? 5 : 4}</display-octave></unpitched>`;
            else {
              const sp = spell(m - tr, wFifths);
              xml += `<pitch><step>${sp.step}</step>${sp.alter ? `<alter>${sp.alter}</alter>` : ''}<octave>${sp.octave}</octave></pitch>`;
            }
            xml += `<duration>${pc.d}</duration>`;
            if (tieIn) xml += '<tie type="stop"/>';
            if (tieOut) xml += '<tie type="start"/>';
            xml += `<voice>1</voice><type>${pc.type}</type>${pc.dots ? '<dot/>' : ''}`;
            if (pc.triplet) xml += '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';
            if (part.perc && m != null && m >= 42 && m !== 45 && m !== 47 && m !== 48 && m !== 50) xml += '<notehead>x</notehead>';
            if (c.beam && ci === 0) xml += `<beam number="1">${c.beam}</beam>`;
            if (tieIn || tieOut || tupletMark) {
              xml += '<notations>' + (tieIn ? '<tied type="stop"/>' : '') + (tieOut ? '<tied type="start"/>' : '') + (ci === 0 ? tupletMark : '') + '</notations>';
            }
            xml += '</note>';
          });
        }
      }
      if (bi === bars.length - 1) xml += '<barline location="right"><bar-style>light-heavy</bar-style></barline>';
      xml += '</measure>';
    });
    partsXml += `<part id="${id}">${xml}</part>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><work><work-title>${xmlEsc(model.title || 'Untitled')}</work-title></work>` +
    `<identification><creator type="composer">${xmlEsc(model.composer || '')}</creator></identification>` +
    `<part-list>${partList}</part-list>${partsXml}</score-partwise>`;
}

/* ---------- Text notation for the starter pieces ----------
   "c4/q d4/q e4+g4/h r/q" — pitch (or chord with +, or r for rest) / length.
   Lengths: w h q e s, add . for dotted, t for a triplet value (et = triplet eighth). Bar lines (|) are ignored. */
const LEN = { w: 48, h: 24, q: 12, e: 6, s: 3 };
function parsePitchName(s) {
  const m = /^([a-g])([#b]*)(-?\d)$/.exec(s);
  if (!m) throw new Error('Bad pitch: ' + s);
  let pc = LETTER_PC[LETTERS.indexOf(m[1].toUpperCase())];
  for (const ch of m[2]) pc += ch === '#' ? 1 : -1;
  return 12 * (+m[3] + 1) + pc;
}
function parseLine(text) {
  const events = [];
  for (const tok of text.split(/\s+/)) {
    if (!tok || tok === '|') continue;
    const tie = tok.endsWith('~');
    const [pp, lenPart] = (tie ? tok.slice(0, -1) : tok).split('/');
    const lm = /^([whqes])(\.?)(t?)$/.exec(lenPart || 'q');
    if (!lm) throw new Error('Bad length: ' + tok);
    let d = LEN[lm[1]]; if (lm[2]) d *= 1.5; if (lm[3]) d = (d * 2) / 3;
    const p = pp === 'r' ? null : pp.split('+').map(parsePitchName);
    const prev = events[events.length - 1];
    if (prev && prev.tieNext && p && prev.p && prev.p.join() === p.join() && !prev.tri && !lm[3]) { prev.d += d; prev.tieNext = tie; }
    else events.push({ p, d, tieNext: tie, tri: !!lm[3] });
  }
  return events;
}
function pieceFromText(def) {
  return {
    title: def.title, composer: def.composer, tempo: def.tempo, beats: def.time[0], beatType: def.time[1],
    fifths: def.fifths, pickup: def.pickup || 0,
    parts: def.parts.map(p => {
      const inst = instrumentFor(p.as || p.name);
      return { name: p.name, clef: p.clef || inst.clef, transpose: p.transpose != null ? p.transpose : inst.transpose, gm: p.gm || inst.gm, perc: !!inst.perc,
        // bass parts are typed at written pitch, so they sound an octave lower
        events: parseLine(p.notes).map(e => (inst.key === 'bass' && e.p ? { ...e, p: e.p.map(m => m - 12) } : e)) };
    }),
  };
}

/* ---------- Standard MIDI file -> score model ---------- */
function parseMidiFile(buf) {
  const d = new DataView(buf); let p = 0;
  const str = n => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(p++)); return s; };
  const u32 = () => { const v = d.getUint32(p); p += 4; return v; };
  const u16 = () => { const v = d.getUint16(p); p += 2; return v; };
  const vlq = () => { let v = 0, b; do { b = d.getUint8(p++); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
  if (str(4) !== 'MThd') throw new Error('This is not a MIDI file.');
  u32(); const format = u16(); const ntr = u16(); const tpq = u16();
  if (tpq & 0x8000) throw new Error('This MIDI file uses SMPTE timing, which is not supported.');
  const tracks = []; let tempo = null, timeSig = null, keySig = null;
  for (let t = 0; t < ntr && p < d.byteLength; t++) {
    if (str(4) !== 'MTrk') break;
    const len = u32(), end = p + len; let tick = 0, status = 0;
    const tr = { name: '', notes: [], programs: {} }; const open = {};
    while (p < end) {
      tick += vlq(); let b = d.getUint8(p);
      if (b & 0x80) { status = b; p++; }
      if (status === 0xff) {
        const type = d.getUint8(p++); const l = vlq();
        if (type === 0x03 && !tr.name) { tr.name = new TextDecoder().decode(new Uint8Array(buf, p, l)).trim(); }
        else if (type === 0x51 && tempo == null) tempo = 60000000 / ((d.getUint8(p) << 16) | (d.getUint8(p + 1) << 8) | d.getUint8(p + 2));
        else if (type === 0x58 && !timeSig) timeSig = [d.getUint8(p), 1 << d.getUint8(p + 1)];
        else if (type === 0x59 && keySig == null) keySig = d.getInt8(p);
        p += l;
      } else if (status === 0xf0 || status === 0xf7) { p += vlq(); }
      else {
        const hi = status & 0xf0, ch = status & 0x0f; const a = d.getUint8(p++);
        const b2 = (hi === 0xc0 || hi === 0xd0) ? 0 : d.getUint8(p++);
        if (hi === 0x90 && b2 > 0) { (open[ch + ':' + a] = open[ch + ':' + a] || []).push(tick); }
        else if (hi === 0x80 || (hi === 0x90 && b2 === 0)) {
          const st = open[ch + ':' + a] && open[ch + ':' + a].shift();
          if (st != null) tr.notes.push({ ch, m: a, s: st, e: tick });
        } else if (hi === 0xc0) tr.programs[ch] = a + 1;
      }
    }
    p = end; tracks.push(tr);
  }
  return { format, tpq, tracks, tempo: tempo || 120, timeSig: timeSig || [4, 4], keySig: keySig || 0 };
}

function midiToModel(buf, fileName) {
  const mf = parseMidiFile(buf);
  const q = mf.tpq / 4; // one 16th
  const groups = [];
  mf.tracks.forEach((tr, ti) => {
    const byCh = {};
    for (const n of tr.notes) (byCh[n.ch] = byCh[n.ch] || []).push(n);
    const chs = Object.keys(byCh);
    chs.forEach(ch => groups.push({ name: tr.name && (chs.length === 1 || mf.format === 1) ? tr.name : '', ch: +ch, program: tr.programs[ch], notes: byCh[ch], ti }));
  });
  if (!groups.length) throw new Error('No notes found in this MIDI file.');
  const parts = groups.slice(0, 24).map((g, gi) => {
    const perc = g.ch === 9;
    let inst = g.name ? instrumentFor(g.name) : null;
    if (perc) inst = INSTRUMENTS.find(i => i.perc);
    const avg = g.notes.reduce((s, n) => s + n.m, 0) / g.notes.length;
    const name = g.name || (perc ? 'Drums' : GM_FAMILY_NAMES[Math.floor(((g.program || 1) - 1) / 8)] + ' ' + (gi + 1));
    if (!inst || inst.key === 'other') inst = { clef: avg < 57 ? 'bass' : 'treble', transpose: 0, gm: g.program || 1 };
    // quantise to 16ths and flatten to one rhythm line (chords allowed)
    const starts = new Map();
    for (const n of g.notes) {
      const s = Math.round(n.s / q), e = Math.max(s + 1, Math.round(n.e / q));
      if (!starts.has(s)) starts.set(s, []);
      starts.get(s).push({ m: n.m, len: e - s });
    }
    const keys = [...starts.keys()].sort((a, b) => a - b);
    const events = []; let cursor = 0;
    keys.forEach((s, i) => {
      if (s > cursor) events.push({ p: null, d: (s - cursor) * 3 });
      const chord = starts.get(s);
      const next = i + 1 < keys.length ? keys[i + 1] : Infinity;
      const len = Math.min(Math.max(...chord.map(c => c.len)), next - s);
      const pitches = [...new Set(chord.map(c => c.m))].sort((a, b) => a - b).slice(-4);
      events.push({ p: pitches, d: len * 3 });
      cursor = s + len;
    });
    return { name, clef: inst.clef, transpose: perc ? 0 : inst.transpose, gm: g.program || inst.gm || 1, perc, events };
  });
  const ts = mf.timeSig;
  return {
    title: (fileName || 'Imported MIDI').replace(/\.(mid|midi)$/i, ''), composer: '', tempo: Math.round(mf.tempo),
    beats: ts[0], beatType: ts[1], fifths: Math.max(-6, Math.min(6, mf.keySig)), parts,
  };
}

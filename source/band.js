/* ============================================================
   band.js — the band library: talking to the server, matching
   part names, and the student side (join, pick a part, charts)
   ============================================================ */
const Api = {
  async post(op, data, keepalive) {
    let r;
    try { r = await fetch('api/fc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ op }, data || {})), keepalive: !!keepalive }); }
    catch (e) { throw Object.assign(new Error('The band library could not be reached. Check the internet connection.'), { offline: true }); }
    return r;
  },
  async call(op, data, keepalive) {
    const r = await this.post(op, data, keepalive);
    let j = null; try { j = await r.json(); } catch (e) { }
    if (!j) throw Object.assign(new Error(r.status === 404 ? 'The band library is not switched on for this copy of First Chair.' : 'The band library gave an answer that could not be read.'), { status: r.status });
    if (!j.ok) throw Object.assign(new Error(j.error || 'That did not work.'), { status: r.status });
    return j;
  },
  async chart(data) {
    const r = await this.post('chart', data);
    if (!r.ok) { let j = null; try { j = await r.json(); } catch (e) { } throw Object.assign(new Error((j && j.error) || 'That chart could not be downloaded.'), { status: r.status }); }
    return gunzip(await r.arrayBuffer());
  },
};
async function gzip(text) { return new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); }
async function gunzip(buf) { return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }
function toBase64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }

/* ---------- part names ---------- */
// family, display name, section
const PART_FAMILIES = [
  ['bassclarinet', 'Bass Clarinet', 'clar', /\bb(ass|s)?\.?\s*cl(ar|\b)/],
  ['barisax', 'Baritone Sax', 'sax', /\bbar(i|itone)?\.?\s*sax|\bbari\b|\bb\.\s*sax/],
  ['altosax', 'Alto Sax', 'sax', /\balto\s*sax|\ba\.?\s*sax|\balto\b(?!\s*(clar|fl|horn))/],
  ['tenorsax', 'Tenor Sax', 'sax', /\btenor\s*sax|\bt\.?\s*sax|\btenor\b(?!\s*(tromb|tbn|horn|drum))/],
  ['sopranosax', 'Soprano Sax', 'sax', /\bsop(rano)?\.?\s*sax/],
  ['basstrombone', 'Bass Trombone', 'tbn', /\bbass\s*(trombone|tbn|trb)/],
  ['bass', 'Bass', 'rhythm', /\b(bass\s*guitar|electric\s*bass|double\s*bass|string\s*bass|upright\s*bass|acoustic\s*bass|contrabass)/],
  ['piccolo', 'Piccolo', 'flute', /\bpicc/],
  ['flute', 'Flute', 'flute', /\bflute|\bfl\b/],
  ['oboe', 'Oboe', 'flute', /\boboe|\bob\b/],
  ['bassoon', 'Bassoon', 'flute', /\bbassoon|\bbsn\b/],
  ['clarinet', 'Clarinet', 'clar', /\bclar|\bcl\b/],
  ['trumpet', 'Trumpet', 'tpt', /\btrumpet|\btpt|\btrp|\bcornet/],
  ['horn', 'Horn', 'low', /\bhorn|\bhn\b/],
  ['trombone', 'Trombone', 'tbn', /\btrombone|\btbn|\btrb|\bbone\b/],
  ['euphonium', 'Euphonium', 'low', /\beuph|\bbaritone\b/],
  ['tuba', 'Tuba', 'low', /\btuba|\bsousaphone/],
  ['piano', 'Piano', 'rhythm', /\bpiano|\bkeyboard|\bkeys\b|\bpno/],
  ['guitar', 'Guitar', 'rhythm', /\bguitar|\bgtr/],
  ['bass', 'Bass', 'rhythm', /\bbass\b/],
  ['drums', 'Drums', 'rhythm', /\bdrum|\bkit\b/],
  ['mallets', 'Mallets', 'rhythm', /\bvibes|\bvibraphone|\bmallet|\bglock|\bxylo|\bmarimba/],
  ['percussion', 'Percussion', 'rhythm', /\bperc|\btimp/],
  ['violin', 'Violin', 'other', /\bviolin|\bvln/], ['viola', 'Viola', 'other', /\bviola|\bvla/], ['cello', 'Cello', 'other', /\bcello|\bvc\b/],
  ['voice', 'Voice', 'other', /\bvoice|\bvocal|\bsinger/],
];
// sections keep one colour everywhere on the director's dashboard
const SECTIONS = [
  { key: 'sax', name: 'Saxophones' }, { key: 'tpt', name: 'Trumpets' }, { key: 'tbn', name: 'Trombones' }, { key: 'rhythm', name: 'Rhythm' },
  { key: 'flute', name: 'Flutes and double reeds' }, { key: 'clar', name: 'Clarinets' }, { key: 'low', name: 'Horns and low brass' }, { key: 'other', name: 'Other parts' },
];
const SCORE_ORDER = ['piccolo', 'flute', 'oboe', 'bassoon', 'clarinet', 'bassclarinet', 'sopranosax', 'altosax', 'tenorsax', 'barisax', 'trumpet', 'horn', 'trombone', 'basstrombone', 'euphonium', 'tuba', 'guitar', 'piano', 'bass', 'drums', 'percussion', 'mallets', 'violin', 'viola', 'cello', 'voice'];
function partIdOf(name) {
  let s = ' ' + String(name || '').toLowerCase().replace(/♭/g, 'b').replace(/[_()\[\],/]+/g, ' ') + ' ';
  s = s.replace(/\bin\s+[a-g](b|#| flat| sharp)?\b/g, ' ').replace(/\b[be]b\b/g, ' ').replace(/\s+/g, ' ');
  let fam = null;
  for (const f of PART_FAMILIES) if (f[3].test(s)) { fam = f; break; }
  let num = null;
  const m = /\b(1st|first|lead)\b/.test(s) ? 1 : /\b(2nd|second)\b/.test(s) ? 2 : /\b(3rd|third)\b/.test(s) ? 3 : /\b(4th|fourth)\b/.test(s) ? 4 : /\b(5th|fifth)\b/.test(s) ? 5 : null;
  if (m) num = m; else { const d = /\b([1-9])\b/.exec(s); if (d) num = +d[1]; else { const r = /\b(iv|iii|ii|i|v)\b/.exec(s); if (r) num = { i: 1, ii: 2, iii: 3, iv: 4, v: 5 }[r[1]]; } }
  return { fam: fam ? fam[0] : null, num, nice: fam ? fam[1] + (num ? ' ' + num : '') : '', section: fam ? fam[2] : 'other' };
}
const sectionOf = name => partIdOf(name).section;
const partSlug = name => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'part';
/* One song can sit in the library as several charts (parts that could not be lined up are published one each).
   These fold charts back into songs, by title. "Road Trip (Alto 1)" belongs to "Road Trip". */
function songTitleOf(c) {
  const t = String(c.title || '').trim(), m = /^(.*\S)\s*\(([^()]*)\)$/.exec(t);
  if (m) {
    const norm = x => String(x).toLowerCase().replace(/\s+/g, ' ').trim(), inside = norm(m[2]), names = (c.partNames || []).map(norm);
    if (!inside || inside === names.join(', ') || names.includes(inside)) return m[1];
  }
  return t || 'Untitled';
}
function songKeyOf(c) { return songTitleOf(c).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() || String(c.id); }
function chartLabelIn(c, song) { // what this chart is, within its song
  const t = String(c.title || ''), m = t.startsWith(song) ? /^\s*\((.*)\)$/.exec(t.slice(song.length)) : null;
  return m && m[1] ? m[1] : ((c.partNames || []).length > 1 ? 'Whole band, ' + c.partNames.length + ' parts' : t);
}
function groupSongs(charts) { // in the order the charts come, newest first
  const out = [], by = {};
  for (const c of charts) {
    const k = songKeyOf(c); let g = by[k];
    if (!g) { g = by[k] = { key: k, title: songTitleOf(c), composer: '', charts: [] }; out.push(g); }
    g.charts.push(c); if (!g.composer && c.composer) g.composer = c.composer;
  }
  return out;
}
// the dashboard looks at songs: a song in several charts becomes one line, with its results put together
function foldSongs(band, R) {
  const groups = groupSongs(band.charts.filter(c => !c.archived));
  if (groups.every(g => g.charts.length === 1)) return { band, R };
  const charts = [], RC = Object.assign({}, R.charts), idOf = {};
  for (const g of groups) {
    if (g.charts.length === 1) { charts.push(g.charts[0]); continue; }
    const id = 'song:' + g.key, v = { id, title: g.title, composer: g.composer, bars: 0, map: {}, partNames: [], added: 0, archived: false, check: [] }, cc = { parts: {}, bars: {} };
    for (const c of g.charts) {
      idOf[c.id] = id; v.bars = Math.max(v.bars, c.bars || 0); v.added = Math.max(v.added, c.added || 0);
      for (const k in (c.map || {})) v.map[k] = 0;
      const r = R.charts && R.charts[c.id]; if (!r) continue;
      for (const k in r.parts) {
        const a = cc.parts[k], b = r.parts[k];
        if (!a) { cc.parts[k] = b; continue; }
        const late = (b.last || 0) >= (a.last || 0) ? b : a, top = (b.best == null ? -1 : b.best) > (a.best == null ? -1 : a.best) ? b : a;
        cc.parts[k] = Object.assign({}, late, { n: (a.n || 0) + (b.n || 0), full: (a.full || 0) + (b.full || 0), secs: (a.secs || 0) + (b.secs || 0), best: top.best, bestTempo: top.bestTempo });
      }
      for (const no in (r.bars || {})) { const x = cc.bars[no] || (cc.bars[no] = [0, 0]); x[0] += r.bars[no][0]; x[1] += r.bars[no][1]; }
    }
    RC[id] = cc; charts.push(v);
  }
  return { band: Object.assign({}, band, { charts }), R: Object.assign({}, R, { charts: RC, feed: (R.feed || []).map(f => { if (!idOf[f[2]]) return f; const g = f.slice(); g[2] = idOf[f[2]]; return g; }) }) };
}

function sortParts(parts) { // score order: reeds, brass, rhythm
  const rank = p => { const id = partIdOf(p.name), i = SCORE_ORDER.indexOf(id.fam); return (i < 0 ? 99 : i) * 10 + (id.num || 0); };
  return parts.map((p, i) => [rank(p), i, p]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
}
// Give each band part the matching part in a chart. Chart parts nobody plays yet become new band parts.
function autoMap(bandParts, xmlNames) {
  const ids = xmlNames.map(partIdOf), map = {}, used = new Set();
  const pick = b => {
    let c = ids.map((id, i) => [id, i]).filter(x => x[0].fam === b.fam);
    // a shared part ("Piano/Guitar") serves each instrument named in it
    if (!c.length) { const fam = PART_FAMILIES.find(f => f[0] === b.fam), i = fam ? xmlNames.findIndex(n => fam[3].test(' ' + String(n || '').toLowerCase() + ' ')) : -1; if (i >= 0) return i; }
    if (!c.length) return null;
    const exact = c.find(x => x[0].num === b.num) || (b.num === 1 ? c.find(x => x[0].num == null) : null) || (b.num == null ? c.slice().sort((x, y) => (x[0].num || 0) - (y[0].num || 0))[0] : null);
    if (exact) return exact[1];
    const bare = c.find(x => x[0].num == null); return bare ? bare[1] : null; // "Tenor Sax" in the chart serves Tenor Sax 1 and 2
  };
  for (const p of bandParts) { const b = partIdOf(p.name); if (!b.fam) { const i = xmlNames.findIndex(n => n && n.trim().toLowerCase() === p.name.trim().toLowerCase()); if (i >= 0) { map[p.key] = i; used.add(i); } continue; } const i = pick(b); if (i != null) { map[p.key] = i; used.add(i); } }
  // a bass trombone part goes to the lowest trombone chair when the band has no bass trombone of its own
  const bt = ids.findIndex((id, i) => id.fam === 'basstrombone' && !used.has(i));
  if (bt >= 0) { const tb = bandParts.filter(p => partIdOf(p.name).fam === 'trombone' && map[p.key] == null).sort((a, b) => (partIdOf(b.name).num || 0) - (partIdOf(a.name).num || 0))[0]; if (tb) { map[tb.key] = bt; used.add(bt); } }
  const added = [], unknown = [], keys = new Set(bandParts.map(p => p.key));
  ids.forEach((id, i) => {
    if (used.has(i)) return;
    const raw = (xmlNames[i] || '').trim(), name = id.nice || (/^(part|staff)\b/i.test(raw) ? '' : raw);
    if (!name) { unknown.push(i); return; }
    let key = partSlug(name); while (keys.has(key)) key += 'x'; keys.add(key);
    added.push({ key, name }); map[key] = i;
  });
  return { map, added, unknown };
}

// sounding pitch relative to written, by instrument family (semitones)
const FAMILY_TRANSPOSE = { piccolo: 12, clarinet: -2, bassclarinet: -14, sopranosax: -2, altosax: -9, tenorsax: -14, barisax: -21, trumpet: -2, horn: -7, bass: -12, guitar: -12 };
const transposeForName = name => FAMILY_TRANSPOSE[partIdOf(name).fam] || 0;
const TRANSPOSE_CHOICES = [[0, 'As written (concert pitch)'], [-2, 'A tone lower (B\u266d trumpet, clarinet, soprano sax)'], [-9, 'A major sixth lower (E\u266d alto sax)'], [-14, 'A ninth lower (B\u266d tenor sax, bass clarinet)'], [-21, 'An octave and a sixth lower (E\u266d baritone sax)'], [-7, 'A fifth lower (horn in F)'], [-12, 'An octave lower (bass, guitar)'], [12, 'An octave higher (piccolo)']];
// read and rewrite the transposition of each part in a MusicXML file
function xmlTransposes(xml) {
  const out = []; const re = /<part id="[^"]*">([\s\S]*?)<\/part>/g; let m;
  while ((m = re.exec(xml))) { const t = /<transpose>([\s\S]*?)<\/transpose>/.exec(m[1].slice(0, 3000)); const n = tag => { const q = t && new RegExp('<' + tag + '>(-?\\d+)<').exec(t[1]); return q ? +q[1] : 0; }; out.push(t ? n('chromatic') + 12 * n('octave-change') : 0); }
  return out;
}
function xmlSetTransposes(xml, list) {
  const DIA = { 0: 0, '-1': -1, '-2': -1, '-3': -2, '-4': -2, '-5': -3, '-6': -4, '-7': -4, '-8': -5, '-9': -5, '-10': -6, '-11': -6, 1: 0, 2: 1, 3: 2, 4: 2, 5: 3, 6: 3, 7: 4, 8: 5, 9: 5, 10: 6, 11: 6 };
  let i = -1;
  return xml.replace(/<part id="[^"]*">[\s\S]*?<\/part>/g, part => {
    i++; const tr = list[i]; if (tr == null) return part;
    const cut = part.indexOf('</attributes>'); if (cut < 0) return part;
    let head = part.slice(0, cut).replace(/<transpose>[\s\S]*?<\/transpose>/, '');
    if (tr) { const oct = Math.trunc(tr / 12), ch = tr - oct * 12; head += `<transpose><diatonic>${DIA[ch] || 0}</diatonic><chromatic>${ch}</chromatic>${oct ? `<octave-change>${oct}</octave-change>` : ''}</transpose>`; }
    return head + part.slice(cut);
  });
}

/* The tempo a chart starts at, and a way to set it when the mark was misread or never printed.
   A tempo is a number and the note it counts: minim = 102 is twice as fast as crotchet = 102. The playing speed is worked out from both. */
const TEMPO_UNITS = { 'half.': ['half', true, 3, 'dotted minim'], half: ['half', false, 2, 'minim'], 'quarter.': ['quarter', true, 1.5, 'dotted crotchet'], quarter: ['quarter', false, 1, 'crotchet'], eighth: ['eighth', false, 0.5, 'quaver'] };
const TEMPO_UNIT_ORDER = ['half', 'half.', 'quarter', 'quarter.', 'eighth'];
function noteIcon(unit) { // a small picture of the note, drawn here so it looks the same on every device
  const u = TEMPO_UNITS[unit] || TEMPO_UNITS.quarter, open = u[0] === 'half', flag = u[0] === 'eighth';
  return `<svg class="note-icon" viewBox="0 0 22 30" width="18" height="25" aria-hidden="true"><ellipse cx="7.2" cy="23.6" rx="5.2" ry="3.7" transform="rotate(-22 7.2 23.6)" fill="${open ? 'none' : 'currentColor'}" stroke="currentColor" stroke-width="${open ? 1.7 : 1}"/><path d="M11.9 22.4V3.2" stroke="currentColor" stroke-width="1.5" fill="none"/>${flag ? '<path d="M11.9 3.2c.6 4.2 6.4 5.6 5.2 12.2 .2-4.6-2.6-6-5.2-6.6z" fill="currentColor"/>' : ''}${u[1] ? '<circle cx="18.2" cy="22.6" r="1.8" fill="currentColor"/>' : ''}</svg>`;
}
function tempoPicker(attr, unit) { // the note values as pictures; the names are there for screen readers and as tooltips
  return `<span class="seg note-pick" role="group" aria-label="The note the tempo counts">${TEMPO_UNIT_ORDER.map(k => `<button type="button" data-act="tempo-unit" data-for="${attr}" data-unit="${k}" aria-pressed="${k === unit}" aria-label="${TEMPO_UNITS[k][3]}" title="${TEMPO_UNITS[k][3]}">${noteIcon(k)}</button>`).join('')}</span>`;
}
function xmlTempoMarks(xml) { // tempo marks in the first bar of each part
  const out = [], re = /<sound\b[^>]*\btempo="([\d.]+)"[^>]*>/g; let m;
  while ((m = re.exec(xml))) {
    const part = xml.lastIndexOf('<part id=', m.index); if (part < 0) continue;
    const barEnd = xml.lastIndexOf('</measure>', m.index); if (barEnd > part) continue; // past the first bar
    const s0 = Math.max(xml.lastIndexOf('<direction>', m.index), xml.lastIndexOf('<direction ', m.index)), e0 = xml.indexOf('</direction>', m.index);
    const inside = s0 > part && e0 >= 0 && xml.indexOf('</direction>', s0) === e0;
    const a = inside ? s0 : m.index, b = inside ? e0 + 12 : m.index + m[0].length, block = xml.slice(a, b);
    const pm = /<per-minute>\s*([\d.]+)\s*<\/per-minute>/.exec(block), wd = /<words[^>]*>[^<]*?=\s*(\d{2,3})/.exec(block);
    const qpm = +m[1], printed = pm ? +pm[1] : wd ? +wd[1] : qpm, bu = /<beat-unit>\s*([\w]+)\s*<\/beat-unit>/.exec(block);
    let unit = bu ? bu[1] + (/<beat-unit-dot\s*\/>/.test(block) ? '.' : '') : null;
    if (!unit || !TEMPO_UNITS[unit]) { const r = printed ? qpm / printed : 1; unit = TEMPO_UNIT_ORDER.find(k => Math.abs(TEMPO_UNITS[k][2] - r) < 0.02) || 'quarter'; }
    out.push({ a, b, block, qpm, printed, unit });
  }
  return out;
}
function xmlTempo(xml) { const t = xmlTempoMarks(xml)[0]; return t ? Math.round(t.printed) : null; }
function xmlTempoUnit(xml) { const t = xmlTempoMarks(xml)[0]; return t ? t.unit : null; }
function xmlSetTempo(xml, bpm, unit) {
  bpm = Math.round(+bpm); if (!(bpm >= 30 && bpm <= 320)) return xml;
  const marks = xmlTempoMarks(xml), want = TEMPO_UNITS[unit] ? unit : (marks[0] ? marks[0].unit : 'quarter'), U = TEMPO_UNITS[want], q = Math.round(bpm * U[2] * 100) / 100;
  const metro = `<metronome><beat-unit>${U[0]}</beat-unit>${U[1] ? '<beat-unit-dot/>' : ''}<per-minute>${bpm}</per-minute></metronome>`;
  if (!marks.length) { // no mark at all: put one at the top of the first part
    const part = xml.indexOf('<part id='); if (part < 0) return xml;
    const bar = xml.indexOf('<measure', part), open = xml.indexOf('>', bar) + 1, barEnd = xml.indexOf('</measure>', open); if (bar < 0 || barEnd < 0) return xml;
    const attrs = xml.indexOf('</attributes>', open), note = xml.indexOf('<note', open);
    const at = attrs >= 0 && attrs < barEnd && (note < 0 || attrs < note) ? attrs + 13 : open;
    return xml.slice(0, at) + `<direction placement="above"><direction-type>${metro}</direction-type><sound tempo="${q}"/></direction>` + xml.slice(at);
  }
  for (const t of marks.reverse()) { // last first, so the earlier positions stay true
    let block = t.block;
    if (/<metronome\b/.test(block)) block = block.replace(/<metronome\b[\s\S]*?<\/metronome>/, metro);
    else if (want === 'quarter') block = block.replace(/(<words[^>]*>[^<]*?=\s*)\d{2,3}/, '$1' + bpm);
    else { // "crotchet = 172  Swing" set as words: the note becomes a proper tempo mark and the rest of the words stay
      const wd = /<direction-type>\s*<words([^>]*)>([^<]*?)=\s*\d{2,3}([^<]*)<\/words>\s*<\/direction-type>/.exec(block);
      if (wd) { const rest = wd[3].trim(), staff = (/<staff>\d+<\/staff>/.exec(block) || [''])[0]; block = block.replace(wd[0], `<direction-type>${metro}</direction-type>`) + (rest ? `<direction placement="above"><direction-type><words${wd[1]}>${rest}</words></direction-type>${staff}</direction>` : ''); }
    }
    block = block.replace(/(<sound\b[^>]*\btempo=")[\d.]+"/, '$1' + q + '"');
    xml = xml.slice(0, t.a) + block + xml.slice(t.b);
  }
  return xml;
}

/* Where a chart changes between swung and straight eighths. The printed words say so ("Swing", "Straight 8ths", "Latin", "Funk"):
   this finds them after the first bar and gives [bar number, 1 for swung or 0 for straight] for each change. The director can
   replace the list; "Straight mute" and the like are not feel changes and are left alone. */
const SWING_ON = /\b(swing|swung|shuffle|bounce)\b/i, SWING_NOT = /\b(no|don'?t|not)\s+swing\b|\bstraight\s*(8|eighth|quaver)|\bstr\.?\s*(8|eighth|quaver)|\beven\s*(8|eighth|quaver)|\bstraight\s+(feel|time)\b|^\s*straight\s*$|\b(latin|funk|funky|rock|bossa|samba|mambo|songo|cha[- ]?cha|afro[- ]cuban|half[- ]time rock)\b/i;
function xmlSwingMarks(xml) {
  const found = new Map(); // bar number -> 1 or 0, first mark in a bar wins
  const partRe = /<part id="[^"]*">([\s\S]*?)<\/part>/g; let pm;
  while ((pm = partRe.exec(xml))) {
    const barRe = /<measure\b[^>]*\bnumber="([^"]*)"[^>]*>([\s\S]*?)<\/measure>/g; let bm, first = true;
    while ((bm = barRe.exec(pm[1]))) {
      if (first) { first = false; continue; } // the feel at the start is the chart's own setting
      if (bm[2].indexOf('<words') < 0) continue;
      const no = parseInt(bm[1], 10); if (!(no >= 1) || found.has(no)) continue;
      const wr = /<words[^>]*>([^<]*)<\/words>/g; let wm;
      while ((wm = wr.exec(bm[2]))) { const t = wm[1]; if (SWING_NOT.test(t)) { found.set(no, 0); break; } if (SWING_ON.test(t)) { found.set(no, 1); break; } }
    }
  }
  return cleanSwingAt([...found.entries()]);
}
function xmlSwingStart(xml) { // the feel named in the first bar, if any: true for swung, false for straight, null when nothing says
  const partRe = /<part id="[^"]*">\s*(<measure\b[\s\S]*?<\/measure>)/g; let pm;
  while ((pm = partRe.exec(xml))) { const wr = /<words[^>]*>([^<]*)<\/words>/g; let wm; while ((wm = wr.exec(pm[1]))) { if (SWING_NOT.test(wm[1])) return false; if (SWING_ON.test(wm[1])) return true; } }
  return null;
}
function cleanSwingAt(list, base) { // in bar order, one per bar, and only where the feel really changes
  const rows = (Array.isArray(list) ? list : []).map(r => [Math.round(+r[0]), +r[1] ? 1 : 0]).filter(r => r[0] >= 1 && r[0] <= 5000).sort((a, b) => a[0] - b[0]);
  const out = []; let cur = base == null ? null : (base ? 1 : 0);
  for (const r of rows) { if (out.length && out[out.length - 1][0] === r[0]) { out[out.length - 1] = r; cur = r[1]; continue; } if (cur != null && r[1] === cur) continue; out.push(r); cur = r[1]; }
  return out.slice(0, 24);
}
function swingRows(list) { return (list || []).map(r => swingRowHtml(r[0], r[1])).join(''); }
function swingRowHtml(bar, on) {
  return `<span class="swing-row"><label>From bar <input type="number" inputmode="numeric" min="1" max="5000" step="1" value="${bar || ''}" data-swing-bar aria-label="Bar where the feel changes"></label><select data-swing-feel aria-label="Feel from that bar"><option value="1"${on ? ' selected' : ''}>swung</option><option value="0"${on ? '' : ' selected'}>straight</option></select><button type="button" class="x" data-act="swing-del" aria-label="Remove this change">×</button></span>`;
}
function swingEditor(kind, on, list, note) { // kind: 'pend' for a chart being published, 'edit' for one already in the library
  return `<div class="swing-edit" data-swing="${kind}"><label class="inline-check"><input type="checkbox" data-swing-base${on ? ' checked' : ''}> Swing the eighth notes <span class="muted">(from the start)</span></label>
    <div class="swing-rows">${swingRows(list)}</div><button type="button" class="link" data-act="swing-add">Add a change of feel</button>${note ? `<span class="muted swing-note">${note}</span>` : ''}</div>`;
}
function readSwingEditor(root) { // what the director has set: [swing at the start, the changes]
  const box = root && root.querySelector('.swing-edit'); if (!box) return null;
  const base = !!box.querySelector('[data-swing-base]').checked;
  const rows = [...box.querySelectorAll('.swing-row')].map(r => [r.querySelector('[data-swing-bar]').value, r.querySelector('[data-swing-feel]').value === '1' ? 1 : 0]).filter(r => r[0] !== '');
  return [base, cleanSwingAt(rows, base)];
}

/* ---------- student side ---------- */
const Band = {
  joining: null, err: '', busy: false, formOpen: false, paused: false, timer: null,
  list() { return Store.data.bands || (Store.data.bands = []); },
  outbox() { return Store.data.outbox || (Store.data.outbox = []); },

  async join(code) {
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 6) { this.err = 'Band codes have six letters and numbers.'; this.render(); return; }
    this.busy = true; this.err = ''; this.render();
    try {
      const j = await Api.call('join', { code });
      const have = this.list().find(m => m.id === j.band.id);
      if (have) { Object.assign(have, { code, name: j.band.name, parts: j.band.parts, charts: j.band.charts }); Store.save(); this.formOpen = false; toast('You are already in ' + j.band.name + '.'); }
      else this.joining = { code, band: j.band };
    } catch (e) { this.err = e.message; }
    this.busy = false; this.render();
  },
  choose(key) {
    const j = this.joining; if (!j) return;
    const part = j.band.parts.find(p => p.key === key); if (!part) return;
    const m = j.member || { id: j.band.id }; if (!j.member) this.list().push(m);
    Object.assign(m, { code: j.code, name: j.band.name, parts: j.band.parts, charts: j.band.charts, partKey: part.key, partName: part.name });
    Store.save(); this.joining = null; this.formOpen = false; this.sync(); this.render();
    toast('You are in ' + m.name + ' on ' + part.name + '.');
  },
  changePart(id) { const m = this.list().find(x => x.id === id); if (m) { this.joining = { code: m.code, band: { id: m.id, name: m.name, parts: m.parts, charts: m.charts }, member: m }; this.render(); } },
  leave(id, btn) {
    if (btn.dataset.armed !== '1') { btn.dataset.armed = '1'; btn.textContent = 'Press again to leave'; setTimeout(() => { btn.dataset.armed = ''; btn.textContent = 'Leave band'; }, 3500); return; }
    Store.data.bands = this.list().filter(m => m.id !== id); Store.save(); this.sync(); this.render();
  },
  async refresh() { // pick up new charts each time the app opens
    for (const m of this.list().slice()) {
      try {
        const j = await Api.call('join', { code: m.code });
        Object.assign(m, { name: j.band.name, parts: j.band.parts, charts: j.band.charts });
        const p = m.parts.find(x => x.key === m.partKey); if (p) m.partName = p.name; else m.partGone = true;
      } catch (e) { if (e.status === 404) m.closed = true; }
    }
    Store.save(); this.sync(); this.render();
  },
  entries(m) {
    return (m.charts || []).map(c => ({ id: 'bc-' + c.id, kind: 'band', title: c.title, composer: c.composer || '', bandId: m.id, bandName: m.name, code: m.code, chartId: c.id, rev: c.rev, partKey: m.partKey, partName: m.partName, xmlIndex: c.map && c.map[m.partKey] != null ? c.map[m.partKey] : null, partNames: c.partNames || [], say: c.note || '', added: c.added, def: { swing: !!c.swing, swingAt: c.swingAt } }));
  },
  sync() { S.bandLib = this.list().flatMap(m => this.entries(m)); },

  render() {
    const host = $('#bandShelf'); if (!host) return;
    const list = this.list(), j = this.joining;
    const form = `<form class="join-form" id="joinForm"><input id="joinCode" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Band code" aria-label="Band code"><button type="submit" class="btn primary"${this.busy ? ' disabled' : ''}>${this.busy ? 'Checking…' : 'Join band'}</button></form>${this.err ? `<p class="join-err" role="alert">${esc(this.err)}</p>` : ''}`;
    if (j) {
      const groups = SECTIONS.map(s => ({ s, parts: sortParts(j.band.parts).filter(p => sectionOf(p.name) === s.key) })).filter(g => g.parts.length);
      host.innerHTML = `<div class="join-card"><div><h2>Which part do you play in ${esc(j.band.name)}?</h2><p>Your choice is remembered on this device. You can change it later.</p></div>
        ${groups.length ? groups.map(g => `<div class="part-pick"><span class="sec-name"><i class="sw sec-${g.s.key}"></i>${esc(g.s.name)}</span><div>${g.parts.map(p => `<button type="button" class="chip" data-part="${esc(p.key)}">${esc(p.name)}</button>`).join('')}</div></div>`).join('') : '<p class="muted">This band has no parts yet. Ask your director to add a chart first.</p>'}
        <button type="button" class="link" id="joinCancel">Cancel</button></div>`;
      return;
    }
    if (!list.length) {
      host.innerHTML = `<div class="join-card"><div><h2>Your band</h2><p>Enter the band code from your director and choose your part. The charts set for your part appear here.</p></div>${form}</div>`;
      return;
    }
    host.innerHTML = list.map(m => {
      const es = this.entries(m), mine = es.filter(e => e.xmlIndex != null), other = es.filter(e => e.xmlIndex == null);
      const row = e => { const best = bestScore(e.id); return `<li class="piece" data-id="${esc(e.id)}" tabindex="0" role="button" aria-label="Open ${esc(e.title)}"><div class="ring ${best == null ? 'empty' : ''}">${best == null ? 'Not<br>played' : ringSvg(best) + best}</div><div class="piece-main"><div class="piece-name">${esc(e.title)}</div>${e.composer ? `<div class="piece-meta">${esc(e.composer)}</div>` : ''}${e.say ? `<div class="piece-parts">${esc(e.say)}</div>` : ''}</div><div class="piece-side"><span class="level yours">${esc(e.xmlIndex != null ? m.partName : 'No ' + m.partName + ' part')}</span></div></li>`; };
      return `<div class="band-block"><div class="shelf-head"><div class="band-title"><h2>${esc(m.name)}</h2><span class="part-tag"><i class="sw sec-${sectionOf(m.partName)}"></i>${esc(m.partName)}</span></div>
        <div class="band-acts"><button type="button" class="link" data-change="${esc(m.id)}">Change part</button><button type="button" class="link" data-leave="${esc(m.id)}">Leave band</button></div></div>
        ${m.closed ? '<p class="join-err">This band code has stopped working. Ask your director for the new one.</p>' : ''}${m.partGone ? '<p class="join-err">Your part is no longer in this band. Choose your part again.</p>' : ''}
        <ul class="pieces">${mine.length ? mine.map(row).join('') : `<li class="empty-row">No charts for ${esc(m.partName)} yet. They appear here as soon as your director adds one.</li>`}</ul>
        ${other.length ? `<details class="other-charts"><summary>${other.length} other ${other.length === 1 ? 'chart' : 'charts'} in this band</summary><ul class="pieces">${other.map(row).join('')}</ul></details>` : ''}</div>`;
    }).join('') + `<p class="fine band-fine">Your director sees practice time and scores for your part, not your name. Recordings never leave this device.${this.paused ? ' Results are paused for the rest of this month; your practice still counts on this device.' : ''} ${this.formOpen ? '' : '<button type="button" class="link" id="joinMore">Join another band</button>'}</p>${this.formOpen ? `<div class="join-card slim">${form}</div>` : ''}`;
  },
  bind() {
    const host = $('#bandShelf');
    host.addEventListener('submit', e => { e.preventDefault(); this.join($('#joinCode').value); });
    host.addEventListener('input', e => { if (e.target.id === 'joinCode') e.target.value = e.target.value.toUpperCase(); });
    host.addEventListener('click', e => {
      const t = e.target.closest('button, li.piece'); if (!t) return;
      if (t.dataset.part) this.choose(t.dataset.part);
      else if (t.id === 'joinCancel') { this.joining = null; this.render(); }
      else if (t.id === 'joinMore') { this.formOpen = true; this.err = ''; this.render(); $('#joinCode').focus(); }
      else if (t.dataset.change) this.changePart(t.dataset.change);
      else if (t.dataset.leave) this.leave(t.dataset.leave, t);
      else if (t.classList.contains('piece')) { const en = S.bandLib.find(x => x.id === t.dataset.id); if (en) openPiece(en); }
    });
    host.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('piece')) { e.preventDefault(); e.target.click(); } });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.flush(true); });
    window.addEventListener('pagehide', () => this.flush(true));
  },

  /* results: sent by part, never with a name */
  record(entry, res, full) {
    if (entry.xmlIndex == null || !S.part || S.part.index !== entry.xmlIndex) return; // only their own part counts
    const o = S.doc.occ, a = o[res.firstOcc], b = o[res.lastOcc];
    const acc = new Map();
    for (const [k, v] of res.bars) { const no = o[k].number | 0, c = acc.get(no) || [no, 0, 0]; c[1] += Math.round((v.n - v.pts) * 2); c[2] += v.n; acc.set(no, c); }
    const box = this.outbox();
    box.push({ code: entry.code, part: entry.partKey, chart: entry.chartId, s: res.score, tempo: Math.round(res.rate * 100), full: !!full, ts: Date.now(), secs: a && b ? Math.max(1, Math.round((b.t1 - a.t0) / res.rate)) : 0, bars: [...acc.values()] });
    if (box.length > 80) box.splice(0, box.length - 80);
    Store.save();
    clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 75000);
  },
  async flush(leaving) {
    clearTimeout(this.timer);
    const box = this.outbox(); if (!box.length || this.sending) return;
    this.sending = true;
    const groups = new Map();
    for (const it of box) { const k = it.code + '|' + it.part; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
    for (const items of groups.values()) {
      try {
        const j = await Api.call('results', { code: items[0].code, part: items[0].part, items: items.slice(0, 40).map(({ chart, s, tempo, full, ts, secs, bars }) => ({ chart, s, tempo, full, ts, secs, bars })) }, leaving);
        if (j.paused) this.paused = true;
        const sent = new Set(items.slice(0, 40)); Store.data.outbox = this.outbox().filter(x => !sent.has(x)); Store.save();
      } catch (e) {
        if (e.status === 404 || e.status === 400) { const dead = new Set(items); Store.data.outbox = this.outbox().filter(x => !dead.has(x)); Store.save(); }
        else if (!leaving) { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 30000); }
      }
    }
    this.sending = false;
  },
};

/* ============================================================
   app.js — library, practice screen, tools
   ============================================================ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = xmlEsc;
const CDN = {
  osmd: 'https://cdn.jsdelivr.net/npm/opensheetmusicdisplay@1.9.0/build/opensheetmusicdisplay.min.js',
  jszip: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  pdfWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
};
const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  play: '<path d="M7 4.5v15l13-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6" y="4.5" width="4.4" height="15" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.6" y="4.5" width="4.4" height="15" rx="1.2" fill="currentColor" stroke="none"/>',
  restart: '<path d="M6 5v14"/><path d="M19 5.5v13L9 12z" fill="currentColor" stroke="none"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21"/>',
  loop: '<path d="M17 3l3 3-3 3"/><path d="M20 6H8a4 4 0 00-4 4v1"/><path d="M7 21l-3-3 3-3"/><path d="M4 18h12a4 4 0 004-4v-1"/>',
  metronome: '<path d="M8.5 3h7l3.5 18H5z"/><path d="M12 16l5-9"/>',
  tuner: '<path d="M4 16a8 8 0 0116 0"/><path d="M12 16l3.5-6"/><path d="M3 20h18"/>',
  sliders: '<path d="M5 4v6M5 14v6M12 4v2M12 10v10M19 4v9M19 17v3"/><circle cx="5" cy="12" r="2"/><circle cx="12" cy="8" r="2"/><circle cx="19" cy="15" r="2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"/>',
  note: '<ellipse cx="8" cy="17" rx="3.4" ry="2.6" fill="currentColor" stroke="none"/><path d="M11.2 17V4l7 2.5"/>',
  band: '<circle cx="8" cy="9" r="3"/><circle cx="17" cy="10" r="2.4"/><path d="M2.5 20a5.5 5.5 0 0111 0M15 20a4.5 4.5 0 016.5-4"/>',
  count: '<path d="M5 8l3-2v12M13 9a3 3 0 115.2 2L13 18h6"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
};
const icon = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;
const PAPER = { good: '#17924E', timing: '#D9730A', wrong: '#D23B3B', missed: '#9AA1B0', ink: '#000000' };

/* ---------- storage ---------- */
const Store = {
  key: 'firstchair.v1', data: { settings: {}, pieces: {}, last: null },
  load() { try { const raw = localStorage.getItem(this.key); if (raw) Object.assign(this.data, JSON.parse(raw)); } catch (e) { } },
  save() { try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (e) { } },
  piece(id) { return this.data.pieces[id] || (this.data.pieces[id] = { takes: [] }); },
};
const DB = {
  db: null, mem: new Map(),
  open() {
    return new Promise(res => {
      try {
        const rq = indexedDB.open('firstchair', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('pieces', { keyPath: 'id' });
        rq.onsuccess = () => { this.db = rq.result; res(); };
        rq.onerror = () => res(); rq.onblocked = () => res();
      } catch (e) { res(); }
    });
  },
  tx(mode, fn) {
    return new Promise(res => {
      if (!this.db) return res(null);
      try { const t = this.db.transaction('pieces', mode), rq = fn(t.objectStore('pieces')); t.oncomplete = () => res(rq ? rq.result : null); t.onerror = () => res(null); } catch (e) { res(null); }
    });
  },
  async all() { return (await this.tx('readonly', s => s.getAll())) || [...this.mem.values()]; },
  async get(id) { return (await this.tx('readonly', s => s.get(id))) || this.mem.get(id) || null; },
  async put(o) { this.mem.set(o.id, o); await this.tx('readwrite', s => s.put(o)); },
  async del(id) { this.mem.delete(id); await this.tx('readwrite', s => s.delete(id)); },
};
const scripts = {};
function loadScript(src) {
  return scripts[src] || (scripts[src] = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src; s.onload = res;
    s.onerror = () => { delete scripts[src]; rej(new Error('offline')); };
    document.head.appendChild(s);
  }));
}

/* ---------- state ---------- */
const DEFAULTS = { a4: 440, strict: 'standard', octaves: true, input: 'mic', speakers: false, record: true, roundTrip: null, offsetMs: 0, countIn: true, click: true, autoSpeed: 0 };
const S = {
  settings: { ...DEFAULTS }, lib: [], bandLib: [], view: 'library', entry: null, doc: null, tr: null, part: null, show: 'part', zoom: innerWidth < 640 ? 0.8 : 1.1,
  mark: true, mine: false, backing: true, mix: [], clickVol: 0.8, expected: [], marks: new Map(), noteMap: new Map(),
  assessor: null, lastResult: null, recUrl: null, take: null, recMap: null, drawer: null, finishing: false, micTake: false, pdfMode: false, lastSys: null, hinted: false,
};
const app = $('#app');

function toast(msg, ms = 3200) {
  const t = $('#toast'); t.textContent = msg; t.hidden = !msg;
  clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.hidden = true; }, ms);
}
function noteLabel(written, fifths) {
  const s = spell(written, fifths || 0);
  return { name: s.step + (s.alter > 0 ? '♯' : s.alter < 0 ? '♭' : ''), octave: s.octave };
}
const fmtTime = t => { t = Math.max(0, t); return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'); };
const barName = o => (o.number === 0 ? 'pick-up' : String(o.number));

/* ---------- library ---------- */
function drawHero() {
  const marks = ['good', 'good', 'good', 'timing', 'good', 'wrong', 'good', 'good'], steps = [2, 1, 0, -1, -1, 0, 1, 2];
  let h = '';
  for (let i = 0; i < 5; i++) h += `<line x1="14" x2="506" y1="${58 + i * 16}" y2="${58 + i * 16}" stroke="#1b1b1b" stroke-width="1.2"/>`;
  h += '<line x1="14" x2="14" y1="58" y2="122" stroke="#1b1b1b" stroke-width="1.4"/><line x1="262" x2="262" y1="58" y2="122" stroke="#1b1b1b" stroke-width="1.2"/><line x1="503" x2="503" y1="58" y2="122" stroke="#1b1b1b" stroke-width="4"/><line x1="496" x2="496" y1="58" y2="122" stroke="#1b1b1b" stroke-width="1.2"/>';
  h += '<rect x="323" y="40" width="15" height="100" rx="4" fill="#D7A23C" opacity=".32"/><rect x="323" y="40" width="2.6" height="100" fill="#C48A1C"/>';
  marks.forEach((m, i) => {
    const x = 50 + i * 57 + (i > 3 ? 14 : 0), y = 90 + steps[i] * 8, c = PAPER[m], up = steps[i] > 0;
    h += `<ellipse cx="${x}" cy="${y}" rx="10" ry="7.3" transform="rotate(-22 ${x} ${y})" fill="${c}"/>`;
    h += up ? `<line x1="${x + 9}" x2="${x + 9}" y1="${y - 2}" y2="${y - 50}" stroke="${c}" stroke-width="2"/>` : `<line x1="${x - 9}" x2="${x - 9}" y1="${y + 2}" y2="${y + 50}" stroke="${c}" stroke-width="2"/>`;
    if (m === 'timing') h += `<text x="${x}" y="168" text-anchor="middle" font-family="Instrument Sans, sans-serif" font-size="13" font-weight="700" fill="${c}">late</text>`;
    if (m === 'wrong') h += `<text x="${x}" y="168" text-anchor="middle" font-family="Instrument Sans, sans-serif" font-size="13" font-weight="700" fill="${c}">played E♭</text>`;
  });
  $('#heroSvg').innerHTML = h;
}
function bestScore(id) {
  const takes = (Store.data.pieces[id] || {}).takes || [];
  const full = takes.filter(t => t.full); return full.length ? Math.max(...full.map(t => t.s)) : null;
}
function ringSvg(pct) {
  const r = 23, c = 2 * Math.PI * r, col = pct >= 85 ? 'var(--good)' : pct >= 60 ? 'var(--timing)' : 'var(--wrong)';
  return `<svg viewBox="0 0 54 54"><circle cx="27" cy="27" r="${r}" fill="none" stroke="var(--line)" stroke-width="4"/><circle cx="27" cy="27" r="${r}" fill="none" stroke="${col}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${(c * pct) / 100} ${c}" transform="rotate(-90 27 27)"/></svg>`;
}
function renderLibrary() {
  const q = $('#libSearch').value.trim().toLowerCase();
  const list = S.lib.filter(e => !q || (e.title + ' ' + (e.composer || '') + ' ' + (e.partNames || []).join(' ')).toLowerCase().includes(q));
  $('#pieceList').innerHTML = list.length ? list.map(e => {
    const best = bestScore(e.id);
    const meta = [e.composer, e.kind === 'pdf' ? 'PDF pages' : ''].filter(Boolean).join(', ');
    return `<li class="piece" data-id="${esc(e.id)}" tabindex="0" role="button" aria-label="Open ${esc(e.title)}">
      <div class="ring ${best == null ? 'empty' : ''}">${best == null ? (e.kind === 'pdf' ? 'PDF' : 'Not<br>played') : ringSvg(best) + best}</div>
      <div class="piece-main"><div class="piece-name">${esc(e.title)}</div>
        ${meta ? `<div class="piece-meta">${esc(meta)}</div>` : ''}
        ${e.partNames && e.partNames.length ? `<div class="piece-parts">${esc(e.partNames.join(', '))}</div>` : e.blurb ? `<div class="piece-parts">${esc(e.blurb)}</div>` : ''}</div>
      <div class="piece-side"><span class="level ${e.kind === 'starter' ? '' : 'yours'}">${esc(e.level || (e.kind === 'hosted' ? 'Set by your teacher' : 'Added by you'))}</span>
        ${e.kind === 'import' || e.kind === 'pdf' ? `<button type="button" class="icon-btn remove" aria-label="Remove ${esc(e.title)} from this browser" title="Remove from this browser">${icon('trash')}</button>` : ''}</div></li>`;
  }).join('') : `<li class="empty-row">Nothing matches “${esc(q)}”.</li>`;
  const last = S.lib.find(e => e.id === Store.data.last);
  $('#heroStartLabel').textContent = last ? 'Carry on with ' + last.title : 'Start with Ode to Joy';
}
async function removePiece(id, btn) {
  if (btn.dataset.armed !== '1') { btn.dataset.armed = '1'; btn.style.borderColor = 'var(--wrong)'; btn.style.color = 'var(--wrong)'; toast('Press the bin again to remove this piece from this browser.'); setTimeout(() => { btn.dataset.armed = ''; btn.style.borderColor = btn.style.color = ''; }, 3500); return; }
  await DB.del(id); S.lib = S.lib.filter(e => e.id !== id); delete Store.data.pieces[id]; Store.save(); renderLibrary();
}

/* ---------- importing ---------- */
async function readPdfScore(buf) {
  await loadScript(CDN.pdf); pdfjsLib.GlobalWorkerOptions.workerSrc = CDN.pdfWorker;
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf), disableFontFace: true, fontExtraProperties: true, useSystemFonts: false }).promise;
  try { return await PS.convert(doc, pdfjsLib.OPS, null); } finally { doc.destroy(); }
}
function pdfEntry(score, meta, id) { // a piece read out of one or more PDFs
  const names = score.parts.map((p, i) => meta.partNames[i] || (score.parts.length === 1 ? 'Part' : 'Part ' + (i + 1)));
  const flags = score.report.flags, bars = [...new Set(flags.map(f => f.bar))].sort((a, b) => a - b);
  const note = '<b>Read from a PDF.</b> ' + (bars.length ? `${bars.length} of ${score.report.bars} bars did not add up to the time signature, so compare ${bars.length === 1 ? 'bar' : 'bars'} ${bars.slice(0, 12).join(', ')}${bars.length > 12 ? '…' : ''} with the printed part.` : `All ${score.report.bars} bars add up to the time signature. If a part sounds a tone out, its instrument name was not on the page: check the part list.`);
  const xml = PS.toMusicXML(score, meta, { names });
  // a part printed on two staves (piano) is one part in the file, so the list of parts comes from the file itself
  const partNames = [...xml.slice(0, xml.indexOf('</part-list>')).matchAll(/<part-name>([^<]*)<\/part-name>/g)].map(m => m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"'));
  return { id, kind: 'import', title: meta.title || 'Untitled', composer: meta.composer || '', xml, partNames, added: Date.now(), note, def: { swing: !!meta.swing } };
}
async function importFiles(files) {
  let opened = null, n = 0; const pdfItems = [];
  for (const f of files) {
    const ext = (f.name.split('.').pop() || '').toLowerCase(), base = f.name.replace(/\.[^.]+$/, '');
    try {
      let entry;
      if (ext === 'pdf') {
        const data = await f.arrayBuffer();
        let conv = null;
        try { toast('Reading ' + f.name + '…', 20000); conv = await readPdfScore(data.slice(0)); } catch (e) { console.warn(e); }
        if (conv && conv.kind === 'ok') { conv.items.forEach(it => { if (!it.name) it.name = base; if (!it.meta.title) it.meta.title = base; pdfItems.push(it); }); continue; }
        entry = { id: 'pdf-' + Date.now() + '-' + n, kind: 'pdf', title: base, composer: '', data, added: Date.now(), scan: !!(conv && conv.kind === 'scan') };
      } else {
        let xml;
        if (ext === 'mid' || ext === 'midi') xml = modelToMusicXML(midiToModel(await f.arrayBuffer(), f.name));
        else if (ext === 'mxl') xml = await unzipMxl(await f.arrayBuffer());
        else if (ext === 'xml' || ext === 'musicxml') xml = await f.text();
        else throw new Error('First Chair opens MusicXML (.musicxml, .xml, .mxl), MIDI (.mid) and PDF files.');
        const meta = parseXmlMeta(xml);
        entry = { id: 'imp-' + Date.now() + '-' + n, kind: 'import', title: meta.title || base, composer: meta.composer || '', xml, partNames: meta.partNames, added: Date.now() };
      }
      await DB.put(entry); S.lib.unshift(entry); opened = entry; n++;
    } catch (e) { toast(f.name + ': ' + (e.message === 'offline' ? 'this file type needs an internet connection the first time.' : e.message), 6000); }
  }
  if (pdfItems.length) { // parts read from PDFs: one score if they are the same length, otherwise one piece each
    const merged = pdfItems.length === 1 ? { score: pdfItems[0].score, meta: Object.assign({}, pdfItems[0].meta, { partNames: pdfItems[0].score.parts.map((p, i) => pdfItems[0].meta.partNames[i] || (pdfItems[0].score.parts.length === 1 ? pdfItems[0].name : '')) }), same: true } : PS.combine(pdfItems);
    const made = merged.same ? [pdfEntry(merged.score, merged.meta, 'imp-' + Date.now() + '-p')] : pdfItems.map((it, i) => pdfEntry(it.score, Object.assign({}, it.meta, { title: (it.meta.title || 'Untitled') + (it.name ? ', ' + it.name : ''), partNames: it.score.parts.map((p, k) => it.meta.partNames[k] || it.name) }), 'imp-' + Date.now() + '-p' + i));
    if (!merged.same) toast('The parts have different numbers of bars (' + merged.counts.join(', ') + '), so they were added as separate pieces.', 7000); else toast('');
    for (const e of made) { await DB.put(e); S.lib.unshift(e); opened = e; n++; }
  }
  renderLibrary();
  if (n === 1 && opened) openPiece(opened); else if (n > 1) toast(n + ' pieces added to your library.');
}
async function unzipMxl(buf) {
  await loadScript(CDN.jszip);
  const zip = await JSZip.loadAsync(buf);
  let path = null;
  const cont = zip.file('META-INF/container.xml');
  if (cont) { const m = /full-path="([^"]+)"/.exec(await cont.async('string')); if (m) path = m[1]; }
  if (!path) path = Object.keys(zip.files).find(p => /\.(xml|musicxml)$/i.test(p) && !p.startsWith('META-INF'));
  if (!path || !zip.file(path)) throw new Error('No score found inside this .mxl file.');
  return zip.file(path).async('string');
}
async function loadHosted() { // optional: a pieces/index.json beside the page lists music set by the teacher
  try {
    const r = await fetch('pieces/index.json', { cache: 'no-cache' }); if (!r.ok) return;
    const list = await r.json(); if (!Array.isArray(list)) return;
    const hosted = list.filter(p => p && p.file && p.title).map((p, i) => ({ id: p.id || 'hosted-' + i, kind: 'hosted', title: p.title, composer: p.composer || '', level: p.level, file: 'pieces/' + p.file, partNames: p.parts || [] }));
    if (hosted.length) { S.lib = hosted.concat(S.lib); renderLibrary(); route(); }
  } catch (e) { }
}
async function entryXml(e) {
  if (e.kind === 'band') { // a chart from the band library: kept on this device after the first download
    if (e.director) return Api.chart({ token: Desk.token, bandId: e.bandId, id: e.chartId });
    const cid = 'cache-' + e.chartId, hit = await DB.get(cid);
    if (hit && hit.rev === e.rev) return hit.xml;
    try { const xml = await Api.chart({ code: e.code, id: e.chartId }); await DB.put({ id: cid, kind: 'cache', rev: e.rev, xml }); return xml; }
    catch (err) { if (hit && err.offline) return hit.xml; throw err; }
  }
  if (e.kind === 'starter') return modelToMusicXML(pieceFromText(e.def));
  if (e.kind === 'hosted') {
    const r = await fetch(e.file); if (!r.ok) throw new Error('This piece could not be downloaded.');
    if (/\.mxl$/i.test(e.file)) return unzipMxl(await r.arrayBuffer());
    if (/\.midi?$/i.test(e.file)) return modelToMusicXML(midiToModel(await r.arrayBuffer(), e.title));
    return r.text();
  }
  return e.xml;
}

/* ---------- opening a piece ---------- */
function setView(v) {
  S.view = v; app.dataset.view = v;
  $('#library').hidden = v !== 'library'; $('#practice').hidden = v !== 'practice'; $('#director').hidden = v !== 'director';
  if (v !== 'director') { const tip = $('#dashTip'); if (tip) tip.hidden = true; }
  ['#btnBack', '#pieceHead', '#practiceControls', '#toolResults', '#toolMixer'].forEach(s => { $(s).hidden = v !== 'practice'; });
  if (v === 'library') { try { history.replaceState(null, '', '#library'); } catch (e) { } }
}
function showNotice(html) { const n = $('#notice'); n.innerHTML = html || ''; n.hidden = !html; }
function loading(on, text) { $('#loading').hidden = !on; if (text) $('#loadingText').textContent = text; }

async function openPiece(entry) {
  leavePiece();
  setView('practice'); S.entry = entry;
  $('#pieceTitle').textContent = entry.title; $('#pieceBy').textContent = entry.composer || '';
  Store.data.last = entry.id; Store.save();
  try { history.replaceState(null, '', '#' + entry.id); } catch (e) { }
  showNotice(''); loading(true, 'Setting out the music');
  S.pdfMode = entry.kind === 'pdf'; app.classList.toggle('pdf-mode', S.pdfMode);
  $('#paper').hidden = S.pdfMode; $('#pdfHost').hidden = !S.pdfMode; $('#stripWrap').hidden = S.pdfMode;
  ['#practiceControls', '#nowBox', '#btnRestart', '#chipLoop', '#chipCount', '#chipMine', '#chipBacking', '#toolMixer'].forEach(s => { $(s).hidden = S.pdfMode; });
  $('.t-pos').hidden = S.pdfMode;
  $('#btnMark span').textContent = S.pdfMode ? 'Record my playing' : 'Mark my playing';
  try {
    if (S.pdfMode) { await openPdf(entry); loading(false); updateTempoUI(); return; }
    try { await loadScript(CDN.osmd); } catch (e) { throw new Error('The notation engine could not be downloaded. Check the internet connection and open the piece again.'); }
    const xml = await entryXml(entry);
    await new Promise(r => setTimeout(r, 30));
    const ps = Store.piece(entry.id);
    const doc = new ScoreDoc($('#osmdHost'));
    // Swing: the player's own switch for this chart if they have used it, else the chart's setting with its changes of feel by bar
    // (the director's list, or the words printed in the chart when there is no list).
    if (ps.swing != null) doc.setSwing(ps.swing, []);
    else { const base = !!(entry.def && entry.def.swing) || (entry.kind !== 'band' && xmlSwingStart(xml) === true); doc.setSwing(base, entry.def && entry.def.swingAt != null ? entry.def.swingAt : cleanSwingAt(xmlSwingMarks(xml), base)); }
    doc.repeatSigns = S.settings.repeatSigns !== false;
    await doc.load(xml);
    if (!doc.events.length) throw new Error('This file has no notes to play.');
    S.doc = doc;
    S.part = (entry.kind === 'band' && entry.xmlIndex != null && doc.parts[entry.xmlIndex]) || doc.parts.find(p => p.name === ps.part) || doc.parts[0];
    $('#partSelect').innerHTML = doc.parts.map(p => `<option value="${p.index}">${esc(p.name)}</option>`).join('');
    $('#partSelect').value = S.part.index;
    S.show = doc.parts.length === 1 ? 'part' : (ps.show || 'part');
    $$('#viewSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === S.show)));
    $('#viewSeg').hidden = doc.parts.length === 1;
    S.mix = doc.parts.map(() => ({ vol: 0.9, mute: false, solo: false }));
    Sound.setParts(doc.parts.length); applyMix();
    Sound.useSamples = S.settings.sounds !== false; if (Sound.useSamples) Sound.loadFor(doc.parts);
    S.tr = new Transport(doc);
    S.tr.opts.countIn = S.settings.countIn; S.tr.opts.click = S.settings.click; S.tr.opts.autoSpeed = S.settings.autoSpeed / 100;
    S.tr.on('start', () => setPlayIcon(true));
    S.tr.on('stop', onStop);
    S.tr.on('segment', seg => {
      if (S.assessor) S.assessor.addSegment(seg, roundTrip());
      if (S.recMap && !seg.replay) S.recMap.segs.push({ audioT0: seg.audioT0, scoreT0: seg.scoreT0, scoreEnd: seg.scoreEnd, rate: seg.rate }); // where the band was, for Listen back
    });
    S.tr.on('rate', updateTempoUI);
    S.tr.on('seek', () => { updatePlayhead(true); updatePos(); });
    selectPart(S.part, true);
    buildStrip(); renderScore(); updateTempoUI(); updatePos(); updateLoopUI();
    loading(false);
    if (entry.note) showNotice(entry.note);
    else if (entry.say) showNotice('<b>From your director:</b> ' + esc(entry.say));
    else if (entry.director) showNotice('<b>Director’s preview.</b> This is the chart as students hear it. Nothing you play here is counted.');
    if (S.drawer) renderDrawer();
  } catch (e) {
    loading(false); console.error(e);
    showNotice(`<b>This piece could not be opened.</b> ${esc(e.message || String(e))}`);
  }
}
function leavePiece() {
  if (S.tr && S.tr.playing) S.tr.pause();
  Band.flush();
  Metro.stop(); Mic.stop(); S.micTake = false; hidePop();
  Replay.reset(); S.take = null; S.recMap = null;
  if (S.recUrl) { URL.revokeObjectURL(S.recUrl); S.recUrl = null; }
  S.doc = null; S.tr = null; S.assessor = null; S.lastResult = null; S.marks = new Map(); S.expected = []; S.finishing = false;
  $('#osmdHost').innerHTML = ''; $('#pdfHost').innerHTML = ''; $('#barStrip').innerHTML = ''; $('#playhead').hidden = true;
  setPlayIcon(false);
}
function selectPart(part, quiet) {
  if (S.tr && S.tr.playing) S.tr.pause();
  S.part = part; S.expected = S.doc.expected(part.index); S.marks = new Map(); S.lastResult = null;
  const ps = Store.piece(S.entry.id); ps.part = part.name; Store.save();
  applyMix();
  if (!quiet) { renderScore(); refreshStrip(); updatePos(); if (S.drawer) renderDrawer(); }
}
function renderScore() {
  if (!S.doc) return;
  hidePop();
  const vis = S.show === 'part' ? new Set([S.part.index]) : null;
  try { S.doc.render(vis, S.zoom); } catch (e) { console.error(e); showNotice('<b>This page could not be drawn.</b> Try the other view or a smaller zoom.'); return; }
  S.noteMap = new Map();
  for (const exp of S.expected) for (const n of exp.notes) { const el = S.doc.noteEl(n); if (el) S.noteMap.set(el, exp); }
  for (const [idx, res] of S.marks) paintMark(S.expected[idx], res);
  S.lastSys = null; updatePlayhead(true);
}
function paintMark(exp, res) {
  if (!exp) return;
  S.doc.paint(exp.notes, res ? PAPER[res.mark] : PAPER.ink);
  for (const n of exp.notes) { const el = S.doc.noteEl(n); if (el) el.classList.toggle('marked', !!res); }
}
function applyMix() {
  if (!S.doc) return;
  // Listening back with the band: your own part stays silent (the recording is your part) and the others play, whatever the
  // backing chip says. Mutes in the mixer still count, and a solo on another part still narrows the band to that part.
  const rp = Replay.playing && Replay.withBand, soloOther = S.mix.some((m, i) => m.solo && i !== S.part.index);
  const anySolo = !rp && S.mix.some(m => m.solo), gains = [];
  S.doc.parts.forEach((p, i) => {
    const m = S.mix[i]; let g = m.vol;
    if (rp) { if (i === S.part.index || m.mute || (soloOther && !m.solo)) g = 0; }
    else {
      if (m.mute || (anySolo && !m.solo)) g = 0;
      if (!anySolo) { if (i === S.part.index) { if (!S.mine) g = 0; } else if (!S.backing) g = 0; }
    }
    gains.push(g);
  });
  // A big band behind you adds up: the more parts sounding, the lower each one sits, so the click and your own line stay clear.
  // Three parts or fewer play at full level; sixteen sit at about 40%. The sliders still move each part within that.
  const others = gains.filter((g, i) => g > 0.001 && i !== S.part.index).length;
  S.bandTrim = others > 3 ? Math.max(0.3, Math.sqrt(2.5 / others)) : 1;
  gains.forEach((g, i) => Sound.setPartGain(i, i === S.part.index || anySolo ? g : g * S.bandTrim));
  if (Sound.clickBus) Sound.clickBus.gain.value = S.clickVol;
}

/* ---------- bar strip ---------- */
function buildStrip() {
  const strip = $('#barStrip');
  strip.innerHTML = S.doc.occ.map(o => `<div class="cell" data-k="${o.k}">${o.number === 0 ? '·' : o.number}</div>`).join('');
  refreshStrip();
}
function cellClass(k) {
  let n = 0, bad = 0, off = 0, seen = 0;
  for (const exp of S.expected) { if (exp.occ !== k) continue; n++; const r = S.marks.get(exp.idx); if (!r) continue; seen++; if (r.mark === 'wrong' || r.mark === 'missed') bad++; else if (r.mark === 'timing') off++; }
  if (!seen) return '';
  return bad ? 'bad' : off ? 'mixed' : 'good';
}
function refreshStrip(only) {
  const loop = S.tr && S.tr.loop;
  $$('#barStrip .cell').forEach(c => {
    const k = +c.dataset.k; if (only != null && k !== only) return;
    c.className = 'cell ' + cellClass(k) + (loop && k >= loop.a && k <= loop.b ? ' in-loop' + (k === loop.a ? ' first' : '') + (k === loop.b ? ' last' : '') : '') + (k === S.hereK ? ' here' : '');
  });
}
function bindStrip() {
  const strip = $('#barStrip'); let drag = null;
  const cellAt = e => { const el = document.elementFromPoint(e.clientX, e.clientY); const c = el && el.closest && el.closest('.cell'); return c ? +c.dataset.k : null; };
  strip.addEventListener('pointerdown', e => { const k = cellAt(e); if (k == null) return; drag = { a: k, b: k, moved: false }; try { strip.setPointerCapture(e.pointerId); } catch (x) { } });
  strip.addEventListener('pointermove', e => {
    if (!drag) return; const k = cellAt(e); if (k == null || k === drag.b) return;
    drag.b = k; drag.moved = true;
    const a = Math.min(drag.a, drag.b), b = Math.max(drag.a, drag.b);
    $$('#barStrip .cell').forEach(c => { const kk = +c.dataset.k; c.classList.toggle('in-loop', kk >= a && kk <= b); c.classList.remove('first', 'last'); });
  });
  const up = () => {
    if (!drag || !S.tr) { drag = null; return; }
    const d = drag; drag = null;
    if (d.moved) { setLoop(Math.min(d.a, d.b), Math.max(d.a, d.b)); S.tr.seek(S.doc.occ[Math.min(d.a, d.b)].t0); }
    else { if (S.tr.loop && (d.a < S.tr.loop.a || d.a > S.tr.loop.b)) setLoop(null); S.tr.seek(S.doc.occ[d.a].t0); }
  };
  strip.addEventListener('pointerup', up); strip.addEventListener('pointercancel', () => { drag = null; refreshStrip(); });
}
function setLoop(a, b) {
  if (!S.tr) return;
  if (S.tr.playing) S.tr.pause();
  S.tr.loop = a == null ? null : { a, b };
  updateLoopUI(); refreshStrip();
}
function updateLoopUI() {
  const l = S.tr && S.tr.loop, chip = $('#chipLoop');
  chip.setAttribute('aria-pressed', String(!!l));
  if (l) { const A = S.doc.occ[l.a], B = S.doc.occ[l.b]; $('#loopLabel').textContent = l.a === l.b ? 'Bar ' + barName(A) : 'Bars ' + barName(A) + '–' + barName(B); }
  else $('#loopLabel').textContent = 'Loop';
}

/* ---------- transport UI ---------- */
function setPlayIcon(playing) { const b = $('#btnPlay'); b.innerHTML = `<i>${icon(playing ? 'pause' : 'play')}</i>`; b.firstChild.dataset.i = '1'; b.setAttribute('aria-label', playing ? 'Pause' : 'Play'); }
function roundTrip() {
  const s = S.settings;
  if (Mic.source === 'midi') return Sound.outputLatency + s.offsetMs / 1000;
  return (s.roundTrip != null ? s.roundTrip / 1000 : Sound.outputLatency + 0.03) + s.offsetMs / 1000;
}
function micProblem(e) {
  console.warn(e);
  const name = e && e.name, msg = e && e.message;
  if (msg === 'nomidi') toast('This browser has no MIDI support. Chrome and Edge do.', 6000);
  else if (msg === 'nomic' || name === 'NotFoundError') toast('No microphone was found on this device.', 6000);
  else showNotice('<b>First Chair could not use the microphone.</b> If you are looking at a preview inside another page, open First Chair in its own browser tab. Otherwise allow the microphone when the browser asks, then press Play again. Playback, loops, the mixer and the metronome all work without it.');
  setMark(false);
}
async function togglePlay() {
  if (S.finishing) return;
  if (Replay.playing) { Replay.pause(); return; }
  if (S.pdfMode) return togglePdfPlay();
  if (!S.tr) return;
  if (S.tr.playing) { S.tr.pause(); return; }
  hidePop();
  if (S.mark) {
    Mic.source = S.settings.input === 'midi' ? 'midi' : 'mic';
    let ok = true;
    try { await Mic.start(S.settings.speakers); } catch (e) { micProblem(e); ok = false; }
    if (ok) {
      S.micTake = true; showNotice('');
      beginAssess();
      if (!S.hinted && Mic.source === 'mic' && !S.settings.speakers) { S.hinted = true; toast('Headphones give the most accurate marking, so the microphone hears only you.', 4500); }
    }
  }
  S.tr.opts.maxRate = S.tr.rate < 1 ? 1 : 1.5;
  S.tr.play();
}
function beginAssess() {
  Mic.clear();
  if (S.doc.uncovered.size) { S.doc.uncovered = new Set(); S.doc.drawRepeats(); }
  const rhythmOnly = S.settings.input === 'clap' || S.part.perc;
  const a = new Assessor(S.doc, S.part, { tol: TIMING_TOL[S.settings.strict] || 0.11, semis: 0.5, octaves: S.settings.octaves, rhythmOnly });
  a.expected = S.expected;
  const clearRange = (t0, t1) => { for (const exp of S.expected) if (exp.t >= t0 - 1e-6 && exp.t < t1 - 1e-6 && S.marks.has(exp.idx)) { S.marks.delete(exp.idx); paintMark(exp, null); } refreshStrip(); };
  a.onPassStart = pass => clearRange(pass.seg.scoreT0, pass.seg.scoreEnd);
  a.onMark = (exp, res) => { S.marks.set(exp.idx, res); paintMark(exp, res); refreshStrip(exp.occ); };
  a.onPass = res => { a.lastSummary = res; saveTake(res); S.lastResult = res; if (S.tr.playing && S.tr.loop) toast('That pass: ' + res.score + '%', 1800); if (S.drawer === 'results') renderDrawer(); };
  S.assessor = a;
  Replay.reset();
  S.recMap = S.settings.record && Mic.source === 'mic' && Mic.startRecording() ? { segs: [] } : null;
}
/* The take just recorded: the sound, and where the band was on the audio clock while it was recorded. */
function setTake(rec, map, stopAt, lag) {
  Replay.reset();
  if (S.recUrl) URL.revokeObjectURL(S.recUrl);
  S.recUrl = rec ? URL.createObjectURL(rec.blob) : null; S.recExt = rec ? rec.ext : 'wav'; S.take = null;
  if (!rec) return;
  const segs = [];
  // Only a recording taken on the audio clock can be lined up with the band. The browser's own recorder starts a variable moment late, so with it the take plays alone.
  if (map && rec.buf && rec.t0 != null) map.segs.forEach((g, i) => {
    const nx = map.segs[i + 1], end = Math.min(nx ? nx.audioT0 : stopAt, g.audioT0 + (g.scoreEnd - g.scoreT0) / g.rate);
    if (end > g.audioT0 + 0.02) segs.push({ audioT0: g.audioT0, scoreT0: g.scoreT0, scoreEnd: g.scoreT0 + (end - g.audioT0) * g.rate, rate: g.rate });
  });
  S.take = { buf: rec.buf, t0: rec.t0, lag, segs, full: rec.full, gain: 1 };
  if (rec.buf) Replay.ready();
}
function saveTake(res) {
  const ps = Store.piece(S.entry.id);
  ps.takes.push({ d: Date.now(), s: res.score, p: res.pitchPct, r: res.rhythmPct, tempo: Math.round(res.rate * 100), part: S.part.name, full: !res.partial && !(S.tr && S.tr.loop) });
  if (ps.takes.length > 40) ps.takes.splice(0, ps.takes.length - 40);
  Store.save();
  if (S.entry.kind === 'band' && !S.entry.director) Band.record(S.entry, res, !res.partial && !(S.tr && S.tr.loop));
}
/* After a run-through, bars printed as repeat signs where something went wrong are opened up, so the marks on their notes can be seen. */
function showSlips() {
  if (!S.doc || !S.doc.hasRepeatSigns() || !S.doc.repeatSigns) return;
  const bad = new Set();
  for (const [idx, res] of S.marks) { if (res && res.mark !== 'good') { const exp = S.expected[idx], o = exp && S.doc.occ[exp.occ]; if (o) bad.add(o.mi); } }
  if (!bad.size) return;
  const before = S.doc.uncovered.size; S.doc.uncover(bad);
  if (S.doc.uncovered.size !== before) S.doc.drawRepeats();
}
function onStop(info) {
  setPlayIcon(false); $('#countOverlay').hidden = true;
  if (Replay.playing && Replay.withBand && !Replay.busy && !info.ended) Replay.pause(); // the band was stopped from the page: the recording stops with it
  const a = S.assessor; if (!a) return;
  const map = S.recMap, stopAt = Sound.ctx ? Sound.ctx.currentTime : 0, lag = roundTrip(); S.recMap = null;
  const done = async () => {
    a.tick();
    let res = a.finishEarly();
    if (res) saveTake(res); else res = a.lastSummary;
    if (S.assessor === a) S.assessor = null;
    S.finishing = false;
    setTake(await Mic.stopRecording(), map, stopAt, lag);
    showSlips();
    if (res) { S.lastResult = res; openDrawer('results', true); }
    else if (!info.seeking) toast('Not enough was played to mark that take.');
  };
  if (info.ended) { S.finishing = true; setTimeout(done, 650); } else done();
}
function setMark(on) {
  S.mark = on; $('#btnMark').setAttribute('aria-pressed', String(on));
  if (on) { S.mine = false; } else { S.mine = true; if (S.micTake && S.drawer !== 'tuner') { Mic.stop(); } S.micTake = false; }
  $('#chipMine').setAttribute('aria-pressed', String(S.mine)); applyMix();
}
function updateTempoUI() {
  if (S.pdfMode) { $('#tempoPct').textContent = Metro.bpm; $('#tempoBpm').textContent = 'beats a minute'; return; }
  if (!S.tr) return;
  $('#tempoPct').textContent = Math.round(S.tr.rate * 100) + '%';
  $('#tempoBpm').textContent = Math.round(S.doc.bpmAt(S.tr.now()) * S.tr.rate) + ' bpm';
}
function updatePlayhead(force) {
  const ph = $('#playhead'); if (!S.doc || !S.tr) { ph.hidden = true; return; }
  const p = S.doc.posAt(S.tr.now()); if (!p) { ph.hidden = true; return; }
  const host = $('#osmdHost');
  ph.hidden = false; ph.style.height = p.h + 'px';
  ph.style.transform = `translate(${p.x + host.offsetLeft}px, ${p.y + host.offsetTop}px)`;
  const line = p.sys + ':' + Math.round(p.y);
  if (line !== S.lastSys) {
    S.lastSys = line;
    if (S.tr.playing || force) {
      const sc = $('#scoreScroll'), top = host.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop + p.y;
      if (top < sc.scrollTop + 20 || top + p.h > sc.scrollTop + sc.clientHeight * 0.72) sc.scrollTo({ top: Math.max(0, top - 70) });
    }
  }
}
function updatePos() {
  if (!S.doc || !S.tr) return;
  const t = S.tr.now(), o = S.doc.occAt(t);
  $('#posBar').textContent = o.number === 0 ? 'Pick-up' : 'Bar ' + o.number;
  $('#posTime').textContent = fmtTime(t / S.tr.rate) + ' of ' + fmtTime(S.doc.duration / S.tr.rate);
  if (S.hereK !== o.k) {
    const old = S.hereK; S.hereK = o.k; refreshStrip(old); refreshStrip(o.k); updateTempoUI();
    const c = $(`#barStrip .cell[data-k="${o.k}"]`); if (c && S.tr.playing) { const w = $('#stripWrap'); const x = c.offsetLeft; if (x < w.scrollLeft + 30 || x > w.scrollLeft + w.clientWidth - 60) w.scrollLeft = x - 80; }
  }
  // the note at the playhead
  let lo = 0, hi = S.expected.length - 1, cur = null;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (S.expected[mid].t + S.expected[mid].dur > t + 0.01) { cur = S.expected[mid]; hi = mid - 1; } else lo = mid + 1; }
  if (cur !== S.nowExp) {
    S.nowExp = cur;
    if (!cur || S.part.perc) { $('#nowName').textContent = '–'; $('#nowFing').innerHTML = ''; }
    else {
      const l = noteLabel(cur.written, S.part.fifths); $('#nowName').innerHTML = `${l.name}<sub>${l.octave}</sub>`;
      $('#nowFing').innerHTML = fingeringHtml(fingeringFor(S.part.instKey, cur.written, cur.midi));
    }
  }
}
function fingeringHtml(f) {
  if (!f) return '';
  if (f.kind === 'slide') return `<span title="Slide position">pos ${f.pos}</span>`;
  return f.down.map(d => `<i class="valve ${d ? 'down' : ''}"></i>`).join('');
}
function frame() {
  requestAnimationFrame(frame);
  if (S.view !== 'practice') return;
  if (S.doc && S.tr) {
    const t = S.tr.now();
    if (t !== S.lastT) { S.lastT = t; updatePlayhead(); updatePos(); }
    const c = S.tr.playing ? S.tr.countBeat() : 0, co = $('#countOverlay');
    if (c) { co.hidden = false; if (co.textContent !== String(c)) co.textContent = c; } else if (!co.hidden) co.hidden = true;
    if (S.assessor) S.assessor.tick();
    if (Replay.playing) Replay.paint();
  }
  const m = $('#micMeter b'); if (m) m.style.width = (Mic.active ? Math.min(100, Math.sqrt(Mic.level) * 260) : 0) + '%';
  Metro.paint();
}

/* ---------- note pop-up ---------- */
function hidePop() { $('#notePop').hidden = true; }
function showNotePop(exp, res, ev) {
  const pop = $('#notePop'), l = noteLabel(exp.written, S.part.fifths), name = l.name + l.octave;
  const ms = Math.round(Math.abs(res.offset) * 1000);
  let title = '', body = '';
  if (res.mark === 'good') { title = 'Right note, on time'; body = S.part.perc || S.settings.input === 'clap' ? 'Hit within ' + ms + ' ms of the beat.' : name + ', landed within ' + ms + ' ms of the beat.'; }
  else if (res.mark === 'timing') {
    if (res.timing === 'early') { title = 'Early'; body = `${name} was right, but it started about ${ms} ms before the beat. Wait for it.`; }
    else if (res.timing === 'late') { title = 'Late'; body = `${name} was right, but it started about ${ms} ms after the beat.`; }
    else { title = 'Cut short'; body = `${name} was right, but the sound stopped before the note was over. Hold it for its full length.`; }
  } else if (res.mark === 'wrong') {
    const pl = res.played != null ? noteLabel(res.played - S.part.transpose, S.part.fifths) : null;
    title = 'Wrong note'; body = pl ? `The part has ${name}. First Chair heard ${pl.name}${pl.octave}.` : `The part has ${name}.`;
  } else { title = 'Not heard'; body = `${name} did not come through. If you did play it, move closer to the microphone or play a little louder.`; }
  let extra = '';
  if (res.cents != null && Math.abs(res.cents) >= 15) extra += `<p class="muted small">Tuning: about ${Math.round(Math.abs(res.cents))} cents ${res.cents < 0 ? 'flat' : 'sharp'}.</p>`;
  const f = fingeringHtml(fingeringFor(S.part.instKey, exp.written, exp.midi));
  if (f) extra += `<p class="small row"><span class="muted">Fingering</span><span class="now-fing">${f}</span></p>`;
  pop.innerHTML = `<h4><i class="dot ${res.mark}"></i>${title}</h4><p>${esc(body)}</p>${extra}`;
  pop.hidden = false;
  const w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, ev.clientX - w / 2)) + 'px';
  pop.style.top = (ev.clientY + 18 + h > innerHeight ? ev.clientY - h - 14 : ev.clientY + 18) + 'px';
}

/* ---------- drawer panels ---------- */
const PANEL_TITLES = { results: 'Results', mixer: 'Mixer', tuner: 'Tuner', metronome: 'Metronome', settings: 'Settings' };
function openDrawer(name, keep) {
  if (S.drawer === name && !keep) return closeDrawer();
  const was = S.drawer; if (was && was !== name) leavePanel(was);
  S.drawer = name; $('#drawer').hidden = false; app.classList.add('drawer-open');
  $$('.tool').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === name)));
  renderDrawer();
  if (!was) reflowSoon();
}
function closeDrawer() {
  if (!S.drawer) return; leavePanel(S.drawer);
  S.drawer = null; $('#drawer').hidden = true; app.classList.remove('drawer-open');
  $$('.tool').forEach(b => b.setAttribute('aria-pressed', 'false'));
  reflowSoon();
}
function leavePanel(name) {
  if (name === 'tuner') { Mic.listeners.delete(Tuner.onFrame); Sound.tone(0, false); if (!S.micTake || !S.mark) Mic.stop(); }
}
let reflowTimer = null;
function reflowSoon() { clearTimeout(reflowTimer); reflowTimer = setTimeout(() => { if (S.view === 'practice' && S.doc && innerWidth > 900 && !(S.tr && S.tr.playing)) renderScore(); }, 60); }
function renderDrawer() {
  const body = $('#drawerBody'); $('#drawerTitle').textContent = PANEL_TITLES[S.drawer] || '';
  if (S.drawer === 'results') body.innerHTML = resultsHtml();
  else if (S.drawer === 'mixer') body.innerHTML = mixerHtml();
  else if (S.drawer === 'tuner') { body.innerHTML = Tuner.html(); Tuner.start(); }
  else if (S.drawer === 'metronome') body.innerHTML = Metro.html();
  else if (S.drawer === 'settings') body.innerHTML = settingsHtml();
}

function takesSpark(takes) {
  if (takes.length < 2) return '';
  const w = 300, h = 56, pad = 6, n = takes.length;
  const pts = takes.map((t, i) => [pad + (i * (w - 2 * pad)) / (n - 1), h - pad - (t.s / 100) * (h - 2 * pad)]);
  const line = pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '), last = pts[n - 1];
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><line x1="${pad}" x2="${w - pad}" y1="${pad}" y2="${pad}" stroke="var(--line)" stroke-dasharray="2 4"/><polygon points="${pad},${h - pad} ${line} ${w - pad},${h - pad}" fill="var(--brass-fill)" opacity=".16"/><polyline points="${line}" fill="none" stroke="var(--brass-fill)" stroke-width="2" vector-effect="non-scaling-stroke"/><circle cx="${last[0]}" cy="${last[1]}" r="3.6" fill="var(--brass-fill)"/></svg>`;
}
function weakSpots(res) {
  const weak = [...res.bars.entries()].filter(([, b]) => b.pts / b.n < 0.75).sort((a, b) => a[0] - b[0]);
  const ranges = [];
  for (const [k, b] of weak) { const r = ranges[ranges.length - 1]; if (r && k - r.b <= 1) { r.b = k; r.pts += b.pts; r.n += b.n; } else ranges.push({ a: k, b: k, pts: b.pts, n: b.n }); }
  return ranges.sort((x, y) => x.pts / x.n - y.pts / y.n).slice(0, 3);
}
function resultsHtml() {
  const res = S.lastResult, takes = S.entry ? Store.piece(S.entry.id).takes : [];
  if (S.pdfMode) return `<div class="card stack"><h3>Listen back</h3>${S.recUrl ? `<audio controls src="${S.recUrl}"></audio><a class="btn small" href="${S.recUrl}" download="first-chair-take.${S.recExt || 'wav'}">Save the recording</a>` : '<p class="muted">Switch on Record my playing and press Play. Your recording appears here when you stop. It stays on this device.</p>'}</div>`;
  if (!res) return `<div class="card"><p>Press Play with <b>Mark my playing</b> switched on. Each note turns green, orange or red as you play, and your score appears here when you stop.</p></div>${listenHtml()}${takes.length ? historyHtml(takes) : ''}`;
  const c = res.counts, played = c.good + c.timing, o = S.doc.occ;
  const range = res.firstOcc === res.lastOcc ? 'bar ' + barName(o[res.firstOcc]) : 'bars ' + barName(o[res.firstOcc]) + ' to ' + barName(o[res.lastOcc]);
  const tempo = Math.round(res.rate * 100) === 100 ? 'full tempo' : Math.round(res.rate * 100) + '% tempo';
  const spots = weakSpots(res);
  const stat = (label, a, b) => `<div class="stat-row"><span>${label}</span><span>${a} of ${b}</span><div class="track"><b style="width:${b ? (a / b) * 100 : 0}%"></b></div></div>`;
  return `
  <div class="card">
    <div class="score-big"><b>${res.score}<small>%</small></b></div>
    <div class="score-sub">${esc(S.part.name)}, ${tempo}, ${range}${res.partial ? ', stopped early' : ''}</div>
  </div>
  <div class="card bars3">
    ${res.rhythmOnly ? stat('Hits heard', played, res.total) : stat('Right notes', played, res.total)}
    ${stat(res.rhythmOnly ? 'On the beat' : 'On time and held for full length', c.good, played)}
    ${res.avgCents != null && !res.rhythmOnly ? `<div class="stat-row"><span>Tuning</span><span>${res.avgCents} cents off on average</span><div class="track"><b style="width:${Math.max(4, 100 - res.avgCents * 2)}%"></b></div></div>${res.flat + res.sharp > 2 ? `<p class="muted small">${res.flat > res.sharp ? 'Mostly flat. Push the tuning slide or mouthpiece in a little, and keep the air fast.' : 'Mostly sharp. Pull the tuning slide out a little and relax.'}</p>` : ''}` : ''}
  </div>
  <div class="card tally">
    <div><i class="dot good"></i>On the mark<b>${c.good}</b></div>
    <div><i class="dot wrong"></i>Wrong note<b>${c.wrong}</b></div>
    <div><i class="dot timing"></i>Early<b>${c.early}</b></div>
    <div><i class="dot missed"></i>Not heard<b>${c.missed}</b></div>
    <div><i class="dot timing"></i>Late<b>${c.late}</b></div>
    <div><i class="dot timing"></i>Cut short<b>${c.short}</b></div>
  </div>
  <div class="card">
    <h3>Bars to work on</h3>
    ${spots.length ? `<div class="spots">${spots.map(r => `<div class="spot"><span>${r.a === r.b ? 'Bar ' + barName(o[r.a]) : 'Bars ' + barName(o[r.a]) + '–' + barName(o[r.b])}: ${Math.round((r.pts / r.n) * 100)}%</span><button type="button" class="btn small" data-loop="${r.a},${r.b}">Loop slowly</button></div>`).join('')}</div>` : '<p class="muted">No weak bars in that take. Try it at a faster tempo, or without the click.</p>'}
    <p class="muted small" style="margin-top:10px">Tap any coloured note on the page to see what happened on that note.</p>
  </div>
  ${listenHtml()}
  ${historyHtml(takes)}`;
}
function listenHtml() {
  if (!S.recUrl) return '';
  const tk = S.take, save = `<a class="btn small" href="${S.recUrl}" download="first-chair-take.${S.recExt || 'wav'}">Save the recording</a>`;
  const foot = `<p class="muted small">${tk && tk.full ? 'Only the first ten minutes of a take are kept. ' : ''}The recording lives in this tab only. Close the tab and it is gone.</p>`;
  if (!tk || !tk.buf) return `<div class="card stack"><h3>Listen back</h3><audio controls src="${S.recUrl}"></audio>${save}${foot}</div>`;
  const on = Replay.playing;
  return `<div class="card stack" id="lbCard"><h3>Listen back</h3>
    <div class="lb-row">
      <button type="button" class="btn lb-play" id="lbPlay" data-st="${on ? 'pause' : 'play'}" aria-label="${on ? 'Pause the recording' : 'Play the recording'}"><i data-i="1">${icon(on ? 'pause' : 'play')}</i></button>
      <input type="range" id="lbSeek" min="0" max="${Replay.dur.toFixed(2)}" step="0.01" value="${Replay.now().toFixed(2)}" aria-label="Place in the recording">
      <span class="lb-time" id="lbTime">${fmtClock(Replay.now())} / ${fmtClock(Replay.dur)}</span>
    </div>
    ${tk.segs.length ? sw('lbBand', S.settings.lbBand !== false, 'Play the band with it', 'The other parts play in time with your take, at the tempo you played it. Your own part stays silent.') : ''}
    ${save}${foot}</div>`;
}

/* ---------- listen back: the take, with the band under it ---------- */
const fmtClock = sec => { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
const Replay = {
  src: null, out: null, playing: false, withBand: false, busy: false, base: 0, off: 0, dragAt: 0, timer: null,
  get dur() { return S.take && S.take.buf ? S.take.buf.duration : 0; },
  now() { return this.playing ? Math.max(0, Math.min(this.dur, this.off + Sound.ctx.currentTime - this.base)) : this.off; },
  // Playing starts just before the first note of the take, past the count-in.
  home() { const tk = S.take; return tk && tk.segs.length ? Math.max(0, Math.min(this.dur - 0.1, tk.segs[0].audioT0 - tk.t0 + tk.lag - 0.4)) : 0; },
  // A microphone with no automatic gain records quietly: the take is lifted so its loudest moment sits near full level.
  ready() { const tk = S.take, ch = tk.buf.getChannelData(0); let pk = 0; for (let i = 0; i < ch.length; i += 3) { const v = Math.abs(ch[i]); if (v > pk) pk = v; } tk.gain = pk > 0.002 ? Math.min(6, 0.8 / pk) : 1; this.off = this.home(); },
  reset() { clearTimeout(this.timer); if (this.playing) this.pause(); this.off = 0; },
  toggle() { if (this.playing) this.pause(); else this.play(); },
  play() {
    const tk = S.take; if (!tk || !tk.buf || S.finishing) return;
    if (S.tr && S.tr.playing) { S.tr.pause(); return; } // a take in progress is stopped first; press again to hear it
    const ctx = Sound.ensure(); if (ctx.state === 'suspended') ctx.resume();
    if (this.off >= this.dur - 0.05) this.off = this.home();
    const base = ctx.currentTime + 0.15, off = this.off;
    const src = ctx.createBufferSource(), out = ctx.createGain();
    src.buffer = tk.buf; out.gain.value = tk.gain; src.connect(out); out.connect(ctx.destination);
    src.onended = () => { if (this.src === src) this.ended(); };
    src.start(base, off);
    this.src = src; this.out = out; this.base = base; this.playing = true;
    this.withBand = S.settings.lbBand !== false && !!S.tr && tk.segs.length > 0;
    if (this.withBand) {
      // Each stretch of the take goes back where it was. A sound the band made at audio time A reached the recording at
      // A - t0 + lag (lag: speaker to microphone, the same figure the marking uses), so that is where it plays now.
      const plan = [];
      for (const g of tk.segs) {
        let a = base + (g.audioT0 - tk.t0 + tk.lag - off), t0 = g.scoreT0;
        if (a + (g.scoreEnd - t0) / g.rate <= base + 0.02) continue;
        if (a < base) { t0 += (base - a) * g.rate; a = base; }
        plan.push({ audioT0: a, scoreT0: t0, scoreEnd: g.scoreEnd, rate: g.rate });
      }
      applyMix();
      if (!plan.length || !S.tr.replay(plan)) { this.withBand = false; applyMix(); }
    }
    this.paint();
  },
  halt(keepPlace) {
    if (keepPlace) this.off = this.now();
    const src = this.src; this.src = null;
    if (src) { src.onended = null; try { src.stop(); } catch (e) { } try { this.out.disconnect(); } catch (e) { } }
    this.playing = false;
    if (this.withBand && S.tr && S.tr.playing) { this.busy = true; S.tr.pause(); this.busy = false; }
    this.withBand = false; applyMix();
  },
  pause() { if (!this.playing) return; this.halt(true); this.paint(); },
  ended() { this.halt(false); this.off = this.home(); this.paint(); },
  seek(x) {
    this.dragAt = performance.now(); clearTimeout(this.timer);
    const go = this.playing || this.resume; if (this.playing) this.halt(false);
    this.off = Math.max(0, Math.min(this.dur - 0.05, x));
    if (go) { this.resume = true; this.timer = setTimeout(() => { this.resume = false; this.play(); }, 180); }
    this.paint();
  },
  paint() {
    if (S.drawer !== 'results') return;
    const b = $('#lbPlay'); if (!b) return;
    const st = this.playing || this.resume ? 'pause' : 'play';
    if (b.dataset.st !== st) { b.dataset.st = st; b.innerHTML = `<i data-i="1">${icon(st)}</i>`; b.setAttribute('aria-label', st === 'pause' ? 'Pause the recording' : 'Play the recording'); }
    const t = this.now(), lab = fmtClock(t) + ' / ' + fmtClock(this.dur), tm = $('#lbTime'), sk = $('#lbSeek');
    if (tm && tm.textContent !== lab) tm.textContent = lab;
    if (sk && performance.now() - this.dragAt > 400 && Math.abs(+sk.value - t) > 0.04) sk.value = t.toFixed(2);
  },
};
function historyHtml(takes) {
  const recent = takes.slice(-14), best = bestScore(S.entry.id);
  return `<div class="card"><h3>Your takes on this piece</h3>${takesSpark(recent)}
    <div class="takes"><span>${takes.length} ${takes.length === 1 ? 'take' : 'takes'} on this device</span><span>${best != null ? 'Best full run ' + best + '%' : 'No full run yet'}</span></div>
    ${S.lastResult ? '<button type="button" class="btn small" id="copyResult" style="margin-top:10px">Copy this result</button>' : ''}</div>`;
}
function mixerHtml() {
  if (!S.doc) return '<div class="card"><p class="muted">Open a piece to mix its parts.</p></div>';
  return `<div class="card">${S.doc.parts.map((p, i) => `<div class="mix-row" data-i="${i}"><span class="name">${esc(p.name)}${i === S.part.index ? '<em>your part</em>' : ''}</span>
    <button type="button" class="mini" data-act="mute" aria-pressed="${S.mix[i].mute}" aria-label="Mute ${esc(p.name)}">M</button><button type="button" class="mini" data-act="solo" aria-pressed="${S.mix[i].solo}" aria-label="Solo ${esc(p.name)}">S</button>
    <input type="range" min="0" max="1" step="0.01" value="${S.mix[i].vol}" aria-label="${esc(p.name)} volume" id="mixVol${i}"></div>`).join('')}</div>
  <div class="card stack"><label for="clickVol"><h3>Click volume</h3></label><input type="range" id="clickVol" min="0" max="1" step="0.01" value="${S.clickVol}">
  ${S.bandTrim && S.bandTrim < 0.99 ? `<p class="muted small" id="trimNote">With this many parts playing, the band is turned down to ${Math.round(S.bandTrim * 100)}% so the click and your own part cut through. Mute parts and the rest come back up.</p>` : ''}
  <p class="muted small">M mutes a part and S plays it alone. The My part and Band buttons under the music switch your line and the rest of the band on and off.</p></div>`;
}
const sw = (id, on, label, hint) => `<label class="switch" for="${id}"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><input type="checkbox" id="${id}" ${on ? 'checked' : ''}></label>`;
function settingsHtml() {
  const s = S.settings, sel = (v, cur) => (v === cur ? 'selected' : '');
  return `
  <div class="card stack"><h3>Listening</h3>
    <label class="field" for="setInput"><span>Play into</span><select id="setInput"><option value="mic" ${sel('mic', s.input)}>Microphone, marks notes and rhythm</option><option value="clap" ${sel('clap', s.input)}>Microphone, clap or tap the rhythm</option><option value="midi" ${sel('midi', s.input)}>MIDI keyboard or pad</option></select></label>
    <label class="field" for="setStrict"><span>Timing</span><select id="setStrict"><option value="relaxed" ${sel('relaxed', s.strict)}>Relaxed</option><option value="standard" ${sel('standard', s.strict)}>Standard</option><option value="strict" ${sel('strict', s.strict)}>Strict</option></select></label>
    ${sw('setOct', s.octaves, 'Accept the right note in any octave', 'Kinder to beginners and to very low instruments.')}
    ${sw('setSpk', s.speakers, 'I am using speakers, not headphones', 'Filters out the backing track. Headphones are still more accurate.')}
    ${sw('setRec', s.record, 'Record each take so I can listen back', 'Kept in this tab only and never uploaded.')}
  </div>
  <div class="card stack"><h3>Timing of this device</h3>
    <p class="small muted">Speakers and microphones add a short delay. If right notes keep showing as early or late, measure the delay with the device speakers turned up, or nudge it by hand.</p>
    <div class="row between"><button type="button" class="btn small" id="calibrate">Measure the delay</button><span class="small muted" id="calRead">${s.roundTrip != null ? s.roundTrip + ' ms measured' : 'Not measured yet'}</span></div>
    <label for="setOffset" class="small">Nudge: <b id="offRead">${s.offsetMs > 0 ? '+' : ''}${s.offsetMs} ms</b></label><input type="range" id="setOffset" min="-150" max="300" step="5" value="${s.offsetMs}">
  </div>
  <div class="card stack"><h3>Playback</h3>
    ${S.doc && S.doc.hasRepeatSigns() ? sw('setRepSigns', S.settings.repeatSigns !== false, 'Show repeat signs', 'Bars the chart prints as “play the last bar (or two, or four) again” are shown as the sign. They still play, and after a take any of them with a slip opens up to show the notes. Switch off to see every bar written out.') : ''}
    ${S.doc ? sw('setSwing', S.doc.swing, 'Swing the eighth notes', S.doc.swingAt && S.doc.swingAt.length ? 'This chart changes feel at bar ' + S.doc.swingAt.map(r => r[0] + ' (' + (r[1] ? 'swung' : 'straight') + ')').join(', ') + '. Using this switch sets the whole chart one way.' : 'For jazz charts written in straight eighths.') : ''}
    ${sw('setSounds', S.settings.sounds !== false, 'Instrument sounds', 'The band plays with recorded saxes, brass, rhythm section and drums. Switch off on a slow connection for simpler sounds.')}
    <label class="field" for="setAuto"><span>Each loop</span><select id="setAuto"><option value="0" ${sel(0, s.autoSpeed)}>stays at the same tempo</option><option value="5" ${sel(5, s.autoSpeed)}>gets 5% faster</option><option value="10" ${sel(10, s.autoSpeed)}>gets 10% faster</option></select></label>
    <label class="field" for="setA4"><span>Tuning A =</span><input type="number" id="setA4" min="430" max="450" step="1" value="${s.a4}" style="width:84px"><span>Hz</span></label>
  </div>
  <div class="card"><h3>Privacy</h3><p class="small muted">The microphone is analysed inside this browser. No sound, score or name is sent anywhere, and there are no accounts. Scores and added music are saved in this browser on this device only.</p></div>`;
}

/* ---------- tuner ---------- */
const Tuner = {
  recent: [], lastVoiced: 0, readAs: null, ref: 58,
  html() {
    if (this.readAs == null) { const t = S.part ? ((S.part.transpose % 12) + 12) % 12 : 0; this.readAs = t === 10 ? -2 : t === 3 ? -9 : t === 5 ? -7 : 0; }
    let ticks = '';
    for (let c = -50; c <= 50; c += 10) { const a = (c / 50) * 60 * Math.PI / 180, r1 = c % 50 === 0 ? 96 : 104, x1 = 150 + r1 * Math.sin(a), y1 = 150 - r1 * Math.cos(a), x2 = 150 + 116 * Math.sin(a), y2 = 150 - 116 * Math.cos(a); ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--muted)" stroke-width="${c === 0 ? 3 : 1.5}"/>`; }
    const arc = (c0, c1, col) => { const a0 = (c0 / 50) * 60 * Math.PI / 180, a1 = (c1 / 50) * 60 * Math.PI / 180; return `<path d="M ${150 + 122 * Math.sin(a0)} ${150 - 122 * Math.cos(a0)} A 122 122 0 0 1 ${150 + 122 * Math.sin(a1)} ${150 - 122 * Math.cos(a1)}" fill="none" stroke="${col}" stroke-width="6" stroke-linecap="round"/>`; };
    const opt = (v, t) => `<option value="${v}" ${this.readAs === v ? 'selected' : ''}>${t}</option>`;
    const refs = [[46, 'Concert B♭ (low)'], [58, 'Concert B♭'], [53, 'Concert F'], [57, 'Concert A (220)'], [69, 'Concert A (440)']];
    return `<div class="card tuner">
      <svg viewBox="0 0 300 160" aria-hidden="true">${arc(-50, 50, 'var(--line)')}${arc(-6, 6, 'var(--good)')}${ticks}
        <text x="42" y="92" font-size="13" fill="var(--muted)" font-weight="700" text-anchor="middle">flat</text><text x="258" y="92" font-size="13" fill="var(--muted)" font-weight="700" text-anchor="middle">sharp</text>
        <g id="needle" style="transform-origin:150px 150px;transition:transform .09s linear"><line x1="150" y1="150" x2="150" y2="40" stroke="var(--ink)" stroke-width="3.5" stroke-linecap="round"/></g><circle cx="150" cy="150" r="7" fill="var(--ink)"/></svg>
      <div class="tuner-note" id="tunerNote">–</div>
      <div class="tuner-read" id="tunerRead">Play a long note</div>
    </div>
    <div class="card stack">
      <label class="field" for="tunerAs"><span>Name notes for</span><select id="tunerAs">${opt(0, 'Concert pitch (C)')}${opt(-2, 'B♭ instruments')}${opt(-9, 'E♭ instruments')}${opt(-7, 'F instruments')}</select></label>
      <div class="row"><select id="tunerRef" aria-label="Reference note">${refs.map(([m, t]) => `<option value="${m}" ${m === this.ref ? 'selected' : ''}>${t}</option>`).join('')}</select><button type="button" class="btn small" id="tunerDrone" aria-pressed="false">Sound it</button></div>
      <p class="muted small">Tune to the band's note first, then check the notes you find hard to centre.</p>
    </div>`;
  },
  async start() {
    this.onFrame = this.onFrame || (f => this.frame(f));
    try { Mic.source = 'mic'; await Mic.start(S.settings.speakers); Mic.listeners.add(this.onFrame); }
    catch (e) { const r = $('#tunerRead'); if (r) r.textContent = 'The microphone is not available here. Open First Chair in its own tab and allow the microphone.'; }
  },
  frame(f) {
    const note = $('#tunerNote'); if (!note) return;
    const now = performance.now();
    if (f.midi != null && f.clarity > 0.8) { this.recent.push(f.midi); if (this.recent.length > 7) this.recent.shift(); this.lastVoiced = now; }
    else if (now - this.lastVoiced > 700) { if (this.recent.length) { this.recent = []; note.textContent = '–'; $('#tunerRead').textContent = 'Play a long note'; $('#tunerRead').classList.remove('ok'); $('#needle').style.transform = 'rotate(0deg)'; } return; }
    if (this.recent.length < 3) return;
    const m = median(this.recent), near = Math.round(m), cents = (m - near) * 100;
    const shown = near - this.readAs, name = FLAT_NAMES[mod(shown, 12)];
    note.innerHTML = `${name}<sub>${Math.floor(shown / 12) - 1}</sub>`;
    $('#needle').style.transform = `rotate(${Math.max(-50, Math.min(50, cents)) * 1.2}deg)`;
    const r = $('#tunerRead'), ok = Math.abs(cents) <= 6;
    r.classList.toggle('ok', ok);
    r.textContent = (ok ? 'In tune' : Math.round(Math.abs(cents)) + ' cents ' + (cents < 0 ? 'flat' : 'sharp')) + ', ' + midiToFreq(m, Sound.a4).toFixed(1) + ' Hz';
  },
};

/* ---------- metronome ---------- */
const Metro = {
  bpm: 96, beats: 4, on: false, timer: null, next: 0, i: 0, queue: [], lit: -1, taps: [], audible: true,
  html() {
    return `<div class="card stack">
      <div class="metro-bpm"><span id="metroBpm">${this.bpm}</span><small>beats a minute</small></div>
      <div class="beat-dots" id="beatDots">${Array.from({ length: this.beats }, () => '<i></i>').join('')}</div>
      <input type="range" id="metroSlide" min="40" max="220" step="1" value="${this.bpm}" aria-label="Tempo">
      <div class="row between"><button type="button" class="btn small" id="metroTap">Tap the tempo</button>
        <label class="field" for="metroBeats"><span>Beats in a bar</span><select id="metroBeats">${[2, 3, 4, 5, 6, 7].map(n => `<option ${n === this.beats ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <button type="button" class="btn primary" id="metroGo">${this.on ? 'Stop' : 'Start'}</button>
    </div>`;
  },
  start() {
    Sound.ensure(); this.stop(true); this.on = true; this.i = 0; this.next = Sound.ctx.currentTime + 0.08; this.queue = [];
    this.timer = setInterval(() => this.sched(), 25); this.sched(); this.sync();
  },
  sched() {
    const ctx = Sound.ctx;
    while (this.next < ctx.currentTime + 0.15) {
      if (this.audible) Sound.click(this.next, this.i % this.beats === 0, 1);
      this.queue.push({ t: this.next, b: this.i % this.beats }); this.i++; this.next += 60 / this.bpm;
    }
  },
  stop(quiet) { clearInterval(this.timer); this.timer = null; this.on = false; this.queue = []; this.lit = -1; if (!quiet) this.sync(); },
  sync() { const b = $('#metroGo'); if (b) b.textContent = this.on ? 'Stop' : 'Start'; const n = $('#metroBpm'); if (n) n.textContent = this.bpm; const s = $('#metroSlide'); if (s) s.value = this.bpm; if (S.pdfMode) { setPlayIcon(this.on); updateTempoUI(); } },
  paint() {
    if (!this.on || !Sound.ctx) { if (this.lit !== -1) { this.lit = -1; $$('#beatDots i').forEach(d => d.classList.remove('on')); } return; }
    const now = Sound.ctx.currentTime; let cur = -1;
    while (this.queue.length && this.queue[0].t <= now) cur = this.queue.shift().b;
    if (cur >= 0 && cur !== this.lit) { this.lit = cur; $$('#beatDots i').forEach((d, i) => d.classList.toggle('on', i === cur)); }
  },
  tap() {
    const t = performance.now(); this.taps = this.taps.filter(x => t - x < 2500); this.taps.push(t);
    if (this.taps.length >= 2) { const d = (this.taps[this.taps.length - 1] - this.taps[0]) / (this.taps.length - 1); this.bpm = Math.max(40, Math.min(220, Math.round(60000 / d))); this.sync(); }
  },
};

/* ---------- PDF pieces: pages, click and recorder ---------- */
async function openPdf(entry) {
  showNotice(entry.scan ? '<b>This PDF is a scan, so there are no notes inside it to read.</b> First Chair shows the pages, and the metronome, tuner and recorder work here. Parts that play back and get marked need a PDF saved from a notation program, or a MusicXML or MIDI file.' : '<b>First Chair could not find music it can read in this PDF, so it shows the pages.</b> The metronome, tuner and recorder work here.');
  try { await loadScript(CDN.pdf); } catch (e) { throw new Error('The PDF reader could not be downloaded. Check the internet connection.'); }
  pdfjsLib.GlobalWorkerOptions.workerSrc = CDN.pdfWorker;
  const pdf = await pdfjsLib.getDocument({ data: entry.data.slice(0) }).promise, host = $('#pdfHost');
  for (let p = 1; p <= Math.min(pdf.numPages, 40); p++) {
    const page = await pdf.getPage(p), vp = page.getViewport({ scale: 2 }), cv = document.createElement('canvas');
    cv.width = vp.width; cv.height = vp.height; host.appendChild(cv);
    await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
  }
}
async function togglePdfPlay() {
  if (Metro.on) {
    Metro.stop();
    const rec = await Mic.stopRecording(); if (rec) { if (S.recUrl) URL.revokeObjectURL(S.recUrl); S.recUrl = URL.createObjectURL(rec.blob); S.recExt = rec.ext; openDrawer('results', true); }
    return;
  }
  if (S.mark) { try { Mic.source = 'mic'; await Mic.start(S.settings.speakers); S.micTake = true; Mic.startRecording(); } catch (e) { micProblem(e); } }
  Metro.audible = S.settings.click; Metro.start();
}

/* ---------- measuring the speaker-to-microphone delay ---------- */
async function calibrate() {
  const read = $('#calRead');
  try { Mic.source = 'mic'; await Mic.start(false); } catch (e) { read.textContent = 'Microphone not available'; return; }
  if (S.tr && S.tr.playing) S.tr.pause();
  read.textContent = 'Listening for 8 clicks…';
  const ctx = Sound.ctx, t0 = ctx.currentTime + 0.5, times = [];
  Mic.onsets = [];
  for (let i = 0; i < 8; i++) { const t = t0 + i * 0.45; times.push(t); Sound.click(t, true, 1); }
  await new Promise(r => setTimeout(r, 0.5e3 + 8 * 450 + 400));
  const delays = [];
  for (const t of times) { const o = Mic.onsets.find(x => x > t + 0.005 && x < t + 0.38); if (o != null) delays.push(o - t); }
  if (!S.micTake && S.drawer !== 'tuner') Mic.stop();
  if (delays.length < 5) { if ($('#calRead')) $('#calRead').textContent = 'Could not hear the clicks'; toast('The clicks did not reach the microphone. Use the device speakers with the volume up, in a quiet room. With headphones, use the nudge slider instead.', 7000); return; }
  S.settings.roundTrip = Math.round(median(delays) * 1000); Store.data.settings = S.settings; Store.save();
  if ($('#calRead')) $('#calRead').textContent = S.settings.roundTrip + ' ms measured';
}

/* ---------- wiring ---------- */
function route() {
  const id = decodeURIComponent((location.hash || '').slice(1));
  if (id === 'director') { if (S.view !== 'director') Desk.show(); return; }
  if (id.startsWith('join=')) { const code = id.slice(5); if (S.view !== 'library') { leavePiece(); setView('library'); } else { try { history.replaceState(null, '', '#library'); } catch (e) { } } Band.join(code).then(() => { const el = $('#bandShelf'); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }); return; }
  if (!id || id === 'library') { if (S.view !== 'library') { leavePiece(); setView('library'); renderLibrary(); } return; }
  const e = S.lib.find(x => x.id === id) || S.bandLib.find(x => x.id === id);
  if (e && (!S.entry || S.entry.id !== id || S.view !== 'practice')) openPiece(e);
}
function bind() {
  $('#pieceList').addEventListener('click', e => {
    const li = e.target.closest('.piece'); if (!li) return;
    const rm = e.target.closest('.remove'); if (rm) { removePiece(li.dataset.id, rm); return; }
    const entry = S.lib.find(x => x.id === li.dataset.id); if (entry) openPiece(entry);
  });
  $('#pieceList').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('piece')) { e.preventDefault(); e.target.click(); } });
  $('#libSearch').addEventListener('input', renderLibrary);
  $('#heroStart').addEventListener('click', () => openPiece(S.lib.find(e => e.id === Store.data.last) || S.lib.find(e => e.id === 'ode-to-joy') || S.lib[0]));
  const choose = () => $('#fileInput').click();
  $('#heroImport').addEventListener('click', choose); $('#dzChoose').addEventListener('click', choose);
  $('#fileInput').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) importFiles(f); });
  const dz = $('#dropzone');
  const overZone = on => { dz.classList.toggle('over', on && S.view === 'library'); const dd = $('#deskDrop'); if (dd) dd.classList.toggle('over', on && S.view === 'director'); };
  window.addEventListener('dragover', e => { e.preventDefault(); overZone(true); });
  window.addEventListener('dragleave', e => { if (!e.relatedTarget) overZone(false); });
  window.addEventListener('drop', e => { e.preventDefault(); overZone(false); const f = [...(e.dataTransfer ? e.dataTransfer.files : [])]; if (f.length && S.view === 'director') { Desk.drop(f); return; } if (f.length) { if (S.view !== 'library') { leavePiece(); setView('library'); } importFiles(f); } });

  const home = e => { if (e) e.preventDefault(); if (S.entry && S.entry.director && S.view === 'practice' && e && e.currentTarget.id === 'btnBack') { S.entry = null; Desk.show(); return; } leavePiece(); setView('library'); renderLibrary(); Band.render(); };
  Band.bind();
  $('#btnBack').addEventListener('click', home); $('#brand').addEventListener('click', home);
  window.addEventListener('hashchange', route);

  $('#partSelect').addEventListener('change', e => selectPart(S.doc.parts[+e.target.value]));
  $('#viewSeg').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !S.doc) return;
    if (S.tr.playing) S.tr.pause();
    S.show = b.dataset.view; $$('#viewSeg button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    Store.piece(S.entry.id).show = S.show; Store.save(); renderScore();
  });
  const zoom = d => { if (!S.doc) return; if (S.tr.playing) S.tr.pause(); S.zoom = Math.max(0.6, Math.min(1.7, +(S.zoom + d).toFixed(2))); renderScore(); };
  $('#zoomIn').addEventListener('click', () => zoom(0.1)); $('#zoomOut').addEventListener('click', () => zoom(-0.1));

  $$('.tool').forEach(b => b.addEventListener('click', () => openDrawer(b.dataset.tool)));
  $('#drawerClose').addEventListener('click', closeDrawer);

  $('#btnPlay').addEventListener('click', togglePlay);
  $('#btnRestart').addEventListener('click', () => { if (!S.tr) return; const was = S.tr.playing; S.tr.seek(S.tr.range()[0]); if (was) togglePlay(); });
  $('#btnMark').addEventListener('click', () => { if (S.tr && S.tr.playing) S.tr.pause(); setMark(!S.mark); });
  const tempo = d => {
    if (S.pdfMode) { Metro.bpm = Math.max(40, Math.min(220, Metro.bpm + (d > 0 ? 4 : -4))); Metro.sync(); updateTempoUI(); return; }
    if (S.tr) S.tr.setRate(Math.round((S.tr.rate + d) * 20) / 20);
  };
  $('#tempoDown').addEventListener('click', () => tempo(-0.05)); $('#tempoUp').addEventListener('click', () => tempo(0.05));
  $('#tempoRead').addEventListener('click', () => { if (S.tr && !S.pdfMode) S.tr.setRate(1); });
  $('#chipLoop').addEventListener('click', () => {
    if (!S.tr) return;
    if (S.tr.loop) { setLoop(null); return; }
    const k = S.doc.occAt(S.tr.now()).k; setLoop(k, Math.min(S.doc.occ.length - 1, k + 3));
    toast('Looping four bars. Drag across the bar numbers to choose different ones.');
  });
  const flip = (sel, get, set) => $(sel).addEventListener('click', () => { const v = !get(); set(v); $(sel).setAttribute('aria-pressed', String(v)); });
  flip('#chipCount', () => S.settings.countIn, v => { S.settings.countIn = v; if (S.tr) S.tr.opts.countIn = v; Store.data.settings = S.settings; Store.save(); });
  flip('#chipClick', () => S.settings.click, v => { S.settings.click = v; if (S.tr) S.tr.opts.click = v; Metro.audible = v; Store.data.settings = S.settings; Store.save(); });
  flip('#chipMine', () => S.mine, v => { S.mine = v; applyMix(); if (v && S.mark && !S.settings.speakers) toast('Your part will play too. Use headphones, or the microphone will mark the speaker instead of you.', 5000); });
  flip('#chipBacking', () => S.backing, v => { S.backing = v; applyMix(); });

  bindStrip();
  $('#osmdHost').addEventListener('click', e => {
    if (!S.doc) return;
    const g = e.target.closest && e.target.closest('g.vf-stavenote'), exp = g && S.noteMap.get(g);
    if (exp && S.marks.has(exp.idx)) { e.stopPropagation(); showNotePop(exp, S.marks.get(exp.idx), e); return; }
    hidePop();
    if (S.tr.playing) return;
    const r = $('#osmdHost').getBoundingClientRect(), t = S.doc.timeAtPoint(e.clientX - r.left, e.clientY - r.top);
    if (t != null) { if (S.tr.loop) { const k = S.doc.occAt(t + 0.001).k; if (k < S.tr.loop.a || k > S.tr.loop.b) setLoop(null); } S.tr.seek(t); }
  });
  document.addEventListener('click', e => { if (!e.target.closest('#notePop') && !e.target.closest('g.vf-stavenote')) hidePop(); });
  $('#scoreScroll').addEventListener('scroll', hidePop, { passive: true });

  // drawer controls (delegated)
  const body = $('#drawerBody');
  body.addEventListener('click', e => {
    const t = e.target.closest('button, a'); if (!t) return;
    if (t.dataset.loop) { const [a, b] = t.dataset.loop.split(',').map(Number); setLoop(a, b); S.tr.seek(S.doc.occ[a].t0); if (S.tr.rate > 0.75) S.tr.setRate(0.75); toast('Looping at 75%. Speed it back up once it is clean.'); }
    else if (t.id === 'copyResult') copyResult();
    else if (t.id === 'lbPlay') Replay.toggle();
    else if (t.dataset.act) { const i = +t.closest('.mix-row').dataset.i, m = S.mix[i]; m[t.dataset.act] = !m[t.dataset.act]; t.setAttribute('aria-pressed', String(m[t.dataset.act])); applyMix(); }
    else if (t.id === 'metroGo') { if (Metro.on) Metro.stop(); else { Metro.audible = true; Metro.start(); } }
    else if (t.id === 'metroTap') Metro.tap();
    else if (t.id === 'calibrate') calibrate();
    else if (t.id === 'tunerDrone') { const on = t.getAttribute('aria-pressed') !== 'true'; t.setAttribute('aria-pressed', String(on)); t.textContent = on ? 'Stop the note' : 'Sound it'; Sound.tone(Tuner.ref, on); }
  });
  body.addEventListener('input', e => {
    const t = e.target, s = S.settings; let save = true;
    if (t.id && t.id.startsWith('mixVol')) { S.mix[+t.id.slice(6)].vol = +t.value; applyMix(); save = false; }
    else if (t.id === 'clickVol') { S.clickVol = +t.value; applyMix(); save = false; }
    else if (t.id === 'lbSeek') { Replay.seek(+t.value); save = false; }
    else if (t.id === 'metroSlide') { Metro.bpm = +t.value; $('#metroBpm').textContent = Metro.bpm; updateTempoUI(); save = false; }
    else if (t.id === 'setOffset') { s.offsetMs = +t.value; $('#offRead').textContent = (s.offsetMs > 0 ? '+' : '') + s.offsetMs + ' ms'; }
    else save = false;
    if (save) { Store.data.settings = s; Store.save(); }
  });
  body.addEventListener('change', e => {
    const t = e.target, s = S.settings;
    if (t.id === 'setInput') { s.input = t.value; Mic.stop(); S.micTake = false; }
    else if (t.id === 'setStrict') s.strict = t.value;
    else if (t.id === 'setOct') s.octaves = t.checked;
    else if (t.id === 'setSpk') { s.speakers = t.checked; Mic.stop(); S.micTake = false; }
    else if (t.id === 'setRec') s.record = t.checked;
    else if (t.id === 'lbBand') { s.lbBand = t.checked; if (Replay.playing) { Replay.pause(); Replay.play(); } }
    else if (t.id === 'setAuto') { s.autoSpeed = +t.value; if (S.tr) S.tr.opts.autoSpeed = s.autoSpeed / 100; }
    else if (t.id === 'setA4') { s.a4 = Math.max(430, Math.min(450, +t.value || 440)); Sound.a4 = s.a4; }
    else if (t.id === 'setRepSigns') { S.settings.repeatSigns = t.checked; Store.save(); S.doc.repeatSigns = t.checked; S.doc.drawRepeats(); }
    else if (t.id === 'setSounds') { S.settings.sounds = t.checked; Store.save(); Sound.useSamples = t.checked; if (t.checked && S.doc) Sound.loadFor(S.doc.parts); }
    else if (t.id === 'setSwing') { if (S.tr.playing) S.tr.pause(); S.doc.setSwing(t.checked, []); Store.piece(S.entry.id).swing = t.checked; const pos = S.tr.pos; S.doc.buildTimeline(); S.expected = S.doc.expected(S.part.index); S.marks = new Map(); S.doc.computeLayout(); renderScore(); refreshStrip(); S.tr.seek(Math.min(pos, S.doc.duration - 0.01)); }
    else if (t.id === 'tunerAs') { Tuner.readAs = +t.value; return; }
    else if (t.id === 'tunerRef') { Tuner.ref = +t.value; const d = $('#tunerDrone'); if (d && d.getAttribute('aria-pressed') === 'true') Sound.tone(Tuner.ref, true); return; }
    else if (t.id === 'metroBeats') { Metro.beats = +t.value; $('#beatDots').innerHTML = Array.from({ length: Metro.beats }, () => '<i></i>').join(''); return; }
    else return;
    Store.data.settings = s; Store.save();
  });

  document.addEventListener('keydown', e => {
    if (S.view !== 'practice' || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'Escape') { hidePop(); }
    else if (!S.tr || S.pdfMode) return;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const k = S.doc.occAt(S.tr.now() + 0.001).k + (e.key === 'ArrowRight' ? 1 : (S.tr.now() - S.doc.occAt(S.tr.now()).t0 > 0.3 ? 0 : -1)); S.tr.seek(S.doc.occ[Math.max(0, Math.min(S.doc.occ.length - 1, k))].t0); }
    else if (e.key === 'l' || e.key === 'L') $('#chipLoop').click();
    else if (e.key === 'm' || e.key === 'M') $('#btnMark').click();
  });
  let rz = null;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (S.view === 'practice' && S.doc && !(S.tr && S.tr.playing)) renderScore(); }, 250); });
}
async function copyResult() {
  const r = S.lastResult; if (!r) return;
  const d = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const text = `First Chair result: ${S.entry.title}, ${S.part.name}. Score ${r.score}% at ${Math.round(r.rate * 100)}% tempo${r.partial ? ' (stopped early)' : ''}. Right notes ${r.pitchPct}%, on time ${r.rhythmPct}%. ${d}.`;
  try { await navigator.clipboard.writeText(text); toast('Result copied. Paste it wherever your teacher asked for it.'); } catch (e) { toast(text, 9000); }
}

async function init() {
  Store.load(); S.settings = Object.assign({ ...DEFAULTS }, Store.data.settings || {}); Sound.a4 = S.settings.a4;
  $$('i[data-i]').forEach(i => { i.innerHTML = icon(i.dataset.i); });
  $('#chipCount').setAttribute('aria-pressed', String(S.settings.countIn)); $('#chipClick').setAttribute('aria-pressed', String(S.settings.click));
  drawHero();
  S.lib = STARTER_PIECES.map(def => ({ id: def.id, kind: 'starter', title: def.title, composer: def.composer, level: def.level, blurb: def.blurb, def, partNames: def.parts.map(p => p.name) }));
  Band.sync(); renderLibrary(); Band.render(); bind(); requestAnimationFrame(frame);
  loadScript(CDN.osmd).catch(() => { });
  await DB.open();
  const mine = (await DB.all()).filter(e => e.kind !== 'cache').sort((a, b) => (b.added || 0) - (a.added || 0));
  if (mine.length) { S.lib = mine.concat(S.lib); renderLibrary(); }
  route(); loadHosted();
  if (Band.list().length) Band.refresh();
  Band.flush();
}
init();

/* ============================================================
   director.js — the director's desk: bands, band codes, dropping
   a chart in, matching its parts to the band, and the dashboard
   ============================================================ */
const LINEUPS = {
  stage: ['Alto Sax 1', 'Alto Sax 2', 'Tenor Sax 1', 'Tenor Sax 2', 'Baritone Sax', 'Trumpet 1', 'Trumpet 2', 'Trumpet 3', 'Trumpet 4', 'Trombone 1', 'Trombone 2', 'Trombone 3', 'Trombone 4', 'Guitar', 'Piano', 'Bass', 'Drums'],
  concert: ['Flute 1', 'Flute 2', 'Oboe', 'Bassoon', 'Clarinet 1', 'Clarinet 2', 'Clarinet 3', 'Bass Clarinet', 'Alto Sax 1', 'Alto Sax 2', 'Tenor Sax', 'Baritone Sax', 'Trumpet 1', 'Trumpet 2', 'Trumpet 3', 'Horn 1', 'Horn 2', 'Trombone 1', 'Trombone 2', 'Euphonium', 'Tuba', 'Percussion'],
  empty: [],
};
const TOKEN_KEY = 'firstchair.director';

// Read dropped files into one chart. A combined PDF, separate part PDFs, MusicXML and MIDI all work.
async function filesToChart(files, say) {
  const pdfItems = [], sources = [], problems = []; let title = '', composer = '';
  for (const f of files) {
    const ext = (f.name.split('.').pop() || '').toLowerCase(), base = f.name.replace(/\.[^.]+$/, '');
    try {
      if (ext === 'pdf') {
        say('Reading ' + f.name + '…');
        const conv = await readPdfScore(await f.arrayBuffer());
        if (conv.kind === 'ok') conv.items.forEach(it => { if (!it.name) it.name = conv.items.length === 1 ? base : 'Part on page ' + it.firstPage + (files.length > 1 ? ' of ' + base : ''); if (!it.meta.title) it.meta.title = base; pdfItems.push(it); });
        else problems.push(conv.kind === 'scan' ? f.name + ' is a scan (pictures of the pages), so the notes in it cannot be read. Use the PDF saved from the notation program, or a MusicXML file.' : f.name + ' has no music notation that could be read.');
      } else {
        let xml;
        if (ext === 'mid' || ext === 'midi') xml = modelToMusicXML(midiToModel(await f.arrayBuffer(), f.name));
        else if (ext === 'mxl') xml = await unzipMxl(await f.arrayBuffer());
        else if (ext === 'xml' || ext === 'musicxml') xml = await f.text();
        else throw new Error('only PDF, MusicXML (.musicxml, .xml, .mxl) and MIDI files can be read.');
        const meta = parseXmlMeta(xml);
        sources.push({ xml, partNames: meta.partNames.length ? meta.partNames : ['Part'], bars: (xml.split('</part>')[0].match(/<measure\b/g) || []).length, check: [], warnings: [], swing: false });
        title = title || meta.title || base; composer = composer || meta.composer || '';
      }
    } catch (e) { problems.push(f.name + ': ' + (e.message === 'offline' ? 'this file type needs an internet connection the first time.' : e.message)); }
  }
  let separate = false, counts = null;
  const src = (score, meta) => { const e = pdfEntry(score, meta, 'x'); title = title || e.title; composer = composer || e.composer; return { xml: e.xml, partNames: e.partNames, bars: score.report.bars, check: [...new Set(score.report.flags.map(x => x.bar))].sort((a, b) => a - b), warnings: score.report.warnings || [], swing: !!meta.swing, tempo: (score.report.tempos && score.report.tempos[0] && score.report.tempos[0].bpm) || meta.tempo || null }; };
  // A conductor's score dropped in with the separate parts would put every instrument in the band twice. The parts are the ones the
  // players read, so they are used and the score is left out.
  if (pdfItems.length > 2) {
    const scores = pdfItems.filter(it => it.score.parts.length >= 4), singles = pdfItems.filter(it => it.score.parts.length < 4);
    if (scores.length && singles.length >= 3) { for (const it of scores) { pdfItems.splice(pdfItems.indexOf(it), 1); problems.push((it.name || 'The score') + ' is a full score, so it was left out: the separate parts are used instead.'); } }
  }
  if (pdfItems.length === 1) { const it = pdfItems[0]; sources.push(src(it.score, Object.assign({}, it.meta, { partNames: it.score.parts.map((p, i) => it.meta.partNames[i] || (it.score.parts.length === 1 ? it.name : '')) }))); }
  else if (pdfItems.length) {
    const merged = PS.combine(pdfItems);
    if (merged.same) sources.push(src(merged.score, merged.meta));
    else { separate = true; counts = merged.counts; for (const it of pdfItems) sources.push(src(it.score, Object.assign({}, it.meta, { partNames: it.score.parts.map((p, k) => it.meta.partNames[k] || it.name || '') }))); }
  }
  return { title: title || 'Untitled', composer, note: '', sources, separate, counts, problems, swing: sources.some(x => x.swing), tempo: (sources.find(x => x.tempo) || {}).tempo || null };
}

const Desk = {
  token: null, status: null, data: null, bandId: null, tab: 'dashboard', pending: null, editing: null, newBand: false, reading: '', err: '', busy: false, loadedAt: 0, timer: null, bound: false,

  band() { return this.data && (this.data.bands.find(b => b.id === this.bandId && !b.archived) || this.data.bands.find(b => !b.archived)) || null; },
  async call(op, data) {
    try { return await Api.call(op, Object.assign({ token: this.token }, data || {})); }
    catch (e) { if (e.status === 401) { this.token = null; try { localStorage.removeItem(TOKEN_KEY); } catch (x) { } this.render(); } throw e; }
  },
  async show() {
    leavePiece(); setView('director'); try { history.replaceState(null, '', '#director'); } catch (e) { }
    if (!this.bound) { this.bind(); this.bound = true; }
    try { this.token = this.token || localStorage.getItem(TOKEN_KEY); } catch (e) { }
    this.render();
    if (!this.status) {
      try { const r = await fetch('api/fc', { cache: 'no-store' }); this.status = await r.json(); if (!this.status || !this.status.ok) throw 0; }
      catch (e) { this.status = { storage: 'off' }; }
    }
    if (this.status.setup && this.token) await this.load(true);
    this.render();
    clearInterval(this.timer);
    this.timer = setInterval(() => { if (S.view !== 'director') { clearInterval(this.timer); return; } if (this.token && this.data && this.tab === 'dashboard' && !Dash.sample && document.visibilityState === 'visible') this.load(true).then(() => this.renderBody()); }, 120000);
  },
  async load(quiet) {
    try { const j = await this.call('dir.get'); this.data = j; this.loadedAt = Date.now(); if (!this.band()) this.bandId = null; const b = this.band(); if (b) this.bandId = b.id; }
    catch (e) { if (!quiet) toast(e.message); }
  },
  openSongs: new Set(),
  keep(band) { // put a changed band back into what we hold
    if (!band) return; const i = this.data.bands.findIndex(b => b.id === band.id);
    if (i >= 0) this.data.bands[i] = band; else this.data.bands.push(band);
  },

  /* ---------- drawing ---------- */
  render() {
    const host = $('#director'); if (!host) return;
    const st = this.status, wrap = h => { host.innerHTML = `<div class="desk">${h}</div><div class="dash-tip" id="dashTip" hidden></div>`; };
    const gate = (title, body) => wrap(`<div class="gate"><h1>${title}</h1>${body}${this.err ? `<p class="join-err" role="alert">${esc(this.err)}</p>` : ''}</div>`);
    if (!st) return wrap('<div class="gate"><p class="muted">Opening the director’s desk…</p></div>');
    if (st.storage === 'off' && this.demo) { // a look at the dashboard in a copy with no band library behind it
      wrap(`<div class="desk-top"><h1>Director’s desk</h1><button type="button" class="link" data-act="demo-off">Close the sample</button></div><div class="band-head"><div><h2>Sample Stage Band</h2><p class="muted">17 parts, 3 charts</p></div><div class="code-wrap"><span class="code-label">Band code</span><div class="code-box">SAMPLE</div></div></div><div id="deskBody" class="dash"></div>`);
      const d = new Date(), today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      Dash.sample = true; Dash.render($('#deskBody'), { id: 'demo', name: 'Sample Stage Band', parts: [], charts: [] }, null, today); this.demoToday = today; return;
    }
    if (st.storage === 'off') return gate('Director’s desk', '<p>The band library is not switched on in this copy of First Chair. On the First Chair website this is where you add bands, drop charts in for each part and watch practice come in.</p><button type="button" class="btn primary" data-act="demo" style="justify-self:start">See the dashboard with sample data</button>');
    if (st.storage === 'none') return gate('Director’s desk', '<p>The band library has no storage connected yet, so charts cannot be saved. Once storage is connected on the hosting side, this page will ask you to set a passcode.</p>');
    if (!st.setup) return gate('Set your director passcode', `<p>This passcode opens the director’s desk: adding charts, band codes and the dashboard. Choose one only you know, at least 8 characters. Students never need it.</p>
      <form class="gate-form" data-form="setup"><label>Passcode<input type="password" name="p1" autocomplete="new-password" minlength="8" required></label><label>Passcode again<input type="password" name="p2" autocomplete="new-password" minlength="8" required></label><button type="submit" class="btn primary"${this.busy ? ' disabled' : ''}>Set passcode</button></form>`);
    if (!this.token) return gate('Director’s desk', `<p>Enter your director passcode.</p><form class="gate-form" data-form="login"><label>Passcode<input type="password" name="p1" autocomplete="current-password" required></label><button type="submit" class="btn primary"${this.busy ? ' disabled' : ''}>Open the desk</button></form>`);
    if (!this.data) return wrap('<div class="gate"><p class="muted">Loading your bands…</p></div>');

    const live = this.data.bands.filter(b => !b.archived), gone = this.data.bands.filter(b => b.archived), band = this.band();
    const newForm = `<form class="new-band" data-form="newband"><label>Band name<input name="name" maxlength="60" required placeholder="Senior Stage Band"></label><label>Start with<select name="lineup"><option value="stage">A stage band line-up</option><option value="concert">A concert band line-up</option><option value="empty">No parts (they come from the first chart)</option></select></label><button type="submit" class="btn primary"${this.busy ? ' disabled' : ''}>Make the band</button>${live.length ? '<button type="button" class="link" data-act="newband-cancel">Cancel</button>' : ''}</form>`;
    const u = this.data.usage;
    wrap(`<div class="desk-top"><h1>Director’s desk</h1><button type="button" class="link" data-act="signout">Sign out</button></div>
      <div class="band-tabs">${live.map(b => `<button type="button" class="chip" data-band="${esc(b.id)}" aria-pressed="${band && b.id === band.id && !this.newBand}">${esc(b.name)}</button>`).join('')}<button type="button" class="chip add" data-act="newband" aria-pressed="${this.newBand || !live.length}">New band</button></div>
      ${this.newBand || !live.length ? `<div class="card-plain">${live.length ? '' : '<p>Make your first band. Each band gets its own code for students and its own charts.</p>'}${newForm}</div>` : ''}
      ${band && !this.newBand ? `<div class="band-head"><div><h2>${esc(band.name)}</h2><p class="muted">${band.parts.length} ${band.parts.length === 1 ? 'part' : 'parts'}, ${(() => { const lc = band.charts.filter(c => !c.archived), ns = groupSongs(lc).length; return ns === lc.length ? lc.length + (lc.length === 1 ? ' chart' : ' charts') : ns + (ns === 1 ? ' song' : ' songs') + ' in ' + lc.length + ' charts'; })()}</p></div>
        <div class="code-wrap"><span class="code-label">Band code</span><div class="code-box" aria-label="Band code ${esc(band.code.split('').join(' '))}">${esc(band.code)}</div><button type="button" class="btn small" data-act="copylink">Copy student link</button></div></div>
        <div class="seg desk-seg" role="group" aria-label="Section of the desk">${[['dashboard', 'Dashboard'], ['charts', 'Charts'], ['parts', 'Parts and settings']].map(([k, l]) => `<button type="button" data-tab="${k}" aria-pressed="${this.tab === k}">${l}</button>`).join('')}</div>
        <div id="deskBody"></div>` : ''}
      ${gone.length ? `<details class="archived"><summary>${gone.length} archived ${gone.length === 1 ? 'band' : 'bands'}</summary>${gone.map(b => `<div class="arch-row"><span>${esc(b.name)}</span><button type="button" class="btn small" data-act="band-restore" data-id="${esc(b.id)}">Restore</button><button type="button" class="btn small danger" data-act="band-delete" data-id="${esc(b.id)}">Delete for good</button></div>`).join('')}</details>` : ''}
      <p class="fine desk-fine">Results saved this month: ${u.writes} of the ${u.cap.toLocaleString()} the free storage allows. If that runs out, charts keep working and results pause until next month. No student names are stored anywhere.</p>
      <input type="file" id="deskFile" hidden multiple accept=".musicxml,.xml,.mxl,.mid,.midi,.pdf,application/pdf,audio/midi">`);
    if (band && !this.newBand) this.renderBody();
  },
  renderBody() {
    if (this.demo && this.status && this.status.storage === 'off') { this.render(); return; }
    const host = $('#deskBody'), band = this.band(); if (!host || !band) return;
    if (this.tab === 'dashboard') { host.className = 'dash'; Dash.render(host, band, this.data.results[band.id], this.data.today); const up = $('#dashUpdated'); if (up) up.textContent = 'Updated ' + new Date(this.loadedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); return; }
    host.className = '';
    if (this.tab === 'charts') host.innerHTML = this.chartsHtml(band); else host.innerHTML = this.partsHtml(band);
  },
  mapTable(rows, opts) {
    const sounds = opts.some(o => o.tr != null);
    return `<table class="map${sounds ? ' wide' : ''}"><thead><tr><th>Band part</th><th>Plays this part from the chart</th>${sounds ? '<th>Sounds</th>' : ''}</tr></thead><tbody>${rows.map((r, i) => { const o = r.sel !== '' ? opts[+r.sel] : null; return `<tr><td><i class="sw sec-${sectionOf(r.name)}"></i>${esc(r.name)}${r.isNew ? ' <span class="level yours">new part</span>' : ''}</td><td><select data-row="${i}" aria-label="Chart part for ${esc(r.name)}"><option value="">Not in this chart</option>${opts.map((q, k) => `<option value="${k}"${String(r.sel) === String(k) ? ' selected' : ''}>${esc(q.label)}</option>`).join('')}</select></td>${sounds ? `<td>${o ? `<select data-tr="${r.sel}" aria-label="How ${esc(o.label)} sounds">${TRANSPOSE_CHOICES.map(([v, l]) => `<option value="${v}"${v === o.tr ? ' selected' : ''}>${esc(l)}</option>`).join('')}${TRANSPOSE_CHOICES.some(([v]) => v === o.tr) ? '' : `<option value="${o.tr}" selected>${o.tr > 0 ? '+' : ''}${o.tr} semitones</option>`}</select>` : ''}</td>` : ''}</tr>`; }).join('')}</tbody></table>`;
  },
  chartsHtml(band) {
    const p = this.pending, res = this.data.results[band.id] || { charts: {} };
    let review = '';
    if (this.reading) review = `<div class="review"><p><span class="spin"></span> ${esc(this.reading)}</p></div>`;
    else if (p) {
      const checks = [...new Set(p.sources.flatMap(s => s.check))], bars = Math.max(0, ...p.sources.map(s => s.bars)), unused = p.opts.filter((o, k) => !p.rows.some(r => String(r.sel) === String(k)));
      review = `<div class="review">${p.problems.map(x => `<p class="join-err">${esc(x)}</p>`).join('')}
        ${p.sources.length ? `<h3>Check the parts, then publish</h3>
        <div class="review-fields"><label>Title<input data-pend="title" value="${esc(p.title)}" maxlength="120"></label><label>Note to students (optional)<input data-pend="note" value="${esc(p.note)}" maxlength="400" placeholder="Bars 17 to 32 at 80% by Wednesday"></label></div>
        <p class="read-line">Read ${p.opts.length} ${p.opts.length === 1 ? 'part' : 'parts'}, ${bars} bars. ${checks.length ? `<b>${checks.length} ${checks.length === 1 ? 'bar does' : 'bars do'} not add up to the time signature</b> (${checks.slice(0, 14).join(', ')}${checks.length > 14 ? '…' : ''}), so compare ${checks.length === 1 ? 'it' : 'them'} with the printed part after publishing.` : 'Every bar adds up to the time signature.'}</p>
        ${[...new Set(p.sources.flatMap(x => x.warnings || []))].map(w => `<p class="read-line warn">${esc(w)}</p>`).join('')}
        <p class="read-line tempo-line"><span class="tempo-field">Tempo ${tempoPicker('pend', p.tempoUnitSet || p.tempoUnit || 'quarter')} <span class="eq" aria-hidden="true">=</span> <input type="number" inputmode="numeric" data-pend="tempoSet" min="30" max="320" step="1" value="${esc(p.tempoSet != null ? p.tempoSet : (p.tempo || ''))}" placeholder="120" aria-label="Tempo, beats a minute"></span> <span class="muted tempo-read">${p.tempo ? `Read from the chart as ${noteIcon(p.tempoUnit || 'quarter')} = ${p.tempo}. Change the note or the number if that is wrong.` : `No tempo mark was found. Choose the note and type the number, or it plays at ${noteIcon('quarter')} = 120.`}</span> </p>
        ${swingEditor('pend', p.swing, p.swingAt, p.swingRead && p.swingRead.length ? 'The changes listed were read from words printed in the chart.' : '')}
        ${p.separate ? `<p class="read-line"><b>The parts have different numbers of bars</b> (${p.counts.join(', ')}), so they cannot be lined up as one chart. Each part will be published on its own, without the rest of the band behind it. A part with a different count from the others has probably been misread.</p>` : ''}
        ${this.mapTable(p.rows, p.opts)}
        ${unused.length ? `<p class="read-line">Not given to anyone yet: ${esc(unused.map(o => o.label).join(', '))}.</p>` : ''}
        <div class="review-acts"><button type="button" class="btn primary" data-act="publish"${this.busy ? ' disabled' : ''}>${this.busy ? 'Publishing…' : 'Publish to ' + esc(band.name)}</button><button type="button" class="btn" data-act="discard">Discard</button></div>` : '<div class="review-acts"><button type="button" class="btn" data-act="discard">Close</button></div>'}</div>`;
    }
    const fmtDay = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    const statOf = cs => { // what has come back for these charts, by part
      const keys = new Set(), bs = [];
      for (const c of cs) { const cr = res.charts[c.id]; if (!cr) continue; for (const k in cr.parts) { keys.add(k); if (cr.parts[k].best != null) bs.push(cr.parts[k].best); } }
      const n = keys.size, avg = bs.length ? Math.round(bs.reduce((a, b) => a + b, 0) / bs.length) : null;
      return n ? `${n} ${n === 1 ? 'part has' : 'parts have'} played it${avg != null ? ', average best full run ' + avg + '%' : ''}` : 'Nobody has played it yet';
    };
    const checkOf = c => (c.check && c.check.length ? `${c.check.length} ${c.check.length === 1 ? 'bar' : 'bars'} to check against the print (${c.check.slice(0, 8).join(', ')}${c.check.length > 8 ? '…' : ''})` : '');
    const givenTo = c => sortParts(band.parts.filter(q => c.map && c.map[q.key] != null)).map(q => q.name);
    const editOf = c => (this.editing === c.id ? `<div class="edit"><div class="review-fields"><label>Title<input data-edit="title" value="${esc(c.title)}" maxlength="120"></label><label>Note to students<input data-edit="note" value="${esc(c.note || '')}" maxlength="400"></label><div class="tempo-edit"><span class="lab">Tempo</span><span class="tempo-field">${tempoPicker('edit', c.tempoUnit || '')} <span class="eq" aria-hidden="true">=</span> <input type="number" inputmode="numeric" data-edit="tempo" min="30" max="320" step="1" value="${esc(c.tempo || '')}" placeholder="${c.tempo ? '' : 'as read'}" aria-label="Tempo, beats a minute"></span></div></div>${swingEditor('edit', !!c.swing, this.editSwing || [], this.editSwingNote || '')}${this.mapTable(this.editRows, c.partNames.map(n => ({ label: n })))}<div class="review-acts"><button type="button" class="btn primary" data-act="edit-save" data-id="${esc(c.id)}">Save</button><button type="button" class="btn" data-act="edit-cancel">Cancel</button><button type="button" class="btn danger" data-act="clear" data-id="${esc(c.id)}">Clear this chart’s results</button></div></div>` : '');
    const acts = c => `<button type="button" class="btn small" data-act="open" data-id="${esc(c.id)}">Open</button><button type="button" class="btn small" data-act="edit" data-id="${esc(c.id)}">Edit</button><button type="button" class="btn small" data-act="archive" data-id="${esc(c.id)}">Archive</button>`;
    const order = sortParts(band.parts).map(q => q.key), rank = c => { if ((c.partNames || []).length > 1) return -1; const ix = Object.keys(c.map || {}).map(k => order.indexOf(k)).filter(i => i >= 0); return ix.length ? Math.min(...ix) : 999; }; // whole-band charts first, then score order
    const song = g => {
      const cs = g.charts.slice().sort((x, y) => rank(x) - rank(y)), one = cs.length === 1, c0 = cs[0], key = band.id + ':' + g.key, open = this.openSongs.has(key) || cs.some(c => c.id === this.editing), sid = 'song-' + g.key.replace(/[^a-z0-9]+/g, '-');
      const have = new Set(cs.flatMap(c => Object.keys(c.map || {}))).size;
      const meta = [g.composer, one ? '' : cs.length + ' charts, one for each part', 'added ' + fmtDay(Math.max(...cs.map(c => c.added || 0))), have + ' of ' + band.parts.length + ' parts have it'].filter(Boolean).join(' · ');
      let inside;
      if (one) {
        const to = givenTo(c0), not = sortParts(band.parts.filter(q => !(c0.map && c0.map[q.key] != null))).map(q => q.name), chk = checkOf(c0);
        inside = `<div class="song-detail">${c0.note ? `<p><b>Note to students:</b> ${esc(c0.note)}</p>` : ''}<p><b>Parts with this chart:</b> ${to.length ? esc(to.join(', ')) : 'none yet'}</p>${not.length && to.length ? `<p><b>Not in this chart:</b> ${esc(not.join(', '))}</p>` : ''}<p>${[c0.bars ? c0.bars + ' bars' : '', c0.tempo ? noteIcon(c0.tempoUnit || 'quarter') + ' = ' + c0.tempo : '', (c0.swing ? 'swung' : 'straight') + (c0.swingAt && c0.swingAt.length ? ', then ' + c0.swingAt.map(r => (r[1] ? 'swung' : 'straight') + ' from bar ' + r[0]).join(', ') : ''), chk].filter(Boolean).join(' · ')}</p>${editOf(c0)}</div>`;
      } else {
        inside = `<ul class="song-charts">${cs.map(c => { const to = givenTo(c), chk = checkOf(c), lab = chartLabelIn(c, g.title); return `<li class="chart-row sub"><div class="chart-main"><div class="sub-name">${esc(lab)}</div><div class="chart-stat">${[to.length ? (to.join(', ') === lab ? '' : 'For ' + esc(to.join(', '))) : 'Not given to any part', statOf([c]), chk, c.note ? 'Note: ' + esc(c.note) : '', 'added ' + fmtDay(c.added)].filter(Boolean).join(' · ')}</div></div><div class="chart-acts">${acts(c)}</div>${editOf(c)}</li>`; }).join('')}</ul>`;
      }
      return `<li class="song${open ? ' open' : ''}"><div class="song-head"><button type="button" class="song-toggle" data-act="song" data-key="${esc(key)}" aria-expanded="${open}" aria-controls="${sid}"><i class="chev" aria-hidden="true"></i><span class="song-text"><span class="piece-name">${esc(g.title)}</span><span class="piece-meta">${esc(meta)}</span><span class="chart-stat">${statOf(cs)}</span></span></button>
        <div class="chart-acts">${one ? acts(c0) : `<button type="button" class="btn small" data-act="song-archive" data-ids="${esc(cs.map(c => c.id).join(','))}">Archive all ${cs.length}</button>`}</div></div>
        <div class="song-body" id="${sid}"${open ? '' : ' hidden'}>${open ? inside : ''}</div></li>`;
    };
    const live = groupSongs(band.charts.filter(c => !c.archived)), oldCharts = band.charts.filter(c => c.archived), old = groupSongs(oldCharts);
    const many = live.filter(g => g.charts.length > 1).length, allOpen = live.length && live.every(g => this.openSongs.has(band.id + ':' + g.key));
    const archRow = g => { const ids = esc(g.charts.map(c => c.id).join(',')), n = g.charts.length;
      return `<div class="arch-row"><span>${esc(g.title)}${n > 1 ? ` <small>${n} charts</small>` : ''}</span><button type="button" class="btn small" data-act="song-restore" data-ids="${ids}">Restore${n > 1 ? ' all' : ''}</button><button type="button" class="btn small danger" data-act="song-delete" data-ids="${ids}">Delete ${n > 1 ? 'all ' : ''}for good</button></div>${n > 1 ? `<details class="arch-more"><summary>Show the ${n} charts</summary>${g.charts.map(c => `<div class="arch-row"><span>${esc(chartLabelIn(c, g.title))}</span><button type="button" class="btn small" data-act="restore" data-id="${esc(c.id)}">Restore</button><button type="button" class="btn small danger" data-act="delete" data-id="${esc(c.id)}">Delete for good</button></div>`).join('')}</details>` : ''}`; };
    return `<div class="dropzone desk-drop" id="deskDrop"><div><h2>Drop a chart here</h2><p>One PDF with every part in it, the separate part PDFs together, or a MusicXML or MIDI file. Or <button type="button" class="link" data-act="choose">choose files</button>. First Chair reads the parts, matches them to ${esc(band.name)}, and each student sees their own.</p></div><p class="fine">PDFs need to be the ones saved from a notation program. Scans cannot be read.</p></div>
      ${review}
      ${live.length > 1 ? `<div class="song-bar"><span class="muted">${live.length} songs${many ? ', ' + band.charts.filter(c => !c.archived).length + ' charts' : ''}</span><button type="button" class="link" data-act="songs-all">${allOpen ? 'Close all' : 'Open all'}</button></div>` : ''}
      <ul class="pieces chart-list songs">${live.length ? live.map(song).join('') : '<li class="empty-row">No charts yet. Drop one in above.</li>'}</ul>
      ${old.length ? `<details class="archived"><summary>${oldCharts.length} archived ${oldCharts.length === 1 ? 'chart' : 'charts'}${old.length < oldCharts.length ? ' in ' + old.length + (old.length === 1 ? ' song' : ' songs') : ''}</summary>${old.map(archRow).join('')}</details>` : ''}`;
  },
  partsHtml(band) {
    const groups = SECTIONS.map(s => ({ s, parts: sortParts(band.parts).filter(p => sectionOf(p.name) === s.key) })).filter(g => g.parts.length);
    return `<section class="panel"><div class="panel-head"><h3>Parts</h3><span class="panel-sub">Students choose one of these when they join. New parts are also added when a chart brings them.</span></div>
      ${groups.map(g => `<div class="part-pick"><span class="sec-name"><i class="sw sec-${g.s.key}"></i>${esc(g.s.name)}</span><div>${g.parts.map(p => `<span class="chip static">${esc(p.name)}<button type="button" class="x" data-act="part-remove" data-key="${esc(p.key)}" aria-label="Remove ${esc(p.name)}">×</button></span>`).join('')}</div></div>`).join('') || '<p class="muted">No parts yet.</p>'}
      <form class="inline-form" data-form="addpart"><label>Add a part<input name="name" maxlength="40" placeholder="Trumpet 5" required></label><button type="submit" class="btn small">Add</button></form></section>
      <section class="panel"><div class="panel-head"><h3>Band settings</h3></div>
      <form class="inline-form" data-form="rename"><label>Band name<input name="name" maxlength="60" value="${esc(band.name)}" required></label><button type="submit" class="btn small">Save name</button></form>
      <div class="setting"><div><b>Make a new band code</b><p class="muted">The old code stops working for anyone who has not joined yet. Students already in the band will need the new one.</p></div><button type="button" class="btn small" data-act="newcode">New code</button></div>
      <div class="setting"><div><b>Archive this band</b><p class="muted">Hides the band and stops its code. You can restore it later.</p></div><button type="button" class="btn small" data-act="band-archive">Archive</button></div></section>`;
  },

  /* ---------- actions ---------- */
  startReview(band, chart) {
    const opts = chart.sources.flatMap((s, si) => { const trs = xmlTransposes(s.xml); return s.partNames.map((n, i) => ({ label: n || 'Part ' + (i + 1), src: si, idx: i, tr: trs[i] || 0, tr0: trs[i] || 0 })); });
    const am = autoMap(band.parts, opts.map(o => o.label));
    const rows = sortParts(band.parts.map(p => ({ key: p.key, name: p.name, isNew: false, sel: am.map[p.key] != null ? am.map[p.key] : '' })).concat(am.added.map(p => ({ key: p.key, name: p.name, isNew: true, sel: am.map[p.key] }))));
    // a part whose name was not on the page takes its transposition from the band part it is given to
    for (const r of rows) { const o = r.sel !== '' ? opts[+r.sel] : null; if (o && !o.tr) { const t = transposeForName(r.name); if (t) o.tr = t; } }
    { const x0 = chart.sources[0] && chart.sources[0].xml, t = x0 && xmlTempoMarks(x0)[0]; if (t) { chart.tempo = Math.round(t.printed); chart.tempoUnit = t.unit; } else { chart.tempo = null; chart.tempoUnit = null; } }
    { const x0 = chart.sources[0] && chart.sources[0].xml; if (x0 && !chart.swing && xmlSwingStart(x0) === true) chart.swing = true; chart.swingRead = x0 ? cleanSwingAt(xmlSwingMarks(x0), chart.swing) : []; chart.swingAt = chart.swingRead.slice(); }
    this.pending = Object.assign(chart, { opts, rows });
  },
  async drop(files) {
    const band = this.band(); if (!band || !this.token || this.reading) return;
    this.newBand = false; this.tab = 'charts'; this.pending = null; this.editing = null; this.reading = 'Reading the music…'; this.render();
    try { const chart = await filesToChart(files, m => { this.reading = m; const el = $('.review p'); if (el) el.lastChild.textContent = ' ' + m; }); this.reading = ''; this.startReview(band, chart); }
    catch (e) { this.reading = ''; console.error(e); toast('That could not be read: ' + e.message, 6000); }
    this.renderBody(); const r = $('.review'); if (r) r.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  },
  async publish() {
    const band = this.band(), p = this.pending; if (!band || !p || this.busy) return;
    { const sw = readSwingEditor($('.review')); if (sw) { p.swing = sw[0]; p.swingAt = sw[1]; } }
    const rows = p.rows.filter(r => !r.isNew || r.sel !== ''), parts = rows.map(r => ({ key: r.key, name: r.name }));
    this.busy = true; this.renderBody();
    try {
      let n = 0, last = null;
      const asked = Math.round(+p.tempoSet), tempo = p.tempoSet != null && p.tempoSet !== '' && asked >= 30 && asked <= 320 ? asked : (p.tempo || null);
      const unit = p.tempoUnitSet || p.tempoUnit || 'quarter';
      for (let si = 0; si < p.sources.length; si++) {
        const s = p.sources[si], map = {};
        for (const r of rows) { if (r.sel === '') continue; const o = p.opts[+r.sel]; if (o && o.src === si) map[r.key] = o.idx; }
        if (p.separate && !Object.keys(map).length) continue;
        const title = p.separate ? p.title + ' (' + s.partNames.filter(Boolean).join(', ') + ')' : p.title;
        const trs = p.opts.filter(o => o.src === si).sort((x, y) => x.idx - y.idx).map(o => (o.tr !== o.tr0 ? o.tr : null));
        let xml = trs.some(v => v != null) ? xmlSetTransposes(s.xml, trs) : s.xml;
        if (tempo && (tempo !== p.tempo || unit !== (p.tempoUnit || 'quarter'))) xml = xmlSetTempo(xml, tempo, unit);
        const j = await this.call('dir.chart', { bandId: band.id, parts: n === 0 ? parts : undefined, chart: { title, composer: p.composer, note: p.note, partNames: s.partNames, map, bars: s.bars, check: s.check, swing: !!p.swing, swingAt: p.swingAt || [], tempo: tempo || 0, tempoUnit: tempo ? unit : '' }, gz: toBase64(await gzip(xml)) });
        last = j.band; n++;
      }
      this.keep(last); this.pending = null;
      toast(n ? 'Published. Students on those parts will see it the next time they open First Chair.' : 'Nothing was published: no band part was given a part from the chart.', 6000);
    } catch (e) { toast(e.message, 6000); }
    this.busy = false; this.render();
  },
  async chartChange(id, change, extra) {
    const band = this.band();
    try { const j = await this.call('dir.chart', Object.assign({ bandId: band.id, chart: Object.assign({ id }, change) }, extra || {})); this.keep(j.band); } catch (e) { toast(e.message, 6000); }
    this.render();
  },
  syncSwing() { // keep what the director has set for a chart being published, so a redraw of the review does not lose it
    const sw = this.pending && readSwingEditor($('.review')); if (sw) { this.pending.swing = sw[0]; this.pending.swingAt = sw[1]; }
  },
  async songChange(ids, change, extra) { // every chart of one song in a single save
    const band = this.band(); this.busy = true;
    try { const j = await this.call('dir.chart', Object.assign({ bandId: band.id, ids, chart: change || {} }, extra || {})); this.keep(j.band); } catch (e) { toast(e.message, 6000); }
    this.busy = false; this.render();
  },
  async bandChange(band, body, after) {
    this.busy = true;
    try { const j = await this.call('dir.band', Object.assign({ band }, body || {})); if (j.band) this.keep(j.band); else this.data.bands = this.data.bands.filter(b => b.id !== band.id); if (after) after(j.band); } catch (e) { toast(e.message, 6000); }
    this.busy = false; this.render();
  },
  armed(btn, label) { // destructive buttons take two presses
    if (btn.dataset.armed === '1') return true;
    btn.dataset.armed = '1'; const was = btn.textContent; btn.textContent = label || 'Press again to confirm'; setTimeout(() => { if (btn.isConnected) { btn.dataset.armed = ''; btn.textContent = was; } }, 3500); return false;
  },
  bind() {
    const host = $('#director');
    Dash.bindTips(host);
    host.addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target, kind = f.dataset.form, v = n => (f.elements[n] ? f.elements[n].value : '');
      if (kind === 'setup' || kind === 'login') {
        if (kind === 'setup' && v('p1') !== v('p2')) { this.err = 'The two passcodes are different.'; this.render(); return; }
        this.busy = true; this.err = ''; this.render();
        try { const j = await Api.call(kind, { pass: v('p1') }); this.token = j.token; try { localStorage.setItem(TOKEN_KEY, j.token); } catch (x) { } this.status.setup = true; await this.load(); }
        catch (x) { this.err = x.message; if (x.status === 409) this.status.setup = true; }
        this.busy = false; this.render();
      } else if (kind === 'newband') {
        const parts = LINEUPS[v('lineup')].map(n => ({ key: partSlug(n), name: n }));
        await this.bandChange({ name: v('name'), parts }, null, b => { this.bandId = b.id; this.newBand = false; this.tab = 'charts'; });
      } else if (kind === 'addpart') { const b = this.band(), name = v('name').trim(); if (!name) return; let key = partSlug(name); while (b.parts.some(p => p.key === key)) key += 'x'; await this.bandChange({ id: b.id, parts: b.parts.concat([{ key, name }]) }); }
      else if (kind === 'rename') { const b = this.band(); await this.bandChange({ id: b.id, name: v('name') }); }
    });
    host.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'deskFile') { const f = [...t.files]; t.value = ''; if (f.length) this.drop(f); }
      else if (t.dataset.dash === 'chart') { Dash.chart = t.value; this.renderBody(); }
      else if (t.dataset.tr != null && this.pending) { const o = this.pending.opts[+t.dataset.tr]; if (o) o.tr = +t.value; this.renderBody(); }
      if (t.closest('.swing-edit[data-swing="pend"]')) { this.syncSwing(); return; }
      else if (t.dataset.pendCheck && this.pending) this.pending[t.dataset.pendCheck] = t.checked;
      else if (t.dataset.row != null) { const rows = this.editing ? this.editRows : this.pending && this.pending.rows; if (rows) { const r = rows[+t.dataset.row]; r.sel = t.value; if (!this.editing && r.sel !== '') { const o = this.pending.opts[+r.sel]; if (o && !o.tr && !o.tr0) o.tr = transposeForName(r.name); } } if (!this.editing) this.renderBody(); }
    });
    host.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.pend && this.pending) this.pending[t.dataset.pend] = t.value;
      else if (t.dataset.edit) (this.editVals || (this.editVals = {}))[t.dataset.edit] = t.value;
    });
    host.addEventListener('click', async e => {
      const t = e.target.closest('button'); if (!t) return;
      const band = this.band(), act = t.dataset.act, id = t.dataset.id;
      if (t.dataset.band) { this.bandId = t.dataset.band; this.newBand = false; this.pending = null; this.editing = null; Dash.chart = null; this.render(); }
      else if (t.dataset.tab) { this.tab = t.dataset.tab; this.editing = null; this.render(); if (this.tab === 'dashboard' && Date.now() - this.loadedAt > 5000) { await this.load(true); this.renderBody(); } }
      else if (t.dataset.dash === 'range') { Dash.range = +t.dataset.n; this.renderBody(); }
      else if (act === 'demo') { this.demo = true; Dash.grown = false; this.render(); }
      else if (act === 'demo-off') { this.demo = false; Dash.sample = false; this.render(); }
      else if (this.demo && t.dataset.dash === 'sample') { this.demo = false; Dash.sample = false; this.render(); }
      else if (this.demo && t.dataset.dash === 'refresh') { }
      else if (t.dataset.dash === 'sample') { Dash.sample = !Dash.sample; Dash.chart = null; Dash.grown = false; this.renderBody(); }
      else if (t.dataset.dash === 'refresh') { await this.load(); this.renderBody(); }
      else if (act === 'signout') { this.token = null; this.data = null; try { localStorage.removeItem(TOKEN_KEY); } catch (x) { } this.render(); }
      else if (act === 'newband') { this.newBand = true; this.render(); const i = $('.new-band input'); if (i) i.focus(); }
      else if (act === 'newband-cancel') { this.newBand = false; this.render(); }
      else if (act === 'copylink') { const url = location.origin + location.pathname + '#join=' + band.code; try { await navigator.clipboard.writeText(url); toast('Student link copied. Post it in Canvas, or just give students the code.'); } catch (x) { toast(url, 9000); } }
      else if (act === 'choose') $('#deskFile').click();
      else if (act === 'publish') this.publish();
      else if (act === 'discard') { this.pending = null; this.renderBody(); }
      else if (act === 'open') { const c = band.charts.find(x => x.id === id); if (c) openPiece({ id: 'dc-' + c.id, kind: 'band', director: true, title: c.title, composer: c.composer || '', bandId: band.id, chartId: c.id, xmlIndex: null, partNames: c.partNames, def: { swing: !!c.swing, swingAt: c.swingAt } }); }
      else if (act === 'edit') { const c = band.charts.find(x => x.id === id); this.openSongs.add(band.id + ':' + songKeyOf(c));
        this.editSwing = c.swingAt || []; this.editSwingNote = '';
        if (c.swingAt == null) { try { this.editSwing = cleanSwingAt(xmlSwingMarks(await Api.chart({ token: this.token, bandId: band.id, id })), !!c.swing); if (this.editSwing.length) this.editSwingNote = 'The changes listed were read from words printed in the chart.'; } catch (x) { this.editSwing = []; } }
        this.editing = id; this.editVals = {}; this.editRows = sortParts(band.parts.map(p => ({ key: p.key, name: p.name, sel: c.map && c.map[p.key] != null ? c.map[p.key] : '' }))); this.renderBody(); }
      else if (act === 'edit-cancel') { this.editing = null; this.renderBody(); }
      else if (act === 'edit-save') {
        const map = {}; for (const r of this.editRows) if (r.sel !== '') map[r.key] = +r.sel;
        const vals = Object.assign({}, this.editVals || {}), c = band.charts.find(x => x.id === id), typed = vals.tempo != null && vals.tempo !== '', want = Math.round(+vals.tempo), unitWant = vals.tempoUnit || null; delete vals.tempo; delete vals.tempoUnit;
        { const sw = readSwingEditor(t.closest('.edit')); if (sw) { vals.swing = sw[0]; vals.swingAt = sw[1]; } }
        let extra = null, said = 'Saved.';
        if (typed && !(want >= 30 && want <= 320)) { toast('Tempo needs to be between 30 and 320.', 5000); return; }
        if (c && ((typed && want !== c.tempo) || (unitWant && unitWant !== c.tempoUnit))) { // the tempo lives in the music, so the chart is saved again with the new mark
          try {
            const old = await Api.chart({ token: this.token, bandId: band.id, id }), num = typed ? want : (c.tempo || xmlTempo(old) || 120), unit = unitWant || c.tempoUnit || xmlTempoUnit(old) || 'quarter';
            extra = { gz: toBase64(await gzip(xmlSetTempo(old, num, unit))) }; Object.assign(vals, { tempo: num, tempoUnit: unit, partNames: c.partNames, bars: c.bars, check: c.check });
            said = 'Saved. The chart now starts at ' + TEMPO_UNITS[unit][3] + ' = ' + num + '.';
          } catch (x) { toast('The tempo could not be changed: ' + x.message, 6000); return; }
        }
        this.editing = null; await this.chartChange(id, Object.assign({ map }, vals), extra); toast(said, 5000);
      }
      else if (act === 'clear') { if (!this.armed(t, 'Press again to clear the results')) return; try { await this.call('dir.clear', { bandId: band.id, id }); await this.load(); toast('Results cleared for that chart.'); } catch (x) { toast(x.message); } this.editing = null; this.render(); }
      else if (act === 'song') { const k = t.dataset.key; if (this.openSongs.has(k)) { this.openSongs.delete(k); if (this.editing) this.editing = null; } else this.openSongs.add(k); this.renderBody(); const b = [...host.querySelectorAll('.song-toggle')].find(x => x.dataset.key === k); if (b) b.focus(); }
      else if (act === 'songs-all') { const keys = groupSongs(band.charts.filter(c => !c.archived)).map(g => band.id + ':' + g.key); if (keys.every(k => this.openSongs.has(k))) { keys.forEach(k => this.openSongs.delete(k)); this.editing = null; } else keys.forEach(k => this.openSongs.add(k)); this.renderBody(); }
      else if (act === 'song-archive') { if (this.armed(t, 'Press again to archive them all')) { await this.songChange(t.dataset.ids.split(','), { archived: true }); toast('Archived. They are under the archived charts at the bottom if you need them back.', 6000); } }
      else if (act === 'song-restore') await this.songChange(t.dataset.ids.split(','), { archived: false });
      else if (act === 'song-delete') { if (this.armed(t, 'Press again to delete for good')) await this.songChange(t.dataset.ids.split(','), {}, { remove: true }); }
      else if (act === 'swing-add') { const box = t.closest('.swing-edit'), rows = box.querySelector('.swing-rows'), base = box.querySelector('[data-swing-base]').checked, last = [...rows.querySelectorAll('[data-swing-feel]')].pop(); rows.insertAdjacentHTML('beforeend', swingRowHtml('', last ? last.value !== '1' : !base)); const inp = rows.lastElementChild.querySelector('input'); if (inp) inp.focus(); }
      else if (act === 'swing-del') { t.closest('.swing-row').remove(); this.syncSwing(); }
      else if (act === 'tempo-unit') {
        t.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === t)));
        if (t.dataset.for === 'pend' && this.pending) this.pending.tempoUnitSet = t.dataset.unit; else (this.editVals || (this.editVals = {})).tempoUnit = t.dataset.unit;
      }
      else if (act === 'archive') await this.chartChange(id, { archived: true });
      else if (act === 'restore') await this.chartChange(id, { archived: false });
      else if (act === 'delete') { if (this.armed(t, 'Press again to delete for good')) await this.chartChange(id, {}, { remove: true }); }
      else if (act === 'part-remove') { if (this.armed(t, 'Remove?')) await this.bandChange({ id: band.id, parts: band.parts.filter(p => p.key !== t.dataset.key) }); }
      else if (act === 'newcode') { if (this.armed(t)) await this.bandChange({ id: band.id }, { newCode: true }); }
      else if (act === 'band-archive') { if (this.armed(t)) await this.bandChange({ id: band.id, archived: true }, null, () => { this.bandId = null; }); }
      else if (act === 'band-restore') await this.bandChange({ id, archived: false });
      else if (act === 'band-delete') { if (this.armed(t, 'Press again to delete for good')) await this.bandChange({ id }, { remove: true }); }
    });
  },
};

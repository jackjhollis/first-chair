/* ============================================================
   dash.js — the director's dashboard: who is practising, how
   each part is going on each chart, and where the band slips.
   Everything is by part. There are no student names anywhere.
   ============================================================ */
const fmtDur = secs => { const m = Math.round(secs / 60); if (secs > 0 && m < 1) return 'under 1 min'; if (m < 60) return m + ' min'; const h = Math.floor(m / 60), r = m % 60; return h + ' h' + (r ? ' ' + r + ' min' : ''); };
const fmtShort = secs => { const m = Math.round(secs / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
function relTime(ts) {
  const d = (Date.now() - ts) / 1000;
  if (d < 90) return 'just now'; if (d < 3600) return Math.round(d / 60) + ' min ago'; if (d < 86400) return Math.round(d / 3600) + ' h ago';
  if (d < 2 * 86400) return 'yesterday'; if (d < 14 * 86400) return Math.round(d / 86400) + ' days ago';
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
function dayList(today, n, back = 0) { const [y, m, d] = today.split('-').map(Number), out = []; for (let i = n - 1 + back; i >= back; i--) out.push(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10)); return out; }
const dayLabel = (day, opt) => new Date(day + 'T00:00:00Z').toLocaleDateString(undefined, Object.assign({ timeZone: 'UTC' }, opt));

const Dash = {
  range: 28, chart: null, sample: false, seen: 0, grown: false,

  // sample numbers so the dashboard can be seen before anyone has practised
  makeSample(band, today) {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const parts = band.parts.length ? band.parts : ['Alto Sax 1', 'Alto Sax 2', 'Tenor Sax 1', 'Tenor Sax 2', 'Baritone Sax', 'Trumpet 1', 'Trumpet 2', 'Trumpet 3', 'Trumpet 4', 'Trombone 1', 'Trombone 2', 'Trombone 3', 'Trombone 4', 'Guitar', 'Piano', 'Bass', 'Drums'].map(n => ({ key: partSlug(n), name: n }));
    const live = band.charts.filter(c => !c.archived);
    const charts = live.length ? live : ['Downstairs Blues', 'Harbour Lights', 'Second Line Sunday'].map((t, i) => ({ id: 'sample' + i, title: t, bars: [48, 64, 32][i], map: Object.fromEntries(parts.map(p => [p.key, 0])), partNames: [] }));
    const R = { charts: {}, days: {}, feed: [] }, days = dayList(today, 84), now = Date.now();
    const keen = Object.fromEntries(parts.map(p => [p.key, Math.pow(rnd(), 0.8)]));
    for (const c of charts) {
      const nb = Math.max(16, Math.min(96, c.bars || 48)), hot = [Math.floor(nb * 0.3), Math.floor(nb * 0.3) + 1, Math.floor(nb * 0.72), Math.floor(nb * 0.72) + 1, Math.floor(nb * 0.72) + 2];
      const cc = R.charts[c.id] = { parts: {}, bars: {} };
      for (let b = 1; b <= nb; b++) { const n = 60 + Math.floor(rnd() * 80), rate = hot.includes(b) ? 0.3 + rnd() * 0.25 : rnd() * 0.16; cc.bars[b] = [n, Math.round(n * 2 * rate)]; }
      for (const p of parts) {
        if (c.map && c.map[p.key] == null && live.length) continue;
        const k = keen[p.key]; if (k < 0.18 || rnd() < 0.12) continue;
        const n = 2 + Math.floor(k * 22 * rnd()), best = Math.min(100, Math.round(48 + k * 44 + rnd() * 10)), full = Math.max(0, Math.floor(n * 0.45));
        const last = now - Math.floor(rnd() * (1 - k) * 12 * 864e5) - Math.floor(rnd() * 5 * 3600e3);
        const recent = Array.from({ length: Math.min(n, 10) }, (_, i) => [last - (Math.min(n, 10) - i) * 3600e3 * 9, Math.max(20, Math.min(100, Math.round(best - 26 + (i / Math.max(1, Math.min(n, 10) - 1)) * 24 + rnd() * 8))), [70, 80, 90, 100][Math.min(3, Math.floor(i / 3))], i % 2, 90]);
        cc.parts[p.key] = { n, full, best: full ? best : null, bestTempo: full ? [80, 90, 100, 100][Math.floor(k * 3.99)] : null, bestAt: last, last, secs: n * 95, recent, weak: hot.slice(0, 2 + Math.floor(rnd() * 2)) };
        R.feed.push([last, p.key, c.id, recent[recent.length - 1][1], recent[recent.length - 1][2], 1, 95]);
      }
    }
    days.forEach((d, i) => { const wd = new Date(d + 'T00:00:00Z').getUTCDay(), recency = 0.45 + 0.55 * (i / days.length); for (const p of parts) { const k = keen[p.key]; if (rnd() < k * 0.62 * recency * (wd === 6 ? 0.5 : 1)) { (R.days[d] || (R.days[d] = {}))[p.key] = [Math.round((4 + rnd() * 22 * (0.4 + k)) * 60), 1 + Math.floor(rnd() * 6)]; } } });
    R.feed.sort((a, b) => a[0] - b[0]);
    return { band: Object.assign({}, band, { parts, charts }), R };
  },

  render(host, band0, R0, today) {
    let band = band0, R = R0 || { charts: {}, days: {}, feed: [] };
    const empty = !R.feed || !R.feed.length;
    if (this.sample) { const s = this.makeSample(band0, today); band = s.band; R = s.R; }
    if (empty && !this.sample) {
      host.innerHTML = `<div class="dash-empty"><h3>No practice has come in yet</h3><p>Once students join with the band code and play a chart with marking switched on, their practice shows up here by part: who is practising, how each part is going on each chart, and the bars the band keeps missing.</p><div class="review-acts"><button type="button" class="btn" data-dash="sample">See it with sample data</button><button type="button" class="btn" data-dash="refresh">Check again</button></div></div>`;
      return;
    }
    { const f = foldSongs(band, R); band = f.band; R = f.R; }
    const parts = sortParts(band.parts), charts = band.charts.filter(c => !c.archived), N = this.range;
    const days = dayList(today, N), prev = dayList(today, N, N), sec = p => sectionOf(p.name);
    const cell = (d, k) => (R.days[d] && R.days[d][k]) || [0, 0];
    const sumDays = (ds, keys) => { let s = 0, t = 0; for (const d of ds) for (const k of keys) { const c = cell(d, k); s += c[0]; t += c[1]; } return [s, t]; };
    const keys = parts.map(p => p.key);
    const [secs, takes] = sumDays(days, keys), [psecs] = sumDays(prev, keys);
    const active = parts.filter(p => days.some(d => cell(d, p.key)[1] > 0));
    const bests = []; for (const c of charts) { const cc = R.charts[c.id]; if (cc) for (const p of parts) { const r = cc.parts[p.key]; if (r && r.best != null) bests.push(r.best); } }
    const avgBest = bests.length ? Math.round(bests.reduce((a, b) => a + b, 0) / bests.length) : null;
    const rangeName = N === 7 ? 'the last 7 days' : N === 28 ? 'the last 4 weeks' : 'the last 12 weeks';
    const delta = psecs || secs ? (secs >= psecs ? 'Up ' + fmtDur(secs - psecs) : 'Down ' + fmtDur(psecs - secs)) + ' on the ' + (N === 7 ? '7 days' : N === 28 ? '4 weeks' : '12 weeks') + ' before' : '';
    const tip = s => ` data-tip="${esc(s)}"`;

    /* --- tiles --- */
    const tiles = `<div class="tiles">
      <div class="tile"><span class="tile-k">Parts practising</span><b>${active.length}<small> of ${parts.length}</small></b><span class="tile-s">in ${rangeName}</span></div>
      <div class="tile"><span class="tile-k">Time practised</span><b>${fmtDur(secs)}</b><span class="tile-s">${esc(delta)}</span></div>
      <div class="tile"><span class="tile-k">Takes marked</span><b>${takes}</b><span class="tile-s">in ${rangeName}</span></div>
      <div class="tile"><span class="tile-k">Average best full run</span><b>${avgBest == null ? '–' : avgBest + '<small>%</small>'}</b><span class="tile-s">${bests.length ? 'across ' + bests.length + ' part and chart ' + (bests.length === 1 ? 'pair' : 'pairs') : 'No full runs yet'}</span></div>
    </div>`;

    /* --- practice by day --- */
    const weekly = N > 28, cols = weekly ? Array.from({ length: N / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7)) : days.map(d => [d]);
    const step = s => { const m = s / 60, t = weekly ? [0, 15, 30, 60] : [0, 5, 10, 20]; return s <= 0 ? 0 : m < t[1] ? 1 : m < t[2] ? 2 : m < t[3] ? 3 : 4; };
    const colHead = cols.map((c, i) => { const d = c[0], dt = new Date(d + 'T00:00:00Z'); const show = weekly ? i % 2 === 0 : N === 7 || dt.getUTCDay() === 1; return `<span>${show ? esc(N === 7 ? dayLabel(d, { weekday: 'short' }) : dayLabel(d, { day: 'numeric', month: 'short' })) : ''}</span>`; }).join('');
    let lastSec = null;
    const gridRows = parts.map(p => {
      let tot = 0; const s = sec(p), first = s !== lastSec; lastSec = s;
      const cells = cols.map(c => { const [cs, ct] = sumDays(c, [p.key]); tot += cs; const label = weekly ? 'Week of ' + dayLabel(c[0], { day: 'numeric', month: 'short' }) : dayLabel(c[0], { weekday: 'short', day: 'numeric', month: 'short' }); return `<i class="hc h${step(cs)}"${tip(p.name + ' · ' + label + ' · ' + (ct ? fmtDur(cs) + ', ' + ct + (ct === 1 ? ' take' : ' takes') : 'no practice'))}></i>`; }).join('');
      return `<div class="hrow${first ? ' sec-start' : ''}" style="--c:var(--sec-${s})"><span class="hname"><i class="sw sec-${s}"></i>${esc(p.name)}</span><div class="hcells" style="--n:${cols.length}">${cells}</div><span class="htot">${tot ? fmtShort(tot) : '–'}</span></div>`;
    }).join('');
    const t = weekly ? ['1–14 min', '15–29', '30–59', '60 or more'] : ['1–4 min', '5–9', '10–19', '20 or more'];
    const grid = `<section class="panel"><div class="panel-head"><h3>Practice by day</h3><span class="panel-sub">Each square is one part on one ${weekly ? 'week' : 'day'}. The colour is the section; deeper means more minutes.</span></div>
      <div class="heat"><div class="hrow hhead"><span class="hname"></span><div class="hcells" style="--n:${cols.length}">${colHead}</div><span class="htot">Total</span></div>${gridRows}</div>
      <div class="legend"><span><i class="hc h0"></i>None</span>${t.map((x, i) => `<span><i class="hc h${i + 1}"></i>${x}</span>`).join('')}</div></section>`;

    /* --- sections --- */
    const secData = SECTIONS.map(s => { const ps = parts.filter(p => sec(p) === s.key); if (!ps.length) return null; const ks = ps.map(p => p.key); const daily = cols.map(c => sumDays(c, ks)[0]); const b = []; for (const c of charts) { const cc = R.charts[c.id]; if (cc) for (const k of ks) if (cc.parts[k] && cc.parts[k].best != null) b.push(cc.parts[k].best); } return { s, ps, daily, secs: daily.reduce((a, x) => a + x, 0), on: ps.filter(p => active.includes(p)).length, best: b.length ? Math.round(b.reduce((a, x) => a + x, 0) / b.length) : null }; }).filter(Boolean);
    const dmax = Math.max(60, ...secData.flatMap(x => x.daily));
    const sections = `<section class="panel"><div class="panel-head"><h3>Sections</h3><span class="panel-sub">Minutes practised per ${weekly ? 'week' : 'day'}, on the same scale for every section.</span></div><div class="sec-cards">${secData.map(x => `<div class="sec-card sec-${x.s.key}"><div class="sec-top"><i class="sw sec-${x.s.key}"></i><b>${esc(x.s.name)}</b></div>
      <div class="cols" style="--n:${cols.length}">${x.daily.map((v, i) => `<i${tip(x.s.name + ' · ' + (weekly ? 'week of ' + dayLabel(cols[i][0], { day: 'numeric', month: 'short' }) : dayLabel(cols[i][0], { weekday: 'short', day: 'numeric', month: 'short' })) + ' · ' + (v ? fmtDur(v) : 'no practice'))}><u style="--h:${(v / dmax) * 100}%"></u></i>`).join('')}</div>
      <dl><div><dt>Practising</dt><dd>${x.on} of ${x.ps.length}</dd></div><div><dt>Time</dt><dd>${fmtShort(x.secs)}</dd></div><div><dt>Avg best</dt><dd>${x.best == null ? '–' : x.best + '%'}</dd></div></dl></div>`).join('')}</div></section>`;

    /* --- progress on one chart --- */
    if (!charts.find(c => c.id === this.chart)) { const lastFeed = (R.feed || []).slice().reverse().find(f => charts.some(c => c.id === f[2])); this.chart = lastFeed ? lastFeed[2] : (charts[0] && charts[0].id) || null; }
    const ch = charts.find(c => c.id === this.chart), cc = (ch && R.charts[ch.id]) || { parts: {}, bars: {} };
    let progress = '';
    if (ch) {
      const rows = parts.filter(p => !ch.map || ch.map[p.key] != null || cc.parts[p.key]);
      const prow = p => {
        const r = cc.parts[p.key], s = sec(p);
        if (!r) return `<div class="prow idle"><span class="hname"><i class="sw sec-${s}"></i>${esc(p.name)}</span><div class="ptrack"></div><span class="pval">Not practised yet</span><span class="pmeta"></span></div>`;
        const latest = r.recent.length ? r.recent[r.recent.length - 1] : null;
        const tipText = p.name + ' · ' + (r.best != null ? 'best full run ' + r.best + '% at ' + r.bestTempo + '% tempo' : 'no full run yet') + (latest ? ' · latest take ' + latest[1] + '% at ' + latest[2] + '%' : '') + ' · ' + r.n + (r.n === 1 ? ' take, ' : ' takes, ') + fmtDur(r.secs) + (r.weak && r.weak.length ? ' · slipping at bar ' + r.weak.join(', ') : '');
        return `<div class="prow"${tip(tipText)}><span class="hname"><i class="sw sec-${s}"></i>${esc(p.name)}</span>
          <div class="ptrack">${r.best != null ? `<b class="pbar sec-${s}" style="--w:${r.best}%"></b>` : ''}${latest ? `<i class="pdot" style="left:${latest[1]}%"></i>` : ''}</div>
          <span class="pval">${r.best != null ? `<b>${r.best}%</b> at ${r.bestTempo}% tempo` : 'No full run yet'}</span><span class="pmeta">${r.n} ${r.n === 1 ? 'take' : 'takes'} · ${esc(relTime(r.last))}</span></div>`;
      };
      const nos = Object.keys(cc.bars).map(Number).sort((a, b) => a - b), maxNo = nos.length ? nos[nos.length - 1] : 0, minNo = nos.length ? Math.min(1, nos[0]) : 1;
      const rate = no => { const b = cc.bars[no]; return b && b[0] >= 4 ? b[1] / (2 * b[0]) : null; };
      const hstep = r => r == null ? 'x' : r < 0.1 ? 0 : r < 0.25 ? 1 : r < 0.4 ? 2 : 3;
      let strip = '';
      for (let no = minNo; no <= maxNo; no++) { const r = rate(no), b = cc.bars[no]; strip += `<span class="tb"><i class="tc t${hstep(r)}"${tip((no === 0 ? 'Pick-up bar' : 'Bar ' + no) + ' · ' + (r == null ? 'not enough playing yet' : Math.round(r * 100) + '% of marks lost over ' + b[0] + ' notes'))}></i><em>${no === 1 || no % 4 === 1 ? no : ''}</em></span>`; }
      const bad = nos.filter(no => rate(no) != null && rate(no) >= 0.25), ranges = [];
      for (const no of bad) { const l = ranges[ranges.length - 1]; if (l && no - l.b <= 1) { l.b = no; l.r = Math.max(l.r, rate(no)); } else ranges.push({ a: no, b: no, r: rate(no) }); }
      const worst = ranges.sort((x, y) => y.r - x.r).slice(0, 3).map(x => (x.a === x.b ? 'bar ' + x.a : 'bars ' + x.a + '–' + x.b)).join(', ');
      progress = `<section class="panel"><div class="panel-head"><h3>Progress on a song</h3><label class="field">Song <select data-dash="chart">${charts.map(c => `<option value="${esc(c.id)}"${c.id === ch.id ? ' selected' : ''}>${esc(c.title)}</option>`).join('')}</select></label></div>
        <div class="legend"><span><i class="lg-bar"></i>Best full run</span><span><i class="lg-dot"></i>Latest take</span><span class="lg-note">Bar colour shows the section</span></div>
        <div class="prog"><div class="paxis"><span class="hname"></span><div class="pscale"><span>0</span><span>25</span><span>50</span><span>75</span><span>100%</span></div><span class="pval"></span><span class="pmeta"></span></div>${rows.map(prow).join('') || '<p class="muted">No parts are set for this chart.</p>'}</div>
        <div class="trouble"><h4>Bars the band is missing</h4>${nos.length ? `<p class="panel-sub">${worst ? 'Most missed: ' + esc(worst) + '.' : 'No bar stands out yet.'} Every part's marks are added together.</p><div class="tstrip">${strip}</div>
        <div class="legend"><span><i class="tc tx"></i>Not played enough</span><span><i class="tc t0"></i>Under 10% lost</span><span><i class="tc t1"></i>10–24%</span><span><i class="tc t2"></i>25–39%</span><span><i class="tc t3"></i>40% or more</span></div>` : '<p class="panel-sub">Nothing yet for this chart.</p>'}</div></section>`;
    }

    /* --- latest practice --- */
    const feed = (R.feed || []).slice().reverse().filter(f => charts.some(c => c.id === f[2]) && parts.some(p => p.key === f[1])).slice(0, 12);
    const newest = feed.length ? feed[0][0] : 0, seen = this.seen; this.seen = Math.max(this.seen, newest);
    const feedHtml = `<section class="panel"><div class="panel-head"><h3>Latest practice</h3></div>${feed.length ? `<ul class="feed">${feed.map(f => { const p = parts.find(x => x.key === f[1]), c = charts.find(x => x.id === f[2]); return `<li class="${seen && f[0] > seen ? 'fresh' : ''}"><i class="sw sec-${sec(p)}"></i><span class="f-part">${esc(p.name)}</span><span class="f-chart">${esc(c.title)}</span><span class="f-score"><b>${f[3]}%</b> at ${f[4]}% tempo${f[5] ? '' : ', part of the chart'}</span><span class="f-when">${esc(relTime(f[0]))}</span></li>`; }).join('')}</ul>` : '<p class="muted">Nothing in this band yet.</p>'}</section>`;

    /* --- the same numbers as a table --- */
    const table = `<details class="panel dash-table"><summary>Show the numbers as a table</summary><div class="table-wrap"><table><thead><tr><th>Part</th><th>Time, ${esc(rangeName)}</th><th>Takes</th><th>Days practised</th>${ch ? `<th>Best on ${esc(ch.title)}</th><th>Last played it</th>` : ''}</tr></thead><tbody>${parts.map(p => { const [s2, t2] = sumDays(days, [p.key]), dn = days.filter(d => cell(d, p.key)[1] > 0).length, r = cc.parts[p.key]; return `<tr><td>${esc(p.name)}</td><td>${s2 ? fmtDur(s2) : '–'}</td><td>${t2 || '–'}</td><td>${dn || '–'}</td>${ch ? `<td>${r && r.best != null ? r.best + '% at ' + r.bestTempo + '%' : '–'}</td><td>${r ? esc(relTime(r.last)) : '–'}</td>` : ''}</tr>`; }).join('')}</tbody></table></div></details>`;

    host.innerHTML = `${this.sample ? `<div class="notice sample-note"><b>Sample data.</b> This is how the dashboard looks once students are practising. Nothing here is real. <button type="button" class="link" data-dash="sample">Hide the sample</button></div>` : ''}
      <div class="dash-filters"><div class="seg" role="group" aria-label="Time range">${[[7, '7 days'], [28, '4 weeks'], [84, '12 weeks']].map(([n, l]) => `<button type="button" data-dash="range" data-n="${n}" aria-pressed="${n === N}">${l}</button>`).join('')}</div><span class="dash-updated" id="dashUpdated"></span><button type="button" class="btn small" data-dash="refresh">Refresh</button></div>
      ${tiles}${grid}${sections}${progress}<div class="dash-two">${feedHtml}</div>${table}`;
    if (!this.grown) { host.classList.add('pre'); requestAnimationFrame(() => requestAnimationFrame(() => { host.classList.remove('pre'); this.grown = true; })); }
  },

  bindTips(host) {
    const tipEl = () => $('#dashTip');
    const show = e => { const el = tipEl(); if (!el) return; const t = e.target.closest && e.target.closest('[data-tip]'); if (!t || !host.contains(t)) { el.hidden = true; return; } el.textContent = t.dataset.tip; el.hidden = false; const r = t.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight; let x = r.left + r.width / 2 - w / 2, y = r.top - h - 8; x = Math.max(8, Math.min(innerWidth - w - 8, x)); if (y < 8) y = r.bottom + 8; el.style.left = x + 'px'; el.style.top = y + 'px'; };
    host.addEventListener('mouseover', show); host.addEventListener('click', show);
    host.addEventListener('mouseleave', () => { const el = tipEl(); if (el) el.hidden = true; });
    host.addEventListener('scroll', () => { const el = tipEl(); if (el) el.hidden = true; }, { passive: true });
  },
};

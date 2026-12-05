// First Chair band library: one small endpoint.
// Holds bands, their parts and charts, and practice results by part. No student names, no accounts.
import crypto from 'node:crypto';
import * as store from '../server/store.js';

const F = { config: 'fc/config.json', bands: 'fc/bands.json', results: 'fc/results.json' };
const chartFile = (bandId, chartId) => `fc/charts/${bandId}/${chartId}.xml.gz`;
const RESULT_CAP = +(process.env.FC_RESULT_CAP || 1500); // result saves a month, to stay inside the free storage allowance
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_BODY = 4.3 * 1024 * 1024;

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const fail = (status, error, extra) => json(Object.assign({ ok: false, error }, extra || {}), status);
const rid = p => p + crypto.randomBytes(6).toString('hex');
const newCode = () => Array.from(crypto.randomBytes(6), b => CODE_ALPHABET[b % 32]).join('');
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const TZ = process.env.FC_TZ || 'Australia/Sydney';
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const dayOf = ts => dayFmt.format(new Date(ts)); // YYYY-MM-DD in the school's time zone
const monthNow = () => dayOf(Date.now()).slice(0, 7);

async function readJson(name, fallback, forWrite) {
  const r = await store.read(name, forWrite);
  if (!r) return { v: fallback, etag: null };
  return { v: JSON.parse(r.data.toString('utf8')), etag: r.etag };
}
const writeJson = (name, v, opts) => store.write(name, JSON.stringify(v), Object.assign({ type: 'application/json' }, opts || {}));

/* ---------- director sign-in ---------- */
const hashPass = (pass, salt) => crypto.scryptSync(String(pass), Buffer.from(salt, 'hex'), 32, { N: 16384, r: 8, p: 1 }).toString('hex');
const sign = (secret, exp) => crypto.createHmac('sha256', Buffer.from(secret, 'hex')).update('director.' + exp).digest('base64url');
const makeToken = cfg => { const exp = Date.now() + 30 * 864e5; return exp + '.' + sign(cfg.secret, exp); };
function tokenOk(cfg, token) {
  const [exp, mac] = String(token || '').split('.');
  if (!cfg || !exp || !mac || !(+exp > Date.now())) return false;
  const want = sign(cfg.secret, exp);
  return mac.length === want.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want));
}
const fails = { n: 0, until: 0 }; // slows passcode guessing on a warm instance
async function director(body) {
  const { v: cfg } = await readJson(F.config, null);
  return tokenOk(cfg, body.token) ? cfg : null;
}

/* ---------- shapes ---------- */
const publicChart = c => ({ id: c.id, title: c.title, composer: c.composer, note: c.note, added: c.added, rev: c.rev, partNames: c.partNames, map: c.map, swing: !!c.swing, swingAt: c.swingAt });
const publicBand = b => ({ id: b.id, name: b.name, parts: b.parts, charts: b.charts.filter(c => !c.archived).map(publicChart) });
function cleanParts(list) {
  const out = [], seen = new Set();
  for (const p of Array.isArray(list) ? list.slice(0, 60) : []) {
    const name = clean(p && p.name, 40); if (!name) continue;
    let key = clean(p.key, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'part';
    while (seen.has(key)) key += 'x';
    seen.add(key); out.push({ key, name });
  }
  return out;
}
function cleanMap(map, parts, nXml) {
  const out = {}, keys = new Set(parts.map(p => p.key));
  for (const [k, v] of Object.entries(map || {})) if (keys.has(k) && Number.isInteger(v) && v >= 0 && v < nXml) out[k] = v;
  return out;
}

/* ---------- operations ---------- */
const ops = {
  async status() {
    const kind = store.kind();
    if (kind === 'none') return json({ ok: true, storage: 'none', setup: false });
    const { v: cfg } = await readJson(F.config, null);
    return json({ ok: true, storage: kind, setup: !!cfg });
  },

  async setup(body) {
    const pass = String(body.pass || '');
    if (pass.length < 8) return fail(400, 'Use at least 8 characters.');
    const salt = crypto.randomBytes(16).toString('hex');
    const cfg = { salt, hash: hashPass(pass, salt), secret: crypto.randomBytes(32).toString('hex'), created: Date.now() };
    try { await writeJson(F.config, cfg, { create: true }); } catch (e) { if (e.code === 'conflict') return fail(409, 'A director passcode has already been set.'); throw e; }
    return json({ ok: true, token: makeToken(cfg) });
  },

  async login(body) {
    if (fails.until > Date.now()) return fail(429, 'Too many tries. Wait a minute and try again.');
    const { v: cfg } = await readJson(F.config, null);
    if (!cfg) return fail(400, 'No director passcode has been set yet.');
    const got = Buffer.from(hashPass(body.pass || '', cfg.salt)), want = Buffer.from(cfg.hash);
    if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) {
      if (++fails.n >= 5) { fails.n = 0; fails.until = Date.now() + 60000; }
      return fail(401, 'That passcode is not right.');
    }
    fails.n = 0;
    return json({ ok: true, token: makeToken(cfg) });
  },

  async 'dir.get'(body) {
    if (!await director(body)) return fail(401, 'Sign in again.');
    const [{ v: doc }, { v: res }] = await Promise.all([readJson(F.bands, { bands: [] }), readJson(F.results, null)]);
    const month = monthNow(), same = res && res.month === month;
    return json({ ok: true, bands: doc.bands, results: res ? res.bands : {}, usage: { month, writes: same ? res.writes : 0, cap: RESULT_CAP }, today: dayOf(Date.now()) });
  },

  // create or change a band: { band: { id?, name, parts, archived? }, newCode? }
  async 'dir.band'(body) {
    if (!await director(body)) return fail(401, 'Sign in again.');
    const { v: doc, etag } = await readJson(F.bands, { bands: [] }, true);
    const inb = body.band || {}; let band = inb.id && doc.bands.find(b => b.id === inb.id);
    if (inb.id && !band) return fail(404, 'That band no longer exists.');
    if (!band) {
      if (doc.bands.length >= 40) return fail(400, 'There are already 40 bands.');
      const taken = new Set(doc.bands.map(b => b.code)); let code = newCode(); while (taken.has(code)) code = newCode();
      band = { id: rid('b'), name: 'Band', code, parts: [], charts: [], archived: false, created: Date.now() };
      doc.bands.push(band);
    }
    if (inb.name != null) band.name = clean(inb.name, 60) || band.name;
    if (inb.parts) {
      band.parts = cleanParts(inb.parts);
      for (const c of band.charts) c.map = cleanMap(c.map, band.parts, c.partNames.length);
    }
    if (inb.archived != null) band.archived = !!inb.archived;
    if (body.newCode) { const taken = new Set(doc.bands.map(b => b.code)); let code = newCode(); while (taken.has(code)) code = newCode(); band.code = code; }
    if (body.remove) { // only an archived band; its charts go with it
      if (!band.archived) return fail(400, 'Archive the band first.');
      for (const c of band.charts) await store.remove(chartFile(band.id, c.id));
      doc.bands = doc.bands.filter(b => b !== band);
    }
    try { await writeJson(F.bands, doc, etag ? { ifMatch: etag } : { create: true }); } catch (e) { if (e.code === 'conflict') return fail(409, 'The library changed in another window. Reload and try again.'); throw e; }
    return json({ ok: true, band: body.remove ? null : band });
  },

  // add or replace a chart: { bandId, chart: { id?, title, composer, note, partNames, map }, gz (base64, optional when only details change), parts? }
  async 'dir.chart'(body) {
    if (!await director(body)) return fail(401, 'Sign in again.');
    const { v: doc, etag } = await readJson(F.bands, { bands: [] }, true);
    const band = doc.bands.find(b => b.id === body.bandId); if (!band) return fail(404, 'That band no longer exists.');
    const inc = body.chart || {}; let chart = inc.id && band.charts.find(c => c.id === inc.id);
    if (Array.isArray(body.ids)) { // every chart of one song, changed in a single save
      const ids = new Set(body.ids.slice(0, 200).map(String)), hit = band.charts.filter(c => ids.has(c.id));
      if (!hit.length) return fail(404, 'Those charts no longer exist.');
      if (body.remove) {
        if (hit.some(c => !c.archived)) return fail(400, 'Archive the charts first.');
        for (const c of hit) await store.remove(chartFile(band.id, c.id));
        band.charts = band.charts.filter(c => !ids.has(c.id));
      } else if (inc.archived != null) for (const c of hit) c.archived = !!inc.archived;
      else return fail(400, 'Nothing to change.');
      try { await writeJson(F.bands, doc, etag ? { ifMatch: etag } : { create: true }); } catch (e) { if (e.code === 'conflict') return fail(409, 'The library changed in another window. Reload and try again.'); throw e; }
      return json({ ok: true, band });
    }
    if (inc.id && !chart) return fail(404, 'That chart no longer exists.');
    if (body.remove) {
      if (!chart) return fail(404, 'That chart no longer exists.');
      if (!chart.archived) return fail(400, 'Archive the chart first.');
      await store.remove(chartFile(band.id, chart.id));
      band.charts = band.charts.filter(c => c !== chart);
    } else {
      if (!chart) {
        if (!body.gz) return fail(400, 'The chart has no music in it.');
        if (band.charts.length >= 200) return fail(400, 'This band already has 200 charts.');
        chart = { id: rid('c'), title: 'Untitled', composer: '', note: '', added: Date.now(), rev: 0, archived: false, partNames: [], map: {}, bars: 0, check: [] };
        band.charts.unshift(chart);
      }
      if (body.parts) { band.parts = cleanParts(body.parts); for (const c of band.charts) if (c !== chart) c.map = cleanMap(c.map, band.parts, c.partNames.length); }
      if (inc.title != null) chart.title = clean(inc.title, 120) || chart.title;
      if (inc.composer != null) chart.composer = clean(inc.composer, 120);
      if (inc.note != null) chart.note = clean(inc.note, 400);
      if (inc.archived != null) chart.archived = !!inc.archived;
      if (inc.swing != null) chart.swing = !!inc.swing;
      if (inc.swingAt != null) { // changes of feel by bar: [bar, 1 for swung or 0 for straight]
        const seen = new Set();
        chart.swingAt = (Array.isArray(inc.swingAt) ? inc.swingAt : []).map(r => [Math.round(+(r && r[0])), r && +r[1] ? 1 : 0]).filter(r => r[0] >= 1 && r[0] <= 5000 && !seen.has(r[0]) && seen.add(r[0])).sort((a, b) => a[0] - b[0]).slice(0, 24);
      }
      if (inc.tempo != null) { const t = Math.round(+inc.tempo); if (t >= 30 && t <= 320) chart.tempo = t; else delete chart.tempo; }
      if (inc.tempoUnit != null) { if (['half.', 'half', 'quarter.', 'quarter', 'eighth'].includes(inc.tempoUnit)) chart.tempoUnit = inc.tempoUnit; else delete chart.tempoUnit; }
      if (body.gz) {
        const buf = Buffer.from(String(body.gz), 'base64');
        if (buf.length < 20 || buf[0] !== 0x1f || buf[1] !== 0x8b) return fail(400, 'The chart did not arrive in one piece. Try again.');
        if (!Array.isArray(inc.partNames) || !inc.partNames.length) return fail(400, 'The chart has no parts.');
        chart.partNames = inc.partNames.slice(0, 80).map(n => clean(n, 60) || 'Part');
        chart.bars = Math.max(0, Math.min(5000, inc.bars | 0));
        chart.check = (Array.isArray(inc.check) ? inc.check : []).slice(0, 60).map(n => n | 0);
        chart.size = buf.length; chart.rev = (chart.rev | 0) + 1; chart.updated = Date.now();
        await store.write(chartFile(band.id, chart.id), buf, { type: 'application/gzip' });
      }
      if (inc.map || body.gz || body.parts) chart.map = cleanMap(inc.map || chart.map, band.parts, chart.partNames.length);
    }
    try { await writeJson(F.bands, doc, etag ? { ifMatch: etag } : { create: true }); } catch (e) { if (e.code === 'conflict') return fail(409, 'The library changed in another window. Reload and try again.'); throw e; }
    return json({ ok: true, band });
  },

  async join(body) {
    const code = clean(body.code, 12).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 6) return fail(400, 'Band codes have six letters and numbers.');
    const { v: doc } = await readJson(F.bands, { bands: [] });
    const band = doc.bands.find(b => b.code === code && !b.archived);
    if (!band) return fail(404, 'No band uses that code. Check it with your director.');
    return json({ ok: true, band: publicBand(band) });
  },

  // the music itself: students send their band code, the director a token
  async chart(body) {
    const { v: doc } = await readJson(F.bands, { bands: [] });
    let band;
    if (body.token) { if (!await director(body)) return fail(401, 'Sign in again.'); band = doc.bands.find(b => b.id === body.bandId); }
    else { const code = clean(body.code, 12).toUpperCase(); band = doc.bands.find(b => b.code === code && !b.archived); }
    const chart = band && band.charts.find(c => c.id === body.id && (body.token || !c.archived));
    if (!chart) return fail(404, 'That chart is not in the band library any more.');
    const r = await store.read(chartFile(band.id, chart.id));
    if (!r) return fail(404, 'That chart is missing from the library.');
    return new Response(r.data, { status: 200, headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Chart-Rev': String(chart.rev) } });
  },

  // practice results by part: { code, part, items: [{ chart, s, tempo, full, ts, secs, bars: [[barNo, lost2, notes]] }] }
  async results(body) {
    const code = clean(body.code, 12).toUpperCase();
    const { v: doc } = await readJson(F.bands, { bands: [] });
    const band = doc.bands.find(b => b.code === code && !b.archived);
    if (!band) return fail(404, 'No band uses that code.');
    const part = band.parts.find(p => p.key === body.part); if (!part) return fail(400, 'That part is not in the band.');
    const now = Date.now();
    const items = (Array.isArray(body.items) ? body.items.slice(0, 40) : []).map(it => ({
      chart: String(it.chart || ''), s: Math.max(0, Math.min(100, Math.round(+it.s || 0))), tempo: Math.max(20, Math.min(200, Math.round(+it.tempo || 100))),
      full: !!it.full, ts: +it.ts > now - 60 * 864e5 && +it.ts < now + 3600e3 ? Math.round(+it.ts) : now,
      secs: Math.max(0, Math.min(1800, Math.round(+it.secs || 0))),
      bars: (Array.isArray(it.bars) ? it.bars.slice(0, 400) : []).map(b => [b[0] | 0, Math.max(0, b[1] | 0), Math.max(0, b[2] | 0)]).filter(b => b[0] >= 0 && b[0] < 2000 && b[2] > 0 && b[2] < 500 && b[1] <= 2 * b[2]),
    })).filter(it => band.charts.some(c => c.id === it.chart));
    if (!items.length) return json({ ok: true, saved: 0 });
    const month = monthNow();
    for (let attempt = 0; attempt < 8; attempt++) {
      const { v: cur, etag } = await readJson(F.results, null, true);
      const res = cur || { month, writes: 0, bands: {} };
      if (res.month !== month) { res.month = month; res.writes = 0; }
      if (res.writes >= RESULT_CAP) return json({ ok: true, saved: 0, paused: true });
      const b = res.bands[band.id] || (res.bands[band.id] = { charts: {}, days: {}, feed: [] });
      for (const it of items) {
        const c = b.charts[it.chart] || (b.charts[it.chart] = { parts: {}, bars: {} });
        const p = c.parts[part.key] || (c.parts[part.key] = { n: 0, full: 0, best: null, bestTempo: null, bestAt: null, last: 0, secs: 0, recent: [], weak: [] });
        p.n++; p.secs += it.secs; if (it.full) p.full++;
        if (it.full && (p.best == null || it.s > p.best || (it.s === p.best && it.tempo > p.bestTempo))) { p.best = it.s; p.bestTempo = it.tempo; p.bestAt = it.ts; }
        if (it.ts >= p.last) { p.last = it.ts; p.weak = it.bars.filter(x => x[2] >= 2 && x[1] / (2 * x[2]) > 0.25).sort((x, y) => y[1] / y[2] - x[1] / x[2]).slice(0, 4).map(x => x[0]).sort((x, y) => x - y); }
        p.recent.push([it.ts, it.s, it.tempo, it.full ? 1 : 0, it.secs]); if (p.recent.length > 16) p.recent.splice(0, p.recent.length - 16);
        for (const [no, lost2, n] of it.bars) { const cell = c.bars[no] || (c.bars[no] = [0, 0]); cell[0] += n; cell[1] += lost2; }
        const day = dayOf(it.ts), d = b.days[day] || (b.days[day] = {}), cell = d[part.key] || (d[part.key] = [0, 0]);
        cell[0] += it.secs; cell[1]++;
        b.feed.push([it.ts, part.key, it.chart, it.s, it.tempo, it.full ? 1 : 0, it.secs]);
      }
      if (b.feed.length > 60) b.feed.splice(0, b.feed.length - 60);
      const keep = dayOf(now - 100 * 864e5); for (const k of Object.keys(b.days)) if (k < keep) delete b.days[k];
      res.writes++;
      try { await writeJson(F.results, res, etag ? { ifMatch: etag } : { create: true }); return json({ ok: true, saved: items.length }); }
      catch (e) { if (e.code !== 'conflict') throw e; await new Promise(r => setTimeout(r, 40 + Math.random() * 160)); }
    }
    return fail(503, 'Busy. The results will be sent again later.');
  },

  // clear the results of one chart (director)
  async 'dir.clear'(body) {
    if (!await director(body)) return fail(401, 'Sign in again.');
    const { v: res, etag } = await readJson(F.results, null, true);
    const b = res && res.bands[body.bandId];
    if (!b || !b.charts[body.id]) return json({ ok: true });
    delete b.charts[body.id]; b.feed = b.feed.filter(f => f[2] !== body.id);
    try { await writeJson(F.results, res, { ifMatch: etag }); } catch (e) { if (e.code === 'conflict') return fail(409, 'Results came in at the same moment. Try again.'); throw e; }
    return json({ ok: true });
  },
};

async function handle(request) {
  try {
    if (request.method === 'GET') return await ops.status();
    if (request.method !== 'POST') return fail(405, 'Use POST.');
    const text = await request.text();
    if (text.length > MAX_BODY) return fail(413, 'That chart is too large to store.');
    let body; try { body = JSON.parse(text); } catch (e) { return fail(400, 'Bad request.'); }
    const op = ops[body && body.op];
    if (!op) return fail(400, 'Unknown request.');
    if (store.kind() === 'none') return fail(503, 'The band library has no storage connected yet.');
    return await op(body);
  } catch (e) {
    console.error('fc', e);
    return fail(500, 'The band library hit a problem. Try again.');
  }
}

export default { fetch: handle };

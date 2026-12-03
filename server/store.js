// Storage for the band library. On Vercel this is a private Blob store; for local tests it is a folder.
// read(name, forWrite)  -> { data: Buffer, etag } or null   (forWrite: also fetch the tag a checked write needs)
// write(name, data, { ifMatch, create, type }) -> etag   (throws an Error with code 'conflict' if it lost a race)
// remove(name)
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const LOCAL = process.env.FC_LOCAL_DIR || '';
let sdk = null;
const blob = async () => sdk || (sdk = await import('@vercel/blob'));

export function kind() {
  if (LOCAL) return 'local';
  return process.env.BLOB_READ_WRITE_TOKEN ? 'blob' : 'none';
}
let localQueue = Promise.resolve();
const conflict = () => Object.assign(new Error('conflict'), { code: 'conflict' });
const localPath = name => path.join(LOCAL, name.replace(/[^a-zA-Z0-9._/-]/g, '_'));
const etagOf = buf => crypto.createHash('sha1').update(buf).digest('hex');

export async function read(name, forWrite) {
  if (LOCAL) {
    try { const data = await fs.readFile(localPath(name)); return { data, etag: etagOf(data) }; } catch (e) { return null; }
  }
  const { get, head } = await blob();
  // The version tag comes from the store's own record, asked for before the content: the tag on the download
  // can differ (it changes when the response is compressed), and a write checked against it is refused.
  let etag = null;
  if (forWrite) { try { etag = (await head(name)).etag; } catch (e) { if (/NotFound|not exist/i.test((e && e.name) + ' ' + (e && e.message))) return null; throw e; } }
  const r = await get(name, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200 || !r.stream) return null;
  const data = Buffer.from(await new Response(r.stream).arrayBuffer());
  return { data, etag: etag || r.blob.etag };
}

export async function write(name, data, opts = {}) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  if (LOCAL) { // one write at a time, so the test folder behaves like the real store's atomic check
    const run = async () => {
      const p = localPath(name);
      let cur = null; try { cur = await fs.readFile(p); } catch (e) { }
      if (opts.create && cur) throw conflict();
      if (opts.ifMatch && (!cur || etagOf(cur) !== opts.ifMatch)) throw conflict();
      await fs.mkdir(path.dirname(p), { recursive: true });
      await fs.writeFile(p + '.tmp', buf); await fs.rename(p + '.tmp', p);
      return etagOf(buf);
    };
    const next = localQueue.then(run, run); localQueue = next.catch(() => { }); return next;
  }
  const { put } = await blob();
  const o = { access: 'private', addRandomSuffix: false, allowOverwrite: !opts.create, contentType: opts.type || 'application/octet-stream', cacheControlMaxAge: 60 };
  if (opts.ifMatch) o.ifMatch = opts.ifMatch;
  try { const r = await put(name, buf, o); return r.etag; }
  catch (e) {
    const n = (e && (e.name || '')) + ' ' + (e && e.message || '');
    if (/Precondition|already exists|allowOverwrite/i.test(n)) throw conflict();
    throw e;
  }
}

export async function remove(name) {
  if (LOCAL) { try { await fs.unlink(localPath(name)); } catch (e) { } return; }
  const { del } = await blob();
  await del(name);
}

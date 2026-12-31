// Private, read-only media export. Node 22+; run from the checked-out repository.
import { createClient } from '@supabase/supabase-js';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const bucket = 'studio-media';
const hash = s => createHash('sha256').update(s).digest('hex');
const safeInt = s => /^\d+$/.test(String(s)) && Number.isSafeInteger(Number(s));
const fileFor = name => hash(name) + '.bin';
const [mode, destination, expectedCount, expectedBytes] = process.argv.slice(2);
const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
if (!['export', 'verify'].includes(mode) || !destination || !safeInt(expectedCount) || !safeInt(expectedBytes)) {
  console.error('Usage: node scripts/backup-studio-media.mjs export|verify <absolute-private-folder> <expected-object-count> <expected-bytes>');
  process.exit(1);
}
if (!isAbsolute(destination)) throw new Error('Use an absolute path outside the repository');
const requested = resolve(destination);
const target = mode === 'export'
  ? join(await realpath(dirname(requested)), basename(requested))
  : await realpath(requested);
const rel = relative(root, target);
if (!rel || (!rel.startsWith('..' + (process.platform === 'win32' ? '\\' : '/')) && rel !== '..' && !isAbsolute(rel))) {
  throw new Error('Backup must be outside the repository');
}
process.umask(0o077);
const wantedCount = Number(expectedCount);
const wantedBytes = Number(expectedBytes);

async function digest(path) {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(path)) h.update(chunk);
  return h.digest('hex');
}
function totals(items) {
  return items.reduce((sum, x) => sum + x.size, 0);
}
function checkCounts(items) {
  if (items.length !== wantedCount || totals(items) !== wantedBytes) {
    throw new Error('Inventory mismatch. Expected ' + wantedCount + ' objects / ' + wantedBytes +
      ' bytes; observed ' + items.length + ' objects / ' + totals(items) + ' bytes.');
  }
}
async function verify() {
  const manifest = JSON.parse(await readFile(join(target, 'manifest.json'), 'utf8'));
  if (manifest.version !== 1 || manifest.bucket !== bucket || !Array.isArray(manifest.objects)) {
    throw new Error('Invalid manifest');
  }
  const seen = new Set();
  for (const item of manifest.objects) {
    if (typeof item.name !== 'string' || seen.has(item.name) ||
        item.file !== fileFor(item.name) || !safeInt(item.size) ||
        !/^[a-f0-9]{64}$/.test(item.sha256)) throw new Error('Invalid object record');
    seen.add(item.name);
    const path = join(target, 'objects', item.file);
    if ((await stat(path)).size !== item.size || await digest(path) !== item.sha256) {
      throw new Error('Media verification failed for object ' + seen.size);
    }
  }
  checkCounts(manifest.objects);
  console.log('Verified local media: ' + wantedCount + ' objects / ' + wantedBytes + ' bytes.');
}

async function exportMedia() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY locally');
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('Expected HTTPS project URL');
  const client = createClient(url, key, {auth: {persistSession: false, autoRefreshToken: false}});
  const storage = client.storage.from(bucket);
  async function inventory() {
    const objects = [];
    const prefixes = [''];
    const names = new Set();
    while (prefixes.length) {
      const prefix = prefixes.pop();
      for (let offset = 0; ; offset += 100) {
        const { data, error } = await storage.list(prefix, { limit: 100, offset, sortBy: { column: 'name', order: 'asc' } });
        if (error || !Array.isArray(data)) throw new Error('Unable to list storage objects');
        for (const entry of data) {
          const name = prefix ? prefix + '/' + entry.name : entry.name;
          if (!entry.id && !entry.metadata) { prefixes.push(name); continue; }
          const size = entry.metadata?.size;
          if (!safeInt(size) || names.has(name)) throw new Error('Incomplete or duplicate object metadata');
          names.add(name);
          objects.push({ name, size: Number(size), updatedAt: entry.updated_at ?? null,
            id: entry.id ?? null, etag: entry.metadata?.eTag ?? entry.metadata?.etag ?? null,
            contentType: entry.metadata?.mimetype ?? null });
        }
        if (data.length < 100) break;
      }
    }
    return objects.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  }
  const before = await inventory();
  checkCounts(before);
  // Never overwrite a previous backup.
  await mkdir(target, { mode: 0o700 });
  await mkdir(join(target, 'objects'), {mode: 0o700});
  const manifest = {version: 1, bucket, exportedAt: new Date().toISOString(), objects: []};
  for (const [i, item] of before.entries()) {
    const { data, error } = await storage.download(item.name);
    if (error || !data || data.size !== item.size) throw new Error('Download or size check failed for object ' + (i+1));
    const file = fileFor(item.name);
    const path = join(target, 'objects', file);
    await pipeline(Readable.fromWeb(data.stream()), createWriteStream(path, {flags: 'wx', mode: 0o600}));
    manifest.objects.push({...item, file, sha256: await digest(path)});
    console.log('Downloaded ' + (i+1) + '/' + before.length);
  }
  const after = await inventory();
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error('Source changed during export; repeat with writes frozen');
  const temp = join(target, 'manifest-' + randomUUID() + '.tmp');
  await writeFile(temp, JSON.stringify(manifest, null, 2), {mode: 0o600, flag: 'wx'});
  await rename(temp, join(target, 'manifest.json'));
  await verify();
}
try {
  if (mode === 'export') await exportMedia();
  else await verify();
} catch (error) {
  // SDK errors may contain credentials/URLs; print only our own safe error messages.
  console.error('Backup incomplete or verification failed. Do not retire the source.');
  if (error instanceof Error && /^(Inventory mismatch|Media verification failed|Invalid manifest|Invalid object record|Source changed|Download or size check failed|Unable to list|Incomplete or duplicate|Set SUPABASE|Expected HTTPS)/.test(error.message)) {
    console.error(error.message);
  }
  process.exitCode = 1;
}

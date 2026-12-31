// Runs only against the ephemeral Supabase created in CI, never a hosted project.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { once } from 'node:events';
const url = process.env.API_URL || '';
const anon = process.env.ANON_KEY || process.env.PUBLISHABLE_KEY || '';
const service = process.env.SERVICE_ROLE_KEY || process.env.SECRET_KEY || '';
assert.match(url, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
assert.ok(anon && service);
const opts = { auth: { autoRefreshToken: false, persistSession: false } };
const admin = createClient(url, service, opts);
async function account() {
  const email = `smoke-${crypto.randomUUID()}@example.invalid`;
  const password = crypto.randomBytes(24).toString('hex');
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.ok(made.data.user, made.error?.message);
  const client = createClient(url, anon, opts);
  const signed = await client.auth.signInWithPassword({ email, password });
  assert.ok(signed.data.session, signed.error?.message);
  return { id: made.data.user.id, token: signed.data.session.access_token, client };
}
const owner = await account();
const other = await account();
Object.assign(process.env, {
  STUDIO_MODE: 'cloud',
  VITE_SUPABASE_URL: url,
  VITE_SUPABASE_ANON_KEY: anon,
  SUPABASE_URL: url,
  SUPABASE_SERVICE_ROLE_KEY: service,
  STUDIO_ALLOWED_USER_IDS: owner.id,
});
const { createApiApp } = await import('../server/app.ts');
const { dbSaveProjectForUser } = await import('../server/supabaseAdmin.ts');
const app = createApiApp();
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = server.address();
assert.ok(address && typeof address !== 'string');
const base = `http://127.0.0.1:${address.port}`;
const headers = (token: string) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
try {
  const health = await (await fetch(base + '/api/health')).json();
  assert.equal(health.ok, true);
  assert.equal(health.mode, 'cloud');
  assert.equal((await fetch(base + '/api/projects')).status, 401);
  assert.equal((await fetch(base + '/api/projects', { headers: headers(other.token) })).status, 403);
  const creation = await fetch(base + '/api/projects', { method: 'POST', headers: headers(owner.token), body: JSON.stringify({ title: 'CI smoke project', config: { channelName: 'CI smoke' } }) });
  assert.equal(creation.status, 201);
  const { project } = await creation.json();
  const list = await (await fetch(base + '/api/projects', { headers: headers(owner.token) })).json();
  assert.ok(list.projects.some((p: { id: string }) => p.id === project.id));
  const rows = await other.client.from('studio_projects').select('id').eq('id', project.id);
  assert.equal(rows.error, null);
  assert.equal(rows.data?.length, 0);
  await assert.rejects(dbSaveProjectForUser(other.id, project));
  const stillOwned = await owner.client.from('studio_projects').select('user_id').eq('id', project.id).single();
  assert.equal(stillOwned.data?.user_id, owner.id);
  const key = await fetch(base + '/api/setup/provider-key', { method: 'PUT', headers: headers(owner.token), body: JSON.stringify({ provider: 'openrouter', key: 'fake-test-key-only' }) });
  assert.equal(key.status, 403);
  console.log('Cloud smoke passed: baseline schema, owner auth, RLS, cross-owner save rejected, cloud key writes denied.');
} finally {
  server.close();
  await admin.auth.admin.deleteUser(owner.id);
  await admin.auth.admin.deleteUser(other.id);
}

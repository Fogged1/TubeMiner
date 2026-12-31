import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deploymentConfig, isLocalRequest, saveLocalProviderKey, loadLocalProviderKeys } from '../server/deployment.ts';

test('empty config defaults to local', () => {
  assert.equal(deploymentConfig({}).mode, 'local');
  assert.deepEqual(deploymentConfig({}).errors, []);
});
test('cloud hosting fails closed without credentials', () => {
  const c = deploymentConfig({ VERCEL: '1' });
  assert.equal(c.mode, 'cloud');
  assert.ok(c.errors.length);
  assert.ok(deploymentConfig({ VERCEL: '1', STUDIO_MODE: 'local' }).errors.length);
});
test('partial or mismatched credentials cannot silently use local files', () => {
  const c = deploymentConfig({ VITE_SUPABASE_URL: 'https://example.supabase.co' });
  assert.equal(c.mode, 'cloud');
  assert.ok(c.errors.length);
  const full = { VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_ANON_KEY: 'test', SUPABASE_SERVICE_ROLE_KEY: 'test', STUDIO_ALLOWED_USER_IDS: 'owner' };
  assert.equal(deploymentConfig(full).errors.length, 0);
  assert.ok(deploymentConfig({ ...full, SUPABASE_URL: 'https://other.supabase.co' }).errors.length);
  assert.ok(deploymentConfig({ ...full, STUDIO_ALLOWED_USER_IDS: '' }).errors.length);
});
test('local request guard blocks DNS rebinding and cross-origin requests', () => {
  assert.equal(isLocalRequest('localhost:3000', 'http://localhost:3000'), true);
  assert.equal(isLocalRequest('127.0.0.1:3000', undefined), true);
  assert.equal(isLocalRequest('evil.test', undefined), false);
  assert.equal(isLocalRequest('localhost:3000', 'https://evil.test'), false);
  assert.equal(isLocalRequest('localhost:3000', 'http://localhost:3001'), false);
  assert.equal(isLocalRequest('localhost:3000', undefined, 'cross-site'), false);
});

test('local keys persist on host and can be removed without provider calls', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tube-miner-test-'));
  const previous = process.env.STUDIO_DATA_DIR;
  const beforeMode = process.env.STUDIO_MODE;
  process.env.STUDIO_DATA_DIR = dir;
  process.env.STUDIO_MODE = 'local';
  try {
    const fake = 'local-test-key-not-real';
    saveLocalProviderKey('openrouter', fake);
    assert.equal(process.env.OPENROUTER_API_KEY, fake);
    const file = path.join(dir, '.provider-keys.json');
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).openrouter, fake);
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    delete process.env.OPENROUTER_API_KEY;
    loadLocalProviderKeys();
    assert.equal(process.env.OPENROUTER_API_KEY, fake);
    saveLocalProviderKey('openrouter', '');
    assert.equal(process.env.OPENROUTER_API_KEY, undefined);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).openrouter, undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    if (previous === undefined) delete process.env.STUDIO_DATA_DIR; else process.env.STUDIO_DATA_DIR = previous;
    if (beforeMode === undefined) delete process.env.STUDIO_MODE; else process.env.STUDIO_MODE = beforeMode;
  }
});

import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

export const PROVIDER_ENV_NAMES = {
  openrouter: 'OPENROUTER_API_KEY',
  elevenlabs: 'ELEVENLABS_API_KEY',
  gemini: 'GEMINI_API_KEY',
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
} as const;
type Provider = keyof typeof PROVIDER_ENV_NAMES;

export function deploymentConfig(env: NodeJS.ProcessEnv = process.env) {
  const browserUrl = (env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const browserKey = (env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serverUrl = (env.SUPABASE_URL || browserUrl).trim().replace(/\/+$/, '');
  const serverKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const cloudHost = Boolean(env.VERCEL);
  const hasCloud = Boolean(browserUrl || browserKey || serverUrl || serverKey);
  const mode = env.STUDIO_MODE || (cloudHost || hasCloud ? 'cloud' : 'local');
  const allowedUsers = new Set((env.STUDIO_ALLOWED_USER_IDS || '').split(',').map(s => s.trim()).filter(Boolean));
  const errors: string[] = [];
  if (mode !== 'cloud' && mode !== 'local') errors.push('STUDIO_MODE must be local or cloud.');
  if (mode === 'local' && (cloudHost || hasCloud)) errors.push('Local mode requires a persistent Node server and no Supabase credentials.');
  if (mode === 'cloud') {
    if (!browserUrl || !browserKey || !serverUrl || !serverKey) errors.push('Set all required Supabase client and server credentials.');
    if (browserUrl && serverUrl && browserUrl !== serverUrl) errors.push('Client and server Supabase URLs must match.');
    if (!allowedUsers.size) errors.push('Set STUDIO_ALLOWED_USER_IDS to the UUIDs of the approved Supabase users.');
  }
  return { mode, errors, allowedUsers };
}

export const dataDirectory = () => path.resolve(process.env.STUDIO_DATA_DIR || 'data');
const keysPath = () => path.join(dataDirectory(), '.provider-keys.json');
const environmentKeys = new Set(Object.values(PROVIDER_ENV_NAMES).filter(name => Boolean(process.env[name]?.trim())));

function readLocalKeys(): Partial<Record<Provider, string>> {
  try {
    const file = keysPath();
    if (!fs.existsSync(file)) return {};
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    const result: Partial<Record<Provider, string>> = {};
    for (const name of Object.keys(PROVIDER_ENV_NAMES) as Provider[]) {
      if (typeof parsed?.[name] === 'string' && parsed[name].length <= 4096) result[name] = parsed[name];
    }
    return result;
  } catch { throw new Error('Cannot read local provider configuration. Check the private data directory.'); }
}

export function loadLocalProviderKeys() {
  const config = deploymentConfig();
  if (config.mode !== 'local' || config.errors.length) return;
  const keys = readLocalKeys();
  for (const name of Object.keys(PROVIDER_ENV_NAMES) as Provider[]) {
    const envName = PROVIDER_ENV_NAMES[name];
    if (!environmentKeys.has(envName) && keys[name]) process.env[envName] = keys[name];
  }
}

export function saveLocalProviderKey(provider: unknown, key: unknown) {
  const config = deploymentConfig();
  if (config.mode !== 'local' || config.errors.length) throw new Error('Keys for cloud deployments must be configured by the instance operator.');
  if (typeof provider !== 'string' || !Object.hasOwn(PROVIDER_ENV_NAMES, provider)) throw new Error('Unknown provider.');
  const name = provider as Provider;
  const envName = PROVIDER_ENV_NAMES[name];
  if (environmentKeys.has(envName)) throw new Error('This provider is managed by an environment variable. Edit it and restart the server.');
  if (typeof key !== 'string' || key.length > 4096 || /[\r\n\0]/.test(key)) throw new Error('Invalid key format.');
  const value = key.trim();
  if (value && value.length < 9) throw new Error('API key is too short.');
  const keys = readLocalKeys();
  if (value) keys[name] = value; else delete keys[name];
  fs.mkdirSync(dataDirectory(), { recursive: true, mode: 0o700 });
  const tmp = keysPath() + '.' + crypto.randomBytes(8).toString('hex');
  try {
    fs.writeFileSync(tmp, JSON.stringify(keys), { mode: 0o600, flag: 'wx' });
    fs.renameSync(tmp, keysPath());
  } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
  if (value) process.env[envName] = value; else delete process.env[envName];
}

export function isLocalRequest(host: string | undefined, origin: string | undefined, fetchSite?: string) {
  if (!host || !/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)) return false;
  if (fetchSite === 'cross-site') return false;
  if (!origin) return true;
  try {
    const url = new URL(origin);
    return ['http:', 'https:'].includes(url.protocol) && url.host.toLowerCase() === host.toLowerCase();
  } catch { return false; }
}

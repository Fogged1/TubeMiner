import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import type {
  AiProviderId,
  AssetVisualMode,
  AspectRatio,
  CharacterArtStyle,
  CustomVectorAsset,
  GeminiVoiceName,
  ProviderKeyStatus,
  RoutingMode,
  StudioSettings,
  StudioSettingsPayload,
  VaultMediaAsset,
} from '../src/shared/types.ts';

import { dataDirectory } from './deployment.ts';
const DATA_ROOT = dataDirectory();
const SETTINGS_FILE = path.resolve(DATA_ROOT, 'studio-settings.json');

const MODEL_SLUG_RE = /^[a-zA-Z0-9._:/-]{2,120}$/;

import { getCurrentAuthUser } from './requestContext.ts';

export function createDefaultStudioSettings(): StudioSettings {
  return {
    profileName: 'Creative Director',
    studioHandle: '@stickmandirector',
    routingMode: 'openrouter-unified',
    autoFallbackToOpenRouter: true,
    taskRouting: {
      director: {
        provider: 'openrouter',
        model: 'google/gemini-2.5-flash',
      },
      vectorSvg: {
        provider: 'openrouter',
        model: 'anthropic/claude-sonnet-5.5',
      },
      image: {
        provider: 'openrouter',
        model: 'google/gemini-2.5-flash-image',
      },
      tts: {
        provider: 'openrouter',
        model: 'heygen/heygen-voice-1-turbo',
        voiceId: 'nadine',
        styleTag: '',
      },
      video: {
        provider: 'openrouter',
        model: 'x-ai/grok-imagine-video-1.5-lite',
      },
    },
    defaults: {
      aspectRatio: '16:9',
      characterArtStyle: 'cartoon-2.5d',
      assetVisualMode: 'premium-ai-image',
      primaryVoice: 'Charon',
    },
    updatedAt: new Date().toISOString(),
  };
}

export function getProviderKeyStatuses(): ProviderKeyStatus[] {
  const hasEnv = (name: string): boolean => {
    const val = process.env[name];
    return typeof val === 'string' && val.trim().length > 8 && !val.startsWith('MY_');
  };

  return [
    {
      id: 'openrouter',
      label: 'OpenRouter (All-In-One Primary)',
      envVar: 'OPENROUTER_API_KEY',
      configured: hasEnv('OPENROUTER_API_KEY'),
      capabilities: ['Script & Direction', 'Full 2D/3D Images', 'Speech TTS (HeyGen)', 'AI Video Clips'],
      description:
        'Single unified API key routing scripts, storyboards, 2D/3D images, HeyGen Voice 1 Turbo speech, and AI video clips (Grok, HeyGen, Gemini Omni, Veo 3.1) from one balance.',
      docsUrl: 'https://openrouter.ai/keys',
    },
    {
      id: 'elevenlabs',
      label: 'ElevenLabs Voiceover (Optional Direct)',
      envVar: 'ELEVENLABS_API_KEY',
      configured: hasEnv('ELEVENLABS_API_KEY'),
      capabilities: ['Direct Studio TTS'],
      description:
        'Optional direct ElevenLabs key if you want to bypass OpenRouter Speech in Custom Mix mode.',
      docsUrl: 'https://elevenlabs.io/app/settings/api-keys',
    },
    {
      id: 'gemini',
      label: 'Google Gemini Direct (Optional Direct)',
      envVar: 'GEMINI_API_KEY',
      configured: hasEnv('GEMINI_API_KEY'),
      capabilities: ['Direct Gemini Video', 'Direct 24kHz TTS', 'Direct Gemini Models'],
      description:
        'Optional direct Google Gemini SDK key for Gemini Direct mode or fallback video/TTS.',
      docsUrl: 'https://aistudio.google.com/apikey',
    },
    {
      id: 'openai',
      label: 'OpenAI Direct',
      envVar: 'OPENAI_API_KEY',
      configured: hasEnv('OPENAI_API_KEY'),
      capabilities: ['Script & Direction', 'GPT-Image-1 Renders', 'HD Voiceover TTS'],
      description:
        'Optional direct key for GPT-4.1 / o4-mini directing, GPT-Image-1 artwork, and OpenAI studio voiceovers.',
      docsUrl: 'https://platform.openai.com/api-keys',
    },
    {
      id: 'anthropic',
      label: 'Anthropic Claude Direct',
      envVar: 'ANTHROPIC_API_KEY',
      configured: hasEnv('ANTHROPIC_API_KEY'),
      capabilities: ['Script & Direction', 'Storyboard & Props', 'AI Suggestions'],
      description:
        'Optional direct key for Claude Sonnet / Haiku comedy writing, tight narrative pacing, and smart prop scouting.',
      docsUrl: 'https://console.anthropic.com/settings/keys',
    },
  ];
}

export function isProviderConfigured(id: AiProviderId): boolean {
  const status = getProviderKeyStatuses().find((p) => p.id === id);
  return Boolean(status?.configured);
}

function normalizeSettingsPatch(
  current: StudioSettings,
  patch: Partial<StudioSettings>
): StudioSettings {
  const defaultVideo = createDefaultStudioSettings().taskRouting.video!;
  const currVideo = current.taskRouting.video || defaultVideo;

  return {
    ...current,
    profileName:
      typeof patch.profileName === 'string' && patch.profileName.trim()
        ? patch.profileName.trim().slice(0, 60)
        : current.profileName,
    studioHandle:
      typeof patch.studioHandle === 'string' && patch.studioHandle.trim()
        ? patch.studioHandle.trim().slice(0, 50)
        : current.studioHandle,
    routingMode:
      patch.routingMode &&
      ['gemini-direct', 'openrouter-unified', 'custom-mix'].includes(patch.routingMode)
        ? patch.routingMode
        : current.routingMode,
    autoFallbackToOpenRouter:
      typeof patch.autoFallbackToOpenRouter === 'boolean'
        ? patch.autoFallbackToOpenRouter
        : current.autoFallbackToOpenRouter,
    taskRouting: {
      director: {
        provider:
          patch.taskRouting?.director?.provider &&
          ['gemini', 'openrouter', 'openai', 'anthropic'].includes(
            patch.taskRouting.director.provider
          )
            ? patch.taskRouting.director.provider
            : current.taskRouting.director.provider,
        model:
          typeof patch.taskRouting?.director?.model === 'string' &&
          MODEL_SLUG_RE.test(patch.taskRouting.director.model.trim())
            ? patch.taskRouting.director.model.trim()
            : current.taskRouting.director.model,
      },
      vectorSvg: {
        provider:
          patch.taskRouting?.vectorSvg?.provider &&
          ['openrouter', 'gemini', 'openai', 'anthropic'].includes(
            patch.taskRouting.vectorSvg.provider
          )
            ? patch.taskRouting.vectorSvg.provider
            : current.taskRouting.vectorSvg?.provider || 'openrouter',
        model:
          typeof patch.taskRouting?.vectorSvg?.model === 'string' &&
          MODEL_SLUG_RE.test(patch.taskRouting.vectorSvg.model.trim())
            ? patch.taskRouting.vectorSvg.model.trim()
            : current.taskRouting.vectorSvg?.model || 'anthropic/claude-sonnet-5.5',
      },
      image: {
        provider:
          patch.taskRouting?.image?.provider &&
          ['gemini', 'openrouter', 'openai'].includes(patch.taskRouting.image.provider)
            ? patch.taskRouting.image.provider
            : current.taskRouting.image.provider,
        model:
          typeof patch.taskRouting?.image?.model === 'string' &&
          MODEL_SLUG_RE.test(patch.taskRouting.image.model.trim())
            ? patch.taskRouting.image.model.trim()
            : current.taskRouting.image.model,
      },
      tts: {
        provider:
          patch.taskRouting?.tts?.provider &&
          ['openrouter', 'gemini', 'openai', 'elevenlabs'].includes(patch.taskRouting.tts.provider)
            ? patch.taskRouting.tts.provider
            : current.taskRouting.tts.provider,
        model:
          typeof patch.taskRouting?.tts?.model === 'string' &&
          MODEL_SLUG_RE.test(patch.taskRouting.tts.model.trim())
            ? patch.taskRouting.tts.model.trim()
            : current.taskRouting.tts.model,
        voiceId:
          typeof patch.taskRouting?.tts?.voiceId === 'string'
            ? patch.taskRouting.tts.voiceId.trim().slice(0, 80)
            : current.taskRouting.tts.voiceId,
        styleTag:
          typeof patch.taskRouting?.tts?.styleTag === 'string'
            ? patch.taskRouting.tts.styleTag.trim().slice(0, 40)
            : current.taskRouting.tts.styleTag || '',
      },
      video: {
        provider:
          patch.taskRouting?.video?.provider &&
          ['openrouter', 'gemini'].includes(patch.taskRouting.video.provider)
            ? patch.taskRouting.video.provider
            : currVideo.provider,
        model:
          typeof patch.taskRouting?.video?.model === 'string' &&
          MODEL_SLUG_RE.test(patch.taskRouting.video.model.trim())
            ? patch.taskRouting.video.model.trim()
            : currVideo.model,
      },
    },
    defaults: {
      aspectRatio:
        patch.defaults?.aspectRatio && ['16:9', '9:16'].includes(patch.defaults.aspectRatio)
          ? patch.defaults.aspectRatio
          : current.defaults.aspectRatio,
      characterArtStyle: patch.defaults?.characterArtStyle || current.defaults.characterArtStyle,
      assetVisualMode:
        patch.defaults?.assetVisualMode &&
        ['premium-ai-image', 'vector-svg', 'external-byo'].includes(patch.defaults.assetVisualMode)
          ? patch.defaults.assetVisualMode
          : current.defaults.assetVisualMode,
      primaryVoice: patch.defaults?.primaryVoice || current.defaults.primaryVoice,
    },
    customVectorAssets: Array.isArray(patch.customVectorAssets)
      ? patch.customVectorAssets.slice(0, 60)
      : Array.isArray(current.customVectorAssets)
        ? current.customVectorAssets.slice(0, 60)
        : [],
    mediaVaultAssets: Array.isArray(patch.mediaVaultAssets)
      ? patch.mediaVaultAssets.slice(0, 120)
      : Array.isArray(current.mediaVaultAssets)
        ? current.mediaVaultAssets.slice(0, 120)
        : [],
    updatedAt: new Date().toISOString(),
  };
}

export function loadStudioSettings(): StudioSettings {
  const fallback = createDefaultStudioSettings();
  try {
    if (!fs.existsSync(SETTINGS_FILE)) {
      return fallback;
    }
    const raw = fs.readFileSync(SETTINGS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StudioSettings>;
    return normalizeSettingsPatch(fallback, parsed);
  } catch {
    return fallback;
  }
}

export function saveStudioSettings(patch: Partial<StudioSettings>): StudioSettingsPayload {
  const current = loadStudioSettings();
  const merged = normalizeSettingsPatch(current, patch);

  try {
    if (!fs.existsSync(DATA_ROOT)) {
      fs.mkdirSync(DATA_ROOT, { recursive: true });
    }
    // Never store any secrets here; only routing & studio display preferences
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(merged, null, 2), 'utf8');
  } catch {
    // Read-only serverless filesystems (e.g. Vercel) persist settings in Supabase profiles instead
  }

  return {
    settings: merged,
    providers: getProviderKeyStatuses(),
  };
}

export function getStudioSettingsPayload(): StudioSettingsPayload {
  return {
    settings: loadStudioSettings(),
    providers: getProviderKeyStatuses(),
  };
}

export async function getStudioSettingsPayloadScoped(
  userId?: string | null,
  fallbackDisplayName?: string
): Promise<StudioSettingsPayload> {
  const base = createDefaultStudioSettings();
  if (userId) {
    const { dbLoadUserSettings, isSupabaseBackendEnabled } = await import('./supabaseAdmin.ts');
    if (isSupabaseBackendEnabled()) {
      const remote = await dbLoadUserSettings(userId).catch(() => null);
      if (remote) {
        const merged = normalizeSettingsPatch(base, remote);
        if (!remote.profileName && fallbackDisplayName) {
          merged.profileName = fallbackDisplayName;
        }
        return {
          settings: merged,
          providers: getProviderKeyStatuses(),
        };
      }
      if (fallbackDisplayName) {
        return {
          settings: { ...base, profileName: fallbackDisplayName },
          providers: getProviderKeyStatuses(),
        };
      }
    }
  }
  return getStudioSettingsPayload();
}

export async function getEffectiveStudioSettings(): Promise<StudioSettings> {
  const user = getCurrentAuthUser();
  if (user?.id) {
    const payload = await getStudioSettingsPayloadScoped(user.id, user.displayName);
    return payload.settings;
  }
  return loadStudioSettings();
}

export async function saveStudioSettingsScoped(
  patch: Partial<StudioSettings>,
  userId?: string | null,
  email?: string
): Promise<StudioSettingsPayload> {
  const currentPayload = await getStudioSettingsPayloadScoped(userId);
  const merged = normalizeSettingsPatch(currentPayload.settings, patch);

  if (userId) {
    const { dbSaveUserSettings, isSupabaseBackendEnabled } = await import('./supabaseAdmin.ts');
    if (isSupabaseBackendEnabled()) {
      await dbSaveUserSettings(userId, merged, email);
      return {
        settings: merged,
        providers: getProviderKeyStatuses(),
      };
    }
  }
  return saveStudioSettings(merged);
}

export async function listUserVectorAssetsScoped(): Promise<CustomVectorAsset[]> {
  const settings = await getEffectiveStudioSettings();
  return Array.isArray(settings.customVectorAssets) ? settings.customVectorAssets : [];
}

export async function saveUserVectorAssetScoped(
  asset: CustomVectorAsset
): Promise<CustomVectorAsset[]> {
  const user = getCurrentAuthUser();
  const current = await listUserVectorAssetsScoped();
  const next = [asset, ...current.filter((a) => a.id !== asset.id)].slice(0, 60);
  await saveStudioSettingsScoped(
    { customVectorAssets: next },
    user?.id ?? null,
    user?.email
  );
  return next;
}

export async function deleteUserVectorAssetScoped(
  assetId: string
): Promise<CustomVectorAsset[]> {
  const user = getCurrentAuthUser();
  const current = await listUserVectorAssetsScoped();
  const next = current.filter((a) => a.id !== assetId);
  await saveStudioSettingsScoped(
    { customVectorAssets: next },
    user?.id ?? null,
    user?.email
  );
  return next;
}

export async function listUserVaultAssetsScoped(): Promise<VaultMediaAsset[]> {
  const settings = await getEffectiveStudioSettings();
  return Array.isArray(settings.mediaVaultAssets) ? settings.mediaVaultAssets : [];
}

export async function saveUserVaultAssetScoped(
  asset: VaultMediaAsset
): Promise<VaultMediaAsset[]> {
  const user = getCurrentAuthUser();
  const current = await listUserVaultAssetsScoped();
  const next = [asset, ...current.filter((a) => a.id !== asset.id)].slice(0, 120);
  await saveStudioSettingsScoped(
    { mediaVaultAssets: next },
    user?.id ?? null,
    user?.email
  );
  return next;
}

export async function deleteUserVaultAssetScoped(
  assetId: string
): Promise<VaultMediaAsset[]> {
  const user = getCurrentAuthUser();
  const current = await listUserVaultAssetsScoped();
  const next = current.filter((a) => a.id !== assetId);
  await saveStudioSettingsScoped(
    { mediaVaultAssets: next },
    user?.id ?? null,
    user?.email
  );
  return next;
}

export async function testProviderConnection(provider: AiProviderId): Promise<{
  ok: boolean;
  provider: AiProviderId;
  latencyMs: number;
  message: string;
}> {
  const started = Date.now();
  try {
    if (provider === 'openrouter') {
      const key = process.env.OPENROUTER_API_KEY?.trim();
      if (!key) {
        return {
          ok: false,
          provider,
          latencyMs: Date.now() - started,
          message: 'OPENROUTER_API_KEY is not set in Settings > Secrets.',
        };
      }
      const res = await fetch('https://openrouter.ai/api/v1/key', {
        headers: { Authorization: `Bearer ${key}` },
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: { label?: string; limit_remaining?: number | null; usage?: number };
        error?: { message?: string };
      };
      if (!res.ok) {
        return {
          ok: false,
          provider,
          latencyMs: Date.now() - started,
          message: json.error?.message || `OpenRouter rejected key (HTTP ${res.status}).`,
        };
      }
      const rem = json.data?.limit_remaining;
      const balanceNote =
        typeof rem === 'number' ? ` · Remaining limit: $${rem.toFixed(2)}` : ' · Active credit balance';
      return {
        ok: true,
        provider,
        latencyMs: Date.now() - started,
        message: `Connected to OpenRouter${balanceNote}`,
      };
    }

    if (provider === 'gemini') {
      const key = process.env.GEMINI_API_KEY?.trim();
      if (!key) {
        return {
          ok: false,
          provider,
          latencyMs: Date.now() - started,
          message: 'GEMINI_API_KEY is not set in Settings > Secrets.',
        };
      }
      const ai = new GoogleGenAI({
        apiKey: key,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: 'Reply with OK',
      });
      return {
        ok: true,
        provider,
        latencyMs: Date.now() - started,
        message: 'Connected to Google Gemini API (active quota verified).',
      };
    }

    if (provider === 'openai') {
      const key = process.env.OPENAI_API_KEY?.trim();
      if (!key) {
        return {
          ok: false,
          provider,
          latencyMs: Date.now() - started,
          message: 'OPENAI_API_KEY is not set in Settings > Secrets.',
        };
      }
      const res = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!res.ok) {
        return {
          ok: false,
          provider,
          latencyMs: Date.now() - started,
          message: `OpenAI API returned HTTP ${res.status}.`,
        };
      }
      return {
        ok: true,
        provider,
        latencyMs: Date.now() - started,
        message: 'Connected to OpenAI Direct API.',
      };
    }

    if (provider === 'anthropic') {
      const key = process.env.ANTHROPIC_API_KEY?.trim();
      if (!key) {
        return {
          ok: false,
          provider,
          latencyMs: Date.now() - started,
          message: 'ANTHROPIC_API_KEY is not set in Settings > Secrets.',
        };
      }
      const res = await fetch('https://api.anthropic.com/v1/models', {
        headers: {
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
      });
      if (!res.ok) {
        return {
          ok: false,
          provider,
          latencyMs: Date.now() - started,
          message: `Anthropic API returned HTTP ${res.status}.`,
        };
      }
      return {
        ok: true,
        provider,
        latencyMs: Date.now() - started,
        message: 'Connected to Anthropic Claude API.',
      };
    }

    if (provider === 'elevenlabs') {
      const key = process.env.ELEVENLABS_API_KEY?.trim();
      if (!key) {
        return {
          ok: false,
          provider,
          latencyMs: Date.now() - started,
          message: 'ELEVENLABS_API_KEY is not set in Settings > Secrets.',
        };
      }
      const res = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
        headers: { 'xi-api-key': key },
      });
      if (!res.ok) {
        return {
          ok: false,
          provider,
          latencyMs: Date.now() - started,
          message: `ElevenLabs API returned HTTP ${res.status}.`,
        };
      }
      return {
        ok: true,
        provider,
        latencyMs: Date.now() - started,
        message: 'Connected to ElevenLabs Voice API.',
      };
    }

    return {
      ok: false,
      provider,
      latencyMs: Date.now() - started,
      message: 'Unsupported provider.',
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      provider,
      latencyMs: Date.now() - started,
      message: raw.length > 220 ? `${raw.slice(0, 220)}…` : raw,
    };
  }
}

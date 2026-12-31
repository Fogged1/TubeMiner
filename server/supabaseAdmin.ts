import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { StudioProject, StudioSettings } from '../src/shared/types.ts';

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const MEDIA_BUCKET = 'studio-media';

let cachedAdmin: SupabaseClient | null = null;

export function isSupabaseBackendEnabled(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseBackendEnabled()) return null;
  if (!cachedAdmin) {
    cachedAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return cachedAdmin;
}

export interface VerifiedAuthUser {
  id: string;
  email: string;
  displayName: string;
}

export async function verifySupabaseBearerToken(
  authHeader: string | undefined
): Promise<VerifiedAuthUser | null> {
  const admin = getSupabaseAdmin();
  if (!admin || !authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) return null;

  const { data, error } = await admin.auth.getUser(match[1].trim());
  if (error || !data?.user) return null;

  const u = data.user;
  const displayName =
    (typeof u.user_metadata?.display_name === 'string' && u.user_metadata.display_name.trim()) ||
    (typeof u.user_metadata?.full_name === 'string' && u.user_metadata.full_name.trim()) ||
    (u.email ? u.email.split('@')[0] : 'Creative Director');

  return {
    id: u.id,
    email: u.email || '',
    displayName,
  };
}

function hydrateProjectDefaults(parsed: StudioProject): StudioProject {
  return {
    ...parsed,
    config: {
      ...parsed.config,
      characterArtStyle: parsed.config?.characterArtStyle || 'classic-stickman',
      assetVisualMode: parsed.config?.assetVisualMode || 'premium-ai-image',
      imageModel: parsed.config?.imageModel || 'gemini-3.1-flash-lite-image',
      imageQuality: parsed.config?.imageQuality || '1K',
      productionMode: parsed.config?.productionMode || 'animated-visual-essay',
      budgetTier: parsed.config?.budgetTier || 'balanced',
      autoCoveragePlanning: parsed.config?.autoCoveragePlanning ?? true,
      contentFormat:
        parsed.config?.contentFormat ||
        ((parsed.config?.targetDurationSec || 60) <= 90
          ? 'short'
          : (parsed.config?.targetDurationSec || 60) >= 600
            ? 'long-form'
            : 'mid-form'),
      kineticCaptions: parsed.config?.kineticCaptions ?? true,
      vfxOverlay: parsed.config?.vfxOverlay || 'auto',
      vfxIntensity: parsed.config?.vfxIntensity ?? 0.55,
      showPropPopIns: parsed.config?.showPropPopIns ?? true,
      beatPunchEnabled: parsed.config?.beatPunchEnabled ?? true,
      sfxImpactShake: parsed.config?.sfxImpactShake ?? true,
    },
    characters: Array.isArray(parsed.characters) ? parsed.characters : [],
    props: Array.isArray(parsed.props) ? parsed.props : [],
    scenes: Array.isArray(parsed.scenes) ? parsed.scenes : [],
    renders: Array.isArray(parsed.renders) ? parsed.renders : [],
    generationLogs: Array.isArray(parsed.generationLogs) ? parsed.generationLogs : [],
  };
}

export async function dbListProjectsForUser(userId: string): Promise<StudioProject[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];

  const { data, error } = await admin
    .from('studio_projects')
    .select('payload')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });

  if (error) {
    throw new Error(`Supabase list projects error: ${error.message}`);
  }
  return (data || [])
    .map((row) => row.payload as StudioProject)
    .filter(Boolean)
    .map(hydrateProjectDefaults);
}

export async function dbGetProjectForUser(
  userId: string,
  projectId: string
): Promise<StudioProject | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;

  const { data, error } = await admin
    .from('studio_projects')
    .select('payload')
    .eq('id', projectId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Supabase get project error: ${error.message}`);
  }
  if (!data?.payload) return null;
  return hydrateProjectDefaults(data.payload as StudioProject);
}

export async function dbSaveProjectForUser(
  userId: string,
  project: StudioProject
): Promise<StudioProject> {
  const admin = getSupabaseAdmin();
  if (!admin) return project;

  const row = {
    id: project.id,
    user_id: userId,
    title: project.title,
    channel_name: project.config.channelName || 'Untitled Channel',
    episode_number: project.episodeNumber || 1,
    status: project.status,
    payload: project,
    created_at: project.createdAt,
    updated_at: project.updatedAt,
  };
  // Service-role operations bypass RLS. Never upsert on a globally unique ID
  // without an ownership filter: a collision must not transfer an existing row.
  const updated = await admin.from('studio_projects').update(row)
    .eq('id', project.id).eq('user_id', userId).select('id').maybeSingle();
  if (updated.error) throw new Error(`Supabase save project error: ${updated.error.message}`);
  if (updated.data) return project;
  const { error } = await admin.from('studio_projects').insert(row);
  if (error) {
    throw new Error(`Supabase save project error: ${error.message}`);
  }
  return project;
}

export async function dbDeleteProjectForUser(
  userId: string,
  projectId: string
): Promise<boolean> {
  const admin = getSupabaseAdmin();
  if (!admin) return false;

  const { error } = await admin
    .from('studio_projects')
    .delete()
    .eq('id', projectId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(`Supabase delete project error: ${error.message}`);
  }
  return true;
}

export async function dbLoadUserSettings(
  userId: string
): Promise<Partial<StudioSettings> | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;

  const { data, error } = await admin
    .from('profiles')
    .select('display_name, studio_handle, settings')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) return null;
  const saved = (data.settings || {}) as Partial<StudioSettings>;
  return {
    ...saved,
    profileName: saved.profileName || data.display_name || undefined,
    studioHandle: saved.studioHandle || data.studio_handle || undefined,
  };
}

export async function dbSaveUserSettings(
  userId: string,
  settings: StudioSettings,
  email?: string
): Promise<void> {
  const admin = getSupabaseAdmin();
  if (!admin) return;

  const { error } = await admin.from('profiles').upsert(
    {
      id: userId,
      email: email || null,
      display_name: settings.profileName,
      studio_handle: settings.studioHandle,
      settings,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );

  if (error) {
    throw new Error(`Supabase save settings error: ${error.message}`);
  }
}

function guessContentType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  return 'application/octet-stream';
}

export async function dbUploadProjectMedia(
  userId: string,
  projectId: string,
  folder: 'audio' | 'assets' | 'renders' | 'exports',
  filename: string,
  data: Buffer | string
): Promise<string> {
  const admin = getSupabaseAdmin();
  if (!admin) {
    throw new Error('Supabase admin client is not configured.');
  }
  const objectPath = `${userId}/${projectId}/${folder}/${filename}`;
  const bytes = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;

  const { error } = await admin.storage.from(MEDIA_BUCKET).upload(objectPath, bytes, {
    contentType: guessContentType(filename),
    upsert: true,
  });

  if (error) {
    throw new Error(`Supabase storage upload failed: ${error.message}`);
  }

  const { data: pub } = admin.storage.from(MEDIA_BUCKET).getPublicUrl(objectPath);
  return pub.publicUrl;
}

export async function dbCreateSignedMediaUploadUrl(
  userId: string,
  projectId: string,
  folder: 'audio' | 'assets' | 'renders' | 'exports',
  filename: string
): Promise<{ signedUrl: string; token: string; path: string; publicUrl: string }> {
  const admin = getSupabaseAdmin();
  if (!admin) {
    throw new Error('Supabase admin client is not configured.');
  }
  const objectPath = `${userId}/${projectId}/${folder}/${filename}`;
  const { data, error } = await admin.storage
    .from(MEDIA_BUCKET)
    .createSignedUploadUrl(objectPath, { upsert: true });

  if (error || !data) {
    throw new Error(`Failed to create signed upload URL: ${error?.message || 'Unknown error'}`);
  }
  const { data: pub } = admin.storage.from(MEDIA_BUCKET).getPublicUrl(objectPath);
  return {
    signedUrl: data.signedUrl,
    token: data.token,
    path: data.path,
    publicUrl: pub.publicUrl,
  };
}


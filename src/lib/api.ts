import type {
  AiProviderId,
  AiSuggestRequest,
  AiSuggestResponse,
  CastAssetSuggestion,
  CharacterArtStyle,
  CharacterProfile,
  CustomVectorAsset,
  OpenRouterSpeechCatalogModel,
  ProjectConfig,
  PropAsset,
  PropBlueprint,
  SfxCue,
  StoryScene,
  StudioProject,
  StudioSettings,
  StudioSettingsPayload,
  VaultMediaAsset,
  VectorArtKitId,
  VectorAssetCategory,
  YoutubeChannelPitchResult,
} from '../shared/types.ts';

import { getAccessToken } from './supabase.ts';

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token = await getAccessToken();
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
    ...init,
  });
  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  if (!isJson) {
    const rawText = await res.text().catch(() => '');
    const lowerRaw = rawText.toLowerCase();
    if (
      res.status === 504 ||
      res.status === 502 ||
      res.status === 503 ||
      lowerRaw.includes('timed out') ||
      lowerRaw.includes('function_invocation_timeout')
    ) {
      throw new Error(
        'TIMEOUT: That generation took longer than our 60-second server window — nothing was lost. Click Generate again to retry, or switch to a faster model in Settings.'
      );
    }
    throw new Error(
      rawText.trim()
        ? `The server returned an unexpected response (HTTP ${res.status}). Your project is safe — please try again.`
        : `Request could not complete (HTTP ${res.status}). Please try again.`
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = (data as { error?: string }).error || `Request failed (${res.status})`;
    if (/timed out|timeout|504/i.test(errMsg)) {
      throw new Error(
        'TIMEOUT: That generation took longer than our 60-second server window — nothing was lost. Click Generate again to retry, or switch to a faster model in Settings.'
      );
    }
    throw new Error(errMsg);
  }
  return data as T;
}

async function runLongTaskViaSupabaseEdge<T>(
  projectId: string,
  params: {
    task: 'script' | 'storyboard' | 'storyboard-act';
    actIndex?: number;
    resetExisting?: boolean;
  },
  fallbackFn: () => Promise<T>
): Promise<T> {
  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '');
  const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

  // If Supabase client env isn't configured (e.g. local-only mode), use standard API route
  if (import.meta.env.VITE_ENABLE_EDGE_RUNNER !== 'true' || !supabaseUrl || !supabaseAnonKey) {
    return fallbackFn();
  }

  let jobPayload: Record<string, unknown>;
  try {
    const prepared = await apiFetch<{ jobPayload: Record<string, unknown> }>(
      `/api/projects/${projectId}/edge/prepare`,
      {
        method: 'POST',
        body: JSON.stringify({
          task: params.task,
          ...(typeof params.actIndex === 'number' ? { actIndex: params.actIndex } : {}),
        }),
      }
    );
    jobPayload = prepared.jobPayload;
  } catch {
    return fallbackFn();
  }

  const token = await getAccessToken();
  if (!token) throw new Error('Sign in before starting an AI job.');
  let edgeRes: Response;
  try {
    edgeRes = await fetch(`${supabaseUrl}/functions/v1/ai-long-runner`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(jobPayload),
    });
  } catch (networkErr) {
    console.warn('[Supabase Edge] Network error:', networkErr);
    throw new Error('The AI job status is unknown. Check your project before retrying to avoid duplicate charges.');
  }

  const edgeData = (await edgeRes.json().catch(() => ({}))) as {
    text?: string;
    modelUsed?: string;
    error?: string;
    missingSecret?: string;
    message?: string;
  };

  if (edgeData.error === 'EDGE_SECRET_MISSING') {
    throw new Error(
      `Supabase Edge Function is deployed, but ${edgeData.missingSecret || 'OPENROUTER_API_KEY'} is not set yet in Supabase Dashboard -> Edge Functions -> Secrets. Add it there so long generations run with a 400s timeout.`
    );
  }

  // Transparently fall back to Vercel only if the Edge Function isn't deployed (404 / local dev)
  if (edgeRes.status === 404) {
    console.warn(
      '[Supabase Edge] Edge function not found (404); falling back to Vercel.'
    );
    return fallbackFn();
  }

  if (!edgeRes.ok || !edgeData.text) {
    throw new Error(
      edgeData.error || edgeData.message || `Supabase Edge AI runner failed (HTTP ${edgeRes.status}).`
    );
  }

  return apiFetch<T>(`/api/projects/${projectId}/edge/commit`, {
    method: 'POST',
    body: JSON.stringify({
      task: params.task,
      text: edgeData.text,
      modelUsed: edgeData.modelUsed || 'edge',
      ...(typeof params.actIndex === 'number' ? { actIndex: params.actIndex } : {}),
      ...(typeof params.resetExisting === 'boolean' ? { resetExisting: params.resetExisting } : {}),
    }),
  });
}

export const studioApi = {
  setupHealth: () => apiFetch<{ ok: boolean; mode: string; configurationErrors: string[]; supabaseEnabled: boolean }>('/api/health'),
  saveLocalProviderKey: (provider: AiProviderId, key: string) => apiFetch<{ ok: boolean }>('/api/setup/provider-key', { method: 'PUT', body: JSON.stringify({ provider, key }) }),
  listProjects: () => apiFetch<{ projects: StudioProject[] }>('/api/projects'),

  getProject: (id: string) => apiFetch<{ project: StudioProject }>(`/api/projects/${id}`),

  createProject: (payload: {
    title: string;
    config?: Partial<ProjectConfig>;
    cloneFromId?: string;
  }) =>
    apiFetch<{ project: StudioProject }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateProject: (id: string, patch: Partial<StudioProject>) =>
    apiFetch<{ project: StudioProject }>(`/api/projects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteProject: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/projects/${id}`, {
      method: 'DELETE',
    }),

  generateScript: (id: string) =>
    runLongTaskViaSupabaseEdge<{ project: StudioProject; portraitWarning?: string }>(
      id,
      { task: 'script' },
      () =>
        apiFetch<{ project: StudioProject; portraitWarning?: string }>(
          `/api/projects/${id}/generate/script`,
          { method: 'POST' }
        )
    ),

  generateStoryboard: (id: string) =>
    runLongTaskViaSupabaseEdge<{ project: StudioProject; needsImageRender?: boolean }>(
      id,
      { task: 'storyboard' },
      () =>
        apiFetch<{ project: StudioProject; needsImageRender?: boolean }>(
          `/api/projects/${id}/generate/storyboard`,
          { method: 'POST' }
        )
    ),

  generateStoryboardAct: (id: string, actIndex: number, resetExisting: boolean) =>
    runLongTaskViaSupabaseEdge<{
      project: StudioProject;
      actNumber: number;
      actSceneCount: number;
      needsImageRender?: boolean;
    }>(
      id,
      { task: 'storyboard-act', actIndex, resetExisting },
      () =>
        apiFetch<{
          project: StudioProject;
          actNumber: number;
          actSceneCount: number;
          needsImageRender?: boolean;
        }>(
          `/api/projects/${id}/generate/storyboard-act`,
          {
            method: 'POST',
            body: JSON.stringify({ actIndex, resetExisting }),
          }
        )
    ),

  regenerateSceneArt: (projectId: string, sceneId: string, note?: string) =>
    apiFetch<{ project: StudioProject }>(
      `/api/projects/${projectId}/scenes/${sceneId}/regenerate-art`,
      {
        method: 'POST',
        body: JSON.stringify({ note }),
      }
    ),

  buildVectorScene: (
    projectId: string,
    sceneId: string,
    note?: string,
    sceneOverride?: Partial<StoryScene>
  ) =>
    apiFetch<{ project: StudioProject }>(
      `/api/projects/${projectId}/scenes/${sceneId}/build-vector-scene`,
      {
        method: 'POST',
        body: JSON.stringify({ note, sceneOverride }),
      }
    ),

  generateCustomVectorAsset: (
    projectId: string,
    payload: {
      title?: string;
      category: VectorAssetCategory;
      prompt: string;
      suggestionId?: string;
      svgModel?: string;
      assignCharacterId?: string;
    }
  ) =>
    apiFetch<{
      project: StudioProject;
      asset: CustomVectorAsset;
      modelUsed?: string;
      userVectorAssets?: CustomVectorAsset[];
    }>(`/api/projects/${projectId}/vector-assets/generate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  scoutVectorAssets: (projectId: string) =>
    apiFetch<{ project: StudioProject }>(`/api/projects/${projectId}/vector-assets/scout`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  listUserVectorAssets: () => apiFetch<{ assets: CustomVectorAsset[] }>('/api/vector-assets'),

  generateUserVectorAsset: (payload: {
    title?: string;
    category: VectorAssetCategory;
    prompt: string;
    artKitId?: VectorArtKitId;
    projectId?: string;
    suggestionId?: string;
    svgModel?: string;
  }) =>
    apiFetch<{
      asset: CustomVectorAsset;
      assets: CustomVectorAsset[];
      project?: StudioProject;
      modelUsed?: string;
      estimatedCostUsd: number;
    }>('/api/vector-assets/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUserVectorAsset: (
    assetId: string,
    payload: { category?: VectorAssetCategory; title?: string; projectId?: string }
  ) =>
    apiFetch<{
      asset: CustomVectorAsset;
      assets: CustomVectorAsset[];
      project?: StudioProject;
    }>(`/api/vector-assets/${assetId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteUserVectorAsset: (assetId: string) =>
    apiFetch<{ assets: CustomVectorAsset[] }>(`/api/vector-assets/${assetId}`, {
      method: 'DELETE',
    }),

  generateSceneImage: (
    projectId: string,
    sceneId: string,
    note?: string,
    sceneOverride?: Partial<StoryScene>
  ) =>
    apiFetch<{ project: StudioProject }>(
      `/api/projects/${projectId}/scenes/${sceneId}/generate-image`,
      {
        method: 'POST',
        body: JSON.stringify({ note, sceneOverride }),
      }
    ),

  generateSceneImagesBatch: (projectId: string, onlyMissing = false) =>
    apiFetch<{ project: StudioProject; generatedCount: number }>(
      `/api/projects/${projectId}/scenes/generate-images-batch`,
      {
        method: 'POST',
        body: JSON.stringify({ onlyMissing }),
      }
    ),

  uploadSceneImage: (projectId: string, sceneId: string, dataUrl: string) =>
    apiFetch<{ project: StudioProject }>(
      `/api/projects/${projectId}/scenes/${sceneId}/upload-image`,
      {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      }
    ),

  generateSceneVideo: async (
    projectId: string,
    sceneId: string,
    payload?: { durationSec?: number; customMotionPrompt?: string; videoModel?: string }
  ): Promise<{ project: StudioProject }> => {
    const initial = await apiFetch<{
      project?: StudioProject;
      pending?: boolean;
      jobId?: string;
      modelUsed?: string;
      durationSec?: number;
      estimatedCostUsd?: number;
    }>(`/api/projects/${projectId}/scenes/${sceneId}/generate-video`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    });

    if (initial.project && !initial.pending) {
      return { project: initial.project };
    }

    if (initial.pending && initial.jobId) {
      return studioApi.pollSceneVideoJob(projectId, sceneId, initial.jobId, {
        modelUsed: initial.modelUsed,
        durationSec: initial.durationSec,
        estimatedCostUsd: initial.estimatedCostUsd,
      });
    }

    throw new Error('Unexpected response from video generation endpoint.');
  },

  pollSceneVideoJob: async (
    projectId: string,
    sceneId: string,
    jobId: string,
    meta?: { modelUsed?: string; durationSec?: number; estimatedCostUsd?: number }
  ): Promise<{ project: StudioProject }> => {
    const params = new URLSearchParams();
    if (meta?.modelUsed) params.set('modelUsed', meta.modelUsed);
    if (meta?.durationSec) params.set('durationSec', String(meta.durationSec));
    if (meta?.estimatedCostUsd !== undefined) {
      params.set('estimatedCostUsd', String(meta.estimatedCostUsd));
    }
    const qs = params.toString();
    const url = `/api/projects/${projectId}/scenes/${sceneId}/video-job/${encodeURIComponent(jobId)}${qs ? `?${qs}` : ''}`;

    for (let attempt = 0; attempt < 55; attempt++) {
      const polled = await apiFetch<{ pending?: boolean; project?: StudioProject }>(url);
      if (polled.project) {
        return { project: polled.project };
      }
      await new Promise((r) => setTimeout(r, 6000));
    }
    throw new Error(
      'OpenRouter video generation is still processing. Your job ID is saved — reopen or refresh this project in a minute to claim the finished clip.'
    );
  },

  uploadSceneVideo: (projectId: string, sceneId: string, dataUrl: string, filename: string) =>
    apiFetch<{ project: StudioProject }>(
      `/api/projects/${projectId}/scenes/${sceneId}/upload-video`,
      {
        method: 'POST',
        body: JSON.stringify({ dataUrl, filename }),
      }
    ),

  removeSceneVideo: (projectId: string, sceneId: string) =>
    apiFetch<{ project: StudioProject }>(
      `/api/projects/${projectId}/scenes/${sceneId}/video`,
      {
        method: 'DELETE',
      }
    ),

  splitLongScenes: (projectId: string, thresholdSec = 7.5) =>
    apiFetch<{ project: StudioProject; splitCount: number; usedAiDirector?: boolean }>(
      `/api/projects/${projectId}/scenes/split-long-beats`,
      {
        method: 'POST',
        body: JSON.stringify({ thresholdSec }),
      }
    ),

  generateSceneAudio: (projectId: string, sceneId: string) =>
    apiFetch<{ project: StudioProject }>(
      `/api/projects/${projectId}/scenes/${sceneId}/generate-audio`,
      {
        method: 'POST',
      }
    ),

  uploadSceneAudio: (projectId: string, sceneId: string, dataUrl: string, filename: string) =>
    apiFetch<{ project: StudioProject }>(
      `/api/projects/${projectId}/scenes/${sceneId}/upload-audio`,
      {
        method: 'POST',
        body: JSON.stringify({ dataUrl, filename }),
      }
    ),

  uploadMasterAudio: (projectId: string, dataUrl: string, filename: string) =>
    apiFetch<{ project: StudioProject }>(`/api/projects/${projectId}/upload-master-audio`, {
      method: 'POST',
      body: JSON.stringify({ dataUrl, filename }),
    }),

  deleteMasterAudio: (projectId: string) =>
    apiFetch<{ project: StudioProject }>(`/api/projects/${projectId}/master-audio`, {
      method: 'DELETE',
    }),

  generateAudioBatch: (projectId: string, onlyMissing = true) =>
    apiFetch<{ project: StudioProject; voicedCount: number }>(
      `/api/projects/${projectId}/generate/audio-batch`,
      {
        method: 'POST',
        body: JSON.stringify({ onlyMissing }),
      }
    ),

  createCharacter: (
    projectId: string,
    payload: {
      name?: string;
      role?: string;
      prompt: string;
      artStyle: CharacterArtStyle;
      styleReference?: string;
      isMainCharacter: boolean;
      generateFullImage?: boolean;
      referenceDataUrl?: string;
    }
  ) =>
    apiFetch<{ project: StudioProject; character: CharacterProfile }>(
      `/api/projects/${projectId}/characters/create`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  suggestCastAsset: (
    projectId: string,
    kind: 'character' | 'prop',
    excludeNames: string[] = []
  ) =>
    apiFetch<{ suggestion: CastAssetSuggestion; modelUsed: string }>(
      `/api/projects/${projectId}/cast-asset/suggest`,
      {
        method: 'POST',
        body: JSON.stringify({ kind, excludeNames }),
      }
    ),

  generateCharacterImage: (
    projectId: string,
    charId: string,
    payload?: { promptOverride?: string; artStyle?: CharacterArtStyle; styleReference?: string }
  ) =>
    apiFetch<{ project: StudioProject }>(
      `/api/projects/${projectId}/characters/${charId}/generate-image`,
      {
        method: 'POST',
        body: JSON.stringify(payload || {}),
      }
    ),

  uploadCharacterImage: (projectId: string, charId: string, dataUrl: string) =>
    apiFetch<{ project: StudioProject; visionUpdated?: boolean; visionSummary?: string }>(
      `/api/projects/${projectId}/characters/${charId}/upload-image`,
      {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      }
    ),

  scoutProps: (projectId: string) =>
    apiFetch<{ blueprints: PropBlueprint[]; modelUsed: string }>(
      `/api/projects/${projectId}/props/scout`,
      {
        method: 'POST',
      }
    ),

  forgePropsBatch: (
    projectId: string,
    blueprints: PropBlueprint[],
    generateFullImages: boolean
  ) =>
    apiFetch<{ project: StudioProject; forgedCount: number }>(
      `/api/projects/${projectId}/props/forge-batch`,
      {
        method: 'POST',
        body: JSON.stringify({ blueprints, generateFullImages }),
      }
    ),

  createProp: (
    projectId: string,
    payload: {
      name?: string;
      category?: string;
      prompt: string;
      artStyle: CharacterArtStyle;
      styleReference?: string;
      actNumbers?: number[];
      linkedCastIds?: string[];
      sceneRelevance?: string;
      imagePrompt?: string;
      generateFullImage?: boolean;
      referenceDataUrl?: string;
    }
  ) =>
    apiFetch<{ project: StudioProject; prop: PropAsset }>(
      `/api/projects/${projectId}/props/create`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  listVaultAssets: () => apiFetch<{ assets: VaultMediaAsset[] }>('/api/vault'),

  deleteVaultAsset: (assetId: string) =>
    apiFetch<{ assets: VaultMediaAsset[] }>(`/api/vault/${encodeURIComponent(assetId)}`, {
      method: 'DELETE',
    }),

  importVaultAsset: (
    projectId: string,
    payload: { assetId: string; asMainLead?: boolean; actNumbers?: number[] }
  ) =>
    apiFetch<{ project: StudioProject; importedName: string; importedKind: 'character' | 'prop' }>(
      `/api/projects/${projectId}/vault/import`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  generatePropImage: (
    projectId: string,
    propId: string,
    payload?: { styleReference?: string }
  ) =>
    apiFetch<{ project: StudioProject }>(
      `/api/projects/${projectId}/props/${propId}/generate-image`,
      {
        method: 'POST',
        body: JSON.stringify(payload || {}),
      }
    ),

  uploadPropImage: (projectId: string, propId: string, dataUrl: string) =>
    apiFetch<{ project: StudioProject }>(
      `/api/projects/${projectId}/props/${propId}/upload-image`,
      {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      }
    ),

  suggestIdea: (projectId: string, payload: AiSuggestRequest) =>
    apiFetch<{ suggestion: AiSuggestResponse }>(`/api/projects/${projectId}/ai/suggest`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  suggestNewEpisode: (payload: {
    field: 'all' | 'concept' | 'title' | 'topicPrompt' | 'channelName' | 'channelPromise';
    isNewChannel: boolean;
    channelName?: string;
    channelPromise?: string;
    nicheCategory?: string;
    roughConcept?: string;
    previousConcepts?: string[];
    languageSimplicity?: 'ultra-simple' | 'everyday-human' | 'storyteller-rich';
    styleId?: string;
    characterArtStyle?: CharacterArtStyle;
    aspectRatio?: string;
    targetDurationSec?: number;
    currentTitle?: string;
    currentTopicPrompt?: string;
    existingEpisodeTitles?: string[];
    existingCastNames?: string[];
    inspirationContext?: string;
  }) =>
    apiFetch<{
      suggestion: {
        channelName?: string;
        channelPromise?: string;
        nicheCategory?: string;
        title?: string;
        topicPrompt?: string;
        summary: string;
        updatedFields: string[];
        modelUsed: string;
      };
    }>('/api/ai/suggest-new-episode', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  analyzeYoutubeChannel: (payload: {
    youtubeUrl: string;
    previousChannelNames?: string[];
    previousAngles?: string[];
    languageSimplicity?: 'ultra-simple' | 'everyday-human' | 'storyteller-rich';
  }) =>
    apiFetch<{ pitch: YoutubeChannelPitchResult }>('/api/ai/analyze-youtube-channel', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  renderMp4: (projectId: string) =>
    apiFetch<{ project: StudioProject }>(`/api/projects/${projectId}/render`, {
      method: 'POST',
    }),

  saveBrowserRender: async (
    projectId: string,
    payload: {
      blob: Blob;
      fileExt: 'mp4' | 'webm';
      durationSec: number;
      resolution: string;
      aspectRatio: '16:9' | '9:16';
      fileSizeBytes: number;
    }
  ): Promise<{ project: StudioProject }> => {
    const prep = await apiFetch<{
      mode: 'supabase-signed' | 'local-upload';
      renderId: string;
      filename: string;
      signedUrl?: string;
      token?: string;
      publicUrl?: string;
    }>(`/api/projects/${projectId}/renders/upload-url`, {
      method: 'POST',
      body: JSON.stringify({ fileExt: payload.fileExt }),
    });

    let finalVideoUrl = prep.publicUrl || '';

    if (prep.mode === 'supabase-signed' && prep.signedUrl) {
      // Upload directly from browser to Supabase Storage (bypasses Vercel 4.5MB serverless body cap!)
      const uploadRes = await fetch(prep.signedUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': payload.blob.type || (payload.fileExt === 'mp4' ? 'video/mp4' : 'video/webm'),
          'x-upsert': 'true',
        },
        body: payload.blob,
      });
      if (!uploadRes.ok) {
        const errText = await uploadRes.text().catch(() => '');
        throw new Error(
          `Failed to upload rendered video to cloud storage (HTTP ${uploadRes.status}${errText ? `: ${errText.slice(0, 120)}` : ''}).`
        );
      }
    } else {
      // Local dev fallback: convert blob to data URL and save via local endpoint
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read rendered video blob.'));
        reader.readAsDataURL(payload.blob);
      });
      const localRes = await apiFetch<{ publicUrl: string }>(
        `/api/projects/${projectId}/renders/upload-local`,
        {
          method: 'POST',
          body: JSON.stringify({ filename: prep.filename, dataUrl }),
        }
      );
      finalVideoUrl = localRes.publicUrl;
    }

    return apiFetch<{ project: StudioProject }>(`/api/projects/${projectId}/renders/register`, {
      method: 'POST',
      body: JSON.stringify({
        renderId: prep.renderId,
        videoUrl: finalVideoUrl,
        durationSec: payload.durationSec,
        resolution: payload.resolution,
        aspectRatio: payload.aspectRatio,
        fileSizeBytes: payload.fileSizeBytes,
        fileExt: payload.fileExt,
      }),
    });
  },

  downloadExport: async (
    projectId: string,
    kind: 'srt' | 'vtt' | 'manifest' | 'mode-a-prompts',
    filename: string
  ): Promise<void> => {
    const token = await getAccessToken();
    const res = await fetch(`/api/projects/${projectId}/export/${kind}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      throw new Error(`Export failed (HTTP ${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },

  generatePublishingKit: (
    projectId: string,
    thumbnailAspectRatio?: '16:9' | '9:16',
    revisionNote?: string
  ) =>
    apiFetch<{ project: StudioProject }>(`/api/projects/${projectId}/generate/publishing`, {
      method: 'POST',
      body: JSON.stringify({
        thumbnailAspectRatio,
        ...(revisionNote?.trim() ? { revisionNote: revisionNote.trim() } : {}),
      }),
    }),

  downloadPublishingThumbnail: async (projectId: string, filename: string) => {
    const token = await getAccessToken();
    const res = await fetch(`/api/projects/${projectId}/publishing/thumbnail-download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) {
      throw new Error(`Thumbnail download failed (HTTP ${res.status}).`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },

  getSettings: () => apiFetch<StudioSettingsPayload>('/api/settings'),

  getOpenRouterSpeechCatalog: (model = 'heygen/heygen-voice-1-turbo') =>
    apiFetch<{ catalog: OpenRouterSpeechCatalogModel }>(
      `/api/settings/openrouter-speech-catalog?model=${encodeURIComponent(model)}`
    ),

  updateSettings: (patch: Partial<StudioSettings>) =>
    apiFetch<StudioSettingsPayload>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  testProvider: (provider: AiProviderId) =>
    apiFetch<{ ok: boolean; provider: AiProviderId; latencyMs: number; message: string }>(
      '/api/settings/test-provider',
      {
        method: 'POST',
        body: JSON.stringify({ provider }),
      }
    ),
};

export function svgToDataUrl(svgCode: string): string {
  const clean = (svgCode || '').trim();
  if (!clean.startsWith('<svg')) return '';
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
}

export function formatTimecode(totalSec: number): string {
  const safe = Math.max(0, totalSec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const STATUS_LABELS: Record<
  StudioProject['status'],
  { label: string; colorClass: string; barColor: string }
> = {
  draft: { label: 'Draft', colorClass: 'text-[#6E6E73]', barColor: '#C7C7CC' },
  scripted: { label: 'Scripted', colorClass: 'text-[#2563EB]', barColor: '#7CB3F5' },
  storyboarded: { label: 'Storyboard Ready', colorClass: 'text-[#C25E00]', barColor: '#F6B756' },
  voiced: { label: 'Voiced', colorClass: 'text-[#6D28D9]', barColor: '#C4A1F5' },
  approved: { label: 'Sample Approved', colorClass: 'text-[#0E7490]', barColor: '#74D2E7' },
  rendered: { label: 'Rendered MP4', colorClass: 'text-[#15803D]', barColor: '#6EE7A8' },
};

// Lightweight WebAudio procedural SFX for the real-time Preview Stage
let sharedCtx: AudioContext | null = null;
export function playWebAudioSfx(cue: SfxCue, volume = 0.6): void {
  if (cue === 'none' || volume <= 0.01) return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedCtx) sharedCtx = new AudioCtx();
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume();
    }
    const ctx = sharedCtx;
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.connect(ctx.destination);

    if (cue === 'pop' || cue === 'tap' || cue === 'chime' || cue === 'thud' || cue === 'tension-hit') {
      const osc = ctx.createOscillator();
      osc.connect(gain);
      if (cue === 'pop') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.exponentialRampToValueAtTime(220, now + 0.12);
        gain.gain.setValueAtTime(volume * 0.4, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.start(now);
        osc.stop(now + 0.15);
      } else if (cue === 'tap') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(720, now);
        gain.gain.setValueAtTime(volume * 0.35, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.start(now);
        osc.stop(now + 0.09);
      } else if (cue === 'chime') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, now);
        gain.gain.setValueAtTime(volume * 0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc.start(now);
        osc.stop(now + 0.46);
      } else if (cue === 'thud') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(125, now);
        osc.frequency.exponentialRampToValueAtTime(38, now + 0.28);
        gain.gain.setValueAtTime(volume * 0.55, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.32);
      } else {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(72, now);
        gain.gain.setValueAtTime(volume * 0.25, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
        osc.start(now);
        osc.stop(now + 0.42);
      }
    } else {
      // Filtered noise for paper / whoosh / glitch
      const bufferSize = Math.floor(ctx.sampleRate * 0.25);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.45));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = cue === 'glitch' ? 'bandpass' : 'lowpass';
      filter.frequency.setValueAtTime(cue === 'whoosh' ? 900 : 1800, now);
      noise.connect(filter);
      filter.connect(gain);
      gain.gain.setValueAtTime(volume * 0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      noise.start(now);
    }
  } catch {
    // Audio playback optional in restricted browser contexts
  }
}

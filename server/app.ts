import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { deploymentConfig, isLocalRequest, saveLocalProviderKey } from './deployment.ts';
import {
  buildAutopilotManifest,
  buildSubtitles,
  createNewProjectScoped,
  deleteProjectScoped,
  getProjectScoped,
  listProjectsScoped,
  resolveProjectMediaPath,
  saveProjectMediaScoped,
  saveProjectScoped,
} from './storage.ts';
import sharp from 'sharp';
import { getCurrentAuthUser, runWithAuthUser } from './requestContext.ts';
import {
  dbCreateSignedMediaUploadUrl,
  isSupabaseBackendEnabled,
  verifySupabaseBearerToken,
} from './supabaseAdmin.ts';
import {
  analyzeUploadedCharacterImage,
  analyzeYoutubeChannelAndPitchAlternative,
  buildSceneVideoMotionPrompt,
  buildVectorSceneWithAi,
  expandLongScenesWithDirector,
  generateCharacterRasterPortrait,
  generateContextAwareIdea,
  generateCustomCharacter,
  generateCustomProp,
  generateCustomVectorAssetWithAi,
  generatePropRasterImage,
  generatePublishingKit,
  generateSceneAnimatedVideo,
  generateSceneRasterImage,
  generateSceneVoiceover,
  generateScriptAndCast,
  generateStoryboardAndArt,
  regenerateSingleSceneArt,
  runCommitEdgeJob,
  runPrepareEdgeJob,
  scoutSmartPropsFromStory,
  scoutVectorAssetsForScript,
  suggestMissingCastOrProp,
  suggestNewEpisodeIdea,
  type MultimodalImageRef,
  type NewEpisodeSuggestPayload,
} from './gemini.ts';
import { inspectYoutubeChannel } from './youtube.ts';
import {
  convertAudioBufferTo24kWav,
  normalizeUploadedVideoBuffer,
  renderProjectMp4,
} from './renderer.ts';
import {
  computeVisualStyleKey,
  createDefaultConfig,
  getCharacterArtStyleById,
  getStyleById,
} from '../src/shared/catalog.ts';
import {
  getProjectProductionEngine,
  getVectorArtKitById,
  isVectorProject,
} from '../src/shared/vectorLibrary.ts';
import type {
  AiProviderId,
  AiSuggestRequest,
  CharacterArtStyle,
  CustomVectorAsset,
  ProjectConfig,
  PropBlueprint,
  RenderRecord,
  StoryScene,
  StudioProject,
  StudioSettings,
  StyleId,
  VaultAssetCategory,
  VaultMediaAsset,
  VectorArtKitId,
  VectorAssetCategory,
} from '../src/shared/types.ts';
import {
  deleteUserVaultAssetScoped,
  deleteUserVectorAssetScoped,
  getEffectiveStudioSettings,
  getStudioSettingsPayloadScoped,
  isProviderConfigured,
  listUserVaultAssetsScoped,
  listUserVectorAssetsScoped,
  saveStudioSettingsScoped,
  saveUserVaultAssetScoped,
  saveUserVectorAssetScoped,
  testProviderConnection,
} from './settings.ts';
import {
  downloadOpenRouterVideoBytes,
  fetchOpenRouterSpeechModelCatalog,
  pollOpenRouterVideoJob,
  submitOpenRouterVideoJob,
} from './providers.ts';

async function compressToWebpAsset(
  buffer: Buffer,
  fallbackExt = 'png'
): Promise<{ buffer: Buffer; ext: string }> {
  try {
    const webp = await sharp(buffer)
      .rotate()
      .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 84, effort: 4 })
      .toBuffer();
    return { buffer: webp, ext: 'webp' };
  } catch {
    return { buffer, ext: fallbackExt };
  }
}

async function archiveAssetToUserVault(params: {
  project: StudioProject;
  category: VaultAssetCategory;
  assetId: string;
  name: string;
  roleOrCategory: string;
  imageBuffer: Buffer;
  ext: string;
  visualSignature: string;
  accentProp?: string;
  imagePrompt?: string;
  artStyle?: CharacterArtStyle;
  effectiveConfig?: ProjectConfig;
}): Promise<void> {
  try {
    const cfg = params.effectiveConfig || params.project.config;
    const style = getStyleById(cfg.styleId);
    const isStyleFocused = (cfg.mediaDirectionMode || 'character-focused') === 'style-focused';
    const artPreset = getCharacterArtStyleById(
      params.artStyle || cfg.characterArtStyle || 'cartoon-3d-pixar'
    );
    const styleLabel = isStyleFocused
      ? `${style.code} · ${style.name}`
      : `${artPreset.label} (${style.code})`;
    const safeId = params.assetId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const vaultId = `vault_${params.category}_${safeId}`;
    const fname = `${vaultId}.${params.ext}`;
    const vaultImageUrl = await saveProjectMediaScoped('vault', 'assets', fname, params.imageBuffer);

    const entry: VaultMediaAsset = {
      id: vaultId,
      category: params.category,
      name: params.name.trim() || 'Untitled Asset',
      roleOrCategory: params.roleOrCategory.trim() || (params.category === 'prop' ? 'Prop' : 'Character'),
      channelName: (cfg.channelName || params.project.title || 'My Channel').trim(),
      styleLabel,
      styleId: cfg.styleId,
      artStyle: params.artStyle || cfg.characterArtStyle,
      imageUrl: vaultImageUrl,
      visualSignature: params.visualSignature,
      accentProp: params.accentProp,
      imagePrompt: params.imagePrompt,
      sourceProjectId: params.project.id,
      sourceProjectTitle: params.project.title,
      createdAt: new Date().toISOString(),
    };
    await saveUserVaultAssetScoped(entry);
  } catch (err) {
    console.warn('[Vault Archive Skipped]', err instanceof Error ? err.message : err);
  }
}

function resolveAssetDirectionConfig(
  project: StudioProject,
  styleReference?: string,
  fallbackArtStyle?: CharacterArtStyle
): { effectiveConfig: ProjectConfig; effectiveArtStyle: CharacterArtStyle; useMainLeadRef: boolean } {
  const ref = (styleReference || '').trim();
  const defaultArtStyle = fallbackArtStyle || project.config.characterArtStyle || 'cartoon-3d-pixar';

  if (!ref || ref === 'match-main-lead') {
    return {
      effectiveConfig: project.config,
      effectiveArtStyle: defaultArtStyle,
      useMainLeadRef: true,
    };
  }

  if (ref.startsWith('style:')) {
    const styleId = ref.slice('style:'.length) as StyleId;
    return {
      effectiveConfig: {
        ...project.config,
        styleId,
        mediaDirectionMode: 'style-focused',
      },
      effectiveArtStyle: defaultArtStyle,
      useMainLeadRef: styleId === project.config.styleId,
    };
  }

  const chosenArtStyle = ref as CharacterArtStyle;
  return {
    effectiveConfig: {
      ...project.config,
      characterArtStyle: chosenArtStyle,
      mediaDirectionMode: 'character-focused',
    },
    effectiveArtStyle: chosenArtStyle,
    useMainLeadRef: false,
  };
}

function mergeCustomVectorAssets(
  projectAssets: CustomVectorAsset[] = [],
  userAssets: CustomVectorAsset[] = []
): CustomVectorAsset[] {
  const seen = new Set<string>();
  const out: CustomVectorAsset[] = [];
  for (const a of [...projectAssets, ...userAssets]) {
    if (!a?.id || seen.has(a.id)) continue;
    seen.add(a.id);
    out.push(a);
  }
  return out;
}

async function readMediaAsMultimodalRef(
  projectId: string,
  mediaUrl: string | undefined,
  label: string
): Promise<MultimodalImageRef | null> {
  if (!mediaUrl) return null;
  if (/^https?:\/\//i.test(mediaUrl)) {
    try {
      const resp = await fetch(mediaUrl);
      if (!resp.ok) return null;
      const buf = Buffer.from(await resp.arrayBuffer());
      const ct = resp.headers.get('content-type') || 'image/png';
      const mimeType = ct.split(';')[0].trim();
      return { label, mimeType, base64: buf.toString('base64') };
    } catch {
      return null;
    }
  }
  const filename = path.basename(mediaUrl);
  const fullPath = resolveProjectMediaPath(projectId, 'assets', filename);
  if (!fullPath) return null;
  try {
    const buf = fs.readFileSync(fullPath);
    const ext = path.extname(filename).toLowerCase();
    const mimeType =
      ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/png';
    return { label, mimeType, base64: buf.toString('base64') };
  } catch {
    return null;
  }
}

async function collectSceneReferences(
  project: StudioProject,
  scene: StoryScene
): Promise<MultimodalImageRef[]> {
  const refs: MultimodalImageRef[] = [];
  const isStyleFocused = project.config.mediaDirectionMode === 'style-focused';
  const isTimelineScroll = project.config.productionMode === 'timeline-scroll-strip';

  // TIMELINE SIDE-SCROLL CHAINED CONSISTENCY:
  // Lock every panel to BOTH Panel 1 (Day 1 Master Character & World Anchor) AND Panel N-1 (Immediate Previous Day)
  // so character, camera framing, and surroundings stay 100% consistent while atmosphere & story details evolve naturally!
  if (isTimelineScroll) {
    const ordered = [...project.scenes].sort((a, b) => a.index - b.index);
    const curPos = ordered.findIndex((s) => s.id === scene.id);
    const day1Scene = ordered[0];
    if (day1Scene && day1Scene.id !== scene.id && day1Scene.customImageUrl) {
      const day1Ref = await readMediaAsMultimodalRef(
        project.id,
        day1Scene.customImageUrl,
        `DAY 1 MASTER ANCHOR (${day1Scene.timelineBadge || 'Panel 1'}) — KEEP THE EXACT SAME CHARACTER FACE, BODY, ART STYLE, CAMERA ANGLE, AND CORE SURROUNDING LOCATION; evolve only atmosphere, wear, lighting, and props for ${scene.timelineBadge || `Panel ${scene.index}`}`
      );
      if (day1Ref) refs.push(day1Ref);
    }
    if (curPos > 1) {
      // Find the closest preceding rendered panel (normally Panel N-1)
      let prevRendered: StoryScene | undefined;
      for (let i = curPos - 1; i >= 1; i--) {
        if (ordered[i]?.customImageUrl) {
          prevRendered = ordered[i];
          break;
        }
      }
      if (prevRendered?.customImageUrl) {
        const prevRef = await readMediaAsMultimodalRef(
          project.id,
          prevRendered.customImageUrl,
          `IMMEDIATE PREVIOUS PANEL (${prevRendered.timelineBadge || `Panel ${prevRendered.index}`}) — continue visual progression seamlessly from this exact state into ${scene.timelineBadge || `Panel ${scene.index}`}`
        );
        if (prevRef) refs.push(prevRef);
      }
    }
  }

  // In Style-Focused mode, anchor world/background style consistency using the first rendered frame of this episode
  if (!isTimelineScroll && isStyleFocused) {
    const activeStyleKey = computeVisualStyleKey(project.config);
    const styleAnchorScene = project.scenes.find(
      (s) =>
        s.id !== scene.id &&
        s.customImageUrl &&
        (!s.generatedForStyleKey || s.generatedForStyleKey === activeStyleKey)
    );
    if (styleAnchorScene?.customImageUrl) {
      const worldRef = await readMediaAsMultimodalRef(
        project.id,
        styleAnchorScene.customImageUrl,
        `WORLD & BACKGROUND VISUAL STYLE REFERENCE (${project.config.styleId}) — match brushwork, lighting, color palette, and artistic medium ONLY; compose a completely new shot layout for the current scene`
      );
      if (worldRef) refs.push(worldRef);
    }
  }

  const activeChars = scene.castIds?.length
    ? project.characters.filter((c) => scene.castIds?.includes(c.id))
    : isStyleFocused
      ? []
      : project.characters.filter((c) => c.isMainCharacter);
  const castToUse = activeChars.length ? activeChars : isStyleFocused ? [] : project.characters.slice(0, 2);

  for (const c of castToUse.slice(0, 2)) {
    const refUrl = c.avatarImageUrl || c.referenceImageUrl;
    const ref = await readMediaAsMultimodalRef(
      project.id,
      refUrl,
      isStyleFocused
        ? `STORY CHARACTER "${c.name}" (keep wardrobe/identity continuity, rendered natively in ${project.config.styleId} visual style)`
        : `MAIN CHARACTER "${c.name}" (${c.artStyle || project.config.characterArtStyle})`
    );
    if (ref) refs.push(ref);
  }

  const sceneProps = scene.propIds?.length
    ? (project.props || []).filter((p) => scene.propIds?.includes(p.id))
    : (project.props || []).filter((p) => p.actNumbers?.includes(scene.actNumber));

  for (const p of sceneProps.slice(0, 2)) {
    const ref = await readMediaAsMultimodalRef(
      project.id,
      p.imageUrl,
      `SIDE PROP "${p.name}" (${p.category})`
    );
    if (ref) refs.push(ref);
  }
  return refs;
}

async function collectActiveCastReferences(
  project: StudioProject,
  linkedCastIds?: string[]
): Promise<MultimodalImageRef[]> {
  const refs: MultimodalImageRef[] = [];
  const isStyleFocused = project.config.mediaDirectionMode === 'style-focused';
  const linked = linkedCastIds?.length
    ? project.characters.filter((c) => linkedCastIds.includes(c.id))
    : [];
  const mainLeads = project.characters.filter((c) => c.isMainCharacter);
  const pool =
    linked.length > 0
      ? linked
      : mainLeads.length > 0
        ? mainLeads
        : project.characters.slice(0, 2);

  for (const c of pool.slice(0, 3)) {
    const refUrl = c.avatarImageUrl || c.referenceImageUrl;
    const ref = await readMediaAsMultimodalRef(
      project.id,
      refUrl,
      isStyleFocused
        ? `STORY CAST "${c.name}" (match ${project.config.styleId} visual style)`
        : `MAIN CAST "${c.name}" (${c.artStyle || project.config.characterArtStyle})`
    );
    if (ref) refs.push(ref);
  }
  return refs;
}

export function createApiApp(): express.Express {
  const app = express();
  const deployment = deploymentConfig();
  app.use('/api', (req, res, next) => {
    if (deployment.mode === 'local' && !isLocalRequest(req.headers.host, req.headers.origin, req.get('Sec-Fetch-Site'))) {
      res.status(403).json({ error: 'Local studio accepts only same-origin localhost requests.' }); return;
    }
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: deployment.errors.length === 0,
      mode: deployment.mode,
      configurationErrors: deployment.errors,
      supabaseEnabled: isSupabaseBackendEnabled(),
    });
  });

  // Per-user Supabase JWT authentication middleware on /api/*
  app.use('/api', (req, res, next) => {
    if (deployment.errors.length) {
      res.status(503).json({ error: 'Studio configuration incomplete. See /api/health.' }); return;
    }
    if (req.path === '/health' || (deployment.mode === 'local' && req.path.startsWith('/media/'))) {
      next();
      return;
    }
    if (deployment.mode === 'local') {
      runWithAuthUser(null, () => next());
      return;
    }
    verifySupabaseBearerToken(req.headers.authorization)
      .then((user) => {
        if (!user) {
          res.status(401).json({ error: 'Authentication required. Please sign in to access your studio workspace.' });
          return;
        }
        if (!deployment.allowedUsers.has(user.id)) {
          res.status(403).json({ error: 'This account is not approved by the studio operator.' }); return;
        }
        runWithAuthUser(user, () => next());
      })
      .catch(() => {
        res.status(401).json({ error: 'Unable to verify session. Please sign in again.' });
      });
  });

  // Serve generated media files cleanly (WAV, PNG, MP4, SRT, VTT, JSON)
  app.get('/api/media/:projectId/:folder/:filename', (req, res) => {
    if (deployment.mode !== 'local') { res.status(404).json({ error: 'Local media is disabled in cloud mode.' }); return; }
    const filePath = resolveProjectMediaPath(
      req.params.projectId,
      req.params.folder,
      req.params.filename
    );
    if (!filePath) {
      res.status(404).json({ error: 'Media asset not found.' });
      return;
    }
    res.sendFile(filePath);
  });

  // List all projects for the signed-in user
  app.get('/api/projects', async (_req, res) => {
    try {
      res.json({ projects: await listProjectsScoped() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load projects.' });
    }
  });

  // Get single project
  app.get('/api/projects/:id', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json({ project });
  });

  // Create new project (optionally cloning niche/config/cast from an existing project)
  app.post('/api/projects', async (req, res) => {
    try {
      const { title, config, cloneFromId } = req.body as {
        title?: string;
        config?: Partial<ProjectConfig>;
        cloneFromId?: string;
      };
      const source = cloneFromId ? await getProjectScoped(cloneFromId) : null;

      // Enforce strict per-channel productionEngine isolation:
      // Once a channel series is created under Vector Animation or Generated Images & Video,
      // new episodes added to that channel MUST stay on the channel's locked production engine!
      const requestedChannel = (config?.channelName || source?.config.channelName || '').trim().toLowerCase();
      let lockedEngine = source ? getProjectProductionEngine(source.config) : undefined;
      if (!lockedEngine && requestedChannel) {
        const existingProjects = await listProjectsScoped();
        const sameChannel = existingProjects.find(
          (p) => (p.config.channelName || '').trim().toLowerCase() === requestedChannel
        );
        if (sameChannel) {
          lockedEngine = getProjectProductionEngine(sameChannel.config);
        }
      }

      if (
        lockedEngine &&
        config?.productionEngine &&
        config.productionEngine !== lockedEngine
      ) {
        res.status(400).json({
          error: `Channel "${config.channelName || source?.config.channelName}" is locked to the ${
            lockedEngine === 'vector-animation'
              ? 'Vector & Character Animation'
              : 'Generated Images & Video'
          } pipeline. Create a new channel series to use a different production engine.`,
        });
        return;
      }

      const mergedConfig = createDefaultConfig({
        ...(source ? source.config : {}),
        ...(config || {}),
        ...(lockedEngine ? { productionEngine: lockedEngine } : {}),
      });
      const project = await createNewProjectScoped({
        title: title || (mergedConfig.productionEngine === 'vector-animation' ? 'Untitled Vector Episode' : 'Untitled Episode'),
        config: mergedConfig,
        cloneFrom: source,
      });
      res.status(201).json({ project });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create project.' });
    }
  });

  // Save/update project fields (config, script, characters, scenes, sampleApproval, publishingKit)
  app.patch('/api/projects/:id', async (req, res) => {
    const existing = await getProjectScoped(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const patch = req.body as Partial<StudioProject>;
      const lockedEngine = getProjectProductionEngine(existing.config);
      const nextConfig = patch.config
        ? {
            ...existing.config,
            ...patch.config,
            // Production engine is permanently locked per channel/project once created!
            productionEngine: lockedEngine,
          }
        : existing.config;
      const updated = await saveProjectScoped({
        ...existing,
        ...patch,
        id: existing.id,
        createdAt: existing.createdAt,
        config: nextConfig,
      });
      res.json({ project: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update project.' });
    }
  });

  // Delete project
  app.delete('/api/projects/:id', async (req, res) => {
    const ok = await deleteProjectScoped(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  // STAGE 2: Generate Script & Character Cast Bible via Gemini
  app.post('/api/projects/:id/generate/script', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const result = await generateScriptAndCast(project.title, project.config);
      // Preserve any existing characters that have uploaded reference art or rendered custom portraits
      const preservedCustom = project.characters.filter(
        (c) => Boolean(c.referenceImageUrl) || Boolean(c.avatarImageUrl)
      );
      const mergedChars = [
        ...preservedCustom,
        ...result.characters.filter(
          (nc) => !preservedCustom.some((pc) => pc.name.toLowerCase() === nc.name.toLowerCase())
        ),
      ];
      // Save & return immediately! Portrait rendering (raster) and AI Vector Asset Scouting
      // are triggered as separate client-side follow-up requests so script generation never
      // shares a 60s serverless window with a second heavy AI call.
      const updated = await saveProjectScoped({
        ...project,
        script: result.script,
        characters: mergedChars.length > 0 ? mergedChars : project.characters,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'script',
            model: project.config.directorModel,
            summary: isVectorProject(project.config)
              ? `Generated ${result.script.acts.length}-act Vector Animation script (${result.script.estimatedWordCount} words) and bound ${result.characters.length} cast rigs.`
              : `Generated ${result.script.acts.length}-act script (${result.script.estimatedWordCount} words) and ${result.characters.length} character sheets.`,
            estimatedCostUsd: Number(result.estimatedCostUsd.toFixed(4)),
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Script generation failed.' });
    }
  });

  // STAGE 3: Generate Storyboard Structure & Prompts FAST (or deterministic Vector Choreography for Vector Engine!)
  app.post('/api/projects/:id/generate/storyboard', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (!project.script) {
      res.status(400).json({ error: 'Generate or write a script first before creating the storyboard.' });
      return;
    }
    try {
      const vectorMode = isVectorProject(project.config);
      const userSavedVectorAssets = vectorMode ? await listUserVectorAssetsScoped() : [];
      const mergedCustomVectors = vectorMode
        ? mergeCustomVectorAssets(project.customVectorAssets, userSavedVectorAssets)
        : [];
      const result = await generateStoryboardAndArt(
        project.title,
        project.config,
        project.script,
        project.characters,
        project.props,
        mergedCustomVectors,
        project.vectorEpisodeAssets?.selectedAssetIds || []
      );

      const needsImageRender = !vectorMode && project.config.assetVisualMode === 'premium-ai-image';

      const updated = await saveProjectScoped({
        ...project,
        ...(vectorMode && mergedCustomVectors.length > 0
          ? { customVectorAssets: mergedCustomVectors }
          : {}),
        scenes: result.scenes,
        sampleApproval: { ...project.sampleApproval, approved: false },
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'storyboard',
            model: project.config.directorModel,
            summary: vectorMode
              ? `Choreographed ${result.scenes.length} deterministic Vector & Character Animation scenes using confirmed episode assets, rigs, worlds & motion recipes.`
              : needsImageRender
                ? `Directed ${result.scenes.length} shots bound to active cast & Act props (queued for progressive full AI rendering).`
                : `Directed ${result.scenes.length} shots bound to active cast & props with ${project.config.styleId} art & copy-ready prompts.`,
            estimatedCostUsd: Number(result.estimatedCostUsd.toFixed(4)),
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated, needsImageRender });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Storyboard generation failed.' });
    }
  });

  // Progressive per-Act Vector Storyboard endpoint: each Act runs in its own dedicated request & saves immediately to Supabase (eliminates 60s timeout & prevents lost credits!)
  app.post('/api/projects/:id/generate/storyboard-act', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (!project.script) {
      res.status(400).json({ error: 'Generate or write a script first before creating the storyboard.' });
      return;
    }
    try {
      const { actIndex = 0, resetExisting = false } = (req.body || {}) as {
        actIndex?: number;
        resetExisting?: boolean;
      };
      const vectorMode = isVectorProject(project.config);
      const userSavedVectorAssets = vectorMode ? await listUserVectorAssetsScoped() : [];
      const mergedCustomVectors = vectorMode
        ? mergeCustomVectorAssets(project.customVectorAssets, userSavedVectorAssets)
        : [];

      const result = await generateStoryboardAndArt(
        project.title,
        project.config,
        project.script,
        project.characters,
        project.props,
        mergedCustomVectors,
        project.vectorEpisodeAssets?.selectedAssetIds || [],
        actIndex
      );

      const targetActNumber =
        project.script.acts[actIndex]?.actNumber ?? actIndex + 1;
      const baseScenes = resetExisting
        ? []
        : project.scenes.filter((s) => s.actNumber !== targetActNumber);
      const mergedScenes = [...baseScenes, ...result.scenes]
        .sort((a, b) => a.actNumber - b.actNumber)
        .map((s, idx) => ({ ...s, index: idx + 1 }));

      const updated = await saveProjectScoped({
        ...project,
        ...(vectorMode && mergedCustomVectors.length > 0
          ? { customVectorAssets: mergedCustomVectors }
          : {}),
        scenes: mergedScenes,
        sampleApproval: { ...project.sampleApproval, approved: false },
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'storyboard',
            model: project.config.directorModel,
            summary: vectorMode
              ? `Choreographed Act ${targetActNumber} (${result.scenes.length} vector beats) and saved to episode.`
              : `Directed Act ${targetActNumber} (${result.scenes.length} storyboard shots) and saved to episode.`,
            estimatedCostUsd: result.estimatedCostUsd,
          },
          ...project.generationLogs,
        ],
      });

      const needsImageRender =
        !vectorMode &&
        project.config.assetVisualMode === 'premium-ai-image';

      res.json({
        project: updated,
        actNumber: targetActNumber,
        actSceneCount: result.scenes.length,
        needsImageRender,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Storyboard Act generation failed.',
      });
    }
  });

  // SUPABASE EDGE LONG-RUNNER BRIDGE (eliminates Vercel 60s Hobby timeout for Script & Storyboard!):
  // Step 1: Prepare prompt & model payload in <100ms on Vercel
  app.post('/api/projects/:id/edge/prepare', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const { task, actIndex } = (req.body || {}) as {
        task: 'script' | 'storyboard' | 'storyboard-act';
        actIndex?: number;
      };
      if (task === 'script') {
        const jobPayload = await runPrepareEdgeJob(() =>
          generateScriptAndCast(project.title, project.config)
        );
        res.json({ jobPayload });
        return;
      }
      if (task === 'storyboard' || task === 'storyboard-act') {
        if (!project.script) {
          res.status(400).json({ error: 'Generate or write a script first before creating the storyboard.' });
          return;
        }
        const vectorMode = isVectorProject(project.config);
        const userSavedVectorAssets = vectorMode ? await listUserVectorAssetsScoped() : [];
        const mergedCustomVectors = vectorMode
          ? mergeCustomVectorAssets(project.customVectorAssets, userSavedVectorAssets)
          : [];
        const jobPayload = await runPrepareEdgeJob(() =>
          generateStoryboardAndArt(
            project.title,
            project.config,
            project.script!,
            project.characters,
            project.props,
            mergedCustomVectors,
            project.vectorEpisodeAssets?.selectedAssetIds || [],
            task === 'storyboard-act' ? (actIndex ?? 0) : undefined
          )
        );
        res.json({ jobPayload });
        return;
      }
      res.status(400).json({ error: `Unsupported edge task: ${String(task)}` });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to prepare Edge AI job.',
      });
    }
  });

  // Step 3: Commit raw JSON returned by Supabase Edge Function (150s–400s budget) & save to Supabase DB in <200ms
  app.post('/api/projects/:id/edge/commit', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const { task, text, modelUsed = 'edge', actIndex = 0, resetExisting = false } = (req.body || {}) as {
        task: 'script' | 'storyboard' | 'storyboard-act';
        text: string;
        modelUsed?: string;
        actIndex?: number;
        resetExisting?: boolean;
      };
      if (!text || typeof text !== 'string') {
        res.status(400).json({ error: 'Missing Edge AI response text.' });
        return;
      }

      if (task === 'script') {
        const result = await runCommitEdgeJob(text, modelUsed, () =>
          generateScriptAndCast(project.title, project.config)
        );
        const preservedCustom = project.characters.filter(
          (c) => Boolean(c.referenceImageUrl) || Boolean(c.avatarImageUrl)
        );
        const mergedChars = [
          ...preservedCustom,
          ...result.characters.filter(
            (nc) => !preservedCustom.some((pc) => pc.name.toLowerCase() === nc.name.toLowerCase())
          ),
        ];
        const updated = await saveProjectScoped({
          ...project,
          script: result.script,
          characters: mergedChars.length > 0 ? mergedChars : project.characters,
          generationLogs: [
            {
              id: `log_${crypto.randomBytes(4).toString('hex')}`,
              timestamp: new Date().toISOString(),
              stage: 'script',
              model: `${modelUsed} (Edge)`,
              summary: isVectorProject(project.config)
                ? `Generated ${result.script.acts.length}-act Vector script (${result.script.estimatedWordCount} words) via Supabase Edge.`
                : `Generated ${result.script.acts.length}-act script (${result.script.estimatedWordCount} words) & ${result.characters.length} cast via Supabase Edge.`,
              estimatedCostUsd: Number(result.estimatedCostUsd.toFixed(4)),
            },
            ...project.generationLogs,
          ],
        });
        res.json({ project: updated });
        return;
      }

      if (task === 'storyboard' || task === 'storyboard-act') {
        if (!project.script) {
          res.status(400).json({ error: 'Project script not found.' });
          return;
        }
        const vectorMode = isVectorProject(project.config);
        const userSavedVectorAssets = vectorMode ? await listUserVectorAssetsScoped() : [];
        const mergedCustomVectors = vectorMode
          ? mergeCustomVectorAssets(project.customVectorAssets, userSavedVectorAssets)
          : [];
        const result = await runCommitEdgeJob(text, modelUsed, () =>
          generateStoryboardAndArt(
            project.title,
            project.config,
            project.script!,
            project.characters,
            project.props,
            mergedCustomVectors,
            project.vectorEpisodeAssets?.selectedAssetIds || [],
            task === 'storyboard-act' ? actIndex : undefined
          )
        );
        const targetActNumber =
          task === 'storyboard-act'
            ? (project.script.acts[actIndex]?.actNumber ?? actIndex + 1)
            : undefined;
        const baseScenes =
          task === 'storyboard' || resetExisting
            ? []
            : project.scenes.filter((s) => s.actNumber !== targetActNumber);
        const mergedScenes = [...baseScenes, ...result.scenes]
          .sort((a, b) => a.actNumber - b.actNumber)
          .map((s, idx) => ({ ...s, index: idx + 1 }));

        const updated = await saveProjectScoped({
          ...project,
          ...(vectorMode && mergedCustomVectors.length > 0
            ? { customVectorAssets: mergedCustomVectors }
            : {}),
          scenes: mergedScenes,
          sampleApproval: { ...project.sampleApproval, approved: false },
          generationLogs: [
            {
              id: `log_${crypto.randomBytes(4).toString('hex')}`,
              timestamp: new Date().toISOString(),
              stage: 'storyboard',
              model: `${modelUsed} (Edge)`,
              summary:
                task === 'storyboard-act'
                  ? `Directed Act ${targetActNumber} (${result.scenes.length} ${vectorMode ? 'vector beats' : 'storyboard shots'}) via Supabase Edge.`
                  : `Directed ${result.scenes.length} ${vectorMode ? 'vector scenes' : 'storyboard shots'} via Supabase Edge.`,
              estimatedCostUsd: result.estimatedCostUsd,
            },
            ...project.generationLogs,
          ],
        });
        const needsImageRender =
          !vectorMode && project.config.assetVisualMode === 'premium-ai-image';
        res.json({
          project: updated,
          actNumber: targetActNumber,
          actSceneCount: result.scenes.length,
          needsImageRender,
        });
        return;
      }

      res.status(400).json({ error: `Unsupported edge task: ${String(task)}` });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to commit Edge AI response.',
      });
    }
  });

  // Regenerate SVG vector artwork for a single scene
  app.post('/api/projects/:id/scenes/:sceneId/regenerate-art', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const scene = project.scenes.find((s) => s.id === req.params.sceneId);
    if (!scene) {
      res.status(404).json({ error: 'Scene not found.' });
      return;
    }
    try {
      const { note } = req.body as { note?: string };
      const result = await regenerateSingleSceneArt(
        project.config,
        scene,
        project.characters,
        note,
        project.props
      );
      const scenes: StoryScene[] = project.scenes.map((s) =>
        s.id === scene.id
          ? {
              ...s,
              svgCode: result.svgCode,
              imagePrompt: result.imagePrompt,
              modeAVideoPrompt: result.modeAVideoPrompt,
              customImageUrl: undefined,
              imageSource: 'svg',
              artGeneratedAt: new Date().toISOString(),
            }
          : s
      );
      const updated = await saveProjectScoped({
        ...project,
        scenes,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'storyboard',
            model: project.config.directorModel,
            summary: `Redrew vector artwork for Scene ${scene.index}: ${scene.title}.`,
            estimatedCostUsd: result.estimatedCostUsd,
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Scene art regeneration failed.' });
    }
  });

  // VECTOR ENGINE: Rebuild/re-choreograph a single scene with verified Storycraft 50 assets & motion recipes
  app.post('/api/projects/:id/scenes/:sceneId/build-vector-scene', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (!isVectorProject(project.config)) {
      res.status(400).json({ error: 'This project uses the Generated Images & Video engine, not Vector Animation.' });
      return;
    }
    const scene = project.scenes.find((s) => s.id === req.params.sceneId);
    if (!scene) {
      res.status(404).json({ error: 'Scene not found.' });
      return;
    }
    try {
      const { note, sceneOverride } = (req.body || {}) as {
        note?: string;
        sceneOverride?: Partial<StoryScene>;
      };
      const effectiveScene: StoryScene = { ...scene, ...(sceneOverride || {}) };
      const built = await buildVectorSceneWithAi({
        config: project.config,
        scene: effectiveScene,
        characters: project.characters,
        customVectorAssets: project.customVectorAssets || [],
        customNote: note,
      });

      const scenes: StoryScene[] = project.scenes.map((s) =>
        s.id === scene.id
          ? {
              ...effectiveScene,
              vectorChoreography: built.choreography,
              artGeneratedAt: new Date().toISOString(),
            }
          : s
      );

      const updated = await saveProjectScoped({
        ...project,
        scenes,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'storyboard',
            model: project.config.directorModel,
            summary: `Built Vector Choreography for Shot ${scene.index}: ${scene.title} (${built.choreography.cast.length} cast, ${built.choreography.props.length} props, ${built.choreography.graphics.length} graphics).`,
            estimatedCostUsd: built.estimatedCostUsd,
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Vector scene build failed.' });
    }
  });

  // VECTOR ENGINE: Author a new reusable SVG component AND persist it to the user's account-wide library
  app.post('/api/projects/:id/vector-assets/generate', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (!isVectorProject(project.config)) {
      res.status(400).json({ error: 'Custom vector components are available on Vector & Character Animation projects.' });
      return;
    }
    try {
      const { title, category = 'props', prompt, suggestionId, svgModel, assignCharacterId } = (req.body || {}) as {
        title?: string;
        category?: VectorAssetCategory;
        prompt?: string;
        suggestionId?: string;
        svgModel?: string;
        assignCharacterId?: string;
      };
      if (!prompt?.trim()) {
        res.status(400).json({ error: 'Describe the reusable SVG asset you want to author.' });
        return;
      }
      const { asset, modelUsed, estimatedCostUsd } = await generateCustomVectorAssetWithAi({
        config: project.config,
        title,
        category,
        prompt: prompt.trim(),
        svgModel,
      });

      // Persist to the user's account-wide library so it is always reusable across all future channels & episodes
      const userVectorAssets = await saveUserVectorAssetScoped(asset);

      const prevPlan = project.vectorEpisodeAssets || { selectedAssetIds: [], suggestions: [] };
      const nextSelected = Array.from(new Set([asset.id, ...prevPlan.selectedAssetIds]));
      const nextSuggestions = suggestionId
        ? prevPlan.suggestions.map((s) =>
            s.id === suggestionId ? { ...s, generatedAssetId: asset.id } : s
          )
        : prevPlan.suggestions;

      const nextCharacters =
        assignCharacterId && asset.category === 'characters'
          ? project.characters.map((c) =>
              c.id === assignCharacterId ? { ...c, vectorRigAssetId: asset.id } : c
            )
          : project.characters;

      const updated = await saveProjectScoped({
        ...project,
        characters: nextCharacters,
        customVectorAssets: mergeCustomVectorAssets([asset, ...(project.customVectorAssets || [])], userVectorAssets),
        vectorEpisodeAssets: {
          ...prevPlan,
          selectedAssetIds: nextSelected,
          suggestions: nextSuggestions,
        },
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'script',
            model: modelUsed,
            summary: `Authored reusable Vector SVG "${asset.title}" (${asset.category}) via ${modelUsed} and saved to My Generated Library.`,
            estimatedCostUsd,
          },
          ...project.generationLogs,
        ],
      });
      res.status(201).json({ project: updated, asset, modelUsed, userVectorAssets });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Custom vector SVG generation failed.' });
    }
  });

  // VECTOR ENGINE: Run AI Asset Scout on the approved script to pre-select Library assets + suggest missing custom assets
  app.post('/api/projects/:id/vector-assets/scout', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (!isVectorProject(project.config)) {
      res.status(400).json({ error: 'Vector Asset Scout is available on Vector & Character Animation projects.' });
      return;
    }
    if (!project.script) {
      res.status(400).json({ error: 'Generate or write a script first before scouting episode assets.' });
      return;
    }
    try {
      const userSaved = await listUserVectorAssetsScoped();
      const allCustom = mergeCustomVectorAssets(project.customVectorAssets, userSaved);
      const { plan, estimatedCostUsd } = await scoutVectorAssetsForScript({
        title: project.title,
        config: project.config,
        script: project.script,
        characters: project.characters,
        customVectorAssets: allCustom,
      });
      const updated = await saveProjectScoped({
        ...project,
        vectorEpisodeAssets: plan,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'script',
            model: project.config.directorModel,
            summary: `Scouted ${plan.selectedAssetIds.length} matching library assets + ${plan.suggestions.length} custom SVG recommendations for this script.`,
            estimatedCostUsd,
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated, plan });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Vector Asset Scout failed.' });
    }
  });

  // ACCOUNT-WIDE USER VECTOR STUDIO: List, Generate, Re-Categorize & Delete persistent user-specific SVG assets
  app.get('/api/vector-assets', async (_req, res) => {
    try {
      const assets = await listUserVectorAssetsScoped();
      res.json({ assets });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load generated vector assets.' });
    }
  });

  app.post('/api/vector-assets/generate', async (req, res) => {
    try {
      const {
        title,
        category = 'props',
        prompt,
        artKitId = 'storycraft-editorial',
        projectId,
        suggestionId,
        svgModel,
      } = (req.body || {}) as {
        title?: string;
        category?: VectorAssetCategory;
        prompt?: string;
        artKitId?: VectorArtKitId;
        projectId?: string;
        suggestionId?: string;
        svgModel?: string;
      };
      if (!prompt?.trim()) {
        res.status(400).json({ error: 'Describe the vector asset you want to generate.' });
        return;
      }
      const linkedProject = projectId ? await getProjectScoped(projectId) : null;
      const kit = getVectorArtKitById(linkedProject?.config.vectorArtKit || artKitId);
      const cfg: ProjectConfig = linkedProject
        ? linkedProject.config
        : createDefaultConfig({
            productionEngine: 'vector-animation',
            vectorArtKit: kit.id,
            palette: { ...kit.palette },
          });

      const { asset, modelUsed, estimatedCostUsd } = await generateCustomVectorAssetWithAi({
        config: cfg,
        title,
        category,
        prompt: prompt.trim(),
        svgModel,
      });
      const assets = await saveUserVectorAssetScoped(asset);

      let updatedProject: StudioProject | undefined;
      if (linkedProject && isVectorProject(linkedProject.config)) {
        const prevPlan = linkedProject.vectorEpisodeAssets || { selectedAssetIds: [], suggestions: [] };
        const nextSuggestions = suggestionId
          ? prevPlan.suggestions.map((s) =>
              s.id === suggestionId ? { ...s, generatedAssetId: asset.id } : s
            )
          : prevPlan.suggestions;
        updatedProject = await saveProjectScoped({
          ...linkedProject,
          customVectorAssets: mergeCustomVectorAssets([asset, ...(linkedProject.customVectorAssets || [])], assets),
          vectorEpisodeAssets: {
            ...prevPlan,
            selectedAssetIds: Array.from(new Set([asset.id, ...prevPlan.selectedAssetIds])),
            suggestions: nextSuggestions,
          },
        });
      }

      res.status(201).json({ asset, assets, project: updatedProject, modelUsed, estimatedCostUsd });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Vector art generation failed.' });
    }
  });

  app.patch('/api/vector-assets/:assetId', async (req, res) => {
    try {
      const { category, title, projectId } = (req.body || {}) as {
        category?: VectorAssetCategory;
        title?: string;
        projectId?: string;
      };
      const existingList = await listUserVectorAssetsScoped();
      const target = existingList.find((a) => a.id === req.params.assetId);
      if (!target) {
        res.status(404).json({ error: 'Saved vector asset not found.' });
        return;
      }
      const validCats: VectorAssetCategory[] = ['characters', 'environments', 'props', 'graphics', 'effects'];
      const nextCategory: VectorAssetCategory =
        category && validCats.includes(category) ? category : target.category;
      const updatedAsset: CustomVectorAsset = {
        ...target,
        category: nextCategory,
        ...(title?.trim() ? { title: title.trim() } : {}),
      };
      const assets = await saveUserVectorAssetScoped(updatedAsset);

      let updatedProject: StudioProject | undefined;
      if (projectId) {
        const linked = await getProjectScoped(projectId);
        if (linked && isVectorProject(linked.config)) {
          const nextCustom = (linked.customVectorAssets || []).map((a) =>
            a.id === updatedAsset.id ? updatedAsset : a
          );
          updatedProject = await saveProjectScoped({
            ...linked,
            customVectorAssets: mergeCustomVectorAssets(nextCustom, assets),
          });
        }
      }
      res.json({ asset: updatedAsset, assets, project: updatedProject });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update vector asset.' });
    }
  });

  app.delete('/api/vector-assets/:assetId', async (req, res) => {
    try {
      const assets = await deleteUserVectorAssetScoped(req.params.assetId);
      res.json({ assets });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete vector asset.' });
    }
  });

  // Generate full AI 2D/3D raster image for a single scene (passing active Cast portraits & attached Props as visual references!)
  app.post('/api/projects/:id/scenes/:sceneId/generate-image', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (isVectorProject(project.config)) {
      res.status(400).json({
        error: 'This channel uses the Vector & Character Animation engine and cannot generate raster AI images. Use "Build Vector Scene" instead.',
      });
      return;
    }
    const scene = project.scenes.find((s) => s.id === req.params.sceneId);
    if (!scene) {
      res.status(404).json({ error: 'Scene not found.' });
      return;
    }
    try {
      const { note, sceneOverride } = req.body as { note?: string; sceneOverride?: Partial<StoryScene> };
      const effectiveScene: StoryScene = { ...scene, ...(sceneOverride || {}) };
      const refs = await collectSceneReferences(project, effectiveScene);
      const img = await generateSceneRasterImage({
        config: project.config,
        scene: effectiveScene,
        characters: project.characters,
        props: project.props || [],
        references: refs,
        customNote: note,
      });

      const fname = `${scene.id}_ai_${Date.now()}.${img.ext}`;
      const customImageUrl = await saveProjectMediaScoped(project.id, 'assets', fname, img.buffer);

      const styleKey = computeVisualStyleKey(project.config);
      const scenes: StoryScene[] = project.scenes.map((s) =>
        s.id === scene.id
          ? {
              ...effectiveScene,
              customImageUrl,
              imageSource: 'ai-image',
              imagePrompt: img.imagePrompt,
              generatedForStyleKey: styleKey,
              artGeneratedAt: new Date().toISOString(),
            }
          : s
      );

      const updated = await saveProjectScoped({
        ...project,
        scenes,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'storyboard',
            model: img.modelUsed,
            summary: `Rendered full AI 2D/3D image for Shot ${scene.index}: ${scene.title} (${refs.length} cast/prop visual refs).`,
            estimatedCostUsd: img.estimatedCostUsd,
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'AI scene image generation failed.' });
    }
  });

  // Batch generate full AI 2D/3D raster images for all (or missing) storyboard scenes
  app.post('/api/projects/:id/scenes/generate-images-batch', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (isVectorProject(project.config)) {
      res.status(400).json({
        error: 'Vector & Character Animation projects do not generate raster scene images.',
      });
      return;
    }
    const { onlyMissing = false } = (req.body || {}) as { onlyMissing?: boolean };
    const targets = project.scenes.filter((s) => (onlyMissing ? !s.customImageUrl : true));
    if (targets.length === 0) {
      res.json({ project, generatedCount: 0 });
      return;
    }

    try {
      const updatedScenes = [...project.scenes];
      const styleKey = computeVisualStyleKey(project.config);
      let totalCost = 0;
      let generatedCount = 0;
      let modelUsed: string = project.config.imageModel || 'gemini-3.1-flash-lite-image';

      for (let i = 0; i < targets.length; i += 2) {
        const batch = targets.slice(i, i + 2);
        await Promise.all(
          batch.map(async (scene) => {
            const refs = await collectSceneReferences(project, scene);
            const img = await generateSceneRasterImage({
              config: project.config,
              scene,
              characters: project.characters,
              props: project.props || [],
              references: refs,
            });
            const fname = `${scene.id}_ai_${Date.now()}.${img.ext}`;
            const customImageUrl = await saveProjectMediaScoped(project.id, 'assets', fname, img.buffer);
            totalCost += img.estimatedCostUsd;
            modelUsed = img.modelUsed;
            generatedCount++;

            const idx = updatedScenes.findIndex((s) => s.id === scene.id);
            if (idx >= 0) {
              updatedScenes[idx] = {
                ...updatedScenes[idx],
                customImageUrl,
                imageSource: 'ai-image',
                imagePrompt: img.imagePrompt,
                generatedForStyleKey: styleKey,
                artGeneratedAt: new Date().toISOString(),
              };
            }
          })
        );
      }

      const updated = await saveProjectScoped({
        ...project,
        scenes: updatedScenes,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'storyboard',
            model: modelUsed,
            summary: `Batch generated ${generatedCount} full AI 2D/3D storyboard frames with active cast & prop continuity.`,
            estimatedCostUsd: Number(totalCost.toFixed(4)),
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated, generatedCount });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Batch AI image generation failed.' });
    }
  });

  // Upload custom PNG/JPEG/WebP image override for a scene (BYO external tool render!)
  app.post('/api/projects/:id/scenes/:sceneId/upload-image', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const scene = project.scenes.find((s) => s.id === req.params.sceneId);
    if (!scene) {
      res.status(404).json({ error: 'Scene not found.' });
      return;
    }
    try {
      const { dataUrl } = req.body as { dataUrl?: string };
      const match = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i.exec(dataUrl || '');
      if (!match) {
        res.status(400).json({ error: 'Invalid image data. Upload a PNG, JPG, or WebP file.' });
        return;
      }
      const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
      const buffer = Buffer.from(match[2], 'base64');
      const filename = `${scene.id}_upload_${Date.now()}.${ext}`;
      const imageUrl = await saveProjectMediaScoped(project.id, 'assets', filename, buffer);

      const scenes = project.scenes.map((s) =>
        s.id === scene.id
          ? { ...s, customImageUrl: imageUrl, imageSource: 'uploaded' as const }
          : s
      );
      const updated = await saveProjectScoped({ ...project, scenes });
      res.json({ project: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Image upload failed.' });
    }
  });

  // TIER 3 HYBRID: Animate a single storyboard scene via OpenRouter Video API (default: x-ai/grok-imagine-video-1.5-lite) or Gemini Direct
  app.post('/api/projects/:id/scenes/:sceneId/generate-video', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (isVectorProject(project.config)) {
      res.status(400).json({
        error: 'Vector & Character Animation scenes animate via deterministic SVG choreography rather than AI video generation.',
      });
      return;
    }
    const scene = project.scenes.find((s) => s.id === req.params.sceneId);
    if (!scene) {
      res.status(404).json({ error: 'Scene not found.' });
      return;
    }
    try {
      const { durationSec, customMotionPrompt, videoModel } = (req.body || {}) as {
        durationSec?: number;
        customMotionPrompt?: string;
        videoModel?: string;
      };

      const studio = await getEffectiveStudioSettings();
      const videoProvider =
        studio.routingMode === 'openrouter-unified'
          ? 'openrouter'
          : studio.routingMode === 'gemini-direct'
            ? 'gemini'
            : studio.taskRouting.video?.provider || 'openrouter';

      const useOpenRouterVideo =
        (videoProvider === 'openrouter' || !isProviderConfigured('gemini')) &&
        isProviderConfigured('openrouter');

      const requestedDur = durationSec ?? Math.round(scene.audioDurationSec ?? scene.durationSec ?? 5);

      if (useOpenRouterVideo) {
        const chosenModel =
          (typeof videoModel === 'string' && videoModel.trim()) ||
          studio.taskRouting.video?.model ||
          'x-ai/grok-imagine-video-1.5-lite';

        const motionPrompt = buildSceneVideoMotionPrompt({
          config: project.config,
          scene,
          characters: project.characters,
          customMotionPrompt,
        });

        let firstFrameUrl: string | undefined;
        let firstFrameDataUri: string | undefined;
        if (scene.customImageUrl && /^https?:\/\//i.test(scene.customImageUrl)) {
          firstFrameUrl = scene.customImageUrl;
        } else if (scene.customImageUrl) {
          const ref = await readMediaAsMultimodalRef(project.id, scene.customImageUrl, 'Starting frame');
          if (ref) {
            firstFrameDataUri = `data:${ref.mimeType};base64,${ref.base64}`;
          }
        }

        const submitted = await submitOpenRouterVideoJob({
          model: chosenModel,
          prompt: motionPrompt,
          durationSec: requestedDur,
          aspectRatio: project.config.aspectRatio === '9:16' ? '9:16' : '16:9',
          firstFrameUrl,
          firstFrameDataUri,
        });

        // Persist the OpenRouter job ID immediately to Supabase BEFORE polling so even if
        // the browser refreshes or the connection drops, the paid video clip can be resumed & claimed.
        let latestProject = await saveProjectScoped({
          ...project,
          scenes: project.scenes.map((s) =>
            s.id === scene.id
              ? {
                  ...s,
                  pendingVideoJobId: submitted.job.id,
                  pendingVideoModel: submitted.modelUsed,
                  pendingVideoDurationSec: submitted.durationSec,
                  pendingVideoCostUsd: submitted.estimatedCostUsd,
                  pendingVideoStartedAt: new Date().toISOString(),
                }
              : s
          ),
        });

        // Poll up to ~35s inline (safely inside Vercel's 60s function limit); if still rendering, return pending jobId for client polling
        const pollDeadline = Date.now() + 35_000;
        let currentJob = submitted.job;
        while (
          currentJob.status !== 'completed' &&
          !['failed', 'cancelled', 'expired'].includes(currentJob.status) &&
          Date.now() < pollDeadline
        ) {
          await new Promise((r) => setTimeout(r, 5000));
          currentJob = await pollOpenRouterVideoJob(currentJob.id);
        }

        if (['failed', 'cancelled', 'expired'].includes(currentJob.status)) {
          await saveProjectScoped({
            ...latestProject,
            scenes: latestProject.scenes.map((s) =>
              s.id === scene.id
                ? {
                    ...s,
                    pendingVideoJobId: undefined,
                    pendingVideoModel: undefined,
                    pendingVideoDurationSec: undefined,
                    pendingVideoCostUsd: undefined,
                    pendingVideoStartedAt: undefined,
                  }
                : s
            ),
          });
          throw new Error(
            currentJob.error || `OpenRouter video job ended with status "${currentJob.status}".`
          );
        }

        if (currentJob.status !== 'completed') {
          res.status(202).json({
            pending: true,
            jobId: currentJob.id,
            status: currentJob.status,
            modelUsed: submitted.modelUsed,
            durationSec: submitted.durationSec,
            estimatedCostUsd: submitted.estimatedCostUsd,
            project: latestProject,
          });
          return;
        }

        const mp4Buffer = await downloadOpenRouterVideoBytes(currentJob);
        const fname = `${scene.id}_orvid_${Date.now()}.mp4`;
        const videoUrl = await saveProjectMediaScoped(project.id, 'assets', fname, mp4Buffer);
        const actualCost =
          typeof currentJob.usage?.cost === 'number'
            ? Number(currentJob.usage.cost.toFixed(4))
            : submitted.estimatedCostUsd;

        const scenes: StoryScene[] = latestProject.scenes.map((s) =>
          s.id === scene.id
            ? {
                ...s,
                videoUrl,
                videoSource: 'ai-video',
                videoDurationSec: submitted.durationSec,
                videoModel: submitted.modelUsed,
                videoGeneratedAt: new Date().toISOString(),
                pendingVideoJobId: undefined,
                pendingVideoModel: undefined,
                pendingVideoDurationSec: undefined,
                pendingVideoCostUsd: undefined,
                pendingVideoStartedAt: undefined,
              }
            : s
        );

        const updated = await saveProjectScoped({
          ...latestProject,
          scenes,
          generationLogs: [
            {
              id: `log_${crypto.randomBytes(4).toString('hex')}`,
              timestamp: new Date().toISOString(),
              stage: 'storyboard',
              model: submitted.modelUsed,
              summary: `Animated Shot ${scene.index} ("${scene.title}") into ${submitted.durationSec}s AI video clip via OpenRouter.`,
              estimatedCostUsd: actualCost,
            },
            ...latestProject.generationLogs,
          ],
        });
        res.json({ project: updated });
        return;
      }

      // Gemini Direct path
      let sourceImage: { mimeType: string; base64: string } | undefined;
      if (scene.customImageUrl) {
        const ref = await readMediaAsMultimodalRef(project.id, scene.customImageUrl, 'Starting frame');
        if (ref) {
          sourceImage = { mimeType: ref.mimeType, base64: ref.base64 };
        }
      }
      if (!sourceImage && scene.svgCode) {
        const isPortrait = project.config.aspectRatio === '9:16';
        const pngBuf = await sharp(Buffer.from(scene.svgCode, 'utf8'))
          .resize(isPortrait ? 720 : 1280, isPortrait ? 1280 : 720, { fit: 'cover' })
          .png()
          .toBuffer();
        sourceImage = { mimeType: 'image/png', base64: pngBuf.toString('base64') };
      }

      const refs = await collectSceneReferences(project, scene);
      const result = await generateSceneAnimatedVideo({
        config: project.config,
        scene,
        characters: project.characters,
        sourceImage,
        references: refs,
        durationSec,
        customMotionPrompt,
      });

      const fname = `${scene.id}_omni_${Date.now()}.mp4`;
      const videoUrl = await saveProjectMediaScoped(project.id, 'assets', fname, result.buffer);

      const scenes: StoryScene[] = project.scenes.map((s) =>
        s.id === scene.id
          ? {
              ...s,
              videoUrl,
              videoSource: 'ai-video',
              videoDurationSec: result.durationSec,
              videoModel: result.modelUsed,
              videoGeneratedAt: new Date().toISOString(),
              pendingVideoJobId: undefined,
              pendingVideoModel: undefined,
              pendingVideoDurationSec: undefined,
              pendingVideoCostUsd: undefined,
              pendingVideoStartedAt: undefined,
            }
          : s
      );

      const updated = await saveProjectScoped({
        ...project,
        scenes,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'storyboard',
            model: result.modelUsed,
            summary: `Animated Shot ${scene.index} ("${scene.title}") into ${result.durationSec}s AI video clip.`,
            estimatedCostUsd: result.estimatedCostUsd,
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'AI video animation failed.' });
    }
  });

  // Poll & finalize an in-flight OpenRouter async video job (prevents Vercel 60s timeouts & survives browser refresh)
  app.get('/api/projects/:id/scenes/:sceneId/video-job/:jobId', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const scene = project.scenes.find((s) => s.id === req.params.sceneId);
    if (!scene) {
      res.status(404).json({ error: 'Scene not found.' });
      return;
    }
    try {
      const job = await pollOpenRouterVideoJob(req.params.jobId);
      if (['failed', 'cancelled', 'expired'].includes(job.status)) {
        const cleared = await saveProjectScoped({
          ...project,
          scenes: project.scenes.map((s) =>
            s.id === scene.id
              ? {
                  ...s,
                  pendingVideoJobId: undefined,
                  pendingVideoModel: undefined,
                  pendingVideoDurationSec: undefined,
                  pendingVideoCostUsd: undefined,
                  pendingVideoStartedAt: undefined,
                }
              : s
          ),
        });
        res.status(500).json({
          error: job.error || `Video generation ended with status "${job.status}".`,
          project: cleared,
        });
        return;
      }
      if (job.status !== 'completed') {
        res.json({ pending: true, status: job.status, jobId: job.id });
        return;
      }

      const modelUsed =
        typeof req.query.modelUsed === 'string' && req.query.modelUsed.trim()
          ? req.query.modelUsed.trim()
          : scene.pendingVideoModel || 'openrouter/video';
      const durationSec = Math.max(
        1,
        Number(req.query.durationSec) || scene.pendingVideoDurationSec || scene.durationSec || 5
      );
      const estFallback = Math.max(
        0,
        Number(req.query.estimatedCostUsd) || scene.pendingVideoCostUsd || 0.2
      );
      const actualCost =
        typeof job.usage?.cost === 'number' ? Number(job.usage.cost.toFixed(4)) : estFallback;

      const mp4Buffer = await downloadOpenRouterVideoBytes(job);
      const fname = `${scene.id}_orvid_${Date.now()}.mp4`;
      const videoUrl = await saveProjectMediaScoped(project.id, 'assets', fname, mp4Buffer);

      const scenes: StoryScene[] = project.scenes.map((s) =>
        s.id === scene.id
          ? {
              ...s,
              videoUrl,
              videoSource: 'ai-video',
              videoDurationSec: durationSec,
              videoModel: modelUsed,
              videoGeneratedAt: new Date().toISOString(),
              pendingVideoJobId: undefined,
              pendingVideoModel: undefined,
              pendingVideoDurationSec: undefined,
              pendingVideoCostUsd: undefined,
              pendingVideoStartedAt: undefined,
            }
          : s
      );

      const updated = await saveProjectScoped({
        ...project,
        scenes,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'storyboard',
            model: modelUsed,
            summary: `Animated Shot ${scene.index} ("${scene.title}") into ${durationSec}s AI video clip via OpenRouter.`,
            estimatedCostUsd: actualCost,
          },
          ...project.generationLogs,
        ],
      });
      res.json({ pending: false, project: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to poll video job.' });
    }
  });

  // TIER 3 HYBRID: Upload custom animated video clip (MP4/WebM/MOV) for a scene (BYO video!)
  app.post('/api/projects/:id/scenes/:sceneId/upload-video', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const scene = project.scenes.find((s) => s.id === req.params.sceneId);
    if (!scene) {
      res.status(404).json({ error: 'Scene not found.' });
      return;
    }
    try {
      const { dataUrl, filename: origName } = req.body as { dataUrl?: string; filename?: string };
      const match = /^data:(video\/(mp4|webm|quicktime|x-m4v|mov));base64,(.+)$/i.exec(dataUrl || '');
      if (!match) {
        res.status(400).json({ error: 'Invalid video file. Upload an MP4, WebM, or MOV clip.' });
        return;
      }
      const rawBuf = Buffer.from(match[3], 'base64');
      if (rawBuf.length > 35 * 1024 * 1024) {
        res.status(400).json({ error: 'Video clip exceeds 35 MB limit. Trim or compress the clip and retry.' });
        return;
      }
      const extFromName = origName?.split('.').pop()?.toLowerCase();
      const normalized = await normalizeUploadedVideoBuffer(rawBuf, extFromName || match[2] || 'mp4');
      const fname = `${scene.id}_byo_${Date.now()}.mp4`;
      const videoUrl = await saveProjectMediaScoped(project.id, 'assets', fname, normalized.mp4Buffer);

      const scenes: StoryScene[] = project.scenes.map((s) =>
        s.id === scene.id
          ? {
              ...s,
              videoUrl,
              videoSource: 'uploaded-video',
              videoDurationSec: normalized.durationSec,
              videoModel: origName ? `BYO · ${origName.slice(0, 22)}` : 'Uploaded MP4',
              videoGeneratedAt: new Date().toISOString(),
            }
          : s
      );

      const updated = await saveProjectScoped({
        ...project,
        scenes,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'storyboard',
            model: 'byo-video-ffmpeg',
            summary: `Attached custom ${normalized.durationSec}s MP4 clip to Shot ${scene.index}: "${scene.title}".`,
            estimatedCostUsd: 0,
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Video clip upload failed.' });
    }
  });

  // Remove animated video clip from a scene (reverts cleanly to Tier 1 Motion Graphics on still artwork)
  app.delete('/api/projects/:id/scenes/:sceneId/video', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const scenes: StoryScene[] = project.scenes.map((s) =>
      s.id === req.params.sceneId
        ? {
            ...s,
            videoUrl: undefined,
            videoSource: undefined,
            videoDurationSec: undefined,
            videoModel: undefined,
            videoGeneratedAt: undefined,
          }
        : s
    );
    const updated = await saveProjectScoped({ ...project, scenes });
    res.json({ project: updated });
  });

  // TIER 1 + DIRECTOR PASS: Expand long scenes (> 7.5s) into distinct visual beats with varied shot functions & stage styles
  app.post('/api/projects/:id/scenes/split-long-beats', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const { thresholdSec = 7.5 } = (req.body || {}) as { thresholdSec?: number };
    const clampedThreshold = Math.max(5, Math.min(20, Number(thresholdSec) || 7.5));
    const {
      scenes: nextScenes,
      splitCount,
      usedAiDirector,
      estimatedCostUsd,
    } = await expandLongScenesWithDirector(project, clampedThreshold);
    if (splitCount === 0) {
      res.json({ project, splitCount: 0 });
      return;
    }
    const updated = await saveProjectScoped({
      ...project,
      scenes: nextScenes,
      generationLogs: [
        {
          id: `log_${crypto.randomBytes(4).toString('hex')}`,
          timestamp: new Date().toISOString(),
          stage: 'storyboard',
          model: usedAiDirector ? project.config.directorModel : 'tier1-beat-splitter',
          summary: usedAiDirector
            ? `AI Director expanded ${splitCount} long scene(s) into ${nextScenes.length} distinct visual beats with varied shot functions, stage styles & fresh image prompts.`
            : `Auto-split ${splitCount} long scene(s) into ${nextScenes.length} punchy visual beats with varied shot functions & camera choreography.`,
          estimatedCostUsd,
        },
        ...project.generationLogs,
      ],
    });
    res.json({ project: updated, splitCount, usedAiDirector });
  });

  // STAGE 4: Generate real WAV voiceover for a single scene via Gemini TTS
  app.post('/api/projects/:id/scenes/:sceneId/generate-audio', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const scene = project.scenes.find((s) => s.id === req.params.sceneId);
    if (!scene) {
      res.status(404).json({ error: 'Scene not found.' });
      return;
    }
    try {
      const result = await generateSceneVoiceover(project.config, scene);
      const filename = `${scene.id}_${Date.now()}.wav`;
      const audioUrl = await saveProjectMediaScoped(project.id, 'audio', filename, result.wavBuffer);

      const scenes = project.scenes.map((s) =>
        s.id === scene.id
          ? {
              ...s,
              audioUrl,
              audioDurationSec: result.durationSec,
              durationSec: result.durationSec,
              audioVoice: result.voiceUsed,
              audioSource: 'ai-tts' as const,
              audioGeneratedAt: new Date().toISOString(),
            }
          : s
      );

      const updated = await saveProjectScoped({
        ...project,
        scenes,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'audio',
            model: project.config.ttsModel,
            summary: `Voiced Scene ${scene.index} (${result.voiceUsed}, ${result.durationSec}s WAV).`,
            estimatedCostUsd: result.estimatedCostUsd,
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Voiceover generation failed.' });
    }
  });

  // Upload custom narration audio from device for a single scene (auto-converted to 24kHz WAV via FFmpeg)
  app.post('/api/projects/:id/scenes/:sceneId/upload-audio', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const scene = project.scenes.find((s) => s.id === req.params.sceneId);
    if (!scene) {
      res.status(404).json({ error: 'Scene not found.' });
      return;
    }
    try {
      const { dataUrl, filename: origName } = req.body as { dataUrl?: string; filename?: string };
      const match = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl || '');
      if (!match) {
        res.status(400).json({ error: 'Invalid audio file. Upload WAV, MP3, M4A, OGG, or WebM.' });
        return;
      }
      const extFromName = origName?.split('.').pop()?.toLowerCase();
      const extFromMime = match[1].split('/').pop()?.replace('mpeg', 'mp3').replace('x-m4a', 'm4a');
      const rawBuf = Buffer.from(match[2], 'base64');
      const converted = await convertAudioBufferTo24kWav(rawBuf, extFromName || extFromMime || 'mp3');

      const outName = `${scene.id}_upload_${Date.now()}.wav`;
      const audioUrl = await saveProjectMediaScoped(project.id, 'audio', outName, converted.wavBuffer);

      const scenes = project.scenes.map((s) =>
        s.id === scene.id
          ? {
              ...s,
              audioUrl,
              audioDurationSec: converted.durationSec,
              durationSec: converted.durationSec,
              audioVoice: origName ? `Upload · ${origName.slice(0, 22)}` : 'Uploaded Audio',
              audioSource: 'uploaded' as const,
              audioGeneratedAt: new Date().toISOString(),
            }
          : s
      );

      const updated = await saveProjectScoped({
        ...project,
        scenes,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'audio',
            model: 'device-upload-ffmpeg',
            summary: `Uploaded custom narration for Scene ${scene.index} (${converted.durationSec}s WAV).`,
            estimatedCostUsd: 0,
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Audio upload failed.' });
    }
  });

  // Upload a continuous full-episode narration track from device
  app.post('/api/projects/:id/upload-master-audio', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const { dataUrl, filename: origName } = req.body as { dataUrl?: string; filename?: string };
      const match = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl || '');
      if (!match) {
        res.status(400).json({ error: 'Invalid audio payload. Upload MP3, WAV, M4A, OGG, or WebM.' });
        return;
      }
      const extFromName = origName?.split('.').pop()?.toLowerCase();
      const rawBuf = Buffer.from(match[2], 'base64');
      const converted = await convertAudioBufferTo24kWav(rawBuf, extFromName || 'mp3');

      const outName = `master_narration_${Date.now()}.wav`;
      const audioUrl = await saveProjectMediaScoped(project.id, 'audio', outName, converted.wavBuffer);

      const updated = await saveProjectScoped({
        ...project,
        masterAudioUrl: audioUrl,
        masterAudioDurationSec: converted.durationSec,
        masterAudioName: origName || 'Master Narration.wav',
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'audio',
            model: 'device-upload-ffmpeg',
            summary: `Uploaded full-episode narration track "${origName || 'audio'}" (${converted.durationSec}s).`,
            estimatedCostUsd: 0,
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Master audio upload failed.' });
    }
  });

  app.delete('/api/projects/:id/master-audio', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const updated = await saveProjectScoped({
      ...project,
      masterAudioUrl: undefined,
      masterAudioDurationSec: undefined,
      masterAudioName: undefined,
    });
    res.json({ project: updated });
  });

  // Character Forge: create reusable character (2D/2.5D/3D Cartoon / Stickman / Chibi / Cutout) + optional full AI portrait
  app.post('/api/projects/:id/characters/create', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const {
        name,
        role,
        prompt,
        artStyle = project.config.characterArtStyle || 'cartoon-2.5d',
        styleReference = 'match-main-lead',
        isMainCharacter = true,
        generateFullImage = project.config.assetVisualMode === 'premium-ai-image',
        referenceDataUrl,
      } = req.body as {
        name?: string;
        role?: string;
        prompt?: string;
        artStyle?: CharacterArtStyle;
        styleReference?: string;
        isMainCharacter?: boolean;
        generateFullImage?: boolean;
        referenceDataUrl?: string;
      };

      const { effectiveConfig, effectiveArtStyle, useMainLeadRef } = resolveAssetDirectionConfig(
        project,
        styleReference,
        artStyle
      );

      let referenceImage: { mimeType: string; base64: string } | undefined;
      let referenceImageUrl: string | undefined;

      if (referenceDataUrl) {
        const match = /^data:(image\/(png|jpeg|jpg|webp));base64,(.+)$/i.exec(referenceDataUrl);
        if (!match) {
          res.status(400).json({ error: 'Reference image must be PNG, JPG, or WebP.' });
          return;
        }
        const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
        const ext = match[2].toLowerCase() === 'jpeg' ? 'jpg' : match[2].toLowerCase();
        const buf = Buffer.from(match[3], 'base64');
        const fname = `char_ref_${Date.now()}.${ext}`;
        referenceImageUrl = await saveProjectMediaScoped(project.id, 'assets', fname, buf);
        referenceImage = { mimeType, base64: match[3] };
      }

      const result = await generateCustomCharacter({
        config: effectiveConfig,
        name,
        role,
        prompt: prompt || '',
        artStyle: effectiveArtStyle,
        isMainCharacter,
        referenceImage,
        referenceImageUrl,
      });

      let character = result.character;
      let extraCost = 0;
      if (generateFullImage) {
        try {
          let portraitRef: MultimodalImageRef | undefined = referenceImage
            ? { label: `Uploaded reference for ${character.name}`, ...referenceImage }
            : undefined;
          if (!portraitRef && useMainLeadRef) {
            const leadRefs = await collectActiveCastReferences(project);
            if (leadRefs.length > 0) {
              portraitRef = {
                ...leadRefs[0],
                label: `Main Lead visual style reference — match this exact line weight, brushwork, color palette, and art medium while drawing the NEW character "${character.name}"`,
              };
            }
          }
          const img = await generateCharacterRasterPortrait({
            config: effectiveConfig,
            character,
            referenceImage: portraitRef,
          });
          const compressed = await compressToWebpAsset(img.buffer, img.ext);
          const fname = `${character.id}_portrait_${Date.now()}.${compressed.ext}`;
          const avatarImageUrl = await saveProjectMediaScoped(project.id, 'assets', fname, compressed.buffer);
          character = { ...character, avatarImageUrl, imagePrompt: img.imagePrompt };
          extraCost += img.estimatedCostUsd;
          await archiveAssetToUserVault({
            project,
            category: character.isMainCharacter ? 'main-lead' : 'side-lead',
            assetId: character.id,
            name: character.name,
            roleOrCategory: character.role,
            imageBuffer: compressed.buffer,
            ext: compressed.ext,
            visualSignature: character.visualSignature,
            accentProp: character.accentProp,
            imagePrompt: img.imagePrompt,
            artStyle: character.artStyle,
            effectiveConfig,
          });
        } catch {
          // Keep SVG portrait if raster fails
        }
      }

      const nextCharacters = isMainCharacter
        ? [character, ...project.characters]
        : [...project.characters, character];

      const updated = await saveProjectScoped({
        ...project,
        characters: nextCharacters,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'script',
            model: extraCost > 0 ? (project.config.imageModel || 'gemini-3.1-flash-lite-image') : project.config.directorModel,
            summary: `Created ${artStyle} character "${character.name}"${extraCost > 0 ? ' with full AI portrait' : ''}${referenceImage ? ' from reference image' : ''}.`,
            estimatedCostUsd: Number((result.estimatedCostUsd + extraCost).toFixed(4)),
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated, character });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Character creation failed.' });
    }
  });

  // Generate full AI 2D/3D portrait for an existing character
  app.post('/api/projects/:id/characters/:charId/generate-image', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (isVectorProject(project.config)) {
      res.status(400).json({
        error: 'Vector & Character Animation channels use Storycraft 50 SVG character rigs instead of AI raster portraits.',
      });
      return;
    }
    const char = project.characters.find((c) => c.id === req.params.charId);
    if (!char) {
      res.status(404).json({ error: 'Character not found.' });
      return;
    }
    try {
      const { promptOverride, artStyle, styleReference } = (req.body || {}) as {
        promptOverride?: string;
        artStyle?: CharacterArtStyle;
        styleReference?: string;
      };
      const { effectiveConfig, effectiveArtStyle, useMainLeadRef } = resolveAssetDirectionConfig(
        project,
        styleReference,
        artStyle || char.artStyle || project.config.characterArtStyle
      );
      const effectiveChar = {
        ...char,
        artStyle: effectiveArtStyle,
      };
      // Use explicit uploaded referenceImageUrl if present, or Main Lead style ref when matching lead
      let ref = await readMediaAsMultimodalRef(
        project.id,
        char.referenceImageUrl,
        `Reference for ${char.name}`
      );
      if (!ref && useMainLeadRef && !char.isMainCharacter) {
        const leadRefs = await collectActiveCastReferences(project);
        if (leadRefs.length > 0) {
          ref = {
            ...leadRefs[0],
            label: `Main Lead visual style reference — match this exact art style and palette while drawing "${char.name}"`,
          };
        }
      }
      const img = await generateCharacterRasterPortrait({
        config: effectiveConfig,
        character: effectiveChar,
        referenceImage: ref || undefined,
        promptOverride: promptOverride?.trim() || undefined,
      });
      const compressed = await compressToWebpAsset(img.buffer, img.ext);
      const fname = `${char.id}_portrait_${Date.now()}.${compressed.ext}`;
      const avatarImageUrl = await saveProjectMediaScoped(project.id, 'assets', fname, compressed.buffer);

      await archiveAssetToUserVault({
        project,
        category: effectiveChar.isMainCharacter ? 'main-lead' : 'side-lead',
        assetId: effectiveChar.id,
        name: effectiveChar.name,
        roleOrCategory: effectiveChar.role,
        imageBuffer: compressed.buffer,
        ext: compressed.ext,
        visualSignature: effectiveChar.visualSignature,
        accentProp: effectiveChar.accentProp,
        imagePrompt: img.imagePrompt,
        artStyle: effectiveChar.artStyle,
        effectiveConfig,
      });

      const characters = project.characters.map((c) =>
        c.id === char.id
          ? { ...effectiveChar, avatarImageUrl, imagePrompt: img.imagePrompt }
          : c
      );
      const updated = await saveProjectScoped({
        ...project,
        characters,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'script',
            model: img.modelUsed,
            summary: `Generated full ${effectiveChar.artStyle} turnaround portrait for "${char.name}".`,
            estimatedCostUsd: img.estimatedCostUsd,
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Character portrait generation failed.' });
    }
  });

  // Upload custom character image -> Vision AI inspects uploaded pixels & auto-updates visualSignature, accentProp, artStyle, imagePrompt for Prop Scout & Storyboard!
  app.post('/api/projects/:id/characters/:charId/upload-image', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const char = project.characters.find((c) => c.id === req.params.charId);
    if (!char) {
      res.status(404).json({ error: 'Character not found.' });
      return;
    }
    try {
      const { dataUrl } = req.body as { dataUrl?: string };
      const match = /^data:(image\/(png|jpeg|jpg|webp));base64,(.+)$/i.exec(dataUrl || '');
      if (!match) {
        res.status(400).json({ error: 'Character image must be PNG, JPG, or WebP.' });
        return;
      }
      const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
      const ext = match[2].toLowerCase() === 'jpeg' ? 'jpg' : match[2].toLowerCase();
      const base64Data = match[3];
      const buf = Buffer.from(base64Data, 'base64');
      const compressed = await compressToWebpAsset(buf, ext);
      const fname = `${char.id}_custom_${Date.now()}.${compressed.ext}`;
      const avatarImageUrl = await saveProjectMediaScoped(project.id, 'assets', fname, compressed.buffer);

      let visionUpdated = false;
      let visionSummary: string | undefined;
      let visionCost = 0;
      let visionModel: string = project.config.directorModel;

      let updatedChar = {
        ...char,
        avatarImageUrl,
        referenceImageUrl: avatarImageUrl,
      };

      try {
        const vision = await analyzeUploadedCharacterImage({
          config: project.config,
          character: char,
          uploadedImage: { mimeType, base64: base64Data },
        });
        updatedChar = {
          ...updatedChar,
          visualSignature: vision.visualSignature,
          accentProp: vision.accentProp,
          artStyle: vision.detectedArtStyle,
          imagePrompt: vision.imagePrompt,
        };
        visionUpdated = true;
        visionSummary = vision.summary;
        visionCost = vision.estimatedCostUsd;
        visionModel = vision.modelUsed;
      } catch (visionErr) {
        console.warn(
          '[Character Upload Vision Analysis Fallback]',
          visionErr instanceof Error ? visionErr.message : visionErr
        );
      }

      await archiveAssetToUserVault({
        project,
        category: updatedChar.isMainCharacter ? 'main-lead' : 'side-lead',
        assetId: updatedChar.id,
        name: updatedChar.name,
        roleOrCategory: updatedChar.role,
        imageBuffer: compressed.buffer,
        ext: compressed.ext,
        visualSignature: updatedChar.visualSignature,
        accentProp: updatedChar.accentProp,
        imagePrompt: updatedChar.imagePrompt,
        artStyle: updatedChar.artStyle,
      });

      const characters = project.characters.map((c) =>
        c.id === char.id ? updatedChar : c
      );
      const updated = await saveProjectScoped({
        ...project,
        characters,
        generationLogs: visionUpdated
          ? [
              {
                id: `log_${crypto.randomBytes(4).toString('hex')}`,
                timestamp: new Date().toISOString(),
                stage: 'script',
                model: visionModel,
                summary: `Vision AI synced "${char.name}" traits from uploaded reference artwork (${updatedChar.artStyle}).`,
                estimatedCostUsd: visionCost,
              },
              ...project.generationLogs,
            ]
          : project.generationLogs,
      });
      res.json({ project: updated, visionUpdated, visionSummary });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Character image upload failed.' });
    }
  });

  // Agentic Smart Prop Scout: analyze Script Acts + Storyboard + Active Main Cast + Uploaded Character Reference Artwork -> customizable Prop Blueprints
  app.post('/api/projects/:id/props/scout', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const castRefs = await collectActiveCastReferences(project);
      const result = await scoutSmartPropsFromStory(project, castRefs);
      await saveProjectScoped({
        ...project,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'script',
            model: result.modelUsed,
            summary: `Smart Prop Scout proposed ${result.blueprints.length} Act-linked side props${castRefs.length > 0 ? ` matched to ${castRefs.length} uploaded/AI cast visual ref(s)` : ''}.`,
            estimatedCostUsd: result.estimatedCostUsd,
          },
          ...project.generationLogs,
        ],
      });
      res.json({ blueprints: result.blueprints, modelUsed: result.modelUsed });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Smart prop discovery failed.' });
    }
  });

  // AI Suggest a missing story-relevant Character or Side Prop directly inside the Add New form
  app.post('/api/projects/:id/cast-asset/suggest', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const { kind = 'prop', excludeNames = [] } = req.body as {
        kind?: 'character' | 'prop';
        excludeNames?: string[];
      };
      const result = await suggestMissingCastOrProp(
        project,
        kind === 'character' ? 'character' : 'prop',
        Array.isArray(excludeNames) ? excludeNames : []
      );
      res.json({ suggestion: result.suggestion, modelUsed: result.modelUsed });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Story asset suggestion failed.',
      });
    }
  });

  // Batch forge selected Smart Prop Blueprints (creates SVG + optional full AI raster images matching active cast visual refs + auto-attaches to matching Act scenes!)
  app.post('/api/projects/:id/props/forge-batch', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const {
        blueprints = [],
        generateFullImages = project.config.assetVisualMode === 'premium-ai-image',
      } = req.body as { blueprints?: PropBlueprint[]; generateFullImages?: boolean };

      if (!Array.isArray(blueprints) || blueprints.length === 0) {
        res.status(400).json({ error: 'Select at least one prop blueprint to forge.' });
        return;
      }

      const forgedProps: NonNullable<typeof project.props> = [];
      let totalCost = 0;

      for (const bp of blueprints) {
        const { effectiveConfig, effectiveArtStyle, useMainLeadRef } = resolveAssetDirectionConfig(
          project,
          bp.styleReference || 'match-main-lead',
          bp.artStyle
        );
        const result = await generateCustomProp({
          config: effectiveConfig,
          name: bp.name,
          category: bp.category,
          prompt: bp.description,
          artStyle: effectiveArtStyle,
          actNumbers: bp.actNumbers,
          linkedCastIds: bp.linkedCastIds,
          sceneRelevance: bp.sceneRelevance,
          imagePrompt: bp.imagePrompt,
        });
        let prop = {
          ...result.prop,
          storyRole: bp.storyRole,
          states: bp.states,
          interactions: bp.interactions,
          continuityNote: bp.continuityNote,
          generatedForStyleKey: computeVisualStyleKey(effectiveConfig),
        };
        totalCost += result.estimatedCostUsd;

        if (generateFullImages) {
          try {
            const castStyleRefs = useMainLeadRef
              ? await collectActiveCastReferences(project, bp.linkedCastIds)
              : [];
            const img = await generatePropRasterImage({
              config: effectiveConfig,
              prop,
              styleReferences: castStyleRefs,
            });
            const compressed = await compressToWebpAsset(img.buffer, img.ext);
            const fname = `${prop.id}_ai_${Date.now()}.${compressed.ext}`;
            const imageUrl = await saveProjectMediaScoped(project.id, 'assets', fname, compressed.buffer);
            prop = { ...prop, imageUrl, imagePrompt: img.imagePrompt };
            totalCost += img.estimatedCostUsd;
            await archiveAssetToUserVault({
              project,
              category: 'prop',
              assetId: prop.id,
              name: prop.name,
              roleOrCategory: prop.category,
              imageBuffer: compressed.buffer,
              ext: compressed.ext,
              visualSignature: prop.description,
              imagePrompt: img.imagePrompt,
              artStyle: prop.artStyle,
              effectiveConfig,
            });
          } catch {
            // Keep SVG fallback
          }
        }
        forgedProps.push(prop);
      }

      // Auto-link forged props to existing storyboard scenes matching their Act numbers!
      const updatedScenes = project.scenes.map((scene) => {
        const matchingNewIds = forgedProps
          .filter((p) => p.actNumbers?.includes(scene.actNumber))
          .map((p) => p.id);
        if (matchingNewIds.length === 0) return scene;
        return {
          ...scene,
          propIds: Array.from(new Set([...(scene.propIds || []), ...matchingNewIds])),
        };
      });

      const updated = await saveProjectScoped({
        ...project,
        props: [...forgedProps, ...(project.props || [])],
        scenes: updatedScenes,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'script',
            model: generateFullImages ? (project.config.imageModel || 'gemini-3.1-flash-lite-image') : project.config.directorModel,
            summary: `Forged ${forgedProps.length} Act-linked side props${generateFullImages ? ' with full AI artwork' : ''} & synced to matching storyboard scenes.`,
            estimatedCostUsd: Number(totalCost.toFixed(4)),
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated, forgedCount: forgedProps.length });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Batch prop forge failed.' });
    }
  });

  // Side Prop Forge: create reusable side prop asset from prompt and/or uploaded reference image
  app.post('/api/projects/:id/props/create', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const {
        name,
        category,
        prompt,
        artStyle = project.config.characterArtStyle || 'cartoon-2.5d',
        styleReference = 'match-main-lead',
        actNumbers,
        linkedCastIds,
        sceneRelevance,
        imagePrompt,
        generateFullImage = project.config.assetVisualMode === 'premium-ai-image',
        referenceDataUrl,
      } = req.body as {
        name?: string;
        category?: string;
        prompt?: string;
        artStyle?: CharacterArtStyle;
        styleReference?: string;
        actNumbers?: number[];
        linkedCastIds?: string[];
        sceneRelevance?: string;
        imagePrompt?: string;
        generateFullImage?: boolean;
        referenceDataUrl?: string;
      };

      const { effectiveConfig, effectiveArtStyle, useMainLeadRef } = resolveAssetDirectionConfig(
        project,
        styleReference,
        artStyle
      );

      let referenceImage: { mimeType: string; base64: string } | undefined;
      let imageUrl: string | undefined;
      let uploadedWebp: { buffer: Buffer; ext: string } | undefined;

      if (referenceDataUrl) {
        const match = /^data:(image\/(png|jpeg|jpg|webp));base64,(.+)$/i.exec(referenceDataUrl);
        if (!match) {
          res.status(400).json({ error: 'Prop reference image must be PNG, JPG, or WebP.' });
          return;
        }
        const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
        const ext = match[2].toLowerCase() === 'jpeg' ? 'jpg' : match[2].toLowerCase();
        const buf = Buffer.from(match[3], 'base64');
        uploadedWebp = await compressToWebpAsset(buf, ext);
        const fname = `prop_ref_${Date.now()}.${uploadedWebp.ext}`;
        imageUrl = await saveProjectMediaScoped(project.id, 'assets', fname, uploadedWebp.buffer);
        referenceImage = { mimeType, base64: match[3] };
      }

      const result = await generateCustomProp({
        config: effectiveConfig,
        name,
        category,
        prompt: prompt || '',
        artStyle: effectiveArtStyle,
        actNumbers,
        linkedCastIds,
        sceneRelevance,
        imagePrompt,
        referenceImage,
        imageUrl,
      });

      let prop = {
        ...result.prop,
        generatedForStyleKey: computeVisualStyleKey(effectiveConfig),
      };
      let extraCost = 0;
      if (generateFullImage && !imageUrl) {
        try {
          const castStyleRefs = useMainLeadRef
            ? await collectActiveCastReferences(project, linkedCastIds)
            : [];
          const img = await generatePropRasterImage({
            config: effectiveConfig,
            prop,
            styleReferences: castStyleRefs,
          });
          const compressed = await compressToWebpAsset(img.buffer, img.ext);
          const fname = `${prop.id}_ai_${Date.now()}.${compressed.ext}`;
          const aiUrl = await saveProjectMediaScoped(project.id, 'assets', fname, compressed.buffer);
          prop = { ...prop, imageUrl: aiUrl, imagePrompt: img.imagePrompt };
          extraCost += img.estimatedCostUsd;
          await archiveAssetToUserVault({
            project,
            category: 'prop',
            assetId: prop.id,
            name: prop.name,
            roleOrCategory: prop.category,
            imageBuffer: compressed.buffer,
            ext: compressed.ext,
            visualSignature: prop.description,
            imagePrompt: img.imagePrompt,
            artStyle: prop.artStyle,
            effectiveConfig,
          });
        } catch {
          // Keep SVG fallback
        }
      } else if (uploadedWebp) {
        await archiveAssetToUserVault({
          project,
          category: 'prop',
          assetId: prop.id,
          name: prop.name,
          roleOrCategory: prop.category,
          imageBuffer: uploadedWebp.buffer,
          ext: uploadedWebp.ext,
          visualSignature: prop.description,
          imagePrompt: prop.imagePrompt,
          artStyle: prop.artStyle,
          effectiveConfig,
        });
      }

      const updatedScenes = project.scenes.map((scene) => {
        if (!prop.actNumbers?.includes(scene.actNumber)) return scene;
        return {
          ...scene,
          propIds: Array.from(new Set([...(scene.propIds || []), prop.id])),
        };
      });

      const updated = await saveProjectScoped({
        ...project,
        props: [prop, ...(project.props || [])],
        scenes: updatedScenes,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'script',
            model: extraCost > 0 ? (project.config.imageModel || 'gemini-3.1-flash-lite-image') : project.config.directorModel,
            summary: `Created side prop "${prop.name}" (${prop.category}) for Act ${prop.actNumbers?.join(', ') || '1'}.`,
            estimatedCostUsd: Number((result.estimatedCostUsd + extraCost).toFixed(4)),
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated, prop });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Prop creation failed.' });
    }
  });

  // Generate full AI image for an existing prop
  app.post('/api/projects/:id/props/:propId/generate-image', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (isVectorProject(project.config)) {
      res.status(400).json({
        error: 'Vector & Character Animation channels use Storycraft 50 SVG props and custom SVG components instead of AI raster prop images.',
      });
      return;
    }
    const prop = (project.props || []).find((p) => p.id === req.params.propId);
    if (!prop) {
      res.status(404).json({ error: 'Prop not found.' });
      return;
    }
    try {
      const { styleReference } = (req.body || {}) as { styleReference?: string };
      const { effectiveConfig, effectiveArtStyle, useMainLeadRef } = resolveAssetDirectionConfig(
        project,
        styleReference,
        prop.artStyle
      );
      const effectiveProp = { ...prop, artStyle: effectiveArtStyle };
      const ref = useMainLeadRef
        ? await readMediaAsMultimodalRef(project.id, prop.imageUrl, `Reference for prop ${prop.name}`)
        : null;
      const castStyleRefs = useMainLeadRef
        ? await collectActiveCastReferences(project, prop.linkedCastIds)
        : [];
      const img = await generatePropRasterImage({
        config: effectiveConfig,
        prop: effectiveProp,
        referenceImage: ref || undefined,
        styleReferences: castStyleRefs,
      });
      const compressed = await compressToWebpAsset(img.buffer, img.ext);
      const fname = `${prop.id}_ai_${Date.now()}.${compressed.ext}`;
      const imageUrl = await saveProjectMediaScoped(project.id, 'assets', fname, compressed.buffer);

      await archiveAssetToUserVault({
        project,
        category: 'prop',
        assetId: prop.id,
        name: prop.name,
        roleOrCategory: prop.category,
        imageBuffer: compressed.buffer,
        ext: compressed.ext,
        visualSignature: prop.description,
        imagePrompt: img.imagePrompt,
        artStyle: effectiveProp.artStyle,
        effectiveConfig,
      });

      const props = (project.props || []).map((p) =>
        p.id === prop.id ? { ...p, imageUrl, imagePrompt: img.imagePrompt } : p
      );
      const updated = await saveProjectScoped({
        ...project,
        props,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'script',
            model: img.modelUsed,
            summary: `Generated full AI prop image for "${prop.name}".`,
            estimatedCostUsd: img.estimatedCostUsd,
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Prop image generation failed.' });
    }
  });

  // Upload custom prop image (BYO external render!)
  app.post('/api/projects/:id/props/:propId/upload-image', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const prop = (project.props || []).find((p) => p.id === req.params.propId);
    if (!prop) {
      res.status(404).json({ error: 'Prop not found.' });
      return;
    }
    try {
      const { dataUrl } = req.body as { dataUrl?: string };
      const match = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i.exec(dataUrl || '');
      if (!match) {
        res.status(400).json({ error: 'Prop image must be PNG, JPG, or WebP.' });
        return;
      }
      const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
      const buf = Buffer.from(match[2], 'base64');
      const compressed = await compressToWebpAsset(buf, ext);
      const fname = `${prop.id}_upload_${Date.now()}.${compressed.ext}`;
      const imageUrl = await saveProjectMediaScoped(project.id, 'assets', fname, compressed.buffer);

      await archiveAssetToUserVault({
        project,
        category: 'prop',
        assetId: prop.id,
        name: prop.name,
        roleOrCategory: prop.category,
        imageBuffer: compressed.buffer,
        ext: compressed.ext,
        visualSignature: prop.description,
        imagePrompt: prop.imagePrompt,
        artStyle: prop.artStyle,
      });

      const props = (project.props || []).map((p) =>
        p.id === prop.id ? { ...p, imageUrl } : p
      );
      const updated = await saveProjectScoped({ ...project, props });
      res.json({ project: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Prop image upload failed.' });
    }
  });

  // =========================================================================
  // USER-SCOPED CAST & PROP MEDIA VAULT (Compressed WebP in Supabase Storage)
  // =========================================================================
  app.get('/api/vault', async (_req, res) => {
    try {
      const assets = await listUserVaultAssetsScoped();
      res.json({ assets });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load Vault assets.' });
    }
  });

  app.delete('/api/vault/:assetId', async (req, res) => {
    try {
      const assets = await deleteUserVaultAssetScoped(req.params.assetId);
      res.json({ assets });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to remove Vault asset.' });
    }
  });

  app.post('/api/projects/:id/vault/import', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const { assetId, asMainLead, actNumbers } = (req.body || {}) as {
        assetId?: string;
        asMainLead?: boolean;
        actNumbers?: number[];
      };
      if (!assetId) {
        res.status(400).json({ error: 'assetId is required.' });
        return;
      }
      const vaultAssets = await listUserVaultAssetsScoped();
      const asset = vaultAssets.find((a) => a.id === assetId);
      if (!asset) {
        res.status(404).json({ error: 'Vault asset not found.' });
        return;
      }

      if (asset.category === 'prop') {
        const newPropId = `prop_${crypto.randomBytes(4).toString('hex')}`;
        const acts =
          Array.isArray(actNumbers) && actNumbers.length > 0
            ? actNumbers
            : project.script?.acts?.length
              ? project.script.acts.map((a) => a.actNumber)
              : [1];
        const newProp = {
          id: newPropId,
          name: asset.name,
          category: asset.roleOrCategory || 'Handheld Prop',
          description: asset.visualSignature,
          artStyle: asset.artStyle || project.config.characterArtStyle || 'cartoon-3d-pixar',
          actNumbers: acts,
          linkedCastIds: project.characters.filter((c) => c.isMainCharacter).map((c) => c.id),
          sceneRelevance: `Reused from Vault (${asset.channelName})`,
          svgCode: '',
          imageUrl: asset.imageUrl,
          imagePrompt: asset.imagePrompt || asset.visualSignature,
          generatedForStyleKey: computeVisualStyleKey(project.config),
          createdAt: new Date().toISOString(),
        };
        const updatedScenes = project.scenes.map((scene) =>
          acts.includes(scene.actNumber)
            ? { ...scene, propIds: Array.from(new Set([...(scene.propIds || []), newPropId])) }
            : scene
        );
        const updated = await saveProjectScoped({
          ...project,
          props: [newProp, ...(project.props || [])],
          scenes: updatedScenes,
        });
        res.json({ project: updated, importedName: asset.name, importedKind: 'prop' });
        return;
      }

      const isMain = typeof asMainLead === 'boolean' ? asMainLead : asset.category === 'main-lead';
      const newCharId = `char_${crypto.randomBytes(4).toString('hex')}`;
      const newChar = {
        id: newCharId,
        name: asset.name,
        role: asset.roleOrCategory || (isMain ? 'Main Lead' : 'Supporting Character'),
        visualSignature: asset.visualSignature,
        accentProp: asset.accentProp || 'signature item',
        lineColor: project.config.palette.ink || '#1E293B',
        expressions: ['neutral', 'happy', 'surprised', 'determined'],
        artStyle: asset.artStyle || project.config.characterArtStyle || 'cartoon-3d-pixar',
        isMainCharacter: isMain,
        svgAvatar: '',
        avatarImageUrl: asset.imageUrl,
        referenceImageUrl: asset.imageUrl,
        imagePrompt: asset.imagePrompt || asset.visualSignature,
        generatedForStyleKey: computeVisualStyleKey(project.config),
      };
      const nextCharacters = isMain
        ? [newChar, ...project.characters]
        : [...project.characters, newChar];
      const updated = await saveProjectScoped({
        ...project,
        characters: nextCharacters,
      });
      res.json({ project: updated, importedName: asset.name, importedKind: 'character' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Vault import failed.' });
    }
  });

  // Context-aware inline "Generate Idea" mini-button endpoint across Config, Script, and Storyboard
  app.post('/api/projects/:id/ai/suggest', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const payload = req.body as AiSuggestRequest;
      const suggestion = await generateContextAwareIdea(project, payload);

      // Append lightweight log entry
      await saveProjectScoped({
        ...project,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: payload.field.startsWith('scene')
              ? 'storyboard'
              : payload.field.startsWith('script')
                ? 'script'
                : 'config',
            model: suggestion.modelUsed || project.config.directorModel,
            summary: `AI Idea (${payload.field}): ${suggestion.summary}`,
            estimatedCostUsd: suggestion.estimatedCostUsd,
          },
          ...project.generationLogs,
        ],
      });

      res.json({ suggestion });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'AI idea generation failed.' });
    }
  });

  // Stateless AI episode & channel pitch endpoint for Create New Episode Project modal
  app.post('/api/ai/suggest-new-episode', async (req, res) => {
    try {
      const payload = req.body as NewEpisodeSuggestPayload;
      const suggestion = await suggestNewEpisodeIdea(payload);
      res.json({ suggestion });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Episode AI suggestion failed.' });
    }
  });

  // Analyze an existing YouTube channel URL and pitch a differentiated alternative channel concept
  app.post('/api/ai/analyze-youtube-channel', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        youtubeUrl?: unknown;
        previousChannelNames?: unknown;
        previousAngles?: unknown;
        languageSimplicity?: unknown;
      };
      const youtubeUrl = typeof body.youtubeUrl === 'string' ? body.youtubeUrl.trim() : '';
      if (!youtubeUrl) {
        res.status(400).json({ error: 'Please paste a YouTube channel link (e.g. https://www.youtube.com/@ChannelName).' });
        return;
      }

      let snapshot;
      try {
        snapshot = await inspectYoutubeChannel(youtubeUrl);
      } catch (validationErr) {
        res.status(400).json({
          error:
            validationErr instanceof Error
              ? validationErr.message
              : 'Invalid YouTube channel link.',
        });
        return;
      }

      const previousChannelNames = Array.isArray(body.previousChannelNames)
        ? body.previousChannelNames.filter((x): x is string => typeof x === 'string').slice(0, 8)
        : [];
      const previousAngles = Array.isArray(body.previousAngles)
        ? body.previousAngles.filter((x): x is string => typeof x === 'string').slice(0, 8)
        : [];
      const languageSimplicity =
        body.languageSimplicity === 'ultra-simple' ||
        body.languageSimplicity === 'everyday-human' ||
        body.languageSimplicity === 'storyteller-rich'
          ? body.languageSimplicity
          : 'everyday-human';

      const pitch = await analyzeYoutubeChannelAndPitchAlternative({
        snapshot,
        previousChannelNames,
        previousAngles,
        languageSimplicity,
      });
      res.json({ pitch });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'YouTube channel analysis failed.',
      });
    }
  });

  // Studio Profile, Multi-Provider BYOK Routing & Server Secret Status (never exposes secret values)
  app.put('/api/setup/provider-key', (req, res) => {
    try {
      if (deployment.mode !== 'local') { res.status(403).json({ error: 'Cloud keys are managed by the instance operator.' }); return; }
      if (!req.is('application/json') || !req.headers.origin) { res.status(403).json({ error: 'Use the local setup screen.' }); return; }
      saveLocalProviderKey(req.body?.provider, req.body?.key);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save provider key.' });
    }
  });

  app.get('/api/settings', async (_req, res) => {
    try {
      const user = getCurrentAuthUser();
      res.json(await getStudioSettingsPayloadScoped(user?.id, user?.displayName));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load settings.' });
    }
  });

  app.put('/api/settings', async (req, res) => {
    try {
      const user = getCurrentAuthUser();
      const patch = (req.body || {}) as Partial<StudioSettings>;
      const updated = await saveStudioSettingsScoped(patch, user?.id, user?.email);
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update settings.' });
    }
  });

  app.get('/api/settings/openrouter-speech-catalog', async (req, res) => {
    try {
      const model =
        typeof req.query.model === 'string' && req.query.model.trim()
          ? req.query.model.trim()
          : 'heygen/heygen-voice-1-turbo';
      const catalog = await fetchOpenRouterSpeechModelCatalog(model);
      res.json({ catalog });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to fetch OpenRouter speech catalog.',
      });
    }
  });

  app.post('/api/settings/test-provider', async (req, res) => {
    const provider = String(req.body?.provider || '') as AiProviderId;
    if (!['gemini', 'openrouter', 'openai', 'anthropic', 'elevenlabs'].includes(provider)) {
      res.status(400).json({ error: 'Invalid provider identifier.' });
      return;
    }
    const result = await testProviderConnection(provider);
    res.json(result);
  });

  // Batch generate voiceovers for all unvoiced (or all) scenes
  app.post('/api/projects/:id/generate/audio-batch', async (req, res) => {
    let project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const { onlyMissing = true } = (req.body || {}) as { onlyMissing?: boolean };
    const targets = project.scenes.filter((s) => (onlyMissing ? !s.audioUrl : true));

    if (targets.length === 0) {
      res.json({ project, voicedCount: 0 });
      return;
    }

    try {
      let totalCost = 0;
      const updatedScenes = [...project.scenes];

      for (const scene of targets) {
        const result = await generateSceneVoiceover(project.config, scene);
        const filename = `${scene.id}_${Date.now()}.wav`;
        const audioUrl = await saveProjectMediaScoped(project.id, 'audio', filename, result.wavBuffer);
        totalCost += result.estimatedCostUsd;

        const idx = updatedScenes.findIndex((s) => s.id === scene.id);
        if (idx >= 0) {
          updatedScenes[idx] = {
            ...updatedScenes[idx],
            audioUrl,
            audioDurationSec: result.durationSec,
            durationSec: result.durationSec,
            audioVoice: result.voiceUsed,
            audioGeneratedAt: new Date().toISOString(),
          };
        }
      }

      project = await saveProjectScoped({
        ...project,
        scenes: updatedScenes,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'audio',
            model: project.config.ttsModel,
            summary: `Batch voiced ${targets.length} scenes using ${project.config.primaryVoice}.`,
            estimatedCostUsd: Number(totalCost.toFixed(4)),
          },
          ...project.generationLogs,
        ],
      });

      res.json({ project, voicedCount: targets.length });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Batch voiceover generation failed.' });
    }
  });

  // STAGE 6: Render full MP4 via FFmpeg + sharp
  app.post('/api/projects/:id/render', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (project.config.enforceSampleGate && !project.sampleApproval.approved) {
      res.status(400).json({
        error: 'Sample Approval Gate is enabled. Review and approve the 20s preview before final render.',
      });
      return;
    }
    try {
      const renderRecord = await renderProjectMp4(project);
      const updated = await saveProjectScoped({
        ...project,
        renders: [renderRecord, ...project.renders],
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'render',
            model: 'ffmpeg-local-code-engine',
            summary: `Rendered ${renderRecord.resolution} MP4 (${renderRecord.durationSec}s) + SRT/VTT & Autopilot manifest.`,
            estimatedCostUsd: 0,
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated, render: renderRecord });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'MP4 render failed.' });
    }
  });

  // STAGE 6A-Cloud: Get signed Supabase Storage upload URL for browser-rendered videos (bypasses Vercel 4.5MB body cap)
  app.post('/api/projects/:id/renders/upload-url', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const ext = req.body?.fileExt === 'webm' ? 'webm' : 'mp4';
      const renderId = `rnd_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
      const filename = `${renderId}.${ext}`;
      const user = getCurrentAuthUser();

      if (user?.id && isSupabaseBackendEnabled()) {
        const signed = await dbCreateSignedMediaUploadUrl(user.id, project.id, 'renders', filename);
        res.json({
          mode: 'supabase-signed',
          renderId,
          filename,
          signedUrl: signed.signedUrl,
          token: signed.token,
          publicUrl: signed.publicUrl,
        });
        return;
      }

      res.json({
        mode: 'local-upload',
        renderId,
        filename,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to prepare render upload URL.',
      });
    }
  });

  // Local dev fallback for saving browser-rendered video bytes when Supabase is not configured
  app.post('/api/projects/:id/renders/upload-local', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const { filename, dataUrl } = (req.body || {}) as { filename?: string; dataUrl?: string };
      if (!filename || !dataUrl || !dataUrl.includes(',')) {
        res.status(400).json({ error: 'Missing filename or video data.' });
        return;
      }
      const safeName = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
      const base64 = dataUrl.split(',')[1] || '';
      const buf = Buffer.from(base64, 'base64');
      const publicUrl = await saveProjectMediaScoped(project.id, 'renders', safeName, buf);
      res.json({ publicUrl });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Local render upload failed.',
      });
    }
  });

  // STAGE 6A-Register: Permanently register a completed browser render build & advance project status to "rendered"
  app.post('/api/projects/:id/renders/register', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const body = (req.body || {}) as {
        renderId?: string;
        videoUrl?: string;
        durationSec?: number;
        resolution?: string;
        aspectRatio?: '16:9' | '9:16';
        fileSizeBytes?: number;
        fileExt?: 'mp4' | 'webm';
      };

      if (!body.videoUrl || typeof body.videoUrl !== 'string') {
        res.status(400).json({ error: 'Missing rendered video URL.' });
        return;
      }

      const renderRecord: RenderRecord = {
        id: body.renderId || `rnd_${Date.now().toString(36)}`,
        createdAt: new Date().toISOString(),
        status: 'completed',
        videoUrl: body.videoUrl,
        srtUrl: `/api/projects/${project.id}/export/srt`,
        vttUrl: `/api/projects/${project.id}/export/vtt`,
        manifestUrl: `/api/projects/${project.id}/export/manifest`,
        durationSec: Math.max(1, Number(body.durationSec) || project.config.targetDurationSec || 10),
        resolution: body.resolution || (project.config.resolution === '1080p' ? '1920x1080' : '1280x720'),
        aspectRatio: body.aspectRatio || project.config.aspectRatio,
        fileSizeBytes: Math.max(0, Number(body.fileSizeBytes) || 0),
        fileExt: body.fileExt === 'webm' ? 'webm' : 'mp4',
        renderEngine: 'browser',
      };

      const updated = await saveProjectScoped({
        ...project,
        status: 'rendered',
        renders: [renderRecord, ...project.renders],
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'render',
            model: 'browser-canvas-webaudio',
            summary: `Saved browser render ${renderRecord.resolution} ${(renderRecord.fileExt || 'mp4').toUpperCase()} (${renderRecord.durationSec}s) to project builds.`,
            estimatedCostUsd: 0,
          },
          ...project.generationLogs,
        ],
      });

      res.json({ project: updated, render: renderRecord });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to register completed render.',
      });
    }
  });

  // STAGE 6B: Generate YouTube Publishing Kit & PNG Thumbnail (Vercel-safe via in-memory sharp + Supabase Storage!)
  app.post('/api/projects/:id/generate/publishing', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const { thumbnailAspectRatio: requestedRatio, revisionNote } = (req.body || {}) as {
        thumbnailAspectRatio?: string;
        revisionNote?: string;
      };
      const thumbRatio: '16:9' | '9:16' =
        requestedRatio === '9:16' || requestedRatio === '16:9'
          ? requestedRatio
          : project.config.aspectRatio === '9:16'
            ? '9:16'
            : '16:9';
      const targetW = thumbRatio === '9:16' ? 1080 : 1280;
      const targetH = thumbRatio === '9:16' ? 1920 : 720;

      const result = await generatePublishingKit(
        project.title,
        project.config,
        project.script,
        project.scenes,
        project.characters,
        thumbRatio,
        revisionNote,
        project.publishingKit
      );

      let pngUrl: string | undefined;
      if (result.thumbnailBuffer) {
        try {
          const pngBuffer = await sharp(result.thumbnailBuffer)
            .resize(targetW, targetH, { fit: 'cover' })
            .png({ compressionLevel: 7 })
            .toBuffer();
          const fname = `thumbnail_${thumbRatio.replace(':', 'x')}_${Date.now()}.png`;
          pngUrl = await saveProjectMediaScoped(project.id, 'exports', fname, pngBuffer);
        } catch {
          const fname = `thumbnail_${thumbRatio.replace(':', 'x')}_${Date.now()}.png`;
          pngUrl = await saveProjectMediaScoped(project.id, 'exports', fname, result.thumbnailBuffer);
        }
      } else if (result.kit.thumbnailSvg) {
        try {
          const pngBuffer = await sharp(Buffer.from(result.kit.thumbnailSvg, 'utf8'))
            .resize(targetW, targetH, { fit: 'cover' })
            .png()
            .toBuffer();
          const fname = `thumbnail_${thumbRatio.replace(':', 'x')}_${Date.now()}.png`;
          pngUrl = await saveProjectMediaScoped(project.id, 'exports', fname, pngBuffer);
        } catch {
          // Non-fatal fallback
        }
      }
      const kit = { ...result.kit, thumbnailPngUrl: pngUrl, thumbnailAspectRatio: thumbRatio };

      const updated = await saveProjectScoped({
        ...project,
        publishingKit: kit,
        generationLogs: [
          {
            id: `log_${crypto.randomBytes(4).toString('hex')}`,
            timestamp: new Date().toISOString(),
            stage: 'render',
            model: result.thumbnailModelUsed || project.config.directorModel,
            summary: `Generated YouTube Publishing Kit (5 titles, SEO description, tags & premium ${targetW}×${targetH} ${thumbRatio === '9:16' ? 'Shorts' : 'Long-Form'} AI PNG thumbnail).`,
            estimatedCostUsd: result.estimatedCostUsd,
          },
          ...project.generationLogs,
        ],
      });
      res.json({ project: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Publishing kit generation failed.' });
    }
  });

  // Direct attachment download for Publishing Kit PNG (never navigates user to Supabase Storage URL)
  app.get('/api/projects/:id/publishing/thumbnail-download', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const kit = project.publishingKit;
    if (!kit) {
      res.status(404).json({ error: 'No publishing kit generated yet.' });
      return;
    }
    const isShort = kit.thumbnailAspectRatio === '9:16';
    const safeSlug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || 'episode';
    const filename = `${safeSlug}-thumbnail-${isShort ? '1080x1920-shorts' : '1280x720'}.png`;

    try {
      let pngBuffer: Buffer | null = null;
      if (kit.thumbnailPngUrl) {
        if (/^https?:\/\//i.test(kit.thumbnailPngUrl)) {
          const upstream = await fetch(kit.thumbnailPngUrl);
          if (upstream.ok) {
            pngBuffer = Buffer.from(await upstream.arrayBuffer());
          }
        } else {
          const mediaMatch = /\/media\/[^/]+\/([^/]+)\/([^/?#]+)/.exec(kit.thumbnailPngUrl);
          const localPath = mediaMatch
            ? resolveProjectMediaPath(project.id, mediaMatch[1], mediaMatch[2])
            : null;
          if (localPath && fs.existsSync(localPath)) {
            pngBuffer = fs.readFileSync(localPath);
          }
        }
      }
      if (!pngBuffer && kit.thumbnailSvg) {
        pngBuffer = await sharp(Buffer.from(kit.thumbnailSvg, 'utf8'))
          .resize(isShort ? 1080 : 1280, isShort ? 1920 : 720, { fit: 'cover' })
          .png()
          .toBuffer();
      }
      if (!pngBuffer) {
        res.status(404).json({ error: 'Thumbnail PNG file not found.' });
        return;
      }
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(pngBuffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Thumbnail download failed.' });
    }
  });

  // Direct text exports (SRT, VTT, Autopilot Manifest, Mode A Prompt Pack)
  app.get('/api/projects/:id/export/:kind', async (req, res) => {
    const project = await getProjectScoped(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const kind = req.params.kind;
    const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || project.id;

    if (kind === 'srt' || kind === 'vtt') {
      const subs = buildSubtitles(project.scenes, project.config.interScenePauseSec);
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.${kind}"`);
      res.type('text/plain; charset=utf-8').send(kind === 'srt' ? subs.srt : subs.vtt);
      return;
    }
    if (kind === 'manifest') {
      res.setHeader('Content-Disposition', `attachment; filename="${slug}-autopilot.json"`);
      res.json(buildAutopilotManifest(project));
      return;
    }
    if (kind === 'mode-a-prompts') {
      const text = project.scenes
        .map(
          (s, i) =>
            `=== SHOT ${i + 1}: ${s.title} (${s.durationSec}s · ${s.cameraMotion}) ===\nNarration: ${s.narration}\nVideo Prompt (Google Flow / Veo):\n${s.modeAVideoPrompt}\n`
        )
        .join('\n');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}-mode-a-prompts.txt"`);
      res.type('text/plain; charset=utf-8').send(text);
      return;
    }
    res.status(400).json({ error: 'Unsupported export format.' });
  });

  return app;
}

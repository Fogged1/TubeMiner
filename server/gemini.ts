import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import crypto from 'node:crypto';
import type {
  AiSuggestRequest,
  AiSuggestResponse,
  AspectRatio,
  CharacterArtStyle,
  CharacterProfile,
  CustomVectorAsset,
  ImageGenModel,
  ProjectConfig,
  PropAsset,
  PropBlueprint,
  PropStoryRole,
  PublishingKit,
  ScriptDocument,
  ShotFunction,
  StageMotionStyle,
  StoryScene,
  StyleId,
  StudioProject,
  VectorAssetCategory,
  VectorEpisodeAssetPlan,
  VectorSceneChoreography,
  YoutubeChannelPitchResult,
} from '../src/shared/types.ts';
import {
  CHARACTER_ART_STYLES,
  CHARACTER_TURNAROUND_FRAMING,
  SHARED_PRESET_INSTRUCTIONS,
  SHOT_FUNCTION_OPTIONS,
  STAGE_MOTION_STYLE_OPTIONS,
  STYLE_CATALOG,
  buildHumanWritingStyleDirective,
  computeVisualStyleKey,
  getCharacterArtStyleById,
  getMediaDirectionMode,
  getProductionModeById,
  getStyleById,
  planCoverageForProject,
  resolveHeyGenVoiceAndStyle,
  resolveVisualAndCharacterDirection,
  type LanguageSimplicityLevel,
  type ResolvedVisualDirection,
} from '../src/shared/catalog.ts';
import {
  STORYCRAFT_ASSETS,
  STORYCRAFT_RECIPES,
  buildDefaultVectorChoreography,
  buildVectorAiCatalogSummary,
  getVectorArtKitById,
  getVectorAssetById,
  getVectorFormatById,
  isVectorProject,
  validateAndNormalizeChoreography,
} from '../src/shared/vectorLibrary.ts';
import {
  computeTimelineMilestones,
  getDefaultTimelineScrollConfig,
} from '../src/shared/timelineScroll.ts';
import { splitLongScenesIntoBeats } from '../src/shared/motion.ts';
import { getEffectiveStudioSettings, isProviderConfigured, loadStudioSettings } from './settings.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import {
  callExternalImageProvider,
  callExternalJsonProvider,
  callExternalTtsProvider,
  callOpenRouterSpeech,
  summarizeSchemaForPrompt,
} from './providers.ts';
import { convertAudioBufferTo24kWav } from './renderer.ts';
import type { YoutubeChannelSnapshot } from './youtube.ts';

export interface EdgeAiJobPayload {
  provider: 'openrouter' | 'openai' | 'anthropic' | 'gemini';
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  responseSchema?: Record<string, unknown>;
}

type EdgeExecutionState =
  | { mode: 'prepare' }
  | { mode: 'commit'; text: string; modelUsed: string };

const edgeExecutionStorage = new AsyncLocalStorage<EdgeExecutionState>();

class EdgeJobPreparedSignal extends Error {
  readonly payload: EdgeAiJobPayload;
  constructor(payload: EdgeAiJobPayload) {
    super('EDGE_JOB_PREPARED');
    this.payload = payload;
  }
}

export async function runPrepareEdgeJob(fn: () => Promise<unknown>): Promise<EdgeAiJobPayload> {
  try {
    await edgeExecutionStorage.run({ mode: 'prepare' }, fn);
  } catch (err) {
    if (err instanceof EdgeJobPreparedSignal) {
      return err.payload;
    }
    throw err;
  }
  throw new Error('Edge job preparation did not produce a director LLM payload.');
}

export async function runCommitEdgeJob<T>(
  text: string,
  modelUsed: string,
  fn: () => Promise<T>
): Promise<T> {
  return edgeExecutionStorage.run({ mode: 'commit', text, modelUsed }, fn);
}

function is3DSurfacePreset(artStyle: CharacterArtStyle = 'classic-stickman'): boolean {
  return (
    artStyle === 'cartoon-3d-pixar' ||
    artStyle === 'claymation-3d' ||
    artStyle === 'toy-lowpoly-3d' ||
    artStyle === 'semireal-3d' ||
    artStyle === 'block-avatar' ||
    artStyle === 'voxel-character' ||
    artStyle === 'miniature-diorama'
  );
}

function isStickmanArtStyle(artStyle: CharacterArtStyle = 'classic-stickman'): boolean {
  return (
    artStyle === 'classic-stickman' ||
    artStyle === 'commuter-stickman' ||
    artStyle === 'caveman-comic-stickman' ||
    artStyle === 'painted-world-stickman'
  );
}

function characterArtStyleSeparationRule(artStyle: CharacterArtStyle = 'classic-stickman'): string {
  if (artStyle === 'voxel-character') {
    return 'STRICT 3D VOXEL RULE: Construct characters, props, foliage, and environments strictly from small coherent three-dimensional cubic voxels with stepped silhouettes. NEVER use smooth organic skin, large smooth block-avatar limbs, or flat 2D ink outlines.';
  }
  if (artStyle === 'block-avatar') {
    return 'STRICT MODULAR BLOCK-AVATAR RULE: Construct characters with broad cuboid limbs, rectangular torso, simplified printed faces, and clean modular toy-like surfaces matching the block-built world. NEVER draw realistic skin, realistic fingers, or tiny voxel noise.';
  }
  if (is3DSurfacePreset(artStyle)) {
    return 'STRICT 3D SURFACE-TEXTURE RULE: Rely purely on 3D sculpted volume, shaders, and surface textures (cloth, clay, matte miniature, vinyl, skin shaders, studio lighting). NEVER draw 2D ink outlines, pencil sketches, crosshatching, stick figures, or flat vector lineart.';
  }
  if (artStyle === 'cartoon-2.5d' || artStyle === 'paper-cutout' || artStyle === 'neon-cel-shaded-hero') {
    return 'HYBRID 2.5D DEPTH RULE: Blend crisp dimensional cel-shading, selective rim light, or physical shadow layers cleanly with bold graphic silhouettes and full stylized character anatomy (NEVER bare stick figures).';
  }
  if (isStickmanArtStyle(artStyle)) {
    const preset = getCharacterArtStyleById(artStyle);
    return `STICKMAN ILLUSTRATION RULE (${preset.label}): Draw clean, iconic, bold-outlined white round-head 2D stickman figures with crisp black stick limbs and expressive poses, seamlessly staged inside the exact "${preset.label}" world treatment (${preset.visualTreatment}).`;
  }
  return 'STRICT 2D LINE & SHADING RULE: Rely purely on crisp 2D line weight, flat/cel/halftone/watercolor shading, full stylized character anatomy/outfits (NEVER bare stick figures), and editorial illustration craft. NEVER mix photorealistic 3D CGI shaders into this 2D style.';
}

function sanitizeNonStickmanText(text: string, artStyle: CharacterArtStyle = 'classic-stickman'): string {
  if (!text || isStickmanArtStyle(artStyle)) return text;
  const preset = getCharacterArtStyleById(artStyle);
  return text
    .replace(/\bminimalist\s+stickman\b/gi, `full-bodied ${preset.label} character`)
    .replace(/\bstickman\s+characters?\b/gi, `${preset.label} characters`)
    .replace(/\bstick\s+characters?\b/gi, `${preset.label} characters`)
    .replace(/\bstick\s+figures?\b/gi, `${preset.label} characters`)
    .replace(/\bstickmen\b/gi, `${preset.label} characters`)
    .replace(/\bstickman\b/gi, `${preset.label} character`);
}

function antiStickmanDirective(artStyle: CharacterArtStyle = 'classic-stickman'): string {
  if (isStickmanArtStyle(artStyle)) return '';
  const preset = getCharacterArtStyleById(artStyle);
  return `CRITICAL ANTI-STICKMAN RULE: The chosen character style is "${preset.label}" — NOT stickmen! NEVER design, describe, or draw a stick figure, stickman, or bare white line-art body. Every character MUST be a complete, full-bodied ${preset.label} character with distinct sculpted/illustrated head, expressive eyes, hair/headgear, full layered clothing/fabric outfit, hands, footwear, and cohesive proportions.`;
}

function characterArtStyleGuidance(artStyle: CharacterArtStyle = 'classic-stickman'): string {
  const preset = getCharacterArtStyleById(artStyle);
  return `${preset.label.toUpperCase()} RENDERING: ${preset.aiReferenceText} Visual treatment: ${preset.visualTreatment} Avoid: ${preset.avoid}`;
}

export function characterArtStyleImagePromptLabel(artStyle: CharacterArtStyle = 'classic-stickman'): string {
  return getCharacterArtStyleById(artStyle).promptSnippet;
}

function resolveProjectDirection(
  config: Pick<ProjectConfig, 'styleId' | 'characterArtStyle' | 'mediaDirectionMode'>,
  artStyleOverride?: CharacterArtStyle
): ResolvedVisualDirection {
  const mode = getMediaDirectionMode(config);
  const artStyle = artStyleOverride || config.characterArtStyle || 'cartoon-3d-pixar';
  return resolveVisualAndCharacterDirection(config.styleId, artStyle, mode);
}

function effectiveVisualPromptLabel(resolved: ResolvedVisualDirection): string {
  if (resolved.styleFocused) {
    return `${resolved.style.name} visual style (${resolved.style.visualTreatment})`;
  }
  return characterArtStyleImagePromptLabel(resolved.artPreset.id);
}

function effectiveVisualSeparationRule(resolved: ResolvedVisualDirection): string {
  if (resolved.styleFocused) {
    return `STRICT STYLE-FOCUSED WORLD & ART CONSISTENCY RULE: "${resolved.style.code} ${resolved.style.name}" is the SOLE visual medium for every background, environment, lighting pass, prop, and story-derived character. Keep architecture, brushwork/texture, color harmony, and atmosphere 100% consistent across every shot. NEVER override this visual style with an unrelated cartoon, gothic, stickman, or 3D character art style, and let environment/world/action shots shine cleanly without forcing a giant foreground character into every frame.`;
  }
  return characterArtStyleSeparationRule(resolved.artPreset.id);
}

function effectiveAntiStickmanDirective(resolved: ResolvedVisualDirection): string {
  if (resolved.styleFocused) {
    if (resolved.style.id === 'B1') return '';
    return `STYLE-NATIVE FIGURE RULE: Any people or characters appearing in this episode MUST be rendered 100% natively inside "${resolved.style.name}" (${resolved.style.visualTreatment}) — matching the exact brushwork, lighting, proportions, and period/world aesthetic of the environment. NEVER draw stickmen or paste an unrelated cartoon/gothic character style on top of the scene.`;
  }
  return antiStickmanDirective(resolved.artPreset.id);
}

function escapeXmlShort(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildStoryboardPlaceholderSvg(params: {
  width: number;
  height: number;
  config: ProjectConfig;
  shotIndex: number;
  actNumber: number;
  title: string;
  artStyleLabel: string;
}): string {
  const { width, height, config, shotIndex, actNumber, title, artStyleLabel } = params;
  const cx = Math.round(width / 2);
  const cy = Math.round(height * 0.44);
  const safeTitle = escapeXmlShort(title.slice(0, 44));
  const safeStyle = escapeXmlShort(artStyleLabel.slice(0, 32));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <rect width="${width}" height="${height}" fill="${config.palette.background}"/>
  <rect x="${Math.round(width * 0.08)}" y="${Math.round(height * 0.1)}" width="${Math.round(width * 0.84)}" height="${Math.round(height * 0.68)}" rx="24" fill="${config.palette.surface}" stroke="${config.palette.accent}" stroke-opacity="0.35" stroke-width="3"/>
  <circle cx="${cx}" cy="${cy - 44}" r="36" fill="${config.palette.accent}" fill-opacity="0.16" stroke="${config.palette.accent}" stroke-width="3"/>
  <text x="${cx}" y="${cy - 34}" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="28" fill="${config.palette.accent}">#${shotIndex}</text>
  <text x="${cx}" y="${cy + 34}" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="26" fill="${config.palette.ink}">${safeTitle}</text>
  <text x="${cx}" y="${cy + 72}" text-anchor="middle" font-family="monospace" font-size="16" fill="${config.palette.ink}" fill-opacity="0.68">ACT ${actNumber} · ${safeStyle} · READY FOR AI RENDER</text>
</svg>`;
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getOptionalClient(): GoogleGenAI | null {
  return process.env.GEMINI_API_KEY ? getClient() : null;
}

function mapThinkingLevel(
  model: ProjectConfig['directorModel'],
  depth: ProjectConfig['thinkingDepth']
): ThinkingLevel {
  if (model === 'gemini-3.1-flash-lite') {
    if (depth === 'low') return ThinkingLevel.MINIMAL;
    if (depth === 'high') return ThinkingLevel.HIGH;
    return ThinkingLevel.MEDIUM;
  }
  if (depth === 'low') return ThinkingLevel.LOW;
  if (depth === 'high') return ThinkingLevel.HIGH;
  return ThinkingLevel.MEDIUM;
}

const modelCooldownUntil = new Map<string, number>();

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.toLowerCase().includes('quota') ||
    msg.toLowerCase().includes('rate limit')
  );
}

function isTransientGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('500') ||
    msg.includes('INTERNAL') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    msg.includes('ECONNRESET') ||
    msg.includes('fetch failed')
  );
}

function extractGeminiDetail(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const start = raw.indexOf('{');
    if (start >= 0) {
      const parsed = JSON.parse(raw.slice(start)) as {
        error?: { message?: string; status?: string; code?: number };
      };
      if (parsed?.error?.message) {
        return parsed.error.message.replace(/\s+/g, ' ').trim();
      }
    }
  } catch {
    // fallback to raw string
  }
  return raw.replace(/\s+/g, ' ').trim();
}

function formatReadableGeminiError(err: unknown, modelTried?: string): string {
  const detail = extractGeminiDetail(err);
  const shortDetail = detail.length > 260 ? `${detail.slice(0, 260)}…` : detail;
  console.error(`[Gemini API Error${modelTried ? ` (${modelTried})` : ''}]`, detail.slice(0, 600));
  if (isQuotaError(err)) {
    return `Gemini API quota limit (${modelTried || 'active model'}): ${shortDetail}`;
  }
  if (isTransientGeminiError(err)) {
    return `Gemini API temporarily busy (${modelTried || 'active model'}): ${shortDetail}`;
  }
  return shortDetail;
}

async function sleepMs(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function callDirectorWithFallback(
  ai: GoogleGenAI | null,
  preferredModel: ProjectConfig['directorModel'],
  depth: ProjectConfig['thinkingDepth'],
  contents: unknown,
  responseSchema: Record<string, unknown>,
  options?: { maxTokens?: number; timeoutMs?: number }
): Promise<{ text: string; modelUsed: string }> {
  const edgeState = edgeExecutionStorage.getStore();
  if (edgeState?.mode === 'commit') {
    return { text: edgeState.text, modelUsed: edgeState.modelUsed };
  }

  const studio = await getEffectiveStudioSettings();
  const maxTokens = options?.maxTokens || 5500;
  const primaryTimeoutMs = options?.timeoutMs || 32_000;

  if (edgeState?.mode === 'prepare') {
    const promptText =
      typeof contents === 'string'
        ? contents
        : JSON.stringify(contents);
    const fullUserPrompt = `${promptText}${summarizeSchemaForPrompt(responseSchema)}`;
    let provider: EdgeAiJobPayload['provider'] = 'gemini';
    let model: string = preferredModel;
    if (studio.routingMode === 'openrouter-unified') {
      provider = 'openrouter';
      model =
        studio.taskRouting.director.provider === 'openrouter' && studio.taskRouting.director.model
          ? studio.taskRouting.director.model
          : 'google/gemini-2.5-flash';
    } else if (studio.routingMode === 'custom-mix' && studio.taskRouting.director.provider !== 'gemini') {
      provider = studio.taskRouting.director.provider as EdgeAiJobPayload['provider'];
      model = studio.taskRouting.director.model;
    }
    throw new EdgeJobPreparedSignal({
      provider,
      model,
      systemPrompt:
        'You are a structured JSON creative director engine. Always respond with strictly valid JSON and no surrounding prose.',
      userPrompt: fullUserPrompt,
      maxTokens: Math.max(maxTokens, 7500),
      ...(provider === 'gemini' ? { responseSchema } : {}),
    });
  }

  const callOpenRouterWithFastFallback = async (primaryModel: string) => {
    const fastFallback =
      primaryModel === 'google/gemini-3-flash-preview'
        ? 'google/gemini-2.5-flash'
        : 'google/gemini-3-flash-preview';
    try {
      return await callExternalJsonProvider({
        provider: 'openrouter',
        model: primaryModel,
        contents,
        responseSchema,
        maxTokens,
        timeoutMs: primaryTimeoutMs,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `[Director] Primary OpenRouter model ${primaryModel} failed/timed out (${msg}); falling back to ${fastFallback}`
      );
      return await callExternalJsonProvider({
        provider: 'openrouter',
        model: fastFallback,
        contents,
        responseSchema,
        maxTokens,
        timeoutMs: 16_000,
      });
    }
  };

  // Route directly through OpenRouter All-In-One or Custom Mix provider when selected
  if (studio.routingMode === 'openrouter-unified') {
    const orModel =
      studio.taskRouting.director.provider === 'openrouter' && studio.taskRouting.director.model
        ? studio.taskRouting.director.model
        : 'google/gemini-2.5-flash';
    return callOpenRouterWithFastFallback(orModel);
  }

  if (studio.routingMode === 'custom-mix' && studio.taskRouting.director.provider !== 'gemini') {
    if (studio.taskRouting.director.provider === 'openrouter') {
      return callOpenRouterWithFastFallback(
        studio.taskRouting.director.model || 'google/gemini-2.5-flash'
      );
    }
    return callExternalJsonProvider({
      provider: studio.taskRouting.director.provider,
      model: studio.taskRouting.director.model,
      contents,
      responseSchema,
      maxTokens,
      timeoutMs: primaryTimeoutMs,
    });
  }

  // Gemini Direct path (with optional automatic failover to OpenRouter when quota/credits hit)
  const client = ai ?? getClient();
  const fallbackModel: ProjectConfig['directorModel'] =
    preferredModel === 'gemini-4-hydrogen' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';

  const now = Date.now();
  const preferredCooling = (modelCooldownUntil.get(preferredModel) ?? 0) > now;
  const fallbackCooling = (modelCooldownUntil.get(fallbackModel) ?? 0) > now;

  const modelOrder: ProjectConfig['directorModel'][] =
    preferredCooling && !fallbackCooling
      ? [fallbackModel, preferredModel]
      : [preferredModel, fallbackModel];

  let lastError: unknown;
  let lastModel: string = preferredModel;
  for (const model of modelOrder) {
    lastModel = model;
    for (let retry = 0; retry < 2; retry++) {
      if (retry > 0) await sleepMs(550);
      try {
        const response = await client.models.generateContent({
          model,
          contents: contents as Parameters<typeof client.models.generateContent>[0]['contents'],
          config: {
            thinkingConfig: {
              thinkingLevel: mapThinkingLevel(model, depth),
            },
            responseMimeType: 'application/json',
            responseSchema,
          },
        });
        const text = (response.text ?? '').trim();
        if (!text) {
          throw new Error(`Model ${model} returned an empty response.`);
        }
        return { text, modelUsed: model };
      } catch (err) {
        lastError = err;
        if (isQuotaError(err)) {
          modelCooldownUntil.set(model, Date.now() + 10 * 60 * 1000);
          break;
        }
        if (!isTransientGeminiError(err)) {
          throw new Error(formatReadableGeminiError(err, model));
        }
      }
    }
  }

  // Automatic failover to OpenRouter if configured and enabled
  if (studio.autoFallbackToOpenRouter && isProviderConfigured('openrouter')) {
    const orModel =
      studio.taskRouting.director.provider === 'openrouter' && studio.taskRouting.director.model
        ? studio.taskRouting.director.model
        : 'google/gemini-2.5-flash';
    return callExternalJsonProvider({
      provider: 'openrouter',
      model: orModel,
      contents,
      responseSchema,
    });
  }

  throw new Error(formatReadableGeminiError(lastError, lastModel));
}

export function sanitizeSvg(rawSvg: string, width: number, height: number, bgColor: string): string {
  let svg = (rawSvg || '').trim();
  // Strip markdown code fences if a model wrapped svgCode
  svg = svg.replace(/^```(?:svg|xml|html)?\s*/i, '').replace(/\s*```$/i, '').trim();

  const startIdx = svg.indexOf('<svg');
  const endIdx = svg.lastIndexOf('</svg>');
  if (startIdx >= 0 && endIdx > startIdx) {
    svg = svg.slice(startIdx, endIdx + 6);
  } else if (startIdx >= 0) {
    // Recover slightly truncated SVG instead of discarding the entire illustration!
    let partial = svg.slice(startIdx);
    // Drop any incomplete trailing tag (e.g., "<path d=\"M10 20...")
    const lastGt = partial.lastIndexOf('>');
    if (lastGt > 0) partial = partial.slice(0, lastGt + 1);
    const openG = (partial.match(/<g[\s>]/gi) || []).length;
    const closeG = (partial.match(/<\/g>/gi) || []).length;
    const missingG = Math.max(0, openG - closeG);
    svg = `${partial}${'</g>'.repeat(missingG)}</svg>`;
  } else {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="${bgColor}"/></svg>`;
  }

  // Strip unsafe tags/attributes and XML comments (which often contain -- or & that break data:image/svg+xml!)
  svg = svg
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/xlink:href\s*=\s*["']https?:[^"']*["']/gi, '')
    .replace(/href\s*=\s*["']https?:[^"']*["']/gi, '')
    // Escape bare ampersands that break strict XML rendering in <img src="data:image/svg+xml,...">
    .replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;');

  if (!/xmlns=/.test(svg)) {
    svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (/xlink:/.test(svg) && !/xmlns:xlink=/.test(svg)) {
    svg = svg.replace('<svg', '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');
  }
  if (!/viewBox=/.test(svg)) {
    svg = svg.replace('<svg', `<svg viewBox="0 0 ${width} ${height}"`);
  }
  return svg;
}

export function countDrawableSvgShapes(svg: string): number {
  const matches = svg.match(/<(?:path|circle|ellipse|rect|polygon|polyline|line)\b/gi);
  return matches ? matches.length : 0;
}

function lineWeightPx(weight: ProjectConfig['lineWeight']): number {
  if (weight === 'thin') return 3;
  if (weight === 'bold') return 7;
  return 5;
}

export const FLAGSHIP_VECTOR_SVG_MODELS = [
  { id: 'anthropic/claude-sonnet-5.5', label: 'Claude Sonnet 5.5 (Flagship SVG & Animation · Default)' },
  { id: 'openai/gpt-6.2-astra', label: 'GPT-6.2 Astra (Flagship Geometry & Occlusion)' },
  { id: 'google/gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro (Flagship Spatial Direction & SVG)' },
  { id: 'anthropic/claude-opus-5.5', label: 'Claude Opus 5.5 (Max Craft & Long-Form Direction)' },
  { id: 'openai/gpt-6-astra', label: 'GPT-6 Astra (Flagship Vector Rigging)' },
  { id: 'google/gemini-3-flash-preview', label: 'Gemini 3 Flash (Fast Modern Reasoning)' },
] as const;

/**
 * Dedicated flagship LLM router for core Vector/SVG production tasks:
 * - Vector Scripting & Cast Rig Binding
 * - AI Asset Scouting & Missing-Asset Proposals
 * - High-Craft Custom SVG Authoring
 * - Multi-Beat Vector Storyboard & Animation Choreography
 *
 * Reads the user's `StudioSettings.taskRouting.vectorSvg` selection (defaulting to
 * Claude Sonnet 5.5 / GPT-6.2 Astra / Gemini 3.1 Pro via OpenRouter) with automatic
 * flagship fallback so complex SVG & choreography never degrades to a small flash model.
 */
async function callFlagshipVectorDirector(params: {
  ai: GoogleGenAI | null;
  directorModel: ProjectConfig['directorModel'];
  preferredModelOverride?: string;
  prompt: string;
  responseSchema: Record<string, unknown>;
  maxTokens?: number;
  systemPrompt?: string;
  timeoutMs?: number;
}): Promise<{ text: string; modelUsed: string }> {
  const edgeState = edgeExecutionStorage.getStore();
  if (edgeState?.mode === 'commit') {
    return { text: edgeState.text, modelUsed: edgeState.modelUsed };
  }

  const studio = await getEffectiveStudioSettings();
  const route = studio.taskRouting.vectorSvg || {
    provider: 'openrouter' as const,
    model: 'anthropic/claude-sonnet-5.5',
  };
  const maxTokens = params.maxTokens || 10000;
  const timeoutMs = params.timeoutMs || 38_000;
  const systemPrompt =
    params.systemPrompt ||
    'You are a principal 2D animation director, SVG illustrator, and motion choreography specialist. Produce deeply coherent, richly detailed, visually dynamic structured JSON that follows every coordinate, asset ID, and motion-recipe rule with zero truncation.';

  if (edgeState?.mode === 'prepare') {
    const fullUserPrompt = `${params.prompt}${summarizeSchemaForPrompt(params.responseSchema)}`;
    let provider: EdgeAiJobPayload['provider'] = 'openrouter';
    let model =
      params.preferredModelOverride?.trim() ||
      (route.provider === 'openrouter' && route.model ? route.model : '') ||
      'anthropic/claude-sonnet-5.5';
    if (
      !params.preferredModelOverride &&
      studio.routingMode === 'custom-mix' &&
      route.provider !== 'openrouter'
    ) {
      provider = route.provider as EdgeAiJobPayload['provider'];
      model = route.model || params.directorModel;
    }
    throw new EdgeJobPreparedSignal({
      provider,
      model,
      systemPrompt,
      userPrompt: fullUserPrompt,
      maxTokens: Math.max(maxTokens, 9000),
      ...(provider === 'gemini' ? { responseSchema: params.responseSchema } : {}),
    });
  }

  // Honor explicit direct provider selection in Custom Mix mode (unless a specific OpenRouter model override was passed)
  if (
    !params.preferredModelOverride &&
    studio.routingMode === 'custom-mix' &&
    route.provider !== 'openrouter' &&
    route.provider !== 'gemini' &&
    isProviderConfigured(route.provider)
  ) {
    try {
      return await callExternalJsonProvider({
        provider: route.provider,
        model: route.model,
        contents: params.prompt,
        responseSchema: params.responseSchema,
        maxTokens,
        systemPrompt,
        timeoutMs,
      });
    } catch (err) {
      console.warn(
        `[Vector Director] Direct ${route.provider}/${route.model} failed, falling back:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  if (isProviderConfigured('openrouter')) {
    const primary =
      params.preferredModelOverride?.trim() ||
      (route.provider === 'openrouter' && route.model ? route.model : '') ||
      'anthropic/claude-sonnet-5.5';

    const fastFallback =
      primary === 'google/gemini-3-flash-preview'
        ? 'anthropic/claude-sonnet-5.5'
        : 'google/gemini-3-flash-preview';
    const candidates = Array.from(new Set([primary, fastFallback].filter(Boolean)));

    let lastErr: unknown;
    const startedAt = Date.now();
    for (let i = 0; i < candidates.length; i++) {
      const model = candidates[i];
      // Do not start a second slow call if we already spent >15s (protects against Vercel 60s timeout)
      if (i > 0 && Date.now() - startedAt > 15_000) break;
      try {
        return await callExternalJsonProvider({
          provider: 'openrouter',
          model,
          contents: params.prompt,
          responseSchema: params.responseSchema,
          maxTokens,
          systemPrompt,
          timeoutMs: i === 0 ? timeoutMs : Math.min(18_000, timeoutMs),
        });
      } catch (err) {
        lastErr = err;
        console.warn(
          `[Vector Director] OpenRouter "${model}" failed:`,
          err instanceof Error ? err.message : err
        );
      }
    }
    console.warn('[Vector Director] OpenRouter attempts failed:', lastErr);
    // If OpenRouter already consumed >15s (or we are in OpenRouter Unified mode), DO NOT stack another slow provider call that would hit Vercel's 60s hard kill!
    if (studio.routingMode === 'openrouter-unified' || Date.now() - startedAt > 15_000) {
      throw lastErr instanceof Error
        ? lastErr
        : new Error('Vector Director request timed out before completing.');
    }
  }

  if (isProviderConfigured('anthropic')) {
    for (const model of ['claude-sonnet-5-5-latest', 'claude-3-7-sonnet-latest']) {
      try {
        return await callExternalJsonProvider({
          provider: 'anthropic',
          model,
          contents: params.prompt,
          responseSchema: params.responseSchema,
          maxTokens: Math.min(maxTokens, 8192),
          systemPrompt,
        });
      } catch {
        // continue
      }
    }
  }

  if (isProviderConfigured('openai')) {
    for (const model of ['gpt-6.2-astra', 'gpt-6-astra', 'gpt-4.1']) {
      try {
        return await callExternalJsonProvider({
          provider: 'openai',
          model,
          contents: params.prompt,
          responseSchema: params.responseSchema,
          maxTokens,
          systemPrompt,
        });
      } catch {
        // continue
      }
    }
  }

  return callDirectorWithFallback(
    params.ai,
    params.directorModel,
    'high',
    params.prompt,
    params.responseSchema
  );
}

export async function generateScriptAndCast(
  title: string,
  config: ProjectConfig
): Promise<{ script: ScriptDocument; characters: CharacterProfile[]; estimatedCostUsd: number }> {
  const ai = getOptionalClient();
  const wordsTarget = Math.max(60, Math.round((config.targetDurationSec / 60) * 145));
  const artStyle: CharacterArtStyle = config.characterArtStyle || 'cartoon-3d-pixar';
  const resolved = resolveProjectDirection(config, artStyle);
  const { style, artPreset } = resolved;
  const effectiveLabel = effectiveVisualPromptLabel(resolved);
  const prodMode = getProductionModeById(config.productionMode);
  const coverage = planCoverageForProject({
    targetDurationSec: config.targetDurationSec,
    productionMode: config.productionMode,
    pacing: config.pacing,
    budgetTier: config.budgetTier,
  });
  const effectiveShotTarget =
    config.autoCoveragePlanning !== false ? coverage.recommendedSceneCount : config.sceneCount;
  const styleKey = computeVisualStyleKey(config);
  const cleanRecurringTrait = sanitizeNonStickmanText(config.recurringCharacterTrait, artStyle);
  const cleanDirectives = sanitizeNonStickmanText(config.customDirectives, artStyle);

  const vectorMode = isVectorProject(config);
  const vectorFormatSpec = getVectorFormatById(config.vectorFormat);
  const vectorArtKitSpec = getVectorArtKitById(config.vectorArtKit);
  const refBrief = config.referenceBrief;
  const refBriefBlock = refBrief
    ? [
        refBrief.whatToBorrow ? `- Reference Traits to Borrow: ${refBrief.whatToBorrow}` : '',
        refBrief.whatToChange ? `- Reference Traits to Change: ${refBrief.whatToChange}` : '',
        refBrief.depictionPreferences
          ? `- STRICT Depiction Preferences: ${refBrief.depictionPreferences}`
          : '',
        refBrief.sourceAccuracyNotes
          ? `- Source Accuracy & Attribution Rules: ${refBrief.sourceAccuracyNotes}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  const allVectorCharRigs = STORYCRAFT_ASSETS.filter((a) => a.category === 'characters');
  const primaryKitRigs = allVectorCharRigs.filter(
    (a) =>
      a.family === vectorArtKitSpec.family ||
      vectorArtKitSpec.defaultCharacterIds.includes(a.id)
  );
  const secondaryRigs = allVectorCharRigs.filter((a) => !primaryKitRigs.includes(a));
  const primaryRigList = primaryKitRigs.map((a) => `${a.id} (${a.title})`).join(', ');
  const secondaryRigList = secondaryRigs.map((a) => `${a.id} [${a.family || 'editorial'}]`).join(', ');

  const vectorCapabilityBlock = vectorMode
    ? `\nPRODUCTION ENGINE: STORY-FIRST DYNAMIC VECTOR ANIMATION (BESPOKE RIGGED SVGs + SMART LIBRARY REUSE)
- Format: ${vectorFormatSpec.label} — ${vectorFormatSpec.description}
- Motion Personality: ${config.vectorMotionPersonality || vectorArtKitSpec.motionPersonality}
- STORY-FIRST CREATIVE FREEDOM (CRITICAL):
  - Design this episode natively for "${config.channelName}" (${config.nicheCategory}) with its OWN authentic color palette, atmosphere, characters, costumes, worlds, and props.
  - NEVER mention "charcoal-green outlines", "flat cream fills", "Storycraft 50", or generic template aesthetics in the script, opening image, or visual notes!
  - Write high-energy, visually dynamic beats full of expressive character acting, physical reactions (shock recoil, dramatic lean-in, panic shake, celebratory hop, prop slams), camera punches, and niche-matched ambient atmosphere (embers, bubbles, dust, sparkles, speed-lines, spotlight).
- ${
        config.vectorFormat === 'animated-explainer'
          ? 'EXPLAINER FORMAT RULE: Focus beats on visual explanations, transformations, comparisons, cause-and-effect, and dynamic custom diagrams. Return 0–1 optional narrator character (do NOT force characters into every shot!).'
          : 'CHARACTER STORY FORMAT RULE: Focus beats on vivid acting, physical comedy/drama, prop interactions, and emotional reactions across 2–3 bespoke story characters.'
      }
- CAST DESIGN: Design each character's "name", "role", "visualSignature", and "accentProp" 100% natively for THIS story so they can be forged as bespoke rigged SVG characters. Set "vectorRigAssetId" only as an initial placeholder rig from: ${primaryRigList} (or ${secondaryRigList}).`
    : '';

  const showrunnerStyleHeader = vectorMode
    ? `${vectorFormatSpec.label} (Vector & Character Animation)`
    : resolved.styleFocused
      ? `${style.name} (${style.code} — Style-Focused Visual Storytelling)`
      : artStyle === 'classic-stickman'
        ? 'Stickman Animation'
        : `${artPreset.label} Animated Series`;

  const prompt = `You are a master YouTube ${showrunnerStyleHeader} Showrunner & Narrative Director designing a tightly structured, visually dynamic episode.

PROJECT BRIEF:
- Episode Title: ${title}
- Channel / Niche: ${config.channelName} (${config.nicheCategory})
- Repeatable Channel Promise: ${config.channelPromise || 'Deliver an immediately engaging visual premise with clear cause-and-effect progression and a memorable payoff.'}
- Core Topic / Story Idea: ${config.topicPrompt || title}
- Reference Source Notes: ${config.sourceNotes || 'None provided'}
${refBriefBlock ? `${refBriefBlock}\n` : ''}- Target Audience: ${config.targetAudience}
- Tone & Comedy/Drama Style: ${config.toneStyle}
- Hook Strategy: ${config.hookStrategy}
- Story Structure: ${config.storyStructure}
- Production Mode (Editing Behavior): ${prodMode.label} — ${prodMode.editingBehavior}
- Content Format & Coverage Plan: ${coverage.formatLabel} · Target Runtime: ${config.targetDurationSec}s (~${wordsTarget} spoken words planned for ~${effectiveShotTarget} visual shots)
${
  vectorMode
    ? vectorCapabilityBlock
    : resolved.styleFocused
      ? `- VISUAL DIRECTION MODE: STYLE-FOCUSED (World, Environments & Art Style Lead)
- MANDATORY SOLE VISUAL STYLE: ${style.code} · ${style.name} — ${style.visualTreatment}
- CHARACTER APPROACH: Derive 2–3 story-appropriate characters naturally from this script, rendered 100% natively inside "${style.name}" so environments, backgrounds, lighting, and characters belong to one unified artistic world.`
      : `- Visual Direction Preset: ${style.code} · ${style.name}
- MANDATORY Character & Scene Art Style: ${artPreset.label} (${artPreset.promptSnippet})`
}
- Delivery Canvas Aspect Ratio: ${config.aspectRatio}
- Language: ${config.language}
- Narration Format: ${config.narrationFormat === 'dual' ? `Dual-speaker dialogue between ${config.primarySpeakerName} and ${config.secondarySpeakerName}` : `Single narrator (${config.primarySpeakerName})`}
- Recurring Protagonist: ${config.recurringCharacterName} — ${cleanRecurringTrait}
- Custom Directives: ${cleanDirectives}
- Forbidden Clichés: ${config.avoidCliches}

${
  vectorMode
    ? ''
    : `RESOLVED VISUAL & CHARACTER ART DIRECTION (FOLLOW STRICTLY):
${resolved.promptBlock}
${effectiveVisualSeparationRule(resolved)}
${effectiveAntiStickmanDirective(resolved)}`
}

PALETTE FOR CHARACTER AVATAR SVGS:
- Background: ${config.palette.background}
- Surface/Fill: ${config.palette.surface}
- Ink/Stroke: ${config.palette.ink}
- Accent: ${config.palette.accent}
- Stroke Width: ${lineWeightPx(config.lineWeight)}px

${buildHumanWritingStyleDirective(config.languageSimplicity)}

CRITICAL SHOWRUNNER REQUIREMENTS:
1. PREMISE-TO-HOOK-TO-PAYOFF AGREEMENT (ZERO CONTRADICTION):
   - Validate strict narrative agreement between the Episode Title, Channel Promise, Opening Hook, Core Premise, Acts, and Ending Payoff. Never let the hook claim a different scenario from the premise!
   - Design the Hook AND the Ending Payoff together first, plus 3–4 concrete "escalatingConsequences" that naturally generate DISTINCT visual situations (progression of action, scale, clues, or consequences — never repeating the same static scene).
   - Define "openingImage": the exact scroll-stopping visual shown in seconds 0–3.
2. VISUAL-FIRST HUMAN NARRATION (NO EMPTY FILLER, NO PHD JARGON):
   - Break the episode into ${coverage.contentFormat === 'long-form' ? '5–7 structured chapters/acts' : '3–4 tight narrative acts'} whose combined spoken narration matches ~${wordsTarget} words in ${config.language}.
   - Every narration sentence MUST imply something concrete and changing on screen (an action, consequence, prop interaction, comparison, reaction, or reveal) AND follow the SPOKEN HUMAN LANGUAGE RULE above!
   ${refBrief?.sourceAccuracyNotes ? '- Keep exact quotations and cited sources clearly distinguishable from dramatized dialogue.' : ''}
3. RECURRING CAST DESIGN (${config.productionMode === 'timeline-scroll-strip' ? 'EXACTLY 1 SINGLE ANCHOR MAIN CHARACTER — do NOT add extra side characters; props and environmental changes will be integrated directly into each timeline panel image' : vectorMode && config.vectorFormat === 'animated-explainer' ? '0–2 optional narrator/host figures' : resolved.styleFocused ? `2–3 story-driven characters that naturally belong to this ${style.name} world` : `2–3 characters starting with ${config.recurringCharacterName}`}):
   - Their "visualSignature" MUST vividly describe a full ${vectorMode ? vectorArtKitSpec.label : resolved.styleFocused ? `${style.name} (${style.visualTreatment})` : artPreset.label} character design. Do NOT infer gender from a style preset; fit the story cast naturally.
   - ${vectorMode ? 'Set "vectorRigAssetId" to the best-matching verified rig ID from the PREFERRED RIGS list above.' : `Their "imagePrompt" MUST start with "${effectiveLabel}" and describe a complete ${resolved.styleFocused ? style.name : artPreset.label} character ending with "${CHARACTER_TURNAROUND_FRAMING}, no text".`}
4. Return strictly valid JSON matching the schema.`;

  const scriptSchema = {
    type: Type.OBJECT,
    properties: {
      hookLine: { type: Type.STRING },
      hookVisualNote: { type: Type.STRING },
      openingImage: { type: Type.STRING },
      escalatingConsequences: { type: Type.ARRAY, items: { type: Type.STRING } },
      endingPayoff: { type: Type.STRING },
      logline: { type: Type.STRING },
      acts: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            actNumber: { type: Type.INTEGER },
            title: { type: Type.STRING },
            beatSummary: { type: Type.STRING },
            estimatedSec: { type: Type.NUMBER },
            narrationText: { type: Type.STRING },
          },
          required: ['actNumber', 'title', 'beatSummary', 'estimatedSec', 'narrationText'],
        },
      },
      characters: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            role: { type: Type.STRING },
            visualSignature: { type: Type.STRING },
            accentProp: { type: Type.STRING },
            expressions: { type: Type.ARRAY, items: { type: Type.STRING } },
            imagePrompt: { type: Type.STRING },
            ...(vectorMode ? { vectorRigAssetId: { type: Type.STRING } } : {}),
          },
          required: ['name', 'role', 'visualSignature', 'accentProp', 'expressions', 'imagePrompt'],
        },
      },
    },
    required: [
      'hookLine',
      'hookVisualNote',
      'openingImage',
      'escalatingConsequences',
      'endingPayoff',
      'logline',
      'acts',
      'characters',
    ],
  };

  const { text } = vectorMode
    ? await callFlagshipVectorDirector({
        ai,
        directorModel: config.directorModel,
        prompt,
        responseSchema: scriptSchema,
        maxTokens: 6000,
        timeoutMs: 38_000,
        systemPrompt:
          'You are an award-winning 2D Animated YouTube Showrunner & Vector Story Director. Write natural, relatable, visual-first scripts with crisp cast rig bindings and zero PhD jargon. Respond strictly in valid JSON.',
      })
    : await callDirectorWithFallback(
        ai,
        config.directorModel,
        config.thinkingDepth,
        prompt,
        scriptSchema,
        { maxTokens: 6000, timeoutMs: 38_000 }
      );

  const parsed = JSON.parse(text || '{}');
  const acts = Array.isArray(parsed.acts) ? parsed.acts : [];
  const fullTranscript = acts.map((a: { narrationText: string }) => a.narrationText).join('\n\n');
  const wordCount = fullTranscript.split(/\s+/).filter(Boolean).length;
  const estDuration = Math.max(15, Math.round((wordCount / 145) * 60));

  const script: ScriptDocument = {
    hookLine: parsed.hookLine || '',
    hookVisualNote: parsed.hookVisualNote || '',
    openingImage: parsed.openingImage || parsed.hookVisualNote || '',
    escalatingConsequences: Array.isArray(parsed.escalatingConsequences)
      ? parsed.escalatingConsequences.map(String).filter(Boolean).slice(0, 6)
      : [],
    endingPayoff: parsed.endingPayoff || '',
    logline: parsed.logline || '',
    estimatedWordCount: wordCount,
    estimatedDurationSec: estDuration,
    acts,
    fullTranscript,
    updatedAt: new Date().toISOString(),
  };

  const buildInstantCharacterAvatarSvg = (name: string) => {
    const initials = (name || 'C')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('')
      .replace(/[^A-Z0-9]/g, '') || 'C';
    const bg = config.palette.surface || '#F4F4F5';
    const ink = config.palette.ink || '#18181B';
    const accent = config.palette.accent || '#E57A17';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240"><rect width="240" height="240" rx="28" fill="${bg}"/><circle cx="120" cy="96" r="42" fill="${accent}" opacity="0.22"/><circle cx="120" cy="96" r="34" fill="none" stroke="${ink}" stroke-width="5"/><path d="M62 204 C68 156 172 156 178 204" fill="${accent}" opacity="0.18" stroke="${ink}" stroke-width="5" stroke-linecap="round"/><text x="120" y="108" text-anchor="middle" font-family="sans-serif" font-size="30" font-weight="700" fill="${ink}">${initials}</text></svg>`;
  };

  const fallbackRigIds = vectorArtKitSpec.defaultCharacterIds;
  const rawParsedChars = Array.isArray(parsed.characters) ? parsed.characters : [];
  const scopedParsedChars =
    config.productionMode === 'timeline-scroll-strip'
      ? rawParsedChars.slice(0, 1)
      : rawParsedChars;
  const characters: CharacterProfile[] = scopedParsedChars.map(
    (
      c: {
        name: string;
        role: string;
        visualSignature: string;
        accentProp: string;
        expressions: string[];
        imagePrompt?: string;
        svgAvatar?: string;
        vectorRigAssetId?: string;
      },
      idx: number
    ) => {
      const verifiedRigId =
        vectorMode && c.vectorRigAssetId && getVectorAssetById(c.vectorRigAssetId)?.category === 'characters'
          ? c.vectorRigAssetId
          : vectorMode
            ? fallbackRigIds[idx % fallbackRigIds.length] || 'cha-01-narrator-teal'
            : undefined;
      return {
        id: `char_${crypto.randomBytes(4).toString('hex')}`,
        name: c.name,
        role: c.role,
        visualSignature: c.visualSignature,
        lineColor: config.palette.ink,
        accentProp: c.accentProp,
        expressions: Array.isArray(c.expressions) ? c.expressions : ['neutral', 'happy', 'concerned', 'surprised'],
        svgAvatar: c.svgAvatar
          ? sanitizeSvg(c.svgAvatar, 240, 240, config.palette.surface)
          : buildInstantCharacterAvatarSvg(c.name),
        imagePrompt:
          c.imagePrompt ||
          `${effectiveLabel}, ${c.name} (${c.role}), ${c.visualSignature}, signature prop: ${c.accentProp}, ${CHARACTER_TURNAROUND_FRAMING}, no text`,
        artStyle: config.characterArtStyle || 'classic-stickman',
        isMainCharacter: idx === 0,
        generatedForStyleKey: styleKey,
        ...(verifiedRigId ? { vectorRigAssetId: verifiedRigId } : {}),
      };
    }
  );

  return {
    script,
    characters,
    estimatedCostUsd: config.directorModel === 'gemini-4-hydrogen' ? 0.015 : 0.005,
  };
}

async function generateVectorStoryboardAndChoreography(
  title: string,
  config: ProjectConfig,
  script: ScriptDocument,
  characters: CharacterProfile[],
  props: PropAsset[] = [],
  customVectorAssets: CustomVectorAsset[] = [],
  selectedEpisodeAssetIds: string[] = [],
  onlyActIndex?: number
): Promise<{ scenes: StoryScene[]; estimatedCostUsd: number }> {
  const ai = getOptionalClient();
  const vectorFormatSpec = getVectorFormatById(config.vectorFormat);
  const vectorArtKitSpec = getVectorArtKitById(config.vectorArtKit);
  const coverage = planCoverageForProject({
    targetDurationSec: config.targetDurationSec,
    productionMode: config.productionMode,
    pacing: config.pacing,
    budgetTier: config.budgetTier,
  });
  const targetShotCount =
    config.autoCoveragePlanning !== false
      ? coverage.recommendedSceneCount
      : Math.max(2, Math.min(44, config.sceneCount || coverage.recommendedSceneCount));

  const castMapping = characters.length
    ? characters
        .map(
          (c) =>
            `- [castId:${c.id}] ${c.name} (${c.role}) -> bound rig: ${c.vectorRigAssetId || vectorArtKitSpec.defaultCharacterIds[0]}`
        )
        .join('\n')
    : 'No mandatory cast (Explainer mode can use diagrams/props with optional host).';

  const customCatalog = customVectorAssets.filter((a) => a.approved).length
    ? `\nUSER GENERATED & APPROVED CUSTOM VECTOR ASSETS (HIGH PRIORITY — FEATURE THESE IN RELEVANT SCENES!):\n${customVectorAssets
        .filter((a) => a.approved)
        .map((a) => `  - ${a.id} (${a.category}, "${a.title}"): ${a.description}`)
        .join('\n')}`
    : '';

  const confirmedEpisodeKitBlock = selectedEpisodeAssetIds.length
    ? `\nCONFIRMED EPISODE ASSET KIT (PRIORITIZE THESE EXACT PRE-SELECTED ASSETS ACROSS SCENES):\n  ${selectedEpisodeAssetIds.join(', ')}\n`
    : '';

  const verifiedRecipeIdsList = STORYCRAFT_RECIPES.map((r) => `"${r.id}"`).join(', ');
  const shotFunctionIds = SHOT_FUNCTION_OPTIONS.map((o) => o.id);
  const catalogSummary = buildVectorAiCatalogSummary(config.vectorArtKit);
  const allActs =
    script.acts.length > 0
      ? script.acts
      : [
          {
            actNumber: 1,
            title,
            beatSummary: script.logline || title,
            estimatedSec: config.targetDurationSec,
            narrationText: script.fullTranscript || script.hookLine || title,
          },
        ];

  const totalActSec = allActs.reduce((sum, a) => sum + Math.max(5, a.estimatedSec || 15), 0);
  const allActShotCounts = allActs.map((a) =>
    Math.max(2, Math.round((Math.max(5, a.estimatedSec || 15) / Math.max(1, totalActSec)) * targetShotCount))
  );
  const isSingleActMode =
    typeof onlyActIndex === 'number' && onlyActIndex >= 0 && onlyActIndex < allActs.length;
  const actsToPlan = isSingleActMode ? [allActs[onlyActIndex]] : allActs;
  const actShotCounts = isSingleActMode ? [allActShotCounts[onlyActIndex]] : allActShotCounts;

  const sceneResponseSchema = {
    type: Type.OBJECT,
    properties: {
      scenes: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            actNumber: { type: Type.INTEGER },
            sequenceTitle: { type: Type.STRING },
            title: { type: Type.STRING },
            speaker: { type: Type.STRING },
            narration: { type: Type.STRING },
            captionText: { type: Type.STRING },
            highlightWord: { type: Type.STRING },
            shotFunction: { type: Type.STRING, enum: shotFunctionIds },
            beatStartVisual: { type: Type.STRING },
            beatVisualChange: { type: Type.STRING },
            beatEndVisual: { type: Type.STRING },
            beatViewerLearns: { type: Type.STRING },
            visualDescription: { type: Type.STRING },
            visualMetaphor: { type: Type.STRING },
            transition: {
              type: Type.STRING,
              enum: ['cut', 'fade', 'flash', 'dip-black', 'whip-pan', 'zoom-burst'],
            },
            sfxCue: {
              type: Type.STRING,
              enum: ['none', 'pop', 'tap', 'paper', 'whoosh', 'chime', 'thud', 'glitch', 'tension-hit'],
            },
            durationSec: { type: Type.NUMBER },
            choreography: {
              type: Type.OBJECT,
              properties: {
                environmentId: { type: Type.STRING },
                cast: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      instanceId: { type: Type.STRING },
                      assetId: { type: Type.STRING },
                      label: { type: Type.STRING },
                      x: { type: Type.NUMBER },
                      y: { type: Type.NUMBER },
                      scale: { type: Type.NUMBER },
                      flipX: { type: Type.BOOLEAN },
                      zIndex: { type: Type.INTEGER },
                      expression: { type: Type.STRING },
                      recipeId: { type: Type.STRING },
                    },
                    required: ['instanceId', 'assetId', 'x', 'y', 'scale', 'zIndex'],
                  },
                },
                props: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      instanceId: { type: Type.STRING },
                      assetId: { type: Type.STRING },
                      label: { type: Type.STRING },
                      x: { type: Type.NUMBER },
                      y: { type: Type.NUMBER },
                      scale: { type: Type.NUMBER },
                      rotation: { type: Type.NUMBER },
                      zIndex: { type: Type.INTEGER },
                      recipeId: { type: Type.STRING },
                    },
                    required: ['instanceId', 'assetId', 'x', 'y', 'scale', 'zIndex'],
                  },
                },
                graphics: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      instanceId: { type: Type.STRING },
                      assetId: { type: Type.STRING },
                      label: { type: Type.STRING },
                      x: { type: Type.NUMBER },
                      y: { type: Type.NUMBER },
                      scale: { type: Type.NUMBER },
                      zIndex: { type: Type.INTEGER },
                      recipeId: { type: Type.STRING },
                      overlayLabels: { type: Type.ARRAY, items: { type: Type.STRING } },
                    },
                    required: ['instanceId', 'assetId', 'x', 'y', 'scale', 'zIndex'],
                  },
                },
                camera: {
                  type: Type.OBJECT,
                  properties: {
                    startZoom: { type: Type.NUMBER },
                    endZoom: { type: Type.NUMBER },
                    panX: { type: Type.NUMBER },
                    panY: { type: Type.NUMBER },
                  },
                },
                ambientFx: {
                  type: Type.STRING,
                  enum: ['none', 'bubbles', 'embers', 'dust', 'sparkles', 'speed-lines', 'spotlight'],
                },
                cameraPunchAt: { type: Type.NUMBER },
                missingCapabilities: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
            },
          },
          required: [
            'actNumber',
            'title',
            'speaker',
            'narration',
            'captionText',
            'visualDescription',
            'durationSec',
            'choreography',
          ],
        },
      },
    },
    required: ['scenes'],
  };

  // Run all Acts in parallel so a 15-25 shot Vector Storyboard completes in ~12-20s (well under Vercel's 60s timeout!)
  const perActResults = await Promise.all(
    actsToPlan.map(async (act, actIdx) => {
      const actShots = actShotCounts[actIdx] || 3;
      const actPrompt = `You are a Senior Vector Cutout & Motion Graphics Director planning vivid, dynamic SVG scene choreography for ACT ${act.actNumber} of "${title}".
Break ONLY ACT ${act.actNumber} below into exactly ${actShots} distinct, action-packed visual beats (~${(Math.max(6, act.estimatedSec || 18) / Math.max(1, actShots)).toFixed(1)}s each).

ENGINE SPECIFICATION:
- Engine: Vector & Character Animation (ZERO raster AI images, ZERO AI video clips!)
- Channel / Niche: ${config.channelName} (${config.nicheCategory} · Tone: ${config.toneStyle})
- Director Staging Focus: ${vectorFormatSpec.label} (${config.vectorFormat || 'animated-character-story'})
- Art Kit: ${vectorArtKitSpec.label} (${config.vectorArtKit || 'storycraft-editorial'}, family: ${vectorArtKitSpec.family})
- Motion Personality: ${config.vectorMotionPersonality || vectorArtKitSpec.motionPersonality}
- Delivery Canvas: ${config.aspectRatio} @ ${config.fps}fps · Language: ${config.language}
- Narration Format: ${config.narrationFormat === 'dual' ? `Dual speakers: ${config.primarySpeakerName} & ${config.secondarySpeakerName}` : `Single narrator: ${config.primarySpeakerName}`}

PROJECT CAST RIG ASSIGNMENTS:
${castMapping}
${confirmedEpisodeKitBlock}
${catalogSummary}${customCatalog}

ACT ${act.actNumber} TO CHOREOGRAPH (Act ${actIdx + 1} of ${actsToPlan.length}):
- Episode Hook Context: ${script.hookLine}
- Act ${act.actNumber} Title: ${act.title}
- Beat Summary: ${act.beatSummary}
- Spoken Narration:
${act.narrationText}

${buildHumanWritingStyleDirective(config.languageSimplicity)}

CHOREOGRAPHY DIRECTING RULES (FOLLOW STRICTLY):
1. STORY-FIRST ASSET PRIORITY: Prioritize USER GENERATED CUSTOM assets (custom_*) and CONFIRMED EPISODE ASSET KIT items FIRST whenever they fit the beat; use built-in catalog IDs to support them. Never invent unverified asset IDs.
2. EXPRESSIVE ACTION, REACTIONS & ZERO STATIC SHOTS:
   - Use our rich action/reaction recipes matched directly to the emotional beat: "character-shock-recoil" (twists/discoveries), "character-lean-in" (secrets/tension), "character-celebrate-hop" (wins/payoffs), "character-panic-shake" (danger/chaos), "character-point-reveal" (highlighting props/facts), "character-walk" (arriving/moving), "character-talk", "character-wave", "character-nod". NEVER repeat "character-idle" across consecutive beats!
   - For props, use "prop-stamp-slam" (dramatic reveal/badge/stamp), "prop-orbit-float" (floating relic/concept), or verified prop recipes.
   - Set "ambientFx" to match the world & mood ("bubbles" for ocean/underwater, "embers" for fire/danger/forge, "dust" for caves/history/mystery, "sparkles" for magic/discovery, "speed-lines" for high-energy/shock/comedy, "spotlight" for dramatic reveals, "none" for clean diagrams).
   - Set "cameraPunchAt" (e.g., 0.45 or 0.65) on dramatic twist/reveal shots for a snappy mid-beat camera punch!
   - Vary staging across consecutive shots so no two adjacent beats look identical.
3. Placement coordinates: cast[].x 15..85, cast[].y 78..94, cast[].scale 0.65..1.15; props[].x 12..88, props[].y 25..82, props[].scale 0.35..0.85; graphics[].x 20..80, graphics[].y 25..65, graphics[].scale 0.7..1.35. Keep bottom 18% unobstructed for captions.
4. Verified recipeId strings ONLY: ${verifiedRecipeIdsList}.
5. ${
        config.vectorFormat === 'animated-explainer'
          ? 'EXPLAINER FOCUS: Lead with explainer graphics (gra-01..gra-10), custom story graphics, reaction accents (m2-eff-*), and metaphorical props, combined with host rigs where helpful.'
          : 'CHARACTER STORY FOCUS: Stage 1-2 characters in custom or layered environments with expressive gestures, reactions, props, ambientFx, and reaction effects.'
      }
6. Return strictly valid JSON with "scenes" array for ACT ${act.actNumber} ONLY (set actNumber: ${act.actNumber} on every scene).`;

      try {
        const { text } = await callFlagshipVectorDirector({
          ai,
          directorModel: config.directorModel,
          prompt: actPrompt,
          maxTokens: 4200,
          timeoutMs: 28_000,
          systemPrompt:
            'You are a Principal 2D Vector Animation Director & Motion Choreographer. Plan vivid, varied, story-driven SVG choreography for this Act using ONLY verified catalog/custom asset IDs and active motion recipes. Respond strictly in compact valid JSON.',
          responseSchema: sceneResponseSchema,
        });
        const parsedAct = JSON.parse(text || '{}');
        const actScenes = Array.isArray(parsedAct.scenes) ? parsedAct.scenes : [];
        if (actScenes.length > 0) return actScenes as Record<string, unknown>[];
      } catch (actErr) {
        console.warn(
          `[Vector Storyboard] Act ${act.actNumber} LLM fallback:`,
          actErr instanceof Error ? actErr.message : actErr
        );
      }

      // Deterministic fallback for this Act so partial failures NEVER waste the entire storyboard!
      const sentences = act.narrationText
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const chunkCount = Math.max(1, Math.min(actShots, Math.max(1, sentences.length)));
      const perChunk = Math.max(1, Math.ceil(sentences.length / chunkCount));
      const fallbackScenes: Record<string, unknown>[] = [];
      for (let i = 0; i < chunkCount; i++) {
        const chunkText =
          sentences.slice(i * perChunk, (i + 1) * perChunk).join(' ') || act.narrationText || act.beatSummary;
        fallbackScenes.push({
          actNumber: act.actNumber,
          sequenceTitle: act.title,
          title: `${act.title} · Beat ${i + 1}`,
          speaker: config.primarySpeakerName || 'Narrator',
          narration: chunkText,
          captionText: chunkText.slice(0, 90),
          visualDescription: `${act.beatSummary} — ${chunkText.slice(0, 120)}`,
          durationSec: Math.max(4, Math.round((act.estimatedSec || 18) / chunkCount)),
          choreography: {},
        });
      }
      return fallbackScenes;
    })
  );

  const rawScenes = perActResults.flat();
  const customIds = customVectorAssets.filter((a) => a.approved).map((a) => a.id);
  const now = new Date().toISOString();
  const styleKey = computeVisualStyleKey(config);

  const scenes: StoryScene[] = rawScenes.map((s: Record<string, unknown>, idx: number) => {
    const actNum = Math.max(1, Number(s.actNumber) || 1);
    const shotTitle = String(s.title || `Scene ${idx + 1}`);
    const rawShotFn = String(s.shotFunction || '');
    const shotFunction: ShotFunction = shotFunctionIds.includes(rawShotFn as ShotFunction)
      ? (rawShotFn as ShotFunction)
      : idx === 0
        ? 'establishing'
        : idx === rawScenes.length - 1
          ? 'payoff'
          : 'action';

    const partialScene: Partial<StoryScene> = {
      index: idx + 1,
      title: shotTitle,
      narration: String(s.narration || ''),
      visualDescription: String(s.visualDescription || ''),
      highlightWord: s.highlightWord ? String(s.highlightWord) : undefined,
      shotFunction,
    };
    const fallbackChoreo = buildDefaultVectorChoreography(partialScene, config, characters);
    const vectorChoreography = validateAndNormalizeChoreography(
      s.choreography,
      fallbackChoreo,
      customIds
    );

    const beatState =
      s.beatStartVisual || s.beatVisualChange || s.beatEndVisual
        ? {
            startVisual: String(s.beatStartVisual || '').trim(),
            visualChange: String(s.beatVisualChange || '').trim(),
            endVisual: String(s.beatEndVisual || '').trim(),
            viewerLearns: String(s.beatViewerLearns || '').trim(),
          }
        : undefined;

    return {
      id: `scene_${crypto.randomBytes(4).toString('hex')}`,
      index: idx + 1,
      actNumber: actNum,
      sequenceTitle: s.sequenceTitle ? String(s.sequenceTitle) : `Act ${actNum}`,
      title: shotTitle,
      speaker: String(s.speaker || config.primarySpeakerName),
      narration: String(s.narration || ''),
      captionText: String(s.captionText || ''),
      highlightWord: s.highlightWord ? String(s.highlightWord) : undefined,
      shotFunction,
      stageStyle: 'standard-cinematic',
      beatState,
      recommendAiVideo: false,
      allowVideoLoop: false,
      visualDescription: String(s.visualDescription || ''),
      visualMetaphor: String(s.visualMetaphor || ''),
      imagePrompt: '',
      modeAVideoPrompt: '',
      castIds: characters.map((c) => c.id),
      propIds: props.map((p) => p.id),
      cameraMotion: 'static',
      transition: (s.transition as StoryScene['transition']) || config.defaultTransition || 'cut',
      sfxCue: (s.sfxCue as StoryScene['sfxCue']) || 'none',
      durationSec: Math.max(2, Math.min(20, Number(s.durationSec) || coverage.avgSecPerShot)),
      svgCode: '',
      imageSource: 'svg',
      generatedForStyleKey: styleKey,
      artGeneratedAt: now,
      vectorChoreography,
    };
  });

  return {
    scenes,
    estimatedCostUsd: Number((scenes.length * 0.002).toFixed(4)),
  };
}

/**
 * Rebuilds/re-choreographs a single Vector & Character Animation scene via the AI Director
 * (replaces "Generate Image" for Vector mode).
 */
export async function buildVectorSceneWithAi(params: {
  config: ProjectConfig;
  scene: StoryScene;
  characters: CharacterProfile[];
  customVectorAssets?: CustomVectorAsset[];
  customNote?: string;
}): Promise<{ choreography: VectorSceneChoreography; estimatedCostUsd: number }> {
  const { config, scene, characters, customVectorAssets = [], customNote } = params;
  const ai = getOptionalClient();
  const fallback = buildDefaultVectorChoreography(scene, config, characters);
  const customIds = customVectorAssets.filter((a) => a.approved).map((a) => a.id);

  const artKitSpec = getVectorArtKitById(config.vectorArtKit);
  const customBlock =
    customIds.length > 0
      ? `\nCUSTOM APPROVED PROJECT ASSETS:\n${customVectorAssets
          .filter((a) => a.approved)
          .map((a) => `- ${a.id} (${a.category}): ${a.title} — ${a.description}`)
          .join('\n')}`
      : '';

  const prompt = `Re-choreograph this single Vector & Character Animation shot using ONLY verified asset IDs from the 100-asset library (Storycraft 50 + Everyday & Meme 50) or custom approved list, and implemented motion recipes.

SHOT BRIEF:
- Shot #${scene.index}: ${scene.title}
- Narration: ${scene.narration}
- Visual Description: ${scene.visualDescription}
- Visual Metaphor: ${scene.visualMetaphor || 'None'}
- Director Note / Requested Change: ${customNote || 'Improve staging, character expression, prop choice, and visual clarity.'}
- Format: ${config.vectorFormat || 'animated-character-story'}
- Art Kit: ${artKitSpec.label} (pack: ${artKitSpec.pack}, family: ${artKitSpec.family})
- Aspect Ratio: ${config.aspectRatio}

${buildVectorAiCatalogSummary(config.vectorArtKit)}${customBlock}

Return strictly valid JSON with environmentId, cast[], props[], graphics[] (may include charts gra-* or brief reaction effects m2-eff-*), camera, and optional missingCapabilities[].`;

  const { text } = await callFlagshipVectorDirector({
    ai,
    directorModel: config.directorModel,
    prompt,
    maxTokens: 6000,
    systemPrompt:
      'You are a Principal 2D Vector Animation Director re-choreographing a single shot with vivid staging, dynamic camera push, expressive character recipes, and verified asset IDs. Respond strictly in valid JSON.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        environmentId: { type: Type.STRING },
        cast: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              instanceId: { type: Type.STRING },
              assetId: { type: Type.STRING },
              label: { type: Type.STRING },
              x: { type: Type.NUMBER },
              y: { type: Type.NUMBER },
              scale: { type: Type.NUMBER },
              flipX: { type: Type.BOOLEAN },
              zIndex: { type: Type.INTEGER },
              expression: { type: Type.STRING },
              recipeId: { type: Type.STRING },
            },
            required: ['instanceId', 'assetId', 'x', 'y', 'scale', 'zIndex'],
          },
        },
        props: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              instanceId: { type: Type.STRING },
              assetId: { type: Type.STRING },
              label: { type: Type.STRING },
              x: { type: Type.NUMBER },
              y: { type: Type.NUMBER },
              scale: { type: Type.NUMBER },
              rotation: { type: Type.NUMBER },
              zIndex: { type: Type.INTEGER },
              recipeId: { type: Type.STRING },
            },
            required: ['instanceId', 'assetId', 'x', 'y', 'scale', 'zIndex'],
          },
        },
        graphics: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              instanceId: { type: Type.STRING },
              assetId: { type: Type.STRING },
              label: { type: Type.STRING },
              x: { type: Type.NUMBER },
              y: { type: Type.NUMBER },
              scale: { type: Type.NUMBER },
              zIndex: { type: Type.INTEGER },
              recipeId: { type: Type.STRING },
              overlayLabels: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['instanceId', 'assetId', 'x', 'y', 'scale', 'zIndex'],
          },
        },
        camera: {
          type: Type.OBJECT,
          properties: {
            startZoom: { type: Type.NUMBER },
            endZoom: { type: Type.NUMBER },
            panX: { type: Type.NUMBER },
            panY: { type: Type.NUMBER },
          },
        },
        missingCapabilities: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
    },
  });

  const parsed = JSON.parse(text || '{}');
  return {
    choreography: validateAndNormalizeChoreography(parsed, fallback, customIds),
    estimatedCostUsd: 0.004,
  };
}

export const FLAGSHIP_SVG_MODELS = FLAGSHIP_VECTOR_SVG_MODELS;

async function callFlagshipSvgAuthor(params: {
  ai: GoogleGenAI | null;
  directorModel: ProjectConfig['directorModel'];
  preferredSvgModel?: string;
  prompt: string;
  responseSchema: Record<string, unknown>;
}): Promise<{ text: string; modelUsed: string }> {
  const svgSystemPrompt =
    'You are a principal 2D editorial vector illustrator and SVG rigging engineer (at Kurzgesagt / Storycraft studio quality). You craft intricate, expressive, cleanly layered SVG artwork using smooth cubic Bézier paths, dimensional two-tone shading, highlights, natural proportions, and exact animation pivot groups. Respond ONLY with strictly valid JSON matching the schema — zero markdown fences or extra prose.';

  return callFlagshipVectorDirector({
    ai: params.ai,
    directorModel: params.directorModel,
    preferredModelOverride: params.preferredSvgModel,
    prompt: params.prompt,
    responseSchema: params.responseSchema,
    maxTokens: 12000,
    systemPrompt: svgSystemPrompt,
  });
}

/**
 * Authors a new reusable Tube Miner Vector SVG component (character rig, layered environment,
 * prop, explainer graphic, or reaction effect) with named `data-part` and `data-pivot` groups,
 * matched strictly to the active channel's Vector Art Kit & palette using flagship SVG models (GPT-6.2 Astra / GPT-6 Astra).
 */
export async function generateCustomVectorAssetWithAi(params: {
  config: ProjectConfig;
  title?: string;
  category: VectorAssetCategory;
  prompt: string;
  svgModel?: string;
}): Promise<{ asset: CustomVectorAsset; modelUsed: string; estimatedCostUsd: number }> {
  const { config, category, prompt: userPrompt, svgModel } = params;
  const ai = getOptionalClient();
  const artKit = getVectorArtKitById(config.vectorArtKit);
  const ink = config.palette.ink || artKit.palette.ink || '#263735';
  const bg = config.palette.background || artKit.palette.background || '#F6EEDB';
  const surface = config.palette.surface || artKit.palette.surface || '#ECE3CE';
  const accent = config.palette.accent || artKit.palette.accent || '#EBA94D';

  const viewBox: [number, number, number, number] =
    category === 'environments'
      ? [0, 0, 1600, 900]
      : category === 'characters'
        ? [0, 0, 512, 768]
        : [0, 0, 512, 512];

  const categoryContract =
    category === 'characters'
      ? `RIGGED CHARACTER / CREATURE CUTOUT CONTRACT (viewBox="0 0 512 768"):
- Design a charismatic, full-body front-three-quarter storybook cutout character or creature standing solidly on stage (feet/paws grounded near y=690–715, head crown near y=95–155, total height ~560–610px, horizontally centered at x=256).
- Include these exact named animation groups with accurate joint pivots (data-pivot="x y"):
  1. <g data-part="ground-shadow" data-pivot="256 710"> (soft warm elliptical ground shadow, fill="${ink}" opacity="0.16")
  2. <g data-part="left-leg" data-pivot="220 495"> and <g data-part="right-leg" data-pivot="292 495"> (detailed trousers/fur/legs, cuffs, shoes or paws with sole highlights)
  3. <g data-part="torso" data-pivot="256 410"> (rich layered clothing/tunic/pelts/fur/belt/collar/buckle/folds + subtle cast shadow under the chin and arm overlap)
  4. <g data-part="left-arm" data-pivot="188 345"> containing upper sleeve/arm AND nested <g data-part="left-forearm" data-pivot="160 430"> with detailed hand/fingers or paw
  5. <g data-part="right-arm" data-pivot="324 345"> containing upper sleeve/arm AND nested <g data-part="right-forearm" data-pivot="352 430"> with detailed hand/fingers or paw
  6. <g data-part="head" data-pivot="256 265"> (neck, sculpted jawline/ears/hair or fur tuft, cheek warmth, nose, AND nested <g data-part="eyes" data-pivot="256 205"> with white sclera, dark irises, white catchlight dots, and expressive <g data-part="brows" data-pivot="256 182"> + all 6 mouth expression variants: mouth-neutral (visible), mouth-happy (style="display:none"), mouth-sad (style="display:none"), mouth-concerned (style="display:none"), mouth-talk (style="display:none"), mouth-surprised (style="display:none")).
- For animals/creatures (e.g., bear, wolf, bird), adapt the exact same named groups cleanly (front/back limbs, expressive snout/ears/claws/fur tufts) so the motion engine animates breathing, head nods, blinking, and gestures seamlessly!`
      : category === 'environments'
        ? `4-LAYER PARALLAX WORLD CONTRACT (viewBox="0 0 1600 900"):
- Separate cleanly into 4 full-bleed parallax layers so the camera glides with true depth:
  1. <g data-part="sky" data-pivot="800 220"> (rich sky wash, sun/moon glow, soft sculpted clouds, atmospheric horizon band)
  2. <g data-part="distant" data-pivot="800 420"> (layered distant mountains, ridges, skyline, ancient temples, or forest silhouettes in softer atmospheric colors)
  3. <g data-part="midground" data-pivot="800 540"> (detailed trees, rocks, cliffs, architecture, arches, caves, foliage clusters, warm rim highlights, interior shadows)
  4. <g data-part="ground" data-pivot="800 760"> (textured foreground ground plane, path/stones/grass tufts, framing foreground elements at far left/right edges while keeping center-bottom x=380..1220 y=520..820 clean and open for standing cast and captions!).`
        : `HERO PROP / GRAPHIC / FX CONTRACT (viewBox="0 0 512 512"):
- Compose a crisp, rich, immediately recognizable editorial vector illustration filling ~72% of the 512x512 canvas centered around (256, 256).
- Include <g data-part="ground-shadow" data-pivot="256 440"> (soft ellipse beneath grounded objects) plus clearly separated movable sub-parts wrapped in <g data-part="..." data-pivot="x y"> (e.g., body, lid, handle, drip, flame, blade, screen, needle, bar-1, burst, badge) so motion recipes can bounce, sway, pulse, and glow them!`;

  const prompt = `You are a Principal 2D Editorial Vector Illustrator crafting a publication-grade, animation-ready SVG asset for our studio library (matching the visual polish of Storycraft 50 / Kurzgesagt / hand-crafted storybook vector art).

COMPONENT REQUEST:
- Category: ${category}
- Title hint: ${params.title || 'Auto-name cleanly'}
- User brief: ${userPrompt}
- Channel Context: ${config.channelName} (${config.nicheCategory} · Tone: ${config.toneStyle})
- Art Kit Linework Baseline: ${artKit.label} (family: ${artKit.family}, ${artKit.outlineStyle})
- Niche-Adaptive Color & Atmosphere Freedom: Use crisp outline ink "${ink}" and accent "${accent}" as anchors, but ADAPT the scene's fill palette, lighting, and atmosphere authentically to the story brief & niche (e.g., deep ocean blues & glowing teal for deep-sea caves, warm twilight indigo & lantern gold for historical mysteries, rich jungle greens, or vibrant modern pop) — NEVER make every world a generic flat cream box!
- Exact viewBox: "${viewBox.join(' ')}"

${categoryContract}

ILLUSTRATION QUALITY & CRAFT STANDARDS (CRITICAL — NEVER OUTPUT CRUDE PRIMITIVE SHAPES!):
1. Aim for 25–60 thoughtfully composed SVG elements (<path> with smooth cubic/quadratic Bézier curves C/Q, layered shadows, rim highlights, clothing folds, fur/hair strands, wood grain, stitching, shine glints, and secondary details).
2. Add dimensional depth using clean 2-tone cel shading: base fill + subtle darker shadow shape (opacity="0.18–0.28" or deeper tone) + crisp soft highlight stroke/shape (fill="#FFFFFF" opacity="0.22–0.35") so every form reads with warmth and tactile volume.
3. Keep outlines consistent and crisp: primary contour stroke="${ink}" stroke-width="${category === 'environments' ? 4.5 : 5.5}" stroke-linecap="round" stroke-linejoin="round", with thinner interior detail lines (stroke-width="2.5–3.5") for folds, whiskers, fur, wood grain, or facial features.
4. Wrap all artwork inside <g data-part="asset-root" data-pivot="${viewBox[2] / 2} ${viewBox[3] / 2}">.
5. NO <script>, NO <foreignObject>, NO external URLs/images/fonts, NO embedded text/watermarks/labels. Self-contained valid <svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.join(' ')}">.
6. Return strictly valid JSON with title, description, parts[], and svgCode.`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING },
      description: { type: Type.STRING },
      parts: { type: Type.ARRAY, items: { type: Type.STRING } },
      svgCode: { type: Type.STRING },
    },
    required: ['title', 'description', 'parts', 'svgCode'],
  };

  const { text, modelUsed: initialModel } = await callFlagshipSvgAuthor({
    ai,
    directorModel: config.directorModel,
    preferredSvgModel: svgModel,
    prompt,
    responseSchema,
  });

  let modelUsed = initialModel;
  let parsed = JSON.parse(text || '{}');
  let cleanTitle = String(parsed.title || params.title || 'Custom Vector Asset').trim();
  let cleanSvg = sanitizeSvg(String(parsed.svgCode || ''), viewBox[2], viewBox[3], 'transparent');

  // Guard against blank/empty SVG outputs: require at least 3 real vector shapes, else auto-retry once!
  if (countDrawableSvgShapes(cleanSvg) < 3) {
    console.warn(`[Custom SVG] "${cleanTitle}" from ${modelUsed} had <3 shapes; retrying with fast vector fallback.`);
    const retry = await callFlagshipSvgAuthor({
      ai,
      directorModel: config.directorModel,
      preferredSvgModel:
        modelUsed.includes('gemini-3-flash') ? 'anthropic/claude-sonnet-5.5' : 'google/gemini-3-flash-preview',
      prompt,
      responseSchema,
    });
    modelUsed = retry.modelUsed;
    parsed = JSON.parse(retry.text || '{}');
    cleanTitle = String(parsed.title || cleanTitle).trim();
    cleanSvg = sanitizeSvg(String(parsed.svgCode || ''), viewBox[2], viewBox[3], 'transparent');
    if (countDrawableSvgShapes(cleanSvg) < 3) {
      throw new Error(
        `SVG generation for "${cleanTitle}" returned an empty canvas. Please click Generate again or switch the SVG model.`
      );
    }
  }

  // Extract actual data-part names from the generated SVG so our motion runtime knows every animatable group
  const detectedParts = Array.from(
    new Set(
      Array.from(cleanSvg.matchAll(/data-part="([^"]+)"/g))
        .map((m) => m[1]?.trim())
        .filter((x): x is string => Boolean(x))
    )
  );
  const finalParts = detectedParts.length
    ? detectedParts
    : Array.isArray(parsed.parts)
      ? parsed.parts.map(String).filter(Boolean)
      : ['asset-root'];

  return {
    asset: {
      id: `custom_${category.slice(0, 3)}_${crypto.randomBytes(4).toString('hex')}`,
      title: cleanTitle,
      category,
      description: String(parsed.description || userPrompt).trim(),
      viewBox,
      svgCode: cleanSvg,
      parts: finalParts,
      approved: true,
      artKitId: artKit.id,
      styleFamily: artKit.family,
      channelName: (config.channelName || '').trim() || undefined,
      createdAt: new Date().toISOString(),
    },
    modelUsed,
    estimatedCostUsd: modelUsed.includes('gpt-6') ? 0.04 : 0.015,
  };
}

/**
 * AI Asset Scout for Vector episodes:
 * Scans the script + cast against all 100 built-in library assets + user's saved custom SVGs,
 * pre-selects the best matching Worlds/Props/Charts/FX from the library, AND recommends
 * 3–6 story-specific custom SVG assets (characters, props, worlds, or effects) that are
 * missing from the built-in library so the creator can 1-click generate & save them.
 */
export async function scoutVectorAssetsForScript(params: {
  title: string;
  config: ProjectConfig;
  script: ScriptDocument;
  characters: CharacterProfile[];
  customVectorAssets?: CustomVectorAsset[];
}): Promise<{ plan: VectorEpisodeAssetPlan; estimatedCostUsd: number }> {
  const { title, config, script, characters, customVectorAssets = [] } = params;
  const ai = getOptionalClient();
  const artKit = getVectorArtKitById(config.vectorArtKit);

  const validIds = new Set<string>([
    ...STORYCRAFT_ASSETS.map((a) => a.id),
    ...customVectorAssets.map((a) => a.id),
  ]);

  const actsText = script.acts
    .map((a) => `Act ${a.actNumber} (${a.title}): ${a.beatSummary} — ${a.narrationText.slice(0, 260)}`)
    .join('\n');

  const customList = customVectorAssets.length
    ? `\nUSER'S SAVED GENERATED SVG VAULT (REUSE WHEN CHANNEL/STORY MATCHES):\n${customVectorAssets
        .map(
          (a) =>
            `- ${a.id} (${a.category}${a.channelName ? `, channel: ${a.channelName}` : ''}): ${a.title} — ${a.description}`
        )
        .join('\n')}`
    : '';

  const prompt = `You are a Principal 2D Animation Art Producer planning a STORY-FIRST custom vector production for "${config.channelName}" (${config.nicheCategory}).
We do NOT want generic cookie-cutter templates — every channel and episode should feel fresh, bespoke, and visually alive!

EPISODE:
- Title: ${title}
- Channel / Niche: ${config.channelName} (${config.nicheCategory})
- Tone: ${config.toneStyle}
- Format: ${config.vectorFormat || 'animated-character-story'}
- Hook: ${script.hookLine}
- Logline: ${script.logline}
- Cast: ${characters.map((c) => `${c.name} (${c.role}): ${c.visualSignature} [current rig: ${c.vectorRigAssetId || 'placeholder'}]`).join('; ')}
- Acts:\n${actsText}

${buildVectorAiCatalogSummary(config.vectorArtKit)}${customList}

YOUR TWO JOBS (STORY-NATIVE CUSTOM SVGs FIRST, SMART LIBRARY REUSE SECOND):
1. "suggestions" (PRIMARY — 4 to 6 BESPOKE STORY-NATIVE SVGs TO FORGE):
   - Always propose fresh story-native custom SVGs tailored to THIS channel's unique niche, era, mood, and color palette (NEVER force cream-and-teal unless the story calls for it!):
     * 1–2 bespoke "characters" for the main lead(s) if they are still on generic built-in library placeholder rigs (describe their exact story costume, hair/silhouette, expressive face, and niche-matched colors).
     * 1–2 bespoke "environments" (layered story worlds matching the exact setting & lighting of this episode).
     * 2–3 iconic "props" or "graphics" that drive the story's action beats and payoffs.
   - For each suggestion provide: title, category ("characters" | "environments" | "props" | "graphics" | "effects"), a crisp 1-sentence reason explaining where it appears in the story, and a vivid generationPrompt tailored to "${config.channelName}" (${config.nicheCategory})'s visual world.
2. "selectedAssetIds" (SECONDARY — SMART REUSABLE HELPERS ONLY):
   - Scan the User's Saved Vault (prioritizing matching channel assets!) and the 100-asset library, and pick ONLY 2 to 5 genuinely relevant reusable helpers (e.g., reaction FX like m2-eff-*, matching charts, or truly fitting background props). Do NOT pad with unrelated library assets!
   - ONLY use exact verified IDs from the lists above.

Return strictly valid JSON.`;

  const { text } = await callFlagshipVectorDirector({
    ai,
    directorModel: config.directorModel,
    prompt,
    maxTokens: 6000,
    systemPrompt:
      'You are a Principal 2D Vector Production Designer & Asset Scout. Select exact verified library asset IDs and propose high-impact missing story SVGs (characters, props, worlds) with detailed illustration prompts. Respond strictly in valid JSON.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        selectedAssetIds: { type: Type.ARRAY, items: { type: Type.STRING } },
        suggestions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              category: {
                type: Type.STRING,
                enum: ['characters', 'environments', 'props', 'graphics', 'effects'],
              },
              reason: { type: Type.STRING },
              generationPrompt: { type: Type.STRING },
            },
            required: ['title', 'category', 'reason', 'generationPrompt'],
          },
        },
      },
      required: ['selectedAssetIds', 'suggestions'],
    },
  });

  const parsed = JSON.parse(text || '{}');
  const rawSelected: string[] = Array.isArray(parsed.selectedAssetIds)
    ? parsed.selectedAssetIds.map((v: unknown) => String(v)).filter((id: string) => validIds.has(id))
    : [];
  const selectedAssetIds: string[] = Array.from(
    new Set<string>(rawSelected.length > 0 ? rawSelected : [artKit.defaultEnvironmentId])
  ).slice(0, 14);

  const rawSuggestions = Array.isArray(parsed.suggestions) ? parsed.suggestions : [];
  const validCategories = new Set<VectorAssetCategory>([
    'characters',
    'environments',
    'props',
    'graphics',
    'effects',
  ]);
  const suggestions = rawSuggestions.slice(0, 6).map((s: Record<string, unknown>, idx: number) => ({
    id: `sug_${crypto.randomBytes(3).toString('hex')}_${idx}`,
    title: String(s.title || `Story Asset ${idx + 1}`).trim(),
    category: (validCategories.has(String(s.category) as VectorAssetCategory)
      ? String(s.category)
      : 'props') as VectorAssetCategory,
    reason: String(s.reason || 'Key visual element referenced in the script.').trim(),
    generationPrompt: String(s.generationPrompt || s.title || '').trim(),
  }));

  return {
    plan: {
      selectedAssetIds,
      suggestions,
      scoutedAt: new Date().toISOString(),
    },
    estimatedCostUsd: 0.002,
  };
}

export async function generateStoryboardAndArt(
  title: string,
  config: ProjectConfig,
  script: ScriptDocument,
  characters: CharacterProfile[],
  props: PropAsset[] = [],
  customVectorAssets: CustomVectorAsset[] = [],
  selectedEpisodeAssetIds: string[] = [],
  onlyActIndex?: number
): Promise<{ scenes: StoryScene[]; estimatedCostUsd: number }> {
  if (isVectorProject(config)) {
    return generateVectorStoryboardAndChoreography(
      title,
      config,
      script,
      characters,
      props,
      customVectorAssets,
      selectedEpisodeAssetIds,
      onlyActIndex
    );
  }
  const ai = getOptionalClient();
  const style = getStyleById(config.styleId);
  const isPortrait = config.aspectRatio === '9:16';
  const width = isPortrait ? 720 : 1280;
  const height = isPortrait ? 1280 : 720;
  const stroke = lineWeightPx(config.lineWeight);

  const activeMainCast = characters.filter((c) => c.isMainCharacter);
  const heroCast = activeMainCast.length > 0 ? activeMainCast : characters.slice(0, 2);
  const supportingCast = characters.filter((c) => !heroCast.some((h) => h.id === c.id));

  // If the starred main character has a specific art style (e.g., cartoon-3d-pixar or cartoon-2.5d), honor it!
  const effectiveArtStyle: CharacterArtStyle =
    heroCast[0]?.artStyle || config.characterArtStyle || 'classic-stickman';

  const heroCastDesc = heroCast
    .map(
      (c) =>
        `- [id:${c.id}] ${c.name} (ACTIVE MAIN LEAD — MUST APPEAR AS HERO, artStyle: ${c.artStyle || effectiveArtStyle}): ${c.visualSignature}; signature prop: ${c.accentProp}`
    )
    .join('\n');

  const supportingDesc = supportingCast.length
    ? supportingCast
        .map(
          (c) =>
            `- [id:${c.id}] ${c.name} (${c.role}, supporting): ${c.visualSignature}; prop: ${c.accentProp}`
        )
        .join('\n')
    : 'None';

  const propsDesc = props.length
    ? props
        .map(
          (p) =>
            `- [id:${p.id}] ${p.name} (${p.category}, Acts: ${p.actNumbers?.length ? p.actNumbers.join(',') : 'any'}, Linked Cast: ${p.linkedCastIds?.length ? p.linkedCastIds.join(',') : 'any'}): ${p.description}`
        )
        .join('\n')
    : 'None defined yet — create fitting environmental props.';

  const hasSingleActScope =
    typeof onlyActIndex === 'number' &&
    onlyActIndex >= 0 &&
    onlyActIndex < script.acts.length;
  const scopedActs = hasSingleActScope ? [script.acts[onlyActIndex]] : script.acts;
  const targetActNumber = hasSingleActScope ? scopedActs[0].actNumber : undefined;

  const actsTimeline = scopedActs
    .map(
      (a) =>
        `ACT ${a.actNumber} — "${a.title}" (~${a.estimatedSec}s): ${a.beatSummary}\nNarration: ${a.narrationText}`
    )
    .join('\n\n');

  const skipLlmSvg = config.assetVisualMode !== 'vector-svg';
  const resolved = resolveProjectDirection(config, effectiveArtStyle);
  const stylePreset = resolved.artPreset;
  const effectiveLabel = effectiveVisualPromptLabel(resolved);
  const effectiveSepRule = effectiveVisualSeparationRule(resolved);
  const prodMode = getProductionModeById(config.productionMode);
  const coverage = planCoverageForProject({
    targetDurationSec: config.targetDurationSec,
    productionMode: config.productionMode,
    pacing: config.pacing,
    budgetTier: config.budgetTier,
  });
  const isTimelineScroll = config.productionMode === 'timeline-scroll-strip';
  const timelineCfg = isTimelineScroll
    ? config.timelineScroll || getDefaultTimelineScrollConfig(config.targetDurationSec, config.aspectRatio)
    : undefined;
  const allTimelineMilestones = timelineCfg
    ? computeTimelineMilestones(
        timelineCfg.panelCount,
        timelineCfg.progressionFrequency,
        timelineCfg.timeUnit
      )
    : [];

  const totalShotCount = timelineCfg
    ? timelineCfg.panelCount
    : config.autoCoveragePlanning !== false
      ? coverage.recommendedSceneCount
      : Math.max(2, Math.min(44, config.sceneCount || coverage.recommendedSceneCount));

  // Distribute panels evenly across acts when running progressive Act-by-Act
  let actPanelStartIdx = 0;
  let targetShotCount = totalShotCount;
  if (hasSingleActScope) {
    const actCount = Math.max(1, script.acts.length);
    const basePerAct = Math.floor(totalShotCount / actCount);
    const remainder = totalShotCount % actCount;
    const actIdx = onlyActIndex!;
    actPanelStartIdx = actIdx * basePerAct + Math.min(actIdx, remainder);
    targetShotCount = Math.max(1, basePerAct + (actIdx < remainder ? 1 : 0));
  }
  const scopedMilestones = isTimelineScroll
    ? allTimelineMilestones.slice(actPanelStartIdx, actPanelStartIdx + targetShotCount)
    : [];
  const exactSecPerPanel = Math.max(
    2,
    Math.min(20, Number((config.targetDurationSec / Math.max(1, totalShotCount)).toFixed(2)))
  );

  const timelineBranch = timelineCfg?.branch || 'transition';
  const timelineScrollRuleBlock = isTimelineScroll && timelineCfg
    ? `\nTIMELINE SIDE-SCROLL CARD STRIP MODE — ${timelineBranch === 'transition' ? 'TRANSITION / TRANSFORMATION MODE' : 'STORY CONTINUATION MODE'} (CRITICAL — FOLLOW EXACTLY):
- Format: Viral 3-column side-scrolling card strip with vertical 3:4 portrait panels (like "What Happens If You Stayed On A Couch" / "10 Days Without Food" / "50 Days In A Forest Tent").
- Sub-Branch Rule: ${
    timelineBranch === 'transition'
      ? 'TRANSITION MODE: Keep the EXACT SAME CHARACTER in the EXACT SAME CORE SPOT & CAMERA ANGLE across every single panel, visibly depicting the cumulative day-by-day physical, mental, or environmental transformation/deterioration (posture, fatigue, wear, props piling up, atmosphere shifting) so viewers watch the character visibly transform as the strip glides sideways!'
      : 'STORY MODE: Keep the exact same Main Lead character consistent across every panel while advancing a continuous story progression across locations, actions, and discoveries day by day.'
  }
- Generate EXACTLY ${targetShotCount} panel cards for this pass, each ~${exactSecPerPanel}s.
- Exact milestone badges for these ${targetShotCount} panels (in order): ${scopedMilestones.join(', ')}${timelineCfg.progressionFrequency === 'hybrid' ? ' (or adjust post-10th jumps dramatically if Hybrid fits the story better)' : ''}.
- For EACH panel return:
  * "timelineBadge": the exact milestone label (e.g. "${scopedMilestones[0] || 'DAY 1'}")
  * "title": punchy 2–4 word panel heading (e.g. "Pure Comfort", "First Storm", "Cabin Fever")
  * "timelineCaption": 1–2 short crisp sentences (8–16 words) describing what is happening in this panel (overlaid programmatically below the title)
  * "narration": FLUENT, GRADUAL STORYTELLING (${
    timelineCfg.narrationDensity === 'low'
      ? 'LOW density: weave narration gently across every 2nd/3rd panel and leave breathing-room panels with "" empty narration so the visuals + BGM breathe!'
      : timelineCfg.narrationDensity === 'high'
        ? 'HIGH density: active engaging spoken commentary on nearly every panel without robotically reading the day number every time.'
        : 'MEDIUM density: fluent multi-panel story flow with occasional short silent visual breathing panels (""), NEVER robotically repeating "Day 1... Day 2... Day 3..."!'
  })
  * "imagePrompt": VERTICAL 3:4 PORTRAIT FULL-BLEED COMPOSITION (zero white margins, zero borders!) framing the character comfortably inside a vertical column. ${
    timelineBranch === 'transition'
      ? 'LOCK THE EXACT SAME CHARACTER, CAMERA FRAMING, AND BASE SPOT across EVERY panel — evolve ONLY physical/mental state, atmosphere, wear, lighting, and integrated story props directly inside the scene!'
      : 'Keep the EXACT SAME CHARACTER appearance consistent while progressing the story scene and integrated props!'
  } STRICTLY ZERO TEXT, ZERO BANNERS, ZERO DAY NUMBERS inside the image (our code renders the crisp colored top banner & caption programmatically!).
  * "stageStyle": "lateral-story-scroll"
  * "durationSec": ${exactSecPerPanel}\n`
    : '';

  const styleKey = computeVisualStyleKey(config);

  const shotGrammarGuide = SHOT_FUNCTION_OPTIONS.map(
    (sf) => `- "${sf.id}" (${sf.label}): ${sf.purpose}`
  ).join('\n');
  const stageStyleGuide = STAGE_MOTION_STYLE_OPTIONS.map(
    (st) => `- "${st.id}" (${st.label}): ${st.desc}`
  ).join('\n');
  const deliveryFramingRule =
    config.aspectRatio === '9:16'
      ? 'DELIVERY CANVAS 9:16 VERTICAL PORTRAIT (CRITICAL): Compose EVERY imagePrompt specifically for a tall vertical phone frame (full-bleed vertical framing, hero subject/action filling vertical center-to-upper space, foreground/background vertical depth, NEVER a tiny horizontal diorama floating inside empty vertical space).'
      : isTimelineScroll
        ? 'TIMELINE PANEL FRAMING: Compose EVERY imagePrompt as a clean vertical/portrait-friendly centered subject inside a consistent static-camera environment with breathing room at the top (so our programmatic colored banner + mini-caption never cover the character\'s head), ZERO text inside the illustration.'
        : 'DELIVERY CANVAS 16:9 WIDESCREEN: Compose cinematic horizontal staging with rich foreground/midground/background depth and clean unobstructed bottom 18% for captions.';

  const prompt = `You are a Senior Animation Showrunner & Film Director performing a ${hasSingleActScope ? `FOCUSED ACT ${targetActNumber} DIRECTING PASS` : 'FULL DIRECTING PASS'} before any expensive image or video generation begins.
Break ${hasSingleActScope ? `ONLY Act ${targetActNumber} ("${scopedActs[0].title}")` : 'the approved script'} into exactly ${targetShotCount} purposefully directed shots (~${exactSecPerPanel}s average per shot)${hasSingleActScope ? ` (every shot MUST have "actNumber": ${targetActNumber})` : ` grouped into ${coverage.sequenceCount} story sequences`} so the video NEVER feels like a stagnant slideshow!
${timelineScrollRuleBlock}

${buildHumanWritingStyleDirective(config.languageSimplicity)}

PROJECT & PRODUCTION SPECIFICATION:
- Title: ${title}
- Channel Promise: ${config.channelPromise || 'Deliver an engaging visual story with constant progression.'}
- Production Mode (Editing Behavior): ${prodMode.label} — ${prodMode.editingBehavior}
- Production Mode Rules: ${prodMode.directorRules}
- Preferred Stage Presentation Styles for this mode: ${prodMode.preferredStageStyles.join(', ')}
- Content Format: ${coverage.formatLabel} (Target runtime: ${config.targetDurationSec}s across ${targetShotCount} shots; allocate selective AI Video recommendations to ONLY ~${coverage.recommendedAiVideoShots} highest-impact shots!)
${
  resolved.styleFocused
    ? `- VISUAL DIRECTION MODE: STYLE-FOCUSED (World, Background & Art Style Lead)
- SOLE AUTHORITATIVE VISUAL STYLE: ${style.code} · ${style.name} (${effectiveLabel})`
    : `- Visual Direction Preset: ${style.code} · ${style.name}
- Active Character & Scene Art Style: ${stylePreset.label} (${effectiveLabel})`
}
- Aspect Ratio: ${config.aspectRatio}
- ${deliveryFramingRule}
- Language: ${config.language}
- Narration Format: ${config.narrationFormat === 'dual' ? `Alternate between ${config.primarySpeakerName} and ${config.secondarySpeakerName}` : `Single narrator: ${config.primarySpeakerName}`}
- Vocal Cues: ${config.vocalCueDensity === 'expressive' && config.ttsModel === 'gemini-3.8-flash-tts' ? 'Include sparse natural cues like <breath> or <laugh> where comedic' : 'Clean natural prose without markup tags'}

RESOLVED VISUAL & RENDERING SPECIFICATION (ONE AUTHORITATIVE VISUAL SPEC — ZERO CONTRADICTIONS):
${resolved.promptBlock}
- ${effectiveSepRule}
- Medium-Matched Animation Motion: ${resolved.animationMotionGuidance}

SHOT GRAMMAR LIBRARY (REQUIRE VARIATION — NEVER REPEAT THE SAME SHOT FUNCTION & CAMERA MOTION BACK-TO-BACK):
${shotGrammarGuide}

STAGE PRESENTATION STYLES (VARY VISUAL DELIVERY SO VIEWERS FEEL CONSTANT PROGRESSION):
${stageStyleGuide}

${
  resolved.styleFocused
    ? `STORY CAST (INCLUDE ONLY ON SHOTS WHERE THOSE CHARACTERS ACTUALLY APPEAR — RENDERED NATIVELY IN ${style.code} ${style.name}):`
    : 'MANDATORY ACTIVE MAIN CHARACTERS (CRITICAL — DO NOT IGNORE OR REPLACE WITH GENERIC FIGURES):'
}
${heroCastDesc || `- ${config.recurringCharacterName}: ${config.recurringCharacterTrait}`}

SUPPORTING CAST:
${supportingDesc}

STORY-LINKED SIDE PROP ASSET LIBRARY (GIVE PROPS ACTIVE ROLES & CHANGING STATES — NOT JUST STATIC BADGES):
${propsDesc}

APPROVED SCRIPT & CONCEPT PACKAGE:
- Hook: ${script.hookLine}
- Opening Image (0–3s): ${script.openingImage || script.hookVisualNote}
- Visual Hook Note: ${script.hookVisualNote}
${script.escalatingConsequences?.length ? `- Escalating Consequences: ${script.escalatingConsequences.join(' → ')}` : ''}
${script.endingPayoff ? `- Locked Ending Payoff: ${script.endingPayoff}` : ''}

${actsTimeline}

CRITICAL DIRECTING & CONTINUITY RULES:
1. MEANINGFUL VISUAL PROGRESSION ON EVERY SHOT: Visual change means the viewer receives NEW information (a new action, clue, consequence, prop state, comparison, diagram step, or scale reveal)—not the same image zoomed differently. For EVERY shot, fill:
   - "sequenceTitle": short name of the story sequence/chapter this shot belongs to.
   - "shotFunction": one exact ID from the Shot Grammar Library above (vary cleanly: e.g., establishing → detail-insert → action → reaction → process-diagram → scale-reveal → payoff).
   - "stageStyle": one exact ID from the Stage Presentation Styles above (heavily use ${prodMode.preferredStageStyles.join(', ')} so some beats glide sideways, some use layered parallax, some wipe-reveal, some show kinetic diagrams/comparisons!).
   - "beatStartVisual", "beatVisualChange", "beatEndVisual", "beatViewerLearns": crisp 5–14 word phrases defining what begins on screen, what changes mid-shot, what ends on screen, and what the viewer learns/feels.
2. SELECTIVE AI-VIDEO ROUTING (COST-SMART): Set "recommendAiVideo": true on ONLY ~${coverage.recommendedAiVideoShots} highest-leverage shots (typically Shot 1 opening hook, a major physical transformation/action, and/or the climax payoff), with a brief "aiVideoReason". Set "allowVideoLoop": false for one-time physical actions (true ONLY if motion genuinely loops like rain/fire/driving).
3. ${
  resolved.styleFocused
    ? `WORLD, ENVIRONMENT & CAST CONTINUITY (STYLE-FOCUSED): Prioritize consistent "${style.code} ${style.name}" environments, backgrounds, lighting, architecture, and atmosphere across EVERY shot. Populate "castIds" ONLY on beats where a story character naturally appears (leave "castIds" empty on pure landscape, architecture, object, or atmospheric establishing shots!), and always render any appearing characters natively in "${style.name}" — NEVER in an unrelated cartoon/gothic character style.`
    : `ACTIVE MAIN CAST & PROP CONTINUITY: Depict the exact Active Main Character(s) above in matching "${stylePreset.label}" style and populate "castIds" & "propIds" accurately. Show hero props interacting and evolving across shots!`
}
4. PRODUCTION-GRADE STANDALONE IMAGE PROMPT ("imagePrompt"): For EVERY shot, write a complete, vivid, self-contained image-generation prompt (75–125 words) ready for Gemini Nano Banana / Flash-Lite Image:
   - Start with the resolved global rendering language: "${resolved.globalRendering}"
   - Match the shot's "shotFunction" framing (e.g., tight macro close-up for detail-insert, expressive waist-up for reaction, sweeping wide shot for scale-reveal, wide panoramic staging for lateral-story-scroll).
   - Explicitly honor ${deliveryFramingRule}
   - Apply ${style.code} ${style.name} mood, palette (${config.palette.background} / ${config.palette.accent}), and ${effectiveSepRule}
   - Exact visual appearance of active environments, props, and any cast in frame + unobstructed bottom 18% for captions, NO text/watermarks/subtitles/borders.
${
  skipLlmSvg
    ? '5. FAST AI-IMAGE MODE: Do NOT generate SVG markup (image frames will be rendered directly as full 2D/3D raster images after animatic review).'
    : `5. RICH SVG VECTOR ART ("svgCode"): Output a clean, expressive standalone SVG (viewBox="0 0 ${width} ${height}" width="${width}" height="${height}") following:\n   - ${resolved.styleFocused ? `${style.code} ${style.name}: ${style.visualTreatment}` : characterArtStyleGuidance(effectiveArtStyle)}\n   - Palette: background="${config.palette.background}", surface="${config.palette.surface}", ink="${config.palette.ink}", accent="${config.palette.accent}", stroke-width="${stroke}".\n   - Keep bottom 18% clean for captions. No subtitles inside SVG, no <script>, no external links.`
}
6. Include "modeAVideoPrompt" (matching "${resolved.animationMotionGuidance}"), concise "captionText" (<=11 words), one "highlightWord", cameraMotion, transition (use whip-pan/zoom-burst/flash ONLY for motivated energy/scale shifts), and sfxCue (purposeful cues, not constant whooshes).`;

  const shotFunctionIds = SHOT_FUNCTION_OPTIONS.map((o) => o.id);
  const stageStyleIds = STAGE_MOTION_STYLE_OPTIONS.map((o) => o.id);

  const scenePropsSchema: Record<string, unknown> = {
    actNumber: { type: Type.INTEGER },
    sequenceTitle: { type: Type.STRING },
    title: { type: Type.STRING },
    speaker: { type: Type.STRING },
    narration: { type: Type.STRING },
    captionText: { type: Type.STRING },
    highlightWord: { type: Type.STRING },
    shotFunction: { type: Type.STRING, enum: shotFunctionIds },
    stageStyle: { type: Type.STRING, enum: stageStyleIds },
    beatStartVisual: { type: Type.STRING },
    beatVisualChange: { type: Type.STRING },
    beatEndVisual: { type: Type.STRING },
    beatViewerLearns: { type: Type.STRING },
    recommendAiVideo: { type: Type.BOOLEAN },
    aiVideoReason: { type: Type.STRING },
    allowVideoLoop: { type: Type.BOOLEAN },
    visualDescription: { type: Type.STRING },
    visualMetaphor: { type: Type.STRING },
    imagePrompt: { type: Type.STRING },
    modeAVideoPrompt: { type: Type.STRING },
    castIds: { type: Type.ARRAY, items: { type: Type.STRING } },
    propIds: { type: Type.ARRAY, items: { type: Type.STRING } },
    cameraMotion: {
      type: Type.STRING,
      enum: [
        'static',
        'zoom-in',
        'zoom-out',
        'pan-left',
        'pan-right',
        'shake',
        'drift-ken-burns',
        'dolly-push',
        'handheld-breathe',
        'whip-zoom',
      ],
    },
    transition: {
      type: Type.STRING,
      enum: ['cut', 'fade', 'flash', 'dip-black', 'whip-pan', 'zoom-burst'],
    },
    sfxCue: {
      type: Type.STRING,
      enum: ['none', 'pop', 'tap', 'paper', 'whoosh', 'chime', 'thud', 'glitch', 'tension-hit'],
    },
    durationSec: { type: Type.NUMBER },
  };
  const requiredFields = [
    'actNumber',
    'sequenceTitle',
    'title',
    'speaker',
    'narration',
    'captionText',
    'shotFunction',
    'stageStyle',
    'beatStartVisual',
    'beatVisualChange',
    'beatEndVisual',
    'beatViewerLearns',
    'recommendAiVideo',
    'visualDescription',
    'visualMetaphor',
    'imagePrompt',
    'modeAVideoPrompt',
    'castIds',
    'propIds',
    'cameraMotion',
    'transition',
    'sfxCue',
    'durationSec',
  ];
  if (!skipLlmSvg) {
    scenePropsSchema.svgCode = { type: Type.STRING };
    requiredFields.push('svgCode');
  }
  if (isTimelineScroll) {
    scenePropsSchema.timelineBadge = { type: Type.STRING };
    scenePropsSchema.timelineCaption = { type: Type.STRING };
    requiredFields.push('timelineBadge', 'timelineCaption');
  }

  const { text } = await callDirectorWithFallback(
    ai,
    config.directorModel,
    skipLlmSvg ? 'low' : config.thinkingDepth,
    prompt,
    {
      type: Type.OBJECT,
      properties: {
        scenes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: scenePropsSchema,
            required: requiredFields,
          },
        },
      },
      required: ['scenes'],
    },
    { maxTokens: 7500, timeoutMs: 38_000 }
  );

  const parseStoryboardScenesSafely = (rawText: string): Record<string, unknown>[] => {
    const cleaned = (rawText || '{}').trim().replace(/,\s*([}\]])/g, '$1');
    try {
      const parsed = JSON.parse(cleaned) as Record<string, unknown> | unknown[];
      if (Array.isArray(parsed)) return parsed as Record<string, unknown>[];
      if (Array.isArray(parsed?.scenes)) return parsed.scenes as Record<string, unknown>[];
      if (parsed?.properties && typeof parsed.properties === 'object') {
        const propsObj = parsed.properties as Record<string, unknown>;
        if (Array.isArray(propsObj.scenes)) return propsObj.scenes as Record<string, unknown>[];
      }
      return [];
    } catch {
      // Recover all complete scene objects if the model truncated the tail of the scenes array
      const arrStart = cleaned.indexOf('[');
      if (arrStart >= 0) {
        let depth = 0;
        let inStr = false;
        let escaped = false;
        let lastCompleteObjEnd = -1;
        for (let i = arrStart + 1; i < cleaned.length; i++) {
          const ch = cleaned[i];
          if (inStr) {
            if (escaped) escaped = false;
            else if (ch === '\\') escaped = true;
            else if (ch === '"') inStr = false;
          } else {
            if (ch === '"') inStr = true;
            else if (ch === '{') depth++;
            else if (ch === '}') {
              depth--;
              if (depth === 0) lastCompleteObjEnd = i;
            }
          }
        }
        if (lastCompleteObjEnd > arrStart) {
          try {
            const salvaged = `${cleaned.slice(arrStart, lastCompleteObjEnd + 1)}]`;
            const arr = JSON.parse(salvaged);
            if (Array.isArray(arr) && arr.length > 0) {
              return arr as Record<string, unknown>[];
            }
          } catch {
            // Fall through to throw original parse error
          }
        }
      }
      throw new Error('Storyboard response JSON was incomplete. Please try generating again.');
    }
  };

  const rawScenes = parseStoryboardScenesSafely(text);
  const now = new Date().toISOString();
  const validCharIds = new Set(characters.map((c) => c.id));
  const validPropIds = new Set(props.map((p) => p.id));
  const defaultHeroIds = heroCast.map((c) => c.id);

  const scenes: StoryScene[] = rawScenes.map((s: Record<string, unknown>, idx: number) => {
    const actNum = targetActNumber ?? Math.max(1, Number(s.actNumber) || 1);
    const rawCastIds = Array.isArray(s.castIds)
      ? s.castIds.map(String).filter((id) => validCharIds.has(id))
      : [];
    const castIds = rawCastIds.length > 0 ? rawCastIds : defaultHeroIds;

    const rawPropIds = Array.isArray(s.propIds)
      ? s.propIds.map(String).filter((id) => validPropIds.has(id))
      : [];
    const actMatchedPropIds = props
      .filter((p) => p.actNumbers?.includes(actNum))
      .map((p) => p.id);
    const propIds = Array.from(new Set([...rawPropIds, ...actMatchedPropIds]));
    const shotTitle = String(s.title || `Scene ${idx + 1}`);

    const rawShotFn = String(s.shotFunction || '');
    const shotFunction: ShotFunction = shotFunctionIds.includes(rawShotFn as ShotFunction)
      ? (rawShotFn as ShotFunction)
      : idx === 0
        ? 'establishing'
        : idx === rawScenes.length - 1
          ? 'payoff'
          : 'action';

    const rawStageStyle = String(s.stageStyle || '');
    const stageStyle: StageMotionStyle = stageStyleIds.includes(rawStageStyle as StageMotionStyle)
      ? (rawStageStyle as StageMotionStyle)
      : prodMode.preferredStageStyles[idx % prodMode.preferredStageStyles.length];

    const beatState =
      s.beatStartVisual || s.beatVisualChange || s.beatEndVisual
        ? {
            startVisual: String(s.beatStartVisual || '').trim(),
            visualChange: String(s.beatVisualChange || '').trim(),
            endVisual: String(s.beatEndVisual || '').trim(),
            viewerLearns: String(s.beatViewerLearns || '').trim(),
          }
        : undefined;

    const svgCode = skipLlmSvg
      ? buildStoryboardPlaceholderSvg({
          width,
          height,
          config,
          shotIndex: idx + 1,
          actNumber: actNum,
          title: shotTitle,
          artStyleLabel: `${stylePreset.label} · ${shotFunction.toUpperCase()}`,
        })
      : sanitizeSvg(String(s.svgCode || ''), width, height, config.palette.background);

    return {
      id: `scene_${crypto.randomBytes(4).toString('hex')}`,
      index: idx + 1,
      actNumber: actNum,
      sequenceTitle: s.sequenceTitle ? String(s.sequenceTitle) : `Act ${actNum}`,
      title: shotTitle,
      ...(isTimelineScroll
        ? {
            timelineBadge: String(
              s.timelineBadge || scopedMilestones[idx] || `${timelineCfg?.timeUnit?.toUpperCase() || 'DAY'} ${actPanelStartIdx + idx + 1}`
            ).trim(),
            timelineCaption: String(s.timelineCaption || s.captionText || s.visualDescription || '').trim(),
          }
        : {}),
      speaker: String(s.speaker || config.primarySpeakerName),
      narration: String(s.narration || ''),
      captionText: String(s.captionText || ''),
      highlightWord: s.highlightWord ? String(s.highlightWord) : undefined,
      shotFunction,
      stageStyle,
      beatState,
      recommendAiVideo: Boolean(s.recommendAiVideo),
      aiVideoReason: s.aiVideoReason ? String(s.aiVideoReason) : undefined,
      allowVideoLoop: Boolean(s.allowVideoLoop),
      visualDescription: String(s.visualDescription || ''),
      visualMetaphor: String(s.visualMetaphor || ''),
      imagePrompt: String(s.imagePrompt || s.modeAVideoPrompt || s.visualDescription || ''),
      modeAVideoPrompt: String(s.modeAVideoPrompt || ''),
      castIds,
      propIds,
      cameraMotion: (s.cameraMotion as StoryScene['cameraMotion']) || 'zoom-in',
      transition: (s.transition as StoryScene['transition']) || config.defaultTransition,
      sfxCue: (s.sfxCue as StoryScene['sfxCue']) || 'none',
      durationSec: Math.max(2, Math.min(20, Number(s.durationSec) || coverage.avgSecPerShot)),
      svgCode,
      imageSource: 'svg',
      generatedForStyleKey: styleKey,
      artGeneratedAt: now,
    };
  });

  return {
    scenes,
    estimatedCostUsd: Number((scenes.length * (config.directorModel === 'gemini-4-hydrogen' ? 0.008 : 0.003)).toFixed(4)),
  };
}

export async function regenerateSingleSceneArt(
  config: ProjectConfig,
  scene: StoryScene,
  characters: CharacterProfile[],
  customNote?: string,
  props: PropAsset[] = []
): Promise<{ svgCode: string; imagePrompt: string; modeAVideoPrompt: string; estimatedCostUsd: number }> {
  const ai = getOptionalClient();
  const style = getStyleById(config.styleId);
  const isPortrait = config.aspectRatio === '9:16';
  const width = isPortrait ? 720 : 1280;
  const height = isPortrait ? 1280 : 720;
  const stroke = lineWeightPx(config.lineWeight);

  const isStyleFocused = getMediaDirectionMode(config) === 'style-focused';
  const sceneCast = scene.castIds?.length
    ? characters.filter((c) => scene.castIds?.includes(c.id))
    : isStyleFocused
      ? []
      : characters.filter((c) => c.isMainCharacter);
  const activeCast = sceneCast.length ? sceneCast : isStyleFocused ? [] : characters.slice(0, 2);
  const effectiveArtStyle: CharacterArtStyle =
    activeCast[0]?.artStyle || config.characterArtStyle || 'classic-stickman';

  const attachedProps = scene.propIds?.length
    ? props.filter((p) => scene.propIds?.includes(p.id))
    : props.filter((p) => p.actNumbers?.includes(scene.actNumber));
  const resolved = resolveProjectDirection(config, effectiveArtStyle);
  const effectiveLabel = effectiveVisualPromptLabel(resolved);
  const effectiveSepRule = effectiveVisualSeparationRule(resolved);

  const prompt = `Redraw this single animation scene (Act ${scene.actNumber}) as a rich, expressive standalone SVG illustration AND refine its full-image prompt.

RESOLVED VISUAL & RENDERING DIRECTION:
${resolved.promptBlock}
${effectiveSepRule}
CANVAS: viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"
PALETTE: background="${config.palette.background}", surface="${config.palette.surface}", ink="${config.palette.ink}", accent="${config.palette.accent}", stroke-width="${stroke}"
${
  activeCast.length
    ? `ACTIVE CHARACTERS IN THIS SHOT (MUST APPEAR FAITHFULLY):\n${activeCast.map((c) => `- ${c.name} (${c.role}${resolved.styleFocused ? '' : `, style=${c.artStyle || effectiveArtStyle}`}): ${c.visualSignature}; accent prop: ${c.accentProp}`).join('\n')}`
    : `WORLD-FOCUSED SHOT: Showcase the "${resolved.style.name}" environment, atmosphere, and visual storytelling without forcing an unnecessary foreground character.`
}
${attachedProps.length ? `REQUIRED SIDE PROPS IN THIS SHOT:\n${attachedProps.map((p) => `- ${p.name} (${p.category}): ${p.description}`).join('\n')}` : ''}

SCENE TO ILLUSTRATE:
- Act: Act ${scene.actNumber}
- Title: ${scene.title}
- Spoken Line: "${scene.narration}"
- Visual Staging: ${scene.visualDescription}
- Visual Metaphor: ${scene.visualMetaphor}
- Director Note: ${customNote || (resolved.styleFocused ? `Keep the "${resolved.style.name}" background environment, lighting, brushwork, and atmosphere 100% consistent and vivid.` : 'Make the active main character acting, dimensional shading, facial expression, and attached props crystal clear and vivid.')}

Keep bottom 18% clean for subtitles. Do not include subtitles inside the SVG. Also return a complete copyable imagePrompt (for Nano Banana / Midjourney / Flux in "${effectiveLabel}" style) and refined modeAVideoPrompt matching "${resolved.animationMotionGuidance}".`;

  const { text } = await callDirectorWithFallback(
    ai,
    config.directorModel,
    'low',
    prompt,
    {
      type: Type.OBJECT,
      properties: {
        svgCode: { type: Type.STRING },
        imagePrompt: { type: Type.STRING },
        modeAVideoPrompt: { type: Type.STRING },
      },
      required: ['svgCode', 'imagePrompt', 'modeAVideoPrompt'],
    }
  );

  const parsed = JSON.parse(text || '{}');
  return {
    svgCode: sanitizeSvg(String(parsed.svgCode || ''), width, height, config.palette.background),
    imagePrompt: String(parsed.imagePrompt || scene.imagePrompt || scene.modeAVideoPrompt),
    modeAVideoPrompt: String(parsed.modeAVideoPrompt || scene.modeAVideoPrompt),
    estimatedCostUsd: 0.008,
  };
}

// =============================================================================
// PREMIUM NANO BANANA FULL-IMAGE GENERATION (2D / 2.5D / 3D CARTOON RASTER)
// =============================================================================
export interface MultimodalImageRef {
  label: string;
  mimeType: string;
  base64: string;
}

export async function generateStudioRasterImage(params: {
  preferredModel?: ImageGenModel;
  aspectRatio: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  imageQuality?: '1K' | '2K';
  prompt: string;
  references?: MultimodalImageRef[];
}): Promise<{ buffer: Buffer; mimeType: string; ext: string; modelUsed: string; estimatedCostUsd: number }> {
  const studio = await getEffectiveStudioSettings();

  if (studio.routingMode === 'openrouter-unified') {
    const orImgModel =
      studio.taskRouting.image.provider === 'openrouter' && studio.taskRouting.image.model
        ? studio.taskRouting.image.model
        : 'google/gemini-2.5-flash-image';
    return callExternalImageProvider({
      provider: 'openrouter',
      model: orImgModel,
      prompt: params.prompt,
      aspectRatio: params.aspectRatio,
      references: params.references,
    });
  }

  if (studio.routingMode === 'custom-mix' && studio.taskRouting.image.provider !== 'gemini') {
    return callExternalImageProvider({
      provider: studio.taskRouting.image.provider,
      model: studio.taskRouting.image.model,
      prompt: params.prompt,
      aspectRatio: params.aspectRatio,
      references: params.references,
    });
  }

  const ai = getClient();
  const primary: ImageGenModel = params.preferredModel || 'gemini-3.1-flash-lite-image';
  const fallback: ImageGenModel =
    primary === 'gemini-nano-banana-2.1' ? 'gemini-3.1-flash-lite-image' : 'gemini-nano-banana-2.1';

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (params.references && params.references.length > 0) {
    for (const ref of params.references.slice(0, 4)) {
      parts.push({ text: `VISUAL REFERENCE — ${ref.label} (keep this exact design, colors, face, outfit, and style consistent):` });
      parts.push({
        inlineData: {
          mimeType: ref.mimeType,
          data: ref.base64,
        },
      });
    }
  }
  parts.push({ text: params.prompt });

  const order: ImageGenModel[] = [primary, fallback];
  let lastError: unknown;
  let lastModel: string = primary;

  for (const model of order) {
    lastModel = model;
    for (let retry = 0; retry < 2; retry++) {
      if (retry > 0) await sleepMs(600);
      try {
        const imageConfig: Record<string, string> = {
          aspectRatio: params.aspectRatio,
        };
        if (model === 'gemini-nano-banana-2.1') {
          imageConfig.imageSize = params.imageQuality || '1K';
        }

        const response = await ai.models.generateContent({
          model,
          contents: { parts },
          config: {
            imageConfig,
          },
        });

        for (const part of response.candidates?.[0]?.content?.parts ?? []) {
          if (part.inlineData?.data) {
            const mimeType = part.inlineData.mimeType || 'image/png';
            const ext = mimeType.includes('jpeg') || mimeType.includes('jpg')
              ? 'jpg'
              : mimeType.includes('webp')
                ? 'webp'
                : 'png';
            const buffer = Buffer.from(part.inlineData.data, 'base64');
            return {
              buffer,
              mimeType,
              ext,
              modelUsed: model,
              estimatedCostUsd: model === 'gemini-nano-banana-2.1' ? 0.045 : 0.02,
            };
          }
        }
        throw new Error(`Image model ${model} returned no image data.`);
      } catch (err) {
        lastError = err;
        if (isQuotaError(err)) break;
        if (!isTransientGeminiError(err)) break;
      }
    }
  }

  // Automatic failover to OpenRouter image model if enabled & key present
  if (studio.autoFallbackToOpenRouter && isProviderConfigured('openrouter')) {
    const orImgModel =
      studio.taskRouting.image.provider === 'openrouter' && studio.taskRouting.image.model
        ? studio.taskRouting.image.model
        : 'google/gemini-2.5-flash-image';
    return callExternalImageProvider({
      provider: 'openrouter',
      model: orImgModel,
      prompt: params.prompt,
      aspectRatio: params.aspectRatio,
      references: params.references,
    });
  }

  throw new Error(formatReadableGeminiError(lastError, lastModel));
}

export async function generateCharacterRasterPortrait(params: {
  config: ProjectConfig;
  character: CharacterProfile;
  referenceImage?: MultimodalImageRef;
  promptOverride?: string;
}): Promise<{ buffer: Buffer; ext: string; modelUsed: string; imagePrompt: string; estimatedCostUsd: number }> {
  const artStyle = params.character.artStyle || params.config.characterArtStyle || 'cartoon-3d-pixar';
  const resolved = resolveProjectDirection(params.config, artStyle);
  const { style } = resolved;
  const styleLabel = effectiveVisualPromptLabel(resolved);
  const separationRule = effectiveVisualSeparationRule(resolved);
  const antiStickman = effectiveAntiStickmanDirective(resolved);

  // Sanitize any legacy "stickman" phrasing when rendering a full 2D/2.5D/3D style!
  const cleanVisualSig = sanitizeNonStickmanText(params.character.visualSignature, resolved.styleFocused ? 'cartoon-2.5d' : artStyle);
  const cleanAccentProp = sanitizeNonStickmanText(params.character.accentProp, resolved.styleFocused ? 'cartoon-2.5d' : artStyle);
  const cleanOverride = params.promptOverride?.trim()
    ? sanitizeNonStickmanText(params.promptOverride.trim(), resolved.styleFocused ? 'cartoon-2.5d' : artStyle)
    : undefined;

  const imagePrompt = cleanOverride
    ? `${styleLabel}. ${cleanOverride}. ${CHARACTER_TURNAROUND_FRAMING}, zero text or labels.`
    : `${styleLabel}. Full-bodied character design of "${params.character.name}" (${params.character.role}). Visual design: ${cleanVisualSig}. Wearing or holding signature prop: ${cleanAccentProp}. Color harmony inspired by ${style.name} (accent ${params.config.palette.accent}). ${CHARACTER_TURNAROUND_FRAMING}, studio lighting, zero text or labels.`;

  const res = await generateStudioRasterImage({
    preferredModel: params.config.imageModel,
    aspectRatio: '1:1',
    imageQuality: params.config.imageQuality,
    prompt: [
      `CHARACTER IDENTITY & FRAMING: ${imagePrompt}`,
      `GLOBAL RENDERING: ${resolved.globalRendering}`,
      resolved.characterDesignModifiers ? `CHARACTER DESIGN MODIFIERS: ${resolved.characterDesignModifiers}` : '',
      `WORLD PALETTE HARMONY: ${style.code} ${style.name} (accent ${params.config.palette.accent}). ${resolved.combinationNote}`,
      separationRule,
      antiStickman,
      `AVOID: ${resolved.avoidConstraints}`,
      `STRICT RULES: ${SHARED_PRESET_INSTRUCTIONS} Render cleanly as a ${CHARACTER_TURNAROUND_FRAMING} strictly in "${styleLabel}". Do NOT add text, letters, dimension labels, reference-sheet borders, UI boxes, or watermarks.`,
    ]
      .filter(Boolean)
      .join('\n\n'),
    references: params.referenceImage ? [params.referenceImage] : undefined,
  });

  return {
    buffer: res.buffer,
    ext: res.ext,
    modelUsed: res.modelUsed,
    imagePrompt,
    estimatedCostUsd: res.estimatedCostUsd,
  };
}

export async function analyzeUploadedCharacterImage(params: {
  config: ProjectConfig;
  character: CharacterProfile;
  uploadedImage: { mimeType: string; base64: string };
}): Promise<{
  visualSignature: string;
  accentProp: string;
  detectedArtStyle: CharacterArtStyle;
  imagePrompt: string;
  summary: string;
  modelUsed: string;
  estimatedCostUsd: number;
}> {
  const ai = getOptionalClient();
  const validStyleIds = CHARACTER_ART_STYLES.map((s) => s.id);
  const styleCatalogList = CHARACTER_ART_STYLES.map(
    (s) => `- "${s.id}" (${s.label}): ${s.description} Visual cues: ${s.visualTreatment}`
  ).join('\n');

  const prompt = `You are a Vision Character Art Director inspecting a user-uploaded custom character reference image.
The user uploaded this image for cast slot "${params.character.name}" (${params.character.role}), replacing any older auto-generated character appearance.

CRITICAL TASK:
Look ONLY at the actual uploaded image pixels — IGNORE the old character description ("${params.character.visualSignature}") if the uploaded image depicts a different character, species, outfit, color palette, or art style!
Extract accurate, concrete character design details from the uploaded image so Smart Prop Scout, Side Prop Forge, and Storyboard Scene Generation stay 100% faithful to this uploaded character:

1. "visualSignature": 1-2 rich, specific sentences describing EXACTLY what is visible in the uploaded image (character species/body build/age feel, head & hair/ears/hat, eye style & expression, exact outfit/colors/materials, distinctive visual markers).
2. "accentProp": The most recognizable prop, accessory, garment detail, or held item visible on or with this character (or a short fitting signature accessory if none is held).
3. "detectedArtStyle": Choose the single closest style ID from this exact list:
${styleCatalogList}
4. "imagePrompt": A clean 40-75 word reusable image generation prompt accurately describing this exact uploaded character in its detected art style, ending with "${CHARACTER_TURNAROUND_FRAMING}, no text".
5. "summary": A concise 1-sentence confirmation of what you recognized (e.g., "Synced character traits from your uploaded 3D claymation fox wearing a teal scarf and goggles.").`;

  const { text, modelUsed } = await callDirectorWithFallback(
    ai,
    params.config.directorModel,
    'low',
    {
      parts: [
        {
          inlineData: {
            mimeType: params.uploadedImage.mimeType,
            data: params.uploadedImage.base64,
          },
        },
        { text: prompt },
      ],
    },
    {
      type: Type.OBJECT,
      properties: {
        visualSignature: { type: Type.STRING },
        accentProp: { type: Type.STRING },
        detectedArtStyle: { type: Type.STRING, enum: validStyleIds },
        imagePrompt: { type: Type.STRING },
        summary: { type: Type.STRING },
      },
      required: ['visualSignature', 'accentProp', 'detectedArtStyle', 'imagePrompt', 'summary'],
    }
  );

  const parsed = JSON.parse(text || '{}') as Partial<{
    visualSignature: string;
    accentProp: string;
    detectedArtStyle: string;
    imagePrompt: string;
    summary: string;
  }>;

  const detectedArtStyle: CharacterArtStyle = validStyleIds.includes(
    parsed.detectedArtStyle as CharacterArtStyle
  )
    ? (parsed.detectedArtStyle as CharacterArtStyle)
    : params.character.artStyle || params.config.characterArtStyle || 'cartoon-3d-pixar';

  const visualSignature =
    parsed.visualSignature?.trim() || params.character.visualSignature;
  const accentProp =
    parsed.accentProp?.trim() || params.character.accentProp || 'Signature accessory';
  const imagePrompt =
    parsed.imagePrompt?.trim() ||
    `${characterArtStyleImagePromptLabel(detectedArtStyle)}, ${params.character.name}, ${visualSignature}, ${CHARACTER_TURNAROUND_FRAMING}, no text`;
  const summary =
    parsed.summary?.trim() ||
    `Analyzed uploaded artwork and updated ${params.character.name}'s visual traits for Prop Scout & Storyboard.`;

  return {
    visualSignature,
    accentProp,
    detectedArtStyle,
    imagePrompt,
    summary,
    modelUsed,
    estimatedCostUsd: 0.003,
  };
}

export async function generatePropRasterImage(params: {
  config: ProjectConfig;
  prop: PropAsset;
  referenceImage?: MultimodalImageRef;
  styleReferences?: MultimodalImageRef[];
}): Promise<{ buffer: Buffer; ext: string; modelUsed: string; imagePrompt: string; estimatedCostUsd: number }> {
  const artStyle = params.prop.artStyle || params.config.characterArtStyle || 'cartoon-3d-pixar';
  const resolved = resolveProjectDirection(params.config, artStyle);
  const { style } = resolved;
  const styleLabel = effectiveVisualPromptLabel(resolved);
  const separationRule = effectiveVisualSeparationRule(resolved);

  const imagePrompt =
    params.prop.imagePrompt?.trim() ||
    `${styleLabel}. Isolated single animation side-prop asset: "${params.prop.name}" (${params.prop.category}). ${params.prop.description}. Matches ${style.name} palette (accent ${params.config.palette.accent}). Centered studio asset view on clean solid matte neutral surface, crisp silhouette, high visual appeal, no text or watermarks.`;

  const refs: MultimodalImageRef[] = [];
  if (params.referenceImage) refs.push(params.referenceImage);
  if (params.styleReferences?.length) {
    for (const sr of params.styleReferences.slice(0, 2)) {
      refs.push(sr);
    }
  }

  const res = await generateStudioRasterImage({
    preferredModel: params.config.imageModel,
    aspectRatio: '1:1',
    imageQuality: params.config.imageQuality,
    prompt: [
      `PROP ASSET BRIEF: ${imagePrompt}`,
      `GLOBAL RENDERING: ${resolved.globalRendering}`,
      `WORLD PALETTE & TREATMENT: ${style.code} ${style.name} — ${resolved.resolvedVisualDirection}`,
      separationRule,
      params.styleReferences?.length
        ? 'WORLD & STYLE CONSISTENCY: Match the exact rendering material, texture quality, lighting, and color harmony of the attached reference image(s), while rendering ONLY the isolated prop object itself (do NOT draw the character).'
        : '',
      `AVOID: ${resolved.avoidConstraints}`,
      `STRICT RULES: ${SHARED_PRESET_INSTRUCTIONS} Render one clean hero prop object centered with generous margin, zero text labels, borders, or watermarks.`,
    ]
      .filter(Boolean)
      .join('\n\n'),
    references: refs.length > 0 ? refs : undefined,
  });

  return {
    buffer: res.buffer,
    ext: res.ext,
    modelUsed: res.modelUsed,
    imagePrompt,
    estimatedCostUsd: res.estimatedCostUsd,
  };
}

export async function generateSceneRasterImage(params: {
  config: ProjectConfig;
  scene: StoryScene;
  characters: CharacterProfile[];
  props: PropAsset[];
  references: MultimodalImageRef[];
  customNote?: string;
}): Promise<{ buffer: Buffer; ext: string; modelUsed: string; imagePrompt: string; estimatedCostUsd: number }> {
  const isStyleFocused = getMediaDirectionMode(params.config) === 'style-focused';
  const sceneCast = params.scene.castIds?.length
    ? params.characters.filter((c) => params.scene.castIds?.includes(c.id))
    : isStyleFocused
      ? []
      : params.characters.filter((c) => c.isMainCharacter);
  const activeCast = sceneCast.length ? sceneCast : isStyleFocused ? [] : params.characters.slice(0, 2);
  const effectiveArtStyle: CharacterArtStyle =
    activeCast[0]?.artStyle || params.config.characterArtStyle || 'cartoon-3d-pixar';
  const resolved = resolveProjectDirection(params.config, effectiveArtStyle);
  const { style } = resolved;
  const styleLabel = effectiveVisualPromptLabel(resolved);
  const separationRule = effectiveVisualSeparationRule(resolved);

  const sceneProps = params.scene.propIds?.length
    ? params.props.filter((p) => params.scene.propIds?.includes(p.id))
    : params.props.filter((p) => p.actNumbers?.includes(params.scene.actNumber));

  const castBlock = activeCast
    .map((c) => `${c.name} (${c.visualSignature}, signature prop: ${c.accentProp})`)
    .join('; ');
  const propBlock = sceneProps
    .map((p) => {
      const stateInfo = p.states?.length ? ` [states: ${p.states.join(' -> ')}]` : '';
      const roleInfo = p.storyRole ? ` (${p.storyRole})` : '';
      return `${p.name}${roleInfo}: ${p.description}${stateInfo}`;
    })
    .join('; ');

  const shotFramingCue =
    params.scene.shotFunction === 'detail-insert'
      ? 'SHOT GRAMMAR FRAMING: Tight detail insert / macro close-up focusing sharply on the clue, prop state, or mechanism.'
      : params.scene.shotFunction === 'reaction'
        ? 'SHOT GRAMMAR FRAMING: Expressive medium close-up highlighting facial acting and emotional reaction.'
        : params.scene.shotFunction === 'scale-reveal'
          ? 'SHOT GRAMMAR FRAMING: Dramatic sweeping wide scale-reveal establishing the larger consequence.'
          : params.scene.shotFunction === 'comparison'
            ? 'SHOT GRAMMAR FRAMING: Clear balanced visual comparison composition contrasting two states or sides.'
            : params.scene.shotFunction === 'process-diagram'
              ? 'SHOT GRAMMAR FRAMING: Clean visual cause-and-effect staging showing how parts connect or transform.'
              : params.scene.stageStyle === 'lateral-story-scroll'
                ? 'SHOT GRAMMAR FRAMING: Wide continuous lateral panorama staging designed to glide smoothly sideways across the story beat.'
                : '';

  const isTimelineScroll = params.config.productionMode === 'timeline-scroll-strip';
  const timelineBranch = params.config.timelineScroll?.branch || 'transition';
  const effectiveImageAspectRatio: '16:9' | '9:16' | '3:4' = isTimelineScroll
    ? params.config.aspectRatio === '9:16'
      ? '9:16'
      : '3:4'
    : params.config.aspectRatio;

  const deliveryCanvasRule = isTimelineScroll
    ? `TIMELINE SLIDE VERTICAL PORTRAIT PANEL (${effectiveImageAspectRatio} FULL-BLEED — CRITICAL): Although the final YouTube video is ${params.config.aspectRatio}, THIS individual card occupies a tall vertical ${effectiveImageAspectRatio} portrait column inside a 3-column horizontal scrolling strip! Compose a FULL-BLEED vertical ${effectiveImageAspectRatio} portrait illustration filling 100% of the frame edge-to-edge with the full character framed comfortably inside the vertical column (zero cropped head/limbs, ZERO white bars/margins, ZERO frames/borders, ZERO text/banners/day numbers inside the image).${
        timelineBranch === 'transition'
          ? ' TRANSITION MODE: Keep the EXACT same character, camera distance, angle, and spot from the attached Day 1 & Previous Day references — visibly depict the cumulative physical, mental, or environmental transformation/deterioration for this milestone.'
          : ' STORY MODE: Keep the exact same character identity & style consistent with Day 1 & Previous Day while progressing the story scene naturally.'
      }`
    : params.config.aspectRatio === '9:16'
      ? 'DELIVERY CANVAS 9:16 VERTICAL: Fill the entire tall 9:16 portrait frame edge-to-edge with vertically composed staging (foreground, hero subject, tall vertical environment). NEVER render a tiny horizontal strip with empty space above/below.'
      : 'DELIVERY CANVAS 16:9 WIDESCREEN: Fill the entire 16:9 widescreen frame edge-to-edge with cinematic horizontal depth.';

  const basePrompt =
    params.scene.imagePrompt?.trim() ||
    `${styleLabel}. Cinematic ${effectiveImageAspectRatio} animation frame for "${params.scene.title}" (Act ${params.scene.actNumber}).${castBlock ? ` Active character(s): ${castBlock}.` : ''} Scene action: ${params.scene.visualDescription}. Visual gag/metaphor: ${params.scene.visualMetaphor}.${propBlock ? ` Featured side props: ${propBlock}.` : ''} Visual direction: ${style.name} (${resolved.resolvedVisualDirection}), accent color ${params.config.palette.accent}.`;

  // Structured Prompt Assembly following style-and-character-preset-reference.md
  const fullPrompt = [
    `SCENE BRIEF (${effectiveImageAspectRatio}, Act ${params.scene.actNumber} — "${params.scene.title}"):\n${basePrompt}`,
    isTimelineScroll ? '' : shotFramingCue,
    deliveryCanvasRule,
    params.scene.beatState
      ? `VISUAL BEAT TARGET: Show "${params.scene.beatState.visualChange || params.scene.beatState.endVisual}" so the viewer immediately grasps "${params.scene.beatState.viewerLearns}".`
      : '',
    params.customNote ? `DIRECTOR REVISION NOTE:\n${params.customNote}` : '',
    castBlock
      ? resolved.styleFocused
        ? `STORY CHARACTER CONTINUITY (RENDERED NATIVELY IN ${style.code} ${style.name}):\nKeep identity and wardrobe continuity for ${castBlock}, rendered 100% natively inside "${style.name}" lighting, brushwork, and world atmosphere — never let character art override the world's visual style.`
        : `CHARACTER IDENTITY (STRICT CONTINUITY):\nPreserve exact identity, age, facial landmarks, proportions, outfit, and recurring props from the attached reference image(s) and description: ${castBlock}.`
      : '',
    propBlock ? `MANDATORY SIDE PROPS IN FRAME (CLEAR HAND-OBJECT INTERACTION & STATE CONTINUITY):\n${propBlock}.` : '',
    resolved.promptBlock,
    separationRule,
    `COMPOSITION & DELIVERY RULES: Keep the bottom 18% of the frame uncluttered for application-composed captions. Do NOT render subtitles, titles, speech bubbles, reference-sheet borders, UI labels, or watermarks in the artwork.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const res = await generateStudioRasterImage({
    preferredModel: params.config.imageModel,
    aspectRatio: effectiveImageAspectRatio,
    imageQuality: params.config.imageQuality,
    prompt: fullPrompt,
    references: params.references,
  });

  return {
    buffer: res.buffer,
    ext: res.ext,
    modelUsed: res.modelUsed,
    imagePrompt: basePrompt,
    estimatedCostUsd: res.estimatedCostUsd,
  };
}

// =============================================================================
// AGENTIC SMART PROP SCOUT (Script Acts + Storyboard + Active Main Cast + Cast Visual Refs -> Prop Blueprints)
// =============================================================================
export async function scoutSmartPropsFromStory(
  project: StudioProject,
  castReferences: MultimodalImageRef[] = []
): Promise<{ blueprints: PropBlueprint[]; modelUsed: string; estimatedCostUsd: number }> {
  const ai = getOptionalClient();
  const cfg = project.config;
  const activeCast = project.characters.filter((c) => c.isMainCharacter);
  const castForPrompt = activeCast.length > 0 ? activeCast : project.characters;
  const effectiveArtStyle: CharacterArtStyle =
    castForPrompt[0]?.artStyle || cfg.characterArtStyle || 'cartoon-3d-pixar';
  const resolved = resolveProjectDirection(cfg, effectiveArtStyle);
  const { style, artPreset } = resolved;
  const styleLabel = effectiveVisualPromptLabel(resolved);
  const separationRule = effectiveVisualSeparationRule(resolved);

  const castSummary = castForPrompt.length
    ? castForPrompt
        .map(
          (c) =>
            `- [id:${c.id}] ${c.name} (${c.role}${c.isMainCharacter ? ' · ACTIVE MAIN LEAD' : ''}${resolved.styleFocused ? '' : `, artStyle: ${c.artStyle || effectiveArtStyle}`}): ${c.visualSignature}; current signature prop: ${c.accentProp}`
        )
        .join('\n')
    : `- ${cfg.recurringCharacterName}: ${cfg.recurringCharacterTrait}`;

  const actsSummary = project.script?.acts?.length
    ? project.script.acts
        .map(
          (a) =>
            `ACT ${a.actNumber} — "${a.title}": ${a.beatSummary}\nSpoken narration: ${a.narrationText}`
        )
        .join('\n\n')
    : `Topic premise: ${cfg.topicPrompt || project.title}`;

  const existingScenesSummary = project.scenes.length
    ? project.scenes
        .map(
          (s) =>
            `Shot ${s.index} (Act ${s.actNumber}) "${s.title}": ${s.visualDescription} | Metaphor: ${s.visualMetaphor}`
        )
        .join('\n')
    : 'No storyboard shots generated yet — design props that will elevate upcoming storyboard acts.';

  const existingPropNames = (project.props || []).map((p) => p.name).join(', ') || 'None';

  const prompt = `You are an Agentic Production Designer & Prop Master inside an animated YouTube video studio.
Analyze the episode's Script Acts, existing Storyboard Shots, Active Main Cast details${castReferences.length > 0 ? ', AND the attached visual reference image(s) of the Active Main Cast' : ''} to propose 4 to 6 high-impact, story-specific Side Prop Assets with clear story roles, evolving states, and physical interactions.

PROJECT:
- Title: ${project.title}
- Channel / Niche: ${cfg.channelName} (${cfg.nicheCategory})
- Tone: ${cfg.toneStyle}
- Visual Direction: ${resolved.styleFocused ? `STYLE-FOCUSED ${style.code} ${style.name} (${styleLabel})` : `${style.code} ${style.name} · Target Character & Scene Art Style: ${artPreset.label} (${styleLabel})`}
- Existing Props (do NOT duplicate these): ${existingPropNames}

RESOLVED VISUAL & RENDERING DIRECTION:
${resolved.promptBlock}
- ${separationRule}

ACTIVE MAIN CAST (LINK PROPS TO THEIR IDs WHERE THEY USE OR INTERACT WITH THEM):
${castSummary}
${
  castReferences.length > 0
    ? `\nATTACHED CHARACTER REFERENCE ARTWORK (${castReferences.length} image(s)):
Carefully inspect the uploaded/rendered character reference image(s) above! Match every scouted prop's rendering material, shading/texture, scale, color harmony, and visual aesthetic directly to the character actually shown in the reference image(s) — NOT a generic stickman or outdated description.`
    : ''
}

SCRIPT BY ACT:
${actsSummary}

EXISTING STORYBOARD SHOTS:
${existingScenesSummary}

REQUIREMENTS:
- Propose 4–6 concrete, visually iconic HERO or STORY props directly extracted from the story beats (focus on props that DO something, transform, or serve as clues/tools/payoffs rather than static decorative background clutter).
- For EACH prop, return:
  - name: crisp iconic prop title
  - category: one of "Handheld Prop", "Desk / Room Object", "Visual Metaphor Icon", "Sign / Screen / UI", "Vehicle / Creature"
  - storyRole: one of "hero-prop", "evidence", "obstacle", "tool", "payoff", "background"
  - description: 1 concise sentence describing fixed visual features, scale relative to character, and material finish matching the active cast
  - states: array of 2–4 evolving visual states across the story (e.g., ["empty", "overloaded", "damaged", "modified into shelter"])
  - interactions: array of 2–4 physical actions characters perform with it (e.g., ["push", "inspect", "stack", "unlock"])
  - continuityNote: 1 crisp sentence specifying what visual trait/damage persists across later shots
  - actNumbers: array of exact Act integers (e.g., [1], [2], [1, 3]) where this prop appears
  - linkedCastIds: array of exact character IDs from the Active Main Cast above who hold or interact with it (use [] only if purely environmental)
  - sceneRelevance: 1 crisp sentence explaining WHY this prop advances that Act's story progression
  - imagePrompt: standalone copyable prompt (35-65 words) to generate this isolated prop asset in "${styleLabel}" style matching the active cast's colors/materials on a clean neutral studio surface, no watermarks.`;

  const multimodalContents =
    castReferences.length > 0
      ? {
          parts: [
            ...castReferences.slice(0, 3).flatMap((ref) => [
              { text: `ACTIVE CAST VISUAL REFERENCE — ${ref.label}:` },
              {
                inlineData: {
                  mimeType: ref.mimeType,
                  data: ref.base64,
                },
              },
            ]),
            { text: prompt },
          ],
        }
      : prompt;

  const extractPropBlueprintList = (node: unknown, depth = 0): Record<string, unknown>[] => {
    if (!node || depth > 3) return [];
    if (Array.isArray(node)) {
      const items = node.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
      if (items.length > 0 && items.some((x) => 'name' in x || 'title' in x || 'imagePrompt' in x || 'description' in x)) {
        return items;
      }
      return [];
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      const preferredKeys = [
        'blueprints',
        'props',
        'propBlueprints',
        'prop_blueprints',
        'sideProps',
        'side_props',
        'suggestions',
        'items',
        'assets',
      ];
      for (const key of preferredKeys) {
        if (Array.isArray(obj[key]) && (obj[key] as unknown[]).length > 0) {
          const found = extractPropBlueprintList(obj[key], depth + 1);
          if (found.length > 0) return found;
        }
      }
      for (const val of Object.values(obj)) {
        const found = extractPropBlueprintList(val, depth + 1);
        if (found.length > 0) return found;
      }
    }
    return [];
  };

  const propBlueprintSchema = {
    type: Type.OBJECT,
    properties: {
      blueprints: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            category: { type: Type.STRING },
            storyRole: {
              type: Type.STRING,
              enum: ['hero-prop', 'evidence', 'obstacle', 'tool', 'payoff', 'background'],
            },
            description: { type: Type.STRING },
            states: { type: Type.ARRAY, items: { type: Type.STRING } },
            interactions: { type: Type.ARRAY, items: { type: Type.STRING } },
            continuityNote: { type: Type.STRING },
            actNumbers: { type: Type.ARRAY, items: { type: Type.INTEGER } },
            linkedCastIds: { type: Type.ARRAY, items: { type: Type.STRING } },
            sceneRelevance: { type: Type.STRING },
            imagePrompt: { type: Type.STRING },
          },
          required: [
            'name',
            'category',
            'storyRole',
            'description',
            'states',
            'interactions',
            'continuityNote',
            'actNumbers',
            'linkedCastIds',
            'sceneRelevance',
            'imagePrompt',
          ],
        },
      },
    },
    required: ['blueprints'],
  };

  let { text, modelUsed } = await callDirectorWithFallback(
    ai,
    cfg.directorModel,
    'low',
    multimodalContents,
    propBlueprintSchema
  );

  let rawList: Record<string, unknown>[] = [];
  try {
    rawList = extractPropBlueprintList(JSON.parse(text || '{}'));
  } catch {
    rawList = [];
  }

  // If multimodal pass returned 0 blueprints (e.g. a model's vision route skipped JSON), retry cleanly text-only
  if (rawList.length === 0) {
    console.warn(`[Smart Prop Scout] First pass (${modelUsed}) returned 0 blueprints; retrying text-only.`);
    const retry = await callDirectorWithFallback(
      ai,
      cfg.directorModel,
      'low',
      `${prompt}\n\nIMPORTANT: You MUST return a JSON object with a non-empty "blueprints" array containing 4 to 6 story props.`,
      propBlueprintSchema
    );
    text = retry.text;
    modelUsed = retry.modelUsed;
    try {
      rawList = extractPropBlueprintList(JSON.parse(text || '{}'));
    } catch {
      rawList = [];
    }
  }

  if (rawList.length === 0) {
    throw new Error(
      `Model ${modelUsed} did not return any prop blueprints for this script. Try clicking "Scout Props from Script & Cast" again or switching your Story Director model in Settings.`
    );
  }
  const validCastIds = new Set(project.characters.map((c) => c.id));
  const maxAct = Math.max(1, project.script?.acts?.length || 3);

  const blueprints: PropBlueprint[] = rawList.map((b: Record<string, unknown>) => {
    const acts = Array.isArray(b.actNumbers)
      ? Array.from(
          new Set(
            b.actNumbers
              .map((n) => Math.max(1, Math.min(maxAct, Math.round(Number(n) || 1))))
          )
        ).sort((a, z) => a - z)
      : [1];
    const castIds = Array.isArray(b.linkedCastIds)
      ? b.linkedCastIds.map(String).filter((id) => validCastIds.has(id))
      : [];

    return {
      id: `bp_${crypto.randomBytes(4).toString('hex')}`,
      name: String(b.name || 'Story Prop'),
      category: String(b.category || 'Handheld Prop'),
      storyRole: (b.storyRole as PropStoryRole) || 'hero-prop',
      description: String(b.description || ''),
      states: Array.isArray(b.states) ? b.states.map(String).filter(Boolean).slice(0, 5) : [],
      interactions: Array.isArray(b.interactions)
        ? b.interactions.map(String).filter(Boolean).slice(0, 5)
        : [],
      continuityNote: b.continuityNote ? String(b.continuityNote) : undefined,
      artStyle: effectiveArtStyle,
      actNumbers: acts.length ? acts : [1],
      linkedCastIds: castIds,
      sceneRelevance: String(b.sceneRelevance || ''),
      imagePrompt: String(b.imagePrompt || ''),
      selected: true,
    };
  });

  return {
    blueprints,
    modelUsed,
    estimatedCostUsd: modelUsed === 'gemini-4-hydrogen' ? 0.006 : 0.002,
  };
}

/**
 * AI Director Beat Expansion: replaces naive identical-crop splitting by directing
 * genuinely distinct visual beats (different shotFunction, stageStyle, beatState, and
 * standalone imagePrompt) for any scene exceeding thresholdSec.
 * Falls back cleanly to splitLongScenesIntoBeats() if AI call fails or is unavailable.
 */
export async function expandLongScenesWithDirector(
  project: StudioProject,
  thresholdSec = 7.5
): Promise<{ scenes: StoryScene[]; splitCount: number; usedAiDirector: boolean; estimatedCostUsd: number }> {
  const cfg = project.config;
  const prodMode = getProductionModeById(cfg.productionMode);
  const longIndices: number[] = [];
  project.scenes.forEach((sc, idx) => {
    const effDur = sc.audioDurationSec ?? sc.durationSec;
    const words = (sc.narration || '').trim().split(/\s+/).filter(Boolean).length;
    if (effDur > thresholdSec && words >= 10) {
      longIndices.push(idx);
    }
  });

  if (longIndices.length === 0) {
    return { scenes: project.scenes, splitCount: 0, usedAiDirector: false, estimatedCostUsd: 0 };
  }

  const ai = getOptionalClient();
  const effectiveArtStyle: CharacterArtStyle =
    project.characters.find((c) => c.isMainCharacter)?.artStyle ||
    cfg.characterArtStyle ||
    'cartoon-3d-pixar';
  const resolved = resolveProjectDirection(cfg, effectiveArtStyle);
  const styleKey = computeVisualStyleKey(cfg);
  const isPortrait = cfg.aspectRatio === '9:16';
  const width = isPortrait ? 720 : 1280;
  const height = isPortrait ? 1280 : 720;

  const shotFunctionIds = SHOT_FUNCTION_OPTIONS.map((o) => o.id);
  const stageStyleIds = STAGE_MOTION_STYLE_OPTIONS.map((o) => o.id);

  // Process up to 6 long scenes via AI Director in one structured call for speed & reliability
  const targetIndices = longIndices.slice(0, 6);
  const scenesToExpandSummary = targetIndices
    .map((idx) => {
      const s = project.scenes[idx];
      const dur = s.audioDurationSec ?? s.durationSec;
      const desiredBeats = Math.min(5, Math.max(2, Math.round(dur / 4.4)));
      return `SCENE_ID: "${s.id}" | Title: "${s.title}" | Act ${s.actNumber} | Duration: ${dur.toFixed(1)}s -> Split into ${desiredBeats} distinct visual beats\nFull Narration: "${s.narration}"\nCurrent Visual: ${s.visualDescription}`;
    })
    .join('\n\n');

  const prompt = `You are a Film Editor & Visual Director upgrading stagnant long shots into dynamic, multi-beat visual progression!
Instead of repeating the same image with different zoom crops, split each long scene below into distinct visual beats with DIFFERENT shot functions (e.g., establishing -> detail-insert -> action -> reaction -> process-diagram -> scale-reveal) and DIFFERENT stage presentation styles (${prodMode.preferredStageStyles.join(', ')}).

PRODUCTION MODE: ${prodMode.label} — ${prodMode.directorRules}
ASPECT RATIO: ${cfg.aspectRatio} (${isPortrait ? 'compose full-bleed 9:16 vertical phone frames' : 'compose 16:9 widescreen frames'})
${resolved.promptBlock}

LONG SCENES TO EXPAND:
${scenesToExpandSummary}

RULES:
- Preserve 100% of each scene's spoken narration across its beats in exact order without dropping words.
- Beat 1 can keep or refine the opening visual; Beats 2..N MUST depict genuinely NEW camera angles, close-up inserts, reactions, diagrams, or scale reveals (NEVER identical copies of Beat 1!).
- Give every beat a crisp standalone "imagePrompt" (65-110 words) ready for image generation, plus "shotFunction", "stageStyle", "beatStartVisual", "beatVisualChange", "beatEndVisual", "beatViewerLearns", "cameraMotion", "transition", "sfxCue", and proportional "durationSec".`;

  try {
    const { text } = await callDirectorWithFallback(
      ai,
      cfg.directorModel,
      'low',
      prompt,
      {
        type: Type.OBJECT,
        properties: {
          expansions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sourceSceneId: { type: Type.STRING },
                beats: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      narration: { type: Type.STRING },
                      captionText: { type: Type.STRING },
                      highlightWord: { type: Type.STRING },
                      shotFunction: { type: Type.STRING, enum: shotFunctionIds },
                      stageStyle: { type: Type.STRING, enum: stageStyleIds },
                      beatStartVisual: { type: Type.STRING },
                      beatVisualChange: { type: Type.STRING },
                      beatEndVisual: { type: Type.STRING },
                      beatViewerLearns: { type: Type.STRING },
                      visualDescription: { type: Type.STRING },
                      imagePrompt: { type: Type.STRING },
                      modeAVideoPrompt: { type: Type.STRING },
                      cameraMotion: {
                        type: Type.STRING,
                        enum: [
                          'static',
                          'zoom-in',
                          'zoom-out',
                          'pan-left',
                          'pan-right',
                          'shake',
                          'drift-ken-burns',
                          'dolly-push',
                          'handheld-breathe',
                          'whip-zoom',
                        ],
                      },
                      transition: {
                        type: Type.STRING,
                        enum: ['cut', 'fade', 'flash', 'dip-black', 'whip-pan', 'zoom-burst'],
                      },
                      sfxCue: {
                        type: Type.STRING,
                        enum: ['none', 'pop', 'tap', 'paper', 'whoosh', 'chime', 'thud', 'glitch', 'tension-hit'],
                      },
                      durationSec: { type: Type.NUMBER },
                    },
                    required: [
                      'title',
                      'narration',
                      'captionText',
                      'shotFunction',
                      'stageStyle',
                      'visualDescription',
                      'imagePrompt',
                      'cameraMotion',
                      'transition',
                      'sfxCue',
                      'durationSec',
                    ],
                  },
                },
              },
              required: ['sourceSceneId', 'beats'],
            },
          },
        },
        required: ['expansions'],
      }
    );

    const parsed = JSON.parse(text || '{}') as {
      expansions?: Array<{ sourceSceneId: string; beats: Array<Record<string, unknown>> }>;
    };
    const expansionMap = new Map<string, Array<Record<string, unknown>>>();
    for (const exp of parsed.expansions || []) {
      if (exp?.sourceSceneId && Array.isArray(exp.beats) && exp.beats.length >= 2) {
        expansionMap.set(exp.sourceSceneId, exp.beats);
      }
    }

    if (expansionMap.size === 0) {
      const fb = splitLongScenesIntoBeats(project.scenes, thresholdSec, cfg.productionMode);
      return { ...fb, usedAiDirector: false, estimatedCostUsd: 0 };
    }

    const now = new Date().toISOString();
    const out: StoryScene[] = [];
    let splitCount = 0;

    for (const scene of project.scenes) {
      const beats = expansionMap.get(scene.id);
      if (!beats) {
        // Any remaining long scenes beyond the first 6 fall back cleanly
        const effDur = scene.audioDurationSec ?? scene.durationSec;
        if (effDur > thresholdSec) {
          const fb = splitLongScenesIntoBeats([scene], thresholdSec, cfg.productionMode);
          out.push(...fb.scenes);
          splitCount += fb.splitCount;
        } else {
          out.push(scene);
        }
        continue;
      }

      splitCount++;
      beats.forEach((b, bIdx) => {
        const shotFn = shotFunctionIds.includes(String(b.shotFunction) as ShotFunction)
          ? (String(b.shotFunction) as ShotFunction)
          : 'action';
        const stStyle = stageStyleIds.includes(String(b.stageStyle) as StageMotionStyle)
          ? (String(b.stageStyle) as StageMotionStyle)
          : prodMode.preferredStageStyles[bIdx % prodMode.preferredStageStyles.length];
        const beatTitle = String(b.title || `${scene.title} (Beat ${bIdx + 1})`);

        out.push({
          ...scene,
          id: bIdx === 0 ? scene.id : `${scene.id}_b${bIdx + 1}_${crypto.randomBytes(2).toString('hex')}`,
          sequenceTitle: scene.sequenceTitle || scene.title,
          title: beatTitle,
          narration: String(b.narration || ''),
          captionText: String(b.captionText || String(b.narration || '').slice(0, 64)),
          highlightWord: b.highlightWord ? String(b.highlightWord) : scene.highlightWord,
          shotFunction: shotFn,
          stageStyle: stStyle,
          beatState: {
            startVisual: String(b.beatStartVisual || '').trim(),
            visualChange: String(b.beatVisualChange || '').trim(),
            endVisual: String(b.beatEndVisual || '').trim(),
            viewerLearns: String(b.beatViewerLearns || '').trim(),
          },
          visualDescription: String(b.visualDescription || scene.visualDescription),
          imagePrompt: String(b.imagePrompt || scene.imagePrompt || ''),
          modeAVideoPrompt: String(b.modeAVideoPrompt || scene.modeAVideoPrompt || ''),
          cameraMotion: (b.cameraMotion as StoryScene['cameraMotion']) || 'zoom-in',
          transition: (b.transition as StoryScene['transition']) || 'cut',
          sfxCue: (b.sfxCue as StoryScene['sfxCue']) || 'none',
          durationSec: Math.max(2.2, Math.min(12, Number(b.durationSec) || 4.5)),
          // Preserve Beat 1's rendered artwork, queue Beats 2..N for fresh unique artwork!
          customImageUrl: bIdx === 0 ? scene.customImageUrl : undefined,
          imageSource: bIdx === 0 ? scene.imageSource : 'svg',
          svgCode:
            bIdx === 0
              ? scene.svgCode
              : buildStoryboardPlaceholderSvg({
                  width,
                  height,
                  config: cfg,
                  shotIndex: out.length + 1,
                  actNumber: scene.actNumber,
                  title: beatTitle,
                  artStyleLabel: `${resolved.artPreset.label} · ${shotFn.toUpperCase()}`,
                }),
          videoUrl: bIdx === 0 ? scene.videoUrl : undefined,
          audioUrl: undefined,
          audioDurationSec: undefined,
          generatedForStyleKey: styleKey,
          artGeneratedAt: now,
        });
      });
    }

    return {
      scenes: out.map((s, idx) => ({ ...s, index: idx + 1 })),
      splitCount,
      usedAiDirector: true,
      estimatedCostUsd: 0.008,
    };
  } catch (err) {
    console.warn('[AI Beat Expansion Fallback]', err instanceof Error ? err.message : err);
    const fb = splitLongScenesIntoBeats(project.scenes, thresholdSec, cfg.productionMode);
    return { ...fb, usedAiDirector: false, estimatedCostUsd: 0 };
  }
}

export async function generateSceneVoiceover(
  config: ProjectConfig,
  scene: StoryScene
): Promise<{ wavBuffer: Buffer; durationSec: number; voiceUsed: string; estimatedCostUsd: number }> {
  const studio = await getEffectiveStudioSettings();
  const textToSpeak = scene.narration.trim() || scene.captionText.trim() || scene.title;

  const useOpenRouterSpeech =
    (studio.routingMode === 'openrouter-unified' &&
      (studio.taskRouting.tts.provider === 'openrouter' || isProviderConfigured('openrouter'))) ||
    studio.taskRouting.tts.provider === 'openrouter';

  if (useOpenRouterSpeech && isProviderConfigured('openrouter')) {
    const orModel =
      studio.taskRouting.tts.provider === 'openrouter' && studio.taskRouting.tts.model
        ? studio.taskRouting.tts.model
        : 'heygen/heygen-voice-1-turbo';

    const isSecondary =
      config.narrationFormat === 'dual' &&
      Boolean(config.secondarySpeakerName?.trim()) &&
      scene.speaker.trim().toLowerCase() === config.secondarySpeakerName.trim().toLowerCase();

    const projectVoice = isSecondary ? config.secondaryVoice : config.primaryVoice;
    const { voiceId: resolvedVoice, styleTag: resolvedStyleTag } = resolveHeyGenVoiceAndStyle({
      projectVoice,
      projectDeliveryStyle: config.voiceDeliveryStyle,
      projectStyleTag: config.voiceStyleTag,
      studioDefaultVoice:
        studio.taskRouting.tts.provider === 'openrouter' ? studio.taskRouting.tts.voiceId : undefined,
      studioDefaultStyleTag: studio.taskRouting.tts.styleTag,
    });

    const speech = await callOpenRouterSpeech({
      model: orModel,
      text: textToSpeak,
      voiceId: resolvedVoice,
      styleTag: resolvedStyleTag,
      instructions: config.voiceDeliveryStyle,
    });

    if (speech.ext === 'wav' && speech.durationSec) {
      return {
        wavBuffer: speech.audioBuffer,
        durationSec: speech.durationSec,
        voiceUsed: speech.voiceUsed,
        estimatedCostUsd: speech.estimatedCostUsd,
      };
    }

    const converted = await convertAudioBufferTo24kWav(speech.audioBuffer, speech.ext);
    return {
      wavBuffer: converted.wavBuffer,
      durationSec: converted.durationSec,
      voiceUsed: speech.voiceUsed,
      estimatedCostUsd: speech.estimatedCostUsd,
    };
  }

  const wantsDirectExternalTts =
    (studio.taskRouting.tts.provider === 'openai' ||
      studio.taskRouting.tts.provider === 'elevenlabs') &&
    (studio.routingMode === 'custom-mix' || !isProviderConfigured('gemini'));

  if (wantsDirectExternalTts) {
    const targetProvider = studio.taskRouting.tts.provider as 'openai' | 'elevenlabs';
    if (isProviderConfigured(targetProvider) || !isProviderConfigured('gemini')) {
      const extTts = await callExternalTtsProvider({
        provider: targetProvider,
        model:
          targetProvider === 'elevenlabs'
            ? studio.taskRouting.tts.model || 'eleven_multilingual_v2'
            : studio.taskRouting.tts.model || 'gpt-4o-mini-tts',
        text: textToSpeak,
        voiceId: studio.taskRouting.tts.voiceId,
      });
      const converted = await convertAudioBufferTo24kWav(extTts.audioBuffer, extTts.ext);
      return {
        wavBuffer: converted.wavBuffer,
        durationSec: converted.durationSec,
        voiceUsed: extTts.voiceUsed,
        estimatedCostUsd: extTts.estimatedCostUsd,
      };
    }
  }

  const ai = getClient();
  const isSecondary =
    config.narrationFormat === 'dual' &&
    scene.speaker.toLowerCase() === config.secondarySpeakerName.toLowerCase();
  const voiceName = isSecondary ? config.secondaryVoice : config.primaryVoice;

  const response = await ai.models.generateContent({
    model: config.ttsModel,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: textToSpeak,
            speechMetadata: {
              style: config.voiceDeliveryStyle || 'Clear, engaging YouTube storyteller',
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('Gemini TTS returned no audio payload for this scene.');
  }

  const wavBuffer = Buffer.from(base64Audio, 'base64');
  // Gemini 3.8 TTS unary output is a complete 24kHz, mono, 16-bit WAV (44-byte header)
  const pcmBytes = Math.max(0, wavBuffer.length - 44);
  const measuredSec = Number(Math.max(1.5, pcmBytes / (24000 * 2)).toFixed(2));
  const words = textToSpeak.split(/\s+/).filter(Boolean).length;
  const estCost = Number(((words / 1000) * (config.ttsModel === 'gemini-3.8-flash-tts' ? 0.06 : 0.025)).toFixed(4));

  return {
    wavBuffer,
    durationSec: measuredSec,
    voiceUsed: voiceName,
    estimatedCostUsd: estCost,
  };
}

export async function generatePublishingKit(
  title: string,
  config: ProjectConfig,
  script: ScriptDocument | null,
  scenes: StoryScene[],
  characters: CharacterProfile[] = [],
  thumbnailAspectRatio: '16:9' | '9:16' = config.aspectRatio === '9:16' ? '9:16' : '16:9',
  revisionNote?: string,
  previousKit?: PublishingKit | null
): Promise<{
  kit: PublishingKit;
  thumbnailBuffer?: Buffer;
  thumbnailModelUsed?: string;
  estimatedCostUsd: number;
}> {
  const ai = getOptionalClient();
  const vectorMode = isVectorProject(config);
  const vectorArtKitSpec = getVectorArtKitById(config.vectorArtKit);
  const resolved = resolveProjectDirection(
    config,
    config.characterArtStyle || 'cartoon-3d-pixar'
  );
  const { style, artPreset } = resolved;

  const chapterPreview = scenes
    .map((s, idx) => `Scene ${idx + 1}: ${s.title} (${s.durationSec}s)`)
    .join('\n');

  const castSummary = characters
    .slice(0, 3)
    .map((c) => `${c.name} (${c.role}): ${c.visualSignature || c.role}`)
    .join('\n');

  const styleDirectionSummary = vectorMode
    ? `Polished editorial flat-outlined 2D illustrated YouTube thumbnail inspired by ${vectorArtKitSpec.label} (${vectorArtKitSpec.outlineStyle}), rich vibrant storytelling illustration, warm tactile lighting, crisp bold ink outlines, palette anchored in ${config.palette.background}, ${config.palette.ink}, and ${config.palette.accent}.`
    : resolved.styleFocused
      ? `Style-Focused ${style.code} ${style.name} (${style.description}; ${style.visualTreatment}), rich world lighting and atmosphere, palette anchored in ${config.palette.background}, ${config.palette.ink}, and ${config.palette.accent}.`
      : `${style.code} ${style.name} (${style.description}) featuring ${artPreset.label} character art (${artPreset.promptSnippet}), palette anchored in ${config.palette.background}, ${config.palette.ink}, and ${config.palette.accent}.`;

  const revisionBlock = revisionNote?.trim()
    ? `\nUSER REVISION REQUEST (PRIORITIZE THESE EXACT CHANGES WHILE KEEPING FULL EPISODE CONTEXT):
- Requested changes: ${revisionNote.trim()}
${
  previousKit
    ? `- Previous Titles: ${(previousKit.titles || []).join(' | ')}
- Previous Thumbnail Headline: ${previousKit.thumbnailHeadline || ''}
- Previous Thumbnail Subline: ${previousKit.thumbnailSubline || ''}`
    : ''
}\n`
    : '';

  const prompt = `Create a winning, high-CTR YouTube Publishing Kit for this episode.

EPISODE:
- Working Title: ${title}
- Channel: ${config.channelName} (${config.nicheCategory})
- Channel Promise: ${config.channelPromise || 'High-retention story & insight'}
- Visual Direction: ${styleDirectionSummary}
- Audience: ${config.targetAudience}
- Tone: ${config.toneStyle}
- Language: ${config.language}
- Hook: ${script?.hookLine || config.topicPrompt}
- Logline: ${script?.logline || config.topicPrompt}
- Cast:\n${castSummary || config.recurringCharacterName}
- Scenes:\n${chapterPreview || 'Full episode arc'}
${revisionBlock}
THUMBNAIL ART DIRECTION BRIEF RULES:
- Design a viral, museum-grade ${thumbnailAspectRatio} YouTube thumbnail concept that earns clicks on mobile & desktop:
  1. ONE unmistakable emotional focal subject on the right or left third (expressive eyes, clear gesture/reaction, crisp rim lighting & high figure-ground separation).
  2. ONE clear story conflict/prop/antagonist element creating instant curiosity gap (e.g., looming wolf shadow on the ridge, glowing cracked compass, dramatic before/after split).
  3. Bold, ultra-legible 2–4 word "thumbnailHeadline" (in ${config.language}) with high-contrast placement in clean negative space — never cluttered paragraphs!
  4. Write "thumbnailImagePrompt" as a rich, concrete image-generation prompt describing the exact camera angle, lighting, character expression, story prop/threat, background atmosphere, and bold headline text placement.

Return JSON with 5 click-worthy titles, SEO description, 12 tags, an engaging pinned comment question, thumbnailHeadline, thumbnailSubline, and thumbnailImagePrompt.`;

  const { text } = await callDirectorWithFallback(
    ai,
    config.directorModel,
    'low',
    prompt,
    {
      type: Type.OBJECT,
      properties: {
        titles: { type: Type.ARRAY, items: { type: Type.STRING } },
        description: { type: Type.STRING },
        tags: { type: Type.ARRAY, items: { type: Type.STRING } },
        pinnedComment: { type: Type.STRING },
        thumbnailHeadline: { type: Type.STRING },
        thumbnailSubline: { type: Type.STRING },
        thumbnailImagePrompt: { type: Type.STRING },
      },
      required: [
        'titles',
        'description',
        'tags',
        'pinnedComment',
        'thumbnailHeadline',
        'thumbnailSubline',
        'thumbnailImagePrompt',
      ],
    }
  );

  const parsed = JSON.parse(text || '{}');
  const headline = String(parsed.thumbnailHeadline || title.slice(0, 26)).trim();
  const subline = String(parsed.thumbnailSubline || config.channelName).trim();
  const conceptPrompt = String(parsed.thumbnailImagePrompt || '').trim();

  // Generate a REAL high-CTR 16:9 YouTube thumbnail image (for BOTH Vector & Image/Video channels!)
  let thumbnailBuffer: Buffer | undefined;
  let thumbnailModelUsed: string | undefined;
  let imageCostUsd = 0;

  const isShortThumb = thumbnailAspectRatio === '9:16';
  const dimLabel = isShortThumb ? '9:16 vertical YouTube Shorts cover (1080x1920 composition)' : '16:9 YouTube thumbnail artwork (1280x720 composition)';

  const fullImagePrompt = [
    `Create a winning, ultra-high-CTR ${dimLabel} for the video "${title}".`,
    `ART STYLE: ${styleDirectionSummary}`,
    `COMPOSITION & STORY SCENE: ${conceptPrompt || (isShortThumb
      ? `Dramatic vertical portrait composition depicting "${script?.hookLine || config.topicPrompt || title}" with an expressive lead character centered cleanly and bold visual contrast above and below.`
      : `Dramatic split high-contrast YouTube thumbnail depicting "${script?.hookLine || config.topicPrompt || title}" with an expressive lead character reacting on one side and the dramatic story catalyst on the other.`)}`,
    `TYPOGRAPHY ON THUMBNAIL: Render ONLY the bold, ultra-readable uppercase headline "${headline.toUpperCase()}" in huge, crisp, chunky modern display lettering with thick dark outline and subtle drop shadow positioned cleanly in the negative space${isShortThumb ? ' in the upper-third safe zone' : ''} so it never covers the character's face. Do NOT add tiny illegible text, watermarks, YouTube UI timestamps, or clutter.`,
    `QUALITY BAR: Vibrant saturated colors, cinematic contrast, crisp silhouettes readable even at tiny 200px mobile thumbnail size, professional top-creator YouTube thumbnail finish.`,
  ].join('\n\n');

  try {
    const raster = await generateStudioRasterImage({
      preferredModel: config.imageModel || 'gemini-3.1-flash-lite-image',
      aspectRatio: thumbnailAspectRatio,
      imageQuality: '1K',
      prompt: fullImagePrompt,
    });
    thumbnailBuffer = raster.buffer;
    thumbnailModelUsed = raster.modelUsed;
    imageCostUsd = raster.estimatedCostUsd;
  } catch (err) {
    console.warn(
      '[generatePublishingKit] Raster thumbnail generation failed; falling back to SVG card:',
      err instanceof Error ? err.message : err
    );
  }

  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const svgW = isShortThumb ? 1080 : 1280;
  const svgH = isShortThumb ? 1920 : 720;
  const fallbackSvg = isShortThumb
    ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${esc(config.palette.ink)}"/><stop offset="100%" stop-color="#111827"/></linearGradient></defs><rect width="${svgW}" height="${svgH}" fill="url(#bg)"/><circle cx="540" cy="1380" r="360" fill="${esc(config.palette.accent)}" opacity="0.22"/><rect x="84" y="280" width="912" height="14" rx="7" fill="${esc(config.palette.accent)}"/><text x="84" y="420" fill="#FFFFFF" font-family="system-ui, -apple-system, sans-serif" font-size="88" font-weight="900">${esc(headline.toUpperCase().slice(0, 22))}</text><text x="84" y="510" fill="${esc(config.palette.accent)}" font-family="system-ui, -apple-system, sans-serif" font-size="42" font-weight="700">${esc(subline.slice(0, 36))}</text></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${esc(config.palette.ink)}"/><stop offset="100%" stop-color="#111827"/></linearGradient></defs><rect width="1280" height="720" fill="url(#bg)"/><circle cx="1020" cy="360" r="240" fill="${esc(config.palette.accent)}" opacity="0.22"/><rect x="72" y="180" width="14" height="360" rx="7" fill="${esc(config.palette.accent)}"/><text x="120" y="340" fill="#FFFFFF" font-family="system-ui, -apple-system, sans-serif" font-size="84" font-weight="900">${esc(headline.toUpperCase().slice(0, 26))}</text><text x="120" y="425" fill="${esc(config.palette.accent)}" font-family="system-ui, -apple-system, sans-serif" font-size="38" font-weight="700">${esc(subline.slice(0, 44))}</text></svg>`;

  const kit: PublishingKit = {
    titles: Array.isArray(parsed.titles) && parsed.titles.length > 0 ? parsed.titles : [title],
    selectedTitleIndex: 0,
    description: String(parsed.description || ''),
    tags: Array.isArray(parsed.tags) ? parsed.tags : [],
    pinnedComment: String(parsed.pinnedComment || ''),
    thumbnailHeadline: headline,
    thumbnailSubline: subline,
    thumbnailSvg: fallbackSvg,
    thumbnailAspectRatio,
    generatedAt: new Date().toISOString(),
  };

  return {
    kit,
    thumbnailBuffer,
    thumbnailModelUsed,
    estimatedCostUsd: Number((0.01 + imageCostUsd).toFixed(4)),
  };
}

export async function generateCustomCharacter(params: {
  config: ProjectConfig;
  name?: string;
  role?: string;
  prompt: string;
  artStyle: CharacterArtStyle;
  isMainCharacter: boolean;
  referenceImage?: { mimeType: string; base64: string };
  referenceImageUrl?: string;
}): Promise<{ character: CharacterProfile; estimatedCostUsd: number }> {
  const ai = getOptionalClient();
  const resolved = resolveProjectDirection(params.config, params.artStyle);
  const { style } = resolved;
  const effectiveLabel = effectiveVisualPromptLabel(resolved);
  const stroke = lineWeightPx(params.config.lineWeight);

  const textPrompt = `Design a reusable YouTube animated character sheet, copy-ready external image generation prompt, and standalone SVG portrait ("viewBox='0 0 240 240'") for our studio cast.

CHARACTER REQUEST:
- Preferred Name: ${params.name || 'Invent a memorable fitting name'}
- Role: ${params.role || (params.isMainCharacter ? 'Main Protagonist' : 'Supporting Character')}
- Art Style: ${resolved.styleFocused ? `${style.code} ${style.name} (${effectiveLabel})` : `${params.artStyle} (${effectiveLabel})`}
- Prompt / Description: ${params.prompt || 'Create an expressive character matching the uploaded reference image.'}
${params.referenceImage ? '- IMPORTANT: An image reference is attached! Closely match its silhouette, hairstyle/headgear, outfit colors, facial personality, and signature accessory while rendering cleanly in the requested Art Style.' : ''}

PROJECT VISUAL STYLE: ${style.code} ${style.name}
PALETTE: background="${params.config.palette.surface}", ink="${params.config.palette.ink}", accent="${params.config.palette.accent}", stroke-width="${stroke}"
RESOLVED ART & RENDERING DIRECTION:
${resolved.promptBlock}
${effectiveVisualSeparationRule(resolved)}
${effectiveAntiStickmanDirective(resolved)}

Output strictly valid JSON with name, role, visualSignature (rich reusable description for future storyboard scenes), accentProp, expressions (4-5 strings), imagePrompt (40-75 word copy-ready character portrait prompt in "${effectiveLabel}" style, ${CHARACTER_TURNAROUND_FRAMING}, no text), and svgAvatar (clean viewBox="0 0 240 240" SVG, zero <script> or external URLs).`;

  const contents = params.referenceImage
    ? {
        parts: [
          {
            inlineData: {
              mimeType: params.referenceImage.mimeType,
              data: params.referenceImage.base64,
            },
          },
          { text: textPrompt },
        ],
      }
    : textPrompt;

  const { text } = await callDirectorWithFallback(
    ai,
    params.config.directorModel,
    'low',
    contents,
    {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        role: { type: Type.STRING },
        visualSignature: { type: Type.STRING },
        accentProp: { type: Type.STRING },
        expressions: { type: Type.ARRAY, items: { type: Type.STRING } },
        imagePrompt: { type: Type.STRING },
        svgAvatar: { type: Type.STRING },
      },
      required: ['name', 'role', 'visualSignature', 'accentProp', 'expressions', 'imagePrompt', 'svgAvatar'],
    }
  );

  const parsed = JSON.parse(text || '{}');
  const character: CharacterProfile = {
    id: `char_${crypto.randomBytes(4).toString('hex')}`,
    name: String(parsed.name || params.name || 'New Character'),
    role: String(parsed.role || params.role || 'Main Character'),
    visualSignature: String(parsed.visualSignature || params.prompt),
    lineColor: params.config.palette.ink,
    accentProp: String(parsed.accentProp || 'Signature prop'),
    expressions: Array.isArray(parsed.expressions) ? parsed.expressions : ['confident', 'shocked', 'thinking', 'laughing'],
    svgAvatar: sanitizeSvg(String(parsed.svgAvatar || ''), 240, 240, params.config.palette.surface),
    imagePrompt: String(
      parsed.imagePrompt ||
        `${effectiveLabel}, ${params.name || 'protagonist'}, ${params.prompt}, ${CHARACTER_TURNAROUND_FRAMING}, no text`
    ),
    artStyle: params.artStyle,
    isMainCharacter: params.isMainCharacter,
    referenceImageUrl: params.referenceImageUrl,
  };

  return {
    character,
    estimatedCostUsd: 0.008,
  };
}

export async function generateCustomProp(params: {
  config: ProjectConfig;
  name?: string;
  category?: string;
  prompt: string;
  artStyle: CharacterArtStyle;
  actNumbers?: number[];
  linkedCastIds?: string[];
  sceneRelevance?: string;
  imagePrompt?: string;
  referenceImage?: { mimeType: string; base64: string };
  imageUrl?: string;
}): Promise<{ prop: PropAsset; estimatedCostUsd: number }> {
  const ai = getOptionalClient();
  const resolved = resolveProjectDirection(params.config, params.artStyle);
  const { style } = resolved;
  const effectiveLabel = effectiveVisualPromptLabel(resolved);
  const stroke = lineWeightPx(params.config.lineWeight);

  const textPrompt = `Design a reusable side-prop asset ("viewBox='0 0 240 240'") and copy-ready external image prompt for a YouTube animated video.

PROP REQUEST:
- Name: ${params.name || 'Invent a clear prop name'}
- Category: ${params.category || 'Scene Prop'}
- Art Style: ${resolved.styleFocused ? `${style.code} ${style.name} (${effectiveLabel})` : `${params.artStyle} (${effectiveLabel})`}
- Assigned Story Acts: ${params.actNumbers?.length ? params.actNumbers.join(', ') : 'General'}
- Prompt: ${params.prompt || 'Stylize the uploaded prop reference cleanly for animation.'}
${params.referenceImage ? '- IMPORTANT: Reference image attached! Capture its iconic shape, colors, and details in crisp scalable SVG.' : ''}

PROJECT VISUAL STYLE: ${style.code} ${style.name}
PALETTE: background="${params.config.palette.surface}", ink="${params.config.palette.ink}", accent="${params.config.palette.accent}", stroke-width="${stroke}"
RESOLVED ART & RENDERING DIRECTION:
${resolved.promptBlock}
${effectiveVisualSeparationRule(resolved)}

Output JSON with name, category, description (1 concise sentence for storyboard directors), imagePrompt (35-65 word standalone studio prop prompt in "${effectiveLabel}" style, clean solid backdrop, no text), and svgCode (viewBox="0 0 240 240", zero <script> or external URLs).`;

  const contents = params.referenceImage
    ? {
        parts: [
          {
            inlineData: {
              mimeType: params.referenceImage.mimeType,
              data: params.referenceImage.base64,
            },
          },
          { text: textPrompt },
        ],
      }
    : textPrompt;

  const { text } = await callDirectorWithFallback(
    ai,
    params.config.directorModel,
    'low',
    contents,
    {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        category: { type: Type.STRING },
        description: { type: Type.STRING },
        imagePrompt: { type: Type.STRING },
        svgCode: { type: Type.STRING },
      },
      required: ['name', 'category', 'description', 'imagePrompt', 'svgCode'],
    }
  );

  const parsed = JSON.parse(text || '{}');
  const prop: PropAsset = {
    id: `prop_${crypto.randomBytes(4).toString('hex')}`,
    name: String(parsed.name || params.name || 'Custom Prop'),
    category: String(parsed.category || params.category || 'Scene Prop'),
    description: String(parsed.description || params.prompt),
    artStyle: params.artStyle,
    svgCode: sanitizeSvg(String(parsed.svgCode || ''), 240, 240, params.config.palette.surface),
    imageUrl: params.imageUrl,
    actNumbers: params.actNumbers && params.actNumbers.length ? params.actNumbers : [1],
    linkedCastIds: params.linkedCastIds || [],
    sceneRelevance: params.sceneRelevance,
    imagePrompt: params.imagePrompt?.trim() || String(parsed.imagePrompt || ''),
    createdAt: new Date().toISOString(),
  };

  return {
    prop,
    estimatedCostUsd: 0.005,
  };
}

export async function generateContextAwareIdea(
  project: StudioProject,
  req: AiSuggestRequest
): Promise<AiSuggestResponse> {
  const ai = getOptionalClient();
  const cfg: ProjectConfig = { ...project.config, ...(req.config || {}) };
  const activeTitle = req.title ?? project.title;
  const activeScript = req.script !== undefined ? req.script : project.script;
  const resolved = resolveProjectDirection(
    cfg,
    cfg.characterArtStyle || 'cartoon-3d-pixar'
  );
  const { style, artPreset } = resolved;

  const castLine = project.characters.length
    ? project.characters.map((c) => `${c.name} (${c.role}, ${c.artStyle || cfg.characterArtStyle}): ${c.visualSignature}`).join(' | ')
    : `${cfg.recurringCharacterName}: ${cfg.recurringCharacterTrait}`;

  const propsLine = project.props.length
    ? project.props.map((p) => `${p.name} (${p.description})`).join(' | ')
    : 'None';

  // Build strict per-field JSON schema so Gemini ALWAYS outputs the exact target + cascaded fields!
  const schemaProps: Record<string, Record<string, unknown>> = {
    summary: { type: Type.STRING },
  };
  const requiredKeys: string[] = ['summary'];
  const requireStr = (key: string, enumValues?: string[]) => {
    schemaProps[key] = enumValues ? { type: Type.STRING, enum: enumValues } : { type: Type.STRING };
    requiredKeys.push(key);
  };
  const requireNum = (key: string) => {
    schemaProps[key] = { type: Type.NUMBER };
    requiredKeys.push(key);
  };

  let taskInstructions = '';
  if (req.field === 'title') {
    requireStr('title');
    if (req.cascade) {
      requireStr('topicPrompt');
      requireStr('voiceDeliveryStyle');
    }
    taskInstructions = `Generate a FRESH, higher-CTR, curiosity-driven YouTube episode title that fits "${cfg.nicheCategory}" / "${cfg.channelName}", clearly different from "${activeTitle}".${req.cascade ? ' Also update topicPrompt and voiceDeliveryStyle to match.' : ''}`;
  } else if (req.field === 'topicPrompt') {
    requireStr('topicPrompt');
    if (req.cascade) {
      requireStr('title');
      requireStr('toneStyle');
      requireStr('recurringCharacterTrait');
      requireStr('customDirectives');
    }
    taskInstructions = `Invent a fresh, high-retention daily episode storyline & twist for "${cfg.channelName}" (${cfg.nicheCategory}) aimed at "${cfg.targetAudience}", clearly different from "${cfg.topicPrompt}".${req.cascade ? ' Also update title, toneStyle, recurringCharacterTrait, and customDirectives to stay synchronized.' : ''}`;
  } else if (req.field === 'targetAudience') {
    requireStr('targetAudience');
    if (req.cascade) {
      requireStr('toneStyle');
      requireStr('voiceDeliveryStyle');
    }
    taskInstructions = `Sharpen and re-angle the Target Audience profile for "${activeTitle}" (${cfg.nicheCategory}).${req.cascade ? ' Also align toneStyle and voiceDeliveryStyle.' : ''}`;
  } else if (req.field === 'toneStyle') {
    requireStr('toneStyle');
    if (req.cascade) {
      requireStr('voiceDeliveryStyle');
      requireStr('customDirectives');
    }
    taskInstructions = `Generate a fresh, distinctive narrative tone & comedic/dramatic pacing style for "${activeTitle}" (${cfg.nicheCategory}).${req.cascade ? ' Also align voiceDeliveryStyle and customDirectives.' : ''}`;
  } else if (req.field === 'recurringCharacter') {
    requireStr('recurringCharacterName');
    requireStr('recurringCharacterTrait');
    if (req.cascade) {
      requireStr('customDirectives');
    }
    taskInstructions = `Invent a memorable recurring protagonist name and unmistakable visual signature/prop in ${artPreset.label} style for "${cfg.channelName}" (${cfg.nicheCategory}).${req.cascade ? ' Also refine customDirectives to leverage this character trait.' : ''}`;
  } else if (req.field === 'sourceNotes') {
    requireStr('sourceNotes');
    taskInstructions = `Write 3–4 crisp factual or lore-rich bullet notes / concrete hooks the scriptwriter can weave into "${activeTitle}" ("${cfg.topicPrompt}").`;
  } else if (req.field === 'customDirectives') {
    requireStr('customDirectives');
    taskInstructions = `Write concrete, punchy directorial rules (visual gags, callbacks, pacing beats, ${artPreset.label} staging cues) tailored to "${activeTitle}".`;
  } else if (req.field === 'avoidCliches') {
    requireStr('avoidCliches');
    taskInstructions = `List specific overused YouTube/AI clichés to forbid for "${cfg.nicheCategory}" ("${activeTitle}") so the video feels original.`;
  } else if (req.field === 'voiceDeliveryStyle') {
    requireStr('voiceDeliveryStyle');
    taskInstructions = `Craft a precise voice-acting direction prompt for Gemini TTS (${cfg.primaryVoice}) matching tone "${cfg.toneStyle}" and topic "${activeTitle}".`;
  } else if (req.field === 'scriptHook') {
    requireStr('hookLine');
    requireStr('hookVisualNote');
    requireStr('logline');
    taskInstructions = `Write a BRAND-NEW, noticeably stronger 3-second spoken hookLine, visual contradiction hookVisualNote, and 1-sentence logline for "${activeTitle}" (make it genuinely different from the current hook: "${activeScript?.hookLine || ''}").`;
  } else if (req.field === 'scriptAct') {
    requireStr('actTitle');
    requireStr('actBeatSummary');
    requireStr('actNarrationText');
    requireNum('actEstimatedSec');
    const idx = req.actIndex ?? 0;
    const targetAct = activeScript?.acts?.[idx];
    const otherActs = (activeScript?.acts || [])
      .map((a, i) => `Act ${a.actNumber}${i === idx ? ' [REWRITE THIS ONE]' : ''}: ${a.title} — ${a.narrationText}`)
      .join('\n');
    taskInstructions = `Rewrite ONLY Act ${(targetAct?.actNumber ?? idx + 1)} ("${targetAct?.title || ''}") with a fresher angle, sharper beatSummary, and vivid spoken narrationText in ${cfg.language} while staying continuous with the surrounding acts:\n${otherActs}`;
  } else if (req.field === 'sceneNarration') {
    requireStr('narration');
    requireStr('captionText');
    requireStr('highlightWord');
    if (req.cascade) {
      requireStr('visualDescription');
      requireStr('visualMetaphor');
    }
    const sc = req.scene;
    taskInstructions = `Rewrite Shot ${sc?.index || 1} ("${sc?.title || ''}") spoken narration to be punchier for ${cfg.language} voiceover, plus a <=10-word captionText and single highlightWord from captionText.${req.cascade ? ' Also sync visualDescription and visualMetaphor.' : ''}\nCurrent narration: "${sc?.narration || ''}"\nCurrent visual: "${sc?.visualDescription || ''}"`;
  } else if (req.field === 'sceneVisual') {
    requireStr('visualDescription');
    requireStr('visualMetaphor');
    if (req.cascade) {
      requireStr('imagePrompt');
      requireStr('modeAVideoPrompt');
      requireStr('cameraMotion', [
        'static',
        'zoom-in',
        'zoom-out',
        'pan-left',
        'pan-right',
        'shake',
        'drift-ken-burns',
        'dolly-push',
        'handheld-breathe',
        'whip-zoom',
      ]);
      requireStr('sfxCue', ['none', 'pop', 'tap', 'paper', 'whoosh', 'chime', 'thud', 'glitch', 'tension-hit']);
    }
    const sc = req.scene;
    taskInstructions = `Re-imagine the visualDescription and visualMetaphor for Shot ${sc?.index || 1} (Act ${sc?.actNumber || 1}: "${sc?.title || ''}") in ${style.name} + ${artPreset.label} style featuring the active main cast (${castLine}) so it delivers a fresher visual punchline matching narration: "${sc?.narration || ''}".${req.cascade ? ' Also update imagePrompt (full copyable unified-renderer scene image prompt), modeAVideoPrompt, cameraMotion, and sfxCue.' : ''}`;
  } else if (req.field === 'sceneImagePrompt') {
    requireStr('imagePrompt');
    const sc = req.scene;
    taskInstructions = `Craft a rich, self-contained 70-115 word full-scene image generation prompt (ready for Gemini Nano Banana, Midjourney, or Flux) for Shot ${sc?.index || 1} (Act ${sc?.actNumber || 1}: "${sc?.title || ''}") following the Resolved Visual Direction and Global Rendering below, featuring the active cast (${castLine}), props (${propsLine}), visual staging "${sc?.visualDescription || ''}", and metaphor "${sc?.visualMetaphor || ''}". Keep bottom 18% clean for captions, zero text, borders, or watermarks.`;
  } else if (req.field === 'sceneModeAPrompt') {
    requireStr('modeAVideoPrompt');
    const sc = req.scene;
    taskInstructions = `Craft an ultra-detailed Mode A video prompt (Google Flow / Veo ready) for Shot ${sc?.index || 1} ("${sc?.title || ''}") matching "${resolved.animationMotionGuidance}", style "${style.name}", character art style "${artPreset.label}", cast (${castLine}), and visual staging "${sc?.visualDescription || ''}".`;
  }

  const prompt = `You are an interactive AI Co-Director inside a YouTube Video Studio.
The creator clicked "Generate Idea" on a specific field to replace it with a fresh, noticeably improved variation while keeping ALL other project inputs in mind.

LIVE PROJECT CONTEXT:
- Title: ${activeTitle}
- Channel: ${cfg.channelName} (${cfg.nicheCategory})
- Topic Prompt: ${cfg.topicPrompt}
- Audience: ${cfg.targetAudience}
- Tone: ${cfg.toneStyle}
- Hook Strategy: ${cfg.hookStrategy} · Structure: ${cfg.storyStructure} · Pacing: ${cfg.pacing}
- Visual Style: ${style.code} ${style.name} · Character Art Style: ${artPreset.label} · Aspect: ${cfg.aspectRatio}
- Language: ${cfg.language} · Primary Voice: ${cfg.primaryVoice} (${cfg.voiceDeliveryStyle})
- Cast: ${castLine}
- Side Props: ${propsLine}
${activeScript ? `- Current Hook: ${activeScript.hookLine}` : ''}
${req.hint ? `- Creator Extra Hint: ${req.hint}` : ''}

RESOLVED VISUAL & RENDERING DIRECTION:
${resolved.promptBlock}

${buildHumanWritingStyleDirective(cfg.languageSimplicity)}

TASK:
${taskInstructions}

Return strictly valid JSON filling EVERY required field with rich, non-empty content, plus a 1-sentence "summary".`;

  const { text, modelUsed } = await callDirectorWithFallback(
    ai,
    cfg.directorModel,
    'low',
    prompt,
    {
      type: Type.OBJECT,
      properties: schemaProps,
      required: requiredKeys,
    }
  );

  const p = JSON.parse(text || '{}') as Record<string, unknown>;
  const updatedFields: string[] = [];
  const res: AiSuggestResponse = {
    updatedFields,
    summary: String(p.summary || 'Generated fresh AI variation.'),
    estimatedCostUsd: modelUsed === 'gemini-4-hydrogen' ? 0.004 : 0.001,
    modelUsed,
  };

  const str = (k: string): string | undefined => {
    const v = p[k];
    return typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined;
  };

  if (str('title') && (req.field === 'title' || req.cascade)) {
    res.title = str('title');
    updatedFields.push('title');
  }

  const configPatch: Partial<ProjectConfig> = {};
  const cfgKeys = [
    'topicPrompt',
    'sourceNotes',
    'targetAudience',
    'toneStyle',
    'recurringCharacterName',
    'recurringCharacterTrait',
    'customDirectives',
    'avoidCliches',
    'voiceDeliveryStyle',
  ] as const;

  for (const key of cfgKeys) {
    const val = str(key);
    if (!val) continue;
    const isDirectTarget =
      req.field === key ||
      (req.field === 'recurringCharacter' &&
        (key === 'recurringCharacterName' || key === 'recurringCharacterTrait'));
    if (isDirectTarget || req.cascade) {
      configPatch[key] = val;
      updatedFields.push(key);
    }
  }
  if (Object.keys(configPatch).length > 0) {
    res.configPatch = configPatch;
  }

  if (req.field === 'scriptHook') {
    const sp: NonNullable<AiSuggestResponse['scriptPatch']> = {};
    if (str('hookLine')) {
      sp.hookLine = str('hookLine');
      updatedFields.push('hookLine');
    }
    if (str('hookVisualNote')) {
      sp.hookVisualNote = str('hookVisualNote');
      updatedFields.push('hookVisualNote');
    }
    if (str('logline')) {
      sp.logline = str('logline');
      updatedFields.push('logline');
    }
    if (Object.keys(sp).length > 0) res.scriptPatch = sp;
  }

  if (req.field === 'scriptAct') {
    const ap: NonNullable<AiSuggestResponse['actPatch']> = {};
    if (str('actTitle')) ap.title = str('actTitle');
    if (str('actBeatSummary')) ap.beatSummary = str('actBeatSummary');
    if (str('actNarrationText')) ap.narrationText = str('actNarrationText');
    if (typeof p.actEstimatedSec === 'number' && p.actEstimatedSec > 0) {
      ap.estimatedSec = Math.round(p.actEstimatedSec);
    }
    if (Object.keys(ap).length > 0) {
      res.actPatch = ap;
      updatedFields.push('act');
    }
  }

  if (
    req.field === 'sceneNarration' ||
    req.field === 'sceneVisual' ||
    req.field === 'sceneImagePrompt' ||
    req.field === 'sceneModeAPrompt'
  ) {
    const scp: NonNullable<AiSuggestResponse['scenePatch']> = {};
    if (str('narration') && (req.field === 'sceneNarration' || req.cascade)) {
      scp.narration = str('narration');
      updatedFields.push('narration');
    }
    if (str('captionText') && (req.field === 'sceneNarration' || req.cascade)) {
      scp.captionText = str('captionText');
      updatedFields.push('captionText');
    }
    if (str('highlightWord') && (req.field === 'sceneNarration' || req.cascade)) {
      scp.highlightWord = str('highlightWord');
      updatedFields.push('highlightWord');
    }
    if (str('visualDescription') && (req.field === 'sceneVisual' || req.cascade)) {
      scp.visualDescription = str('visualDescription');
      updatedFields.push('visualDescription');
    }
    if (str('visualMetaphor') && (req.field === 'sceneVisual' || req.cascade)) {
      scp.visualMetaphor = str('visualMetaphor');
      updatedFields.push('visualMetaphor');
    }
    if (str('imagePrompt') && (req.field === 'sceneImagePrompt' || req.cascade)) {
      scp.imagePrompt = str('imagePrompt');
      updatedFields.push('imagePrompt');
    }
    if (str('modeAVideoPrompt') && (req.field === 'sceneModeAPrompt' || req.cascade)) {
      scp.modeAVideoPrompt = str('modeAVideoPrompt');
      updatedFields.push('modeAVideoPrompt');
    }
    const validCam = [
      'static',
      'zoom-in',
      'zoom-out',
      'pan-left',
      'pan-right',
      'shake',
      'drift-ken-burns',
      'dolly-push',
      'handheld-breathe',
      'whip-zoom',
    ];
    if (str('cameraMotion') && validCam.includes(str('cameraMotion')!) && req.cascade) {
      scp.cameraMotion = str('cameraMotion') as StoryScene['cameraMotion'];
      updatedFields.push('cameraMotion');
    }
    const validSfx = ['none', 'pop', 'tap', 'paper', 'whoosh', 'chime', 'thud', 'glitch', 'tension-hit'];
    if (str('sfxCue') && validSfx.includes(str('sfxCue')!) && req.cascade) {
      scp.sfxCue = str('sfxCue') as StoryScene['sfxCue'];
      updatedFields.push('sfxCue');
    }
    if (Object.keys(scp).length > 0) res.scenePatch = scp;
  }

  return res;
}

export interface NewEpisodeSuggestPayload {
  field: 'all' | 'concept' | 'title' | 'topicPrompt' | 'channelName' | 'channelPromise';
  isNewChannel: boolean;
  channelName?: string;
  channelPromise?: string;
  nicheCategory?: string;
  roughConcept?: string;
  previousConcepts?: string[];
  languageSimplicity?: LanguageSimplicityLevel;
  styleId?: string;
  characterArtStyle?: CharacterArtStyle;
  aspectRatio?: string;
  targetDurationSec?: number;
  currentTitle?: string;
  currentTopicPrompt?: string;
  existingEpisodeTitles?: string[];
  existingCastNames?: string[];
  inspirationContext?: string;
}

export async function suggestNewEpisodeIdea(payload: NewEpisodeSuggestPayload): Promise<{
  channelName?: string;
  channelPromise?: string;
  nicheCategory?: string;
  title?: string;
  topicPrompt?: string;
  summary: string;
  updatedFields: string[];
  modelUsed: string;
}> {
  const ai = getOptionalClient();
  const resolved = resolveVisualAndCharacterDirection(
    (payload.styleId as ProjectConfig['styleId']) || 'B1',
    payload.characterArtStyle || 'cartoon-2.5d'
  );
  const { style, artPreset } = resolved;
  const existingTitles = (payload.existingEpisodeTitles || []).filter(Boolean);
  const existingCast = (payload.existingCastNames || []).filter(Boolean);
  const prevConcepts = (payload.previousConcepts || []).filter(Boolean);

  const schemaProps: Record<string, unknown> = {
    summary: { type: Type.STRING },
  };
  const required: string[] = ['summary'];

  const addStr = (k: string) => {
    schemaProps[k] = { type: Type.STRING };
    required.push(k);
  };

  if (payload.field === 'concept') {
    addStr('channelName');
    addStr('nicheCategory');
    addStr('channelPromise');
    addStr('title');
    addStr('topicPrompt');
  } else if (payload.field === 'channelName') {
    addStr('channelName');
    addStr('nicheCategory');
  } else if (payload.field === 'channelPromise') {
    addStr('channelPromise');
  } else if (payload.field === 'title') {
    addStr('title');
    if (!payload.currentTopicPrompt?.trim()) {
      addStr('topicPrompt');
    }
  } else if (payload.field === 'topicPrompt') {
    addStr('topicPrompt');
    addStr('title');
  } else {
    // 'all' — full next-episode or new-channel pitch
    if (payload.isNewChannel) {
      addStr('channelName');
      addStr('nicheCategory');
      addStr('channelPromise');
    }
    addStr('title');
    addStr('topicPrompt');
  }

  let taskPrompt = '';
  if (payload.field === 'concept') {
    const rough = (payload.roughConcept || payload.currentTopicPrompt || payload.nicheCategory || '').trim();
    taskPrompt = rough
      ? `The creator typed this rough starting concept: "${rough}".
Turn this rough seed into a clear, relatable, binge-worthy YouTube channel concept + Episode 1 pitch:
- channelName: catchy, easy-to-remember 2–4 word channel name
- nicheCategory: crisp 2–4 word niche label
- channelPromise: 1 simple, clear sentence stating what every episode gives the viewer
- title: scroll-stopping, plain-English Episode 1 title (no academic words!)
- topicPrompt: 2–3 simple, vivid everyday sentences describing the Episode 1 story arc and ending twist.${prevConcepts.length ? `\n- IMPORTANT: Stay loyal to the creator's rough seed, but pitch a FRESH alternative angle clearly different from these earlier drafts: ${prevConcepts.join(' | ')}` : ''}`
      : `Pitch a fresh, super-relatable everyday YouTube channel concept + Episode 1 (channelName, nicheCategory, channelPromise, title, and a 2–3 sentence plain-English topicPrompt).`;
  } else if (payload.field === 'channelName') {
    taskPrompt = `Invent a fresh, memorable, everyday-English YouTube series/channel name and crisp nicheCategory suited for ${style.code} ${style.name} (${artPreset.label}). Avoid "${payload.channelName || ''}".`;
  } else if (payload.field === 'channelPromise') {
    taskPrompt = `Write 1 clear, simple, compelling sentence for "channelPromise" explaining what every episode on "${payload.channelName || 'this channel'}" (${payload.nicheCategory || style.bestFor}) delivers to everyday viewers. Base it on: "${payload.roughConcept || payload.currentTopicPrompt || payload.currentTitle || payload.nicheCategory || ''}".`;
  } else if (payload.field === 'title') {
    taskPrompt = `Generate a punchy, plain-English, curiosity-driven Episode Title for "${payload.channelName || 'this channel'}" (${payload.nicheCategory || style.bestFor}) that is genuinely different from "${payload.currentTitle || ''}" and does NOT repeat any existing episodes.${!payload.currentTopicPrompt?.trim() ? ' Also write a matching 2-sentence simple everyday topicPrompt.' : ''}`;
  } else if (payload.field === 'topicPrompt') {
    taskPrompt = `Write a clear, relatable 2–3 sentence daily episode Story Premise (topicPrompt) with a fun hook & twist for "${payload.channelName || 'this channel'}" (${payload.nicheCategory || style.bestFor}), plus a punchy plain-English Episode Title. Make it clearly different from "${payload.currentTopicPrompt || ''}" and all past episodes.`;
  } else if (payload.isNewChannel) {
    taskPrompt = `Pitch a complete fresh relatable YouTube series concept suited for ${style.code} ${style.name} (${artPreset.label}): a catchy channelName, nicheCategory, 1-sentence channelPromise, Episode 1 title, and a clear 2–3 sentence plain-English topicPrompt with an instant visual hook.`;
  } else {
    taskPrompt = `Pitch the NEXT fresh episode (#${existingTitles.length + 1}) for the existing channel "${payload.channelName}" (${payload.nicheCategory || style.bestFor}). Create a punchy plain-English Episode Title and a relatable 2–3 sentence Story Premise (topicPrompt) that fits the series DNA, naturally features the existing cast if applicable, and does NOT overlap with any previous episode.`;
  }

  const prompt = `You are a practical YouTube Creator Strategist pitching relatable animated videos for everyday viewers.

SERIES & VISUAL CONTEXT:
- Mode: ${payload.isNewChannel ? 'Brand-New Channel / Series' : `Next Episode (#${existingTitles.length + 1}) in Existing Series "${payload.channelName}"`}
- Niche Category: ${payload.nicheCategory || style.bestFor}
- Creator's Rough Idea: ${payload.roughConcept || '(none provided)'}
- Visual Style: ${style.code} ${style.name} (${style.description})
- Character & Scene Art Style: ${artPreset.label} (${artPreset.description})
- Format: ${payload.aspectRatio || '16:9'} · Target Runtime: ${payload.targetDurationSec || 60}s
- Current Draft Title: ${payload.currentTitle || '(empty)'}
- Current Draft Premise: ${payload.currentTopicPrompt || '(empty)'}
- Existing Episodes in This Channel (DO NOT REPEAT): ${existingTitles.length ? existingTitles.join(' | ') : 'None yet'}
- Existing Series Main Cast: ${existingCast.length ? existingCast.join(', ') : 'New cast'}${payload.inspirationContext ? `\n- Differentiated Channel Angle & Reference Context: ${payload.inspirationContext.slice(0, 600)}` : ''}

${buildHumanWritingStyleDirective(payload.languageSimplicity || 'everyday-human')}

TASK:
${taskPrompt}

Return strictly valid JSON filling every required field with crisp, plain-English content and a 1-sentence "summary".`;

  const { text, modelUsed } = await callDirectorWithFallback(
    ai,
    'gemini-4-hydrogen',
    'low',
    prompt,
    {
      type: Type.OBJECT,
      properties: schemaProps,
      required,
    }
  );

  const parsed = JSON.parse(text || '{}') as Record<string, unknown>;
  const str = (k: string) =>
    typeof parsed[k] === 'string' && parsed[k].trim().length > 0 ? parsed[k].trim() : undefined;

  const updatedFields: string[] = [];
  const result: {
    channelName?: string;
    channelPromise?: string;
    nicheCategory?: string;
    title?: string;
    topicPrompt?: string;
    summary: string;
    updatedFields: string[];
    modelUsed: string;
  } = {
    summary: str('summary') || 'Generated fresh episode idea.',
    updatedFields,
    modelUsed,
  };

  if (str('channelName')) {
    result.channelName = str('channelName');
    updatedFields.push('channelName');
  }
  if (str('channelPromise')) {
    result.channelPromise = str('channelPromise');
    updatedFields.push('channelPromise');
  }
  if (str('nicheCategory')) {
    result.nicheCategory = str('nicheCategory');
    updatedFields.push('nicheCategory');
  }
  if (str('title')) {
    result.title = str('title');
    updatedFields.push('title');
  }
  if (str('topicPrompt')) {
    result.topicPrompt = str('topicPrompt');
    updatedFields.push('topicPrompt');
  }

  return result;
}

const ALLOWED_DURATIONS = [30, 45, 60, 120, 180, 300, 480] as const;

function snapDurationSec(raw: unknown, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  let best: number = ALLOWED_DURATIONS[0];
  let bestDiff = Math.abs(num - best);
  for (const d of ALLOWED_DURATIONS) {
    const diff = Math.abs(num - d);
    if (diff < bestDiff) {
      best = d;
      bestDiff = diff;
    }
  }
  return best;
}

export async function analyzeYoutubeChannelAndPitchAlternative(params: {
  snapshot: YoutubeChannelSnapshot;
  previousChannelNames?: string[];
  previousAngles?: string[];
  languageSimplicity?: LanguageSimplicityLevel;
}): Promise<YoutubeChannelPitchResult> {
  const ai = getOptionalClient();
  const { snapshot } = params;
  const prevNames = (params.previousChannelNames || []).filter(Boolean).slice(0, 8);
  const prevAngles = (params.previousAngles || []).filter(Boolean).slice(0, 8);

  const validStyleIds = STYLE_CATALOG.map(
    (s) => `${s.id} (${s.name} — ${s.description} | Best for: ${s.bestFor})`
  ).join('\n');
  const validArtIds = CHARACTER_ART_STYLES.map(
    (a) => `${a.id} (${a.label}: ${a.description} | Suggested uses: ${a.bestFor})`
  ).join('\n');

  const prompt = `You are a YouTube Channel Strategist & Animated Studio Creative Director.
A creator pasted an existing YouTube channel as inspiration and wants you to:
1. ASSESS the reference channel: identify its core niche, viewer appeal, hook formula, and pacing.
2. INVENT A FRESH ALTERNATIVE CHANNEL in a closely related / similar high-performing niche, but with a CLEARLY DIFFERENTIATED ANGLE (e.g. flipped perspective, opposite storytelling lens, narrower sub-niche, distinct host archetype, higher-tension format, or stylized animated twist) so it competes cleanly without copying or cloning the original brand.
3. PRE-POPULATE Episode 1 + the ideal studio settings (Visual Style, Character Art Style, Aspect Ratio, Runtime, Scene Count).

REFERENCE YOUTUBE CHANNEL DATA:
- URL: ${snapshot.canonicalUrl}
- Detected Channel Name: ${snapshot.channelName}
- Handle: ${snapshot.handle || 'N/A'}
- Metadata Fetched Live: ${snapshot.fetchedLive ? 'Yes' : 'URL/Handle only'}
- About / Description: ${snapshot.description || '(not publicly provided — infer carefully from channel name, handle, and known YouTube niche patterns)'}
- Channel Keywords: ${snapshot.keywords.length ? snapshot.keywords.join(', ') : 'None listed'}
- Recent Video Titles: ${snapshot.recentVideoTitles.length ? snapshot.recentVideoTitles.map((t, i) => `${i + 1}. ${t}`).join(' | ') : 'None listed'}
- Detected Shorts Bias: ${snapshot.looksLikeShorts ? 'Likely Shorts (9:16)' : 'Standard or Mixed (16:9 / 9:16)'}

${prevNames.length || prevAngles.length ? `IMPORTANT — USER ASKED FOR A DIFFERENT IDEA / ANGLE!
You MUST invent a genuinely DIFFERENT sub-angle, framing, brand name, and Episode 1 concept from ALL previously pitched ideas below:
- Previous Channel Names to AVOID: ${prevNames.join(' | ') || 'None'}
- Previous Angles to AVOID: ${prevAngles.join(' | ') || 'None'}` : ''}

AVAILABLE STUDIO VISUAL STYLES (pick the single best styleId from this exact list):
${validStyleIds}

AVAILABLE CHARACTER ART STYLES (pick one exact ID):
${validArtIds}

AVAILABLE TARGET DURATIONS (pick one exact number in seconds):
30, 45, 60, 120, 180, 300, 480

${buildHumanWritingStyleDirective(params.languageSimplicity || 'everyday-human')}

Return strictly valid JSON with:
- sourceAssessment: 1-2 crisp plain-English sentences explaining what makes the reference channel work (niche, format, viewer hook).
- angleSummary: 1-2 crisp plain-English sentences explaining your NEW alternative channel's unique twist & why everyday viewers would subscribe to this too.
- differentiationPoints: array of 3 concise bullet strings (max 12 words each) highlighting concrete differences from the reference channel.
- channelName: original, memorable, easy-to-say YouTube channel name (do NOT reuse the reference channel's name).
- channelPromise: 1 simple, clear sentence stating what every episode on this channel gives the viewer.
- nicheCategory: crisp 2-4 word niche label.
- title: high-CTR plain-English Episode 1 title tailored to this new channel's unique angle.
- topicPrompt: clear, relatable 2-3 sentence Episode 1 story premise in everyday human words with a strong hook & twist.
- styleId: one exact ID from A1-A8, B1-B8, or E1-E6.
- characterArtStyle: one exact ID from the available character art styles.
- aspectRatio: "16:9" or "9:16".
- targetDurationSec: one of 30, 45, 60, 120, 180, 300, 480.
- sceneCount: integer between 4 and 12 matching the duration.
- audiencePersona: 1 concise phrase describing the ideal viewer.
- toneKeywords: array of 3-4 short tone words.
- creativeDirectives: 1-2 sentences of production/style instructions capturing this channel's distinct angle for downstream script & storyboard AI.`;

  const { text, modelUsed } = await callDirectorWithFallback(
    ai,
    'gemini-4-hydrogen',
    'low',
    prompt,
    {
      type: Type.OBJECT,
      properties: {
        sourceAssessment: { type: Type.STRING },
        angleSummary: { type: Type.STRING },
        differentiationPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
        channelName: { type: Type.STRING },
        channelPromise: { type: Type.STRING },
        nicheCategory: { type: Type.STRING },
        title: { type: Type.STRING },
        topicPrompt: { type: Type.STRING },
        styleId: { type: Type.STRING },
        characterArtStyle: { type: Type.STRING },
        aspectRatio: { type: Type.STRING },
        targetDurationSec: { type: Type.NUMBER },
        sceneCount: { type: Type.NUMBER },
        audiencePersona: { type: Type.STRING },
        toneKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
        creativeDirectives: { type: Type.STRING },
      },
      required: [
        'sourceAssessment',
        'angleSummary',
        'differentiationPoints',
        'channelName',
        'channelPromise',
        'nicheCategory',
        'title',
        'topicPrompt',
        'styleId',
        'characterArtStyle',
        'aspectRatio',
        'targetDurationSec',
        'sceneCount',
        'audiencePersona',
        'toneKeywords',
        'creativeDirectives',
      ],
    }
  );

  const parsed = JSON.parse(text || '{}') as Record<string, unknown>;
  const str = (k: string, fallback = '') =>
    typeof parsed[k] === 'string' && parsed[k].trim().length > 0 ? parsed[k].trim() : fallback;
  const strArr = (k: string, fallback: string[]) =>
    Array.isArray(parsed[k])
      ? parsed[k]
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim())
          .slice(0, 5)
      : fallback;

  const validStyleSet = new Set<string>(STYLE_CATALOG.map((s) => s.id));
  const rawStyle = str('styleId', 'B1');
  const styleId: StyleId = validStyleSet.has(rawStyle) ? (rawStyle as StyleId) : 'B1';

  const validArtSet = new Set<string>(CHARACTER_ART_STYLES.map((a) => a.id));
  const rawArt = str('characterArtStyle', 'cartoon-2.5d');
  const characterArtStyle: CharacterArtStyle = validArtSet.has(rawArt)
    ? (rawArt as CharacterArtStyle)
    : 'cartoon-2.5d';

  const rawRatio = str('aspectRatio', snapshot.looksLikeShorts ? '9:16' : '16:9');
  const aspectRatio: AspectRatio = rawRatio === '9:16' ? '9:16' : '16:9';

  const defaultDur = aspectRatio === '9:16' ? 45 : 120;
  const targetDurationSec = snapDurationSec(parsed.targetDurationSec, defaultDur);
  const rawScenes = Number(parsed.sceneCount);
  const sceneCount = Number.isFinite(rawScenes)
    ? Math.max(3, Math.min(14, Math.round(rawScenes)))
    : Math.max(4, Math.min(10, Math.round(targetDurationSec / 12)));

  return {
    sourceChannel: {
      canonicalUrl: snapshot.canonicalUrl,
      channelName: snapshot.channelName,
      handle: snapshot.handle,
      description: snapshot.description,
      recentVideoTitles: snapshot.recentVideoTitles,
      fetchedLive: snapshot.fetchedLive,
    },
    sourceAssessment: str(
      'sourceAssessment',
      `Analyzed "${snapshot.channelName}" for its core niche, retention hooks, and topic positioning.`
    ),
    angleSummary: str(
      'angleSummary',
      'Positioned as a fresh animated alternative in the same niche with a sharper visual and narrative angle.'
    ),
    differentiationPoints: strArr('differentiationPoints', [
      'Distinct animated visual storytelling voice',
      'Fresh narrative perspective on familiar viewer questions',
      'Faster hook-to-payoff episode structure',
    ]),
    channelName: str('channelName', 'Fresh Angle Stories'),
    channelPromise: str(
      'channelPromise',
      'Short, relatable animated stories that break down everyday surprises with a fun twist.'
    ),
    nicheCategory: str('nicheCategory', 'Animated Stories'),
    title: str('title', 'The Simple Rule Almost Everyone Gets Wrong'),
    topicPrompt: str(
      'topicPrompt',
      'Follow an everyday character who breaks one tiny unwritten rule and watches things spiral out of control in seconds.'
    ),
    styleId,
    characterArtStyle,
    aspectRatio,
    targetDurationSec,
    sceneCount,
    audiencePersona: str('audiencePersona', 'Everyday YouTube viewers who love simple, fun animated stories'),
    toneKeywords: strArr('toneKeywords', ['sharp', 'curious', 'visual']),
    creativeDirectives: str(
      'creativeDirectives',
      'Keep visual pacing crisp with clear visual metaphors and an unmistakable signature perspective.'
    ),
    modelUsed,
  };
}

/**
 * Tier 3 Hybrid Mode: Real AI Image-to-Video animation for a storyboard shot
 * powered by Gemini Omni Flash (`gemini-omni-1.2-flash`) via the Interactions API.
 */
export function buildSceneVideoMotionPrompt(params: {
  config: ProjectConfig;
  scene: StoryScene;
  characters: CharacterProfile[];
  customMotionPrompt?: string;
}): string {
  const { config, scene, characters, customMotionPrompt } = params;
  const isStyleFocused = getMediaDirectionMode(config) === 'style-focused';
  const activeCast = scene.castIds?.length
    ? characters.filter((c) => scene.castIds?.includes(c.id))
    : isStyleFocused
      ? []
      : characters.filter((c) => c.isMainCharacter);
  const castToUse = activeCast.length ? activeCast : isStyleFocused ? [] : characters.slice(0, 2);
  const artStyle = castToUse[0]?.artStyle || config.characterArtStyle || 'cartoon-3d-pixar';
  const resolved = resolveProjectDirection(config, artStyle);
  const preset = resolved.artPreset;
  const castNames = castToUse
    .map((c) => `${c.name} (${sanitizeNonStickmanText(c.visualSignature, resolved.styleFocused ? 'cartoon-2.5d' : artStyle)})`)
    .join('; ');

  const baseMotion = sanitizeNonStickmanText(
    (customMotionPrompt || scene.modeAVideoPrompt || scene.visualDescription || scene.title).trim(),
    resolved.styleFocused ? 'cartoon-2.5d' : artStyle
  );

  return [
    `Animate this exact ${resolved.styleFocused ? `${resolved.style.name}` : preset.label} scene smoothly from the starting frame.`,
    `ACTION & MOTION: ${baseMotion}`,
    `MEDIUM-MATCHED ANIMATION LANGUAGE: ${resolved.animationMotionGuidance}`,
    `CAMERA CHOREOGRAPHY: ${scene.cameraMotion} framing with ${castNames ? 'natural character gestures, subtle facial animation, expressive eye blinks, and ' : ''}living environmental motion, atmospheric depth, and consistent ${resolved.style.name} surface fidelity.`,
    castNames ? `CHARACTER CONTINUITY: Preserve character construction, palette, materials, texture placement, and consistent appearance for ${castNames}.` : '',
    `GLOBAL RENDERING & DIRECTION: ${resolved.globalRendering} (${resolved.combinationNote})`,
    `AVOID: ${resolved.avoidConstraints}`,
    'RULES: Silent visual animation suitable for voiceover dubbing. Preserve texture placement and palette between frames. NO embedded text, NO subtitles, NO watermarks, NO abrupt glitchy morphing.',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function generateSceneAnimatedVideo(params: {
  config: ProjectConfig;
  scene: StoryScene;
  characters: CharacterProfile[];
  sourceImage?: { mimeType: string; base64: string };
  references?: MultimodalImageRef[];
  durationSec?: number;
  customMotionPrompt?: string;
}): Promise<{
  buffer: Buffer;
  mimeType: string;
  durationSec: number;
  modelUsed: string;
  motionPromptUsed: string;
  estimatedCostUsd: number;
}> {
  const { config, scene, characters, sourceImage, references = [], customMotionPrompt } = params;
  const ai = getClient();
  const model = 'gemini-omni-1.2-flash';

  const rawDur = params.durationSec ?? Math.round(scene.audioDurationSec ?? scene.durationSec ?? 6);
  const clampedDur = Math.max(3, Math.min(12, Math.round(rawDur)));
  const durationToken = `${clampedDur}s` as
    | '3s'
    | '4s'
    | '5s'
    | '6s'
    | '7s'
    | '8s'
    | '9s'
    | '10s'
    | '11s'
    | '12s';

  const motionPromptUsed = buildSceneVideoMotionPrompt({
    config,
    scene,
    characters,
    customMotionPrompt,
  });

  const inputParts: Array<
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'text'; text: string }
  > = [];

  if (sourceImage) {
    inputParts.push({
      type: 'image',
      mime_type: sourceImage.mimeType,
      data: sourceImage.base64,
    });
  }

  for (const ref of references.slice(0, 2)) {
    inputParts.push({
      type: 'image',
      mime_type: ref.mimeType,
      data: ref.base64,
    });
  }

  inputParts.push({
    type: 'text',
    text: sourceImage
      ? `The first image is the exact starting keyframe to animate smoothly. ${references.length > 0 ? 'Additional images are character/prop consistency references. ' : ''}${motionPromptUsed}`
      : motionPromptUsed,
  });

  try {
    const interaction = await ai.interactions.create(
      {
        model,
        input: inputParts as unknown as string,
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: config.aspectRatio === '9:16' ? '9:16' : '16:9',
          duration: durationToken,
          resolution: '720p',
        } as unknown as Record<string, unknown>,
      },
      { timeout: 300000 }
    );

    const videoPart = interaction.output_video;
    if (videoPart?.data) {
      return {
        buffer: Buffer.from(videoPart.data, 'base64'),
        mimeType: videoPart.mime_type || 'video/mp4',
        durationSec: clampedDur,
        modelUsed: model,
        motionPromptUsed,
        estimatedCostUsd: Number((clampedDur * 0.04).toFixed(3)),
      };
    }

    // Fallback: inspect steps for video output
    for (const step of interaction.steps || []) {
      if (step.type === 'model_output' && Array.isArray(step.content)) {
        const vid = step.content.find((c) => c.type === 'video') as
          | { type: 'video'; data?: string; mime_type?: string }
          | undefined;
        if (vid?.data) {
          return {
            buffer: Buffer.from(vid.data, 'base64'),
            mimeType: vid.mime_type || 'video/mp4',
            durationSec: clampedDur,
            modelUsed: model,
            motionPromptUsed,
            estimatedCostUsd: Number((clampedDur * 0.04).toFixed(3)),
          };
        }
      }
    }

    throw new Error('Gemini Omni Flash completed without returning a video clip. Please refine the motion prompt and retry.');
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (/429|RESOURCE_EXHAUSTED|quota/i.test(rawMsg)) {
      throw new Error(
        'Gemini AI Video quota or billing limit reached (429). Verify a billing-enabled GEMINI_API_KEY is active in Settings > Secrets, or upload an external MP4 clip via BYO Video.'
      );
    }
    if (/403|PERMISSION_DENIED|API_KEY_INVALID/i.test(rawMsg)) {
      throw new Error(
        'Gemini AI Video access denied (403). Check that your billing-enabled GEMINI_API_KEY in Settings > Secrets has Omni Flash video access enabled, or upload an MP4 clip via BYO Video.'
      );
    }
    throw new Error(`AI Video animation failed: ${rawMsg}`);
  }
}

export async function suggestMissingCastOrProp(
  project: StudioProject,
  kind: 'character' | 'prop',
  excludeNames: string[] = []
): Promise<{
  suggestion: {
    kind: 'character' | 'prop';
    name: string;
    roleOrCategory: string;
    prompt: string;
    storyLink: string;
    actNumbers?: number[];
  };
  modelUsed: string;
  estimatedCostUsd: number;
}> {
  const ai = getOptionalClient();
  const cfg = project.config;
  const resolved = resolveProjectDirection(cfg);
  const { style } = resolved;
  const styleLabel = effectiveVisualPromptLabel(resolved);

  const existingChars = project.characters.map((c) => `${c.name} (${c.role})`).join(', ') || 'None';
  const existingProps = (project.props || []).map((p) => `${p.name} (${p.category})`).join(', ') || 'None';
  const excluded = excludeNames.filter(Boolean).join(', ') || 'None';

  const actsText = project.script?.acts?.length
    ? project.script.acts
        .map((a) => `Act ${a.actNumber} — ${a.title}: ${a.beatSummary}\n${a.narrationText.slice(0, 420)}`)
        .join('\n\n')
    : `Topic: ${cfg.topicPrompt || project.title}`;

  const prompt =
    kind === 'character'
      ? `You are an Animation Casting Director. Read this episode's story and suggest ONE brand-new supporting or secondary character mentioned or strongly implied by the story that is NOT YET built in the cast list.

PROJECT:
- Title: ${project.title}
- Channel / Niche: ${cfg.channelName} (${cfg.nicheCategory})
- Visual Style: ${style.code} ${style.name} (${styleLabel})
- Already Built Characters (DO NOT repeat): ${existingChars}
- Previously Suggested Names to Skip (DO NOT repeat): ${excluded}

STORY BY ACT:
${actsText}

Return ONE fresh, vivid, immediately usable character idea in JSON:
- name: short memorable name (2-3 words max)
- roleOrCategory: concise story role (e.g., "Skeptical Village Elder", "Rival Tracker", "Ancient Witness")
- prompt: rich visual character description written cleanly inside the "${styleLabel}" aesthetic (clothing, silhouette, expression, signature item, zero stickman unless style is stickman)
- storyLink: 1 short sentence explaining which beat/act this character elevates
- actNumbers: array of relevant Act numbers (e.g. [2, 3])`
      : `You are an Animation Production Designer. Read this episode's story and suggest ONE brand-new, high-impact story prop (handheld item, clue, tool, sign, creature, or environmental object) that is NOT YET built in the prop list.

PROJECT:
- Title: ${project.title}
- Channel / Niche: ${cfg.channelName} (${cfg.nicheCategory})
- Visual Style: ${style.code} ${style.name} (${styleLabel})
- Existing Cast: ${existingChars}
- Already Built Props (DO NOT repeat): ${existingProps}
- Previously Suggested Names to Skip (DO NOT repeat): ${excluded}

STORY BY ACT:
${actsText}

Return ONE fresh, vivid, story-grounded prop idea in JSON:
- name: concise prop name (2-4 words)
- roleOrCategory: MUST be one of: "Handheld Prop", "Desk / Room Object", "Visual Metaphor Icon", "Sign / Screen / UI", "Vehicle / Creature"
- prompt: crisp visual description of the prop isolated cleanly in the exact "${styleLabel}" aesthetic (material, wear, texture, palette matching the main cast)
- storyLink: 1 short sentence explaining how this prop visually pays off a specific Act beat
- actNumbers: array of relevant Act numbers (e.g. [1, 3])`;

  const { text, modelUsed } = await callDirectorWithFallback(
    ai,
    cfg.directorModel,
    'low',
    prompt,
    {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        roleOrCategory: { type: Type.STRING },
        prompt: { type: Type.STRING },
        storyLink: { type: Type.STRING },
        actNumbers: { type: Type.ARRAY, items: { type: Type.INTEGER } },
      },
      required: ['name', 'roleOrCategory', 'prompt', 'storyLink', 'actNumbers'],
    }
  );

  const rawParsed = JSON.parse(text || '{}') as Record<string, unknown>;
  const unwrapped = (
    (rawParsed.suggestion && typeof rawParsed.suggestion === 'object'
      ? rawParsed.suggestion
      : rawParsed.character && typeof rawParsed.character === 'object'
        ? rawParsed.character
        : rawParsed.prop && typeof rawParsed.prop === 'object'
          ? rawParsed.prop
          : rawParsed.properties && typeof rawParsed.properties === 'object'
            ? rawParsed.properties
            : rawParsed.data && typeof rawParsed.data === 'object'
              ? rawParsed.data
              : Array.isArray(rawParsed) && rawParsed[0] && typeof rawParsed[0] === 'object'
                ? rawParsed[0]
                : rawParsed) || {}
  ) as Record<string, unknown>;

  const rawActs = unwrapped.actNumbers ?? unwrapped.acts;
  const validActs = Array.isArray(rawActs) && rawActs.length > 0
    ? rawActs.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n >= 1)
    : [1];

  const resolvedName = String(
    unwrapped.name || unwrapped.title || (kind === 'character' ? 'Story Witness' : 'Key Story Artifact')
  ).trim();
  const resolvedRoleOrCategory = String(
    unwrapped.roleOrCategory ||
      unwrapped.role ||
      unwrapped.category ||
      (kind === 'character' ? 'Supporting Character' : 'Handheld Prop')
  ).trim();
  const resolvedStoryLink = String(
    unwrapped.storyLink || unwrapped.reason || unwrapped.sceneRelevance || ''
  ).trim();
  const resolvedPrompt = String(
    unwrapped.prompt ||
      unwrapped.visualPrompt ||
      unwrapped.imagePrompt ||
      unwrapped.description ||
      (resolvedName && resolvedStoryLink
        ? `${styleLabel} illustration of ${resolvedName} (${resolvedRoleOrCategory}), ${resolvedStoryLink}`
        : '')
  ).trim();

  return {
    suggestion: {
      kind,
      name: resolvedName,
      roleOrCategory: resolvedRoleOrCategory,
      prompt: resolvedPrompt,
      storyLink: resolvedStoryLink,
      actNumbers: validActs,
    },
    modelUsed,
    estimatedCostUsd: 0.002,
  };
}





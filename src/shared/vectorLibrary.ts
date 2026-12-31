import rawStorycraftManifest from './data/storycraft-manifest.json' with { type: 'json' };
import rawStorycraftRecipes from './data/storycraft-motion-recipes.json' with { type: 'json' };
import rawEverydayManifest from './data/everyday-manifest.json' with { type: 'json' };
import rawEverydayRecipes from './data/everyday-motion-recipes.json' with { type: 'json' };
import type {
  CharacterProfile,
  PaletteConfig,
  ProductionEngine,
  ProjectConfig,
  StoryScene,
  VectorArtKitId,
  VectorAssetCategory,
  VectorAssetManifestEntry,
  VectorAssetPackId,
  VectorCastPlacement,
  VectorExpression,
  VectorFormat,
  VectorGraphicPlacement,
  VectorMotionClip,
  VectorMotionPersonality,
  VectorMotionRecipe,
  VectorPropPlacement,
  VectorSceneChoreography,
} from './types.ts';

export const VECTOR_PACK_BASE_URLS: Record<VectorAssetPackId, string> = {
  'storycraft-50': '/assets/vector-library',
  'everyday-50': '/assets/vector-library-everyday',
};

export const VECTOR_LIBRARY_BASE_URL = VECTOR_PACK_BASE_URLS['storycraft-50'];

export const STORYCRAFT_PALETTE = rawStorycraftManifest.palette as {
  ink: string;
  cream: string;
  teal: string;
  gold: string;
  coral: string;
  navy: string;
  sage: string;
};

export const EVERYDAY_PALETTE = rawEverydayManifest.palette as {
  ink: string;
  cream: string;
  teal: string;
  gold: string;
  coral: string;
  navy: string;
  lime: string;
  purple: string;
};

export const STORYCRAFT_50_ASSETS: VectorAssetManifestEntry[] = (
  rawStorycraftManifest.assets as unknown as VectorAssetManifestEntry[]
).map((a) => ({
  ...a,
  pack: 'storycraft-50' as const,
  family: a.family || 'storycraft-editorial',
}));

export const EVERYDAY_50_ASSETS: VectorAssetManifestEntry[] = (
  rawEverydayManifest.assets as unknown as VectorAssetManifestEntry[]
).map((a) => ({
  ...a,
  pack: 'everyday-50' as const,
}));

/** Unified 100-asset Vector Library (Volume 01: Storycraft 50 + Volume 02: Everyday & Meme 50) */
export const STORYCRAFT_ASSETS: VectorAssetManifestEntry[] = [
  ...STORYCRAFT_50_ASSETS,
  ...EVERYDAY_50_ASSETS,
];

const EXPRESSIVE_STUDIO_RECIPES: VectorMotionRecipe[] = [
  {
    id: 'character-shock-recoil',
    category: 'characters',
    description: 'Startled recoil jump, wide surprised reaction, then animated explanation.',
    durationFrames: 180,
    clips: [
      { type: 'expression', value: 'surprised', startFrame: 0, durationFrames: 75 },
      { type: 'move', target: 'asset-root', from: [0, 0], to: [0, -22], startFrame: 0, durationFrames: 12 },
      { type: 'move', target: 'asset-root', from: [0, -22], to: [0, 0], startFrame: 12, durationFrames: 16 },
      { type: 'rotate', target: 'head', from: 0, to: -10, startFrame: 4, durationFrames: 14 },
      { type: 'rotate', target: 'head', from: -10, to: 3, startFrame: 18, durationFrames: 24 },
      { type: 'blink' },
      { type: 'talk', startFrame: 22, durationFrames: 158 },
      { type: 'idle' },
    ],
  },
  {
    id: 'character-lean-in',
    category: 'characters',
    description: 'Dramatic lean-in toward the camera for secrets, twists, or key reveals.',
    durationFrames: 180,
    clips: [
      { type: 'scale', target: 'asset-root', from: 1, to: 1.09, startFrame: 0, durationFrames: 32, hold: true },
      { type: 'rotate', target: 'torso', from: 0, to: 5, startFrame: 0, durationFrames: 28, hold: true },
      { type: 'nod', startFrame: 30, durationFrames: 45 },
      { type: 'blink' },
      { type: 'talk', startFrame: 8, durationFrames: 170 },
    ],
  },
  {
    id: 'character-celebrate-hop',
    category: 'characters',
    description: 'Upbeat celebratory bounce with happy expression and waving gesture.',
    durationFrames: 150,
    clips: [
      { type: 'expression', value: 'happy', startFrame: 0, durationFrames: 150 },
      { type: 'move', target: 'asset-root', from: [0, 0], to: [0, -28], startFrame: 0, durationFrames: 14 },
      { type: 'move', target: 'asset-root', from: [0, -28], to: [0, 0], startFrame: 14, durationFrames: 14 },
      { type: 'move', target: 'asset-root', from: [0, 0], to: [0, -20], startFrame: 32, durationFrames: 12 },
      { type: 'move', target: 'asset-root', from: [0, -20], to: [0, 0], startFrame: 44, durationFrames: 12 },
      { type: 'wave', startFrame: 6, durationFrames: 90 },
      { type: 'blink' },
      { type: 'idle' },
    ],
  },
  {
    id: 'character-panic-shake',
    category: 'characters',
    description: 'Anxious frantic shake with concerned expression for tense or comedic chaos.',
    durationFrames: 150,
    clips: [
      { type: 'expression', value: 'concerned', startFrame: 0, durationFrames: 150 },
      { type: 'move', target: 'asset-root', from: [-7, 0], to: [7, 0], startFrame: 0, durationFrames: 8 },
      { type: 'move', target: 'asset-root', from: [7, 0], to: [-6, 0], startFrame: 8, durationFrames: 8 },
      { type: 'move', target: 'asset-root', from: [-6, 0], to: [6, 0], startFrame: 16, durationFrames: 8 },
      { type: 'move', target: 'asset-root', from: [6, 0], to: [0, 0], startFrame: 24, durationFrames: 10 },
      { type: 'wave', startFrame: 0, durationFrames: 70 },
      { type: 'talk', startFrame: 10, durationFrames: 140 },
      { type: 'blink' },
    ],
  },
  {
    id: 'character-point-reveal',
    category: 'characters',
    description: 'Presenting gesture pointing toward a featured story prop or diagram.',
    durationFrames: 180,
    clips: [
      { type: 'wave', startFrame: 0, durationFrames: 60 },
      { type: 'nod', startFrame: 45, durationFrames: 45 },
      { type: 'talk', startFrame: 0, durationFrames: 180 },
      { type: 'blink' },
      { type: 'idle' },
    ],
  },
  {
    id: 'prop-stamp-slam',
    category: 'props',
    description: 'Dramatic oversized stamp/prop drop-in slam with impact pulse.',
    durationFrames: 150,
    clips: [
      { type: 'scale', target: 'asset-root', from: 1.55, to: 1, startFrame: 0, durationFrames: 14, hold: true },
      { type: 'fade', target: 'asset-root', from: 0, to: 1, startFrame: 0, durationFrames: 8, hold: true },
      { type: 'rotate', target: 'asset-root', from: -14, to: -4, startFrame: 0, durationFrames: 16, hold: true },
      { type: 'pulse', startFrame: 14, durationFrames: 90 },
    ],
  },
  {
    id: 'prop-orbit-float',
    category: 'props',
    description: 'Smooth floating levitation with gentle tilt and luminous pulse.',
    durationFrames: 180,
    clips: [
      { type: 'move', target: 'asset-root', from: [0, 10], to: [0, -12], startFrame: 0, durationFrames: 45 },
      { type: 'move', target: 'asset-root', from: [0, -12], to: [0, 10], startFrame: 45, durationFrames: 45 },
      { type: 'move', target: 'asset-root', from: [0, 10], to: [0, -10], startFrame: 90, durationFrames: 45 },
      { type: 'move', target: 'asset-root', from: [0, -10], to: [0, 8], startFrame: 135, durationFrames: 45 },
      { type: 'rotate', target: 'asset-root', from: -5, to: 5, startFrame: 0, durationFrames: 90 },
      { type: 'rotate', target: 'asset-root', from: 5, to: -4, startFrame: 90, durationFrames: 90 },
      { type: 'pulse', startFrame: 0, durationFrames: 180 },
    ],
  },
];

/** Unified verified motion recipes across Volume 01, Volume 02 & Expressive Studio Actions */
export const STORYCRAFT_RECIPES: VectorMotionRecipe[] = (() => {
  const merged: VectorMotionRecipe[] = [];
  const seen = new Set<string>();
  const all = [
    ...(rawStorycraftRecipes.recipes as unknown as VectorMotionRecipe[]),
    ...(rawEverydayRecipes.recipes as unknown as VectorMotionRecipe[]),
    ...EXPRESSIVE_STUDIO_RECIPES,
  ];
  for (const r of all) {
    if (!seen.has(r.id)) {
      seen.add(r.id);
      merged.push(r);
    }
  }
  return merged;
})();

export const STORYCRAFT_RECIPE_BASE_FPS = Number(rawStorycraftRecipes.fps) || 30;

export interface VectorFormatSpec {
  id: VectorFormat;
  label: string;
  badge: string;
  description: string;
  mainComponents: string;
  suitableSubjects: string;
  requiresCast: boolean;
  defaultArtKit: VectorArtKitId;
  defaultPersonality: VectorMotionPersonality;
}

export const VECTOR_FORMATS: VectorFormatSpec[] = [
  {
    id: 'animated-character-story',
    label: 'Animated Character Story',
    badge: 'Cutout Cast & Acting',
    description:
      'Rigged cutout characters, reusable environments, interactive props, facial expressions, and narrated gesture acting.',
    mainComponents: 'Rigged characters, layered environments, props, expressions, gesture recipes',
    suitableSubjects: 'Moral tales, historical narratives, gaming stories, everyday skits, surreal comedy',
    requiresCast: true,
    defaultArtKit: 'storycraft-editorial',
    defaultPersonality: 'restrained',
  },
  {
    id: 'animated-explainer',
    label: 'Animated Explainer',
    badge: 'Diagrams & Icons',
    description:
      'Clean visual explanations driven by animated charts, multi-step processes, branching choices, timelines, props, and optional host callouts.',
    mainComponents: 'Icons, charts, process diagrams, comparison panels, timelines, reaction callouts',
    suitableSubjects: 'Education, finance, history, medicine, psychology, productivity',
    requiresCast: false,
    defaultArtKit: 'clean-explainer',
    defaultPersonality: 'diagrammatic',
  },
];

export interface VectorArtKitSpec {
  id: VectorArtKitId;
  pack: VectorAssetPackId;
  family: string;
  label: string;
  badge: string;
  description: string;
  outlineStyle: string;
  motionPersonality: VectorMotionPersonality;
  palette: PaletteConfig;
  defaultEnvironmentId: string;
  defaultCharacterIds: string[];
}

export const VECTOR_ART_KITS: VectorArtKitSpec[] = [
  {
    id: 'storycraft-editorial',
    pack: 'storycraft-50',
    family: 'storycraft-editorial',
    label: 'Storycraft Editorial Storybook',
    badge: 'Vol 01 · Storycraft',
    description:
      'Warm flat outlined storybook & historical world with charcoal-green ink contours, cream paper, teal, ochre, coral, and sage.',
    outlineStyle: 'Uniform charcoal-green contour, flat editorial fills, warm historical staging',
    motionPersonality: 'restrained',
    palette: {
      background: '#F6EEDB',
      surface: '#EAE0C8',
      ink: '#263735',
      accent: '#EBA94D',
      captionText: '#FFFDF7',
      captionOutline: '#1E2B2A',
    },
    defaultEnvironmentId: 'env-01-sunlit-courtyard',
    defaultCharacterIds: ['cha-02-merchant-ochre', 'cha-03-traveler-navy'],
  },
  {
    id: 'clean-explainer',
    pack: 'storycraft-50',
    family: 'storycraft-editorial',
    label: 'Clean Editorial Explainer',
    badge: 'Vol 01 · Diagrams',
    description:
      'Crisp cream-and-teal editorial staging designed for visual metaphors, charts, timelines, cause-and-effect flows, and optional presenter cut-ins.',
    outlineStyle: 'Clean vector outlines, high-contrast semantic accents, generous caption clearance',
    motionPersonality: 'diagrammatic',
    palette: {
      background: '#F7F5EE',
      surface: '#FFFFFF',
      ink: '#263735',
      accent: '#357B78',
      captionText: '#FFFFFF',
      captionOutline: '#1F2F2E',
    },
    defaultEnvironmentId: 'env-04-reading-library',
    defaultCharacterIds: ['cha-01-narrator-teal', 'cha-07-researcher-plum'],
  },
  {
    id: 'everyday-cartoon',
    pack: 'everyday-50',
    family: 'everyday-cartoon',
    label: 'Everyday Skit & Gaming',
    badge: 'Vol 02 · Modern',
    description:
      'Bright rounded everyday cartoon cast (Hoodie Friend, Office Worker, Campus Student, Streamer) across modern bedrooms, classrooms, offices, and parks.',
    outlineStyle: 'Thick navy outlines, bright coordinated colors, expressive eyes & reaction accents',
    motionPersonality: 'elastic',
    palette: {
      background: '#FFF8ED',
      surface: '#EEF2FF',
      ink: '#192139',
      accent: '#FF758A',
      captionText: '#FFFFFF',
      captionOutline: '#192139',
    },
    defaultEnvironmentId: 'm2-env-01-gaming-bedroom',
    defaultCharacterIds: ['m2-cha-11-hoodie-friend', 'm2-cha-14-streamer-creator'],
  },
  {
    id: 'block-world-2d',
    pack: 'everyday-50',
    family: 'block-avatar',
    label: 'Block Avatar Cutout',
    badge: 'Vol 02 · Gaming',
    description:
      'Modular block-avatar 2D cutouts (Rookie, Gamer, Builder, Skater, Cyber, Explorer) staged in the Block Game Lobby and Neon Challenge Arena.',
    outlineStyle: 'Broad rectangular limbs, flat game-world colors, crisp reaction badges & mystery props',
    motionPersonality: 'elastic',
    palette: {
      background: '#EEF4FF',
      surface: '#DCE7FF',
      ink: '#192139',
      accent: '#39C8BF',
      captionText: '#FFFFFF',
      captionOutline: '#192139',
    },
    defaultEnvironmentId: 'm2-env-07-block-game-lobby',
    defaultCharacterIds: ['m2-cha-01-block-rookie', 'm2-cha-02-block-gamer'],
  },
  {
    id: 'minimal-stick',
    pack: 'everyday-50',
    family: 'stickman',
    label: 'Stickman Explainer & Comedy',
    badge: 'Vol 02 · Stickman',
    description:
      'Clean navy/black stick-figure cast (Classic, Confident, Panicked, Office Stick) with generous negative space, bold gestures, and punchy comedic timing.',
    outlineStyle: 'Simple stick anatomy, minimal visual clutter, readable props & instant silhouettes',
    motionPersonality: 'elastic',
    palette: {
      background: '#FFFBF2',
      surface: '#F4F2EC',
      ink: '#192139',
      accent: '#4B65D7',
      captionText: '#FFFFFF',
      captionOutline: '#192139',
    },
    defaultEnvironmentId: 'm2-env-03-open-office',
    defaultCharacterIds: ['m2-cha-07-stick-classic', 'm2-cha-09-stick-panicked'],
  },
  {
    id: 'surreal-mascot',
    pack: 'everyday-50',
    family: 'surreal-mascot',
    label: 'Surreal Mascot Comedy',
    badge: 'Vol 02 · Meme',
    description:
      'Original surreal mascots (Toast Buddy, Space Duck, Cactus Roommate, Antenna Potato, Skater Capybara, Pocket Robot) built for absurd comedy & Shorts.',
    outlineStyle: 'One unmistakable visual-joke silhouette per character, vibrant pop accents & reaction effects',
    motionPersonality: 'theatrical',
    palette: {
      background: '#FFF8ED',
      surface: '#F6EEFF',
      ink: '#192139',
      accent: '#FFCA48',
      captionText: '#FFFFFF',
      captionOutline: '#192139',
    },
    defaultEnvironmentId: 'm2-env-06-colorful-sidewalk',
    defaultCharacterIds: ['m2-cha-15-toast-buddy', 'm2-cha-19-skater-capybara'],
  },
];

export const VECTOR_MOTION_PERSONALITIES: Array<{
  id: VectorMotionPersonality;
  label: string;
  desc: string;
}> = [
  { id: 'restrained', label: 'Restrained', desc: 'Calm narration-led acting, gentle blinks & purposeful gestures' },
  { id: 'diagrammatic', label: 'Diagrammatic', desc: 'Crisp staged reveals, stepped bars, clear process progression' },
  { id: 'elastic', label: 'Elastic', desc: 'Lively bounce, snappy pop-ins, upbeat comedic timing' },
  { id: 'theatrical', label: 'Theatrical', desc: 'Expressive nods, dramatic pauses, strong reaction beats' },
];

export const VECTOR_EXPRESSIONS: Array<{ id: VectorExpression; label: string }> = [
  { id: 'neutral', label: 'Neutral' },
  { id: 'happy', label: 'Happy / Relief' },
  { id: 'talk', label: 'Talking' },
  { id: 'concerned', label: 'Concerned' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'sad', label: 'Sad / Reflective' },
];

export function getProjectProductionEngine(
  config?: Pick<ProjectConfig, 'productionEngine'> | null
): ProductionEngine {
  return config?.productionEngine === 'vector-animation' ? 'vector-animation' : 'generated-media';
}

export function isVectorProject(
  config?: Pick<ProjectConfig, 'productionEngine'> | null
): boolean {
  return getProjectProductionEngine(config) === 'vector-animation';
}

export function getVectorArtKitById(id?: VectorArtKitId): VectorArtKitSpec {
  return VECTOR_ART_KITS.find((k) => k.id === id) ?? VECTOR_ART_KITS[0];
}

export function getVectorFormatById(id?: VectorFormat): VectorFormatSpec {
  return VECTOR_FORMATS.find((f) => f.id === id) ?? VECTOR_FORMATS[0];
}

export function getVectorAssetById(id?: string): VectorAssetManifestEntry | undefined {
  if (!id) return undefined;
  return STORYCRAFT_ASSETS.find((a) => a.id === id);
}

export function getVectorAssetsByCategory(
  category: VectorAssetCategory,
  pack?: VectorAssetPackId | 'all'
): VectorAssetManifestEntry[] {
  return STORYCRAFT_ASSETS.filter(
    (a) => a.category === category && (!pack || pack === 'all' || a.pack === pack)
  );
}

export function getVectorGraphicsAndEffects(
  pack?: VectorAssetPackId | 'all'
): VectorAssetManifestEntry[] {
  return STORYCRAFT_ASSETS.filter(
    (a) =>
      (a.category === 'graphics' || a.category === 'effects') &&
      (!pack || pack === 'all' || a.pack === pack)
  );
}

export function getMotionRecipeById(id?: string): VectorMotionRecipe | undefined {
  if (!id) return undefined;
  return STORYCRAFT_RECIPES.find((r) => r.id === id);
}

export function getRecipesForAsset(asset: VectorAssetManifestEntry): VectorMotionRecipe[] {
  return STORYCRAFT_RECIPES.filter(
    (r) =>
      r.asset === asset.id ||
      (!r.asset &&
        (r.category === asset.category ||
          (asset.category === 'effects' && r.category === 'props') ||
          (asset.category === 'graphics' && r.category === 'props')))
  );
}

export function getVectorAssetSvgUrl(asset: VectorAssetManifestEntry | string): string {
  const entry = typeof asset === 'string' ? getVectorAssetById(asset) : asset;
  if (!entry) return '';
  const baseUrl = VECTOR_PACK_BASE_URLS[entry.pack || 'storycraft-50'];
  return `${baseUrl}/${entry.path}`;
}

export function getVectorAssetPreviewUrl(
  asset: VectorAssetManifestEntry | string,
  variant: 'card' | 'mini' = 'card'
): string {
  const entry = typeof asset === 'string' ? getVectorAssetById(asset) : asset;
  if (!entry) return '';
  const baseUrl = VECTOR_PACK_BASE_URLS[entry.pack || 'storycraft-50'];
  return `${baseUrl}/${variant === 'mini' ? entry.mini : entry.preview}`;
}

/**
 * Per INTEGRATION.md: motion-recipes.json is authored at 30 fps.
 * Rescale every startFrame, durationFrames, and periodFrames by projectFps / 30
 * so real-world timing stays identical across 24 fps and 30 fps projects.
 */
export function rescaleMotionClipsForFps(
  clips: VectorMotionClip[],
  projectFps: number
): VectorMotionClip[] {
  if (!clips.length || projectFps === STORYCRAFT_RECIPE_BASE_FPS) return clips;
  const ratio = projectFps / STORYCRAFT_RECIPE_BASE_FPS;
  return clips.map((c) => ({
    ...c,
    ...(typeof c.startFrame === 'number'
      ? { startFrame: Math.max(0, Math.round(c.startFrame * ratio)) }
      : {}),
    ...(typeof c.durationFrames === 'number'
      ? { durationFrames: Math.max(1, Math.round(c.durationFrames * ratio)) }
      : {}),
    ...(typeof c.periodFrames === 'number'
      ? { periodFrames: Math.max(4, Math.round(c.periodFrames * ratio)) }
      : {}),
  }));
}

export function resolveClipsForPlacement(params: {
  recipeId?: string;
  clips?: VectorMotionClip[];
  expression?: VectorExpression;
  projectFps: number;
}): VectorMotionClip[] {
  const base: VectorMotionClip[] = [];
  if (params.expression && params.expression !== 'neutral') {
    base.push({
      type: 'expression',
      value: params.expression,
      startFrame: 0,
      durationFrames: 30,
      hold: true,
    });
  }
  if (params.recipeId) {
    const recipe = getMotionRecipeById(params.recipeId);
    if (recipe) {
      base.push(...recipe.clips);
    }
  }
  if (Array.isArray(params.clips) && params.clips.length > 0) {
    base.push(...params.clips);
  }
  return rescaleMotionClipsForFps(base, params.projectFps);
}

/**
 * Compact AI Director inventory summary (combining Volume 01 AI-GUIDANCE.md + Volume 02 STYLE-FAMILIES.md)
 * so the text model selects ONLY verified asset IDs and implemented motion recipes while keeping style families coherent.
 */
export function buildVectorAiCatalogSummary(artKitId?: VectorArtKitId): string {
  const activeKit = getVectorArtKitById(artKitId);
  const byCat = (cat: VectorAssetCategory) =>
    STORYCRAFT_ASSETS.filter((a) => a.category === cat)
      .map(
        (a) =>
          `  - ${a.id} [${a.pack === 'everyday-50' ? a.family || 'everyday-50' : 'storycraft'}] ("${a.title}"): ${a.description}`
      )
      .join('\n');

  const recipes = STORYCRAFT_RECIPES.map(
    (r) =>
      `  - ${r.id} (${r.asset ? `for ${r.asset}` : r.category || 'general'}, ${r.durationFrames}f @30fps): ${r.description}`
  ).join('\n');

  return [
    `ACTIVE VECTOR ART KIT: ${activeKit.label} (pack: ${activeKit.pack}, primary family: ${activeKit.family})`,
    'STYLE FAMILY COHERENCE RULES (STYLE-FAMILIES.md):',
    '- Keep style families coherent within a sequence! Pair block-avatar characters with m2-env-07-block-game-lobby or m2-env-08-neon-challenge-arena; pair everyday-cartoon cast with modern rooms/street/park; pair stickman cast with clean backdrops or subtle offices; pair surreal-mascot cast (Toast Buddy, Space Duck, Cactus Roommate, Antenna Potato, Skater Capybara, Pocket Robot) with stable silhouettes; pair Storycraft 50 historical/editorial cast with Storycraft 50 environments.',
    '- Crossovers (e.g., a stickman narrator interviewing a block avatar) are allowed only when intentional—preserve each character’s native construction without silently morphing them.',
    '- Reaction effects (m2-eff-01..m2-eff-06): use briefly to accent ONE real story beat (reveal -> emphasize -> remove); never stack multiple effects over a character face.',
    '',
    'VERIFIED 100-ASSET VECTOR LIBRARY (USE ONLY THESE EXACT IDS):',
    'CHARACTERS (28 front-view cutout rigs, viewBox 512x768):',
    byCat('characters'),
    'ENVIRONMENTS (16 layered 16:9 plates, viewBox 1600x900):',
    byCat('environments'),
    'PROPS (40 reusable objects with named parts & anchors, viewBox 512x512):',
    byCat('props'),
    'EXPLAINER GRAPHICS (10 diagrams/charts/timelines, viewBox 512x512 — put in graphics[]):',
    byCat('graphics'),
    'REACTION EFFECTS (6 comedy/gaming accents, viewBox 512x512 — put in graphics[]):',
    byCat('effects'),
    'IMPLEMENTED MOTION RECIPES (22 verified recipeId strings):',
    recipes,
    'SUPPORTED EXPRESSIONS: neutral, happy, sad, concerned, talk, surprised.',
    'SUPPORTED LOW-LEVEL CLIP TYPES: move, rotate, fade, scale, idle, blink, talk, expression, nod, wave, walk, pulse.',
  ].join('\n');
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

const VALID_CLIP_TYPES = new Set([
  'move',
  'rotate',
  'fade',
  'scale',
  'idle',
  'blink',
  'talk',
  'expression',
  'nod',
  'wave',
  'walk',
  'pulse',
]);

const VALID_EXPRESSIONS = new Set<VectorExpression>([
  'neutral',
  'happy',
  'sad',
  'concerned',
  'talk',
  'surprised',
]);

const VALID_ART_KIT_IDS = new Set<VectorArtKitId>([
  'storycraft-editorial',
  'clean-explainer',
  'minimal-stick',
  'everyday-cartoon',
  'block-world-2d',
  'surreal-mascot',
]);

function sanitizeClips(raw: unknown): VectorMotionClip[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .filter((c) => typeof c.type === 'string' && VALID_CLIP_TYPES.has(c.type))
    .map((c) => ({
      type: c.type as VectorMotionClip['type'],
      ...(typeof c.target === 'string' ? { target: c.target } : {}),
      ...(typeof c.startFrame === 'number' ? { startFrame: Math.max(0, Math.round(c.startFrame)) } : {}),
      ...(typeof c.durationFrames === 'number'
        ? { durationFrames: Math.max(1, Math.round(c.durationFrames)) }
        : {}),
      ...(typeof c.from === 'number' || Array.isArray(c.from) ? { from: c.from as number | [number, number] } : {}),
      ...(typeof c.to === 'number' || Array.isArray(c.to) ? { to: c.to as number | [number, number] } : {}),
      ...(Array.isArray(c.pivot) && c.pivot.length === 2
        ? { pivot: [Number(c.pivot[0]) || 0, Number(c.pivot[1]) || 0] as [number, number] }
        : {}),
      ...(typeof c.value === 'string' ? { value: c.value } : {}),
      ...(typeof c.hold === 'boolean' ? { hold: c.hold } : {}),
      ...(typeof c.strength === 'number' ? { strength: clampNum(c.strength, 0.1, 3, 1) } : {}),
      ...(typeof c.periodFrames === 'number' ? { periodFrames: Math.max(10, Math.round(c.periodFrames)) } : {}),
    }));
}

/**
 * Validates and normalizes AI-produced or user-edited choreography so every assetId,
 * recipeId, expression, coordinate, and zIndex is guaranteed safe to render deterministically.
 */
export function validateAndNormalizeChoreography(
  raw: unknown,
  fallback: VectorSceneChoreography,
  customAssetIds: string[] = []
): VectorSceneChoreography {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const validIds = new Set([...STORYCRAFT_ASSETS.map((a) => a.id), ...customAssetIds]);

  const envId =
    typeof obj.environmentId === 'string' && validIds.has(obj.environmentId)
      ? obj.environmentId
      : obj.environmentId === ''
        ? undefined
        : fallback.environmentId;

  const cast: VectorCastPlacement[] = Array.isArray(obj.cast)
    ? obj.cast
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => {
          const assetId =
            typeof item.assetId === 'string' && validIds.has(item.assetId)
              ? item.assetId
              : fallback.cast[0]?.assetId || 'cha-01-narrator-teal';
          const recipeId =
            typeof item.recipeId === 'string' && getMotionRecipeById(item.recipeId)
              ? item.recipeId
              : 'character-talk';
          const expr =
            typeof item.expression === 'string' && VALID_EXPRESSIONS.has(item.expression as VectorExpression)
              ? (item.expression as VectorExpression)
              : 'neutral';
          return {
            instanceId:
              typeof item.instanceId === 'string' && /^[a-zA-Z][\w-]*$/.test(item.instanceId)
                ? item.instanceId
                : `cast_${idx + 1}`,
            assetId,
            label: typeof item.label === 'string' ? item.label : undefined,
            x: clampNum(item.x, 8, 92, idx === 0 ? 34 : 66),
            y: clampNum(item.y, 45, 98, 88),
            scale: clampNum(item.scale, 0.35, 1.8, 0.85),
            flipX: Boolean(item.flipX),
            zIndex: clampNum(item.zIndex, 10, 80, 30 + idx * 2),
            expression: expr,
            recipeId,
            clips: sanitizeClips(item.clips),
          };
        })
    : fallback.cast;

  const props: VectorPropPlacement[] = Array.isArray(obj.props)
    ? obj.props
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .filter((item) => typeof item.assetId === 'string' && validIds.has(item.assetId))
        .map((item, idx) => {
          const assetId = String(item.assetId);
          const recipeId =
            typeof item.recipeId === 'string' && getMotionRecipeById(item.recipeId)
              ? item.recipeId
              : 'prop-enter';
          const attachRaw =
            item.attachTo && typeof item.attachTo === 'object'
              ? (item.attachTo as Record<string, unknown>)
              : null;
          const attachTo =
            attachRaw &&
            typeof attachRaw.castInstanceId === 'string' &&
            (attachRaw.anchor === 'left-hand' ||
              attachRaw.anchor === 'right-hand' ||
              attachRaw.anchor === 'head')
              ? {
                  castInstanceId: attachRaw.castInstanceId,
                  anchor: attachRaw.anchor as 'left-hand' | 'right-hand' | 'head',
                }
              : undefined;
          return {
            instanceId:
              typeof item.instanceId === 'string' && /^[a-zA-Z][\w-]*$/.test(item.instanceId)
                ? item.instanceId
                : `prop_${idx + 1}`,
            assetId,
            label: typeof item.label === 'string' ? item.label : undefined,
            x: clampNum(item.x, 5, 95, 50),
            y: clampNum(item.y, 12, 92, 62),
            scale: clampNum(item.scale, 0.25, 1.8, 0.55),
            rotation: clampNum(item.rotation, -180, 180, 0),
            zIndex: clampNum(item.zIndex, 10, 90, 45 + idx),
            ...(attachTo ? { attachTo } : {}),
            recipeId,
            clips: sanitizeClips(item.clips),
          };
        })
    : fallback.props;

  const graphics: VectorGraphicPlacement[] = Array.isArray(obj.graphics)
    ? obj.graphics
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .filter((item) => typeof item.assetId === 'string' && validIds.has(item.assetId))
        .map((item, idx) => {
          const assetId = String(item.assetId);
          const recipeId =
            typeof item.recipeId === 'string' && getMotionRecipeById(item.recipeId)
              ? item.recipeId
              : assetId === 'gra-01-growth-chart'
                ? 'chart-grow'
                : assetId === 'gra-03-three-step-process'
                  ? 'process-reveal'
                  : assetId === 'm2-eff-06-level-up-badge'
                    ? 'level-up-pop'
                    : assetId === 'm2-eff-02-action-speedlines'
                      ? 'speedline-sweep'
                      : assetId === 'm2-eff-05-choice-cards'
                        ? 'choice-emphasis'
                        : 'prop-enter';
          return {
            instanceId:
              typeof item.instanceId === 'string' && /^[a-zA-Z][\w-]*$/.test(item.instanceId)
                ? item.instanceId
                : `graphic_${idx + 1}`,
            assetId,
            label: typeof item.label === 'string' ? item.label : undefined,
            x: clampNum(item.x, 10, 90, 50),
            y: clampNum(item.y, 15, 85, 44),
            scale: clampNum(item.scale, 0.35, 2.0, 0.9),
            zIndex: clampNum(item.zIndex, 20, 95, 65 + idx),
            recipeId,
            clips: sanitizeClips(item.clips),
            overlayLabels: Array.isArray(item.overlayLabels)
              ? item.overlayLabels.map((s) => String(s)).filter(Boolean).slice(0, 6)
              : undefined,
          };
        })
    : fallback.graphics;

  const camRaw =
    obj.camera && typeof obj.camera === 'object' ? (obj.camera as Record<string, unknown>) : null;

  return {
    engine: 'vector',
    artKitId:
      typeof obj.artKitId === 'string' && VALID_ART_KIT_IDS.has(obj.artKitId as VectorArtKitId)
        ? (obj.artKitId as VectorArtKitId)
        : fallback.artKitId,
    format:
      obj.format === 'animated-explainer' || obj.format === 'animated-character-story'
        ? obj.format
        : fallback.format,
    motionPersonality: fallback.motionPersonality,
    environmentId: envId,
    backgroundColor:
      typeof obj.backgroundColor === 'string' && obj.backgroundColor.trim()
        ? obj.backgroundColor.trim()
        : fallback.backgroundColor,
    cast,
    props,
    graphics,
    camera: camRaw
      ? {
          startZoom: clampNum(camRaw.startZoom, 0.9, 1.35, 1),
          endZoom: clampNum(camRaw.endZoom, 0.9, 1.35, 1.04),
          panX: clampNum(camRaw.panX, -15, 15, 0),
          panY: clampNum(camRaw.panY, -10, 10, 0),
        }
      : fallback.camera,
    ambientFx:
      typeof obj.ambientFx === 'string' &&
      ['none', 'bubbles', 'embers', 'dust', 'sparkles', 'speed-lines', 'spotlight'].includes(
        obj.ambientFx
      )
        ? (obj.ambientFx as VectorSceneChoreography['ambientFx'])
        : fallback.ambientFx,
    cameraPunchAt:
      typeof obj.cameraPunchAt === 'number' && Number.isFinite(obj.cameraPunchAt)
        ? Math.max(0.15, Math.min(0.85, obj.cameraPunchAt))
        : fallback.cameraPunchAt,
    missingCapabilities: Array.isArray(obj.missingCapabilities)
      ? obj.missingCapabilities.map((m) => String(m)).filter(Boolean).slice(0, 6)
      : undefined,
  };
}

/**
 * Deterministic fallback choreography builder supporting BOTH Volume 01 (Storycraft 50)
 * and Volume 02 (Everyday & Meme 50) art kits and style families.
 */
export function buildDefaultVectorChoreography(
  scene: Partial<StoryScene>,
  config: ProjectConfig,
  characters: CharacterProfile[] = []
): VectorSceneChoreography {
  const format: VectorFormat = config.vectorFormat || 'animated-character-story';
  const artKit = getVectorArtKitById(config.vectorArtKit);
  const text = `${scene.title || ''} ${scene.visualDescription || ''} ${scene.narration || ''}`.toLowerCase();
  const idx = Math.max(0, (scene.index || 1) - 1);
  const isEverydayPack = artKit.pack === 'everyday-50';

  // Pick a context-matched environment respecting pack/style family
  let environmentId = artKit.defaultEnvironmentId;
  if (isEverydayPack) {
    if (/\b(arena|boss|neon|challenge|battle|tournament|level)\b/.test(text)) {
      environmentId = 'm2-env-08-neon-challenge-arena';
    } else if (/\b(lobby|roblox|block|obby|spawn|game world)\b/.test(text)) {
      environmentId = 'm2-env-07-block-game-lobby';
    } else if (/\b(bedroom|stream|gaming|setup|monitor|console)\b/.test(text)) {
      environmentId = 'm2-env-01-gaming-bedroom';
    } else if (/\b(school|class|teacher|exam|campus|homework|student)\b/.test(text)) {
      environmentId = 'm2-env-02-classroom';
    } else if (/\b(office|boss|meeting|desk|job|work|monday)\b/.test(text)) {
      environmentId = 'm2-env-03-open-office';
    } else if (/\b(store|shop|market|snack|grocer|buy|checkout)\b/.test(text)) {
      environmentId = 'm2-env-04-mini-market';
    } else if (/\b(park|bench|outside|tree|walk|chill)\b/.test(text)) {
      environmentId = 'm2-env-05-neighborhood-park';
    } else if (/\b(street|sidewalk|city|skate|run)\b/.test(text)) {
      environmentId = 'm2-env-06-colorful-sidewalk';
    }
  } else {
    if (/\b(market|shop|trade|merchant|stall|coin|price|buy|sell)\b/.test(text)) {
      environmentId = 'env-02-market-stalls';
    } else if (/\b(desert|road|travel|journey|dune|walk|path|caravan)\b/.test(text)) {
      environmentId = 'env-03-desert-road';
    } else if (/\b(book|library|study|scholar|read|research|knowledge|history|scroll)\b/.test(text)) {
      environmentId = 'env-04-reading-library';
    } else if (/\b(home|house|room|family|interior|table|evening|sit)\b/.test(text)) {
      environmentId = 'env-05-village-interior';
    } else if (/\b(street|city|modern|neighborhood|store|app|phone|economy)\b/.test(text)) {
      environmentId = 'env-06-neighborhood-street';
    } else if (/\b(forest|wood|tree|nature|garden|quiet)\b/.test(text)) {
      environmentId = 'env-07-woodland-path';
    } else if (/\b(river|water|bridge|calm|reflection|bank)\b/.test(text)) {
      environmentId = 'env-08-riverside';
    }
  }

  // Explainer format: prioritize animated diagrams/charts + optional presenter
  if (format === 'animated-explainer') {
    let graphicAssetId = 'gra-03-three-step-process';
    let graphicRecipeId = 'process-reveal';
    if (/\b(grow|chart|percent|increase|rise|money|profit|metric|stat|data)\b/.test(text)) {
      graphicAssetId = 'gra-01-growth-chart';
      graphicRecipeId = 'chart-grow';
    } else if (/\b(vs|versus|compare|before|after|option|difference|contrast)\b/.test(text)) {
      graphicAssetId = isEverydayPack ? 'm2-eff-05-choice-cards' : 'gra-02-comparison-panels';
      graphicRecipeId = isEverydayPack ? 'choice-emphasis' : 'prop-enter';
    } else if (/\b(choice|decide|branch|either|path|fork|consequence)\b/.test(text)) {
      graphicAssetId = 'gra-04-branching-choice';
      graphicRecipeId = 'prop-enter';
    } else if (/\b(timeline|year|century|history|stage|milestone|era)\b/.test(text)) {
      graphicAssetId = 'gra-05-story-timeline';
      graphicRecipeId = 'prop-enter';
    } else if (/\b(cause|effect|result|because|trigger|leads to)\b/.test(text)) {
      graphicAssetId = 'gra-06-cause-and-effect';
      graphicRecipeId = 'prop-enter';
    } else if (/\b(level up|win|upgrade|trophy|bonus)\b/.test(text)) {
      graphicAssetId = 'm2-eff-06-level-up-badge';
      graphicRecipeId = 'level-up-pop';
    } else if (/\b(why|question|wonder|secret|mystery|how)\b/.test(text)) {
      graphicAssetId = 'gra-08-question-bubble';
      graphicRecipeId = 'prop-enter';
    } else if (/\b(payoff|answer|insight|discover|reveal|aha)\b/.test(text)) {
      graphicAssetId = 'gra-09-reveal-spark';
      graphicRecipeId = 'prop-enter';
    }

    const hostRigId = characters[0]?.vectorRigAssetId || artKit.defaultCharacterIds[0] || 'cha-01-narrator-teal';
    const includeHost = idx % 2 === 0;
    return {
      engine: 'vector',
      artKitId: artKit.id,
      format,
      environmentId: idx === 0 && artKit.id !== 'minimal-stick' ? environmentId : undefined,
      backgroundColor: config.palette?.background || artKit.palette.background,
      cast: includeHost
        ? [
            {
              instanceId: 'host_1',
              assetId: hostRigId,
              label: characters[0]?.name || 'Narrator',
              x: 24,
              y: 88,
              scale: 0.78,
              zIndex: 30,
              expression: 'happy',
              recipeId: idx === 0 ? 'character-wave' : 'character-talk',
              clips: [],
            },
          ]
        : [],
      props: [],
      graphics: [
        {
          instanceId: 'diagram_1',
          assetId: graphicAssetId,
          label: scene.title || 'Explainer Diagram',
          x: includeHost ? 64 : 50,
          y: 46,
          scale: includeHost ? 0.95 : 1.15,
          zIndex: 55,
          recipeId: graphicRecipeId,
          clips: [],
          overlayLabels: scene.highlightWord ? [scene.highlightWord] : undefined,
        },
      ],
      camera: { startZoom: 1, endZoom: 1.03, panX: 0, panY: 0 },
    };
  }

  // Character story format: stage 1 or 2 rigged characters + relevant prop & optional single reaction effect
  const castRigs = characters
    .map((c) => ({ name: c.name, rigId: c.vectorRigAssetId }))
    .filter((c): c is { name: string; rigId: string } => Boolean(c.rigId && getVectorAssetById(c.rigId)));

  const rig1 = castRigs[0]?.rigId || artKit.defaultCharacterIds[0] || 'cha-02-merchant-ochre';
  const rig2 = castRigs[1]?.rigId || artKit.defaultCharacterIds[1] || 'cha-03-traveler-navy';
  const useTwoCast =
    castRigs.length >= 2 ||
    /\b(two|both|talk|ask|reply|offer|give|receive|merchant|traveler|friend|elder|vs|versus|duel)\b/.test(text);

  const cast: VectorCastPlacement[] = useTwoCast
    ? [
        {
          instanceId: 'char_left',
          assetId: rig1,
          label: castRigs[0]?.name || 'Character 1',
          x: 33,
          y: 88,
          scale: 0.86,
          zIndex: 30,
          expression: 'talk',
          recipeId: idx === 0 ? 'character-wave' : 'character-talk',
          clips: [],
        },
        {
          instanceId: 'char_right',
          assetId: rig2,
          label: castRigs[1]?.name || 'Character 2',
          x: 67,
          y: 88,
          scale: 0.86,
          zIndex: 32,
          expression: scene.shotFunction === 'reaction' ? 'surprised' : 'neutral',
          recipeId: scene.shotFunction === 'reaction' ? 'character-react' : 'character-nod',
          clips: [],
        },
      ]
    : [
        {
          instanceId: 'char_lead',
          assetId: rig1,
          label: castRigs[0]?.name || 'Lead',
          x: 50,
          y: 88,
          scale: 0.9,
          zIndex: 30,
          expression: 'talk',
          recipeId: /\b(walk|journey|travel|road|run)\b/.test(text) ? 'character-walk' : 'character-talk',
          clips: [],
        },
      ];

  let propId: string | null = null;
  let propRecipeId = 'prop-enter';
  if (isEverydayPack) {
    if (/\b(button|press|trap|red button|trigger)\b/.test(text)) {
      propId = 'm2-pro-15-big-red-button';
      propRecipeId = 'button-press';
    } else if (/\b(gift|present|surprise|box|prize)\b/.test(text)) {
      propId = 'm2-pro-12-surprise-gift';
      propRecipeId = 'gift-lid-lift';
    } else if (/\b(alarm|clock|late|monday|morning|time)\b/.test(text)) {
      propId = 'm2-pro-09-alarm-clock';
      propRecipeId = 'clock-hand-turn';
    } else if (/\b(phone|text|notification|ping|dm|message)\b/.test(text)) {
      propId = 'm2-pro-03-smartphone';
      propRecipeId = 'phone-notification';
    } else if (/\b(game|controller|play|console|boss)\b/.test(text)) {
      propId = 'm2-pro-01-game-controller';
      propRecipeId = 'controller-buttons';
    } else if (/\b(mystery|cube|secret|loot|question)\b/.test(text)) {
      propId = 'm2-pro-16-mystery-cube';
      propRecipeId = 'mystery-cube-reveal';
    } else if (/\b(trophy|win|first place|champion)\b/.test(text)) {
      propId = 'm2-pro-11-winner-trophy';
    } else if (/\b(pizza|food|snack|eat)\b/.test(text)) {
      propId = 'm2-pro-06-pizza-slice';
    }
  } else {
    if (/\b(bowl|food|meal|empty|eat|share)\b/.test(text)) propId = 'pro-03-serving-bowl';
    else if (/\b(scroll|letter|message|decree|script|verse)\b/.test(text)) {
      propId = 'pro-02-open-scroll';
      propRecipeId = 'scroll-writing-reveal';
    } else if (/\b(book|story|read|page)\b/.test(text)) propId = 'pro-01-bound-book';
    else if (/\b(coin|gold|money|wealth|debt|price)\b/.test(text)) propId = 'pro-04-coin-stacks';
    else if (/\b(lantern|night|dark|light|lamp)\b/.test(text)) propId = 'pro-06-travel-lantern';
    else if (/\b(jar|water|clay|oil)\b/.test(text)) {
      propId = 'pro-07-clay-jar';
      propRecipeId = 'jar-lid-lift';
    } else if (/\b(compass|direction|lost|north)\b/.test(text)) {
      propId = 'pro-20-compass';
      propRecipeId = 'compass-needle';
    } else if (/\b(scale|justice|fair|weigh|balance)\b/.test(text)) propId = 'pro-21-balance-scales';
    else if (/\b(key|lock|secret|door)\b/.test(text)) propId = 'pro-09-brass-key';
    else if (/\b(chest|treasure|box)\b/.test(text)) propId = 'pro-10-treasure-chest';
  }

  const props: VectorPropPlacement[] = propId
    ? [
        {
          instanceId: 'prop_1',
          assetId: propId,
          x: useTwoCast ? 50 : 72,
          y: 66,
          scale: 0.44,
          zIndex: 45,
          recipeId: propRecipeId,
          clips: [],
        },
      ]
    : [];

  return {
    engine: 'vector',
    artKitId: artKit.id,
    format,
    motionPersonality: config.vectorMotionPersonality || artKit.motionPersonality,
    environmentId: artKit.id === 'minimal-stick' ? undefined : environmentId,
    backgroundColor: config.palette?.background || artKit.palette.background,
    cast,
    props,
    graphics: [],
    camera: {
      startZoom: 1,
      endZoom: scene.cameraMotion === 'zoom-out' ? 0.96 : 1.07,
      panX:
        scene.cameraMotion === 'pan-right'
          ? 3.5
          : scene.cameraMotion === 'pan-left'
            ? -3.5
            : (scene.index ?? 0) % 2 === 0
              ? 2.2
              : -2.2,
      panY: 0,
    },
  };
}

/**
 * Clean, deterministic fallback SVG generator matching BOTH Storycraft 50 & Everyday 50
 * viewBox, data-part, and data-pivot contracts. Automatically used ONLY when the real SVG
 * file under public/assets/vector-library* has not been mounted yet; replaced instantly
 * once the user's assets ZIP is installed!
 */
export function buildFallbackVectorSvg(asset: VectorAssetManifestEntry): string {
  const [vx, vy, vw, vh] = asset.viewBox;
  const isV2 = asset.pack === 'everyday-50';
  const ink = isV2 ? EVERYDAY_PALETTE.ink : STORYCRAFT_PALETTE.ink;
  const cream = isV2 ? EVERYDAY_PALETTE.cream : STORYCRAFT_PALETTE.cream;
  const accentMap: Record<string, string> = {
    teal: STORYCRAFT_PALETTE.teal,
    ochre: STORYCRAFT_PALETTE.gold,
    navy: STORYCRAFT_PALETTE.navy,
    ivory: '#E7DFCE',
    sage: STORYCRAFT_PALETTE.sage,
    coral: STORYCRAFT_PALETTE.coral,
    plum: '#735473',
    mint: '#6DA89A',
    rookie: EVERYDAY_PALETTE.teal,
    gamer: EVERYDAY_PALETTE.purple,
    builder: EVERYDAY_PALETTE.gold,
    skater: EVERYDAY_PALETTE.navy,
    cyber: '#3D5AFE',
    explorer: EVERYDAY_PALETTE.lime,
  };
  const accentKey = Object.keys(accentMap).find((k) => asset.id.includes(k));
  const fill = accentKey ? accentMap[accentKey] : isV2 ? EVERYDAY_PALETTE.teal : STORYCRAFT_PALETTE.teal;

  if (asset.category === 'characters') {
    if (asset.family === 'stickman') {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}">
  <g data-part="asset-root">
    <ellipse data-part="ground-shadow" cx="256" cy="708" rx="70" ry="12" fill="${ink}" opacity="0.1"/>
    <g data-part="left-leg" data-pivot="256 495"><line x1="256" y1="495" x2="210" y2="690" stroke="${ink}" stroke-width="12" stroke-linecap="round"/></g>
    <g data-part="right-leg" data-pivot="256 495"><line x1="256" y1="495" x2="302" y2="690" stroke="${ink}" stroke-width="12" stroke-linecap="round"/></g>
    <g data-part="torso" data-pivot="256 400"><line x1="256" y1="295" x2="256" y2="495" stroke="${ink}" stroke-width="12" stroke-linecap="round"/></g>
    <g data-part="left-arm" data-pivot="256 340"><line x1="256" y1="340" x2="185" y2="415" stroke="${ink}" stroke-width="12" stroke-linecap="round"/><g data-part="left-forearm" data-pivot="185 415"><line x1="185" y1="415" x2="165" y2="490" stroke="${ink}" stroke-width="12" stroke-linecap="round"/></g></g>
    <g data-part="right-arm" data-pivot="256 340"><line x1="256" y1="340" x2="327" y2="415" stroke="${ink}" stroke-width="12" stroke-linecap="round"/><g data-part="right-forearm" data-pivot="327 415"><line x1="327" y1="415" x2="347" y2="490" stroke="${ink}" stroke-width="12" stroke-linecap="round"/></g></g>
    <g data-part="head" data-pivot="256 290">
      <circle cx="256" cy="215" r="74" fill="#FFFFFF" stroke="${ink}" stroke-width="10"/>
      <g data-part="eyes" data-pivot="256 205"><circle cx="232" cy="205" r="7" fill="${ink}"/><circle cx="280" cy="205" r="7" fill="${ink}"/></g>
      <g data-part="mouth-neutral"><path d="M236 244 Q256 254 276 244" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round"/></g>
      <g data-part="mouth-happy" style="display:none"><path d="M230 238 Q256 266 282 238" fill="none" stroke="${ink}" stroke-width="7" stroke-linecap="round"/></g>
      <g data-part="mouth-talk" style="display:none"><ellipse cx="256" cy="246" rx="15" ry="11" fill="${ink}"/></g>
      <g data-part="mouth-surprised" style="display:none"><circle cx="256" cy="246" r="12" fill="none" stroke="${ink}" stroke-width="6"/></g>
      <g data-part="mouth-concerned" style="display:none"><line x1="236" y1="248" x2="276" y2="245" stroke="${ink}" stroke-width="6" stroke-linecap="round"/></g>
      <g data-part="mouth-sad" style="display:none"><path d="M236 254 Q256 240 276 254" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round"/></g>
    </g>
  </g>
</svg>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}">
  <g data-part="asset-root">
    <ellipse data-part="ground-shadow" cx="256" cy="708" rx="95" ry="18" fill="#000000" opacity="0.14"/>
    <g data-part="left-leg" data-pivot="236 500">
      <rect x="206" y="490" width="44" height="190" rx="${asset.family === 'block-avatar' ? 6 : 18}" fill="${EVERYDAY_PALETTE.navy}" stroke="${ink}" stroke-width="6"/>
      <ellipse cx="222" cy="686" rx="28" ry="16" fill="${ink}"/>
    </g>
    <g data-part="right-leg" data-pivot="304 500">
      <rect x="262" y="490" width="44" height="190" rx="${asset.family === 'block-avatar' ? 6 : 18}" fill="${EVERYDAY_PALETTE.navy}" stroke="${ink}" stroke-width="6"/>
      <ellipse cx="290" cy="686" rx="28" ry="16" fill="${ink}"/>
    </g>
    <g data-part="left-arm" data-pivot="178 327">
      <rect x="148" y="314" width="40" height="114" rx="${asset.family === 'block-avatar' ? 6 : 18}" fill="${fill}" stroke="${ink}" stroke-width="6"/>
      <g data-part="left-forearm" data-pivot="148 422">
        <rect x="136" y="410" width="36" height="96" rx="${asset.family === 'block-avatar' ? 6 : 16}" fill="${fill}" stroke="${ink}" stroke-width="6"/>
        <circle cx="151" cy="503" r="18" fill="#E6B892" stroke="${ink}" stroke-width="6"/>
      </g>
    </g>
    <g data-part="right-arm" data-pivot="334 327">
      <rect x="324" y="314" width="40" height="114" rx="${asset.family === 'block-avatar' ? 6 : 18}" fill="${fill}" stroke="${ink}" stroke-width="6"/>
      <g data-part="right-forearm" data-pivot="364 422">
        <rect x="340" y="410" width="36" height="96" rx="${asset.family === 'block-avatar' ? 6 : 16}" fill="${fill}" stroke="${ink}" stroke-width="6"/>
        <circle cx="361" cy="503" r="18" fill="#E6B892" stroke="${ink}" stroke-width="6"/>
      </g>
    </g>
    <g data-part="torso" data-pivot="256 420">
      <rect x="180" y="302" width="152" height="206" rx="${asset.family === 'block-avatar' ? 10 : 34}" fill="${fill}" stroke="${ink}" stroke-width="6"/>
      <rect x="234" y="302" width="44" height="186" rx="10" fill="${cream}" stroke="${ink}" stroke-width="5"/>
    </g>
    <g data-part="head" data-pivot="256 287">
      <rect x="186" y="126" width="140" height="156" rx="${asset.family === 'block-avatar' ? 18 : 64}" fill="#E6B892" stroke="${ink}" stroke-width="6"/>
      <g data-part="eyes" data-pivot="256 205"><circle cx="228" cy="205" r="9" fill="${ink}"/><circle cx="284" cy="205" r="9" fill="${ink}"/></g>
      <g data-part="mouth-neutral"><path d="M236 244 Q256 252 276 244" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round"/></g>
      <g data-part="mouth-happy" style="display:none"><path d="M232 238 Q256 266 280 238 Z" fill="#FFFFFF" stroke="${ink}" stroke-width="5"/></g>
      <g data-part="mouth-sad" style="display:none"><path d="M236 254 Q256 238 276 254" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round"/></g>
      <g data-part="mouth-concerned" style="display:none"><path d="M236 248 Q256 242 276 248" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round"/></g>
      <g data-part="mouth-talk" style="display:none"><ellipse cx="256" cy="246" rx="18" ry="13" fill="#8C3D3D" stroke="${ink}" stroke-width="5"/></g>
      <g data-part="mouth-surprised" style="display:none"><circle cx="256" cy="246" r="13" fill="#8C3D3D" stroke="${ink}" stroke-width="5"/></g>
    </g>
  </g>
</svg>`;
  }

  if (asset.category === 'environments') {
    const isNeon = asset.id.includes('neon');
    const sky = isNeon ? '#192139' : isV2 ? '#E7F0FF' : '#EFE3C6';
    const ground = isNeon ? '#2A355B' : isV2 ? '#CFD9EE' : '#D4B78C';
    const accent = isNeon ? EVERYDAY_PALETTE.teal : isV2 ? EVERYDAY_PALETTE.purple : STORYCRAFT_PALETTE.gold;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}">
  <g data-part="asset-root">
    <g data-part="sky"><rect x="0" y="0" width="1600" height="580" fill="${sky}"/><circle cx="1280" cy="180" r="64" fill="${accent}" opacity="0.85"/></g>
    <g data-part="midground"><rect x="110" y="290" width="380" height="310" rx="16" fill="${cream}" stroke="${ink}" stroke-width="6"/><rect x="1110" y="320" width="360" height="280" rx="16" fill="${cream}" stroke="${ink}" stroke-width="6"/></g>
    <g data-part="ground"><rect x="0" y="590" width="1600" height="310" fill="${ground}" stroke="${ink}" stroke-width="6"/></g>
  </g>
</svg>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}">
  <g data-part="asset-root" data-pivot="${vw / 2} ${vh / 2}">
    <ellipse data-part="ground-shadow" cx="${vw / 2}" cy="${vh * 0.84}" rx="${vw * 0.3}" ry="18" fill="#000000" opacity="0.14"/>
    <rect x="${vw * 0.16}" y="${vh * 0.18}" width="${vw * 0.68}" height="${vh * 0.56}" rx="32" fill="${cream}" stroke="${ink}" stroke-width="8"/>
    <circle cx="${vw / 2}" cy="${vh * 0.42}" r="${vw * 0.14}" fill="${isV2 ? EVERYDAY_PALETTE.coral : STORYCRAFT_PALETTE.gold}" stroke="${ink}" stroke-width="7"/>
    <text x="${vw / 2}" y="${vh * 0.66}" text-anchor="middle" font-size="22" font-weight="700" fill="${ink}" font-family="sans-serif">${asset.title}</text>
  </g>
</svg>`;
}

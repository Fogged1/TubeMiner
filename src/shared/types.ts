export type EngineMode = 'mode-b' | 'mode-a';

export type StyleId =
  | 'B1' | 'B2' | 'B3' | 'B4' | 'B5' | 'B6' | 'B7' | 'B8'
  | 'A1' | 'A2' | 'A3' | 'A4' | 'A5' | 'A6' | 'A7' | 'A8'
  | 'E1' | 'E2' | 'E3' | 'E4' | 'E5' | 'E6';

export type AspectRatio = '16:9' | '9:16';

export type ProjectStatus =
  | 'draft'
  | 'scripted'
  | 'storyboarded'
  | 'voiced'
  | 'approved'
  | 'rendered';

export type StageKey =
  | 'config'
  | 'script'
  | 'storyboard'
  | 'audio'
  | 'preview'
  | 'render';

export type DirectorModel = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';
export type ImageGenModel = 'gemini-3.1-flash-lite-image' | 'gemini-nano-banana-2.1';
export type AssetVisualMode = 'premium-ai-image' | 'vector-svg' | 'external-byo';
export type TtsModel = 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
export type GeminiVoiceName =
  | 'nadine'
  | 'tabitha'
  | 'bram'
  | 'gareth'
  | 'noelle'
  | 'meredith'
  | 'sabrina'
  | 'lucian'
  | 'weston'
  | 'vincent'
  | 'Puck'
  | 'Charon'
  | 'Kore'
  | 'Fenrir'
  | 'Zephyr';

export type CameraMotion =
  | 'static'
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-left'
  | 'pan-right'
  | 'shake'
  | 'drift-ken-burns'
  | 'dolly-push'
  | 'handheld-breathe'
  | 'whip-zoom';

export type SceneTransition =
  | 'cut'
  | 'fade'
  | 'flash'
  | 'dip-black'
  | 'whip-pan'
  | 'zoom-burst';

export type VfxOverlayStyle =
  | 'auto'
  | 'none'
  | 'film-grain'
  | 'crt-scanlines'
  | 'dust-motes'
  | 'rain-streaks'
  | 'sparks-embers'
  | 'vignette-pulse'
  | 'comic-speedlines';

export type SfxCue =
  | 'none'
  | 'pop'
  | 'tap'
  | 'paper'
  | 'whoosh'
  | 'chime'
  | 'thud'
  | 'glitch'
  | 'tension-hit';

export type MusicMood =
  | 'none'
  | 'minimal-pulse'
  | 'dark-tension'
  | 'retro-synth'
  | 'cozy-pluck'
  | 'mythic-drone'
  | 'fun-upbeat'
  | 'nature-camp';

export type HookStrategy =
  | 'curiosity-gap'
  | 'visual-contradiction'
  | 'countdown-stakes'
  | 'relatable-confession'
  | 'myth-bust'
  | 'plot-twist';

export type StoryStructure =
  | 'three-act'
  | 'countdown-list'
  | 'problem-twist-payoff'
  | 'survival-rules'
  | 'deadpan-essay';

export type CaptionMode =
  | 'single-line'
  | 'two-line'
  | 'upper-right-block'
  | 'off';

export type BackgroundTexture =
  | 'chalkboard'
  | 'paper-grain'
  | 'crt-scanlines'
  | 'clean-matte'
  | 'noir-vignette'
  | 'parchment';

export type CharacterArtStyle =
  | 'cartoon-3d-pixar'
  | 'claymation-3d'
  | 'toy-lowpoly-3d'
  | 'cartoon-2.5d'
  | 'cartoon-2d-flat'
  | 'storybook-2d'
  | 'gothic-2d'
  | 'retro-90s-2d'
  | 'anime-webtoon-2d'
  | 'semireal-3d'
  | 'classic-stickman'
  | 'commuter-stickman'
  | 'caveman-comic-stickman'
  | 'painted-world-stickman'
  | 'outlined-chibi'
  | 'paper-cutout'
  | 'block-avatar'
  | 'urban-crime-comic'
  | 'voxel-character'
  | 'neon-cel-shaded-hero'
  | 'halftone-comic'
  | 'miniature-diorama';

export type ProductionEngine = 'generated-media' | 'vector-animation';

export type VectorFormat = 'animated-explainer' | 'animated-character-story';

export type VectorArtKitId =
  | 'storycraft-editorial'
  | 'clean-explainer'
  | 'minimal-stick'
  | 'everyday-cartoon'
  | 'block-world-2d'
  | 'surreal-mascot';

export type VectorMotionPersonality = 'restrained' | 'elastic' | 'theatrical' | 'diagrammatic';

export type VectorAssetPackId = 'storycraft-50' | 'everyday-50';

export type VectorAssetCategory = 'characters' | 'environments' | 'props' | 'graphics' | 'effects';

export type VectorExpression = 'neutral' | 'happy' | 'sad' | 'concerned' | 'talk' | 'surprised';

export type VectorMotionClipType =
  | 'move'
  | 'rotate'
  | 'fade'
  | 'scale'
  | 'idle'
  | 'blink'
  | 'talk'
  | 'expression'
  | 'nod'
  | 'wave'
  | 'walk'
  | 'pulse';

export interface VectorMotionClip {
  type: VectorMotionClipType;
  target?: string;
  startFrame?: number;
  durationFrames?: number;
  from?: number | [number, number];
  to?: number | [number, number];
  pivot?: [number, number];
  value?: VectorExpression | string;
  hold?: boolean;
  strength?: number;
  periodFrames?: number;
}

export interface VectorMotionRecipe {
  id: string;
  category?: VectorAssetCategory;
  asset?: string;
  description: string;
  durationFrames: number;
  clips: VectorMotionClip[];
}

export interface VectorAssetManifestEntry {
  id: string;
  slug: string;
  title: string;
  category: VectorAssetCategory;
  pack?: VectorAssetPackId;
  family?: string;
  path: string;
  viewBox: [number, number, number, number];
  description: string;
  actions: string[];
  anchors: Record<string, [number, number]>;
  tags: string[];
  parts: string[];
  pivots: Record<string, [number, number]>;
  preview: string;
  mini: string;
}

export interface CustomVectorAsset {
  id: string;
  title: string;
  category: VectorAssetCategory;
  description: string;
  viewBox: [number, number, number, number];
  svgCode: string;
  parts: string[];
  approved: boolean;
  artKitId?: VectorArtKitId;
  styleFamily?: string;
  channelName?: string;
  createdAt: string;
}

export type VectorAmbientFx =
  | 'none'
  | 'bubbles'
  | 'embers'
  | 'dust'
  | 'sparkles'
  | 'speed-lines'
  | 'spotlight';

export interface VectorAssetSuggestion {
  id: string;
  title: string;
  category: VectorAssetCategory;
  reason: string;
  generationPrompt: string;
  generatedAssetId?: string;
}

export interface VectorEpisodeAssetPlan {
  selectedAssetIds: string[];
  suggestions: VectorAssetSuggestion[];
  scoutedAt?: string;
}

export interface VectorCastPlacement {
  instanceId: string;
  assetId: string;
  label?: string;
  /** Scene normalized coordinates: x in 0..100 (% of width), y in 0..100 (% of height, feet anchor) */
  x: number;
  y: number;
  scale: number;
  flipX?: boolean;
  zIndex: number;
  expression?: VectorExpression;
  recipeId?: string;
  clips?: VectorMotionClip[];
}

export interface VectorPropPlacement {
  instanceId: string;
  assetId: string;
  label?: string;
  /** Scene normalized coordinates: x in 0..100 (% of width), y in 0..100 (% of height, center anchor) */
  x: number;
  y: number;
  scale: number;
  rotation?: number;
  zIndex: number;
  attachTo?: {
    castInstanceId: string;
    anchor: 'left-hand' | 'right-hand' | 'head';
  };
  recipeId?: string;
  clips?: VectorMotionClip[];
}

export interface VectorGraphicPlacement {
  instanceId: string;
  assetId: string;
  label?: string;
  x: number;
  y: number;
  scale: number;
  zIndex: number;
  recipeId?: string;
  clips?: VectorMotionClip[];
  /** Optional compositor text overlays replacing decorative placeholder marks */
  overlayLabels?: string[];
}

export interface VectorSceneChoreography {
  engine: 'vector';
  artKitId: VectorArtKitId;
  format: VectorFormat;
  motionPersonality?: VectorMotionPersonality;
  environmentId?: string;
  environmentCrop?: {
    x: number;
    y: number;
    scale: number;
  };
  backgroundColor?: string;
  cast: VectorCastPlacement[];
  props: VectorPropPlacement[];
  graphics: VectorGraphicPlacement[];
  camera?: {
    startZoom: number;
    endZoom: number;
    panX: number;
    panY: number;
  };
  ambientFx?: VectorAmbientFx;
  cameraPunchAt?: number;
  missingCapabilities?: string[];
}

export interface ChannelReferenceBrief {
  channelUrl?: string;
  videoLinks?: string[];
  timestamps?: string;
  whatToBorrow?: string;
  whatToChange?: string;
  depictionPreferences?: string;
  sourceAccuracyNotes?: string;
}

export type ProductionMode =
  | 'animated-visual-essay'
  | 'moving-storybook'
  | 'timeline-scroll-strip'
  | 'character-comedy'
  | 'mystery-documentary'
  | 'high-energy-explainer'
  | 'cinematic-hybrid';

export type TimelineProgressionFrequency = 'none' | 'low' | 'medium' | 'high' | 'hybrid';
export type TimelineNarrationDensity = 'low' | 'medium' | 'high';
export type TimelineTimeUnit = 'Second' | 'Minute' | 'Hour' | 'Day' | 'Week' | 'Year';
export type TimelineScrollBranch = 'transition' | 'story';
export type TimelineBannerThemeId =
  | 'crimson-classic'
  | 'amber-survival'
  | 'emerald-nature'
  | 'cobalt-science'
  | 'obsidian-gold'
  | 'violet-mystery';

export interface TimelineScrollConfig {
  /** Sub-branch: 'transition' (same character evolving/deteriorating day-by-day) vs 'story' (continuous story progression) */
  branch?: TimelineScrollBranch;
  /** Number of timeline panels/images (user-overridable; AI recommends based on duration) */
  panelCount: number;
  /** Time unit label displayed on the top banner (e.g. DAY 1, 1 HOUR, WEEK 3) */
  timeUnit: TimelineTimeUnit;
  /** How milestones jump after panel 10: none (+1), low (+2), medium (+4), high (+5), hybrid (AI) */
  progressionFrequency: TimelineProgressionFrequency;
  /** Top banner & sub-title color palette overlaid programmatically on every card */
  bannerTheme: TimelineBannerThemeId;
  /** Controls how densely narration flows across panels (low = gradual with pauses, high = active) */
  narrationDensity: TimelineNarrationDensity;
  /** Panels visible across the viewport at once (3 for 16:9 widescreen, 1-2 for 9:16 vertical) */
  visiblePanels?: number;
}

export type BudgetTier = 'economy' | 'balanced' | 'cinematic';

export type ContentFormat = 'short' | 'mid-form' | 'long-form';

export type ShotFunction =
  | 'establishing'
  | 'action'
  | 'detail-insert'
  | 'reaction'
  | 'comparison'
  | 'process-diagram'
  | 'scale-reveal'
  | 'payoff';

export type StageMotionStyle =
  | 'standard-cinematic'
  | 'lateral-story-scroll'
  | 'layered-parallax'
  | 'progressive-reveal'
  | 'split-comparison'
  | 'kinetic-diagram';

export type PropStoryRole =
  | 'hero-prop'
  | 'evidence'
  | 'obstacle'
  | 'tool'
  | 'payoff'
  | 'background';

export interface SceneBeatState {
  startVisual: string;
  visualChange: string;
  endVisual: string;
  viewerLearns: string;
}

export interface PaletteConfig {
  background: string;
  surface: string;
  ink: string;
  accent: string;
  captionText: string;
  captionOutline: string;
}

export type MediaDirectionMode = 'style-focused' | 'character-focused';

export interface ProjectConfig {
  // 0. Production Engine (Locked per Channel Series!)
  productionEngine?: ProductionEngine;
  /** For Generated Images & Video: Style-Focused lets the Visual Style (A1-E6) own 100% of world, scenes & story characters; Character-Focused keeps the Character & Scene Art Style flow */
  mediaDirectionMode?: MediaDirectionMode;
  vectorFormat?: VectorFormat;
  vectorArtKit?: VectorArtKitId;
  vectorMotionPersonality?: VectorMotionPersonality;
  referenceBrief?: ChannelReferenceBrief;

  // 1. Story & Niche Direction
  channelName: string;
  channelPromise?: string;
  nicheCategory: string;
  topicPrompt: string;
  sourceNotes: string;
  targetAudience: string;
  toneStyle: string;
  /** Controls vocabulary simplicity & natural human spoken phrasing across AI concepts, scripts, and narrations */
  languageSimplicity?: 'ultra-simple' | 'everyday-human' | 'storyteller-rich';
  hookStrategy: HookStrategy;
  storyStructure: StoryStructure;
  productionMode?: ProductionMode;
  timelineScroll?: TimelineScrollConfig;
  budgetTier?: BudgetTier;
  contentFormat?: ContentFormat;
  autoCoveragePlanning?: boolean;
  pacing: 'fast' | 'balanced' | 'contemplative';
  targetDurationSec: number;
  sceneCount: number;
  customDirectives: string;
  avoidCliches: string;

  // 2. Engine & Visual Style
  engineMode: EngineMode;
  styleId: StyleId;
  characterArtStyle: CharacterArtStyle;
  aspectRatio: AspectRatio;
  fps: 24 | 30;
  resolution: '720p' | '1080p';
  backgroundTexture: BackgroundTexture;
  lineWeight: 'thin' | 'classic' | 'bold';
  palette: PaletteConfig;

  // 3. AI Models & Visual Engine
  directorModel: DirectorModel;
  assetVisualMode?: AssetVisualMode;
  imageModel?: ImageGenModel;
  imageQuality?: '1K' | '2K';
  ttsModel: TtsModel;
  thinkingDepth: 'low' | 'medium' | 'high';

  // 4. Voiceover & Dialogue
  language: string;
  narrationFormat: 'single' | 'dual';
  primaryVoice: GeminiVoiceName;
  secondaryVoice: GeminiVoiceName;
  primarySpeakerName: string;
  secondarySpeakerName: string;
  voiceDeliveryStyle: string;
  voiceStyleTag?: string;
  vocalCueDensity: 'clean' | 'expressive';
  interScenePauseSec: number;

  // 5. Captions & Sound Mix
  captionMode: CaptionMode;
  captionFont: 'Archivo Black' | 'Nunito' | 'Plus Jakarta Sans' | 'DM Sans' | 'JetBrains Mono';
  captionSize: 'sm' | 'md' | 'lg';
  captionPosition: 'bottom' | 'lower-third' | 'center' | 'upper-right';
  captionOutlineEnabled: boolean;
  highlightKeywords: boolean;
  musicMood: MusicMood;
  musicVolume: number; // 0 to 0.4
  sfxVolume: number; // 0 to 1.0
  defaultTransition: SceneTransition;
  // Tier 1 Dynamic Motion Graphics & VFX Engine
  kineticCaptions?: boolean;
  vfxOverlay?: VfxOverlayStyle;
  vfxIntensity?: number; // 0 to 1
  showPropPopIns?: boolean;
  beatPunchEnabled?: boolean;
  sfxImpactShake?: boolean;

  // 6. Pipeline & Publishing
  enforceSampleGate: boolean;
  sampleGateSeconds: number;
  autoGeneratePublishingKit: boolean;
  recurringCharacterName: string;
  recurringCharacterTrait: string;
}

export interface CharacterProfile {
  id: string;
  name: string;
  role: string;
  visualSignature: string;
  lineColor: string;
  accentProp: string;
  expressions: string[];
  svgAvatar: string;
  artStyle?: CharacterArtStyle;
  isMainCharacter?: boolean;
  referenceImageUrl?: string;
  avatarImageUrl?: string;
  imagePrompt?: string;
  generatedForStyleKey?: string;
  /** Bound Storycraft 50 or custom reusable SVG character rig ID when productionEngine === 'vector-animation' */
  vectorRigAssetId?: string;
}

export interface PropAsset {
  id: string;
  name: string;
  category: string;
  description: string;
  artStyle: CharacterArtStyle;
  svgCode: string;
  imageUrl?: string;
  actNumbers?: number[];
  linkedCastIds?: string[];
  sceneRelevance?: string;
  storyRole?: PropStoryRole;
  states?: string[];
  interactions?: string[];
  continuityNote?: string;
  imagePrompt?: string;
  generatedForStyleKey?: string;
  /** Bound Storycraft 50 or custom reusable SVG prop/graphic asset ID when productionEngine === 'vector-animation' */
  vectorAssetId?: string;
  createdAt: string;
}

export interface PropBlueprint {
  id: string;
  name: string;
  category: string;
  description: string;
  artStyle: CharacterArtStyle;
  /** Optional style/reference override: 'match-main-lead' | 'style:<StyleId>' | CharacterArtStyle */
  styleReference?: string;
  actNumbers: number[];
  linkedCastIds: string[];
  sceneRelevance: string;
  storyRole?: PropStoryRole;
  states?: string[];
  interactions?: string[];
  continuityNote?: string;
  imagePrompt: string;
  selected: boolean;
}

export interface CastAssetSuggestion {
  kind: 'character' | 'prop';
  name: string;
  roleOrCategory: string;
  prompt: string;
  storyLink: string;
  actNumbers?: number[];
}

export interface ScriptAct {
  actNumber: number;
  title: string;
  beatSummary: string;
  estimatedSec: number;
  narrationText: string;
}

export interface ScriptDocument {
  hookLine: string;
  hookVisualNote: string;
  logline: string;
  openingImage?: string;
  escalatingConsequences?: string[];
  endingPayoff?: string;
  estimatedWordCount: number;
  estimatedDurationSec: number;
  acts: ScriptAct[];
  fullTranscript: string;
  updatedAt: string;
}

export interface StoryScene {
  id: string;
  index: number;
  actNumber: number;
  sequenceTitle?: string;
  title: string;
  /** Top banner label for timeline-scroll-strip mode (e.g., "DAY 1", "5 HOURS") */
  timelineBadge?: string;
  /** Concise 1-2 line card caption overlaid beneath the panel title in timeline-scroll-strip mode */
  timelineCaption?: string;
  speaker: string;
  narration: string;
  captionText: string;
  highlightWord?: string;
  visualDescription: string;
  visualMetaphor: string;
  shotFunction?: ShotFunction;
  stageStyle?: StageMotionStyle;
  beatState?: SceneBeatState;
  recommendAiVideo?: boolean;
  aiVideoReason?: string;
  allowVideoLoop?: boolean;
  modeAVideoPrompt: string;
  cameraMotion: CameraMotion;
  transition: SceneTransition;
  sfxCue: SfxCue;
  durationSec: number;
  svgCode: string;
  castIds?: string[];
  propIds?: string[];
  imagePrompt?: string;
  imageSource?: 'ai-image' | 'uploaded' | 'svg';
  customImageUrl?: string;
  generatedForStyleKey?: string;
  audioUrl?: string;
  audioDurationSec?: number;
  audioVoice?: string;
  audioSource?: 'ai-tts' | 'uploaded';
  audioGeneratedAt?: string;
  artGeneratedAt?: string;
  // Tier 3 Hybrid Animated Video Clip (OpenRouter Video or User BYO MP4)
  videoUrl?: string;
  videoSource?: 'ai-video' | 'uploaded-video';
  videoDurationSec?: number;
  videoModel?: string;
  videoGeneratedAt?: string;
  pendingVideoJobId?: string;
  pendingVideoModel?: string;
  pendingVideoDurationSec?: number;
  pendingVideoCostUsd?: number;
  pendingVideoStartedAt?: string;
  vfxOverride?: VfxOverlayStyle;
  /** Structured frame-driven choreography executed by the Vector & Character Animation engine */
  vectorChoreography?: VectorSceneChoreography;
}

export interface SampleApproval {
  approved: boolean;
  approvedAt?: string;
  reviewedSeconds: number;
  notes: string;
}

export interface RenderRecord {
  id: string;
  createdAt: string;
  status: 'completed' | 'failed';
  videoUrl?: string;
  srtUrl?: string;
  vttUrl?: string;
  manifestUrl?: string;
  durationSec: number;
  resolution: string;
  aspectRatio: AspectRatio;
  fileSizeBytes?: number;
  fileExt?: 'mp4' | 'webm';
  renderEngine?: 'browser' | 'server-ffmpeg';
  error?: string;
}

export interface PublishingKit {
  titles: string[];
  selectedTitleIndex: number;
  description: string;
  tags: string[];
  pinnedComment: string;
  thumbnailHeadline: string;
  thumbnailSubline: string;
  thumbnailSvg: string;
  thumbnailPngUrl?: string;
  thumbnailAspectRatio?: '16:9' | '9:16';
  generatedAt: string;
}

export interface GenerationLogEntry {
  id: string;
  timestamp: string;
  stage: StageKey;
  model: string;
  summary: string;
  estimatedCostUsd: number;
}

export interface StudioProject {
  id: string;
  title: string;
  episodeNumber: number;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  config: ProjectConfig;
  characters: CharacterProfile[];
  props: PropAsset[];
  script: ScriptDocument | null;
  scenes: StoryScene[];
  customVectorAssets?: CustomVectorAsset[];
  vectorEpisodeAssets?: VectorEpisodeAssetPlan;
  masterAudioUrl?: string;
  masterAudioDurationSec?: number;
  masterAudioName?: string;
  sampleApproval: SampleApproval;
  renders: RenderRecord[];
  publishingKit: PublishingKit | null;
  generationLogs: GenerationLogEntry[];
}

export type StyleCombinationCategory =
  | 'rendering-defining'
  | 'rendering-associated'
  | 'direction-first'
  | 'format-first'
  | 'theme-first';

export interface StyleDefinition {
  id: StyleId;
  code: StyleId;
  name: string;
  mode: EngineMode;
  bestFor: string;
  description: string;
  visualTreatment: string;
  aiReferenceText: string;
  avoid: string;
  combinationRule: string;
  combinationCategory: StyleCombinationCategory;
  defaultTexture: BackgroundTexture;
  defaultLineWeight: 'thin' | 'classic' | 'bold';
  defaultCaptionMode: CaptionMode;
  defaultCaptionFont: ProjectConfig['captionFont'];
  defaultMusicMood: MusicMood;
  defaultVoice: GeminiVoiceName;
  defaultCharacterArtStyle?: CharacterArtStyle;
  palette: PaletteConfig;
  previewCardImage: string;
  previewMiniImage: string;
  showcaseImage?: string;
}

export type SuggestFieldKind =
  | 'title'
  | 'topicPrompt'
  | 'sourceNotes'
  | 'targetAudience'
  | 'toneStyle'
  | 'recurringCharacter'
  | 'customDirectives'
  | 'avoidCliches'
  | 'voiceDeliveryStyle'
  | 'scriptHook'
  | 'scriptAct'
  | 'sceneNarration'
  | 'sceneVisual'
  | 'sceneImagePrompt'
  | 'sceneModeAPrompt';

export interface AiSuggestRequest {
  field: SuggestFieldKind;
  cascade: boolean;
  title?: string;
  config?: Partial<ProjectConfig>;
  script?: ScriptDocument | null;
  actIndex?: number;
  scene?: StoryScene;
  hint?: string;
}

export interface AiSuggestResponse {
  updatedFields: string[];
  summary: string;
  title?: string;
  configPatch?: Partial<ProjectConfig>;
  scriptPatch?: Partial<Pick<ScriptDocument, 'hookLine' | 'hookVisualNote' | 'logline'>>;
  actPatch?: Partial<ScriptAct>;
  scenePatch?: Partial<
    Pick<
      StoryScene,
      | 'title'
      | 'narration'
      | 'captionText'
      | 'highlightWord'
      | 'visualDescription'
      | 'visualMetaphor'
      | 'imagePrompt'
      | 'modeAVideoPrompt'
      | 'sfxCue'
      | 'cameraMotion'
    >
  >;
  estimatedCostUsd: number;
  modelUsed?: string;
}

export type AiProviderId = 'gemini' | 'openrouter' | 'openai' | 'anthropic' | 'elevenlabs';

export type RoutingMode = 'gemini-direct' | 'openrouter-unified' | 'custom-mix';

export type SettingsTabKey = 'providers' | 'usage' | 'profile';

export interface ProviderKeyStatus {
  id: AiProviderId;
  label: string;
  envVar: string;
  configured: boolean;
  capabilities: string[];
  description: string;
  docsUrl: string;
}

export interface OpenRouterSpeechCatalogModel {
  id: string;
  name: string;
  description?: string;
  voices: string[];
  responseFormats: string[];
  supportsSpeed: boolean;
  supportsInstructions: boolean;
  fetchedLive: boolean;
}

export interface StudioSettings {
  profileName: string;
  studioHandle: string;
  routingMode: RoutingMode;
  autoFallbackToOpenRouter: boolean;
  taskRouting: {
    director: {
      provider: 'gemini' | 'openrouter' | 'openai' | 'anthropic';
      model: string;
    };
    /** Flagship LLM dedicated to Vector SVG authoring, Vector scripting, Asset Scouting & Animation Choreography */
    vectorSvg?: {
      provider: 'openrouter' | 'gemini' | 'openai' | 'anthropic';
      model: string;
    };
    image: {
      provider: 'gemini' | 'openrouter' | 'openai';
      model: string;
    };
    tts: {
      provider: 'openrouter' | 'gemini' | 'openai' | 'elevenlabs';
      model: string;
      voiceId?: string;
      styleTag?: string;
    };
    video?: {
      provider: 'openrouter' | 'gemini';
      model: string;
    };
  };
  defaults: {
    aspectRatio: AspectRatio;
    characterArtStyle: CharacterArtStyle;
    assetVisualMode: AssetVisualMode;
    primaryVoice: GeminiVoiceName;
  };
  /** Persistent user-scoped custom generated SVG vector assets reusable across all channels & episodes */
  customVectorAssets?: CustomVectorAsset[];
  /** Persistent user-scoped compressed WebP Cast & Prop Vault reusable across episodes & channels */
  mediaVaultAssets?: VaultMediaAsset[];
  updatedAt: string;
}

export type VaultAssetCategory = 'main-lead' | 'side-lead' | 'prop';

export interface VaultMediaAsset {
  id: string;
  category: VaultAssetCategory;
  name: string;
  roleOrCategory: string;
  channelName: string;
  styleLabel: string;
  styleId?: StyleId;
  artStyle?: CharacterArtStyle;
  imageUrl: string;
  visualSignature: string;
  accentProp?: string;
  imagePrompt?: string;
  sourceProjectId?: string;
  sourceProjectTitle?: string;
  createdAt: string;
}

export interface StudioSettingsPayload {
  settings: StudioSettings;
  providers: ProviderKeyStatus[];
}

export interface YoutubeChannelPitchResult {
  sourceChannel: {
    canonicalUrl: string;
    channelName: string;
    handle?: string;
    description: string;
    recentVideoTitles: string[];
    fetchedLive: boolean;
  };
  sourceAssessment: string;
  angleSummary: string;
  differentiationPoints: string[];
  channelName: string;
  channelPromise?: string;
  nicheCategory: string;
  title: string;
  topicPrompt: string;
  styleId: StyleId;
  characterArtStyle: CharacterArtStyle;
  aspectRatio: AspectRatio;
  targetDurationSec: number;
  sceneCount: number;
  audiencePersona: string;
  toneKeywords: string[];
  creativeDirectives: string;
  modelUsed: string;
}



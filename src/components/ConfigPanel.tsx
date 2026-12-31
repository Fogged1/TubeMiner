import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Film, Lock, Play, RotateCcw, Save, Settings, Shapes, Sparkles, Square, Trash2, Undo2, Volume2, Wand2 } from 'lucide-react';
import type {
  AiSuggestRequest,
  AiSuggestResponse,
  AspectRatio,
  AssetVisualMode,
  BackgroundTexture,
  BudgetTier,
  CaptionMode,
  CharacterArtStyle,
  CustomVectorAsset,
  GeminiVoiceName,
  HookStrategy,
  MusicMood,
  ProductionMode,
  ProjectConfig,
  SceneTransition,
  StoryStructure,
  StyleId,
  StudioProject,
  StudioSettings,
  SuggestFieldKind,
  TimelineBannerThemeId,
  TimelineNarrationDensity,
  TimelineProgressionFrequency,
  TimelineScrollConfig,
  TimelineTimeUnit,
  VectorArtKitId,
  VectorAssetCategory,
  VectorMotionPersonality,
} from '../shared/types.ts';
import {
  BUDGET_TIER_OPTIONS,
  CHARACTER_ART_STYLES,
  HEYGEN_STYLE_TAGS,
  HEYGEN_VOICE_PRESETS,
  HOOK_STRATEGIES,
  LANGUAGE_SIMPLICITY_OPTIONS,
  MUSIC_MOODS,
  PRODUCTION_MODES,
  STORY_STRUCTURES,
  STYLE_CATALOG,
  estimateEpisodeCost,
  getCharacterArtStyleById,
  getProductionModeById,
  getStyleById,
  planCoverageForProject,
  type LanguageSimplicityLevel,
} from '../shared/catalog.ts';
import {
  TIMELINE_BANNER_THEMES,
  computeRecommendedPanelCount,
  computeTimelineMilestones,
  getDefaultTimelineScrollConfig,
  getTimelineBannerTheme,
} from '../shared/timelineScroll.ts';
import {
  VECTOR_ART_KITS,
  VECTOR_FORMATS,
  VECTOR_MOTION_PERSONALITIES,
  buildFallbackVectorSvg,
  getVectorArtKitById,
  getVectorAssetById,
  getVectorAssetPreviewUrl,
  getVectorFormatById,
  isVectorProject,
} from '../shared/vectorLibrary.ts';
import { formatTimecode, studioApi, svgToDataUrl } from '../lib/api.ts';
import { PreviewMusicEngine } from '../lib/previewAudio.ts';
import { AiIdeaButton } from './AiIdeaButton.tsx';

interface ConfigPanelProps {
  project: StudioProject;
  studioSettings?: StudioSettings | null;
  saving: boolean;
  generating: boolean;
  onSave: (title: string, config: ProjectConfig) => Promise<void>;
  onSaveAndGenerateScript: (title: string, config: ProjectConfig) => Promise<void>;
  onSuggestIdea: (req: AiSuggestRequest) => Promise<AiSuggestResponse | null>;
  onOpenSettings?: () => void;
}

type SectionTab = 'story' | 'visuals' | 'models' | 'voice' | 'captions' | 'pipeline';

export function ConfigPanel({
  project,
  studioSettings,
  saving,
  generating,
  onSave,
  onSaveAndGenerateScript,
  onSuggestIdea,
  onOpenSettings,
}: ConfigPanelProps) {
  const [title, setTitle] = useState(project.title);
  const [config, setConfig] = useState<ProjectConfig>(project.config);
  const [activeTab, setActiveTab] = useState<SectionTab>('story');
  const [visualSubTab, setVisualSubTab] = useState<'style' | 'character'>('style');
  const [dirty, setDirty] = useState(false);
  const [cascadeSync, setCascadeSync] = useState(true);
  const [suggestingField, setSuggestingField] = useState<SuggestFieldKind | null>(null);
  const [recentlySynced, setRecentlySynced] = useState<string[]>([]);
  const [prevSnapshot, setPrevSnapshot] = useState<{
    title: string;
    config: ProjectConfig;
    field: SuggestFieldKind;
    updatedFields: string[];
  } | null>(null);
  const [previewingBgm, setPreviewingBgm] = useState(false);
  const bgmEngineRef = useRef<PreviewMusicEngine | null>(null);

  useEffect(() => {
    return () => {
      bgmEngineRef.current?.stop();
    };
  }, []);

  const toggleBgmPreview = (mood: MusicMood) => {
    if (!bgmEngineRef.current) {
      bgmEngineRef.current = new PreviewMusicEngine();
    }
    if (previewingBgm || mood === 'none') {
      bgmEngineRef.current.stop();
      setPreviewingBgm(false);
      return;
    }
    bgmEngineRef.current.start(mood, Math.max(0.25, config.musicVolume || 0.25), false);
    setPreviewingBgm(true);
  };

  const handleSuggest = async (field: SuggestFieldKind) => {
    setSuggestingField(field);
    const snapshotTitle = title;
    const snapshotConfig: ProjectConfig = {
      ...config,
      palette: { ...config.palette },
    };
    try {
      const res = await onSuggestIdea({
        field,
        cascade: cascadeSync,
        title,
        config,
      });
      if (!res) return;
      const hasChanges = Boolean(res.title || (res.configPatch && Object.keys(res.configPatch).length > 0));
      if (!hasChanges) return;

      setPrevSnapshot({
        title: snapshotTitle,
        config: snapshotConfig,
        field,
        updatedFields: res.updatedFields || [],
      });
      if (res.title) setTitle(res.title);
      if (res.configPatch) {
        setConfig((prev) => ({ ...prev, ...res.configPatch }));
      }
      setDirty(true);
      setRecentlySynced(res.updatedFields || []);
      window.setTimeout(() => setRecentlySynced([]), 2800);
    } finally {
      setSuggestingField(null);
    }
  };

  const handleRevertLast = () => {
    if (!prevSnapshot) return;
    setTitle(prevSnapshot.title);
    setConfig(prevSnapshot.config);
    setDirty(true);
    setRecentlySynced(prevSnapshot.updatedFields);
    setPrevSnapshot(null);
    window.setTimeout(() => setRecentlySynced([]), 1600);
  };

  const syncRing = (fieldKey: string) =>
    recentlySynced.includes(fieldKey)
      ? 'ring-2 ring-[#F58216]/45 border-[#F58216] bg-[#FFFBF5]'
      : '';

  const update = <K extends keyof ProjectConfig>(key: K, value: ProjectConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const updatePalette = (key: keyof ProjectConfig['palette'], value: string) => {
    setConfig((prev) => ({
      ...prev,
      palette: { ...prev.palette, [key]: value },
    }));
    setDirty(true);
  };

  const applyStyle = (styleId: StyleId) => {
    const def = getStyleById(styleId);
    setConfig((prev) => ({
      ...prev,
      styleId: def.id,
      engineMode: def.mode,
      ...(def.defaultCharacterArtStyle ? { characterArtStyle: def.defaultCharacterArtStyle } : {}),
      backgroundTexture: def.defaultTexture,
      lineWeight: def.defaultLineWeight,
      captionMode: def.defaultCaptionMode,
      captionFont: def.defaultCaptionFont,
      musicMood: def.defaultMusicMood,
      primaryVoice: def.defaultVoice,
      palette: { ...def.palette },
    }));
    setDirty(true);
  };

  const vectorMode = isVectorProject(config);
  const [vectorKitSubTab, setVectorKitSubTab] = useState<'library' | 'generate'>('library');
  const [userVectorAssets, setUserVectorAssets] = useState<CustomVectorAsset[]>([]);
  const [loadingUserVectors, setLoadingUserVectors] = useState(false);
  const [genVecTitle, setGenVecTitle] = useState('');
  const [genVecCategory, setGenVecCategory] = useState<VectorAssetCategory>('characters');
  const [genVecPrompt, setGenVecPrompt] = useState('');
  const [genVecSvgModel, setGenVecSvgModel] = useState<string>('anthropic/claude-sonnet-5.5');
  const [genVecSuggestionId, setGenVecSuggestionId] = useState<string | undefined>(undefined);
  const [generatingUserVec, setGeneratingUserVec] = useState(false);
  const [generatingSugId, setGeneratingSugId] = useState<string | null>(null);
  const [scoutingVectorsInConfig, setScoutingVectorsInConfig] = useState(false);
  const [localSuggestions, setLocalSuggestions] = useState(
    project.vectorEpisodeAssets?.suggestions || []
  );
  const [genVecStatus, setGenVecStatus] = useState<string | null>(null);
  const [genVecError, setGenVecError] = useState<string | null>(null);

  useEffect(() => {
    setLocalSuggestions(project.vectorEpisodeAssets?.suggestions || []);
  }, [project.id, project.vectorEpisodeAssets?.suggestions]);

  useEffect(() => {
    if (!vectorMode) return;
    let active = true;
    setLoadingUserVectors(true);
    studioApi
      .listUserVectorAssets()
      .then((res) => {
        if (active) setUserVectorAssets(res.assets || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingUserVectors(false);
      });
    return () => {
      active = false;
    };
  }, [vectorMode, project.id]);

  const handleGenerateUserVector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genVecPrompt.trim() || generatingUserVec) return;
    setGeneratingUserVec(true);
    setGenVecError(null);
    setGenVecStatus(null);
    try {
      const res = await studioApi.generateUserVectorAsset({
        title: genVecTitle.trim() || undefined,
        category: genVecCategory,
        prompt: genVecPrompt.trim(),
        artKitId: config.vectorArtKit || 'storycraft-editorial',
        projectId: project.id,
        suggestionId: genVecSuggestionId,
        svgModel: genVecSvgModel,
      });
      setUserVectorAssets(res.assets || []);
      if (res.project?.vectorEpisodeAssets?.suggestions) {
        setLocalSuggestions(res.project.vectorEpisodeAssets.suggestions);
      }
      const shortModel = (res.modelUsed || genVecSvgModel).replace(/^openrouter\//, '');
      setGenVecStatus(`Crafted "${res.asset.title}" (${res.asset.category}) using ${shortModel}.`);
      setGenVecTitle('');
      setGenVecPrompt('');
      setGenVecSuggestionId(undefined);
    } catch (err) {
      setGenVecError(err instanceof Error ? err.message : 'Failed to generate vector art.');
    } finally {
      setGeneratingUserVec(false);
    }
  };

  const handleGenerateFromSuggestionInConfig = async (sug: {
    id: string;
    title: string;
    category: VectorAssetCategory;
    generationPrompt: string;
  }) => {
    if (generatingUserVec || generatingSugId) return;
    setGeneratingSugId(sug.id);
    setGenVecError(null);
    setGenVecStatus(null);
    try {
      const res = await studioApi.generateUserVectorAsset({
        title: sug.title,
        category: sug.category,
        prompt: sug.generationPrompt,
        artKitId: config.vectorArtKit || 'storycraft-editorial',
        projectId: project.id,
        suggestionId: sug.id,
        svgModel: genVecSvgModel,
      });
      setUserVectorAssets(res.assets || []);
      if (res.project?.vectorEpisodeAssets?.suggestions) {
        setLocalSuggestions(res.project.vectorEpisodeAssets.suggestions);
      }
      const shortModel = (res.modelUsed || genVecSvgModel).replace(/^openrouter\//, '');
      setGenVecStatus(`Crafted "${res.asset.title}" (${res.asset.category}) using ${shortModel}.`);
    } catch (err) {
      setGenVecError(err instanceof Error ? err.message : 'Failed to generate suggested vector art.');
    } finally {
      setGeneratingSugId(null);
    }
  };

  const handleScoutVectorsInConfig = async () => {
    if (scoutingVectorsInConfig) return;
    setScoutingVectorsInConfig(true);
    setGenVecError(null);
    try {
      const res = await studioApi.scoutVectorAssets(project.id);
      setLocalSuggestions(res.project.vectorEpisodeAssets?.suggestions || []);
      setGenVecStatus(
        `Scouted ${res.project.vectorEpisodeAssets?.suggestions?.length || 0} story-specific missing SVG recommendations.`
      );
    } catch (err) {
      setGenVecError(
        err instanceof Error
          ? err.message
          : 'Generate your Script first so AI can scout missing story assets.'
      );
    } finally {
      setScoutingVectorsInConfig(false);
    }
  };

  const handleRecategorizeUserVector = async (
    assetId: string,
    nextCategory: VectorAssetCategory
  ) => {
    try {
      const res = await studioApi.updateUserVectorAsset(assetId, {
        category: nextCategory,
        projectId: project.id,
      });
      setUserVectorAssets(res.assets || []);
      setGenVecStatus(`Moved "${res.asset.title}" to ${nextCategory}.`);
    } catch (err) {
      setGenVecError(err instanceof Error ? err.message : 'Failed to move asset category.');
    }
  };

  const handleDeleteUserVector = async (assetId: string) => {
    try {
      const res = await studioApi.deleteUserVectorAsset(assetId);
      setUserVectorAssets(res.assets || []);
    } catch {
      // Ignore transient delete errors
    }
  };

  const cost = estimateEpisodeCost(config, project.scenes);
  const activeStyle = getStyleById(config.styleId);
  const activeCharArt = getCharacterArtStyleById(config.characterArtStyle || 'cartoon-3d-pixar');
  const activeProductionMode = getProductionModeById(config.productionMode);
  const activeVectorArtKit = getVectorArtKitById(config.vectorArtKit);
  const activeVectorFormat = getVectorFormatById(config.vectorFormat);
  const coveragePlan = planCoverageForProject({
    targetDurationSec: config.targetDurationSec,
    productionMode: config.productionMode,
    budgetTier: config.budgetTier,
    pacing: config.pacing,
  });

  const applyCoverageSensitiveUpdate = (patch: Partial<ProjectConfig>) => {
    setConfig((prev) => {
      const next: ProjectConfig = { ...prev, ...patch };
      const autoOn = next.autoCoveragePlanning ?? true;
      const nextFormat =
        next.targetDurationSec <= 90
          ? 'short'
          : next.targetDurationSec >= 600
            ? 'long-form'
            : 'mid-form';
      next.contentFormat = nextFormat;
      if (autoOn && patch.sceneCount === undefined) {
        const plan = planCoverageForProject({
          targetDurationSec: next.targetDurationSec,
          productionMode: next.productionMode,
          budgetTier: next.budgetTier,
          pacing: next.pacing,
        });
        next.sceneCount = plan.recommendedSceneCount;
      }
      return next;
    });
    setDirty(true);
  };

  const handleSave = async () => {
    await onSave(title, config);
    setDirty(false);
  };

  const handleSaveAndRun = async () => {
    await onSaveAndGenerateScript(title, config);
    setDirty(false);
  };

  const sections: Array<{ id: SectionTab; label: string }> = [
    { id: 'story', label: '01. Niche & Story' },
    { id: 'visuals', label: vectorMode ? '02. Vector Kit & Canvas' : '02. Style & Canvas' },
    { id: 'models', label: '03. AI Models' },
    { id: 'voice', label: '04. Voice & Cast' },
    { id: 'captions', label: '05. Captions & Sound' },
    { id: 'pipeline', label: '06. Gate & Delivery' },
  ];

  const inputClass =
    'w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-3 py-2 text-xs text-[#161618] placeholder:text-[#8E8E93] focus:outline-none focus:bg-white focus:border-[#F58216] transition-colors';

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-7">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* Left & Center: Complete Configuration Form */}
        <div className="xl:col-span-8 space-y-5 min-w-0">
          {/* Locked Channel Production Engine Indicator */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs ${
              vectorMode
                ? 'bg-[#F0FAF7] border-[#9CD3CB] text-[#1D4E4B]'
                : 'bg-[#FFF8F1] border-[#FDBA74] text-[#9A3412]'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {vectorMode ? (
                <Shapes className="w-4 h-4 text-[#357B78]" />
              ) : (
                <Film className="w-4 h-4 text-[#F58216]" />
              )}
              <span>
                {vectorMode
                  ? `Vector & Character Animation · ${activeVectorFormat.label} (${activeVectorArtKit.label})`
                  : `Generated Images & Video · ${activeStyle.code} ${activeStyle.name}`}
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider opacity-85">
              <Lock className="w-3 h-3" />
              Channel Pipeline Locked
            </span>
          </div>

          {/* Sub-section Navigation */}
          <div className="flex sm:flex-wrap items-center gap-1 p-1 bg-[#EFEFF3] border border-[#E5E5EA] rounded-xl overflow-x-auto">
            {sections.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveTab(s.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === s.id
                    ? 'bg-white text-[#161618] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                    : 'text-[#6E6E73] hover:text-[#161618]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* SECTION 1: NICHE & STORY */}
          {activeTab === 'story' && (
            <div className="bg-white border border-[#E5E5EA] rounded-2xl p-4 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#161618]">
                    01. Niche, Production Mode &amp; Coverage Pacing
                  </h2>
                  <p className="text-xs text-[#6E6E73] mt-0.5">
                    Define your channel promise, choose how the video moves, and let the automatic coverage planner size your shots.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {prevSnapshot && (
                    <button
                      type="button"
                      onClick={handleRevertLast}
                      title="Undo the last AI idea update (restores all synced boxes 1 step back)"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#E2E2E8] hover:bg-[#FEF2F2] hover:border-[#FCA5A5] hover:text-[#B91C1C] text-[11px] font-medium text-[#27272A] transition-colors cursor-pointer"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      Revert Last AI Change
                    </button>
                  )}
                  <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#F7F7F9] border border-[#E2E2E7] text-[11px] font-medium text-[#27272A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cascadeSync}
                      onChange={(e) => setCascadeSync(e.target.checked)}
                      className="accent-[#F58216]"
                    />
                    <Sparkles className="w-3 h-3 text-[#E57A17]" />
                    Auto-sync related boxes
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#27272A]">Episode Title</label>
                    <AiIdeaButton
                      loading={suggestingField === 'title'}
                      canRevert={prevSnapshot?.field === 'title'}
                      onRevert={handleRevertLast}
                      onClick={() => handleSuggest('title')}
                    />
                  </div>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      setDirty(true);
                    }}
                    className={`w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-3 py-2 text-sm text-[#161618] focus:outline-none focus:bg-white focus:border-[#F58216] transition-all ${syncRing('title')}`}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block pt-0.5">Channel / Series</label>
                  <input
                    type="text"
                    value={config.channelName}
                    onChange={(e) => update('channelName', e.target.value)}
                    className="w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-3 py-2 text-sm text-[#161618] focus:outline-none focus:bg-white focus:border-[#F58216]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#27272A] block">
                  Channel Promise (Repeatable Viewer Value)
                </label>
                <input
                  type="text"
                  value={config.channelPromise || ''}
                  onChange={(e) => update('channelPromise', e.target.value)}
                  placeholder="e.g., Turn invisible human psychology traps into hilarious 60-second visual breakdowns with an unforgettable twist."
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block pt-0.5">Niche Category</label>
                  <input
                    type="text"
                    value={config.nicheCategory}
                    onChange={(e) => update('nicheCategory', e.target.value)}
                    placeholder="e.g., Survival Thriller, Psychology, Mythology"
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#27272A]">Target Audience</label>
                    <AiIdeaButton
                      loading={suggestingField === 'targetAudience'}
                      canRevert={prevSnapshot?.field === 'targetAudience'}
                      onRevert={handleRevertLast}
                      onClick={() => handleSuggest('targetAudience')}
                    />
                  </div>
                  <input
                    type="text"
                    value={config.targetAudience}
                    onChange={(e) => update('targetAudience', e.target.value)}
                    className={`${inputClass} ${syncRing('targetAudience')}`}
                  />
                </div>
              </div>

              {/* Production Mode (How the Video Flows & Cuts) + Pacing / AI-Video Tier */}
              <div className="pt-3 border-t border-[#ECECF0] space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="max-w-xl">
                    <label className="text-xs font-semibold text-[#27272A] block">
                      {vectorMode
                        ? 'Story Pacing & Scene Flow (How Your Vector Video Cuts)'
                        : 'Production Mode & AI Video Motion Tier'}
                    </label>
                    <p className="text-[11px] text-[#6E6E73] mt-0.5">
                      {vectorMode
                        ? 'Controls scene rhythm and visual storytelling flow — all Vector scenes animate in code with $0 paid AI image/video cost.'
                        : 'Controls scene rhythm AND how many shots use paid AI video clips vs. still images with camera motion (Economy = mostly stills · Balanced = hero AI clips · Cinematic = max AI video clips).'}
                    </p>
                  </div>
                  {vectorMode ? (
                    <div className="flex items-center gap-1 p-1 bg-[#E8F1EF] border border-[#CBE2DD] rounded-lg">
                      {(
                        [
                          ['economy', 'Relaxed Cuts', 'Fewer, longer scenes with calm breathing room'],
                          ['balanced', 'Balanced Cuts', 'Recommended YouTube storytelling rhythm'],
                          ['cinematic', 'Fast Cuts', 'Rapid visual beat changes for high retention'],
                        ] as const
                      ).map(([id, label, desc]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => applyCoverageSensitiveUpdate({ budgetTier: id as BudgetTier })}
                          title={desc}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                            (config.budgetTier || 'balanced') === id
                              ? 'bg-white text-[#1D4E4B] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                              : 'text-[#4B6B68] hover:text-[#161618]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 p-1 bg-[#EFEFF3] border border-[#E5E5EA] rounded-lg">
                      {BUDGET_TIER_OPTIONS.map((tier) => (
                        <button
                          key={tier.id}
                          type="button"
                          onClick={() => applyCoverageSensitiveUpdate({ budgetTier: tier.id as BudgetTier })}
                          title={tier.desc}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                            (config.budgetTier || 'balanced') === tier.id
                              ? 'bg-white text-[#161618] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                              : 'text-[#6E6E73] hover:text-[#161618]'
                          }`}
                        >
                          {tier.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {PRODUCTION_MODES.filter((m) => !vectorMode || m.id !== 'cinematic-hybrid').map((mode) => {
                    const selected = (config.productionMode || 'animated-visual-essay') === mode.id;
                    const displayDesc = vectorMode
                      ? mode.description
                          .replace(/,?\s*and selective AI action clips/gi, ' and expressive SVG character animation')
                          .replace(/AI-animated/gi, 'SVG-animated')
                      : mode.description;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => {
                          if (mode.id === 'timeline-scroll-strip') {
                            const defaults =
                              config.timelineScroll ||
                              getDefaultTimelineScrollConfig(
                                config.targetDurationSec,
                                config.aspectRatio
                              );
                            applyCoverageSensitiveUpdate({
                              productionMode: 'timeline-scroll-strip',
                              timelineScroll: defaults,
                              sceneCount: defaults.panelCount,
                              autoCoveragePlanning: false,
                            });
                          } else {
                            applyCoverageSensitiveUpdate({ productionMode: mode.id as ProductionMode });
                          }
                        }}
                        className={`text-left rounded-xl p-3 border transition-all ${
                          selected
                            ? vectorMode
                              ? 'bg-[#F0FAF7] border-[#357B78] ring-1 ring-[#357B78]/30'
                              : 'bg-[#FFF7ED] border-[#F58216] ring-1 ring-[#F58216]/35'
                            : 'bg-[#FAFAFC] border-[#E5E5EA] hover:border-[#C7C7D1]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-[#161618]">{mode.label}</span>
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white border border-[#E5E5EA] text-[#52525B]">
                            {mode.badge}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#52525B] mt-1 leading-snug">{displayDesc}</p>
                        <div className="text-[10px] font-mono text-[#86868B] mt-1.5">
                          ~{mode.avgSecPerShotShort}s short · ~{mode.avgSecPerShotLong}s long ·{' '}
                          {(mode.preferredStageStyles[0] || 'standard-cinematic').replace(/-/g, ' ')}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Timeline Side-Scroll Card Studio Configuration */}
                {config.productionMode === 'timeline-scroll-strip' && (() => {
                  const ts: TimelineScrollConfig =
                    config.timelineScroll ||
                    getDefaultTimelineScrollConfig(config.targetDurationSec, config.aspectRatio);
                  const recommendedPanels = computeRecommendedPanelCount(config.targetDurationSec);
                  const secPerPanel = (config.targetDurationSec / Math.max(1, ts.panelCount)).toFixed(1);
                  const milestones = computeTimelineMilestones(
                    ts.panelCount,
                    ts.progressionFrequency,
                    ts.timeUnit
                  );
                  const previewStrip =
                    milestones.length <= 12
                      ? milestones
                      : [...milestones.slice(0, 6), '...', ...milestones.slice(9, 13), '...', milestones[milestones.length - 1]];
                  const activeTheme = getTimelineBannerTheme(ts.bannerTheme);
                  const updateTimeline = (patch: Partial<TimelineScrollConfig>) => {
                    const nextTs: TimelineScrollConfig = { ...ts, ...patch };
                    setConfig((prev) => ({
                      ...prev,
                      timelineScroll: nextTs,
                      sceneCount: nextTs.panelCount,
                      autoCoveragePlanning: false,
                    }));
                    setDirty(true);
                  };

                  return (
                    <div className="mt-3 p-4 rounded-xl bg-[#FFFBF5] border-2 border-[#F58216]/45 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-[#9A3412]">
                            Timeline Side-Scroll Card Studio (50 Days / Progression Strip)
                          </div>
                          <p className="text-[11px] text-[#7C2D12]/80">
                            Generates full-bleed 3:4 vertical portrait cards that glide sideways inside your {config.aspectRatio} video — chained from Day 1 + Prior Day!
                          </p>
                        </div>
                        <span className="px-2 py-1 rounded-lg bg-white border border-[#FDBA74] text-[10px] font-mono font-bold text-[#B45309]">
                          {ts.panelCount} panels · ~{secPerPanel}s/panel · {formatTimecode(config.targetDurationSec)}
                        </span>
                      </div>

                      {/* Sub-Branch: Transition Mode vs Story Mode */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => updateTimeline({ branch: 'transition' })}
                          className={`p-2.5 rounded-xl border text-left transition-all ${
                            (ts.branch || 'transition') === 'transition'
                              ? 'bg-[#9A3412] text-white border-[#7C2D12]'
                              : 'bg-white text-[#27272A] border-[#E5E5EA] hover:border-[#F58216]/60'
                          }`}
                        >
                          <div className="text-xs font-bold">Transition Mode (Same Character Evolving)</div>
                          <div className={`text-[10px] mt-0.5 ${(ts.branch || 'transition') === 'transition' ? 'text-white/85' : 'text-[#6E6E73]'}`}>
                            Locked spot &amp; character visibly transforming/deteriorating day by day (e.g., 10 Days Without Food, 50 Days on a Couch).
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => updateTimeline({ branch: 'story' })}
                          className={`p-2.5 rounded-xl border text-left transition-all ${
                            ts.branch === 'story'
                              ? 'bg-[#9A3412] text-white border-[#7C2D12]'
                              : 'bg-white text-[#27272A] border-[#E5E5EA] hover:border-[#F58216]/60'
                          }`}
                        >
                          <div className="text-xs font-bold">Story Mode (Continuous Story Journey)</div>
                          <div className={`text-[10px] mt-0.5 ${ts.branch === 'story' ? 'text-white/85' : 'text-[#6E6E73]'}`}>
                            Consistent lead character advancing through changing survival/adventure story beats across days.
                          </div>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {/* Panel Count */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <label className="font-semibold text-[#27272A]">Total Images / Panels</label>
                            <button
                              type="button"
                              onClick={() => updateTimeline({ panelCount: recommendedPanels })}
                              className="text-[10px] font-semibold text-[#D96B0B] hover:underline"
                            >
                              AI Suggest ({recommendedPanels})
                            </button>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={6}
                              max={60}
                              value={ts.panelCount}
                              onChange={(e) => updateTimeline({ panelCount: Number(e.target.value) })}
                              className="flex-1 accent-[#F58216]"
                            />
                            <input
                              type="number"
                              min={6}
                              max={60}
                              value={ts.panelCount}
                              onChange={(e) =>
                                updateTimeline({
                                  panelCount: Math.max(6, Math.min(60, Number(e.target.value) || 12)),
                                })
                              }
                              className="w-16 bg-white border border-[#D4D4DC] rounded-lg px-2 py-1 text-xs font-mono text-center"
                            />
                          </div>
                          <p className="text-[10px] text-[#6E6E73]">
                            Scroll speed auto-scales to fit {formatTimecode(config.targetDurationSec)} runtime.
                          </p>
                        </div>

                        {/* Time Unit */}
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-[#27272A] block">
                            Banner Time Unit
                          </label>
                          <select
                            value={ts.timeUnit}
                            onChange={(e) => updateTimeline({ timeUnit: e.target.value as TimelineTimeUnit })}
                            className={inputClass}
                          >
                            <option value="Second">Second (1 SECOND, 10 SECONDS...)</option>
                            <option value="Minute">Minute (1 MINUTE, 10 MINUTES...)</option>
                            <option value="Hour">Hour (1 HOUR, 5 HOURS...)</option>
                            <option value="Day">Day (DAY 1, DAY 2...)</option>
                            <option value="Week">Week (WEEK 1, WEEK 2...)</option>
                            <option value="Year">Year (YEAR 1, YEAR 5...)</option>
                          </select>
                        </div>

                        {/* Narration Fluency / Density */}
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-[#27272A] block">
                            Narration Flow &amp; Density
                          </label>
                          <select
                            value={ts.narrationDensity}
                            onChange={(e) =>
                              updateTimeline({
                                narrationDensity: e.target.value as TimelineNarrationDensity,
                              })
                            }
                            className={inputClass}
                          >
                            <option value="low">Low — Gradual Story with Breathing Pauses</option>
                            <option value="medium">Medium — Fluent Multi-Panel Flow (Recommended)</option>
                            <option value="high">High — Active Milestone Commentary</option>
                          </select>
                        </div>
                      </div>

                      {/* Days Transition Frequency */}
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-semibold text-[#27272A] block">
                          Days / Milestone Transition Frequency (after Panel 10)
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                          {(
                            [
                              { id: 'none', label: 'None (+1)', desc: 'Day 1 → 30 linear' },
                              { id: 'low', label: 'Low (+2)', desc: 'Day 10 → 12 → 14' },
                              { id: 'medium', label: 'Medium (+4)', desc: 'Day 10 → 14 → 18' },
                              { id: 'high', label: 'High (+5)', desc: 'Day 10 → 15 → 20' },
                              { id: 'hybrid', label: 'Hybrid (AI)', desc: 'AI escalates jumps' },
                            ] as Array<{ id: TimelineProgressionFrequency; label: string; desc: string }>
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateTimeline({ progressionFrequency: opt.id })}
                              className={`p-2 rounded-lg border text-left transition-all ${
                                ts.progressionFrequency === opt.id
                                  ? 'bg-[#F58216] text-white border-[#D96B0B]'
                                  : 'bg-white text-[#27272A] border-[#E5E5EA] hover:border-[#F58216]/60'
                              }`}
                            >
                              <div className="text-[11px] font-bold">{opt.label}</div>
                              <div
                                className={`text-[9px] ${
                                  ts.progressionFrequency === opt.id ? 'text-white/85' : 'text-[#6E6E73]'
                                }`}
                              >
                                {opt.desc}
                              </div>
                            </button>
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 pt-1">
                          {previewStrip.map((lbl, idx) => (
                            <span
                              key={`${lbl}-${idx}`}
                              className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold"
                              style={{
                                backgroundColor: lbl === '...' ? 'transparent' : activeTheme.headerBg,
                                color: lbl === '...' ? '#71717A' : activeTheme.headerText,
                              }}
                            >
                              {lbl}
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Top Banner Color Palette */}
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-semibold text-[#27272A] block">
                          Top Banner Color Palette (Applied Programmatically — Editable Anytime)
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                          {TIMELINE_BANNER_THEMES.map((theme) => {
                            const active = ts.bannerTheme === theme.id;
                            return (
                              <button
                                key={theme.id}
                                type="button"
                                onClick={() => updateTimeline({ bannerTheme: theme.id as TimelineBannerThemeId })}
                                className={`rounded-lg overflow-hidden border-2 text-left transition-all ${
                                  active ? 'border-[#F58216] ring-2 ring-[#F58216]/30' : 'border-[#E5E5EA]'
                                }`}
                              >
                                <div
                                  className="px-2 py-1 text-[9px] font-extrabold text-center tracking-wide"
                                  style={{ backgroundColor: theme.headerBg, color: theme.headerText }}
                                >
                                  {milestones[0] || 'DAY 1'}
                                </div>
                                <div
                                  className="px-2 py-0.5 text-[9px] font-bold text-center truncate border-b"
                                  style={{
                                    backgroundColor: theme.titleBg,
                                    color: theme.titleText,
                                    borderColor: theme.borderColor,
                                  }}
                                >
                                  {theme.label}
                                </div>
                                <div
                                  className="px-2 py-1 text-[8px] text-center truncate"
                                  style={{ backgroundColor: theme.captionBg, color: theme.captionText }}
                                >
                                  Mini caption text
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#27272A]">
                    Episode Topic / Core Storyline Prompt
                  </label>
                  <AiIdeaButton
                    loading={suggestingField === 'topicPrompt'}
                    label={cascadeSync ? 'Generate Idea & Sync' : 'Generate Idea'}
                    canRevert={prevSnapshot?.field === 'topicPrompt'}
                    onRevert={handleRevertLast}
                    onClick={() => handleSuggest('topicPrompt')}
                  />
                </div>
                <textarea
                  rows={3}
                  value={config.topicPrompt}
                  onChange={(e) => update('topicPrompt', e.target.value)}
                  placeholder="Describe today's storyline, twist, conflict, or core insight..."
                  className={`w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-3 py-2 text-sm text-[#161618] focus:outline-none focus:bg-white focus:border-[#F58216] transition-all ${syncRing('topicPrompt')}`}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#27272A]">
                    Optional Reference Material / Article / Research Notes
                  </label>
                  <AiIdeaButton
                    loading={suggestingField === 'sourceNotes'}
                    label="Suggest Facts"
                    canRevert={prevSnapshot?.field === 'sourceNotes'}
                    onRevert={handleRevertLast}
                    onClick={() => handleSuggest('sourceNotes')}
                  />
                </div>
                <textarea
                  rows={2}
                  value={config.sourceNotes}
                  onChange={(e) => update('sourceNotes', e.target.value)}
                  placeholder="Paste facts, historical notes, or an article excerpt the director must weave into the script..."
                  className={`${inputClass} ${syncRing('sourceNotes')}`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">3-Second Hook Strategy</label>
                  <select
                    value={config.hookStrategy}
                    onChange={(e) => update('hookStrategy', e.target.value as HookStrategy)}
                    className={inputClass}
                  >
                    {HOOK_STRATEGIES.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">Narrative Structure</label>
                  <select
                    value={config.storyStructure}
                    onChange={(e) => update('storyStructure', e.target.value as StoryStructure)}
                    className={inputClass}
                  >
                    {STORY_STRUCTURES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">Editing Pacing</label>
                  <div className="grid grid-cols-3 gap-1">
                    {(['fast', 'balanced', 'contemplative'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => applyCoverageSensitiveUpdate({ pacing: p })}
                        className={`py-2 text-[11px] rounded-lg border capitalize transition-colors ${
                          config.pacing === p
                            ? 'bg-[#FFF7ED] border-[#F58216] text-[#B45309] font-semibold'
                            : 'bg-[#F7F7F9] border-[#E2E2E7] text-[#52525B] hover:text-[#161618]'
                        }`}
                      >
                        {p === 'contemplative' ? 'Slow' : p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Spoken Writing & Vocabulary Level (Controls Plain-English Human Narration across ALL LLMs) */}
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#27272A]">
                    Spoken Writing &amp; Vocabulary Level
                  </label>
                  <span className="text-[11px] text-[#6E6E73]">
                    Applies to Gemini, Claude, GPT &amp; DeepSeek across ideas, scripts &amp; voiceover
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {LANGUAGE_SIMPLICITY_OPTIONS.map((opt) => {
                    const active = (config.languageSimplicity || 'everyday-human') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => update('languageSimplicity', opt.id as LanguageSimplicityLevel)}
                        className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                          active
                            ? 'bg-[#FFF7ED] border-[#F58216] ring-1 ring-[#F58216]/30'
                            : 'bg-[#FAFAFC] border-[#E5E5EA] hover:border-[#C7C7D1]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-[#161618]">{opt.label}</span>
                          <span className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded bg-white border border-black/10 text-[#B45309] shrink-0">
                            {opt.badge}
                          </span>
                        </div>
                        <p className="text-[10px] text-[#52525B] mt-1 leading-snug">
                          {opt.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#FAFAFC] border border-[#E5E5EA] rounded-xl p-3.5">
                <div className="space-y-2">
                  <div className="flex justify-between text-xs">
                    <label className="font-semibold text-[#27272A]">Target Runtime (Short → 45m)</label>
                    <span className="font-mono tabular-nums text-[#D96B0B] font-medium">
                      {formatTimecode(config.targetDurationSec)} ({config.targetDurationSec}s)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={2700}
                    step={10}
                    value={config.targetDurationSec}
                    onChange={(e) =>
                      applyCoverageSensitiveUpdate({ targetDurationSec: Number(e.target.value) })
                    }
                    className="w-full accent-[#F58216]"
                  />
                  <div className="flex flex-wrap gap-1">
                    {[
                      { label: '30s', sec: 30 },
                      { label: '1m', sec: 60 },
                      { label: '3m', sec: 180 },
                      { label: '8m', sec: 480 },
                      { label: '15m', sec: 900 },
                      { label: '30m', sec: 1800 },
                      { label: '45m', sec: 2700 },
                    ].map((p) => (
                      <button
                        key={p.sec}
                        type="button"
                        onClick={() => applyCoverageSensitiveUpdate({ targetDurationSec: p.sec })}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                          config.targetDurationSec === p.sec
                            ? 'bg-[#FFF7ED] border-[#F58216] text-[#B45309] font-bold'
                            : 'bg-white border-[#E2E2E7] text-[#52525B] hover:border-[#F58216]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label className="font-semibold text-[#27272A]">
                      Coverage Shot Count
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#52525B] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.autoCoveragePlanning ?? true}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          applyCoverageSensitiveUpdate({
                            autoCoveragePlanning: checked,
                            ...(checked ? {} : { sceneCount: config.sceneCount }),
                          });
                        }}
                        className="accent-[#F58216]"
                      />
                      Auto-Plan
                    </label>
                  </div>
                  <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#D96B0B] font-medium">
                    <span>
                      {config.sceneCount} shots (~
                      {(config.targetDurationSec / Math.max(1, config.sceneCount)).toFixed(1)}s/shot)
                    </span>
                    <span className="text-[#52525B]">
                      {coveragePlan.recommendedAiVideoShots} AI hero clip
                      {coveragePlan.recommendedAiVideoShots === 1 ? '' : 's'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={44}
                    step={1}
                    value={config.sceneCount}
                    onChange={(e) => {
                      const nextCount = Number(e.target.value);
                      setConfig((prev) => ({
                        ...prev,
                        autoCoveragePlanning: false,
                        sceneCount: nextCount,
                      }));
                      setDirty(true);
                    }}
                    className="w-full accent-[#F58216]"
                  />
                  <div className="text-[10px] text-[#6E6E73] leading-snug">
                    {coveragePlan.planningNote}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#27272A]">Tone &amp; Comedy / Drama Voice</label>
                  <AiIdeaButton
                    loading={suggestingField === 'toneStyle'}
                    canRevert={prevSnapshot?.field === 'toneStyle'}
                    onRevert={handleRevertLast}
                    onClick={() => handleSuggest('toneStyle')}
                  />
                </div>
                <input
                  type="text"
                  value={config.toneStyle}
                  onChange={(e) => update('toneStyle', e.target.value)}
                  className={`${inputClass} ${syncRing('toneStyle')}`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#27272A]">Recurring Main Character Name</label>
                    <AiIdeaButton
                      loading={suggestingField === 'recurringCharacter'}
                      label="New Lead Idea"
                      canRevert={prevSnapshot?.field === 'recurringCharacter'}
                      onRevert={handleRevertLast}
                      onClick={() => handleSuggest('recurringCharacter')}
                    />
                  </div>
                  <input
                    type="text"
                    value={config.recurringCharacterName}
                    onChange={(e) => update('recurringCharacterName', e.target.value)}
                    className={`${inputClass} ${syncRing('recurringCharacterName')}`}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block pt-0.5">Signature Visual Trait / Prop</label>
                  <input
                    type="text"
                    value={config.recurringCharacterTrait}
                    onChange={(e) => update('recurringCharacterTrait', e.target.value)}
                    className={`${inputClass} ${syncRing('recurringCharacterTrait')}`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#27272A]">Custom Director Directives</label>
                    <AiIdeaButton
                      loading={suggestingField === 'customDirectives'}
                      canRevert={prevSnapshot?.field === 'customDirectives'}
                      onRevert={handleRevertLast}
                      onClick={() => handleSuggest('customDirectives')}
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={config.customDirectives}
                    onChange={(e) => update('customDirectives', e.target.value)}
                    className={`${inputClass} ${syncRing('customDirectives')}`}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#27272A]">Forbidden Clichés / Negative Rules</label>
                    <AiIdeaButton
                      loading={suggestingField === 'avoidCliches'}
                      canRevert={prevSnapshot?.field === 'avoidCliches'}
                      onRevert={handleRevertLast}
                      onClick={() => handleSuggest('avoidCliches')}
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={config.avoidCliches}
                    onChange={(e) => update('avoidCliches', e.target.value)}
                    className={`${inputClass} ${syncRing('avoidCliches')}`}
                  />
                </div>
              </div>
            </div>
          )}

          {/* SECTION 2: STYLE & CHARACTER (OR VECTOR KIT & CANVAS) */}
          {activeTab === 'visuals' && vectorMode && (
            <div className="bg-white border border-[#E5E5EA] rounded-2xl p-4 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#161618]">
                    02. Vector Art Kit, Staging &amp; Custom Generator
                  </h2>
                  <p className="text-xs text-[#6E6E73] mt-0.5">
                    Pick your reusable Art Kit &amp; physics from the 100-asset library, or generate &amp; save new user-specific SVG art reusable across all your channels.
                  </p>
                </div>

                {/* Library vs Generate & My Assets Tab Switch */}
                <div className="inline-flex p-1 rounded-xl bg-[#EEF3F2] border border-[#D4E4E0] shrink-0">
                  <button
                    type="button"
                    onClick={() => setVectorKitSubTab('library')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                      vectorKitSubTab === 'library'
                        ? 'bg-white text-[#1D4E4B] shadow-xs'
                        : 'text-[#4B6B68] hover:text-[#161618]'
                    }`}
                  >
                    <Shapes className="w-3.5 h-3.5" />
                    Library &amp; Art Kits
                  </button>
                  <button
                    type="button"
                    onClick={() => setVectorKitSubTab('generate')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                      vectorKitSubTab === 'generate'
                        ? 'bg-[#357B78] text-white shadow-xs'
                        : 'text-[#4B6B68] hover:text-[#161618]'
                    }`}
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Generate &amp; My Art ({userVectorAssets.length})
                  </button>
                </div>
              </div>

              {vectorKitSubTab === 'generate' ? (
                /* TAB 2: STORY-NEEDED SUGGESTIONS + FLAGSHIP VECTOR ART GENERATOR + SAVED GALLERY */
                <div className="space-y-5">
                  {/* Story-Needed Missing SVG Suggestions (synced with Script AI Asset Scout) */}
                  <div className="p-3.5 rounded-2xl bg-[#FFFBF5] border border-[#FDBA74]/70 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[#9A3412] flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-[#F58216]" />
                          Story-Needed Missing SVG Prompts ({localSuggestions.length})
                        </div>
                        <p className="text-[11px] text-[#7C2D12]/85 mt-0.5">
                          AI checks your story against the 100 built-in assets and lists exact Characters, Props &amp; Worlds worth generating.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={scoutingVectorsInConfig}
                        onClick={() => void handleScoutVectorsInConfig()}
                        className="px-3 py-1.5 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] disabled:opacity-45 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Sparkles className={`w-3 h-3 text-[#F58216] ${scoutingVectorsInConfig ? 'animate-spin' : ''}`} />
                        {scoutingVectorsInConfig
                          ? 'Scouting Story...'
                          : localSuggestions.length > 0
                            ? 'Re-Scout Story Needs'
                            : 'AI Scout Missing Story SVGs'}
                      </button>
                    </div>

                    {localSuggestions.length === 0 ? (
                      <div className="text-[11px] text-[#7C2D12]/80 bg-white/80 border border-[#FDBA74]/40 rounded-xl px-3 py-2">
                        {project.script
                          ? 'Click "AI Scout Missing Story SVGs" above to see custom characters, props, and worlds tailored to your script.'
                          : 'Generate your Script first (Step 2), then click "AI Scout Missing Story SVGs" — or write your own prompt directly below.'}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {localSuggestions.map((sug) => {
                          const done = Boolean(sug.generatedAssetId);
                          const busy = generatingSugId === sug.id;
                          return (
                            <div
                              key={sug.id}
                              className="p-2.5 rounded-xl bg-white border border-[#FDBA74]/55 flex flex-col justify-between gap-2"
                            >
                              <div className="space-y-0.5">
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="text-xs font-bold text-[#161618] truncate">
                                    {sug.title}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-[#FFF7ED] border border-[#FDBA74]/60 text-[9px] font-mono uppercase font-semibold text-[#9A3412] shrink-0">
                                    {sug.category}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#52525B] leading-snug">
                                  {sug.reason}
                                </p>
                              </div>
                              <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-[#F4F4F7]">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setGenVecTitle(sug.title);
                                    setGenVecCategory(sug.category);
                                    setGenVecPrompt(sug.generationPrompt);
                                    setGenVecSuggestionId(sug.id);
                                  }}
                                  className="px-2 py-1 rounded-md bg-[#F4F4F7] hover:bg-[#E4E4E9] text-[10px] font-semibold text-[#27272A] cursor-pointer"
                                >
                                  Load into Form
                                </button>
                                {done ? (
                                  <span className="px-2 py-1 rounded-md bg-[#DCFCE7] text-[#15803D] text-[10px] font-semibold inline-flex items-center gap-0.5">
                                    <Check className="w-3 h-3" />
                                    Generated
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={generatingUserVec || Boolean(generatingSugId)}
                                    onClick={() => void handleGenerateFromSuggestionInConfig(sug)}
                                    className="px-2.5 py-1 rounded-md bg-[#357B78] hover:bg-[#2A6461] disabled:opacity-50 text-white text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Sparkles className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} />
                                    {busy ? 'Crafting...' : 'Generate SVG'}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <form
                    onSubmit={handleGenerateUserVector}
                    className="p-4 rounded-2xl bg-[#F4FAF8] border border-[#B8D9D3] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[#1D4E4B] flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-[#357B78]" />
                          Generate Reusable Vector Art (Matched to Active Channel Kit)
                        </div>
                        <p className="text-[11px] text-[#4B6B68] mt-0.5">
                          Auto-inherits <strong>{activeVectorArtKit.label}</strong> palette &amp; ink weight, crafted with flagship SVG reasoning models.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={genVecSvgModel}
                          onChange={(e) => setGenVecSvgModel(e.target.value)}
                          title="Flagship AI model used to author the SVG artwork"
                          className="bg-white border border-[#9CD3CB] rounded-lg px-2.5 py-1 text-[11px] font-semibold text-[#1D4E4B]"
                        >
                          <option value="anthropic/claude-sonnet-5.5">Claude Sonnet 5.5 (Flagship SVG · Default)</option>
                          <option value="openai/gpt-6.2-astra">GPT-6.2 Astra (Flagship Geometry &amp; Detail)</option>
                          <option value="google/gemini-3.1-pro-preview">Gemini 3.1 Pro (Flagship Spatial SVG)</option>
                          <option value="anthropic/claude-opus-5.5">Claude Opus 5.5 (Ultra-Detailed Craft)</option>
                          <option value="openai/gpt-6-astra">GPT-6 Astra (Flagship Vector Rigging)</option>
                          <option value="google/gemini-3-flash-preview">Gemini 3 Flash (Fast Modern SVG)</option>
                        </select>
                        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#CBE2DD] text-[10px] font-mono text-[#1D4E4B]">
                          <span className="w-2.5 h-2.5 rounded-sm border border-black/15" style={{ backgroundColor: config.palette.background }} />
                          <span className="w-2.5 h-2.5 rounded-sm border border-black/15" style={{ backgroundColor: config.palette.ink }} />
                          <span className="w-2.5 h-2.5 rounded-sm border border-black/15" style={{ backgroundColor: config.palette.accent }} />
                          <span>{activeVectorArtKit.family}</span>
                        </div>
                      </div>
                    </div>

                    {genVecError && (
                      <div className="px-3 py-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                        {genVecError}
                      </div>
                    )}
                    {genVecStatus && (
                      <div className="px-3 py-2 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-xs text-[#166534]">
                        {genVecStatus}
                      </div>
                    )}

                    {/* Unmistakable Character vs Prop vs World selector */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wide text-[#2D5552] block">
                        1. Choose Asset Type (Character vs. Prop vs. World)
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                        {(
                          [
                            ['characters', 'Character Rig', '512×768'],
                            ['props', 'Story Prop', '512×512'],
                            ['environments', '4-Layer World', '1600×900'],
                            ['graphics', 'Diagram', '512×512'],
                            ['effects', 'Comic FX', '512×512'],
                          ] as const
                        ).map(([id, label, size]) => {
                          const active = genVecCategory === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setGenVecCategory(id)}
                              className={`px-2.5 py-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                                active
                                  ? 'bg-[#357B78] border-[#266461] text-white shadow-2xs'
                                  : 'bg-white border-[#C6DFDA] text-[#1D4E4B] hover:border-[#357B78]'
                              }`}
                            >
                              <div className="text-[11px] font-bold leading-tight">{label}</div>
                              <div className={`text-[9px] font-mono ${active ? 'text-white/80' : 'text-[#527471]'}`}>
                                {size}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <input
                      type="text"
                      value={genVecTitle}
                      onChange={(e) => setGenVecTitle(e.target.value)}
                      placeholder={
                        genVecCategory === 'characters'
                          ? 'Character name (e.g., Hungry Grizzly Bear, Clever Caveman)'
                          : genVecCategory === 'environments'
                            ? 'World name (e.g., Prehistoric Forest Clearing)'
                            : 'Prop name (e.g., Dripping Beehive, Stone Spear)'
                      }
                      className="w-full bg-white border border-[#C6DFDA] rounded-lg px-3 py-2 text-xs text-[#161618] focus:outline-none focus:border-[#357B78]"
                    />

                    <textarea
                      rows={3}
                      required
                      value={genVecPrompt}
                      onChange={(e) => setGenVecPrompt(e.target.value)}
                      placeholder="Describe the artwork, clothing/fur, colors & moving parts (or click 'Load into Form' on a story suggestion above)..."
                      className="w-full bg-white border border-[#C6DFDA] rounded-lg px-3 py-2 text-xs text-[#161618] focus:outline-none focus:border-[#357B78]"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-[#52525B]">
                        Saved permanently to your account &amp; available in Cast/Props immediately.
                      </span>
                      <button
                        type="submit"
                        disabled={generatingUserVec || !genVecPrompt.trim()}
                        className="px-4 py-2 rounded-lg bg-[#357B78] hover:bg-[#2A6461] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles className={`w-3.5 h-3.5 ${generatingUserVec ? 'animate-spin' : ''}`} />
                        {generatingUserVec ? 'Crafting High-Detail SVG...' : 'Generate & Save to My Library'}
                      </button>
                    </div>
                  </form>

                  {/* Saved User Generated Gallery */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-[#161618]">
                        My Saved Generated Vector Art ({userVectorAssets.length})
                      </h3>
                      <span className="text-[11px] text-[#6E6E73]">
                        Account-wide · Switch any asset between Character, Prop, or World anytime
                      </span>
                    </div>

                    {loadingUserVectors ? (
                      <div className="py-8 text-center text-xs text-[#86868B]">
                        Loading your saved vector assets...
                      </div>
                    ) : userVectorAssets.length === 0 ? (
                      <div className="p-6 rounded-xl border border-dashed border-[#D4E4E0] bg-[#FAFAFC] text-center space-y-1">
                        <div className="text-xs font-semibold text-[#27272A]">
                          No custom generated SVG art saved yet
                        </div>
                        <p className="text-[11px] text-[#6E6E73] max-w-md mx-auto">
                          Generate characters, props, worlds, or reaction FX above (or from the AI Asset Scout on the Script page) and they will stay saved here forever for every project.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {userVectorAssets.map((item) => (
                          <div
                            key={item.id}
                            className="group rounded-xl border border-[#E5E5EA] bg-white overflow-hidden flex flex-col"
                          >
                            <div className="relative aspect-[352/208] w-full bg-[#F6EEDB] border-b border-black/5 flex items-center justify-center p-2">
                              <img
                                src={svgToDataUrl(item.svgCode)}
                                alt={item.title}
                                className="w-full h-full object-contain"
                              />
                              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#263735]/85 text-[#EBA94D] font-mono text-[9px] font-semibold uppercase">
                                {item.category}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeleteUserVector(item.id)}
                                title="Delete from My Generated Library"
                                className="absolute top-1.5 right-1.5 p-1 rounded-md bg-white/90 text-[#71717A] hover:text-[#DC2626] opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shadow-xs cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                            <div className="p-2.5 space-y-1.5 flex-1 flex flex-col justify-between">
                              <div>
                                <div className="text-xs font-semibold text-[#161618] truncate">
                                  {item.title}
                                </div>
                                <div className="text-[10px] text-[#6E6E73] line-clamp-2 mt-0.5">
                                  {item.description}
                                </div>
                              </div>
                              <div className="pt-1.5 border-t border-[#F0F0F4] flex items-center justify-between gap-1.5">
                                <span className="text-[9px] font-semibold uppercase text-[#71717A]">
                                  Slot:
                                </span>
                                <select
                                  value={item.category}
                                  onChange={(e) =>
                                    void handleRecategorizeUserVector(
                                      item.id,
                                      e.target.value as VectorAssetCategory
                                    )
                                  }
                                  className="bg-[#F7F7F9] border border-[#E2E2E7] rounded px-1.5 py-0.5 text-[10px] font-semibold text-[#1D4E4B]"
                                >
                                  <option value="characters">Character Rig</option>
                                  <option value="props">Story Prop</option>
                                  <option value="environments">4-Layer World</option>
                                  <option value="graphics">Diagram</option>
                                  <option value="effects">Comic FX</option>
                                </select>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* TAB 1: LIBRARY, DIRECTOR STAGING FOCUS, 6 ART KITS & MOTION PHYSICS */
                <div className="space-y-5">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1D4E4B]">
                        Director Staging Focus
                      </span>
                      <span className="text-[11px] text-[#6E6E73]">
                        Works with ANY Art Kit below — both modes freely combine characters, worlds, props &amp; diagrams.
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {VECTOR_FORMATS.map((fmt) => {
                        const active = (config.vectorFormat || 'animated-character-story') === fmt.id;
                        return (
                          <button
                            key={fmt.id}
                            type="button"
                            onClick={() => {
                              setConfig((prev) => ({
                                ...prev,
                                vectorFormat: fmt.id,
                              }));
                              setDirty(true);
                            }}
                            className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                              active
                                ? 'bg-[#F0FAF7] border-[#357B78] ring-1 ring-[#357B78]/30'
                                : 'bg-[#FAFAFC] border-[#E5E5EA] hover:border-[#B8D9D3]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#161618]">{fmt.label}</span>
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#E6F4F1] text-[#1D4E4B]">
                                {fmt.badge}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#52525B] mt-1 leading-snug">{fmt.description}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1D4E4B]">
                        Vector Art Kit (Vol 01 Storycraft 50 + Vol 02 Everyday &amp; Meme 50)
                      </span>
                      <span className="text-[11px] text-[#6E6E73]">
                        Sets your channel palette, world family &amp; default cast rigs
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {VECTOR_ART_KITS.map((kit) => {
                        const active = (config.vectorArtKit || 'storycraft-editorial') === kit.id;
                        const kitPreviewUrl = getVectorAssetPreviewUrl(kit.defaultEnvironmentId, 'card');
                        const envEntry = getVectorAssetById(kit.defaultEnvironmentId);
                        const fallbackPreviewUrl = envEntry
                          ? svgToDataUrl(buildFallbackVectorSvg(envEntry))
                          : undefined;
                        return (
                          <button
                            key={kit.id}
                            type="button"
                            onClick={() => {
                              setConfig((prev) => ({
                                ...prev,
                                vectorArtKit: kit.id as VectorArtKitId,
                                vectorMotionPersonality: kit.motionPersonality,
                                palette: { ...kit.palette },
                              }));
                              setDirty(true);
                            }}
                            className={`group text-left rounded-xl border overflow-hidden transition-all flex flex-col cursor-pointer ${
                              active
                                ? 'bg-[#F0FAF7] border-[#357B78] ring-1 ring-[#357B78]/30 shadow-xs'
                                : 'bg-[#FAFAFC] border-[#E5E5EA] hover:border-[#9CD3CB]'
                            }`}
                          >
                            <div className="relative aspect-[352/208] w-full bg-[#F6EEDB] overflow-hidden border-b border-black/5">
                              <img
                                src={kitPreviewUrl}
                                alt={`${kit.label} preview`}
                                loading="lazy"
                                onError={(e) => {
                                  if (
                                    fallbackPreviewUrl &&
                                    e.currentTarget.src !== fallbackPreviewUrl
                                  ) {
                                    e.currentTarget.src = fallbackPreviewUrl;
                                  }
                                }}
                                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                              />
                              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#263735]/85 text-[#F6EEDB] font-mono text-[9px] font-semibold">
                                {kit.badge}
                              </span>
                              {active && (
                                <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#357B78] text-white flex items-center justify-center shadow">
                                  <Check className="w-3 h-3 stroke-[2.75]" />
                                </span>
                              )}
                            </div>
                            <div className="p-3">
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-xs font-bold text-[#161618]">{kit.label}</span>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <span className="w-2.5 h-2.5 rounded-sm border border-black/15" style={{ backgroundColor: kit.palette.background }} />
                                  <span className="w-2.5 h-2.5 rounded-sm border border-black/15" style={{ backgroundColor: kit.palette.ink }} />
                                  <span className="w-2.5 h-2.5 rounded-sm border border-black/15" style={{ backgroundColor: kit.palette.accent }} />
                                </div>
                              </div>
                              <p className="text-[11px] text-[#6E6E73] mt-1 leading-snug">{kit.description}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-[#ECECF0]">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-[#27272A] block">Motion Physics</label>
                      <select
                        value={config.vectorMotionPersonality || 'restrained'}
                        onChange={(e) =>
                          update('vectorMotionPersonality', e.target.value as VectorMotionPersonality)
                        }
                        className={inputClass}
                      >
                        {VECTOR_MOTION_PERSONALITIES.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#6E6E73] leading-snug">
                        {VECTOR_MOTION_PERSONALITIES.find((p) => p.id === (config.vectorMotionPersonality || 'restrained'))?.desc}
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-[#27272A] block">Aspect Ratio</label>
                      <select
                        value={config.aspectRatio}
                        onChange={(e) => update('aspectRatio', e.target.value as AspectRatio)}
                        className={inputClass}
                      >
                        <option value="16:9">16:9 Landscape</option>
                    <option value="9:16">9:16 Portrait</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">Render Res</label>
                  <select
                    value={config.resolution}
                    onChange={(e) => update('resolution', e.target.value as '720p' | '1080p')}
                    className={inputClass}
                  >
                    <option value="720p">720p (Fast)</option>
                    <option value="1080p">1080p (Full HD)</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">Frame Rate</label>
                  <select
                    value={config.fps}
                    onChange={(e) => update('fps', Number(e.target.value) as 24 | 30)}
                    className={inputClass}
                  >
                    <option value={30}>30 fps (Storycraft Native)</option>
                    <option value={24}>24 fps (Auto-Rescaled)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2.5 pt-4 border-t border-[#ECECF0]">
                <label className="text-xs font-semibold text-[#27272A] block">
                  Channel Reference Brief (Style Borrowing, Depiction &amp; Source Accuracy)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={config.referenceBrief?.whatToBorrow || ''}
                    onChange={(e) =>
                      update('referenceBrief', {
                        ...(config.referenceBrief || {}),
                        whatToBorrow: e.target.value,
                      })
                    }
                    placeholder="What to borrow (pacing, outlines, caption treatment)"
                    className={inputClass}
                  />
                  <input
                    type="text"
                    value={config.referenceBrief?.whatToChange || ''}
                    onChange={(e) =>
                      update('referenceBrief', {
                        ...(config.referenceBrief || {}),
                        whatToChange: e.target.value,
                      })
                    }
                    placeholder="What to change (palette, cast identity, costume)"
                    className={inputClass}
                  />
                  <input
                    type="text"
                    value={config.referenceBrief?.depictionPreferences || ''}
                    onChange={(e) =>
                      update('referenceBrief', {
                        ...(config.referenceBrief || {}),
                        depictionPreferences: e.target.value,
                      })
                    }
                    placeholder="Depiction preferences (original generic characters only)"
                    className={inputClass}
                  />
                  <input
                    type="text"
                    value={config.referenceBrief?.sourceAccuracyNotes || ''}
                    onChange={(e) =>
                      update('referenceBrief', {
                        ...(config.referenceBrief || {}),
                        sourceAccuracyNotes: e.target.value,
                      })
                    }
                    placeholder="Source accuracy notes (distinguish quotes from narration)"
                    className={inputClass}
                  />
                </div>
              </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'visuals' && !vectorMode && (
            <div className="bg-white border border-[#E5E5EA] rounded-2xl p-4 sm:p-6 space-y-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#161618]">
                    {config.mediaDirectionMode === 'style-focused'
                      ? '02. Visual Style & Canvas Spec (Style-Focused)'
                      : '02. Visual Style, Character Art & Canvas Spec'}
                  </h2>
                  <p className="text-xs text-[#6E6E73] mt-0.5">
                    {config.mediaDirectionMode === 'style-focused'
                      ? `Style-Focused Mode: your chosen Visual Style (${activeStyle.code} · ${activeStyle.name}) leads 100% of backgrounds, lighting, scenes, and script-generated characters.`
                      : visualSubTab === 'style'
                        ? `Pick your overall world mood & color direction from ${STYLE_CATALOG.length} visual styles, then tune canvas specs and palette.`
                        : `Choose one coherent character & rendering system (${CHARACTER_ART_STYLES.length} presets) across cast portraits, side props, and full scenes.`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Route Switch: Style-Focused vs Character-Focused */}
                  <div className="inline-flex items-center gap-1 p-1 bg-[#FFF7ED] border border-[#FDBA74]/70 rounded-lg">
                    <button
                      type="button"
                      onClick={() => {
                        update('mediaDirectionMode', 'style-focused');
                        setVisualSubTab('style');
                      }}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                        config.mediaDirectionMode === 'style-focused'
                          ? 'bg-[#F58216] text-[#161618] shadow-2xs'
                          : 'text-[#9A3412] hover:bg-white/70'
                      }`}
                    >
                      Style-Focused
                    </button>
                    <button
                      type="button"
                      onClick={() => update('mediaDirectionMode', 'character-focused')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                        config.mediaDirectionMode !== 'style-focused'
                          ? 'bg-[#18181B] text-white shadow-2xs'
                          : 'text-[#9A3412] hover:bg-white/70'
                      }`}
                    >
                      Character-Focused
                    </button>
                  </div>

                  {config.mediaDirectionMode !== 'style-focused' && (
                    <div className="flex items-center gap-1 p-1 bg-[#EFEFF3] border border-[#E5E5EA] rounded-lg">
                      <button
                        type="button"
                        onClick={() => setVisualSubTab('style')}
                        className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors inline-flex items-center gap-1.5 ${
                          visualSubTab === 'style'
                            ? 'bg-white text-[#161618] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                            : 'text-[#6E6E73] hover:text-[#161618]'
                        }`}
                      >
                        <span>Style</span>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#F58216]/15 text-[#B45309]">
                          {activeStyle.code}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setVisualSubTab('character')}
                        className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors inline-flex items-center gap-1.5 ${
                          visualSubTab === 'character'
                            ? 'bg-white text-[#161618] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                            : 'text-[#6E6E73] hover:text-[#161618]'
                        }`}
                      >
                        <span>Character</span>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#18181B]/10 text-[#3F3F46] max-w-[95px] truncate">
                          {activeCharArt.badge}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {config.mediaDirectionMode === 'style-focused' && (
                <div className="rounded-xl bg-[#FFFBF5] border border-[#F58216]/45 px-3.5 py-2.5 text-xs text-[#7C2D12] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>Zero Style/Character Clash:</strong> Characters are derived from your script and rendered natively inside <strong>{activeStyle.code} · {activeStyle.name}</strong>, with emphasis on consistent worlds, backgrounds, and lighting across every scene.
                  </span>
                </div>
              )}

              {config.mediaDirectionMode === 'style-focused' || visualSubTab === 'style' ? (
                <>
                  {/* Visual Style Grid (22 Styles: B1-B8, A1-A8, E1-E6) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {STYLE_CATALOG.map((style) => {
                      const selected = config.styleId === style.id;
                      return (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() => applyStyle(style.id)}
                          className={`group text-left rounded-xl border overflow-hidden transition-all flex flex-col cursor-pointer ${
                            selected
                              ? 'bg-[#FFF7ED] border-[#F58216] ring-1 ring-[#F58216]/35 shadow-[0_2px_10px_rgba(245,130,22,0.12)]'
                              : 'bg-[#FAFAFC] border-[#E5E5EA] hover:border-[#C7C7D1] hover:shadow-[0_2px_8px_rgba(0,0,0,0.05)]'
                          }`}
                        >
                          <div className="relative aspect-[352/208] w-full bg-[#ECECF0] overflow-hidden border-b border-black/5">
                            <img
                              src={style.previewCardImage}
                              alt={`${style.code} ${style.name} visual style preview`}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                            />
                            <div className="absolute inset-x-0 top-0 p-1.5 flex items-center justify-between gap-1">
                              <span className="px-1.5 py-0.5 rounded bg-black/75 backdrop-blur-xs font-mono text-[10px] font-bold text-[#FDBA74]">
                                {style.code}
                              </span>
                              {selected && (
                                <span className="w-5 h-5 rounded-full bg-[#F58216] text-white flex items-center justify-center shadow">
                                  <Check className="w-3 h-3 stroke-[2.75]" />
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="p-2.5 flex-1 flex flex-col justify-between">
                            <div>
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-xs font-semibold text-[#161618] truncate">
                                  {style.name}
                                </span>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <span
                                    className="w-2.5 h-2.5 rounded-sm border border-black/15"
                                    style={{ backgroundColor: style.palette.background }}
                                  />
                                  <span
                                    className="w-2.5 h-2.5 rounded-sm border border-black/15"
                                    style={{ backgroundColor: style.palette.ink }}
                                  />
                                  <span
                                    className="w-2.5 h-2.5 rounded-sm border border-black/15"
                                    style={{ backgroundColor: style.palette.accent }}
                                  />
                                </div>
                              </div>
                              <div className="text-[11px] text-[#6E6E73] mt-1 line-clamp-2 leading-snug">
                                {style.bestFor}
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Format, Resolution, FPS, Line Weight, Texture */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-4 border-t border-[#ECECF0]">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-[#27272A] block">Aspect Ratio</label>
                      <select
                        value={config.aspectRatio}
                        onChange={(e) => update('aspectRatio', e.target.value as AspectRatio)}
                        className={inputClass}
                      >
                        <option value="16:9">16:9 Landscape</option>
                        <option value="9:16">9:16 Portrait</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-[#27272A] block">Render Res</label>
                      <select
                        value={config.resolution}
                        onChange={(e) => update('resolution', e.target.value as '720p' | '1080p')}
                        className={inputClass}
                      >
                        <option value="720p">720p (Fast)</option>
                        <option value="1080p">1080p (Full HD)</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-[#27272A] block">Frame Rate</label>
                      <select
                        value={config.fps}
                        onChange={(e) => update('fps', Number(e.target.value) as 24 | 30)}
                        className={inputClass}
                      >
                        <option value={24}>24 fps</option>
                        <option value={30}>30 fps</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-[#27272A] block">Line Weight</label>
                      <select
                        value={config.lineWeight}
                        onChange={(e) => update('lineWeight', e.target.value as ProjectConfig['lineWeight'])}
                        className={inputClass}
                      >
                        <option value="thin">Thin (3px)</option>
                        <option value="classic">Classic (5px)</option>
                        <option value="bold">Bold Meme (7px)</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-[#27272A] block">Surface Texture</label>
                      <select
                        value={config.backgroundTexture}
                        onChange={(e) => update('backgroundTexture', e.target.value as BackgroundTexture)}
                        className={inputClass}
                      >
                        <option value="chalkboard">Chalkboard</option>
                        <option value="paper-grain">Paper Grain</option>
                        <option value="crt-scanlines">CRT Scanlines</option>
                        <option value="clean-matte">Clean Matte</option>
                        <option value="noir-vignette">Noir Vignette</option>
                        <option value="parchment">Parchment</option>
                      </select>
                    </div>
                  </div>

                  {/* 6-Color Palette Override */}
                  <div className="space-y-2.5 pt-4 border-t border-[#ECECF0]">
                    <div className="flex items-center justify-between">
                      <div>
                        <label className="text-xs font-semibold text-[#27272A] block">
                          Custom Style Color Palette
                        </label>
                        <p className="text-[11px] text-[#6E6E73] mt-0.5">
                          Drives AI image color harmony, Accent highlights/captions/VFX, and SVG/canvas fallbacks.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => update('palette', { ...activeStyle.palette })}
                        className="text-[11px] font-medium text-[#6E6E73] hover:text-[#D96B0B] inline-flex items-center gap-1 shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reset to {activeStyle.code} default
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                      {(
                        [
                          ['background', 'Canvas BG', 'Backdrop & SVG fill'],
                          ['surface', 'Props Fill', 'SVG cards & props'],
                          ['ink', 'Line / Ink', 'SVG strokes & outlines'],
                          ['accent', 'Accent Pop', 'AI prompts, VFX & spoken words'],
                          ['captionText', 'Caption Ink', 'Subtitle text color'],
                          ['captionOutline', 'Caption Stroke', 'Subtitle border shadow'],
                        ] as const
                      ).map(([key, label, hint]) => (
                        <label
                          key={key}
                          title={hint}
                          className="flex flex-col gap-1 p-2.5 rounded-lg bg-[#F7F7F9] border border-[#E2E2E7]"
                        >
                          <span className="text-[11px] font-medium text-[#27272A]">{label}</span>
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              value={config.palette[key]}
                              onChange={(e) => updatePalette(key, e.target.value)}
                              className="w-6 h-6 rounded border border-black/10 bg-transparent p-0 cursor-pointer"
                            />
                            <span className="font-mono text-[11px] text-[#18181B] uppercase">
                              {config.palette[key]}
                            </span>
                          </div>
                          <span className="text-[10px] text-[#86868B] leading-tight">{hint}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                /* Character Art Mode (19 Character & Scene Art Style Presets) */
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#FAFAFC] border border-[#E5E5EA] text-[11px]">
                    <span className="text-[#52525B]">
                      Paired with Visual Style:{' '}
                      <strong className="text-[#161618]">
                        {activeStyle.code} · {activeStyle.name}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setVisualSubTab('style')}
                      className="text-[#D96B0B] hover:text-[#B45309] font-semibold"
                    >
                      Change Visual Style →
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                    {CHARACTER_ART_STYLES.map((art) => {
                      const selected = (config.characterArtStyle || 'cartoon-3d-pixar') === art.id;
                      return (
                        <button
                          key={art.id}
                          type="button"
                          onClick={() => update('characterArtStyle', art.id as CharacterArtStyle)}
                          className={`group text-left rounded-xl border overflow-hidden transition-all flex flex-col justify-between cursor-pointer ${
                            selected
                              ? 'bg-[#FFF7ED] border-[#F58216] ring-1 ring-[#F58216]/35 shadow-[0_2px_10px_rgba(245,130,22,0.12)]'
                              : 'bg-[#FAFAFC] border-[#E5E5EA] hover:border-[#C7C7D1] hover:shadow-[0_2px_8px_rgba(0,0,0,0.05)]'
                          }`}
                        >
                          <div>
                            <div className="relative aspect-[352/208] w-full bg-[#ECECF0] overflow-hidden border-b border-black/5">
                              <img
                                src={art.previewCardImage}
                                alt={`${art.label} character rendering style preview`}
                                loading="lazy"
                                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                              />
                              <div className="absolute inset-x-0 top-0 p-1.5 flex items-center justify-between gap-1">
                                <span className="px-1.5 py-0.5 rounded bg-black/75 backdrop-blur-xs font-mono text-[10px] font-semibold text-[#FDBA74]">
                                  {art.badge}
                                </span>
                                {selected && (
                                  <span className="w-5 h-5 rounded-full bg-[#F58216] text-white flex items-center justify-center shadow">
                                    <Check className="w-3 h-3 stroke-[2.75]" />
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="p-2.5 pb-1.5">
                              <div className="text-xs font-bold text-[#161618] leading-tight">
                                {art.label}
                              </div>
                              <p className="text-[11px] text-[#6E6E73] mt-1 leading-snug line-clamp-3">
                                {art.description}
                              </p>
                            </div>
                          </div>
                          <div className="text-[10px] text-[#86868B] mx-2.5 mb-2.5 mt-1 pt-1.5 border-t border-[#ECECF0] leading-tight line-clamp-2">
                            <span className="font-semibold text-[#52525B]">Best niche:</span> {art.bestFor}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION 3: AI MODELS & EPISODE QUALITY */}
          {activeTab === 'models' && (
            <div className="bg-white border border-[#E5E5EA] rounded-2xl p-4 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#161618]">
                    03. AI Engine &amp; Episode Quality
                  </h2>
                  <p className="text-xs text-[#6E6E73] mt-0.5">
                    Your active AI models are controlled globally in <strong>Studio Settings</strong> so every channel and episode stays in sync.
                  </p>
                </div>
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="px-3 py-1.5 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <Settings className="w-3.5 h-3.5 text-[#F58216]" />
                    Change Models in Settings
                  </button>
                )}
              </div>

              {/* Active Global Models Summary (Single Source of Truth from Studio Settings) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 p-3.5 rounded-xl bg-[#FAF9F6] border border-[#E5E5EA]">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#6E6E73]">
                    Script &amp; Director
                  </div>
                  <div className="text-xs font-mono font-semibold text-[#161618] truncate mt-0.5">
                    {studioSettings?.taskRouting.director.model || config.directorModel}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#1D4E4B]">
                    Vector / SVG Engine
                  </div>
                  <div className="text-xs font-mono font-semibold text-[#1D4E4B] truncate mt-0.5">
                    {studioSettings?.taskRouting.vectorSvg?.model || 'anthropic/claude-sonnet-5.5'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#6E6E73]">
                    Image Generation
                  </div>
                  <div className="text-xs font-mono font-semibold text-[#161618] truncate mt-0.5">
                    {studioSettings?.taskRouting.image.model || config.imageModel || 'google/gemini-3.1-flash-image'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#6E6E73]">
                    Voiceover TTS
                  </div>
                  <div className="text-xs font-mono font-semibold text-[#161618] truncate mt-0.5">
                    {studioSettings?.taskRouting.tts.model || config.ttsModel}
                  </div>
                </div>
              </div>

              {vectorMode ? (
                <div className="p-4 rounded-xl bg-[#F0FAF7] border border-[#CBE2DD] text-xs text-[#1D4E4B] space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <Shapes className="w-4 h-4 text-[#357B78]" />
                    Deterministic Vector &amp; Character Animation Engine Active
                  </div>
                  <p className="text-[11px] text-[#3F5C59] leading-relaxed">
                    This channel constructs visuals from reusable Storycraft 50 &amp; Everyday 50 SVG rigs, layered environments, props, and explainer diagrams — no raster AI image or AI video models are billed during production.
                  </p>
                </div>
              ) : (
                <>
                  {/* Visual Asset Pipeline Mode (Premium Full AI Images vs Fast Vector SVG vs External BYO) */}
                  <div className="space-y-2.5 pt-4 border-t border-[#ECECF0]">
                    <div>
                      <label className="text-xs font-semibold text-[#27272A] block">
                        Visual Asset Generation Engine
                      </label>
                      <p className="text-[11px] text-[#6E6E73] mt-0.5">
                        Choose full high-fidelity 2D/3D raster scenes with multimodal cast consistency, ultra-fast SVG vector art, or external prompt copy + upload.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          [
                            'premium-ai-image',
                            'Premium Full AI Images',
                            'High-consistency 2D/3D raster portraits, props & full scenes using your Settings image model',
                          ],
                          [
                            'vector-svg',
                            'Fast Vector SVG',
                            'Instant lightweight vector illustrations for rapid high-volume daily runs',
                          ],
                          [
                            'external-byo',
                            'External Prompts + Upload',
                            'Generates copy-ready prompts for Midjourney/Flux/Whisk; upload images into timeline',
                          ],
                        ] as const
                      ).map(([val, label, desc]) => {
                        const selected = (config.assetVisualMode || 'premium-ai-image') === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => update('assetVisualMode', val as AssetVisualMode)}
                            className={`text-left p-3.5 rounded-xl border transition-colors ${
                              selected
                                ? 'bg-[#FFF7ED] border-[#F58216]'
                                : 'bg-[#FAFAFC] border-[#E5E5EA] hover:border-[#C7C7D1]'
                            }`}
                          >
                            <div className="text-xs font-semibold text-[#161618]">{label}</div>
                            <div className="text-[11px] text-[#6E6E73] mt-0.5 leading-snug">{desc}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#ECECF0] max-w-sm">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-[#27272A] block">
                        Image Resolution Tier
                      </label>
                      <select
                        value={config.imageQuality || '1K'}
                        onChange={(e) => update('imageQuality', e.target.value as '1K' | '2K')}
                        className={inputClass}
                      >
                        <option value="1K">1K Crisp HD (Fastest batch rendering)</option>
                        <option value="2K">2K Ultra Sharp (Flagship detail)</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div className="space-y-2 pt-3 border-t border-[#ECECF0]">
                <label className="text-xs font-semibold text-[#27272A] block">
                  Director Reasoning Depth
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      ['low', 'Low · Fast Draft', 'Lowest latency for rapid daily batches'],
                      ['medium', 'Medium · Balanced', 'Best visual metaphors & comedic timing'],
                      ['high', 'High · Deep Directing', 'Richest staging, cast continuity & callbacks'],
                    ] as const
                  ).map(([val, label, desc]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => update('thinkingDepth', val)}
                      className={`text-left p-3.5 rounded-xl border transition-colors ${
                        config.thinkingDepth === val
                          ? 'bg-[#FFF7ED] border-[#F58216]'
                          : 'bg-[#FAFAFC] border-[#E5E5EA] hover:border-[#C7C7D1]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#161618]">{label}</div>
                      <div className="text-[11px] text-[#6E6E73] mt-0.5">{desc}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* SECTION 4: VOICE & CAST */}
          {activeTab === 'voice' && (
            <div className="bg-white border border-[#E5E5EA] rounded-2xl p-4 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div>
                <h2 className="text-base font-bold text-[#161618]">
                  04. Voiceover Casting, Language &amp; Delivery
                </h2>
                <p className="text-xs text-[#6E6E73] mt-0.5">
                  Overrides your Studio default voice for this episode — routed directly to OpenRouter HeyGen Voice 1 Turbo (supports Dual Dialogue speakers and Delivery Style tags).
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">Script &amp; Audio Language</label>
                  <select
                    value={config.language}
                    onChange={(e) => update('language', e.target.value)}
                    className={inputClass}
                  >
                    {['English', 'Spanish', 'French', 'German', 'Portuguese', 'Japanese', 'Korean', 'Hindi', 'Arabic', 'Chinese'].map(
                      (lang) => (
                        <option key={lang} value={lang}>
                          {lang}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">Narration Format</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['single', 'dual'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => update('narrationFormat', fmt)}
                        className={`py-2 text-xs rounded-lg border transition-colors ${
                          config.narrationFormat === fmt
                            ? 'bg-[#FFF7ED] border-[#F58216] text-[#B45309] font-semibold'
                            : 'bg-[#F7F7F9] border-[#E2E2E7] text-[#52525B]'
                        }`}
                      >
                        {fmt === 'single' ? 'Single Host' : 'Dual Dialogue'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">
                    Delivery Style Tag (HeyGen)
                  </label>
                  <select
                    value={config.voiceStyleTag || ''}
                    onChange={(e) => update('voiceStyleTag', e.target.value)}
                    className={inputClass}
                  >
                    {HEYGEN_STYLE_TAGS.map((st) => (
                      <option key={st.id || 'default'} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">Vocal Cue Style</label>
                  <select
                    value={config.vocalCueDensity}
                    onChange={(e) => update('vocalCueDensity', e.target.value as 'clean' | 'expressive')}
                    className={inputClass}
                  >
                    <option value="clean">Clean Narration</option>
                    <option value="expressive">Expressive Pacing</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-[#27272A] block">
                    Primary Speaker Name &amp; Voice (OpenRouter HeyGen)
                  </label>
                  <input
                    type="text"
                    value={config.primarySpeakerName}
                    onChange={(e) => update('primarySpeakerName', e.target.value)}
                    className={inputClass}
                  />
                  <div className="grid grid-cols-1 gap-1.5 max-h-[300px] overflow-y-auto pr-1">
                    {HEYGEN_VOICE_PRESETS.map((v) => {
                      const isSelected = config.primaryVoice.toLowerCase() === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => update('primaryVoice', v.id as GeminiVoiceName)}
                          className={`w-full text-left px-3 py-2 rounded-lg border transition-colors flex items-center justify-between ${
                            isSelected
                              ? 'bg-[#FFF7ED] border-[#F58216]'
                              : 'bg-[#FAFAFC] border-[#E5E5EA] hover:border-[#C7C7D1]'
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <div className="text-xs font-semibold text-[#161618]">{v.label}</div>
                            <div className="text-[11px] text-[#6E6E73] truncate">{v.vibe}</div>
                          </div>
                          {isSelected && <Check className="w-3.5 h-3.5 text-[#D96B0B] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-[#27272A] block">
                    Secondary Speaker {config.narrationFormat === 'single' ? '(Used if Dual enabled)' : '(Active)'}
                  </label>
                  <input
                    type="text"
                    value={config.secondarySpeakerName}
                    onChange={(e) => update('secondarySpeakerName', e.target.value)}
                    className={inputClass}
                  />
                  <div className="grid grid-cols-1 gap-1.5 max-h-[300px] overflow-y-auto pr-1">
                    {HEYGEN_VOICE_PRESETS.map((v) => {
                      const isSelected = config.secondaryVoice.toLowerCase() === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => update('secondaryVoice', v.id as GeminiVoiceName)}
                          className={`w-full text-left px-3 py-2 rounded-lg border transition-colors flex items-center justify-between ${
                            isSelected
                              ? 'bg-[#FFF7ED] border-[#F58216]'
                              : 'bg-[#FAFAFC] border-[#E5E5EA] hover:border-[#C7C7D1]'
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <div className="text-xs font-semibold text-[#161618]">{v.label}</div>
                            <div className="text-[11px] text-[#6E6E73] truncate">{v.bestFor}</div>
                          </div>
                          {isSelected && <Check className="w-3.5 h-3.5 text-[#D96B0B] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[#ECECF0]">
                <div className="sm:col-span-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#27272A]">
                      Voice Acting / Delivery Direction Prompt
                    </label>
                    <AiIdeaButton
                      loading={suggestingField === 'voiceDeliveryStyle'}
                      canRevert={prevSnapshot?.field === 'voiceDeliveryStyle'}
                      onRevert={handleRevertLast}
                      onClick={() => handleSuggest('voiceDeliveryStyle')}
                    />
                  </div>
                  <input
                    type="text"
                    value={config.voiceDeliveryStyle}
                    onChange={(e) => update('voiceDeliveryStyle', e.target.value)}
                    placeholder="e.g., Dry deadpan narrator with subtle comedic timing"
                    className={`${inputClass} ${syncRing('voiceDeliveryStyle')}`}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <label className="font-semibold text-[#27272A]">Inter-Scene Pause</label>
                    <span className="font-mono tabular-nums text-[#D96B0B] font-medium">
                      {config.interScenePauseSec.toFixed(2)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={config.interScenePauseSec}
                    onChange={(e) => update('interScenePauseSec', Number(e.target.value))}
                    className="w-full accent-[#F58216]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* SECTION 5: CAPTIONS & SOUND */}
          {activeTab === 'captions' && (
            <div className="bg-white border border-[#E5E5EA] rounded-2xl p-4 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div>
                <h2 className="text-base font-bold text-[#161618]">
                  05. Semantic Captions, Transitions &amp; Sound Mix
                </h2>
                <p className="text-xs text-[#6E6E73] mt-0.5">
                  Control burned-in subtitle layout, highlight words, procedural SFX volume, and ambient background bed.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">Caption Layout</label>
                  <select
                    value={config.captionMode}
                    onChange={(e) => update('captionMode', e.target.value as CaptionMode)}
                    className={inputClass}
                  >
                    <option value="single-line">Single-Line Semantic</option>
                    <option value="two-line">Two-Line Punchy</option>
                    <option value="upper-right-block">Upper-Right Block (B5)</option>
                    <option value="off">Subtitles Off</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">Caption Font</label>
                  <select
                    value={config.captionFont}
                    onChange={(e) => update('captionFont', e.target.value as ProjectConfig['captionFont'])}
                    className={inputClass}
                  >
                    <option value="Archivo Black">Archivo Black</option>
                    <option value="Nunito">Nunito Bold</option>
                    <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                    <option value="DM Sans">DM Sans</option>
                    <option value="JetBrains Mono">JetBrains Mono</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">Caption Size</label>
                  <select
                    value={config.captionSize}
                    onChange={(e) => update('captionSize', e.target.value as 'sm' | 'md' | 'lg')}
                    className={inputClass}
                  >
                    <option value="sm">Compact</option>
                    <option value="md">Standard</option>
                    <option value="lg">Bold Large</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">Placement</label>
                  <select
                    value={config.captionPosition}
                    onChange={(e) =>
                      update('captionPosition', e.target.value as ProjectConfig['captionPosition'])
                    }
                    className={inputClass}
                  >
                    <option value="bottom">Bottom Safe</option>
                    <option value="lower-third">Lower Third</option>
                    <option value="center">Center Impact</option>
                    <option value="upper-right">Upper Right</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-6 py-2">
                <label className="inline-flex items-center gap-2 text-xs text-[#27272A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.captionOutlineEnabled}
                    onChange={(e) => update('captionOutlineEnabled', e.target.checked)}
                    className="accent-[#F58216] w-4 h-4"
                  />
                  High-contrast caption outline stroke
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[#27272A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.highlightKeywords}
                    onChange={(e) => update('highlightKeywords', e.target.checked)}
                    className="accent-[#F58216] w-4 h-4"
                  />
                  Accent-color emphasis on key spoken word
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#ECECF0]">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#27272A] inline-flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5 text-[#E57A17]" />
                      Loopable Background Music Bed
                    </label>
                    <button
                      type="button"
                      disabled={config.musicMood === 'none'}
                      onClick={() => toggleBgmPreview(config.musicMood)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold inline-flex items-center gap-1 border transition-colors disabled:opacity-40 cursor-pointer ${
                        previewingBgm
                          ? 'bg-[#161618] text-white border-[#161618]'
                          : 'bg-[#FFF7ED] text-[#B45309] border-[#FDBA74] hover:bg-[#FFEDD5]'
                      }`}
                    >
                      {previewingBgm ? <Square className="w-2.5 h-2.5 fill-current" /> : <Play className="w-2.5 h-2.5 fill-current" />}
                      {previewingBgm ? 'Stop Track' : 'Play Preview'}
                    </button>
                  </div>
                  <select
                    value={config.musicMood}
                    onChange={(e) => {
                      const nextMood = e.target.value as MusicMood;
                      update('musicMood', nextMood);
                      if (previewingBgm) {
                        if (nextMood === 'none') {
                          bgmEngineRef.current?.stop();
                          setPreviewingBgm(false);
                        } else {
                          bgmEngineRef.current?.start(nextMood, Math.max(0.25, config.musicVolume || 0.25), false);
                        }
                      }
                    }}
                    className={inputClass}
                  >
                    {MUSIC_MOODS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} — {m.description}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">
                    Default Scene Transition
                  </label>
                  <select
                    value={config.defaultTransition}
                    onChange={(e) => update('defaultTransition', e.target.value as SceneTransition)}
                    className={inputClass}
                  >
                    <option value="cut">Hard Cut (Snappy)</option>
                    <option value="fade">Smooth Fade In</option>
                    <option value="flash">Impact Flash</option>
                    <option value="dip-black">Dip to Black</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <label className="font-semibold text-[#27272A]">Background Music Level</label>
                    <span className="font-mono tabular-nums text-[#D96B0B] font-medium">
                      {Math.round(config.musicVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.35}
                    step={0.01}
                    value={config.musicVolume}
                    onChange={(e) => update('musicVolume', Number(e.target.value))}
                    className="w-full accent-[#F58216]"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <label className="font-semibold text-[#27272A]">Action SFX Level</label>
                    <span className="font-mono tabular-nums text-[#D96B0B] font-medium">
                      {Math.round(config.sfxVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={config.sfxVolume}
                    onChange={(e) => update('sfxVolume', Number(e.target.value))}
                    className="w-full accent-[#F58216]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* SECTION 6: GATE & DELIVERY */}
          {activeTab === 'pipeline' && (
            <div className="bg-white border border-[#E5E5EA] rounded-2xl p-4 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div>
                <h2 className="text-base font-bold text-[#161618]">
                  06. Quality Approval Gate &amp; Publishing Automation
                </h2>
                <p className="text-xs text-[#6E6E73] mt-0.5">
                  Mirror the Stickman Video Director 20-second sample approval protocol before authorizing final MP4 renders.
                </p>
              </div>

              <div className="space-y-4">
                <label className="flex items-start gap-3 p-4 rounded-xl bg-[#F7F7F9] border border-[#E5E5EA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.enforceSampleGate}
                    onChange={(e) => update('enforceSampleGate', e.target.checked)}
                    className="accent-[#F58216] w-4 h-4 mt-0.5"
                  />
                  <div>
                    <div className="text-xs font-semibold text-[#161618]">
                      Require Sample Preview Approval Before Full MP4 Render
                    </div>
                    <div className="text-[11px] text-[#6E6E73] mt-0.5">
                      Locks final MP4 rendering until you inspect the opening preview with captions and audio in Stage 5 and click Approve.
                    </div>
                  </div>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <label className="font-semibold text-[#27272A]">Sample Review Window</label>
                      <span className="font-mono tabular-nums text-[#D96B0B] font-medium">
                        {config.sampleGateSeconds}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={45}
                      step={5}
                      value={config.sampleGateSeconds}
                      onChange={(e) => update('sampleGateSeconds', Number(e.target.value))}
                      className="w-full accent-[#F58216]"
                    />
                  </div>

                  <label className="flex items-center gap-3 p-3.5 rounded-xl bg-[#F7F7F9] border border-[#E5E5EA] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.autoGeneratePublishingKit}
                      onChange={(e) => update('autoGeneratePublishingKit', e.target.checked)}
                      className="accent-[#F58216] w-4 h-4"
                    />
                    <span className="text-xs text-[#27272A] font-medium">
                      Include YouTube Thumbnail, 5 Titles &amp; SEO Kit
                    </span>
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Rail: Live Spec Summary & Cost Estimator */}
        <div className="xl:col-span-4 space-y-4">
          <div className="bg-white border border-[#E5E5EA] rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="flex items-center justify-between border-b border-[#ECECF0] pb-3.5">
              <div>
                <div className="text-[11px] font-medium text-[#86868B]">Active Spec Snapshot</div>
                <div className="text-sm font-bold text-[#161618] mt-0.5">
                  {vectorMode ? activeVectorArtKit.label : `${activeStyle.code} · ${activeStyle.name}`}
                </div>
              </div>
              <span
                className={`font-mono text-xs font-semibold tabular-nums ${
                  vectorMode ? 'text-[#266461]' : 'text-[#D96B0B]'
                }`}
              >
                {config.aspectRatio}
              </span>
            </div>

            {/* Active Visual Direction & Character Style Mini Previews */}
            {vectorMode ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('visuals');
                    setVectorKitSubTab('library');
                  }}
                  className="group text-left rounded-lg overflow-hidden border border-[#CBE2DD] hover:border-[#357B78] bg-[#F4FAF8] transition-colors cursor-pointer"
                  title="Click to change Vector Art Kit"
                >
                  <div className="relative aspect-[352/208] w-full bg-[#F6EEDB] overflow-hidden">
                    <img
                      src={getVectorAssetPreviewUrl(activeVectorArtKit.defaultEnvironmentId, 'card')}
                      alt={`${activeVectorArtKit.label} world preview`}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#263735]/85 font-mono text-[9px] font-bold text-[#F6EEDB]">
                      {activeVectorArtKit.badge}
                    </span>
                  </div>
                  <div className="px-2 py-1">
                    <div className="text-[9px] uppercase tracking-wider text-[#4B6B68] font-semibold">
                      Art Kit World
                    </div>
                    <div className="text-[11px] font-semibold text-[#161618] truncate">
                      {activeVectorArtKit.label}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('visuals');
                    setVectorKitSubTab('generate');
                  }}
                  className="group text-left rounded-lg overflow-hidden border border-[#CBE2DD] hover:border-[#357B78] bg-[#F4FAF8] transition-colors cursor-pointer"
                  title="Click to view or generate custom Vector Art"
                >
                  <div className="relative aspect-[352/208] w-full bg-[#F6EEDB] overflow-hidden">
                    <img
                      src={getVectorAssetPreviewUrl(activeVectorArtKit.defaultCharacterIds[0], 'card')}
                      alt={`${activeVectorArtKit.label} lead rig preview`}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#263735]/85 font-mono text-[9px] font-semibold text-[#EBA94D]">
                      SVG Rig
                    </span>
                  </div>
                  <div className="px-2 py-1">
                    <div className="text-[9px] uppercase tracking-wider text-[#4B6B68] font-semibold">
                      Cast Family
                    </div>
                    <div className="text-[11px] font-semibold text-[#161618] truncate">
                      {getVectorAssetById(activeVectorArtKit.defaultCharacterIds[0])?.title || activeVectorArtKit.family}
                    </div>
                  </div>
                </button>
              </div>
            ) : config.mediaDirectionMode === 'style-focused' ? (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('visuals');
                  setVisualSubTab('style');
                }}
                className="group w-full text-left rounded-xl overflow-hidden border border-[#F58216]/45 hover:border-[#F58216] bg-[#FFFBF5] transition-colors cursor-pointer"
                title="Style-Focused Mode — click to change Visual Style"
              >
                <div className="relative aspect-[16/8] w-full bg-[#ECECF0] overflow-hidden">
                  <img
                    src={activeStyle.previewCardImage}
                    alt={`${activeStyle.code} ${activeStyle.name} preview`}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                  <div className="absolute inset-x-0 top-0 p-1.5 flex items-center justify-between gap-1">
                    <span className="px-1.5 py-0.5 rounded bg-black/75 font-mono text-[9px] font-bold text-[#FDBA74]">
                      {activeStyle.code}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#F58216] text-[#161618] font-bold text-[9px] uppercase tracking-wide shadow">
                      Style-Focused
                    </span>
                  </div>
                </div>
                <div className="px-2.5 py-2">
                  <div className="text-[11px] font-bold text-[#161618] truncate">
                    {activeStyle.name}
                  </div>
                  <div className="text-[10px] text-[#7C2D12] leading-snug mt-0.5">
                    Scenes, backgrounds &amp; story cast follow this style natively
                  </div>
                </div>
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('visuals');
                    setVisualSubTab('style');
                  }}
                  className="group text-left rounded-lg overflow-hidden border border-[#E5E5EA] hover:border-[#F58216] bg-[#FAFAFC] transition-colors cursor-pointer"
                  title="Click to customize Visual Style"
                >
                  <div className="relative aspect-[352/208] w-full bg-[#ECECF0] overflow-hidden">
                    <img
                      src={activeStyle.previewCardImage}
                      alt={`${activeStyle.code} ${activeStyle.name} preview`}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/75 font-mono text-[9px] font-bold text-[#FDBA74]">
                      {activeStyle.code}
                    </span>
                  </div>
                  <div className="px-2 py-1">
                    <div className="text-[9px] uppercase tracking-wider text-[#86868B] font-semibold">
                      Style
                    </div>
                    <div className="text-[11px] font-semibold text-[#161618] truncate">
                      {activeStyle.name}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('visuals');
                    setVisualSubTab('character');
                  }}
                  className="group text-left rounded-lg overflow-hidden border border-[#E5E5EA] hover:border-[#F58216] bg-[#FAFAFC] transition-colors cursor-pointer"
                  title="Click to customize Character & Scene Art Style"
                >
                  <div className="relative aspect-[352/208] w-full bg-[#ECECF0] overflow-hidden">
                    <img
                      src={activeCharArt.previewCardImage}
                      alt={`${activeCharArt.label} preview`}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/75 font-mono text-[9px] font-semibold text-[#FDBA74]">
                      {activeCharArt.badge}
                    </span>
                  </div>
                  <div className="px-2 py-1">
                    <div className="text-[9px] uppercase tracking-wider text-[#86868B] font-semibold">
                      Character
                    </div>
                    <div className="text-[11px] font-semibold text-[#161618] truncate">
                      {activeCharArt.label}
                    </div>
                  </div>
                </button>
              </div>
            )}

            <dl className="space-y-2.5 text-xs">
              {vectorMode ? (
                <>
                  <div className="flex justify-between">
                    <dt className="text-[#6E6E73]">Pipeline</dt>
                    <dd className="text-[#1D4E4B] font-semibold">Vector &amp; Character SVG</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#6E6E73]">Staging Focus</dt>
                    <dd className="text-[#161618] font-medium">{activeVectorFormat.label}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#6E6E73]">Motion Physics</dt>
                    <dd className="text-[#161618] font-medium capitalize">
                      {config.vectorMotionPersonality || activeVectorArtKit.motionPersonality}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#6E6E73]">SVG Library</dt>
                    <dd className="text-[#161618] font-medium">
                      100 Built-in + {userVectorAssets.length} My Art
                    </dd>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex justify-between">
                    <dt className="text-[#6E6E73]">Production Mode</dt>
                    <dd className="text-[#161618] font-semibold">
                      {activeProductionMode.label}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#6E6E73]">Visual Style</dt>
                    <dd className="text-[#161618] font-medium">
                      {activeStyle.code} · {activeStyle.name}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#6E6E73]">Character Art</dt>
                    <dd className="text-[#161618] font-medium">
                      {activeCharArt.label}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#6E6E73]">Visual Engine</dt>
                    <dd className="text-[#161618] font-medium">
                      {config.assetVisualMode === 'premium-ai-image'
                        ? 'Premium Full AI Images'
                        : config.assetVisualMode === 'external-byo'
                          ? 'External Prompt + BYO'
                          : 'Fast Vector SVG'}
                    </dd>
                  </div>
                </>
              )}
              <div className="flex justify-between gap-2">
                <dt className="text-[#6E6E73] shrink-0">Director Model</dt>
                <dd className="font-mono text-[#27272A] truncate">
                  {studioSettings?.taskRouting.director.model || config.directorModel}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#6E6E73]">Voiceover TTS</dt>
                <dd className="font-mono text-[#27272A]">
                  {config.primaryVoice} ({config.narrationFormat})
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#6E6E73]">Target Output</dt>
                <dd className="font-mono tabular-nums text-[#27272A]">
                  {config.resolution} · {config.fps}fps · {config.sceneCount} shots
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#6E6E73]">Language &amp; Captions</dt>
                <dd className="text-[#27272A]">
                  {config.language} · {config.captionMode}
                </dd>
              </div>
            </dl>

            <div className="pt-3.5 border-t border-[#ECECF0] space-y-2">
              <div className="text-xs font-bold text-[#161618]">
                Estimated Episode API Cost
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-[#6E6E73]">
                  <span>Script &amp; Cast Bible</span>
                  <span className="font-mono tabular-nums">${cost.scriptCost.toFixed(3)}</span>
                </div>
                <div className="flex justify-between text-[#6E6E73]">
                  <span>
                    Storyboard &amp;{' '}
                    {config.assetVisualMode === 'premium-ai-image' ? 'Full AI Art' : 'Vector Art'} ({project.scenes.length > 0 ? project.scenes.length : config.sceneCount} shots)
                  </span>
                  <span className="font-mono tabular-nums">${cost.storyboardCost.toFixed(3)}</span>
                </div>
                <div className="flex justify-between text-[#6E6E73]">
                  <span>Selective AI Video ({cost.selectiveVideoSec}s hero)</span>
                  <span className="font-mono tabular-nums">${cost.selectiveVideoCost.toFixed(3)}</span>
                </div>
                <div className="flex justify-between text-[#6E6E73]">
                  <span>Gemini 24kHz WAV Voiceover</span>
                  <span className="font-mono tabular-nums">${cost.audioCost.toFixed(3)}</span>
                </div>
                <div className="flex justify-between text-[#6E6E73]">
                  <span>15% Regeneration / Retry Buffer</span>
                  <span className="font-mono tabular-nums">${cost.retryAllowanceUsd.toFixed(3)}</span>
                </div>
                <div className="flex justify-between text-[#6E6E73]">
                  <span>Local FFmpeg MP4 + SFX Render</span>
                  <span className="font-mono tabular-nums text-[#15803D] font-medium">$0.000</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-[#161618] pt-2.5 border-t border-[#ECECF0]">
                  <span>Est. Total / Video</span>
                  <span className="font-mono tabular-nums text-[#D96B0B]">
                    ${cost.totalUsd.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-2 space-y-2">
              <button
                type="button"
                disabled={saving || generating}
                onClick={handleSaveAndRun}
                className="w-full py-2.5 px-4 rounded-lg bg-[#F58216] hover:bg-[#E4730D] disabled:opacity-50 text-[#161618] font-semibold text-xs transition-colors flex items-center justify-center gap-2"
              >
                {generating ? 'Generating Script & Cast...' : 'Save & Generate Script + Cast'}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                disabled={saving || generating}
                onClick={handleSave}
                className="w-full py-2.5 px-4 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] disabled:opacity-50 text-[#18181B] font-medium text-xs transition-colors flex items-center justify-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : dirty ? 'Save Configuration Changes' : 'Configuration Saved'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

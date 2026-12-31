import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  Clapperboard,
  Copy,
  ImagePlus,
  Layers,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Scissors,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Users,
  Wand2,
} from 'lucide-react';
import type {
  AiSuggestRequest,
  AiSuggestResponse,
  CameraMotion,
  SceneTransition,
  SfxCue,
  ShotFunction,
  StageMotionStyle,
  StoryScene,
  StudioProject,
  VfxOverlayStyle,
} from '../shared/types.ts';
import { getTimelineBannerTheme } from '../shared/timelineScroll.ts';
import {
  CAMERA_MOTION_OPTIONS,
  CHARACTER_ART_STYLES,
  OPENROUTER_VIDEO_MODELS,
  SFX_OPTIONS,
  SHOT_FUNCTION_OPTIONS,
  STAGE_MOTION_STYLE_OPTIONS,
  TRANSITION_OPTIONS,
  VFX_OVERLAY_OPTIONS,
  computeVisualStyleKey,
  getStyleById,
  resolveEffectiveVfx,
} from '../shared/catalog.ts';
import { formatTimecode, svgToDataUrl } from '../lib/api.ts';
import {
  buildDefaultVectorChoreography,
  isVectorProject,
} from '../shared/vectorLibrary.ts';
import { AiIdeaButton } from './AiIdeaButton.tsx';
import { VectorSceneStage } from './VectorSceneStage.tsx';
import { VectorChoreographyEditor } from './VectorStudioPanels.tsx';

interface StoryboardStageProps {
  project: StudioProject;
  generating: boolean;
  regeneratingSceneId: string | null;
  generatingSceneImgId: string | null;
  buildingVectorSceneId?: string | null;
  animatingVideoSceneId?: string | null;
  splittingBeats?: boolean;
  batchGeneratingSceneImgs: boolean;
  batchImgProgress?: { current: number; total: number; shotTitle: string } | null;
  onStopBatchSceneImgs?: () => void;
  saving: boolean;
  onGenerateStoryboard: () => Promise<void>;
  onSaveScenes: (scenes: StoryScene[]) => Promise<void>;
  onRegenerateSceneArt: (sceneId: string, note?: string) => Promise<void>;
  onGenerateSceneImage: (sceneId: string, note?: string) => Promise<void>;
  onBuildVectorScene?: (
    sceneId: string,
    note?: string,
    sceneOverride?: Partial<StoryScene>
  ) => Promise<void>;
  onGenerateSceneImagesBatch: (onlyMissing: boolean) => Promise<void>;
  onUploadSceneImage: (sceneId: string, dataUrl: string) => Promise<void>;
  defaultVideoModel?: string;
  onGenerateSceneVideo: (
    sceneId: string,
    customMotionPrompt?: string,
    videoModel?: string
  ) => Promise<void>;
  onUploadSceneVideo: (sceneId: string, dataUrl: string, filename: string) => Promise<void>;
  onRemoveSceneVideo: (sceneId: string) => Promise<void>;
  onSplitLongScenes: () => Promise<void>;
  onSuggestIdea: (req: AiSuggestRequest) => Promise<AiSuggestResponse | null>;
  onAdvanceToAudio: () => void;
}

export function StoryboardStage({
  project,
  generating,
  regeneratingSceneId,
  generatingSceneImgId,
  buildingVectorSceneId,
  animatingVideoSceneId,
  splittingBeats,
  batchGeneratingSceneImgs,
  batchImgProgress,
  onStopBatchSceneImgs,
  saving,
  onGenerateStoryboard,
  onSaveScenes,
  onRegenerateSceneArt,
  onGenerateSceneImage,
  onBuildVectorScene,
  onGenerateSceneImagesBatch,
  onUploadSceneImage,
  defaultVideoModel,
  onGenerateSceneVideo,
  onUploadSceneVideo,
  onRemoveSceneVideo,
  onSplitLongScenes,
  onSuggestIdea,
  onAdvanceToAudio,
}: StoryboardStageProps) {
  const vectorMode = isVectorProject(project.config);
  const [scenes, setScenes] = useState<StoryScene[]>(project.scenes);
  const [selectedId, setSelectedId] = useState<string | null>(project.scenes[0]?.id ?? null);
  const [artNote, setArtNote] = useState('');
  const [selectedVideoModel, setSelectedVideoModel] = useState<string>(
    defaultVideoModel || 'x-ai/grok-imagine-video-1.5-lite'
  );
  useEffect(() => {
    if (defaultVideoModel) {
      setSelectedVideoModel(defaultVideoModel);
    }
  }, [defaultVideoModel]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [suggestingKey, setSuggestingKey] = useState<string | null>(null);
  const [recentlyUpdatedFields, setRecentlyUpdatedFields] = useState<string[]>([]);
  const [prevSceneSnapshots, setPrevSceneSnapshots] = useState<
    Record<string, Partial<StoryScene>>
  >({});
  const [preferStillView, setPreferStillView] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setScenes(project.scenes);
    if (!project.scenes.some((s) => s.id === selectedId)) {
      setSelectedId(project.scenes[0]?.id ?? null);
    }
    setDirty(false);
    setPrevSceneSnapshots({});
  }, [project.id, project.scenes]);

  const activeScene = scenes.find((s) => s.id === selectedId) ?? scenes[0] ?? null;

  const projectChars = project.characters || [];
  const mainLeads = projectChars.filter((c) => c.isMainCharacter);
  const effectiveLeads = mainLeads.length > 0 ? mainLeads : projectChars.slice(0, 1);
  const projectProps = project.props || [];
  const actCount = Math.max(project.script?.acts?.length || 0, 4);
  const actOptions = Array.from({ length: actCount }, (_, i) => i + 1);
  const currentStyleKey = computeVisualStyleKey(project.config);
  const staleSceneCount = scenes.filter(
    (s) => s.customImageUrl && s.generatedForStyleKey && s.generatedForStyleKey !== currentStyleKey
  ).length;

  const flashUpdated = (fields: string[]) => {
    setRecentlyUpdatedFields(fields);
    window.setTimeout(() => setRecentlyUpdatedFields([]), 2600);
  };

  const syncRing = (fieldKey: string) =>
    recentlyUpdatedFields.includes(fieldKey)
      ? 'ring-2 ring-[#F58216]/45 border-[#F58216] bg-[#FFFBF5]'
      : '';

  const copyText = (key: string, text: string) => {
    if (!text) return;
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1600);
  };

  const updateScene = (id: string, patch: Partial<StoryScene>) => {
    setScenes((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    setDirty(true);
  };

  const toggleSceneCast = (sceneId: string, charId: string) => {
    setScenes((prev) =>
      prev.map((s) => {
        if (s.id !== sceneId) return s;
        const curr =
          s.castIds && s.castIds.length > 0 ? s.castIds : effectiveLeads.map((c) => c.id);
        const next = curr.includes(charId)
          ? curr.filter((id) => id !== charId)
          : [...curr, charId];
        return { ...s, castIds: next };
      })
    );
    setDirty(true);
  };

  const toggleSceneProp = (sceneId: string, propId: string) => {
    setScenes((prev) =>
      prev.map((s) => {
        if (s.id !== sceneId) return s;
        const curr = s.propIds || [];
        const next = curr.includes(propId) ? curr.filter((p) => p !== propId) : [...curr, propId];
        return { ...s, propIds: next };
      })
    );
    setDirty(true);
  };

  const handleSceneSuggest = async (
    field: 'sceneNarration' | 'sceneVisual' | 'sceneImagePrompt' | 'sceneModeAPrompt'
  ) => {
    if (!activeScene) return;
    const sceneId = activeScene.id;
    const prevSnapshot: Partial<StoryScene> = {
      title: activeScene.title,
      narration: activeScene.narration,
      captionText: activeScene.captionText,
      highlightWord: activeScene.highlightWord,
      visualDescription: activeScene.visualDescription,
      visualMetaphor: activeScene.visualMetaphor,
      imagePrompt: activeScene.imagePrompt,
      modeAVideoPrompt: activeScene.modeAVideoPrompt,
      sfxCue: activeScene.sfxCue,
      cameraMotion: activeScene.cameraMotion,
    };
    setSuggestingKey(field);
    try {
      const res = await onSuggestIdea({
        field,
        cascade: true,
        scene: activeScene,
      });
      if (res?.scenePatch && Object.keys(res.scenePatch).length > 0) {
        const patchKeys = Object.keys(res.scenePatch) as Array<keyof StoryScene>;
        const undoSlice: Partial<StoryScene> = {};
        for (const k of patchKeys) {
          (undoSlice as Record<string, unknown>)[k] = prevSnapshot[k];
        }
        setPrevSceneSnapshots((prev) => ({ ...prev, [`${sceneId}:${field}`]: undoSlice }));
        updateScene(sceneId, res.scenePatch);
        flashUpdated(res.updatedFields || patchKeys);
      }
    } finally {
      setSuggestingKey(null);
    }
  };

  const handleRevertSceneField = (
    field: 'sceneNarration' | 'sceneVisual' | 'sceneImagePrompt' | 'sceneModeAPrompt'
  ) => {
    if (!activeScene) return;
    const key = `${activeScene.id}:${field}`;
    const snap = prevSceneSnapshots[key];
    if (!snap) return;
    updateScene(activeScene.id, snap);
    setPrevSceneSnapshots((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    flashUpdated(Object.keys(snap));
  };

  const moveScene = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= scenes.length) return;
    const copy = [...scenes];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setScenes(copy.map((s, i) => ({ ...s, index: i + 1 })));
    setDirty(true);
  };

  const addBlankScene = () => {
    const isPortrait = project.config.aspectRatio === '9:16';
    const w = isPortrait ? 720 : 1280;
    const h = isPortrait ? 1280 : 720;
    const nextIdx = scenes.length + 1;
    const leadIds = effectiveLeads.map((c) => c.id);
    const leadNames = effectiveLeads.map((c) => c.name).join(', ') || 'Main character';
    const newScene: StoryScene = {
      id: `scene_manual_${Date.now()}`,
      index: nextIdx,
      actNumber: 1,
      title: `New Scene ${nextIdx}`,
      speaker: project.config.primarySpeakerName,
      narration: 'Write the spoken voiceover line for this scene.',
      captionText: 'New scene caption.',
      visualDescription: `${leadNames} reacting dramatically to a clean visual gag.`,
      visualMetaphor: 'Minimal editorial visual punchline.',
      imagePrompt:
        project.config.mediaDirectionMode === 'style-focused'
          ? `${getStyleById(project.config.styleId).name} visual style (${getStyleById(project.config.styleId).visualTreatment}) full-frame scene matching ${project.config.styleId} world, clean lighting, no embedded text.`
          : `${CHARACTER_ART_STYLES.find((a) => a.id === project.config.characterArtStyle)?.label || 'Cartoon 2.5D'} full-frame scene featuring ${leadNames} in ${project.config.styleId} palette, clean lighting, no embedded text.`,
      modeAVideoPrompt: `Animated scene featuring ${leadNames} matching project style and cast.`,
      castIds: project.config.mediaDirectionMode === 'style-focused' ? [] : leadIds,
      propIds: [],
      shotFunction: 'action',
      stageStyle: 'standard-cinematic',
      cameraMotion: 'zoom-in',
      transition: project.config.defaultTransition,
      sfxCue: 'pop',
      durationSec: 5,
      imageSource: 'svg',
      svgCode: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${project.config.palette.background}"/><circle cx="${w / 2}" cy="${h * 0.38}" r="48" fill="none" stroke="${project.config.palette.ink}" stroke-width="5"/><line x1="${w / 2}" y1="${h * 0.38 + 48}" x2="${w / 2}" y2="${h * 0.65}" stroke="${project.config.palette.ink}" stroke-width="5"/></svg>`,
    };
    setScenes((prev) => [...prev, newScene]);
    setSelectedId(newScene.id);
    setDirty(true);
  };

  const removeScene = (id: string) => {
    if (scenes.length <= 1) return;
    const next = scenes.filter((s) => s.id !== id).map((s, i) => ({ ...s, index: i + 1 }));
    setScenes(next);
    if (selectedId === id) setSelectedId(next[0]?.id ?? null);
    setDirty(true);
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeScene) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        if (dirty) {
          await onSaveScenes(scenes);
          setDirty(false);
        }
        await onUploadSceneImage(activeScene.id, reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleUploadVideoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeScene) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        if (dirty) {
          await onSaveScenes(scenes);
          setDirty(false);
        }
        await onUploadSceneVideo(activeScene.id, reader.result, file.name);
        setPreferStillView(false);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const totalSec = scenes.reduce((acc, s) => acc + (s.audioDurationSec ?? s.durationSec), 0);
  const fullRasterCount = scenes.filter((s) => Boolean(s.customImageUrl)).length;
  const animatedVideoCount = scenes.filter((s) => Boolean(s.videoUrl)).length;
  const longSceneCount = scenes.filter((s) => (s.audioDurationSec ?? s.durationSec) > 7.5).length;
  const hasMissingRaster = scenes.some((s) => !s.customImageUrl);

  const fieldClass =
    'w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2.5 py-2 text-xs text-[#161618] focus:outline-none focus:bg-white focus:border-[#F58216]';

  const artStyleLabel =
    project.config.mediaDirectionMode === 'style-focused'
      ? `Style-Focused (${getStyleById(project.config.styleId).name})`
      : CHARACTER_ART_STYLES.find((a) => a.id === project.config.characterArtStyle)?.label ||
        project.config.characterArtStyle;

  // Sort projectProps so props matching the active scene's actNumber appear first
  const sortedProps = activeScene
    ? [...projectProps].sort((a, b) => {
        const aMatch = (a.actNumbers || []).includes(activeScene.actNumber) ? 0 : 1;
        const bMatch = (b.actNumbers || []).includes(activeScene.actNumber) ? 0 : 1;
        return aMatch - bMatch;
      })
    : projectProps;

  const activeSceneCastIds = activeScene
    ? activeScene.castIds && activeScene.castIds.length > 0
      ? activeScene.castIds
      : effectiveLeads.map((c) => c.id)
    : [];

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-7 space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E5E5EA]">
        <div>
          <h2 className="text-lg font-bold text-[#161618]">
            Storyboard, Shot Grammar &amp; Dynamic Art Studio
          </h2>
          <p className="text-xs text-[#6E6E73] mt-0.5 font-mono tabular-nums">
            {scenes.length} shots · {formatTimecode(totalSec)} · {artStyleLabel} ·{' '}
            {fullRasterCount}/{scenes.length} images · {animatedVideoCount} animated clip
            {animatedVideoCount === 1 ? '' : 's'} ({project.config.aspectRatio})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={generating || !project.script}
            onClick={onGenerateStoryboard}
            className="px-3.5 py-2 rounded-lg bg-white border border-[#DCDCE2] hover:border-[#C7C7D1] disabled:opacity-40 text-xs font-medium text-[#161618] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
            {generating
              ? 'Directing Storyboard...'
              : scenes.length
                ? 'Regenerate Storyboard'
                : 'Generate Storyboard & Art'}
          </button>

          {longSceneCount > 0 && (
            <button
              type="button"
              disabled={splittingBeats}
              onClick={async () => {
                if (dirty) {
                  await onSaveScenes(scenes);
                  setDirty(false);
                }
                await onSplitLongScenes();
              }}
              className="px-3 py-2 rounded-lg bg-[#FFF7ED] border border-[#F58216]/50 hover:bg-[#FFEDD5] text-[#9A3412] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              title="AI Director Beat Expansion: break shots longer than 7.5s into distinct visual beats with unique shot functions, stage styles, and fresh artwork prompts"
            >
              <Scissors className="w-3.5 h-3.5 text-[#F58216]" />
              {splittingBeats
                ? 'AI Expanding Beats...'
                : `AI Expand ${longSceneCount} Long Shot${longSceneCount === 1 ? '' : 's'}`}
            </button>
          )}

          {scenes.length > 0 && !vectorMode && (
            <button
              type="button"
              disabled={batchGeneratingSceneImgs || generating}
              onClick={async () => {
                if (dirty) {
                  await onSaveScenes(scenes);
                  setDirty(false);
                }
                await onGenerateSceneImagesBatch(hasMissingRaster);
              }}
              className="px-3.5 py-2 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Wand2 className={`w-3.5 h-3.5 ${batchGeneratingSceneImgs ? 'animate-spin' : ''}`} />
              {batchGeneratingSceneImgs
                ? 'Rendering Full AI Scenes...'
                : hasMissingRaster
                  ? 'Render Missing AI Images'
                  : 'Re-render All AI Images'}
            </button>
          )}

          <button
            type="button"
            onClick={addBlankScene}
            className="px-3 py-2 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] text-xs font-medium text-[#18181B] inline-flex items-center gap-1 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Shot
          </button>

          {scenes.length > 0 && (
            <>
              <button
                type="button"
                disabled={saving || !dirty}
                onClick={async () => {
                  await onSaveScenes(scenes);
                  setDirty(false);
                }}
                className="px-3.5 py-2 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] disabled:opacity-40 text-xs font-medium text-[#18181B] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save'}
              </button>

              <button
                type="button"
                onClick={async () => {
                  if (dirty) {
                    await onSaveScenes(scenes);
                    setDirty(false);
                  }
                  onAdvanceToAudio();
                }}
                className="px-4 py-2 rounded-lg bg-[#F58216] hover:bg-[#E4730D] text-[#161618] font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                Next: Voiceover Studio
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Stale-Asset Dependency Banner (when Visual Style / Character Art / Aspect Ratio changed after rendering) */}
      {staleSceneCount > 0 && !batchGeneratingSceneImgs && (
        <div className="bg-[#FFFBEB] border border-[#F59E0B]/50 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 text-[#92400E]">
            <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                {staleSceneCount} rendered shot{staleSceneCount === 1 ? '' : 's'} used an older Visual Style or Aspect Ratio
              </div>
              <div className="text-[11px] text-[#B45309]">
                Your script &amp; shot grammar are intact. Re-render scene images to sync them with your active visual spec ({project.config.styleId} · {artStyleLabel} · {project.config.aspectRatio}).
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={batchGeneratingSceneImgs || generating}
            onClick={async () => {
              if (dirty) {
                await onSaveScenes(scenes);
                setDirty(false);
              }
              await onGenerateSceneImagesBatch(false);
            }}
            className="px-3 py-1.5 rounded-lg bg-[#D97706] hover:bg-[#B45309] text-white font-semibold text-[11px] inline-flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className="w-3 h-3" />
            Re-render Outdated Shots
          </button>
        </div>
      )}

      {/* Live Progressive AI Scene Render Progress Bar (never times out) */}
      {batchGeneratingSceneImgs && batchImgProgress && (
        <div className="bg-[#FFF7ED] border border-[#F58216]/50 rounded-xl px-4 py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[#9A3412]">
              <Wand2 className="w-3.5 h-3.5 animate-spin text-[#F58216]" />
              <span>
                Rendering AI Scene {batchImgProgress.current} of {batchImgProgress.total} — &ldquo;{batchImgProgress.shotTitle}&rdquo;
              </span>
            </div>
            {onStopBatchSceneImgs && (
              <button
                type="button"
                onClick={onStopBatchSceneImgs}
                className="px-2.5 py-1 rounded-md bg-white border border-[#F58216]/40 hover:bg-[#FFEDD5] text-[11px] font-semibold text-[#9A3412]"
              >
                Stop After Current
              </button>
            )}
          </div>
          <div className="h-1.5 w-full bg-[#FED7AA] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#F58216] transition-all duration-300"
              style={{
                width: `${Math.max(8, Math.round((batchImgProgress.current / Math.max(1, batchImgProgress.total)) * 100))}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Active Cast Continuity & Visual Engine Status Bar */}
      <div className="bg-white border border-[#E5E5EA] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[#161618] inline-flex items-center gap-1.5">
            <Star className="w-3.5 h-3.5 text-[#E57A17]" fill="currentColor" />
            Active Main Cast:
          </span>
          {effectiveLeads.length === 0 ? (
            <span className="text-[#86868B]">
              No cast defined yet (create characters in Stage 2).
            </span>
          ) : (
            effectiveLeads.map((lead) => (
              <span
                key={lead.id}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#FFF7ED] border border-[#F58216]/40 text-[#B45309] font-medium text-[11px]"
              >
                {(lead.avatarImageUrl || lead.svgAvatar) && (
                  <img
                    src={lead.avatarImageUrl || svgToDataUrl(lead.svgAvatar)}
                    alt={lead.name}
                    className="w-4 h-4 rounded object-cover"
                  />
                )}
                {lead.name}
                <span className="text-[10px] text-[#6E6E73]">
                  ({lead.avatarImageUrl ? 'Ref IMG active' : 'Style sheet'})
                </span>
              </span>
            ))
          )}
        </div>
        <div className="text-[11px] text-[#6E6E73] flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-[#E57A17]" />
          <span>
            Engine:{' '}
            <strong className="text-[#161618]">
              {project.config.assetVisualMode === 'premium-ai-image'
                ? `Premium AI (${project.config.imageModel || 'gemini-3.1-flash-lite-image'})`
                : project.config.assetVisualMode === 'external-byo'
                  ? 'External Prompts + BYO Upload'
                  : 'Fast Vector SVG'}
            </strong>
          </span>
        </div>
      </div>

      {scenes.length === 0 ? (
        <div className="bg-white border border-[#E5E5EA] rounded-2xl py-16 px-6 text-center space-y-3">
          <div className="text-sm font-semibold text-[#161618]">Storyboard Queue Is Empty</div>
          <p className="text-xs text-[#6E6E73] max-w-md mx-auto">
            {project.script
              ? `Generate ${project.config.sceneCount} ${artStyleLabel} shots starring ${effectiveLeads.map((c) => c.name).join(', ') || 'your cast'} with Act-matched side props and copy-ready full image prompts.`
              : 'Generate or write a script in Stage 2 first, or click Add Shot to build scenes manually.'}
          </p>
          {project.script && (
            <button
              type="button"
              disabled={generating}
              onClick={onGenerateStoryboard}
              className="mt-2 px-5 py-2.5 rounded-lg bg-[#F58216] hover:bg-[#E4730D] disabled:opacity-50 text-[#161618] font-semibold text-xs"
            >
              {generating ? 'Directing Scenes & Rendering Art...' : 'Generate Storyboard & Scene Art'}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left 4 cols: Scene Sequence Rail */}
          <div className="xl:col-span-4 space-y-2 max-h-[920px] overflow-y-auto pr-1">
            {scenes.map((scene, idx) => {
              const isSelected = activeScene?.id === scene.id;
              const imgSrc = scene.customImageUrl || svgToDataUrl(scene.svgCode);
              const isStale = Boolean(
                scene.customImageUrl &&
                  scene.generatedForStyleKey &&
                  scene.generatedForStyleKey !== currentStyleKey
              );
              const visualLabel =
                scene.customImageUrl
                  ? scene.imageSource === 'uploaded'
                    ? 'Uploaded'
                    : 'AI 2D/3D'
                  : 'SVG';
              return (
                <div
                  key={scene.id}
                  onClick={() => setSelectedId(scene.id)}
                  className={`p-3 rounded-xl border cursor-pointer transition-colors flex gap-3 items-start ${
                    isSelected
                      ? 'bg-[#FFF7ED] border-[#F58216]'
                      : 'bg-white border-[#E5E5EA] hover:border-[#C7C7D1]'
                  }`}
                >
                  <div className="relative w-24 aspect-video rounded-md overflow-hidden bg-[#18181B] border border-black/10 shrink-0">
                    {vectorMode ? (
                      <VectorSceneStage
                        choreography={
                          scene.vectorChoreography ||
                          buildDefaultVectorChoreography(scene, project.config, project.characters)
                        }
                        frame={18}
                        totalFrames={120}
                        fps={project.config.fps || 30}
                        aspectRatio={project.config.aspectRatio}
                        motionPersonality={project.config.vectorMotionPersonality}
                        palette={project.config.palette}
                        customAssets={project.customVectorAssets || []}
                      />
                    ) : (
                      imgSrc && (
                        <img
                          src={imgSrc}
                          alt={scene.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      )
                    )}
                    <span
                      className={`absolute top-1 left-1 px-1 py-0.5 rounded text-[8px] font-mono font-bold ${
                        vectorMode
                          ? 'bg-[#357B78] text-white'
                          : scene.videoUrl
                            ? 'bg-[#16A34A] text-white'
                            : scene.customImageUrl
                              ? 'bg-[#F58216] text-[#161618]'
                              : 'bg-black/70 text-white'
                      }`}
                    >
                      {vectorMode
                        ? 'VECTOR'
                        : scene.videoUrl
                          ? scene.videoSource === 'uploaded-video'
                            ? 'MP4'
                            : 'AI VID'
                          : visualLabel}
                    </span>
                    {!vectorMode && scene.recommendAiVideo && !scene.videoUrl && (
                      <span
                        title={scene.aiVideoReason || 'Director-recommended AI video shot'}
                        className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-[#18181B]/90 text-[#FDBA74] text-[8px] font-mono font-bold"
                      >
                        AI★
                      </span>
                    )}
                    {isStale && (
                      <span
                        title="Rendered under a previous Visual Style or Aspect Ratio"
                        className="absolute top-1 right-1 px-1 py-0.5 rounded bg-[#D97706] text-white text-[8px] font-mono font-bold"
                      >
                        STALE
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#D96B0B] tabular-nums">
                        Shot {String(idx + 1).padStart(2, '0')} · Act {scene.actNumber || 1}
                      </span>
                      <span className="font-mono text-[11px] text-[#86868B] tabular-nums">
                        {(scene.audioDurationSec ?? scene.durationSec).toFixed(1)}s
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[#161618] truncate mt-0.5">
                      {scene.title}
                    </div>
                    <div className="text-[11px] text-[#6E6E73] line-clamp-2 mt-0.5">
                      {scene.narration}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-[#86868B]">
                      {scene.shotFunction && (
                        <span className="px-1.5 py-0.2 rounded bg-[#F5F5F7] border border-[#E5E5EA] text-[#27272A]">
                          {scene.shotFunction}
                        </span>
                      )}
                      {scene.stageStyle && scene.stageStyle !== 'standard-cinematic' ? (
                        <span className="text-[#B45309] font-semibold">
                          {scene.stageStyle.replace(/-/g, ' ')}
                        </span>
                      ) : (
                        <span>{scene.cameraMotion}</span>
                      )}
                      {(scene.propIds?.length || 0) > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#B45309] font-semibold">
                            {scene.propIds!.length} prop{scene.propIds!.length === 1 ? '' : 's'}
                          </span>
                        </>
                      )}
                      {scene.audioUrl && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#15803D] font-semibold">voiced</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right 8 cols: Active Scene Inspector */}
          {activeScene && (
            <div className="xl:col-span-8 bg-white border border-[#E5E5EA] rounded-2xl p-4 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#ECECF0]">
                <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
                  <span className="font-mono text-xs font-semibold text-[#D96B0B] tabular-nums shrink-0">
                    Shot {String(activeScene.index).padStart(2, '0')}
                  </span>
                  <select
                    value={activeScene.actNumber || 1}
                    onChange={(e) =>
                      updateScene(activeScene.id, { actNumber: Number(e.target.value) })
                    }
                    className="bg-[#F7F7F9] border border-[#E2E2E7] rounded-md px-2 py-1 text-[11px] font-mono font-semibold text-[#27272A]"
                  >
                    {actOptions.map((n) => (
                      <option key={n} value={n}>
                        Act {n}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={activeScene.title}
                    onChange={(e) => updateScene(activeScene.id, { title: e.target.value })}
                    className="bg-transparent text-base font-bold text-[#161618] focus:outline-none border-b border-transparent focus:border-[#F58216] flex-1 min-w-[120px]"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => moveScene(activeScene.index - 1, -1)}
                    disabled={activeScene.index === 1}
                    title="Move scene earlier"
                    className="p-1.5 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] disabled:opacity-30 text-[#27272A]"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveScene(activeScene.index - 1, 1)}
                    disabled={activeScene.index === scenes.length}
                    title="Move scene later"
                    className="p-1.5 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] disabled:opacity-30 text-[#27272A]"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeScene(activeScene.id)}
                    disabled={scenes.length <= 1}
                    title="Delete scene"
                    className="p-1.5 rounded-lg bg-[#EFEFF3] hover:bg-[#FEF2F2] hover:text-[#DC2626] disabled:opacity-30 text-[#6E6E73]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {project.config.productionMode === 'timeline-scroll-strip' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded-xl bg-[#FFFBF5] border border-[#F58216]/40">
                  <div>
                    <label className="text-[10px] font-bold uppercase tracking-wide text-[#9A3412] block mb-1">
                      Top Banner Badge
                    </label>
                    <input
                      type="text"
                      value={activeScene.timelineBadge || `${project.config.timelineScroll?.timeUnit?.toUpperCase() || 'DAY'} ${activeScene.index}`}
                      onChange={(e) => updateScene(activeScene.id, { timelineBadge: e.target.value })}
                      placeholder="DAY 1"
                      className="w-full bg-white border border-[#FDBA74] rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#9A3412]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[10px] font-bold uppercase tracking-wide text-[#9A3412] block mb-1">
                      Mini Card Caption (Overlaid Below Title)
                    </label>
                    <input
                      type="text"
                      value={activeScene.timelineCaption ?? activeScene.captionText ?? ''}
                      onChange={(e) => updateScene(activeScene.id, { timelineCaption: e.target.value })}
                      placeholder="Short 1–2 line explanation of what happens on this day..."
                      className="w-full bg-white border border-[#FDBA74] rounded-lg px-2.5 py-1.5 text-xs text-[#161618]"
                    />
                  </div>
                </div>
              )}

              {/* Scene Canvas Preview (Vector Choreography Studio OR Raster Monitor Frame) */}
              {vectorMode ? (
                <VectorChoreographyEditor
                  scene={activeScene}
                  config={project.config}
                  characters={project.characters}
                  customAssets={project.customVectorAssets || []}
                  buildingScene={buildingVectorSceneId === activeScene.id}
                  onChangeChoreography={(nextChoreography) =>
                    updateScene(activeScene.id, { vectorChoreography: nextChoreography })
                  }
                  onRebuildWithAi={async (note) => {
                    if (dirty) {
                      await onSaveScenes(scenes);
                      setDirty(false);
                    }
                    if (onBuildVectorScene) {
                      await onBuildVectorScene(activeScene.id, note, activeScene);
                    }
                  }}
                />
              ) : (
                <>
                  <div className="flex flex-col items-center bg-[#F4F4F6] border border-[#E5E5EA] rounded-xl p-4">
                {project.config.productionMode === 'timeline-scroll-strip' ? (() => {
                  const theme = getTimelineBannerTheme(project.config.timelineScroll?.bannerTheme);
                  const badge =
                    activeScene.timelineBadge ||
                    `${project.config.timelineScroll?.timeUnit?.toUpperCase() || 'DAY'} ${activeScene.index}`;
                  const cap = activeScene.timelineCaption ?? activeScene.captionText ?? '';
                  return (
                    <div
                      className="w-full max-w-[340px] rounded-xl overflow-hidden shadow-[0_8px_28px_rgba(0,0,0,0.16)] flex flex-col"
                      style={{
                        border: `2px solid ${theme.borderColor}`,
                        backgroundColor: theme.captionBg,
                      }}
                    >
                      <div
                        className="px-3 py-2 text-center font-black uppercase tracking-wide text-base leading-none border-b-2"
                        style={{
                          backgroundColor: theme.headerBg,
                          color: theme.headerText,
                          borderColor: theme.borderColor,
                        }}
                      >
                        {badge}
                      </div>
                      <div
                        className="px-3 py-1.5 text-center font-extrabold text-sm leading-tight border-b-2 truncate"
                        style={{
                          backgroundColor: theme.titleBg,
                          color: theme.titleText,
                          borderColor: theme.borderColor,
                        }}
                      >
                        {activeScene.title}
                      </div>
                      {cap && (
                        <div
                          className="px-3 py-1.5 text-center font-medium text-xs leading-snug"
                          style={{
                            backgroundColor: theme.captionBg,
                            color: theme.captionText,
                          }}
                        >
                          {cap}
                        </div>
                      )}
                      <div className="relative w-full aspect-[3/4] bg-[#111318] overflow-hidden">
                        {activeScene.videoUrl && !preferStillView ? (
                          <video
                            key={activeScene.videoUrl}
                            src={activeScene.videoUrl}
                            controls
                            autoPlay
                            loop={Boolean(activeScene.allowVideoLoop)}
                            muted
                            playsInline
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img
                            src={activeScene.customImageUrl || svgToDataUrl(activeScene.svgCode)}
                            alt={activeScene.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                    </div>
                  );
                })() : (
                <div
                  className={`relative overflow-hidden rounded-lg bg-[#111318] shadow-[0_6px_24px_rgba(0,0,0,0.12)] ${
                    project.config.aspectRatio === '9:16'
                      ? 'w-full max-w-[240px] aspect-[9/16]'
                      : 'w-full max-w-[680px] aspect-video'
                  }`}
                >
                  {activeScene.videoUrl && !preferStillView ? (
                    <video
                      key={activeScene.videoUrl}
                      src={activeScene.videoUrl}
                      controls
                      autoPlay
                      loop={Boolean(activeScene.allowVideoLoop)}
                      muted
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={activeScene.customImageUrl || svgToDataUrl(activeScene.svgCode)}
                      alt={activeScene.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold shadow ${
                        activeScene.videoUrl && !preferStillView
                          ? 'bg-[#16A34A] text-white'
                          : activeScene.customImageUrl
                            ? 'bg-[#F58216] text-[#161618]'
                            : 'bg-black/70 text-white'
                      }`}
                    >
                      {activeScene.videoUrl && !preferStillView
                        ? activeScene.videoSource === 'uploaded-video'
                          ? `BYO MP4 Clip (${activeScene.videoDurationSec || 5}s)`
                          : `AI Animated Video (${activeScene.videoDurationSec || 6}s)`
                        : activeScene.customImageUrl
                          ? activeScene.imageSource === 'uploaded'
                            ? 'Custom Uploaded Art'
                            : `Full AI Image (${artStyleLabel})`
                          : `Vector SVG (${artStyleLabel})`}
                    </span>
                    {activeScene.videoUrl && (
                      <button
                        type="button"
                        onClick={() => setPreferStillView((v) => !v)}
                        className="px-2 py-0.5 rounded-md bg-black/75 hover:bg-black text-white text-[10px] font-mono font-semibold"
                      >
                        {preferStillView ? 'Show Video Clip' : 'View Still Frame'}
                      </button>
                    )}
                  </div>
                  {project.config.captionMode !== 'off' && activeScene.captionText && (!activeScene.videoUrl || preferStillView) && (
                    <div className="absolute inset-x-4 bottom-3 text-center pointer-events-none">
                      <span
                        className="inline-block px-3 py-1 rounded text-sm font-bold leading-snug"
                        style={{
                          color: project.config.palette.captionText,
                          backgroundColor: 'rgba(0,0,0,0.62)',
                        }}
                      >
                        {activeScene.captionText}
                      </span>
                    </div>
                  )}
                </div>
                )}

                {/* Active Cast in Shot Selector */}
                {projectChars.length > 0 && (
                  <div className="w-full mt-3 pt-3 border-t border-[#E5E5EA] flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-[#52525B] inline-flex items-center gap-1 mr-1">
                      <Users className="w-3 h-3 text-[#E57A17]" />
                      Active Cast in Shot:
                    </span>
                    {projectChars.map((char) => {
                      const active = activeSceneCastIds.includes(char.id);
                      return (
                        <button
                          key={char.id}
                          type="button"
                          onClick={() => toggleSceneCast(activeScene.id, char.id)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                            active
                              ? 'bg-[#FFF7ED] border-[#F58216] text-[#B45309] font-semibold'
                              : 'bg-white border-[#DCDCE2] text-[#52525B] hover:border-[#C7C7D1]'
                          }`}
                        >
                          {char.isMainCharacter && (
                            <Star className="w-2.5 h-2.5 text-[#E57A17]" fill="currentColor" />
                          )}
                          {active ? '✓ ' : '+ '}
                          {char.name}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Attach Side Props to This Shot (Highlighting Act-Matched Props) */}
                {sortedProps.length > 0 && (
                  <div className="w-full mt-2.5 pt-2.5 border-t border-[#E5E5EA] flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-[#52525B] inline-flex items-center gap-1 mr-1">
                      <Package className="w-3 h-3 text-[#E57A17]" />
                      Side Props in Shot:
                    </span>
                    {sortedProps.map((prop) => {
                      const active = (activeScene.propIds || []).includes(prop.id);
                      const matchesAct = (prop.actNumbers || []).includes(activeScene.actNumber);
                      return (
                        <button
                          key={prop.id}
                          type="button"
                          onClick={() => toggleSceneProp(activeScene.id, prop.id)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                            active
                              ? 'bg-[#FFF7ED] border-[#F58216] text-[#B45309] font-semibold'
                              : matchesAct
                                ? 'bg-white border-[#F58216]/45 text-[#27272A]'
                                : 'bg-white border-[#DCDCE2] text-[#52525B] hover:border-[#C7C7D1]'
                          }`}
                        >
                          {active ? '✓ ' : '+ '}
                          {prop.name}
                          {matchesAct && (
                            <span className="text-[9px] font-mono text-[#D96B0B] ml-0.5">
                              Act {activeScene.actNumber}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Art Revision Note + 3 Visual Paths (Full AI Image / BYO Upload / Vector SVG) */}
                <div className="w-full mt-3 pt-3 border-t border-[#E5E5EA] space-y-2.5">
                  <input
                    type="text"
                    value={artNote}
                    onChange={(e) => setArtNote(e.target.value)}
                    placeholder="Optional visual tweak (e.g., closer reaction shot, dramatic warm rim lighting, hold prop higher)..."
                    className="w-full bg-white border border-[#DCDCE2] rounded-lg px-3 py-1.5 text-xs text-[#161618] placeholder:text-[#8E8E93] focus:outline-none focus:border-[#F58216]"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={generatingSceneImgId === activeScene.id || batchGeneratingSceneImgs}
                      onClick={async () => {
                        if (dirty) {
                          await onSaveScenes(scenes);
                          setDirty(false);
                        }
                        await onGenerateSceneImage(activeScene.id, artNote);
                        setArtNote('');
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-[#F58216] hover:bg-[#E4730D] disabled:opacity-45 text-[#161618] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Wand2
                        className={`w-3.5 h-3.5 ${generatingSceneImgId === activeScene.id ? 'animate-spin' : ''}`}
                      />
                      {generatingSceneImgId === activeScene.id
                        ? 'Rendering AI Image...'
                        : activeScene.customImageUrl
                          ? 'Regenerate Full AI Image'
                          : 'Generate Full AI Image'}
                    </button>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleUploadFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[#DCDCE2] hover:border-[#F58216] text-[#18181B] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-[#E57A17]" />
                      Upload Own Image (BYO)
                    </button>

                    <button
                      type="button"
                      disabled={regeneratingSceneId === activeScene.id}
                      onClick={async () => {
                        if (dirty) {
                          await onSaveScenes(scenes);
                          setDirty(false);
                        }
                        await onRegenerateSceneArt(activeScene.id, artNote);
                        setArtNote('');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] disabled:opacity-45 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${regeneratingSceneId === activeScene.id ? 'animate-spin' : ''}`}
                      />
                      {regeneratingSceneId === activeScene.id ? 'Redrawing SVG...' : 'Redraw Vector SVG'}
                    </button>

                    {activeScene.customImageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          updateScene(activeScene.id, {
                            customImageUrl: undefined,
                            imageSource: 'svg',
                          })
                        }
                        title="Clear raster image and display Vector SVG"
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-[#6E6E73] hover:text-[#161618] inline-flex items-center gap-1 ml-auto"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Use SVG
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Standalone Full Scene Image Prompt (Works for Nano Banana OR External Midjourney/Flux/Whisk + Upload!) */}
              <div className="bg-[#FAFAFC] border border-[#E5E5EA] rounded-xl p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="text-xs font-bold text-[#161618] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#E57A17]" />
                      Full Scene Image Prompt (Built-in AI or External Tool + Upload)
                    </label>
                    <p className="text-[11px] text-[#6E6E73]">
                      Click <strong>Generate Full AI Image</strong> above, or copy this prompt to generate externally and upload your PNG/JPG right into the timeline.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <AiIdeaButton
                      loading={suggestingKey === 'sceneImagePrompt'}
                      label="Refine Image Prompt"
                      canRevert={Boolean(
                        prevSceneSnapshots[`${activeScene.id}:sceneImagePrompt`]
                      )}
                      onRevert={() => handleRevertSceneField('sceneImagePrompt')}
                      onClick={() => handleSceneSuggest('sceneImagePrompt')}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          'imagePrompt',
                          activeScene.imagePrompt || activeScene.visualDescription
                        )
                      }
                      className="px-2.5 py-1 rounded-md bg-white border border-[#DCDCE2] hover:border-[#F58216] text-[11px] font-semibold text-[#18181B] inline-flex items-center gap-1"
                    >
                      {copiedKey === 'imagePrompt' ? (
                        <Check className="w-3 h-3 text-[#15803D]" />
                      ) : (
                        <Copy className="w-3 h-3 text-[#E57A17]" />
                      )}
                      {copiedKey === 'imagePrompt' ? 'Copied' : 'Copy Image Prompt'}
                    </button>
                  </div>
                </div>
                <textarea
                  rows={3}
                  value={activeScene.imagePrompt || ''}
                  onChange={(e) => updateScene(activeScene.id, { imagePrompt: e.target.value })}
                  placeholder="Detailed 2D/2.5D/3D scene composition prompt describing the active main character, props, lighting, and expression..."
                  className={`w-full bg-white border border-[#E2E2E7] rounded-lg px-3 py-2 text-xs font-mono text-[#27272A] leading-relaxed focus:outline-none focus:border-[#F58216] transition-all ${syncRing('imagePrompt')}`}
                />
              </div>
                </>
              )}

              {/* Editable Shot Narration & Caption */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#27272A]">Spoken Narration</label>
                    <AiIdeaButton
                      loading={suggestingKey === 'sceneNarration'}
                      label="AI Rewrite + Sync"
                      title="Generate punchier narration, caption, and matching visual beat"
                      canRevert={Boolean(prevSceneSnapshots[`${activeScene.id}:sceneNarration`])}
                      onRevert={() => handleRevertSceneField('sceneNarration')}
                      onClick={() => handleSceneSuggest('sceneNarration')}
                    />
                  </div>
                  <textarea
                    rows={3}
                    value={activeScene.narration}
                    onChange={(e) => updateScene(activeScene.id, { narration: e.target.value })}
                    className={`w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-3 py-2 text-xs text-[#161618] leading-relaxed focus:outline-none focus:bg-white focus:border-[#F58216] transition-all ${syncRing('narration')}`}
                  />
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[#27272A] block">
                      On-Screen Semantic Caption
                    </label>
                    <input
                      type="text"
                      value={activeScene.captionText}
                      onChange={(e) => updateScene(activeScene.id, { captionText: e.target.value })}
                      className={`${fieldClass} transition-all ${syncRing('captionText')}`}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#6E6E73] block">
                        Highlight Word
                      </label>
                      <input
                        type="text"
                        value={activeScene.highlightWord || ''}
                        onChange={(e) =>
                          updateScene(activeScene.id, { highlightWord: e.target.value })
                        }
                        className={`w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#D96B0B] transition-all ${syncRing('highlightWord')}`}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#6E6E73] block">Speaker</label>
                      <input
                        type="text"
                        value={activeScene.speaker}
                        onChange={(e) => updateScene(activeScene.id, { speaker: e.target.value })}
                        className="w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2.5 py-1.5 text-xs text-[#161618]"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Visual Staging & Metaphor with AI Re-run */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#ECECF0]">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#27272A]">
                      Visual Staging Direction
                    </label>
                    <AiIdeaButton
                      loading={suggestingKey === 'sceneVisual'}
                      label="New Visual Idea"
                      title="Re-imagine visual staging, metaphor, image prompt, camera motion & SFX cue"
                      canRevert={Boolean(prevSceneSnapshots[`${activeScene.id}:sceneVisual`])}
                      onRevert={() => handleRevertSceneField('sceneVisual')}
                      onClick={() => handleSceneSuggest('sceneVisual')}
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={activeScene.visualDescription}
                    onChange={(e) =>
                      updateScene(activeScene.id, { visualDescription: e.target.value })
                    }
                    className={`${fieldClass} transition-all ${syncRing('visualDescription')}`}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">
                    Visual Metaphor / Gag
                  </label>
                  <textarea
                    rows={2}
                    value={activeScene.visualMetaphor}
                    onChange={(e) =>
                      updateScene(activeScene.id, { visualMetaphor: e.target.value })
                    }
                    className={`${fieldClass} transition-all ${syncRing('visualMetaphor')}`}
                  />
                </div>
              </div>

              {/* Camera, Stage Motion Style, Shot Function, Transition, SFX, VFX, Duration */}
              <div className="bg-[#FAFAFC] border border-[#E5E5EA] rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#161618]">
                    Director Shot Grammar &amp; Stage Presentation
                  </span>
                  {activeScene.sequenceTitle && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white border border-[#E2E2E7] text-[#52525B]">
                      Seq: {activeScene.sequenceTitle}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#6E6E73] block">
                      Shot Function (Visual Grammar)
                    </label>
                    <select
                      value={activeScene.shotFunction || 'action'}
                      onChange={(e) =>
                        updateScene(activeScene.id, {
                          shotFunction: e.target.value as ShotFunction,
                        })
                      }
                      className={fieldClass}
                    >
                      {SHOT_FUNCTION_OPTIONS.map((sf) => (
                        <option key={sf.id} value={sf.id}>
                          {sf.label} — {sf.purpose}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#6E6E73] block">
                      Stage Motion Style (Dynamic Presentation)
                    </label>
                    <select
                      value={activeScene.stageStyle || 'standard-cinematic'}
                      onChange={(e) =>
                        updateScene(activeScene.id, {
                          stageStyle: e.target.value as StageMotionStyle,
                        })
                      }
                      className={fieldClass}
                    >
                      {STAGE_MOTION_STYLE_OPTIONS.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.label} — {st.desc}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Beat Progression (Start -> Visual Change -> End + Viewer Learns) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#ECECF0]">
                  <div className="space-y-1">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6E73] block">
                      Beat Start Visual
                    </label>
                    <input
                      type="text"
                      value={activeScene.beatState?.startVisual || ''}
                      onChange={(e) =>
                        updateScene(activeScene.id, {
                          beatState: {
                            startVisual: e.target.value,
                            visualChange: activeScene.beatState?.visualChange || '',
                            endVisual: activeScene.beatState?.endVisual || '',
                            viewerLearns: activeScene.beatState?.viewerLearns || '',
                          },
                        })
                      }
                      placeholder="What appears in frame at 0%..."
                      className="w-full bg-white border border-[#E2E2E7] rounded-lg px-2.5 py-1.5 text-[11px] text-[#161618] focus:outline-none focus:border-[#F58216]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-[#D96B0B] block">
                      Visual Change (Mid-Beat)
                    </label>
                    <input
                      type="text"
                      value={activeScene.beatState?.visualChange || ''}
                      onChange={(e) =>
                        updateScene(activeScene.id, {
                          beatState: {
                            startVisual: activeScene.beatState?.startVisual || '',
                            visualChange: e.target.value,
                            endVisual: activeScene.beatState?.endVisual || '',
                            viewerLearns: activeScene.beatState?.viewerLearns || '',
                          },
                        })
                      }
                      placeholder="What moves, reveals, or escalates..."
                      className="w-full bg-white border border-[#E2E2E7] rounded-lg px-2.5 py-1.5 text-[11px] text-[#161618] focus:outline-none focus:border-[#F58216]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-[#15803D] block">
                      Beat End Visual
                    </label>
                    <input
                      type="text"
                      value={activeScene.beatState?.endVisual || ''}
                      onChange={(e) =>
                        updateScene(activeScene.id, {
                          beatState: {
                            startVisual: activeScene.beatState?.startVisual || '',
                            visualChange: activeScene.beatState?.visualChange || '',
                            endVisual: e.target.value,
                            viewerLearns: activeScene.beatState?.viewerLearns || '',
                          },
                        })
                      }
                      placeholder="Final landed pose or reveal..."
                      className="w-full bg-white border border-[#E2E2E7] rounded-lg px-2.5 py-1.5 text-[11px] text-[#161618] focus:outline-none focus:border-[#F58216]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">
                    Camera Motion
                  </label>
                  <select
                    value={activeScene.cameraMotion}
                    onChange={(e) =>
                      updateScene(activeScene.id, { cameraMotion: e.target.value as CameraMotion })
                    }
                    className={fieldClass}
                  >
                    {CAMERA_MOTION_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">Transition</label>
                  <select
                    value={activeScene.transition}
                    onChange={(e) =>
                      updateScene(activeScene.id, {
                        transition: e.target.value as SceneTransition,
                      })
                    }
                    className={fieldClass}
                  >
                    {TRANSITION_OPTIONS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">
                    Action SFX Cue
                  </label>
                  <select
                    value={activeScene.sfxCue}
                    onChange={(e) => updateScene(activeScene.id, { sfxCue: e.target.value as SfxCue })}
                    className={fieldClass}
                  >
                    {SFX_OPTIONS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">
                    Shot VFX Layer (Scene-Specific)
                  </label>
                  {(() => {
                    const aiResolved = resolveEffectiveVfx(
                      { ...project.config, vfxOverlay: 'auto' },
                      { ...activeScene, vfxOverride: undefined }
                    );
                    const aiResolvedLabel =
                      VFX_OVERLAY_OPTIONS.find((v) => v.id === aiResolved)?.label || aiResolved;
                    return (
                      <select
                        value={activeScene.vfxOverride || 'auto'}
                        onChange={(e) =>
                          updateScene(activeScene.id, {
                            vfxOverride:
                              e.target.value === 'auto'
                                ? undefined
                                : (e.target.value as VfxOverlayStyle),
                          })
                        }
                        className={fieldClass}
                      >
                        {VFX_OVERLAY_OPTIONS.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.id === 'auto' ? `AI Auto → ${aiResolvedLabel}` : v.label}
                          </option>
                        ))}
                      </select>
                    );
                  })()}
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">
                    Duration (sec) {activeScene.audioDurationSec ? '· Synced' : ''}
                  </label>
                  <input
                    type="number"
                    min={1.5}
                    max={30}
                    step={0.5}
                    value={activeScene.durationSec}
                    onChange={(e) =>
                      updateScene(activeScene.id, {
                        durationSec: Math.max(1.5, Number(e.target.value) || 4),
                      })
                    }
                    className="w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-[#161618]"
                  />
                </div>
              </div>

              {dirty && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#FFF7ED] border border-[#FED7AA]">
                  <span className="text-[11px] font-medium text-[#9A3412]">
                    Unsaved changes on Shot {activeScene.index} (VFX, motion, transition or prompt).
                  </span>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                      await onSaveScenes(scenes);
                      setDirty(false);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#F58216] hover:bg-[#E4730D] disabled:opacity-45 text-[#161618] font-semibold text-[11px] inline-flex items-center gap-1.5"
                  >
                    <Save className="w-3 h-3" />
                    {saving ? 'Applying...' : 'Apply & Save Shot Settings'}
                  </button>
                </div>
              )}

              {/* Tier 3 Hybrid Mode: Selective AI Video Animation & BYO MP4 Upload (Generated Media Engine Only) */}
              {!vectorMode && (
              <div className="bg-[#FAFAFC] border border-[#E5E5EA] rounded-xl p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="text-xs font-bold text-[#161618] flex items-center gap-1.5">
                      <Clapperboard className="w-3.5 h-3.5 text-[#E57A17]" />
                      Tier 3 Hybrid · Selective AI Video Animation &amp; BYO MP4 Clip
                      {activeScene.recommendAiVideo && (
                        <span className="px-1.5 py-0.5 rounded bg-[#FFF7ED] border border-[#FED7AA] text-[#B45309] text-[10px] font-bold">
                          ★ Director Pick
                        </span>
                      )}
                    </label>
                    <p className="text-[11px] text-[#6E6E73]">
                      {activeScene.recommendAiVideo && activeScene.aiVideoReason
                        ? `Director rationale: ${activeScene.aiVideoReason}`
                        : 'Bring hero action or climax shots to life with real AI animation, or upload an external MP4 clip.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <AiIdeaButton
                      loading={suggestingKey === 'sceneModeAPrompt'}
                      label="Refine Motion Prompt"
                      canRevert={Boolean(
                        prevSceneSnapshots[`${activeScene.id}:sceneModeAPrompt`]
                      )}
                      onRevert={() => handleRevertSceneField('sceneModeAPrompt')}
                      onClick={() => handleSceneSuggest('sceneModeAPrompt')}
                    />
                    <button
                      type="button"
                      onClick={() => copyText('modeA', activeScene.modeAVideoPrompt)}
                      className="px-2.5 py-1 rounded-md bg-white border border-[#DCDCE2] hover:border-[#F58216] text-[11px] font-semibold text-[#18181B] inline-flex items-center gap-1"
                    >
                      {copiedKey === 'modeA' ? (
                        <Check className="w-3 h-3 text-[#15803D]" />
                      ) : (
                        <Copy className="w-3 h-3 text-[#E57A17]" />
                      )}
                      {copiedKey === 'modeA' ? 'Copied' : 'Copy Motion Prompt'}
                    </button>
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={activeScene.modeAVideoPrompt}
                  onChange={(e) =>
                    updateScene(activeScene.id, { modeAVideoPrompt: e.target.value })
                  }
                  placeholder="Describe character actions, expressions, camera movement, and environmental motion for AI video generation..."
                  className={`w-full bg-white border border-[#E2E2E7] rounded-lg px-3 py-2 text-xs font-mono text-[#3F3F46] focus:outline-none focus:border-[#F58216] transition-all ${syncRing('modeAVideoPrompt')}`}
                />

                <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#52525B]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(activeScene.recommendAiVideo)}
                      onChange={(e) =>
                        updateScene(activeScene.id, { recommendAiVideo: e.target.checked })
                      }
                      className="accent-[#F58216]"
                    />
                    Flag as selective AI video hero pick
                  </label>
                  <label
                    className="inline-flex items-center gap-1.5 cursor-pointer"
                    title="Default OFF: one-time action clips play once and hold cleanly instead of looping awkwardly."
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(activeScene.allowVideoLoop)}
                      onChange={(e) =>
                        updateScene(activeScene.id, { allowVideoLoop: e.target.checked })
                      }
                      className="accent-[#F58216]"
                    />
                    Loop clip seamlessly (off = play once &amp; hold)
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <select
                    aria-label="AI Video Model"
                    value={selectedVideoModel}
                    onChange={(e) => setSelectedVideoModel(e.target.value)}
                    disabled={animatingVideoSceneId === activeScene.id}
                    className="bg-white border border-[#DCDCE2] rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#18181B] focus:outline-none focus:border-[#F58216] max-w-[230px]"
                  >
                    {OPENROUTER_VIDEO_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.shortLabel} · {m.badge}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={animatingVideoSceneId === activeScene.id}
                    onClick={async () => {
                      if (dirty) {
                        await onSaveScenes(scenes);
                        setDirty(false);
                      }
                      await onGenerateSceneVideo(
                        activeScene.id,
                        activeScene.modeAVideoPrompt,
                        selectedVideoModel
                      );
                      setPreferStillView(false);
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Wand2
                      className={`w-3.5 h-3.5 text-[#F58216] ${
                        animatingVideoSceneId === activeScene.id ? 'animate-spin' : ''
                      }`}
                    />
                    {animatingVideoSceneId === activeScene.id
                      ? 'Animating via OpenRouter...'
                      : activeScene.videoUrl
                        ? 'Re-Animate Shot (AI Video)'
                        : 'Animate Shot with AI Video'}
                  </button>

                  <input
                    ref={videoFileInputRef}
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    onChange={handleUploadVideoFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={animatingVideoSceneId === activeScene.id}
                    onClick={() => videoFileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-white border border-[#DCDCE2] hover:border-[#F58216] text-[#18181B] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#E57A17]" />
                    Upload MP4 Clip (BYO)
                  </button>

                  {activeScene.videoUrl && (
                    <button
                      type="button"
                      onClick={() => void onRemoveSceneVideo(activeScene.id)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-[#6E6E73] hover:text-[#DC2626] inline-flex items-center gap-1 ml-auto"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Revert to Still + Motion
                    </button>
                  )}
                </div>
              </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

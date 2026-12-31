import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Film,
  FolderPlus,
  Layers,
  Lightbulb,
  Lock,
  Palette,
  Plus,
  RefreshCw,
  Shapes,
  Sparkles,
  Undo2,
  Users,
  Wand2,
  X,
  Youtube,
} from 'lucide-react';
import type {
  AspectRatio,
  BudgetTier,
  ChannelReferenceBrief,
  CharacterArtStyle,
  EngineMode,
  MediaDirectionMode,
  ProductionEngine,
  ProductionMode,
  ProjectConfig,
  StyleId,
  StudioProject,
  TimelineScrollBranch,
  VectorArtKitId,
  VectorFormat,
  VectorMotionPersonality,
  YoutubeChannelPitchResult,
} from '../shared/types.ts';
import { getDefaultTimelineScrollConfig } from '../shared/timelineScroll.ts';
import {
  BUDGET_TIER_OPTIONS,
  CHARACTER_ART_STYLES,
  LANGUAGE_SIMPLICITY_OPTIONS,
  NICHE_PRESETS,
  PRODUCTION_MODES,
  STYLE_CATALOG,
  createDefaultConfig,
  getStyleById,
  planCoverageForProject,
  type LanguageSimplicityLevel,
} from '../shared/catalog.ts';
import {
  VECTOR_ART_KITS,
  VECTOR_FORMATS,
  VECTOR_MOTION_PERSONALITIES,
  buildFallbackVectorSvg,
  getProjectProductionEngine,
  getVectorArtKitById,
  getVectorAssetById,
  getVectorAssetPreviewUrl,
  getVectorFormatById,
} from '../shared/vectorLibrary.ts';
import { studioApi, svgToDataUrl } from '../lib/api.ts';
import { AiIdeaButton } from './AiIdeaButton.tsx';
import { PresetPreviewSelect, type PresetPreviewOption } from './PresetPreviewSelect.tsx';
import { VectorAssetLivePreview } from './VectorSceneStage.tsx';

interface NewProjectModalProps {
  existingProjects: StudioProject[];
  initialChannel?: string;
  initialStyleId?: StyleId;
  initialCloneId?: string;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    config: Partial<ProjectConfig>;
    cloneFromId?: string;
  }) => Promise<void>;
}

const CREATE_NEW_CHANNEL_VALUE = '__create_new_channel__';

interface ChannelGroup {
  name: string;
  episodes: StudioProject[];
  latest: StudioProject;
  nextEpisodeNum: number;
  engine: ProductionEngine;
}

export function NewProjectModal({
  existingProjects,
  initialChannel,
  initialStyleId,
  initialCloneId,
  onClose,
  onSubmit,
}: NewProjectModalProps) {
  // Group existing projects into unique channels/series sorted by most recently updated
  const channelGroups = useMemo<ChannelGroup[]>(() => {
    const map = new Map<string, StudioProject[]>();
    for (const p of existingProjects) {
      const ch = p.config.channelName?.trim() || 'Untitled Series';
      const list = map.get(ch) || [];
      list.push(p);
      map.set(ch, list);
    }
    return Array.from(map.entries()).map(([name, episodes]) => {
      const sorted = [...episodes].sort((a, b) => b.episodeNumber - a.episodeNumber);
      const maxEp = sorted.reduce((m, e) => Math.max(m, e.episodeNumber || 1), 0);
      return {
        name,
        episodes: sorted,
        latest: sorted[0],
        nextEpisodeNum: maxEp + 1,
        engine: getProjectProductionEngine(sorted[0]?.config),
      };
    });
  }, [existingProjects]);

  const initialSource = useMemo(() => {
    if (initialCloneId) {
      return existingProjects.find((p) => p.id === initialCloneId);
    }
    if (initialChannel) {
      return channelGroups.find((g) => g.name === initialChannel)?.latest;
    }
    if (!initialStyleId && channelGroups.length > 0) {
      return channelGroups[0].latest;
    }
    return undefined;
  }, [initialCloneId, initialChannel, initialStyleId, existingProjects, channelGroups]);

  const defaultIsExisting =
    channelGroups.length > 0 && (Boolean(initialCloneId) || Boolean(initialChannel));

  const [seriesMode, setSeriesMode] = useState<'existing' | 'new'>(
    defaultIsExisting ? 'existing' : 'new'
  );

  // Production Engine lock: existing channels inherit their locked engine; brand-new channels show the 2-Card Gate first!
  const [productionEngine, setProductionEngine] = useState<ProductionEngine>(
    initialStyleId
      ? 'generated-media'
      : getProjectProductionEngine(initialSource?.config)
  );
  const [newChannelEnginePicked, setNewChannelEnginePicked] = useState<boolean>(
    Boolean(initialStyleId)
  );
  const [mediaDirectionMode, setMediaDirectionMode] = useState<MediaDirectionMode>(
    initialSource?.config.mediaDirectionMode ?? (defaultIsExisting ? 'character-focused' : 'style-focused')
  );
  const [vectorFormat, setVectorFormat] = useState<VectorFormat>(
    initialSource?.config.vectorFormat || 'animated-character-story'
  );
  const [vectorArtKit, setVectorArtKit] = useState<VectorArtKitId>(
    initialSource?.config.vectorArtKit || 'storycraft-editorial'
  );
  const [vectorMotionPersonality, setVectorMotionPersonality] = useState<VectorMotionPersonality>(
    initialSource?.config.vectorMotionPersonality || 'restrained'
  );
  const [showRefBrief, setShowRefBrief] = useState(false);
  const [referenceBrief, setReferenceBrief] = useState<ChannelReferenceBrief>(
    initialSource?.config.referenceBrief || {}
  );

  const [selectedChannel, setSelectedChannel] = useState<string>(
    initialSource?.config.channelName || channelGroups[0]?.name || ''
  );
  const [newChannelName, setNewChannelName] = useState<string>(
    !defaultIsExisting && initialChannel ? initialChannel : ''
  );
  const [channelPromise, setChannelPromise] = useState<string>(
    initialSource?.config.channelPromise || ''
  );
  const [cloneFromId, setCloneFromId] = useState<string>(
    defaultIsExisting ? initialSource?.id || '' : ''
  );

  const [title, setTitle] = useState('');
  const [topicPrompt, setTopicPrompt] = useState('');
  const [nicheCategory, setNicheCategory] = useState(
    initialSource?.config.nicheCategory || 'Psychology & Comedy'
  );
  const [styleId, setStyleId] = useState<StyleId>(
    initialStyleId || initialSource?.config.styleId || 'B1'
  );
  const [engineMode, setEngineMode] = useState<EngineMode>(
    getStyleById(initialStyleId || initialSource?.config.styleId || 'B1').mode
  );
  const [characterArtStyle, setCharacterArtStyle] = useState<CharacterArtStyle>(
    (initialStyleId && getStyleById(initialStyleId).defaultCharacterArtStyle) ||
      initialSource?.config.characterArtStyle ||
      'cartoon-2.5d'
  );
  const [productionMode, setProductionMode] = useState<ProductionMode>(
    initialSource?.config.productionMode || 'animated-visual-essay'
  );
  const [budgetTier, setBudgetTier] = useState<BudgetTier>(
    initialSource?.config.budgetTier || 'balanced'
  );
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(
    initialSource?.config.aspectRatio || '16:9'
  );
  const [targetDurationSec, setTargetDurationSec] = useState(
    initialSource?.config.targetDurationSec || 60
  );
  const [autoCoveragePlanning, setAutoCoveragePlanning] = useState(
    initialSource?.config.autoCoveragePlanning ?? true
  );
  const initialPlan = planCoverageForProject({
    targetDurationSec: initialSource?.config.targetDurationSec || 60,
    productionMode: initialSource?.config.productionMode || 'animated-visual-essay',
    budgetTier: initialSource?.config.budgetTier || 'balanced',
    pacing: initialSource?.config.pacing || 'balanced',
  });
  const [sceneCount, setSceneCount] = useState(
    initialSource?.config.sceneCount || initialPlan.recommendedSceneCount
  );

  const coveragePlan = useMemo(
    () =>
      planCoverageForProject({
        targetDurationSec,
        productionMode,
        budgetTier,
        pacing: targetDurationSec <= 90 ? 'fast' : 'balanced',
      }),
    [targetDurationSec, productionMode, budgetTier]
  );

  const [submitting, setSubmitting] = useState(false);

  // Starting Point Concept Studio & Writing Level state
  const [ideaSourceTab, setIdeaSourceTab] = useState<'own' | 'youtube'>('own');
  const [roughConcept, setRoughConcept] = useState('');
  const [conceptDraft, setConceptDraft] = useState<{
    channelName?: string;
    nicheCategory?: string;
    channelPromise?: string;
    title?: string;
    topicPrompt?: string;
    summary: string;
  } | null>(null);
  const [conceptHistory, setConceptHistory] = useState<string[]>([]);
  const [conceptApplied, setConceptApplied] = useState(false);
  const [languageSimplicity, setLanguageSimplicity] = useState<LanguageSimplicityLevel>(
    initialSource?.config.languageSimplicity || 'everyday-human'
  );

  // AI Idea Suggestion state + 1-step revert + sync ring
  const [suggestingField, setSuggestingField] = useState<
    'all' | 'concept' | 'title' | 'topicPrompt' | 'channelName' | 'channelPromise' | 'youtube' | null
  >(null);
  const [recentlySynced, setRecentlySynced] = useState<string[]>([]);
  const [aiError, setAiError] = useState<string | null>(null);
  const [prevSnapshot, setPrevSnapshot] = useState<{
    field: 'all' | 'concept' | 'title' | 'topicPrompt' | 'channelName' | 'channelPromise' | 'youtube';
    title: string;
    topicPrompt: string;
    newChannelName: string;
    channelPromise: string;
    nicheCategory: string;
    styleId: StyleId;
    characterArtStyle: CharacterArtStyle;
    aspectRatio: AspectRatio;
    targetDurationSec: number;
    sceneCount: number;
    ytPitch: YoutubeChannelPitchResult | null;
  } | null>(null);

  // YouTube Reference Channel Analyzer & Alternative-Angle Generator state
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [ytPitch, setYtPitch] = useState<YoutubeChannelPitchResult | null>(null);
  const [ytPitchedHistory, setYtPitchedHistory] = useState<{
    url: string;
    channelNames: string[];
    angles: string[];
  }>({ url: '', channelNames: [], angles: [] });

  const activeGroup = useMemo(
    () => channelGroups.find((g) => g.name === selectedChannel) || null,
    [channelGroups, selectedChannel]
  );

  const clonedSource = useMemo(
    () => (cloneFromId ? existingProjects.find((p) => p.id === cloneFromId) || null : null),
    [cloneFromId, existingProjects]
  );

  const effectiveChannelName =
    seriesMode === 'existing' ? selectedChannel : newChannelName.trim();

  const visualStyleOptions = useMemo<PresetPreviewOption<StyleId>[]>(() => {
    const expansion = STYLE_CATALOG.filter((s) => s.id.startsWith('E')).map((s) => ({
      value: s.id,
      label: `${s.code} · ${s.name}`,
      badge: 'Expansion',
      subtitle: s.bestFor,
      group: 'Expansion Pack (E1–E6)',
      miniImage: s.previewMiniImage,
      cardImage: s.previewCardImage,
    }));
    const modeB = STYLE_CATALOG.filter((s) => !s.id.startsWith('E') && s.mode === 'mode-b').map((s) => ({
      value: s.id,
      label: `${s.code} · ${s.name}`,
      badge: 'Mode B',
      subtitle: s.bestFor,
      group: 'Mode B · Code Engine (Daily Scale)',
      miniImage: s.previewMiniImage,
      cardImage: s.previewCardImage,
    }));
    const modeA = STYLE_CATALOG.filter((s) => !s.id.startsWith('E') && s.mode === 'mode-a').map((s) => ({
      value: s.id,
      label: `${s.code} · ${s.name}`,
      badge: 'Mode A',
      subtitle: s.bestFor,
      group: 'Mode A · Model Engine (Video Prompts)',
      miniImage: s.previewMiniImage,
      cardImage: s.previewCardImage,
    }));
    return [...modeB, ...modeA, ...expansion];
  }, []);

  const characterStyleOptions = useMemo<PresetPreviewOption<CharacterArtStyle>[]>(
    () =>
      CHARACTER_ART_STYLES.map((art) => ({
        value: art.id,
        label: art.label,
        badge: art.badge,
        subtitle: art.bestFor,
        miniImage: art.previewMiniImage,
        cardImage: art.previewCardImage,
      })),
    []
  );

  const applyTemplateFromProject = (proj: StudioProject) => {
    const lockedEngine = getProjectProductionEngine(proj.config);
    setProductionEngine(lockedEngine);
    setMediaDirectionMode(proj.config.mediaDirectionMode || 'character-focused');
    if (proj.config.vectorFormat) setVectorFormat(proj.config.vectorFormat);
    if (proj.config.vectorArtKit) setVectorArtKit(proj.config.vectorArtKit);
    if (proj.config.vectorMotionPersonality) setVectorMotionPersonality(proj.config.vectorMotionPersonality);
    if (proj.config.referenceBrief) setReferenceBrief(proj.config.referenceBrief);
    if (proj.config.languageSimplicity) setLanguageSimplicity(proj.config.languageSimplicity);
    setNicheCategory(proj.config.nicheCategory);
    setChannelPromise(proj.config.channelPromise || '');
    setStyleId(proj.config.styleId);
    setEngineMode(proj.config.engineMode);
    setCharacterArtStyle(proj.config.characterArtStyle || 'cartoon-2.5d');
    setAspectRatio(proj.config.aspectRatio);
    setTargetDurationSec(proj.config.targetDurationSec);
    setSceneCount(proj.config.sceneCount);
  };

  const handleSelectExistingChannel = (chName: string) => {
    if (chName === CREATE_NEW_CHANNEL_VALUE) {
      setSeriesMode('new');
      setCloneFromId('');
      setNewChannelName('');
      setNewChannelEnginePicked(false);
      return;
    }
    setSeriesMode('existing');
    setSelectedChannel(chName);
    const group = channelGroups.find((g) => g.name === chName);
    if (group?.latest) {
      setCloneFromId(group.latest.id);
      applyTemplateFromProject(group.latest);
    }
  };

  const handleSwitchMode = (mode: 'existing' | 'new') => {
    setSeriesMode(mode);
    setAiError(null);
    if (mode === 'existing' && channelGroups.length > 0) {
      const target = activeGroup || channelGroups[0];
      setSelectedChannel(target.name);
      setCloneFromId(target.latest.id);
      applyTemplateFromProject(target.latest);
    } else if (mode === 'new') {
      setCloneFromId('');
      setNewChannelEnginePicked(false);
    }
  };

  const [timelineBranch, setTimelineBranch] = useState<TimelineScrollBranch>('transition');

  const handlePickNewChannelEngine = (engine: ProductionEngine) => {
    setProductionEngine(engine);
    setNewChannelEnginePicked(true);
    if (engine === 'vector-animation') {
      setVectorFormat('animated-character-story');
      setVectorArtKit('storycraft-editorial');
      setVectorMotionPersonality('restrained');
    } else if (productionMode === 'timeline-scroll-strip') {
      setProductionMode('animated-visual-essay');
    }
  };

  const handlePickTimelineScroll = (branch: TimelineScrollBranch) => {
    setProductionEngine('generated-media');
    setProductionMode('timeline-scroll-strip');
    setTimelineBranch(branch);
    setAutoCoveragePlanning(false);
    setNewChannelEnginePicked(true);
  };

  const applyNichePreset = (idx: number) => {
    const preset = NICHE_PRESETS[idx];
    if (!preset) return;
    setSeriesMode('new');
    setCloneFromId('');
    setNewChannelName(preset.channelName);
    setNicheCategory(preset.niche);
    setStyleId(preset.styleId);
    setEngineMode(getStyleById(preset.styleId).mode);
    setTopicPrompt(preset.sampleTopic);
    if (!title.trim()) {
      setTitle(preset.sampleTopic.slice(0, 56));
    }
  };

  const handleStyleChange = (nextStyle: StyleId) => {
    setStyleId(nextStyle);
    const def = getStyleById(nextStyle);
    setEngineMode(def.mode);
    if (def.defaultCharacterArtStyle) {
      setCharacterArtStyle(def.defaultCharacterArtStyle);
    }
  };

  const captureSnapshot = (
    field: 'all' | 'concept' | 'title' | 'topicPrompt' | 'channelName' | 'channelPromise' | 'youtube'
  ) => ({
    field,
    title,
    topicPrompt,
    newChannelName,
    channelPromise,
    nicheCategory,
    styleId,
    characterArtStyle,
    aspectRatio,
    targetDurationSec,
    sceneCount,
    ytPitch,
  });

  const handleRefineConcept = async (regenerateDifferent: boolean) => {
    const seed = roughConcept.trim();
    if (!seed && !nicheCategory.trim()) {
      setAiError('Type a rough idea, topic, or story seed above first (even 1 simple sentence works).');
      return;
    }

    setSuggestingField('concept');
    setAiError(null);
    setConceptApplied(false);

    try {
      const timelineResearchHint =
        productionMode === 'timeline-scroll-strip'
          ? timelineBranch === 'transition'
            ? '[TIMELINE SIDE-SCROLL — TRANSITION MODE: Design a viral day-by-day / hour-by-hour transformation or deterioration concept showing ONE consistent character in the same spot visibly evolving across every panel, e.g. "What Happens If You Don\'t Eat For 10 Days" or "50 Days On A Couch".] '
            : '[TIMELINE SIDE-SCROLL — STORY MODE: Design a viral multi-day side-scrolling survival/journey story following ONE consistent lead character progressing day by day.] '
          : '';
      const { suggestion } = await studioApi.suggestNewEpisode({
        field: 'concept',
        isNewChannel: true,
        roughConcept: `${timelineResearchHint}${seed || nicheCategory.trim()}`.trim(),
        previousConcepts: regenerateDifferent ? conceptHistory : [],
        languageSimplicity,
        nicheCategory,
        styleId,
        characterArtStyle,
        aspectRatio,
        targetDurationSec,
      });

      setConceptDraft({
        channelName: suggestion.channelName,
        nicheCategory: suggestion.nicheCategory,
        channelPromise: suggestion.channelPromise,
        title: suggestion.title,
        topicPrompt: suggestion.topicPrompt,
        summary: suggestion.summary,
      });

      const historyEntry = [suggestion.channelName, suggestion.title].filter(Boolean).join(' — ');
      if (historyEntry) {
        setConceptHistory((prev) =>
          regenerateDifferent
            ? Array.from(new Set([...prev, historyEntry])).slice(-8)
            : [historyEntry]
        );
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to refine your concept.');
    } finally {
      setSuggestingField(null);
    }
  };

  const handleApplyConceptDraft = () => {
    if (!conceptDraft) return;
    const snap = captureSnapshot('concept');
    setPrevSnapshot(snap);
    setSeriesMode('new');
    setCloneFromId('');

    const synced: string[] = [];
    if (conceptDraft.channelName) {
      setNewChannelName(conceptDraft.channelName);
      synced.push('channelName');
    }
    if (conceptDraft.nicheCategory) {
      setNicheCategory(conceptDraft.nicheCategory);
      synced.push('nicheCategory');
    }
    if (conceptDraft.channelPromise) {
      setChannelPromise(conceptDraft.channelPromise);
      synced.push('channelPromise');
    }
    if (conceptDraft.title) {
      setTitle(conceptDraft.title);
      synced.push('title');
    }
    if (conceptDraft.topicPrompt) {
      setTopicPrompt(conceptDraft.topicPrompt);
      synced.push('topicPrompt');
    }

    setConceptApplied(true);
    setRecentlySynced(synced);
    window.setTimeout(() => setRecentlySynced([]), 2800);
  };

  const handleAnalyzeYoutube = async (regenerateDifferent: boolean) => {
    const trimmed = youtubeUrl.trim();
    if (!trimmed) {
      setAiError('Paste a YouTube channel URL (e.g. https://www.youtube.com/@ChannelName) first.');
      return;
    }

    setSuggestingField('youtube');
    setAiError(null);
    const snap = captureSnapshot('youtube');

    const isSameUrl = ytPitchedHistory.url.toLowerCase() === trimmed.toLowerCase();
    const previousChannelNames =
      regenerateDifferent && isSameUrl ? ytPitchedHistory.channelNames : [];
    const previousAngles =
      regenerateDifferent && isSameUrl ? ytPitchedHistory.angles : [];

    try {
      const { pitch } = await studioApi.analyzeYoutubeChannel({
        youtubeUrl: trimmed,
        previousChannelNames,
        previousAngles,
        languageSimplicity,
      });

      setPrevSnapshot(snap);
      setSeriesMode('new');
      setCloneFromId('');
      setYtPitch(pitch);
      setNewChannelName(pitch.channelName);
      setNicheCategory(pitch.nicheCategory);
      if (pitch.channelPromise) {
        setChannelPromise(pitch.channelPromise);
      }
      setTitle(pitch.title);
      setTopicPrompt(pitch.topicPrompt);
      setStyleId(pitch.styleId);
      setEngineMode(getStyleById(pitch.styleId).mode);
      setCharacterArtStyle(pitch.characterArtStyle);
      setAspectRatio(pitch.aspectRatio);
      setTargetDurationSec(pitch.targetDurationSec);
      setSceneCount(pitch.sceneCount);

      setYtPitchedHistory((prev) => {
        const same = prev.url.toLowerCase() === trimmed.toLowerCase();
        return {
          url: trimmed,
          channelNames: same
            ? Array.from(new Set([...prev.channelNames, pitch.channelName])).slice(-8)
            : [pitch.channelName],
          angles: same
            ? Array.from(new Set([...prev.angles, pitch.angleSummary])).slice(-8)
            : [pitch.angleSummary],
        };
      });

      setRecentlySynced([
        'channelName',
        'nicheCategory',
        ...(pitch.channelPromise ? ['channelPromise'] : []),
        'title',
        'topicPrompt',
        'styleId',
        'characterArtStyle',
        'aspectRatio',
      ]);
      window.setTimeout(() => setRecentlySynced([]), 2800);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to analyze YouTube channel.');
    } finally {
      setSuggestingField(null);
    }
  };

  const handleAiSuggest = async (
    field: 'all' | 'title' | 'topicPrompt' | 'channelName' | 'channelPromise'
  ) => {
    setSuggestingField(field);
    setAiError(null);
    const snap = captureSnapshot(field);
    try {
      const existingEpisodeTitles =
        seriesMode === 'existing' && activeGroup
          ? activeGroup.episodes.map((e) => e.title)
          : [];
      const existingCastNames =
        seriesMode === 'existing' && (clonedSource || activeGroup?.latest)
          ? (clonedSource || activeGroup!.latest).characters.map(
              (c) => `${c.name}${c.isMainCharacter ? ' (Main Lead)' : ''}`
            )
          : [];

      const inspirationContext =
        seriesMode === 'new' && ytPitch
          ? `Inspired by reference channel "${ytPitch.sourceChannel.channelName}" (${ytPitch.sourceAssessment}). Differentiated spin: ${ytPitch.angleSummary}. Key differences: ${ytPitch.differentiationPoints.join('; ')}.`
          : undefined;

      const { suggestion } = await studioApi.suggestNewEpisode({
        field,
        isNewChannel: seriesMode === 'new',
        channelName: effectiveChannelName || undefined,
        channelPromise: channelPromise.trim() || undefined,
        nicheCategory,
        roughConcept: roughConcept.trim() || undefined,
        languageSimplicity,
        styleId,
        characterArtStyle,
        aspectRatio,
        targetDurationSec,
        currentTitle: title,
        currentTopicPrompt: topicPrompt,
        existingEpisodeTitles,
        existingCastNames,
        inspirationContext,
      });

      if (suggestion.updatedFields.length > 0) {
        setPrevSnapshot(snap);
        if (suggestion.channelName && seriesMode === 'new') {
          setNewChannelName(suggestion.channelName);
        }
        if (suggestion.channelPromise) {
          setChannelPromise(suggestion.channelPromise);
        }
        if (suggestion.nicheCategory) {
          setNicheCategory(suggestion.nicheCategory);
        }
        if (suggestion.title) {
          setTitle(suggestion.title);
        }
        if (suggestion.topicPrompt) {
          setTopicPrompt(suggestion.topicPrompt);
        }
        setRecentlySynced(suggestion.updatedFields);
        window.setTimeout(() => setRecentlySynced([]), 2600);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI suggestion failed.');
    } finally {
      setSuggestingField(null);
    }
  };

  const handleRevert = () => {
    if (!prevSnapshot) return;
    setTitle(prevSnapshot.title);
    setTopicPrompt(prevSnapshot.topicPrompt);
    setNewChannelName(prevSnapshot.newChannelName);
    setChannelPromise(prevSnapshot.channelPromise);
    setNicheCategory(prevSnapshot.nicheCategory);
    setStyleId(prevSnapshot.styleId);
    setEngineMode(getStyleById(prevSnapshot.styleId).mode);
    setCharacterArtStyle(prevSnapshot.characterArtStyle);
    setAspectRatio(prevSnapshot.aspectRatio);
    setTargetDurationSec(prevSnapshot.targetDurationSec);
    setSceneCount(prevSnapshot.sceneCount);
    setYtPitch(prevSnapshot.ytPitch);
    setConceptApplied(false);
    setPrevSnapshot(null);
  };

  const syncRing = (key: string) =>
    recentlySynced.includes(key)
      ? 'ring-2 ring-[#F58216]/45 border-[#F58216] bg-[#FFFBF5]'
      : '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const styleDef = getStyleById(styleId);
      const finalChannel =
        effectiveChannelName || (productionEngine === 'vector-animation' ? 'Storycraft Vector Series' : 'Daily Animated Series');

      const contentFormat =
        targetDurationSec <= 90 ? 'short' : targetDurationSec >= 600 ? 'long-form' : 'mid-form';
      const resolvedSceneCount = autoCoveragePlanning
        ? coveragePlan.recommendedSceneCount
        : sceneCount;
      const effectiveEngine: ProductionEngine =
        seriesMode === 'existing' && activeGroup ? activeGroup.engine : productionEngine;
      const isVector = effectiveEngine === 'vector-animation';
      const artKitSpec = getVectorArtKitById(vectorArtKit);
      const cleanBrief: ChannelReferenceBrief | undefined =
        referenceBrief.channelUrl ||
        referenceBrief.whatToBorrow ||
        referenceBrief.whatToChange ||
        referenceBrief.depictionPreferences ||
        referenceBrief.sourceAccuracyNotes ||
        referenceBrief.timestamps
          ? referenceBrief
          : undefined;

      let config: ProjectConfig;
      if (seriesMode === 'existing' && clonedSource) {
        // Preserve full series DNA & strictly lock productionEngine to the existing channel
        const styleChanged = !isVector && clonedSource.config.styleId !== styleId;
        config = {
          ...clonedSource.config,
          productionEngine: effectiveEngine,
          ...(isVector
            ? {
                vectorFormat,
                vectorArtKit,
                vectorMotionPersonality,
                assetVisualMode: 'vector-svg' as const,
                palette: { ...artKitSpec.palette },
                fps: 30 as const,
              }
            : {
                mediaDirectionMode,
                styleId,
                engineMode,
                characterArtStyle,
                productionMode,
                budgetTier,
                palette: styleChanged ? { ...styleDef.palette } : { ...clonedSource.config.palette },
                backgroundTexture: styleChanged
                  ? styleDef.defaultTexture
                  : clonedSource.config.backgroundTexture,
              }),
          ...(cleanBrief ? { referenceBrief: cleanBrief } : {}),
          channelName: finalChannel,
          channelPromise: channelPromise.trim() || clonedSource.config.channelPromise || '',
          nicheCategory: nicheCategory.trim() || clonedSource.config.nicheCategory,
          languageSimplicity,
          contentFormat,
          autoCoveragePlanning,
          aspectRatio,
          targetDurationSec,
          sceneCount: resolvedSceneCount,
          topicPrompt: topicPrompt.trim() || title.trim(),
        };
      } else {
        config = createDefaultConfig({
          productionEngine: effectiveEngine,
          ...(isVector
            ? {
                vectorFormat,
                vectorArtKit,
                vectorMotionPersonality,
                assetVisualMode: 'vector-svg',
                palette: { ...artKitSpec.palette },
                fps: 30,
              }
            : {
                mediaDirectionMode,
                styleId,
                engineMode,
                characterArtStyle,
                productionMode,
                ...(productionMode === 'timeline-scroll-strip'
                  ? {
                      timelineScroll: getDefaultTimelineScrollConfig(
                        targetDurationSec,
                        aspectRatio,
                        timelineBranch
                      ),
                    }
                  : {}),
                budgetTier,
                palette: { ...styleDef.palette },
                backgroundTexture: styleDef.defaultTexture,
                lineWeight: styleDef.defaultLineWeight,
                captionMode: styleDef.defaultCaptionMode,
                captionFont: styleDef.defaultCaptionFont,
                musicMood: styleDef.defaultMusicMood,
                primaryVoice: styleDef.defaultVoice,
              }),
          ...(cleanBrief ? { referenceBrief: cleanBrief } : {}),
          channelName: finalChannel,
          ...(channelPromise.trim() ? { channelPromise: channelPromise.trim() } : {}),
          nicheCategory: nicheCategory.trim() || (isVector ? 'Illustrated Storytelling' : 'Explainer'),
          languageSimplicity,
          contentFormat,
          autoCoveragePlanning,
          aspectRatio,
          targetDurationSec,
          sceneCount: resolvedSceneCount,
          topicPrompt: topicPrompt.trim() || title.trim(),
          ...(ytPitch
            ? {
                targetAudience: ytPitch.audiencePersona,
                toneStyle: Array.isArray(ytPitch.toneKeywords)
                  ? ytPitch.toneKeywords.join(', ')
                  : String(ytPitch.toneKeywords || ''),
                customDirectives: ytPitch.creativeDirectives,
                sourceNotes: `Inspired by ${ytPitch.sourceChannel.channelName} (${ytPitch.sourceChannel.canonicalUrl}). Differentiated angle: ${ytPitch.angleSummary}`,
              }
            : {}),
        });
      }

      await onSubmit({
        title:
          title.trim() ||
          topicPrompt.trim().slice(0, 52) ||
          `${finalChannel} — Episode ${activeGroup ? activeGroup.nextEpisodeNum : 1}`,
        config,
        cloneFromId: seriesMode === 'existing' && cloneFromId ? cloneFromId : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-4">
      <div className="w-full max-w-2xl bg-white border border-[#E2E2E7] rounded-2xl overflow-hidden flex flex-col max-h-[92dvh] shadow-[0_20px_50px_rgba(0,0,0,0.14)]">
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#FAFAFC] border-b border-[#ECECF0] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-[#161618]">Create New Episode Project</h2>
            <p className="text-xs text-[#6E6E73] mt-0.5">
              Add the next episode to an existing channel series or launch a brand-new channel with AI concept pitching.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!(seriesMode === 'new' && !newChannelEnginePicked) && (
              <>
                <button
                  type="button"
                  disabled={suggestingField !== null}
                  onClick={() => handleAiSuggest('all')}
                  className="px-3 py-1.5 rounded-lg bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#F58216]/50 disabled:opacity-45 text-[11px] font-semibold text-[#B45309] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${suggestingField === 'all' ? 'animate-spin' : ''}`} />
                  {suggestingField === 'all'
                    ? 'Pitching...'
                    : seriesMode === 'existing'
                      ? `AI Pitch Ep #${activeGroup?.nextEpisodeNum || 2}`
                      : 'AI Pitch Full Series'}
                </button>
                {prevSnapshot?.field === 'all' && (
                  <button
                    type="button"
                    onClick={handleRevert}
                    title="Revert full pitch"
                    className="p-1.5 rounded-lg bg-[#F4F4F7] hover:bg-[#EAEAEF] text-[#52525B]"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#6E6E73] hover:text-[#161618] hover:bg-[#EFEFF3]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {aiError && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
              {aiError}
            </div>
          )}

          {/* Series Destination Switcher: Existing Channel vs Create New Channel */}
          <div className="space-y-3">
            {channelGroups.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-[#EFEFF3] border border-[#E5E5EA] p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => handleSwitchMode('existing')}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    seriesMode === 'existing'
                      ? 'bg-white text-[#161618] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                      : 'text-[#6E6E73] hover:text-[#161618]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 text-[#E57A17]" />
                  Add Episode to Existing Channel
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchMode('new')}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    seriesMode === 'new'
                      ? 'bg-white text-[#161618] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                      : 'text-[#6E6E73] hover:text-[#161618]'
                  }`}
                >
                  <FolderPlus className="w-3.5 h-3.5 text-[#E57A17]" />
                  Create New Channel / Series
                </button>
              </div>
            )}

            {/* STEP 1 FOR NEW CHANNEL SERIES: DISTINCT 2-CARD PRODUCTION ENGINE GATE */}
            {seriesMode === 'new' && !newChannelEnginePicked ? (
              <div className="space-y-4 pt-1">
                <div className="text-center space-y-1">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F4F4F6] border border-[#E4E4EA] text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
                    Step 1 of 2 · Choose Channel Production Pipeline
                  </div>
                  <h3 className="text-base font-bold text-[#161618]">
                    How should this channel construct &amp; animate visuals?
                  </h3>
                  <p className="text-xs text-[#6E6E73] max-w-lg mx-auto">
                    Pick your channel&apos;s production engine first. Each channel stays permanently locked to its chosen pipeline so every episode follows the exact right workflow.
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {/* CARD 1: GENERATED IMAGES & VIDEO */}
                  <button
                    type="button"
                    onClick={() => handlePickNewChannelEngine('generated-media')}
                    className="group text-left rounded-2xl border-2 border-[#E5E5EA] hover:border-[#F58216] bg-white hover:bg-[#FFFBF5] p-4 transition-all flex flex-col justify-between shadow-[0_2px_10px_rgba(0,0,0,0.03)] hover:shadow-[0_10px_28px_rgba(245,130,22,0.14)] cursor-pointer"
                  >
                    <div className="space-y-3">
                      <div className="relative h-36 rounded-xl overflow-hidden bg-[#F3F2F0] border border-black/10 flex items-center justify-center">
                        <img
                          src="/assets/presets/cards/engine-generated-media.webp"
                          alt="Generated Images & Video styles preview"
                          className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-black/15" />
                        <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/75 text-[#FDBA74] text-[10px] font-semibold inline-flex items-center gap-1 shadow-xs">
                          <Film className="w-3 h-3" />
                          22 Styles · 19 Characters
                        </span>
                        <span className="absolute bottom-2 left-2.5 text-[10px] font-semibold text-white bg-black/65 px-2 py-0.5 rounded">
                          AI Illustrations + VFX + Video Clips
                        </span>
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-bold text-[#161618] group-hover:text-[#B45309] transition-colors">
                            Generated Images &amp; Video
                          </h4>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#FFF7ED] text-[#B45309] border border-[#FDBA74]">
                            AI Media
                          </span>
                        </div>
                        <p className="text-xs text-[#52525B] mt-1 leading-relaxed">
                          Cinematic AI artwork, moving illustrations, per-scene VFX overlays, and selective AI-animated video clips.
                        </p>
                      </div>
                      <ul className="space-y-1 text-[11px] text-[#6E6E73]">
                        <li>• 22 Visual Styles (A1–E6) &amp; 19 Character Art Presets</li>
                        <li>• Per-scene VFX, camera staging &amp; AI Video hero clips</li>
                        <li>• Best for cinematic stories, 3D/2.5D worlds &amp; visual essays</li>
                      </ul>
                    </div>
                    <div className="mt-4 pt-3 border-t border-[#ECECF0] flex items-center justify-between text-xs font-semibold text-[#D96B0B]">
                      <span>Select Images &amp; Video</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </button>

                  {/* CARD 2: VECTOR & CHARACTER ANIMATION */}
                  <button
                    type="button"
                    onClick={() => handlePickNewChannelEngine('vector-animation')}
                    className="group text-left rounded-2xl border-2 border-[#D2E4E1] hover:border-[#357B78] bg-white hover:bg-[#F4FAF8] p-4 transition-all flex flex-col justify-between shadow-[0_2px_10px_rgba(0,0,0,0.03)] hover:shadow-[0_10px_28px_rgba(53,123,120,0.16)] cursor-pointer"
                  >
                    <div className="space-y-3">
                      <div className="relative h-36 rounded-xl overflow-hidden bg-[#F6EEDB] border border-[#263735]/15 flex items-center justify-center px-3">
                        <div className="grid grid-cols-2 w-full h-full items-center">
                          <div className="h-32 w-full">
                            <VectorAssetLivePreview
                              assetId="cha-02-merchant-ochre"
                              recipeId="character-wave"
                              playing={true}
                              fps={30}
                            />
                          </div>
                          <div className="h-28 w-full">
                            <VectorAssetLivePreview
                              assetId="gra-01-growth-chart"
                              recipeId="chart-grow"
                              playing={true}
                              fps={30}
                            />
                          </div>
                        </div>
                        <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-[#263735] text-[#F6EEDB] text-[10px] font-semibold inline-flex items-center gap-1">
                          <Shapes className="w-3 h-3 text-[#EBA94D]" />
                          100-Asset SVG Engine
                        </span>
                        <span className="absolute bottom-2 left-2.5 text-[10px] font-semibold text-[#263735] bg-[#F6EEDB]/90 px-2 py-0.5 rounded">
                          Live Frame-Driven SVG Motion
                        </span>
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-bold text-[#161618] group-hover:text-[#1F5855] transition-colors">
                            Vector &amp; Character Animation
                          </h4>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#E6F4F1] text-[#1F5855] border border-[#9CD3CB]">
                            SVG Code
                          </span>
                        </div>
                        <p className="text-xs text-[#52525B] mt-1 leading-relaxed">
                          Reusable illustrated SVG characters, rigged expressions &amp; gestures, layered worlds, props, diagrams &amp; reaction effects.
                        </p>
                      </div>
                      <ul className="space-y-1 text-[11px] text-[#6E6E73]">
                        <li>• Zero AI image or video cost — deterministic frame engine</li>
                        <li>• 100 coordinated SVG rigs, worlds, props, charts &amp; meme effects</li>
                        <li>• Storycraft 50 + Everyday &amp; Meme 50 (6 Art Kits, 21 recipes)</li>
                      </ul>
                    </div>
                    <div className="mt-4 pt-3 border-t border-[#E2ECEA] flex items-center justify-between text-xs font-semibold text-[#266461]">
                      <span>Select Vector Animation</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </button>

                  {/* CARD 3: TIMELINE SIDE-SCROLL CARDS (2 SUB-BRANCHES: TRANSITION MODE VS STORY MODE) */}
                  <div className="rounded-2xl border-2 border-[#FDBA74]/80 hover:border-[#9A3412] bg-gradient-to-b from-[#FFFBF5] to-white p-4 transition-all flex flex-col justify-between shadow-[0_2px_10px_rgba(0,0,0,0.03)] hover:shadow-[0_10px_28px_rgba(154,52,18,0.14)]">
                    <div className="space-y-3">
                      <div className="relative h-36 rounded-xl overflow-hidden bg-[#EFE6D5] border border-[#991B1B]/25 grid grid-cols-3">
                        {(['DAY 1', 'DAY 10', 'DAY 30'] as const).map((dayLabel, di) => (
                          <div
                            key={dayLabel}
                            className="flex flex-col border-r last:border-r-0 border-[#18181B]"
                          >
                            <div className="bg-[#991B1B] text-white text-[9px] font-black text-center py-1 tracking-wide border-b border-[#18181B]">
                              {dayLabel}
                            </div>
                            <div className="bg-white text-[#111827] text-[8px] font-bold text-center py-0.5 border-b border-[#18181B] truncate px-1">
                              {di === 0 ? 'Pure Comfort' : di === 1 ? 'Wearing Down' : 'Transformed'}
                            </div>
                            <div className="flex-1 bg-gradient-to-b from-[#D8CEBE] to-[#C8B9A3] flex items-center justify-center p-1">
                              <img
                                src={
                                  di === 0
                                    ? '/assets/presets/mini/characters/commuter-stickman.webp'
                                    : di === 1
                                      ? '/assets/presets/mini/characters/caveman-comic-stickman.webp'
                                      : '/assets/presets/mini/characters/painted-world-stickman.webp'
                                }
                                alt={dayLabel}
                                className="w-full h-full object-cover rounded-sm opacity-90"
                              />
                            </div>
                          </div>
                        ))}
                        <span className="absolute bottom-2 left-2 text-[9px] font-bold text-white bg-black/75 px-2 py-0.5 rounded">
                          3:4 Portrait Cards · Sideways Glide
                        </span>
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-bold text-[#9A3412]">
                            Timeline Side-Scroll Cards
                          </h4>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#FEF2F2] text-[#991B1B] border border-[#FCA5A5]">
                            50-Day Strip
                          </span>
                        </div>
                        <p className="text-xs text-[#52525B] mt-1 leading-relaxed">
                          Viral horizontal scrolling Day/Hour cards with editable top banners, 3:4 portrait art, chained Day 1 + Prior Day consistency &amp; looped BGM.
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-[#F3DEC4] space-y-2">
                      <button
                        type="button"
                        onClick={() => handlePickTimelineScroll('transition')}
                        className="w-full px-3 py-2 rounded-xl bg-[#991B1B] hover:bg-[#7F1D1D] text-white text-left transition-colors flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-bold">Transition Mode</div>
                          <div className="text-[10px] text-white/80">
                            Same character visibly evolving/deteriorating day-by-day
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePickTimelineScroll('story')}
                        className="w-full px-3 py-2 rounded-xl bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#FDBA74] text-[#9A3412] text-left transition-colors flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-bold">Story Mode</div>
                          <div className="text-[10px] text-[#7C2D12]/80">
                            Consistent lead in a continuous multi-day story journey
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#ECECF0] text-[11px] text-[#6E6E73]">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#8E8E93]" />
                    Channel engines stay strictly isolated — you can create multiple channels with different engines.
                  </span>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-1.5 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] text-[#52525B] font-medium"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : seriesMode === 'existing' && channelGroups.length > 0 ? (
              /* EXISTING CHANNEL DROPDOWN + AUTO-INHERIT CONTINUITY + LOCKED ENGINE */
              <div className="bg-[#FAFAFC] border border-[#E5E5EA] rounded-xl p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[#27272A] block">
                      Select Channel / Series
                    </label>
                    <select
                      value={selectedChannel}
                      onChange={(e) => handleSelectExistingChannel(e.target.value)}
                      className="w-full bg-white border border-[#DCDCE2] rounded-lg px-3 py-2 text-xs font-semibold text-[#161618] focus:outline-none focus:border-[#F58216]"
                    >
                      {channelGroups.map((g) => (
                        <option key={g.name} value={g.name}>
                          {g.name} [{g.engine === 'vector-animation' ? 'Vector SVG' : 'Images & Video'}] ({g.episodes.length} ep{g.episodes.length === 1 ? '' : 's'})
                        </option>
                      ))}
                      <option value={CREATE_NEW_CHANNEL_VALUE}>
                        + Create New Channel / Series...
                      </option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[#27272A] block">
                      Inherit Cast, Props &amp; Settings From
                    </label>
                    <select
                      value={cloneFromId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setCloneFromId(id);
                        const found = existingProjects.find((p) => p.id === id);
                        if (found) applyTemplateFromProject(found);
                      }}
                      className="w-full bg-white border border-[#DCDCE2] rounded-lg px-2.5 py-2 text-xs text-[#18181B] focus:outline-none focus:border-[#F58216]"
                    >
                      {activeGroup?.episodes.map((ep) => (
                        <option key={ep.id} value={ep.id}>
                          Ep #{ep.episodeNumber} — {ep.title} ({ep.characters.length} cast
                          {ep.props?.length ? `, ${ep.props.length} props` : ''})
                        </option>
                      ))}
                      <option value="">Start fresh settings inside this channel</option>
                    </select>
                  </div>
                </div>

                {activeGroup && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECECF0] text-[11px] text-[#52525B]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          activeGroup.engine === 'vector-animation'
                            ? 'bg-[#E6F4F1] text-[#1F5855] border-[#9CD3CB]'
                            : 'bg-[#FFF7ED] text-[#B45309] border-[#FDBA74]'
                        }`}
                      >
                        <Lock className="w-2.5 h-2.5" />
                        Locked: {activeGroup.engine === 'vector-animation' ? 'Vector & Character Animation' : 'Generated Images & Video'}
                      </span>
                      <span>
                        Ep <strong className="text-[#D96B0B]">#{activeGroup.nextEpisodeNum}</strong> in{' '}
                        <strong className="text-[#161618]">{activeGroup.name}</strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('new')}
                      className="text-[#D96B0B] hover:text-[#B45309] font-semibold inline-flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" />
                      New Channel Instead
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* CREATE NEW CHANNEL / SERIES PANEL (STEP 2 AFTER PICKING ENGINE) */
              <div className="space-y-4">
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs ${
                    productionEngine === 'vector-animation'
                      ? 'bg-[#F0FAF7] border-[#9CD3CB] text-[#1D4E4B]'
                      : 'bg-[#FFF8F1] border-[#FDBA74] text-[#9A3412]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {productionEngine === 'vector-animation' ? (
                      <Shapes className="w-4 h-4 text-[#357B78]" />
                    ) : (
                      <Film className="w-4 h-4 text-[#F58216]" />
                    )}
                    <span>
                      Pipeline:{' '}
                      {productionEngine === 'vector-animation'
                        ? 'Vector & Character Animation (Storycraft 50 + Everyday 50)'
                        : 'Generated Images & Video (AI Media)'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNewChannelEnginePicked(false)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold underline underline-offset-2 hover:opacity-80"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    Change Engine
                  </button>
                </div>

                {/* Highlighted Starting Point Studio: Own Rough Idea vs. YouTube Channel Inspiration */}
                <div
                  className={`rounded-2xl border-2 p-3.5 sm:p-4 space-y-3.5 transition-colors ${
                    ideaSourceTab === 'own'
                      ? 'bg-[#FFFBF5] border-[#F58216]/60 shadow-xs'
                      : 'bg-[#FAFAFC] border-[#DCDCE2]'
                  }`}
                >
                  {/* Top Bar: Mode Switch Tabs + Writing & Vocabulary Level */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex rounded-xl bg-white border border-[#E5E5EA] p-0.5 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => setIdeaSourceTab('own')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                          ideaSourceTab === 'own'
                            ? 'bg-[#F58216] text-[#161618] shadow-2xs'
                            : 'text-[#52525B] hover:text-[#161618]'
                        }`}
                      >
                        <Lightbulb className="w-3.5 h-3.5" />
                        Start From Your Own Idea
                      </button>
                      <button
                        type="button"
                        onClick={() => setIdeaSourceTab('youtube')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                          ideaSourceTab === 'youtube'
                            ? 'bg-[#18181B] text-white shadow-2xs'
                            : 'text-[#52525B] hover:text-[#161618]'
                        }`}
                      >
                        <Youtube className="w-3.5 h-3.5 text-[#EF4444]" />
                        Inspire From YouTube
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-[#71717A]">
                        Language:
                      </span>
                      <div className="inline-flex rounded-lg bg-white border border-[#E5E5EA] p-0.5">
                        {LANGUAGE_SIMPLICITY_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            title={`${opt.badge} — ${opt.description}`}
                            onClick={() => setLanguageSimplicity(opt.id)}
                            className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-colors ${
                              languageSimplicity === opt.id
                                ? 'bg-[#18181B] text-white'
                                : 'text-[#52525B] hover:text-[#161618]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {ideaSourceTab === 'own' ? (
                    /* TAB 1: HIGHLIGHTED OWN IDEA CONCEPT STUDIO */
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-full bg-[#F58216] text-[#161618] text-[10px] font-bold uppercase tracking-wide">
                              Start Here
                            </span>
                            <span className="text-xs font-bold text-[#161618]">
                              Drop Your Rough Concept or Story Idea
                            </span>
                          </div>
                          <p className="text-[11px] text-[#52525B]">
                            Type even 1 rough sentence in plain everyday words. AI will refine it into a full channel pitch + Episode 1 — regenerate alternatives until you love it, then apply to every box below in 1 click.
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={roughConcept}
                          onChange={(e) => setRoughConcept(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                              e.preventDefault();
                              void handleRefineConcept(false);
                            }
                          }}
                          placeholder={
                            productionEngine === 'vector-animation'
                              ? 'e.g., Warm animated short stories about everyday honesty, patience, and surprising life lessons people can relate to...'
                              : 'e.g., Funny everyday stories about why our brains panic at 2 AM or sabotage good habits, with a relatable twist...'
                          }
                          className="w-full bg-white border-2 border-[#F58216]/40 rounded-xl px-3.5 py-2.5 text-sm text-[#161618] placeholder:text-[#8E8E93] focus:outline-none focus:border-[#F58216] shadow-2xs"
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-[#71717A]">
                            Uses simple, relatable spoken wording (
                            <strong className="text-[#27272A]">
                              {LANGUAGE_SIMPLICITY_OPTIONS.find((o) => o.id === languageSimplicity)?.badge}
                            </strong>
                            ) — zero PhD jargon.
                          </span>
                          <button
                            type="button"
                            disabled={suggestingField !== null || !roughConcept.trim()}
                            onClick={() => handleRefineConcept(false)}
                            className="px-4 py-2 rounded-xl bg-[#18181B] hover:bg-[#2E2E33] disabled:opacity-45 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-xs"
                          >
                            <Wand2
                              className={`w-3.5 h-3.5 text-[#F58216] ${suggestingField === 'concept' ? 'animate-spin' : ''}`}
                            />
                            {suggestingField === 'concept'
                              ? 'Refining Concept...'
                              : conceptDraft
                                ? 'Refine Concept Again'
                                : 'Refine & Pitch Concept'}
                          </button>
                        </div>
                      </div>

                      {/* Concept Pitch Preview Card with Regenerate Alternative + Apply to All Fields */}
                      {conceptDraft && (
                        <div className="bg-white border border-[#F58216]/50 rounded-xl p-3.5 space-y-3 shadow-2xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-[#E57A17]" />
                              <span className="text-xs font-bold text-[#161618]">
                                Refined Concept Preview
                              </span>
                              {conceptHistory.length > 1 && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#FFF7ED] text-[#B45309] border border-[#FDBA74]/60">
                                  Spin #{conceptHistory.length}
                                </span>
                              )}
                            </div>
                            {conceptApplied && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] px-2 py-0.5 rounded-full">
                                <Check className="w-3 h-3" />
                                Applied to all boxes below
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                            <div className="rounded-lg bg-[#FAFAFC] border border-[#ECECF0] px-2.5 py-2">
                              <div className="text-[10px] font-semibold uppercase tracking-wide text-[#71717A]">
                                Channel Name
                              </div>
                              <div className="font-bold text-[#161618] mt-0.5">
                                {conceptDraft.channelName || '—'}
                              </div>
                            </div>
                            <div className="rounded-lg bg-[#FAFAFC] border border-[#ECECF0] px-2.5 py-2">
                              <div className="text-[10px] font-semibold uppercase tracking-wide text-[#71717A]">
                                Niche / Category
                              </div>
                              <div className="font-semibold text-[#161618] mt-0.5">
                                {conceptDraft.nicheCategory || '—'}
                              </div>
                            </div>
                            <div className="sm:col-span-2 rounded-lg bg-[#FAFAFC] border border-[#ECECF0] px-2.5 py-2">
                              <div className="text-[10px] font-semibold uppercase tracking-wide text-[#71717A]">
                                Channel Promise
                              </div>
                              <div className="text-[#27272A] mt-0.5 leading-snug">
                                {conceptDraft.channelPromise || '—'}
                              </div>
                            </div>
                            <div className="sm:col-span-2 rounded-lg bg-[#FFFBF5] border border-[#F58216]/30 px-2.5 py-2 space-y-1">
                              <div className="text-[10px] font-semibold uppercase tracking-wide text-[#B45309]">
                                Episode 1 Title &amp; Story Premise
                              </div>
                              <div className="font-bold text-[#161618]">
                                {conceptDraft.title || '—'}
                              </div>
                              <p className="text-[11px] text-[#3F3F46] leading-relaxed">
                                {conceptDraft.topicPrompt || '—'}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#ECECF0]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={suggestingField !== null}
                                onClick={() => handleRefineConcept(true)}
                                className="px-3 py-1.5 rounded-lg bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#F58216]/50 disabled:opacity-45 text-xs font-semibold text-[#B45309] inline-flex items-center gap-1.5 transition-colors"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${suggestingField === 'concept' ? 'animate-spin' : ''}`}
                                />
                                Regenerate Alternative Spin
                              </button>
                              {prevSnapshot?.field === 'concept' && (
                                <button
                                  type="button"
                                  onClick={handleRevert}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#F4F4F7] hover:bg-[#EAEAEF] text-xs font-medium text-[#52525B] inline-flex items-center gap-1"
                                >
                                  <Undo2 className="w-3 h-3" />
                                  Undo Apply
                                </button>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={handleApplyConceptDraft}
                              className="px-4 py-1.5 rounded-lg bg-[#F58216] hover:bg-[#E4730D] text-[#161618] font-bold text-xs inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Apply to All Fields Below
                            </button>
                          </div>

                          <p className="text-[10px] text-[#71717A]">
                            Applying fills Channel Name, Niche, Channel Promise, Episode Title, and Story Premise — every individual box&apos;s inline <strong>AI</strong> helper stays ready if you want to tweak one field later.
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* TAB 2: YOUTUBE REFERENCE CHANNEL INSPIRATION */
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <Youtube className="w-4 h-4 text-[#DC2626] shrink-0" />
                        <div>
                          <div className="text-xs font-bold text-[#161618]">
                            Inspire From an Existing YouTube Channel
                          </div>
                          <div className="text-[11px] text-[#6E6E73]">
                            Paste a channel link — AI assesses its niche &amp; pre-populates a fresh alternative channel (including Channel Promise) with a distinct angle.
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={youtubeUrl}
                          onChange={(e) => setYoutubeUrl(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleAnalyzeYoutube(false);
                            }
                          }}
                          placeholder="https://www.youtube.com/@ChannelName or @handle"
                          className="flex-1 min-w-0 bg-white border border-[#DCDCE2] rounded-lg px-3 py-2 text-xs text-[#161618] placeholder:text-[#8E8E93] focus:outline-none focus:border-[#F58216]"
                        />
                        <button
                          type="button"
                          disabled={suggestingField !== null || !youtubeUrl.trim()}
                          onClick={() => handleAnalyzeYoutube(false)}
                          className="px-3.5 py-2 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] disabled:opacity-45 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Compass
                            className={`w-3.5 h-3.5 text-[#F58216] ${suggestingField === 'youtube' ? 'animate-spin' : ''}`}
                          />
                          {suggestingField === 'youtube' ? 'Assessing Channel...' : 'Assess & Spin Idea'}
                        </button>
                      </div>

                      {ytPitch && (
                        <div className="bg-white border border-[#F58216]/45 rounded-xl p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="text-[11px] text-[#6E6E73] flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-[#161618]">
                                  Assessed: {ytPitch.sourceChannel.channelName}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {ytPitch.sourceChannel.fetchedLive
                                    ? `${ytPitch.sourceChannel.recentVideoTitles.length} recent videos scanned`
                                    : 'Analyzed from channel handle'}
                                </span>
                              </div>
                              <p className="text-xs text-[#52525B] leading-relaxed">
                                {ytPitch.sourceAssessment}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={suggestingField !== null}
                                onClick={() => handleAnalyzeYoutube(true)}
                                title="Keep this YouTube channel as reference, but generate a brand-new alternative channel angle and Episode 1"
                                className="px-2.5 py-1.5 rounded-lg bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#F58216]/50 disabled:opacity-45 text-[11px] font-semibold text-[#B45309] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                              >
                                <RefreshCw
                                  className={`w-3 h-3 ${suggestingField === 'youtube' ? 'animate-spin' : ''}`}
                                />
                                Regenerate Different Angle
                              </button>
                              {prevSnapshot?.field === 'youtube' && (
                                <button
                                  type="button"
                                  onClick={handleRevert}
                                  title="Revert all fields to previous values"
                                  className="px-2 py-1.5 rounded-lg bg-[#F4F4F7] hover:bg-[#EAEAEF] text-[11px] font-medium text-[#52525B] inline-flex items-center gap-1"
                                >
                                  <Undo2 className="w-3 h-3" />
                                  Revert
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="pt-2 border-t border-[#ECECF0] space-y-1.5">
                            <div className="text-[11px] font-semibold text-[#B45309]">
                              Your Alternative Angle
                            </div>
                            <p className="text-xs text-[#161618] leading-relaxed">
                              {ytPitch.angleSummary}
                            </p>
                            {ytPitch.differentiationPoints.length > 0 && (
                              <ul className="pt-0.5 space-y-1 text-[11px] text-[#52525B]">
                                {ytPitch.differentiationPoints.map((pt, i) => (
                                  <li key={i} className="flex items-start gap-1.5">
                                    <span className="text-[#E57A17] font-bold">·</span>
                                    <span>{pt}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                            <div className="pt-1 text-[11px] text-[#86868B]">
                              All fields below (including Channel Promise) are pre-filled — click <strong>Regenerate Different Angle</strong> for a new spin, or refine any single field with its inline <strong>AI</strong> button.
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Quick Niche Blueprints */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">
                    Quick-Fill Niche Blueprints
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {NICHE_PRESETS.map((preset, idx) => (
                      <button
                        key={preset.niche}
                        type="button"
                        onClick={() => applyNichePreset(idx)}
                        className="px-3 py-1.5 text-xs rounded-lg bg-[#F5F5F7] border border-[#E2E2E7] text-[#3F3F46] hover:border-[#F58216] hover:text-[#161618] hover:bg-[#FFF7ED] transition-colors"
                      >
                        {preset.styleId} · {preset.niche}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[#27272A]">
                        New Channel / Series Name
                      </label>
                      <AiIdeaButton
                        loading={suggestingField === 'channelName'}
                        label="AI Name"
                        canRevert={prevSnapshot?.field === 'channelName'}
                        onRevert={handleRevert}
                        onClick={() => handleAiSuggest('channelName')}
                      />
                    </div>
                    <input
                      type="text"
                      required
                      value={newChannelName}
                      onChange={(e) => setNewChannelName(e.target.value)}
                      placeholder="e.g., 3 AM Survival Protocol"
                      className={`w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-3 py-2 text-sm text-[#161618] placeholder:text-[#8E8E93] focus:outline-none focus:bg-white focus:border-[#F58216] transition-all ${syncRing('channelName')}`}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[#27272A] block">
                      Niche / Category
                    </label>
                    <input
                      type="text"
                      value={nicheCategory}
                      onChange={(e) => setNicheCategory(e.target.value)}
                      placeholder="e.g., Psychology & Comedy, Survival Thriller..."
                      className={`w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-3 py-2 text-sm text-[#161618] placeholder:text-[#8E8E93] focus:outline-none focus:bg-white focus:border-[#F58216] transition-all ${syncRing('nicheCategory')}`}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#27272A]">
                      Channel Promise (What does every episode deliver?)
                    </label>
                    <AiIdeaButton
                      loading={suggestingField === 'channelPromise'}
                      label="AI Promise"
                      title="Generate a clear 1-sentence channel promise in everyday spoken English"
                      canRevert={prevSnapshot?.field === 'channelPromise'}
                      onRevert={handleRevert}
                      onClick={() => handleAiSuggest('channelPromise')}
                    />
                  </div>
                  <input
                    type="text"
                    value={channelPromise}
                    onChange={(e) => setChannelPromise(e.target.value)}
                    placeholder="e.g., Turn everyday brain traps into funny, simple stories with a twist you won't forget."
                    className={`w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-3 py-2 text-xs text-[#161618] placeholder:text-[#8E8E93] focus:outline-none focus:bg-white focus:border-[#F58216] transition-all ${syncRing('channelPromise')}`}
                  />
                </div>
              </div>
            )}
          </div>

          {!(seriesMode === 'new' && !newChannelEnginePicked) && (
            <>
              {/* Episode Title with AI Suggestion + Revert */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#27272A]">
                    Episode Title{' '}
                    {seriesMode === 'existing' && activeGroup && (
                      <span className="font-mono text-[#D96B0B] font-semibold">
                        (Ep #{activeGroup.nextEpisodeNum})
                      </span>
                    )}
                  </label>
                  <AiIdeaButton
                    loading={suggestingField === 'title'}
                    label="AI Title Idea"
                    title="Generate a fresh curiosity-gap episode title that avoids repeating past episodes"
                    canRevert={prevSnapshot?.field === 'title'}
                    onRevert={handleRevert}
                    onClick={() => handleAiSuggest('title')}
                  />
                </div>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    productionEngine === 'vector-animation'
                      ? 'e.g., The Merchant Who Shared His Last Bowl'
                      : 'e.g., Why Sleep Feels Shorter on Mondays'
                  }
                  className={`w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-3 py-2 text-sm text-[#161618] placeholder:text-[#8E8E93] focus:outline-none focus:bg-white focus:border-[#F58216] transition-all ${syncRing('title')}`}
                />
              </div>

              {/* Story Idea / Premise with AI Suggestion + Revert */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#27272A]">
                    Story Idea, Daily Topic, or Script Premise
                  </label>
                  <AiIdeaButton
                    loading={suggestingField === 'topicPrompt'}
                    label="AI Story Idea + Sync Title"
                    title="Generate a brand-new episode premise & matching title tailored to this series and cast"
                    canRevert={prevSnapshot?.field === 'topicPrompt'}
                    onRevert={handleRevert}
                    onClick={() => handleAiSuggest('topicPrompt')}
                  />
                </div>
                <textarea
                  rows={3}
                  value={topicPrompt}
                  onChange={(e) => setTopicPrompt(e.target.value)}
                  placeholder="Paste a rough premise, daily storyline seed, bullet notes, or click AI Story Idea above..."
                  className={`w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-3 py-2 text-sm text-[#161618] placeholder:text-[#8E8E93] focus:outline-none focus:bg-white focus:border-[#F58216] transition-all ${syncRing('topicPrompt')}`}
                />
              </div>

              {productionEngine === 'vector-animation' ? (
                /* VECTOR & CHARACTER ANIMATION ENGINE CONTROLS */
                <div className="space-y-4 rounded-2xl bg-[#F4FAF8] border border-[#CBE2DD] p-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-[#1D4E4B] block">
                        Director Staging Focus
                      </label>
                      <span className="text-[10px] text-[#4B6B68]">
                        Both modes can mix characters, worlds, props &amp; diagrams
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {VECTOR_FORMATS.map((fmt) => {
                        const active = vectorFormat === fmt.id;
                        return (
                          <button
                            key={fmt.id}
                            type="button"
                            onClick={() => {
                              setVectorFormat(fmt.id);
                            }}
                            className={`text-left p-3 rounded-xl border transition-all ${
                              active
                                ? 'bg-white border-[#357B78] ring-1 ring-[#357B78]/30 shadow-xs'
                                : 'bg-white/60 border-[#D5E6E2] hover:border-[#8ABBB4]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#161618]">{fmt.label}</span>
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#E6F4F1] text-[#1F5855]">
                                {fmt.badge}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#52525B] mt-1 leading-snug">
                              {fmt.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-[#1D4E4B] block">
                        Vector Art Kit
                      </label>
                      <PresetPreviewSelect
                        value={vectorArtKit}
                        options={VECTOR_ART_KITS.map((kit) => {
                          const envEntry = getVectorAssetById(kit.defaultEnvironmentId);
                          return {
                            value: kit.id,
                            label: kit.label,
                            badge: kit.badge,
                            subtitle: kit.outlineStyle,
                            group:
                              kit.pack === 'everyday-50'
                                ? 'Vol 02 · Everyday & Meme 50'
                                : 'Vol 01 · Storycraft 50',
                            miniImage: getVectorAssetPreviewUrl(kit.defaultEnvironmentId, 'mini'),
                            cardImage: getVectorAssetPreviewUrl(kit.defaultEnvironmentId, 'card'),
                            fallbackImage: envEntry
                              ? svgToDataUrl(buildFallbackVectorSvg(envEntry))
                              : undefined,
                          };
                        })}
                        onChange={(nextKit) => {
                          setVectorArtKit(nextKit);
                          setVectorMotionPersonality(getVectorArtKitById(nextKit).motionPersonality);
                        }}
                        ariaLabel="Vector Art Kit"
                      />
                      <p className="text-[10px] text-[#4B6B68] leading-snug">
                        {getVectorArtKitById(vectorArtKit).outlineStyle}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-[#1D4E4B] block">
                        Motion Feel (How Lively SVGs Animate)
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        {VECTOR_MOTION_PERSONALITIES.map((p) => {
                          const shortFeel =
                            p.id === 'restrained'
                              ? 'Calm nods & soft drift'
                              : p.id === 'diagrammatic'
                                ? 'Crisp chart & icon pops'
                                : p.id === 'elastic'
                                  ? 'Bouncy cartoon energy'
                                  : 'Big swings & drama';
                          const active = vectorMotionPersonality === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              title={p.desc}
                              onClick={() => setVectorMotionPersonality(p.id)}
                              className={`text-left py-1.5 px-2.5 rounded-lg border transition-colors ${
                                active
                                  ? 'bg-[#357B78] border-[#266461] text-white'
                                  : 'bg-white border-[#C6DFDA] text-[#1D4E4B] hover:border-[#357B78]'
                              }`}
                            >
                              <div className="text-xs font-semibold leading-tight">{p.label}</div>
                              <div
                                className={`text-[9px] leading-tight mt-0.5 ${
                                  active ? 'text-white/85' : 'text-[#527471]'
                                }`}
                              >
                                {shortFeel}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Optional Structured Channel Reference Brief (Section 13 of Guide) */}
                  <div className="border-t border-[#CBE2DD] pt-2.5">
                    <button
                      type="button"
                      onClick={() => setShowRefBrief((v) => !v)}
                      className="w-full flex items-center justify-between text-xs font-semibold text-[#1D4E4B] hover:text-[#123735]"
                    >
                      <span>Optional Channel Reference Brief (What to Borrow, Depiction &amp; Source Rules)</span>
                      {showRefBrief ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    {showRefBrief && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
                        <input
                          type="text"
                          value={referenceBrief.whatToBorrow || ''}
                          onChange={(e) =>
                            setReferenceBrief((prev) => ({ ...prev, whatToBorrow: e.target.value }))
                          }
                          placeholder="What to borrow (e.g., calm narration, warm outlines, bold captions)"
                          className="bg-white border border-[#C6DFDA] rounded-lg px-2.5 py-1.5 text-xs text-[#161618]"
                        />
                        <input
                          type="text"
                          value={referenceBrief.whatToChange || ''}
                          onChange={(e) =>
                            setReferenceBrief((prev) => ({ ...prev, whatToChange: e.target.value }))
                          }
                          placeholder="What to change (e.g., original teal/ochre cast & palette)"
                          className="bg-white border border-[#C6DFDA] rounded-lg px-2.5 py-1.5 text-xs text-[#161618]"
                        />
                        <input
                          type="text"
                          value={referenceBrief.depictionPreferences || ''}
                          onChange={(e) =>
                            setReferenceBrief((prev) => ({
                              ...prev,
                              depictionPreferences: e.target.value,
                            }))
                          }
                          placeholder="Depiction preferences (e.g., use original generic characters only)"
                          className="bg-white border border-[#C6DFDA] rounded-lg px-2.5 py-1.5 text-xs text-[#161618]"
                        />
                        <input
                          type="text"
                          value={referenceBrief.sourceAccuracyNotes || ''}
                          onChange={(e) =>
                            setReferenceBrief((prev) => ({
                              ...prev,
                              sourceAccuracyNotes: e.target.value,
                            }))
                          }
                          placeholder="Source accuracy (e.g., separate exact quotes from narration)"
                          className="bg-white border border-[#C6DFDA] rounded-lg px-2.5 py-1.5 text-xs text-[#161618]"
                        />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* GENERATED IMAGES & VIDEO ENGINE CONTROLS */
                <>
                  {/* Production Mode & Budget Tier */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-[#27272A] block">
                        Production Mode (How the Video Moves)
                      </label>
                      <select
                        value={productionMode}
                        onChange={(e) => {
                          const nextMode = e.target.value as ProductionMode;
                          setProductionMode(nextMode);
                          if (autoCoveragePlanning) {
                            const plan = planCoverageForProject({
                              targetDurationSec,
                              productionMode: nextMode,
                              budgetTier,
                              pacing: targetDurationSec <= 90 ? 'fast' : 'balanced',
                            });
                            setSceneCount(plan.recommendedSceneCount);
                          }
                        }}
                        className="w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-3 py-2 text-xs font-medium text-[#161618] focus:outline-none focus:bg-white focus:border-[#F58216]"
                      >
                        {PRODUCTION_MODES.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label} — {m.badge}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-[#27272A] block">
                        Budget &amp; Motion Tier
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {BUDGET_TIER_OPTIONS.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            title={t.desc}
                            onClick={() => {
                              const nextTier = t.id as BudgetTier;
                              setBudgetTier(nextTier);
                              if (autoCoveragePlanning) {
                                const plan = planCoverageForProject({
                                  targetDurationSec,
                                  productionMode,
                                  budgetTier: nextTier,
                                  pacing: targetDurationSec <= 90 ? 'fast' : 'balanced',
                                });
                                setSceneCount(plan.recommendedSceneCount);
                              }
                            }}
                            className={`py-2 text-xs rounded-lg border transition-colors ${
                              budgetTier === t.id
                                ? 'bg-[#FFF7ED] border-[#F58216] text-[#B45309] font-semibold'
                                : 'bg-[#F7F7F9] border-[#E2E2E7] text-[#52525B] hover:text-[#161618]'
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Visual Direction Route: Style-Focused vs Character-Focused */}
                  <div className="rounded-2xl bg-[#FAFAFC] border border-[#E5E5EA] p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-[#161618]">
                        Visual Direction Route (Prevent Style &amp; Character Clash)
                      </label>
                      <span className="text-[10px] text-[#6E6E73]">
                        Choose whether World Style or Character Art leads the whole episode
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setMediaDirectionMode('style-focused')}
                        className={`text-left p-3 rounded-xl border-2 transition-all ${
                          mediaDirectionMode === 'style-focused'
                            ? 'bg-[#FFFBF5] border-[#F58216] ring-1 ring-[#F58216]/25 shadow-2xs'
                            : 'bg-white border-[#E5E5EA] hover:border-[#C7C7D1]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#161618]">
                            <Palette className="w-3.5 h-3.5 text-[#E57A17]" />
                            Style-Focused
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#FFF7ED] text-[#B45309] border border-[#FDBA74]/60">
                            World &amp; Scenes Lead
                          </span>
                        </div>
                        <p className="text-[11px] text-[#52525B] mt-1 leading-snug">
                          Pick <strong>one Visual Style (A1–E6)</strong>. Backgrounds, scenes, lighting, and script-generated characters all render natively in that style — zero cross-contamination.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setMediaDirectionMode('character-focused')}
                        className={`text-left p-3 rounded-xl border-2 transition-all ${
                          mediaDirectionMode === 'character-focused'
                            ? 'bg-[#FFFBF5] border-[#F58216] ring-1 ring-[#F58216]/25 shadow-2xs'
                            : 'bg-white border-[#E5E5EA] hover:border-[#C7C7D1]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#161618]">
                            <Users className="w-3.5 h-3.5 text-[#E57A17]" />
                            Character-Focused
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#F4F4F7] text-[#3F3F46] border border-[#DCDCE2]">
                            Cast Art Leads
                          </span>
                        </div>
                        <p className="text-[11px] text-[#52525B] mt-1 leading-snug">
                          Pair a <strong>Character &amp; Scene Art Style (2D / 2.5D / 3D)</strong> with a Visual Style so your recurring character style leads every scene.
                        </p>
                      </button>
                    </div>

                    {mediaDirectionMode === 'style-focused' ? (
                      <div className="space-y-1.5 pt-1">
                        <label className="text-xs font-semibold text-[#27272A] block">
                          Visual Style (A1–E6) — Sole Style Authority
                        </label>
                        <PresetPreviewSelect
                          value={styleId}
                          options={visualStyleOptions}
                          onChange={handleStyleChange}
                          ariaLabel="Visual Style (A1-E6)"
                          className={syncRing('styleId')}
                        />
                        <p className="text-[11px] text-[#6E6E73] leading-snug">
                          Characters are generated automatically from your script in Step 2 and rendered <strong>natively inside {getStyleById(styleId).code} · {getStyleById(styleId).name}</strong>, keeping backgrounds and scenes 100% consistent.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                        <div className="space-y-1.5">
                          <label className="text-xs font-semibold text-[#27272A] block">
                            Visual Style (A1–E6)
                          </label>
                          <PresetPreviewSelect
                            value={styleId}
                            options={visualStyleOptions}
                            onChange={handleStyleChange}
                            ariaLabel="Visual Style (A1-E6)"
                            className={syncRing('styleId')}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-semibold text-[#27272A] block">
                            Character &amp; Scene Art Style (2D / 2.5D / 3D)
                          </label>
                          <PresetPreviewSelect
                            value={characterArtStyle}
                            options={characterStyleOptions}
                            onChange={setCharacterArtStyle}
                            ariaLabel="Character and Scene Art Style"
                            className={syncRing('characterArtStyle')}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#27272A] block">Aspect Ratio</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['16:9', '9:16'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setAspectRatio(r)}
                        className={`py-2 text-xs font-mono rounded-lg border transition-colors ${
                          aspectRatio === r
                            ? 'bg-[#FFF7ED] border-[#F58216] text-[#B45309] font-semibold'
                            : 'bg-[#F7F7F9] border-[#E2E2E7] text-[#52525B] hover:text-[#161618]'
                        }`}
                      >
                        {r === '16:9' ? '16:9 Wide' : '9:16 Short'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#27272A]">
                      Target Length &amp; Shots
                    </label>
                    <label className="inline-flex items-center gap-1 text-[10px] font-medium text-[#52525B] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoCoveragePlanning}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setAutoCoveragePlanning(next);
                          if (next) setSceneCount(coveragePlan.recommendedSceneCount);
                        }}
                        className="accent-[#F58216]"
                      />
                      Auto-Plan
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={targetDurationSec}
                      onChange={(e) => {
                        const sec = Number(e.target.value);
                        setTargetDurationSec(sec);
                        if (autoCoveragePlanning) {
                          const plan = planCoverageForProject({
                            targetDurationSec: sec,
                            productionMode,
                            budgetTier,
                            pacing: sec <= 90 ? 'fast' : 'balanced',
                          });
                          setSceneCount(plan.recommendedSceneCount);
                        }
                      }}
                      className="bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2 py-2 text-xs font-mono text-[#18181B]"
                    >
                      <option value={30}>30s Short</option>
                      <option value={45}>45s Short</option>
                      <option value={60}>1 min Short</option>
                      <option value={90}>90s Short</option>
                      <option value={120}>2 min</option>
                      <option value={180}>3 min</option>
                      <option value={300}>5 min</option>
                      <option value={480}>8 min</option>
                      <option value={900}>15 min Long</option>
                      <option value={1800}>30 min Long</option>
                      <option value={2700}>45 min Long</option>
                    </select>
                    <input
                      type="number"
                      min={2}
                      max={44}
                      value={autoCoveragePlanning ? coveragePlan.recommendedSceneCount : sceneCount}
                      onChange={(e) => {
                        setAutoCoveragePlanning(false);
                        setSceneCount(Math.max(2, Math.min(44, Number(e.target.value) || 8)));
                      }}
                      className="bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2 py-2 text-xs font-mono tabular-nums text-[#18181B]"
                      title="Number of coverage shots"
                    />
                  </div>
                  <p className="text-[10px] text-[#6E6E73] leading-snug">
                    {productionEngine === 'vector-animation'
                      ? `${autoCoveragePlanning ? coveragePlan.recommendedSceneCount : sceneCount} animated vector beats · $0 AI image/video cost (${getVectorFormatById(vectorFormat).label}).`
                      : autoCoveragePlanning
                        ? `Auto-plan: ${coveragePlan.recommendedSceneCount} shots (~${coveragePlan.avgSecPerShot}s/shot) · up to ${coveragePlan.recommendedAiVideoShots} AI hero clip${coveragePlan.recommendedAiVideoShots === 1 ? '' : 's'}.`
                        : `Manual override: ${sceneCount} shots (~${(targetDurationSec / Math.max(1, sceneCount)).toFixed(1)}s/shot).`}
                  </p>
                </div>
              </div>

              <div className="pt-4 flex items-center justify-end gap-2.5 border-t border-[#ECECF0]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-[#52525B] hover:text-[#161618] bg-[#EFEFF3] hover:bg-[#E4E4E9] rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className={`px-5 py-2 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 ${
                    productionEngine === 'vector-animation'
                      ? 'bg-[#357B78] hover:bg-[#2A6461] text-white'
                      : 'bg-[#F58216] hover:bg-[#E4730D] text-[#161618]'
                  }`}
                >
                  {submitting
                    ? 'Creating Project...'
                    : seriesMode === 'existing' && activeGroup
                      ? `Create Ep #${activeGroup.nextEpisodeNum} & Open Studio`
                      : productionEngine === 'vector-animation'
                        ? 'Create Vector Channel & Open Studio'
                        : 'Create New Channel & Open Studio'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}

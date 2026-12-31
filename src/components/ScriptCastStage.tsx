import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowRight,
  Check,
  Compass,
  Copy,
  ImagePlus,
  Package,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Users,
  Wand2,
  X,
  ZoomIn,
} from 'lucide-react';
import type {
  AiSuggestRequest,
  AiSuggestResponse,
  CastAssetSuggestion,
  CharacterArtStyle,
  CharacterProfile,
  PropAsset,
  PropBlueprint,
  ScriptDocument,
  StudioProject,
  VaultAssetCategory,
  VaultMediaAsset,
  VectorAssetCategory,
} from '../shared/types.ts';
import {
  CHARACTER_ART_STYLES,
  CHARACTER_TURNAROUND_FRAMING,
  STYLE_CATALOG,
  getCharacterArtStyleById,
  getStyleById,
} from '../shared/catalog.ts';
import { isVectorProject } from '../shared/vectorLibrary.ts';
import { formatTimecode, svgToDataUrl } from '../lib/api.ts';
import { AiIdeaButton } from './AiIdeaButton.tsx';
import { PresetPreviewSelect, type PresetPreviewOption } from './PresetPreviewSelect.tsx';
import { VectorLibraryBrowser } from './VectorStudioPanels.tsx';

interface ScriptCastStageProps {
  project: StudioProject;
  generating: boolean;
  saving: boolean;
  creatingCharacter: boolean;
  creatingProp: boolean;
  creatingCustomVectorAsset?: boolean;
  generatingCharImgId: string | null;
  scoutingProps: boolean;
  forgingPropsBatch: boolean;
  forgePropsProgress?: { current: number; total: number; propName: string } | null;
  generatingPropImgId: string | null;
  onGenerateScript: () => Promise<void>;
  onSaveScriptAndCast: (
    script: ScriptDocument | null,
    characters: CharacterProfile[],
    props: PropAsset[]
  ) => Promise<void>;
  onCreateCharacter: (payload: {
    name?: string;
    role?: string;
    prompt: string;
    artStyle: CharacterArtStyle;
    styleReference?: string;
    isMainCharacter: boolean;
    referenceDataUrl?: string;
    generateAiImage?: boolean;
  }) => Promise<void>;
  onGenerateCharacterImage: (
    charId: string,
    note?: string,
    styleReference?: string
  ) => Promise<void>;
  onRenderAllCharacterPortraits?: () => Promise<void>;
  onUploadCharacterImage: (charId: string, dataUrl: string) => Promise<void>;
  onCreateProp: (payload: {
    name?: string;
    category?: string;
    prompt: string;
    artStyle: CharacterArtStyle;
    styleReference?: string;
    referenceDataUrl?: string;
    actNumbers?: number[];
    linkedCastIds?: string[];
    sceneRelevance?: string;
    generateAiImage?: boolean;
  }) => Promise<void>;
  onSuggestCastAsset?: (
    kind: 'character' | 'prop',
    excludeNames?: string[]
  ) => Promise<CastAssetSuggestion | null>;
  vaultAssets?: VaultMediaAsset[];
  importingVaultId?: string | null;
  onImportVaultAsset?: (
    assetId: string,
    opts?: { asMainLead?: boolean; actNumbers?: number[] }
  ) => Promise<void>;
  onDeleteVaultAsset?: (assetId: string) => Promise<void>;
  onRefreshVault?: () => Promise<void>;
  onGenerateCustomVectorAsset?: (payload: {
    title?: string;
    category: VectorAssetCategory;
    prompt: string;
    suggestionId?: string;
    svgModel?: string;
    assignCharacterId?: string;
  }) => Promise<void>;
  scoutingVectorAssets?: boolean;
  onScoutVectorAssets?: () => Promise<void>;
  onToggleEpisodeVectorAsset?: (assetId: string) => Promise<void>;
  onScoutProps: () => Promise<PropBlueprint[]>;
  onForgePropsBatch: (blueprints: PropBlueprint[], generateImages: boolean) => Promise<void>;
  onGeneratePropImage: (
    propId: string,
    note?: string,
    styleReference?: string
  ) => Promise<void>;
  onUploadPropImage: (propId: string, dataUrl: string) => Promise<void>;
  onSuggestIdea: (req: AiSuggestRequest) => Promise<AiSuggestResponse | null>;
  onAdvanceToStoryboard: () => void;
}

export function ScriptCastStage({
  project,
  generating,
  saving,
  creatingCharacter,
  creatingProp,
  creatingCustomVectorAsset = false,
  scoutingVectorAssets = false,
  generatingCharImgId,
  scoutingProps,
  forgingPropsBatch,
  forgePropsProgress,
  generatingPropImgId,
  onGenerateScript,
  onSaveScriptAndCast,
  onCreateCharacter,
  onGenerateCharacterImage,
  onRenderAllCharacterPortraits,
  onUploadCharacterImage,
  onCreateProp,
  onSuggestCastAsset,
  vaultAssets = [],
  importingVaultId = null,
  onImportVaultAsset,
  onDeleteVaultAsset,
  onRefreshVault,
  onGenerateCustomVectorAsset,
  onScoutVectorAssets,
  onToggleEpisodeVectorAsset,
  onScoutProps,
  onForgePropsBatch,
  onGeneratePropImage,
  onUploadPropImage,
  onSuggestIdea,
  onAdvanceToStoryboard,
}: ScriptCastStageProps) {
  const vectorMode = isVectorProject(project.config);
  const isStyleFocused = !vectorMode && project.config.mediaDirectionMode === 'style-focused';
  const activeVisualStyle = getStyleById(project.config.styleId);
  const [script, setScript] = useState<ScriptDocument | null>(project.script);
  const [characters, setCharacters] = useState<CharacterProfile[]>(project.characters);
  const [propsList, setPropsList] = useState<PropAsset[]>(project.props || []);
  const [dirty, setDirty] = useState(false);

  // Full-size Character & Prop Preview Lightbox
  const [previewLightbox, setPreviewLightbox] = useState<{
    src: string;
    title: string;
    subtitle?: string;
    description?: string;
    badge?: string;
  } | null>(null);

  useEffect(() => {
    if (!previewLightbox) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewLightbox(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewLightbox]);

  // Right rail tab: Characters vs Side Props
  const [assetTab, setAssetTab] = useState<'characters' | 'props'>('characters');
  const [showCharForge, setShowCharForge] = useState(false);
  const [showPropForge, setShowPropForge] = useState(false);

  // Expandable prompt drawers & copied state
  const [expandedPromptId, setExpandedPromptId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Character Forge form state
  const [charName, setCharName] = useState('');
  const [charRole, setCharRole] = useState('Supporting Character');
  const [charStyleRef, setCharStyleRef] = useState<string>('match-main-lead');
  const [charIsMain, setCharIsMain] = useState(false);
  const [charGenAiImg, setCharGenAiImg] = useState(
    (project.config.assetVisualMode || 'premium-ai-image') === 'premium-ai-image'
  );
  const [charPrompt, setCharPrompt] = useState('');
  const [charStoryHint, setCharStoryHint] = useState<string | null>(null);
  const [charRefUrl, setCharRefUrl] = useState<string | undefined>();
  const charFileRef = useRef<HTMLInputElement | null>(null);

  // Side Prop Manual Forge form state
  const [propName, setPropName] = useState('');
  const [propCategory, setPropCategory] = useState('Handheld Prop');
  const [propStyleRef, setPropStyleRef] = useState<string>('match-main-lead');
  const [propActs, setPropActs] = useState<number[]>([1]);
  const [propCastIds, setPropCastIds] = useState<string[]>([]);
  const [propGenAiImg, setPropGenAiImg] = useState(
    (project.config.assetVisualMode || 'premium-ai-image') === 'premium-ai-image'
  );
  const [propPrompt, setPropPrompt] = useState('');
  const [propStoryHint, setPropStoryHint] = useState<string | null>(null);
  const [propRefUrl, setPropRefUrl] = useState<string | undefined>();
  const propFileRef = useRef<HTMLInputElement | null>(null);

  // AI suggestion state for Create Character / Custom Prop forms
  const [suggestingCastAsset, setSuggestingCastAsset] = useState<'character' | 'prop' | null>(null);
  const suggestedCharNamesRef = useRef<string[]>([]);
  const suggestedPropNamesRef = useRef<string[]>([]);

  // User Cast & Prop Vault inline drawer state
  const [showVaultDrawer, setShowVaultDrawer] = useState<'characters' | 'props' | null>(null);
  const [vaultChannelFilter, setVaultChannelFilter] = useState<string>('this-channel');
  const [vaultCategoryFilter, setVaultCategoryFilter] = useState<'all' | VaultAssetCategory>('all');
  const [vaultRelevantOnly, setVaultRelevantOnly] = useState<boolean>(false);
  const [cardStyleRefs, setCardStyleRefs] = useState<Record<string, string>>({});

  const currentChannelName = (project.config.channelName || project.title || '').trim();
  const vaultChannels = useMemo(() => {
    const names = Array.from(
      new Set(vaultAssets.map((a) => a.channelName).filter((n) => Boolean(n && n.trim())))
    );
    return names;
  }, [vaultAssets]);

  const toggleVaultDrawer = (slot: 'characters' | 'props') => {
    setShowVaultDrawer((prev) => {
      const next = prev === slot ? null : slot;
      if (next) {
        setVaultCategoryFilter(slot === 'props' ? 'prop' : 'all');
        const hasThisChannel = vaultAssets.some(
          (a) => a.channelName.toLowerCase() === currentChannelName.toLowerCase()
        );
        setVaultChannelFilter(hasThisChannel ? 'this-channel' : 'all');
        void onRefreshVault?.();
      }
      return next;
    });
  };

  // Per-card BYO upload file refs
  const cardCharUploadRef = useRef<HTMLInputElement | null>(null);
  const cardPropUploadRef = useRef<HTMLInputElement | null>(null);
  const [uploadTargetId, setUploadTargetId] = useState<string | null>(null);

  // Agentic Smart Prop Scout staged blueprints
  const [scoutedBlueprints, setScoutedBlueprints] = useState<PropBlueprint[]>([]);
  const [batchGenAiImgs, setBatchGenAiImgs] = useState(
    (project.config.assetVisualMode || 'premium-ai-image') === 'premium-ai-image'
  );

  // AI suggestion loading indicator, 1-step revert snapshots & highlight feedback
  const [suggestingKey, setSuggestingKey] = useState<string | null>(null);
  const [recentlyUpdatedKeys, setRecentlyUpdatedKeys] = useState<string[]>([]);
  const [prevHookSnapshot, setPrevHookSnapshot] = useState<{
    hookLine: string;
    hookVisualNote: string;
    logline: string;
  } | null>(null);
  const [prevActSnapshots, setPrevActSnapshots] = useState<
    Record<number, ScriptDocument['acts'][number]>
  >({});

  useEffect(() => {
    setScript(project.script);
    setCharacters(project.characters);
    setPropsList(project.props || []);
    setDirty(false);
    setPrevHookSnapshot(null);
    setPrevActSnapshots({});
  }, [project.id, project.script, project.characters, project.props]);

  useEffect(() => {
    setScoutedBlueprints([]);
    setCharStyleRef('match-main-lead');
    setPropStyleRef('match-main-lead');
    setCharStoryHint(null);
    setPropStoryHint(null);
    suggestedCharNamesRef.current = [];
    suggestedPropNamesRef.current = [];
  }, [project.id]);

  const mainCharacters = characters.filter((c) => c.isMainCharacter);
  const effectiveMainCast = mainCharacters.length > 0 ? mainCharacters : characters.slice(0, 1);
  const primaryLead = effectiveMainCast[0];
  const activeWorldStyle = useMemo(() => getStyleById(project.config.styleId), [project.config.styleId]);

  // Unified Style & Reference dropdown: Main Lead visual reference at the very top,
  // followed by Project World Styles (22) and Character Art Styles (19) if user wants to mix things up.
  const assetStyleOptions = useMemo<PresetPreviewOption<string>[]>(() => {
    const leadThumb =
      primaryLead?.avatarImageUrl ||
      (primaryLead?.svgAvatar ? svgToDataUrl(primaryLead.svgAvatar) : '') ||
      activeWorldStyle.previewMiniImage;
    const leadCard =
      primaryLead?.avatarImageUrl ||
      activeWorldStyle.previewCardImage;

    const topGroup: PresetPreviewOption<string>[] = [
      {
        value: 'match-main-lead',
        group: '★ Main Lead & Active Project Reference',
        label: primaryLead
          ? `Match Lead: ${primaryLead.name} (${activeWorldStyle.code})`
          : `Active Style: ${activeWorldStyle.code} · ${activeWorldStyle.name}`,
        badge: 'Recommended',
        subtitle: primaryLead
          ? `Uses ${primaryLead.name}'s artwork + ${activeWorldStyle.code} ${activeWorldStyle.name} for 100% matching art`
          : `Matches your episode's ${activeWorldStyle.name} visual style`,
        miniImage: leadThumb,
        cardImage: leadCard,
        fallbackImage: activeWorldStyle.previewMiniImage,
      },
      {
        value: `style:${activeWorldStyle.id}`,
        group: '★ Main Lead & Active Project Reference',
        label: `Project Style: ${activeWorldStyle.code} · ${activeWorldStyle.name}`,
        badge: 'World Style',
        subtitle: activeWorldStyle.description,
        miniImage: activeWorldStyle.previewMiniImage,
        cardImage: activeWorldStyle.previewCardImage,
      },
    ];

    const worldGroup: PresetPreviewOption<string>[] = STYLE_CATALOG.filter(
      (st) => st.id !== activeWorldStyle.id
    ).map((st) => ({
      value: `style:${st.id}`,
      group: `Visual World Styles (${STYLE_CATALOG.length})`,
      label: `${st.code} · ${st.name}`,
      badge: st.code,
      subtitle: st.description,
      miniImage: st.previewMiniImage,
      cardImage: st.previewCardImage,
    }));

    const charGroup: PresetPreviewOption<string>[] = CHARACTER_ART_STYLES.map((st) => ({
      value: st.id,
      group: `Character Art Styles (${CHARACTER_ART_STYLES.length})`,
      label: st.label,
      badge: st.badge,
      subtitle: st.bestFor,
      miniImage: st.previewMiniImage,
      cardImage: st.previewCardImage,
    }));

    return [...topGroup, ...worldGroup, ...charGroup];
  }, [primaryLead, activeWorldStyle]);

  const characterStyleOptions = useMemo<PresetPreviewOption<CharacterArtStyle>[]>(
    () =>
      CHARACTER_ART_STYLES.map((st) => ({
        value: st.id,
        label: st.label,
        badge: st.badge,
        subtitle: st.bestFor,
        miniImage: st.previewMiniImage,
        cardImage: st.previewCardImage,
      })),
    []
  );

  const actNumbersAvailable = script?.acts?.length
    ? script.acts.map((a) => a.actNumber)
    : [1, 2, 3, 4];

  const flashUpdated = (keys: string[]) => {
    setRecentlyUpdatedKeys(keys);
    window.setTimeout(() => setRecentlyUpdatedKeys([]), 2600);
  };

  const syncRing = (key: string) =>
    recentlyUpdatedKeys.includes(key)
      ? 'ring-2 ring-[#F58216]/45 border-[#F58216] bg-[#FFFBF5]'
      : '';

  const copyText = (id: string, text: string) => {
    if (!text) return;
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
  };

  const updateAct = (idx: number, patch: Partial<ScriptDocument['acts'][number]>) => {
    setScript((prev) => {
      if (!prev) return prev;
      const nextActs = prev.acts.map((a, i) => (i === idx ? { ...a, ...patch } : a));
      const fullTranscript = nextActs.map((a) => a.narrationText).join('\n\n');
      const words = fullTranscript.split(/\s+/).filter(Boolean).length;
      return {
        ...prev,
        acts: nextActs,
        fullTranscript,
        estimatedWordCount: words,
        estimatedDurationSec: Math.max(10, Math.round((words / 145) * 60)),
        updatedAt: new Date().toISOString(),
      };
    });
    setDirty(true);
  };

  const addAct = () => {
    if (!script) return;
    const nextNum = script.acts.length + 1;
    setScript({
      ...script,
      acts: [
        ...script.acts,
        {
          actNumber: nextNum,
          title: `Act ${nextNum}`,
          beatSummary: 'Describe visual escalation or punchline beat.',
          estimatedSec: 12,
          narrationText: '',
        },
      ],
    });
    setDirty(true);
  };

  const removeAct = (idx: number) => {
    if (!script || script.acts.length <= 1) return;
    const nextActs = script.acts
      .filter((_, i) => i !== idx)
      .map((a, i) => ({ ...a, actNumber: i + 1 }));
    const fullTranscript = nextActs.map((a) => a.narrationText).join('\n\n');
    setScript({ ...script, acts: nextActs, fullTranscript });
    setDirty(true);
  };

  const handleSave = async () => {
    await onSaveScriptAndCast(script, characters, propsList);
    setDirty(false);
  };

  const handleSuggestHook = async () => {
    if (!script) return;
    setSuggestingKey('hook');
    const prevHook = {
      hookLine: script.hookLine,
      hookVisualNote: script.hookVisualNote,
      logline: script.logline,
    };
    try {
      const res = await onSuggestIdea({
        field: 'scriptHook',
        cascade: true,
        script,
      });
      if (res?.scriptPatch && Object.keys(res.scriptPatch).length > 0) {
        setPrevHookSnapshot(prevHook);
        setScript((prev) =>
          prev
            ? {
                ...prev,
                ...res.scriptPatch,
                updatedAt: new Date().toISOString(),
              }
            : prev
        );
        setDirty(true);
        flashUpdated(['hook']);
      }
    } finally {
      setSuggestingKey(null);
    }
  };

  const handleRevertHook = () => {
    if (!prevHookSnapshot) return;
    setScript((prev) =>
      prev ? { ...prev, ...prevHookSnapshot, updatedAt: new Date().toISOString() } : prev
    );
    setPrevHookSnapshot(null);
    setDirty(true);
    flashUpdated(['hook']);
  };

  const handleSuggestAct = async (idx: number) => {
    if (!script || !script.acts[idx]) return;
    setSuggestingKey(`act-${idx}`);
    const prevAct = { ...script.acts[idx] };
    try {
      const res = await onSuggestIdea({
        field: 'scriptAct',
        cascade: true,
        script,
        actIndex: idx,
      });
      if (res?.actPatch && Object.keys(res.actPatch).length > 0) {
        setPrevActSnapshots((prev) => ({ ...prev, [idx]: prevAct }));
        updateAct(idx, res.actPatch);
        flashUpdated([`act-${idx}`]);
      }
    } finally {
      setSuggestingKey(null);
    }
  };

  const handleRevertAct = (idx: number) => {
    const prevAct = prevActSnapshots[idx];
    if (!prevAct) return;
    updateAct(idx, prevAct);
    setPrevActSnapshots((prev) => {
      const next = { ...prev };
      delete next[idx];
      return next;
    });
    flashUpdated([`act-${idx}`]);
  };

  const readImageFile = (file: File, onDone: (dataUrl: string) => void) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') onDone(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSuggestStoryCastOrProp = async (kind: 'character' | 'prop') => {
    if (!onSuggestCastAsset) return;
    setSuggestingCastAsset(kind);
    try {
      const excludeNames =
        kind === 'character'
          ? [...characters.map((c) => c.name), ...suggestedCharNamesRef.current]
          : [...propsList.map((p) => p.name), ...suggestedPropNamesRef.current];
      const suggestion = await onSuggestCastAsset(kind, excludeNames);
      if (!suggestion) return;
      if (kind === 'character') {
        suggestedCharNamesRef.current = [...suggestedCharNamesRef.current, suggestion.name];
        setCharName(suggestion.name);
        setCharRole(suggestion.roleOrCategory || 'Supporting Character');
        setCharPrompt(suggestion.prompt);
        setCharStoryHint(suggestion.storyLink || null);
      } else {
        suggestedPropNamesRef.current = [...suggestedPropNamesRef.current, suggestion.name];
        setPropName(suggestion.name);
        if (suggestion.roleOrCategory) setPropCategory(suggestion.roleOrCategory);
        setPropPrompt(suggestion.prompt);
        if (suggestion.actNumbers?.length) setPropActs(suggestion.actNumbers);
        setPropStoryHint(suggestion.storyLink || null);
      }
    } finally {
      setSuggestingCastAsset(null);
    }
  };

  const handleForgeCharacter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!charPrompt.trim() && !charRefUrl) return;
    if (dirty) await handleSave();
    const fallbackArt: CharacterArtStyle =
      charStyleRef !== 'match-main-lead' && !charStyleRef.startsWith('style:')
        ? (charStyleRef as CharacterArtStyle)
        : project.config.characterArtStyle || 'cartoon-2.5d';
    await onCreateCharacter({
      name: charName.trim() || undefined,
      role: charRole.trim() || undefined,
      prompt: charPrompt.trim(),
      artStyle: fallbackArt,
      styleReference: charStyleRef,
      isMainCharacter: charIsMain,
      referenceDataUrl: charRefUrl,
      generateAiImage: charGenAiImg,
    });
    setCharName('');
    setCharPrompt('');
    setCharStoryHint(null);
    setCharRefUrl(undefined);
    setShowCharForge(false);
  };

  const handleForgeProp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!propPrompt.trim() && !propRefUrl) return;
    if (dirty) await handleSave();
    const fallbackArt: CharacterArtStyle =
      propStyleRef !== 'match-main-lead' && !propStyleRef.startsWith('style:')
        ? (propStyleRef as CharacterArtStyle)
        : project.config.characterArtStyle || 'cartoon-2.5d';
    await onCreateProp({
      name: propName.trim() || undefined,
      category: propCategory.trim() || undefined,
      prompt: propPrompt.trim(),
      artStyle: fallbackArt,
      styleReference: propStyleRef,
      referenceDataUrl: propRefUrl,
      actNumbers: propActs.length > 0 ? propActs : [1],
      linkedCastIds: propCastIds.length > 0 ? propCastIds : effectiveMainCast.map((c) => c.id),
      sceneRelevance: propStoryHint || undefined,
      generateAiImage: propGenAiImg,
    });
    setPropName('');
    setPropPrompt('');
    setPropStoryHint(null);
    setPropRefUrl(undefined);
    setShowPropForge(false);
  };

  const handleRunSmartPropScout = async () => {
    if (dirty) await handleSave();
    const blueprints = await onScoutProps();
    if (blueprints.length > 0) {
      setScoutedBlueprints(
        blueprints.map((bp) => ({
          ...bp,
          styleReference: bp.styleReference || 'match-main-lead',
        }))
      );
    }
  };

  const updateBlueprint = (tempId: string, patch: Partial<PropBlueprint>) => {
    setScoutedBlueprints((prev) =>
      prev.map((bp) => (bp.id === tempId ? { ...bp, ...patch } : bp))
    );
  };

  const toggleBlueprintAct = (tempId: string, actNum: number) => {
    setScoutedBlueprints((prev) =>
      prev.map((bp) => {
        if (bp.id !== tempId) return bp;
        const exists = bp.actNumbers.includes(actNum);
        const next = exists
          ? bp.actNumbers.filter((n) => n !== actNum)
          : [...bp.actNumbers, actNum].sort((a, b) => a - b);
        return { ...bp, actNumbers: next.length > 0 ? next : [actNum] };
      })
    );
  };

  const toggleBlueprintCast = (tempId: string, charId: string) => {
    setScoutedBlueprints((prev) =>
      prev.map((bp) => {
        if (bp.id !== tempId) return bp;
        const exists = bp.linkedCastIds.includes(charId);
        const next = exists
          ? bp.linkedCastIds.filter((id) => id !== charId)
          : [...bp.linkedCastIds, charId];
        return { ...bp, linkedCastIds: next };
      })
    );
  };

  const handleConfirmForgeBlueprints = async () => {
    const selected = scoutedBlueprints.filter((bp) => bp.selected);
    if (selected.length === 0) return;
    if (dirty) await handleSave();
    await onForgePropsBatch(selected, batchGenAiImgs);
    setScoutedBlueprints([]);
  };

  const togglePropActOnExisting = (propId: string, actNum: number) => {
    setPropsList((prev) =>
      prev.map((p) => {
        if (p.id !== propId) return p;
        const curr = p.actNumbers || [];
        const next = curr.includes(actNum)
          ? curr.filter((n) => n !== actNum)
          : [...curr, actNum].sort((a, b) => a - b);
        return { ...p, actNumbers: next };
      })
    );
    setDirty(true);
  };

  const fieldInput =
    'w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2.5 py-1.5 text-xs text-[#161618] placeholder:text-[#8E8E93] focus:outline-none focus:bg-white focus:border-[#F58216]';

  const selectedBlueprintCount = scoutedBlueprints.filter((b) => b.selected).length;

  const scriptHaystack = useMemo(() => {
    const parts = [
      project.title,
      project.config.topicPrompt || '',
      project.config.channelName || '',
      script?.hookLine || '',
      script?.logline || '',
      ...(script?.acts || []).map((a) => `${a.title} ${a.beatSummary} ${a.narrationText}`),
    ];
    return parts.join(' ').toLowerCase();
  }, [project.title, project.config.topicPrompt, project.config.channelName, script]);

  const scoreVaultRelevance = (asset: VaultMediaAsset): number => {
    const stopWords = new Set(['with', 'from', 'that', 'this', 'into', 'over', 'your', 'their', 'character', 'prop', 'main', 'lead', 'side', 'style']);
    const tokens = `${asset.name} ${asset.roleOrCategory} ${asset.accentProp || ''} ${asset.visualSignature}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !stopWords.has(w));
    const uniqueTokens = Array.from(new Set(tokens));
    let score = 0;
    for (const tok of uniqueTokens) {
      if (scriptHaystack.includes(tok)) score += 2;
    }
    if (
      currentChannelName &&
      asset.channelName.toLowerCase() === currentChannelName.toLowerCase() &&
      asset.category === 'main-lead'
    ) {
      score += 3;
    }
    return score;
  };

  const renderVaultDrawer = () => {
    const scored = vaultAssets
      .filter((asset) => {
        if (vaultCategoryFilter !== 'all' && asset.category !== vaultCategoryFilter) return false;
        if (vaultChannelFilter === 'this-channel') {
          return asset.channelName.toLowerCase() === currentChannelName.toLowerCase();
        }
        if (vaultChannelFilter !== 'all') {
          return asset.channelName === vaultChannelFilter;
        }
        return true;
      })
      .map((asset) => ({ asset, relevance: scoreVaultRelevance(asset) }))
      .sort((a, b) => b.relevance - a.relevance);

    const relevantCount = scored.filter((item) => item.relevance >= 2).length;
    const filtered = vaultRelevantOnly
      ? scored.filter((item) => item.relevance >= 2)
      : scored;

    return (
      <div className="bg-[#FAF9F6] border border-[#D8D4C9] rounded-2xl p-3.5 space-y-3 shadow-[0_2px_10px_rgba(20,20,22,0.05)]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-[#141416] flex items-center gap-1.5">
              <Archive className="w-3.5 h-3.5 text-[#1D4E4B]" />
              My Cast &amp; Prop Vault ({vaultAssets.length} saved · WebP)
            </div>
            <div className="text-[10px] text-[#6E6E73]">
              New episodes start clean. Pull any saved lead or prop into this episode in 1 click ($0).
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowVaultDrawer(null)}
            className="p-1 rounded-lg text-[#86868B] hover:text-[#161618] hover:bg-black/5"
            aria-label="Close Vault"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Channel Filter Pills + Smart Script Relevance Toggle */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setVaultRelevantOnly((v) => !v)}
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border inline-flex items-center gap-1 transition-colors ${
              vaultRelevantOnly
                ? 'bg-[#F58216] border-[#F58216] text-[#161618]'
                : 'bg-[#FFF7ED] border-[#FDBA74] text-[#B45309] hover:bg-[#FFEDD5]'
            }`}
          >
            <Sparkles className="w-2.5 h-2.5" />
            Relevant to Script ({relevantCount})
          </button>
          <button
            type="button"
            onClick={() => setVaultChannelFilter('this-channel')}
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors ${
              vaultChannelFilter === 'this-channel'
                ? 'bg-[#1D4E4B] border-[#1D4E4B] text-white'
                : 'bg-white border-[#DDD9D0] text-[#54534E] hover:border-[#1D4E4B]'
            }`}
          >
            This Channel{currentChannelName ? `: ${currentChannelName}` : ''}
          </button>
          <button
            type="button"
            onClick={() => setVaultChannelFilter('all')}
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors ${
              vaultChannelFilter === 'all'
                ? 'bg-[#18181B] border-[#18181B] text-white'
                : 'bg-white border-[#DDD9D0] text-[#54534E] hover:border-[#18181B]'
            }`}
          >
            All Channels ({vaultAssets.length})
          </button>
          {vaultChannels
            .filter((ch) => ch.toLowerCase() !== currentChannelName.toLowerCase())
            .slice(0, 4)
            .map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setVaultChannelFilter(ch)}
                className={`px-2 py-0.5 rounded-full text-[10px] font-medium border transition-colors ${
                  vaultChannelFilter === ch
                    ? 'bg-[#18181B] border-[#18181B] text-white'
                    : 'bg-white border-[#DDD9D0] text-[#54534E] hover:border-[#18181B]'
                }`}
              >
                {ch}
              </button>
            ))}
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'main-lead', label: 'Main Leads' },
              { id: 'side-lead', label: 'Side Leads' },
              { id: 'prop', label: 'Props' },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setVaultCategoryFilter(cat.id)}
              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors ${
                vaultCategoryFilter === cat.id
                  ? 'bg-[#FFF7ED] text-[#B45309] border border-[#F58216]/60'
                  : 'bg-white text-[#6E6E73] border border-[#E5E5EA] hover:text-[#161618]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Visual Grid */}
        {filtered.length === 0 ? (
          <div className="bg-white border border-dashed border-[#DCDCE2] rounded-xl p-4 text-center text-[11px] text-[#6E6E73]">
            {vaultAssets.length === 0
              ? 'Your Vault is empty yet. Every generated or uploaded Main Lead, Side Lead, and Prop is automatically compressed to WebP and saved here for future episodes.'
              : vaultRelevantOnly
                ? 'No saved Vault items closely match this new script — great cue to generate fresh ones, or turn off "Relevant to Script" to browse all saved assets.'
                : 'No saved assets match this Channel / Category filter. Try switching to "All Channels".'}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[320px] overflow-y-auto pr-1">
            {filtered.map(({ asset, relevance }) => {
              const busy = importingVaultId === asset.id;
              const isScriptMatch = relevance >= 2;
              const catStyle =
                asset.category === 'main-lead'
                  ? 'bg-[#FFF7ED] text-[#B45309] border-[#FDBA74]/70'
                  : asset.category === 'prop'
                    ? 'bg-[#F0FAF7] text-[#1D4E4B] border-[#BDE4D8]'
                    : 'bg-[#F4F4F5] text-[#3F3F46] border-[#D4D4D8]';
              const catLabel =
                asset.category === 'main-lead'
                  ? 'Main Lead'
                  : asset.category === 'prop'
                    ? 'Prop'
                    : 'Side Lead';
              return (
                <div
                  key={asset.id}
                  className={`bg-white border rounded-xl p-2 flex items-start gap-2.5 transition-colors ${
                    isScriptMatch
                      ? 'border-[#F58216]/65 shadow-[0_1px_6px_rgba(245,130,22,0.08)]'
                      : 'border-[#E5E5EA] hover:border-[#F58216]/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewLightbox({
                        src: asset.imageUrl,
                        title: asset.name,
                        subtitle: `${catLabel} · ${asset.channelName} · ${asset.styleLabel}`,
                      })
                    }
                    className="w-14 h-14 rounded-lg overflow-hidden border border-[#E5E5EA] bg-[#F7F7F9] shrink-0 relative group"
                    title="Click to enlarge"
                  >
                    <img
                      src={asset.imageUrl}
                      alt={asset.name}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute inset-0 bg-black/0 group-hover:bg-black/25 flex items-center justify-center transition-colors">
                      <ZoomIn className="w-3.5 h-3.5 text-white opacity-0 group-hover:opacity-100" />
                    </span>
                  </button>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-1">
                      <div className="text-[11px] font-bold text-[#161618] truncate">
                        {asset.name}
                      </div>
                      {onDeleteVaultAsset && (
                        <button
                          type="button"
                          onClick={() => onDeleteVaultAsset(asset.id)}
                          className="text-[#A1A1AA] hover:text-[#DC2626] shrink-0"
                          title="Remove from Vault"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      {isScriptMatch && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-[#FEF3C7] text-[#B45309] border border-[#F58216]/40">
                          Matches Script
                        </span>
                      )}
                      <span className={`px-1.5 py-0.2 rounded text-[9px] font-semibold border ${catStyle}`}>
                        {catLabel}
                      </span>
                      <span className="text-[9px] text-[#6E6E73] truncate max-w-[100px]">
                        {asset.channelName}
                      </span>
                    </div>

                    <div className="text-[9px] text-[#86868B] truncate">{asset.styleLabel}</div>

                    {onImportVaultAsset && (
                      <button
                        type="button"
                        disabled={Boolean(importingVaultId)}
                        onClick={() =>
                          onImportVaultAsset(asset.id, {
                            asMainLead: asset.category === 'main-lead',
                            actNumbers: actNumbersAvailable,
                          })
                        }
                        className="w-full mt-1 py-1 px-2 rounded-md bg-[#18181B] hover:bg-[#2E2E33] disabled:opacity-45 text-white text-[10px] font-semibold inline-flex items-center justify-center gap-1"
                      >
                        <Plus className="w-3 h-3 text-[#F58216]" />
                        {busy ? 'Adding...' : 'Use in Episode ($0)'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-7 space-y-6">
      {/* Hidden file inputs for per-card BYO uploads */}
      <input
        ref={cardCharUploadRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const f = e.target.files?.[0];
          const target = uploadTargetId;
          if (f && target) {
            readImageFile(f, async (dataUrl) => {
              if (dirty) await handleSave();
              await onUploadCharacterImage(target, dataUrl);
            });
          }
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={cardPropUploadRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const f = e.target.files?.[0];
          const target = uploadTargetId;
          if (f && target) {
            readImageFile(f, async (dataUrl) => {
              if (dirty) await handleSave();
              await onUploadPropImage(target, dataUrl);
            });
          }
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E5E5EA]">
        <div>
          <h2 className="text-lg font-bold text-[#161618]">
            Script, Character Cast &amp; Smart Side Prop Studio
          </h2>
          <p className="text-xs text-[#6E6E73] mt-0.5">
            Direct acts with inline AI rewrites, forge 2D/2.5D/3D characters with full AI portraits or BYO uploads, and scout Act-connected side props automatically from your story.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={generating}
            onClick={onGenerateScript}
            className="px-3.5 py-2 rounded-lg bg-white border border-[#DCDCE2] hover:border-[#C7C7D1] disabled:opacity-50 text-xs font-medium text-[#161618] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
            {generating ? 'Directing Script...' : script ? 'Regenerate Script & Cast' : 'Generate Script & Cast'}
          </button>

          <button
            type="button"
            disabled={saving || !dirty}
            onClick={handleSave}
            className="px-3.5 py-2 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] disabled:opacity-40 text-xs font-medium text-[#18181B] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>

          {script && (
            <button
              type="button"
              onClick={async () => {
                if (dirty) await handleSave();
                onAdvanceToStoryboard();
              }}
              className="px-4 py-2 rounded-lg bg-[#F58216] hover:bg-[#E4730D] text-[#161618] font-semibold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              Next: Storyboard &amp; Art
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left 7 cols: Script Hook & Acts */}
        <div className="xl:col-span-7 space-y-5">
          {!script ? (
            <div className="bg-white border border-[#E5E5EA] rounded-2xl py-16 px-6 text-center space-y-3">
              <div className="text-sm font-semibold text-[#161618]">No Script Generated Yet</div>
              <p className="text-xs text-[#6E6E73] max-w-md mx-auto">
                Tip: Forge your custom 2D/2.5D/3D main character on the right first, or click below to generate your {project.config.targetDurationSec}s script and cast right now.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  disabled={generating}
                  onClick={onGenerateScript}
                  className="px-5 py-2.5 rounded-lg bg-[#F58216] hover:bg-[#E4730D] disabled:opacity-50 text-[#161618] font-semibold text-xs transition-colors"
                >
                  {generating ? 'Generating Script & Cast...' : 'Generate Script & Cast Bible'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* 3-Second Hook Box */}
              <div className="bg-white border border-[#E5E5EA] rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-sm font-bold text-[#161618]">3-Second Opening Hook &amp; Logline</h3>
                    <AiIdeaButton
                      loading={suggestingKey === 'hook'}
                      label="New Hook Idea"
                      title="Generate a fresher 3-second hook, visual contradiction, and logline based on your script"
                      canRevert={Boolean(prevHookSnapshot)}
                      onRevert={handleRevertHook}
                      onClick={handleSuggestHook}
                    />
                  </div>
                  <div className="text-xs font-mono tabular-nums text-[#6E6E73]">
                    {script.estimatedWordCount} words · est. {formatTimecode(script.estimatedDurationSec)}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#D96B0B] block">Spoken Hook Line</label>
                  <textarea
                    rows={2}
                    value={script.hookLine}
                    onChange={(e) => {
                      setScript({ ...script, hookLine: e.target.value });
                      setDirty(true);
                    }}
                    className={`w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-3 py-2 text-sm text-[#161618] focus:outline-none focus:bg-white focus:border-[#F58216] transition-all ${syncRing('hook')}`}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[#52525B] block">Visual Hook Contradiction</label>
                    <input
                      type="text"
                      value={script.hookVisualNote}
                      onChange={(e) => {
                        setScript({ ...script, hookVisualNote: e.target.value });
                        setDirty(true);
                      }}
                      className={`${fieldInput} transition-all ${syncRing('hook')}`}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[#52525B] block">Episode Logline</label>
                    <input
                      type="text"
                      value={script.logline}
                      onChange={(e) => {
                        setScript({ ...script, logline: e.target.value });
                        setDirty(true);
                      }}
                      className={`${fieldInput} transition-all ${syncRing('hook')}`}
                    />
                  </div>
                </div>

                {(script.openingImage ||
                  (script.escalatingConsequences && script.escalatingConsequences.length > 0) ||
                  script.endingPayoff) && (
                  <div className="pt-3 border-t border-[#ECECF0] space-y-2.5 bg-[#FAFAFC] -mx-1 px-3 py-3 rounded-xl border">
                    <div className="text-[11px] font-bold text-[#161618] uppercase tracking-wider">
                      Director Concept Package (Title · Promise · Escalation · Payoff)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {script.openingImage && (
                        <div className="space-y-0.5">
                          <div className="text-[10px] font-semibold text-[#D96B0B]">Opening Frame (0–3s)</div>
                          <div className="text-[#27272A] leading-snug">{script.openingImage}</div>
                        </div>
                      )}
                      {script.endingPayoff && (
                        <div className="space-y-0.5">
                          <div className="text-[10px] font-semibold text-[#15803D]">Ending Payoff</div>
                          <div className="text-[#27272A] leading-snug">{script.endingPayoff}</div>
                        </div>
                      )}
                    </div>
                    {script.escalatingConsequences && script.escalatingConsequences.length > 0 && (
                      <div className="space-y-1 pt-1">
                        <div className="text-[10px] font-semibold text-[#52525B]">
                          Escalating Story Turns
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {script.escalatingConsequences.map((turn, i) => (
                            <span
                              key={i}
                              className="px-2 py-0.5 rounded-md bg-white border border-[#E2E2E7] text-[11px] text-[#27272A]"
                            >
                              <strong className="text-[#D96B0B] mr-1">{i + 1}.</strong>
                              {turn}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Narrative Acts */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#161618]">Act Breakdown &amp; Narration</h3>
                  <button
                    type="button"
                    onClick={addAct}
                    className="text-xs font-semibold text-[#D96B0B] hover:text-[#B45309] inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Act
                  </button>
                </div>

                {script.acts.map((act, idx) => {
                  const actProps = propsList.filter((p) => (p.actNumbers || []).includes(act.actNumber));
                  return (
                    <div
                      key={idx}
                      className="bg-white border border-[#E5E5EA] rounded-2xl p-5 space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 flex-1 min-w-[180px]">
                          <span className="font-mono text-xs font-semibold text-[#D96B0B] tabular-nums shrink-0">
                            Act {act.actNumber}
                          </span>
                          <input
                            type="text"
                            value={act.title}
                            onChange={(e) => updateAct(idx, { title: e.target.value })}
                            className="bg-transparent border-b border-transparent hover:border-[#DCDCE2] focus:border-[#F58216] text-sm font-bold text-[#161618] focus:outline-none flex-1"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <AiIdeaButton
                            loading={suggestingKey === `act-${idx}`}
                            label="AI Rewrite Act"
                            title="Re-run this act with AI while keeping the hook and other acts in mind"
                            canRevert={Boolean(prevActSnapshots[idx])}
                            onRevert={() => handleRevertAct(idx)}
                            onClick={() => handleSuggestAct(idx)}
                          />
                          <span className="font-mono text-xs text-[#86868B] tabular-nums">
                            ~{act.estimatedSec}s
                          </span>
                          {script.acts.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeAct(idx)}
                              className="p-1 text-[#8E8E93] hover:text-[#DC2626]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <input
                        type="text"
                        value={act.beatSummary}
                        onChange={(e) => updateAct(idx, { beatSummary: e.target.value })}
                        placeholder="Beat summary..."
                        className={`w-full bg-[#F7F7F9] border border-[#E5E5EA] rounded-lg px-2.5 py-1.5 text-xs text-[#52525B] transition-all ${syncRing(`act-${idx}`)}`}
                      />

                      <textarea
                        rows={3}
                        value={act.narrationText}
                        onChange={(e) => updateAct(idx, { narrationText: e.target.value })}
                        placeholder="Spoken voiceover narration for this act..."
                        className={`w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-3 py-2 text-sm text-[#161618] leading-relaxed focus:outline-none focus:bg-white focus:border-[#F58216] transition-all ${syncRing(`act-${idx}`)}`}
                      />

                      {actProps.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-[#6E6E73]">
                          <Package className="w-3 h-3 text-[#E57A17]" />
                          <span className="font-medium text-[#52525B]">Linked Props:</span>
                          {actProps.map((p) => (
                            <span
                              key={p.id}
                              className="px-2 py-0.5 rounded-md bg-[#FFF7ED] border border-[#F58216]/35 text-[#B45309] font-medium"
                            >
                              {p.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Right 5 cols: Vector Storycraft 50 Library OR Raster Character/Prop Forge */}
        <div className="xl:col-span-5 space-y-4">
          {vectorMode ? (
            <div className="bg-white border border-[#CBE2DD] rounded-2xl p-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <VectorLibraryBrowser
                characters={characters}
                customAssets={project.customVectorAssets || []}
                episodeAssetPlan={project.vectorEpisodeAssets}
                scoutingAssets={scoutingVectorAssets}
                creatingCustomAsset={creatingCustomVectorAsset}
                onAssignRigToCharacter={(charId, rigAssetId) => {
                  const nextChars = characters.map((c) =>
                    c.id === charId ? { ...c, vectorRigAssetId: rigAssetId } : c
                  );
                  setCharacters(nextChars);
                  setDirty(true);
                }}
                onToggleEpisodeAsset={(assetId) => {
                  if (onToggleEpisodeVectorAsset) {
                    void onToggleEpisodeVectorAsset(assetId);
                  }
                }}
                onScoutEpisodeAssets={onScoutVectorAssets}
                onGenerateCustomAsset={async (payload) => {
                  if (onGenerateCustomVectorAsset) {
                    await onGenerateCustomVectorAsset(payload);
                  }
                }}
              />
            </div>
          ) : (
            <>
              {project.config.productionMode === 'timeline-scroll-strip' ? (
                <div className="p-3 rounded-xl bg-[#FFFBF5] border border-[#F58216]/45 space-y-1">
                  <div className="text-xs font-bold text-[#9A3412] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#E57A17]" />
                    Single Main Lead Anchor (Timeline Side-Scroll Mode)
                  </div>
                  <p className="text-[11px] text-[#7C2D12]/85 leading-snug">
                    No separate Side Props needed! Every Day panel in the Storyboard automatically chains this Lead + Day 1 + Prior Day so props, weather &amp; surroundings evolve natively inside each scene image.
                  </p>
                </div>
              ) : (
                /* Segmented Switcher */
                <div className="flex items-center justify-between gap-2 bg-[#EFEFF3] border border-[#E5E5EA] p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setAssetTab('characters')}
                    className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      assetTab === 'characters'
                        ? 'bg-white text-[#161618] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                        : 'text-[#6E6E73] hover:text-[#161618]'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 text-[#E57A17]" />
                    Main &amp; Cast ({characters.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssetTab('props')}
                    className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      assetTab === 'props'
                        ? 'bg-white text-[#161618] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                        : 'text-[#6E6E73] hover:text-[#161618]'
                    }`}
                  >
                    <Package className="w-3.5 h-3.5 text-[#E57A17]" />
                    Side Props ({propsList.length})
                  </button>
                </div>
              )}

          {/* CHARACTERS TAB */}
          {(assetTab === 'characters' || project.config.productionMode === 'timeline-scroll-strip') && (
            <div className="space-y-3">
              {/* Active Main Lead Continuity Notice */}
              <div className="bg-white border border-[#E5E5EA] rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="text-[11px] text-[#52525B] leading-snug">
                  <span className="font-semibold text-[#161618]">Active Main Lead(s) for Storyboard: </span>
                  {effectiveMainCast.length > 0 ? (
                    <span className="text-[#D96B0B] font-semibold">
                      {effectiveMainCast.map((c) => c.name).join(', ')}
                    </span>
                  ) : (
                    <span>None yet — forge or generate cast below.</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onRenderAllCharacterPortraits &&
                    characters.some(
                      (c) =>
                        !c.avatarImageUrl &&
                        (c.artStyle || project.config.characterArtStyle) !== 'classic-stickman'
                    ) && (
                      <button
                        type="button"
                        disabled={Boolean(generatingCharImgId)}
                        onClick={async () => {
                          if (dirty) await handleSave();
                          await onRenderAllCharacterPortraits();
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#F58216]/55 disabled:opacity-45 text-[#B45309] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Wand2 className={`w-3.5 h-3.5 ${generatingCharImgId ? 'animate-spin' : ''}`} />
                        {generatingCharImgId ? 'Rendering Cast...' : 'Render All Portraits'}
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => toggleVaultDrawer('characters')}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      showVaultDrawer === 'characters'
                        ? 'bg-[#1D4E4B] border-[#1D4E4B] text-white'
                        : 'bg-[#F0FAF7] hover:bg-[#E1F4EE] border-[#BDE4D8] text-[#1D4E4B]'
                    }`}
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Vault ({vaultAssets.filter((a) => a.category !== 'prop').length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCharForge((v) => !v)}
                    className="px-3 py-1.5 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {showCharForge ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    {showCharForge ? 'Close' : 'Create Character'}
                  </button>
                </div>
              </div>

              {showVaultDrawer === 'characters' && renderVaultDrawer()}

              {/* Character Forge Form */}
              {showCharForge && (
                <form
                  onSubmit={handleForgeCharacter}
                  className="bg-white border border-[#F58216]/60 rounded-2xl p-4 space-y-3 shadow-[0_2px_10px_rgba(245,130,22,0.08)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#161618] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#E57A17]" />
                      Character Forge (Matches Lead Style or Custom Mix)
                    </div>
                    {onSuggestCastAsset && (
                      <button
                        type="button"
                        disabled={suggestingCastAsset === 'character'}
                        onClick={() => handleSuggestStoryCastOrProp('character')}
                        className="px-2.5 py-1 rounded-lg bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#F58216]/50 disabled:opacity-50 text-[#B45309] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Sparkles
                          className={`w-3 h-3 ${suggestingCastAsset === 'character' ? 'animate-spin' : ''}`}
                        />
                        {suggestingCastAsset === 'character'
                          ? 'Reading Story...'
                          : 'AI Suggest from Story'}
                      </button>
                    )}
                  </div>

                  {charStoryHint && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-[#FFF7ED] border border-[#FDBA74]/60 text-[11px] text-[#9A3412] leading-snug">
                      <strong>Story fit:</strong> {charStoryHint}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={charName}
                      onChange={(e) => setCharName(e.target.value)}
                      placeholder="Character name (optional)"
                      className={fieldInput}
                    />
                    <input
                      type="text"
                      value={charRole}
                      onChange={(e) => setCharRole(e.target.value)}
                      placeholder="Role (e.g. Supporting Witness)"
                      className={fieldInput}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <PresetPreviewSelect
                      value={charStyleRef}
                      options={assetStyleOptions}
                      onChange={setCharStyleRef}
                      size="compact"
                      ariaLabel="Character Style Reference"
                    />

                    <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#F7F7F9] border border-[#E2E2E7] text-xs text-[#27272A] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={charIsMain}
                        onChange={(e) => setCharIsMain(e.target.checked)}
                        className="accent-[#F58216]"
                      />
                      Active Main Lead
                    </label>
                  </div>

                  <textarea
                    rows={2}
                    value={charPrompt}
                    onChange={(e) => setCharPrompt(e.target.value)}
                    placeholder="Pre-define character (e.g., '3D Pixar-style cartoon host in matte terracotta hoodie, round glasses, expressive eyebrows, holding iced coffee')..."
                    className={fieldInput}
                  />

                  <label className="flex items-center gap-2 text-[11px] text-[#27272A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={charGenAiImg}
                      onChange={(e) => setCharGenAiImg(e.target.checked)}
                      className="accent-[#F58216]"
                    />
                    Render full AI 2D/3D portrait (Nano Banana) for multimodal scene consistency
                  </label>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <input
                      ref={charFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) readImageFile(f, setCharRefUrl);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => charFileRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg bg-[#F4F4F7] border border-[#DCDCE2] hover:border-[#F58216] text-[11px] font-medium text-[#18181B] inline-flex items-center gap-1.5"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-[#E57A17]" />
                        {charRefUrl ? 'Change Reference' : 'Upload Reference'}
                      </button>
                      {charRefUrl && (
                        <div className="flex items-center gap-1.5">
                          <img
                            src={charRefUrl}
                            alt="Reference preview"
                            className="w-7 h-7 rounded object-cover border border-[#DCDCE2]"
                          />
                          <button
                            type="button"
                            onClick={() => setCharRefUrl(undefined)}
                            className="text-[11px] text-[#86868B] hover:text-[#DC2626]"
                          >
                            Clear
                          </button>
                        </div>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={creatingCharacter || (!charPrompt.trim() && !charRefUrl)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#F58216] hover:bg-[#E4730D] disabled:opacity-45 text-[#161618] font-semibold text-xs whitespace-nowrap"
                    >
                      {creatingCharacter ? 'Forging...' : 'Forge Character'}
                    </button>
                  </div>
                </form>
              )}

              {/* Character Cards */}
              {characters.length === 0 ? (
                <div className="bg-white border border-[#E5E5EA] rounded-2xl p-6 text-center text-xs text-[#86868B]">
                  No characters yet. Click <strong>Create Character</strong> to design a 2D/2.5D/3D cartoon or stickman lead from a prompt or reference image.
                </div>
              ) : (
                <div className="space-y-3">
                  {characters.map((char, idx) => {
                    const busyImg = generatingCharImgId === char.id;
                    const promptOpen = expandedPromptId === `char:${char.id}`;
                    const displaySrc = char.avatarImageUrl || (char.svgAvatar ? svgToDataUrl(char.svgAvatar) : '');
                    return (
                      <div
                        key={char.id}
                        className={`bg-white border rounded-2xl p-4 space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.02)] ${
                          char.isMainCharacter ? 'border-[#F58216]/55' : 'border-[#E5E5EA]'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            disabled={!displaySrc}
                            onClick={() => {
                              if (!displaySrc) return;
                              setPreviewLightbox({
                                src: displaySrc,
                                title: char.name,
                                subtitle: char.role,
                                description: char.visualSignature,
                                badge: char.avatarImageUrl
                                  ? 'AI Character Portrait'
                                  : isStyleFocused
                                    ? `${activeVisualStyle.code} · ${activeVisualStyle.name}`
                                    : getCharacterArtStyleById(char.artStyle || project.config.characterArtStyle).label,
                              });
                            }}
                            title={displaySrc ? `Click to view ${char.name} full size` : 'No preview yet'}
                            className={`group relative w-20 h-20 rounded-xl overflow-hidden bg-[#18181B] border border-[#E2E2E7] shrink-0 text-left ${
                              displaySrc ? 'cursor-zoom-in hover:border-[#F58216] transition-colors' : ''
                            }`}
                          >
                            {displaySrc ? (
                              <>
                                <img
                                  src={displaySrc}
                                  alt={`${char.name} portrait`}
                                  referrerPolicy="no-referrer"
                                  className={`w-full h-full ${char.avatarImageUrl ? 'object-cover' : 'object-contain'} group-hover:scale-105 transition-transform duration-200`}
                                />
                                <span className="absolute inset-0 bg-black/0 group-hover:bg-black/35 transition-colors flex items-center justify-center">
                                  <span className="opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded-full bg-black/75 text-white shadow">
                                    <ZoomIn className="w-3.5 h-3.5" />
                                  </span>
                                </span>
                              </>
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[10px] text-[#86868B]">
                                Avatar
                              </div>
                            )}
                            <span
                              className={`absolute top-1 left-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold ${
                                char.avatarImageUrl
                                  ? 'bg-[#15803D]/90 text-white'
                                  : 'bg-black/75 text-[#FDE68A]'
                              }`}
                            >
                              {char.avatarImageUrl
                                ? 'REF IMG'
                                : (char.artStyle || project.config.characterArtStyle) === 'classic-stickman'
                                  ? 'SVG'
                                  : 'SKETCH'}
                            </span>
                            {char.referenceImageUrl && !char.avatarImageUrl && (
                              <img
                                src={char.referenceImageUrl}
                                alt="Uploaded ref"
                                title="Generated from uploaded reference image"
                                className="w-6 h-6 rounded-md object-cover border border-white absolute bottom-1 right-1 shadow"
                              />
                            )}
                          </button>
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <input
                                type="text"
                                value={char.name}
                                onChange={(e) => {
                                  setCharacters((prev) =>
                                    prev.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c))
                                  );
                                  setDirty(true);
                                }}
                                className="w-full bg-transparent text-sm font-bold text-[#161618] focus:outline-none border-b border-transparent focus:border-[#F58216]"
                              />
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  title={
                                    char.isMainCharacter
                                      ? 'Active Main Lead — sent to Storyboard & Smart Prop Scout'
                                      : 'Click to set as Active Main Lead'
                                  }
                                  onClick={() => {
                                    setCharacters((prev) =>
                                      prev.map((c, i) =>
                                        i === idx ? { ...c, isMainCharacter: !c.isMainCharacter } : c
                                      )
                                    );
                                    setDirty(true);
                                  }}
                                  className={`px-2 py-1 rounded-md text-[10px] font-semibold inline-flex items-center gap-1 transition-colors ${
                                    char.isMainCharacter
                                      ? 'text-[#B45309] bg-[#FFF7ED] border border-[#F58216]/50'
                                      : 'text-[#6E6E73] bg-[#F4F4F7] hover:text-[#161618]'
                                  }`}
                                >
                                  <Star
                                    className="w-3 h-3"
                                    fill={char.isMainCharacter ? 'currentColor' : 'none'}
                                  />
                                  {char.isMainCharacter ? 'Main Lead' : 'Set Lead'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCharacters((prev) => prev.filter((_, i) => i !== idx));
                                    setDirty(true);
                                  }}
                                  title="Remove character"
                                  className="p-1 text-[#A1A1AA] hover:text-[#DC2626]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-medium text-[#D96B0B]">
                                {char.role}
                              </span>
                              {isStyleFocused ? (
                                <span
                                  className="px-2 py-0.5 rounded-md bg-[#FFF7ED] border border-[#FDBA74]/70 text-[10px] font-semibold text-[#9A3412]"
                                  title="Style-Focused Mode: Character renders natively in the active Visual Style with zero cross-contamination"
                                >
                                  Native: {activeVisualStyle.code} · {activeVisualStyle.name}
                                </span>
                              ) : (
                                <div className="w-[175px]">
                                  <PresetPreviewSelect
                                    value={char.artStyle || project.config.characterArtStyle}
                                    options={characterStyleOptions}
                                    size="xs"
                                    ariaLabel={`${char.name} art style`}
                                    onChange={(nextStyle) => {
                                      const preset = getCharacterArtStyleById(nextStyle);
                                      setCharacters((prev) =>
                                        prev.map((c, i) =>
                                          i === idx
                                            ? {
                                                ...c,
                                                artStyle: nextStyle,
                                                imagePrompt: `${preset.promptSnippet}, ${c.name} (${c.role}), ${c.visualSignature}, signature prop: ${c.accentProp}, ${CHARACTER_TURNAROUND_FRAMING}, no text`,
                                              }
                                            : c
                                        )
                                      );
                                      setDirty(true);
                                    }}
                                  />
                                </div>
                              )}
                            </div>

                            <div className="text-[11px] text-[#6E6E73] leading-snug">
                              Signature Prop: {char.accentProp}
                            </div>
                          </div>
                        </div>

                        {!char.avatarImageUrl &&
                          (isStyleFocused ||
                            (char.artStyle || project.config.characterArtStyle) !== 'classic-stickman') && (
                            <div className="text-[10px] text-[#9A3412] bg-[#FFF7ED] border border-[#F58216]/30 rounded-lg px-2.5 py-1.5">
                              Vector sketch placeholder — click <strong>Gen AI Portrait</strong> to render a full{' '}
                              <strong>
                                {isStyleFocused
                                  ? `${activeVisualStyle.code} · ${activeVisualStyle.name}`
                                  : getCharacterArtStyleById(char.artStyle || project.config.characterArtStyle).label}
                              </strong>{' '}
                              turnaround sheet, or <strong>Upload Own Art</strong> to auto-sync via Vision AI.
                            </div>
                          )}

                        <textarea
                          rows={2}
                          value={char.visualSignature}
                          onChange={(e) => {
                            setCharacters((prev) =>
                              prev.map((c, i) =>
                                i === idx ? { ...c, visualSignature: e.target.value } : c
                              )
                            );
                            setDirty(true);
                          }}
                          className="w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2.5 py-1.5 text-xs text-[#27272A]"
                        />

                        {/* Portrait Generation, BYO Upload & External Prompt Actions */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#F0F0F4]">
                          <div className="w-[175px]">
                            <PresetPreviewSelect
                              value={cardStyleRefs[`char:${char.id}`] || 'match-main-lead'}
                              options={assetStyleOptions}
                              size="xs"
                              ariaLabel={`Regenerate style for ${char.name}`}
                              onChange={(nextRef) =>
                                setCardStyleRefs((prev) => ({
                                  ...prev,
                                  [`char:${char.id}`]: nextRef,
                                }))
                              }
                            />
                          </div>
                          <button
                            type="button"
                            disabled={busyImg}
                            onClick={async () => {
                              if (dirty) await handleSave();
                              await onGenerateCharacterImage(
                                char.id,
                                undefined,
                                cardStyleRefs[`char:${char.id}`] || 'match-main-lead'
                              );
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#F58216]/50 disabled:opacity-45 text-[11px] font-semibold text-[#B45309] inline-flex items-center gap-1"
                          >
                            <Wand2 className={`w-3 h-3 ${busyImg ? 'animate-spin' : ''}`} />
                            {busyImg ? 'Working...' : char.avatarImageUrl ? 'Regen AI Portrait' : 'Gen AI Portrait'}
                          </button>

                          <button
                            type="button"
                            disabled={busyImg}
                            onClick={() => {
                              setUploadTargetId(char.id);
                              cardCharUploadRef.current?.click();
                            }}
                            title="Upload your own character artwork — Vision AI automatically reads it and updates character traits for Prop Scout & Storyboard"
                            className="px-2.5 py-1.5 rounded-lg bg-[#F4F4F7] hover:bg-[#EAEAEF] border border-[#DCDCE2] disabled:opacity-45 text-[11px] font-medium text-[#18181B] inline-flex items-center gap-1"
                          >
                            <Upload className="w-3 h-3" />
                            {busyImg ? 'Syncing Art...' : 'Upload Own Art'}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPromptId(promptOpen ? null : `char:${char.id}`)
                            }
                            className="px-2 py-1.5 rounded-lg text-[11px] font-medium text-[#6E6E73] hover:text-[#161618] inline-flex items-center gap-1 ml-auto"
                          >
                            <Copy className="w-3 h-3" />
                            {promptOpen ? 'Hide Prompt' : 'External Prompt'}
                          </button>
                        </div>

                        {promptOpen && (
                          <div className="space-y-1.5 pt-1">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-semibold text-[#52525B]">
                                Standalone Character Prompt (AI / Midjourney / Flux)
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  copyText(
                                    `char:${char.id}`,
                                    char.imagePrompt || `${char.name}, ${char.visualSignature}`
                                  )
                                }
                                className="text-[10px] font-semibold text-[#D96B0B] hover:text-[#B45309] inline-flex items-center gap-1"
                              >
                                {copiedId === `char:${char.id}` ? (
                                  <>
                                    <Check className="w-3 h-3 text-[#15803D]" /> Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" /> Copy Prompt
                                  </>
                                )}
                              </button>
                            </div>
                            <textarea
                              rows={2}
                              value={char.imagePrompt || ''}
                              onChange={(e) => {
                                setCharacters((prev) =>
                                  prev.map((c, i) =>
                                    i === idx ? { ...c, imagePrompt: e.target.value } : c
                                  )
                                );
                                setDirty(true);
                              }}
                              placeholder="Standalone image prompt for this character..."
                              className="w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-[#3F3F46]"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* SIDE PROPS TAB — AGENTIC SMART PROP SCOUT + ACT-LINKED LIBRARY */}
          {assetTab === 'props' && project.config.productionMode !== 'timeline-scroll-strip' && (
            <div className="space-y-3">
              {/* Agentic Smart Prop Scout Card */}
              <div className="bg-white border border-[#E5E5EA] rounded-2xl p-4 space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[#161618] flex items-center gap-1.5">
                      <Compass className="w-3.5 h-3.5 text-[#E57A17]" />
                      Agentic Smart Prop Scout
                    </div>
                    <p className="text-[11px] text-[#6E6E73] mt-0.5 leading-snug">
                      Reads your <strong>{script?.acts?.length || 0} Script Acts</strong>,{' '}
                      <strong>{project.scenes.length} Storyboard shots</strong>, and{' '}
                      <strong>{effectiveMainCast.map((c) => c.name).join(', ') || 'Main Cast'}</strong>{' '}
                      to suggest story-grounded side props you can customize before forging.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={scoutingProps || (!script && project.scenes.length === 0)}
                    onClick={handleRunSmartPropScout}
                    className="flex-1 py-2 px-3 rounded-lg bg-[#F58216] hover:bg-[#E4730D] disabled:opacity-45 text-[#161618] font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Sparkles className={`w-3.5 h-3.5 ${scoutingProps ? 'animate-spin' : ''}`} />
                    {scoutingProps ? 'Scouting Story Acts & Cast...' : 'Scout Props from Script & Cast'}
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleVaultDrawer('props')}
                    className={`px-2.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      showVaultDrawer === 'props'
                        ? 'bg-[#1D4E4B] border-[#1D4E4B] text-white'
                        : 'bg-[#F0FAF7] hover:bg-[#E1F4EE] border-[#BDE4D8] text-[#1D4E4B]'
                    }`}
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Vault ({vaultAssets.filter((a) => a.category === 'prop').length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowPropForge((v) => !v)}
                    className="px-3 py-2 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] text-[#18181B] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    {showPropForge ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    {showPropForge ? 'Close' : 'Custom Prop'}
                  </button>
                </div>
              </div>

              {showVaultDrawer === 'props' && renderVaultDrawer()}

              {/* Staged Agentic Prop Blueprints Queue (Customize before Forging!) */}
              {scoutedBlueprints.length > 0 && (
                <div className="bg-[#FFFBF5] border border-[#F58216]/60 rounded-2xl p-4 space-y-3 shadow-[0_2px_12px_rgba(245,130,22,0.08)]">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[#161618]">
                        Proposed Prop Blueprints ({selectedBlueprintCount}/{scoutedBlueprints.length} selected)
                      </div>
                      <div className="text-[11px] text-[#6E6E73]">
                        Customize Act assignments, linked cast, art style, or prompt before forging.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setScoutedBlueprints([])}
                      className="text-[11px] text-[#86868B] hover:text-[#DC2626]"
                    >
                      Dismiss
                    </button>
                  </div>

                  <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
                    {scoutedBlueprints.map((bp) => {
                      const promptOpen = expandedPromptId === `bp:${bp.id}`;
                      return (
                        <div
                          key={bp.id}
                          className={`bg-white border rounded-xl p-3 space-y-2.5 transition-opacity ${
                            bp.selected ? 'border-[#E5E5EA]' : 'border-[#ECECF0] opacity-55'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            <input
                              type="checkbox"
                              checked={bp.selected}
                              onChange={(e) =>
                                updateBlueprint(bp.id, { selected: e.target.checked })
                              }
                              className="accent-[#F58216] mt-1"
                            />
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="grid grid-cols-2 gap-1.5">
                                <input
                                  type="text"
                                  value={bp.name}
                                  onChange={(e) =>
                                    updateBlueprint(bp.id, { name: e.target.value })
                                  }
                                  className="bg-[#F7F7F9] border border-[#E2E2E7] rounded-md px-2 py-1 text-xs font-bold text-[#161618]"
                                />
                                <PresetPreviewSelect
                                  value={bp.styleReference || 'match-main-lead'}
                                  options={assetStyleOptions}
                                  size="xs"
                                  ariaLabel={`${bp.name} style reference`}
                                  onChange={(nextRef) =>
                                    updateBlueprint(bp.id, {
                                      styleReference: nextRef,
                                      ...(nextRef !== 'match-main-lead' && !nextRef.startsWith('style:')
                                        ? { artStyle: nextRef as CharacterArtStyle }
                                        : {}),
                                    })
                                  }
                                />
                              </div>

                              <div className="text-[11px] text-[#B45309] bg-[#FFF7ED] rounded-md px-2 py-1 leading-snug">
                                <strong>Story link:</strong> {bp.sceneRelevance}
                              </div>

                              <textarea
                                rows={2}
                                value={bp.description}
                                onChange={(e) =>
                                  updateBlueprint(bp.id, { description: e.target.value })
                                }
                                className="w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-md px-2 py-1 text-[11px] text-[#27272A]"
                              />

                              {/* Act Number Assignment Buttons */}
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[10px] font-semibold text-[#6E6E73] mr-1">
                                  Acts:
                                </span>
                                {actNumbersAvailable.map((n) => {
                                  const on = bp.actNumbers.includes(n);
                                  return (
                                    <button
                                      key={n}
                                      type="button"
                                      onClick={() => toggleBlueprintAct(bp.id, n)}
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold border transition-colors ${
                                        on
                                          ? 'bg-[#18181B] border-[#18181B] text-white'
                                          : 'bg-[#F7F7F9] border-[#DCDCE2] text-[#6E6E73]'
                                      }`}
                                    >
                                      Act {n}
                                    </button>
                                  );
                                })}
                              </div>

                              {/* Linked Cast Assignment */}
                              {characters.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="text-[10px] font-semibold text-[#6E6E73] mr-1">
                                    Cast:
                                  </span>
                                  {characters.map((c) => {
                                    const on = bp.linkedCastIds.includes(c.id);
                                    return (
                                      <button
                                        key={c.id}
                                        type="button"
                                        onClick={() => toggleBlueprintCast(bp.id, c.id)}
                                        className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors ${
                                          on
                                            ? 'bg-[#FFF7ED] border-[#F58216] text-[#B45309] font-semibold'
                                            : 'bg-[#F7F7F9] border-[#DCDCE2] text-[#6E6E73]'
                                        }`}
                                      >
                                        {c.name}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}

                              <div className="flex items-center justify-between pt-0.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedPromptId(promptOpen ? null : `bp:${bp.id}`)
                                  }
                                  className="text-[10px] font-medium text-[#6E6E73] hover:text-[#161618]"
                                >
                                  {promptOpen ? 'Hide Image Prompt' : 'Edit / Copy Image Prompt'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => copyText(`bp:${bp.id}`, bp.imagePrompt)}
                                  className="text-[10px] font-semibold text-[#D96B0B] inline-flex items-center gap-1"
                                >
                                  {copiedId === `bp:${bp.id}` ? (
                                    <>
                                      <Check className="w-3 h-3 text-[#15803D]" /> Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" /> Copy Prompt
                                    </>
                                  )}
                                </button>
                              </div>

                              {promptOpen && (
                                <textarea
                                  rows={2}
                                  value={bp.imagePrompt}
                                  onChange={(e) =>
                                    updateBlueprint(bp.id, { imagePrompt: e.target.value })
                                  }
                                  className="w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-md px-2 py-1 text-[10px] font-mono text-[#3F3F46]"
                                />
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-2 border-t border-[#F58216]/25 space-y-2.5">
                    <label className="flex items-center gap-2 text-[11px] text-[#27272A] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={batchGenAiImgs}
                        onChange={(e) => setBatchGenAiImgs(e.target.checked)}
                        className="accent-[#F58216]"
                      />
                      Generate full AI 2D/3D prop images (Nano Banana) &amp; auto-bind to matching Act shots
                    </label>
                    <button
                      type="button"
                      disabled={forgingPropsBatch || selectedBlueprintCount === 0}
                      onClick={handleConfirmForgeBlueprints}
                      className="w-full py-2 px-3 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] disabled:opacity-45 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5"
                    >
                      <Wand2 className={`w-3.5 h-3.5 ${forgingPropsBatch ? 'animate-spin' : ''}`} />
                      {forgingPropsBatch
                        ? forgePropsProgress
                          ? `Forging ${forgePropsProgress.current}/${forgePropsProgress.total}: ${forgePropsProgress.propName}...`
                          : 'Forging & Binding Props...'
                        : `Forge ${selectedBlueprintCount} Selected Prop${selectedBlueprintCount === 1 ? '' : 's'} & Bind to Acts`}
                    </button>
                  </div>
                </div>
              )}

              {/* Manual Prop Forge Form */}
              {showPropForge && (
                <form
                  onSubmit={handleForgeProp}
                  className="bg-white border border-[#F58216]/60 rounded-2xl p-4 space-y-3 shadow-[0_2px_10px_rgba(245,130,22,0.08)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#161618] flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5 text-[#E57A17]" />
                      Custom Side Prop Forge
                    </div>
                    {onSuggestCastAsset && (
                      <button
                        type="button"
                        disabled={suggestingCastAsset === 'prop'}
                        onClick={() => handleSuggestStoryCastOrProp('prop')}
                        className="px-2.5 py-1 rounded-lg bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#F58216]/50 disabled:opacity-50 text-[#B45309] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Sparkles
                          className={`w-3 h-3 ${suggestingCastAsset === 'prop' ? 'animate-spin' : ''}`}
                        />
                        {suggestingCastAsset === 'prop'
                          ? 'Reading Story...'
                          : 'AI Suggest from Story'}
                      </button>
                    )}
                  </div>

                  {propStoryHint && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-[#FFF7ED] border border-[#FDBA74]/60 text-[11px] text-[#9A3412] leading-snug">
                      <strong>Story fit:</strong> {propStoryHint}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={propName}
                      onChange={(e) => setPropName(e.target.value)}
                      placeholder="Prop name (e.g. Retro Alarm Clock)"
                      className={fieldInput}
                    />
                    <select
                      value={propCategory}
                      onChange={(e) => setPropCategory(e.target.value)}
                      className={fieldInput}
                    >
                      <option value="Handheld Prop">Handheld Prop</option>
                      <option value="Desk / Room Object">Desk / Room Object</option>
                      <option value="Visual Metaphor Icon">Visual Metaphor Icon</option>
                      <option value="Sign / Screen / UI">Sign / Screen / UI</option>
                      <option value="Vehicle / Creature">Vehicle / Creature</option>
                    </select>
                  </div>

                  <PresetPreviewSelect
                    value={propStyleRef}
                    options={assetStyleOptions}
                    size="compact"
                    ariaLabel="Prop Style Reference"
                    onChange={setPropStyleRef}
                  />

                  {/* Act assignment for manual prop */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-[#52525B]">Assign Acts:</span>
                    {actNumbersAvailable.map((n) => {
                      const on = propActs.includes(n);
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            setPropActs((prev) =>
                              prev.includes(n)
                                ? prev.filter((x) => x !== n)
                                : [...prev, n].sort((a, b) => a - b)
                            )
                          }
                          className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold border ${
                            on
                              ? 'bg-[#18181B] border-[#18181B] text-white'
                              : 'bg-[#F7F7F9] border-[#DCDCE2] text-[#6E6E73]'
                          }`}
                        >
                          Act {n}
                        </button>
                      );
                    })}
                  </div>

                  {/* Cast assignment for manual prop */}
                  {characters.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-[#52525B]">Linked Cast:</span>
                      {characters.map((c) => {
                        const on = propCastIds.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              setPropCastIds((prev) =>
                                prev.includes(c.id)
                                  ? prev.filter((id) => id !== c.id)
                                  : [...prev, c.id]
                              )
                            }
                            className={`px-2 py-0.5 rounded-md text-[10px] font-medium border ${
                              on
                                ? 'bg-[#FFF7ED] border-[#F58216] text-[#B45309] font-semibold'
                                : 'bg-[#F7F7F9] border-[#DCDCE2] text-[#6E6E73]'
                            }`}
                          >
                            {c.name}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <textarea
                    rows={2}
                    value={propPrompt}
                    onChange={(e) => setPropPrompt(e.target.value)}
                    placeholder="Describe the side prop (e.g., '3D glowing holographic battery meter stuck at 1% with comic sparks')..."
                    className={fieldInput}
                  />

                  <label className="flex items-center gap-2 text-[11px] text-[#27272A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={propGenAiImg}
                      onChange={(e) => setPropGenAiImg(e.target.checked)}
                      className="accent-[#F58216]"
                    />
                    Generate full AI 2D/3D prop image (Nano Banana)
                  </label>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <input
                      ref={propFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) readImageFile(f, setPropRefUrl);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => propFileRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg bg-[#F4F4F7] border border-[#DCDCE2] hover:border-[#F58216] text-[11px] font-medium text-[#18181B] inline-flex items-center gap-1.5"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-[#E57A17]" />
                        {propRefUrl ? 'Change Image' : 'Upload Ref'}
                      </button>
                      {propRefUrl && (
                        <img
                          src={propRefUrl}
                          alt="Prop ref"
                          className="w-7 h-7 rounded object-cover border border-[#DCDCE2]"
                        />
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={creatingProp || (!propPrompt.trim() && !propRefUrl)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#F58216] hover:bg-[#E4730D] disabled:opacity-45 text-[#161618] font-semibold text-xs whitespace-nowrap"
                    >
                      {creatingProp ? 'Forging...' : 'Forge Prop Asset'}
                    </button>
                  </div>
                </form>
              )}

              {/* Forged Props Library */}
              {propsList.length === 0 ? (
                <div className="bg-white border border-[#E5E5EA] rounded-2xl p-6 text-center text-xs text-[#86868B]">
                  No side props yet. Click <strong>Scout Props from Script &amp; Cast</strong> above to auto-discover relevant props per Act, or create a custom one.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {propsList.map((prop) => {
                    const busyProp = generatingPropImgId === prop.id;
                    const promptOpen = expandedPromptId === `prop:${prop.id}`;
                    const imgSrc = prop.imageUrl || svgToDataUrl(prop.svgCode);
                    const castNames = (prop.linkedCastIds || [])
                      .map((id) => characters.find((c) => c.id === id)?.name)
                      .filter(Boolean);
                    return (
                      <div
                        key={prop.id}
                        className="bg-white border border-[#E5E5EA] rounded-2xl p-3.5 space-y-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewLightbox({
                                src: imgSrc,
                                title: prop.name,
                                subtitle: prop.category,
                                description: prop.description,
                                badge: prop.imageUrl ? 'AI Prop Image' : 'SVG Prop Preview',
                              })
                            }
                            title={`Click to view ${prop.name} full size`}
                            className="group relative w-16 h-16 rounded-xl overflow-hidden bg-[#18181B] border border-[#E2E2E7] hover:border-[#F58216] shrink-0 cursor-zoom-in transition-colors"
                          >
                            <img
                              src={imgSrc}
                              alt={prop.name}
                              referrerPolicy="no-referrer"
                              className={`w-full h-full ${prop.imageUrl ? 'object-cover' : 'object-contain'} group-hover:scale-105 transition-transform duration-200`}
                            />
                            <span className="absolute inset-0 bg-black/0 group-hover:bg-black/35 transition-colors flex items-center justify-center">
                              <span className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded-full bg-black/75 text-white shadow">
                                <ZoomIn className="w-3 h-3" />
                              </span>
                            </span>
                            <span className="absolute top-0.5 left-0.5 px-1 py-0.5 rounded text-[8px] font-mono font-semibold bg-black/70 text-white">
                              {prop.imageUrl ? 'IMG' : 'SVG'}
                            </span>
                          </button>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-xs font-bold text-[#161618] truncate">
                                {prop.name}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setPropsList((prev) => prev.filter((p) => p.id !== prop.id));
                                  setDirty(true);
                                }}
                                title="Delete prop"
                                className="p-1 text-[#A1A1AA] hover:text-[#DC2626]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#D96B0B]">
                              <span>
                                {prop.category} ·{' '}
                                {CHARACTER_ART_STYLES.find((s) => s.id === prop.artStyle)?.label ||
                                  prop.artStyle}
                              </span>
                              {prop.storyRole && (
                                <span className="px-1.5 py-0.2 rounded bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412] text-[9px] font-mono uppercase font-bold">
                                  {prop.storyRole.replace(/-/g, ' ')}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#6E6E73] leading-snug">
                              {prop.description}
                            </p>
                            {prop.sceneRelevance && (
                              <p className="text-[10px] text-[#52525B] italic leading-snug">
                                Story role: {prop.sceneRelevance}
                              </p>
                            )}
                            {((prop.states && prop.states.length > 0) ||
                              prop.interactions ||
                              prop.continuityNote) && (
                              <div className="pt-1 space-y-1 text-[10px] text-[#52525B]">
                                {prop.states && prop.states.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span className="font-semibold text-[#6E6E73]">States:</span>
                                    {prop.states.map((st, idx) => (
                                      <span
                                        key={idx}
                                        className="px-1.5 py-0.2 rounded bg-[#F4F4F7] border border-[#E2E2E7] text-[#27272A] font-mono text-[9px]"
                                      >
                                        {st}
                                      </span>
                                    ))}
                                  </div>
                                )}
                                {prop.interactions && (
                                  <div className="leading-snug">
                                    <span className="font-semibold text-[#6E6E73]">Use:</span>{' '}
                                    {prop.interactions}
                                  </div>
                                )}
                                {prop.continuityNote && (
                                  <div className="leading-snug text-[#9A3412]">
                                    <span className="font-semibold">Continuity:</span>{' '}
                                    {prop.continuityNote}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Interactive Act Assignment & Linked Cast Strip */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#F0F0F4]">
                          <span className="text-[10px] font-semibold text-[#6E6E73]">Acts:</span>
                          {actNumbersAvailable.map((n) => {
                            const on = (prop.actNumbers || []).includes(n);
                            return (
                              <button
                                key={n}
                                type="button"
                                onClick={() => togglePropActOnExisting(prop.id, n)}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border transition-colors ${
                                  on
                                    ? 'bg-[#18181B] border-[#18181B] text-white'
                                    : 'bg-[#F7F7F9] border-[#E2E2E7] text-[#86868B] hover:border-[#C7C7D1]'
                                }`}
                              >
                                Act {n}
                              </button>
                            );
                          })}
                          {castNames.length > 0 && (
                            <span className="text-[10px] text-[#6E6E73] ml-auto">
                              Cast: <strong className="text-[#161618]">{castNames.join(', ')}</strong>
                            </span>
                          )}
                        </div>

                        {/* Prop AI Render / Upload / External Prompt Actions */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <div className="w-[175px]">
                            <PresetPreviewSelect
                              value={cardStyleRefs[`prop:${prop.id}`] || 'match-main-lead'}
                              options={assetStyleOptions}
                              size="xs"
                              ariaLabel={`Regenerate style for ${prop.name}`}
                              onChange={(nextRef) =>
                                setCardStyleRefs((prev) => ({
                                  ...prev,
                                  [`prop:${prop.id}`]: nextRef,
                                }))
                              }
                            />
                          </div>
                          <button
                            type="button"
                            disabled={busyProp}
                            onClick={async () => {
                              if (dirty) await handleSave();
                              await onGeneratePropImage(
                                prop.id,
                                undefined,
                                cardStyleRefs[`prop:${prop.id}`] || 'match-main-lead'
                              );
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#F58216]/50 disabled:opacity-45 text-[11px] font-semibold text-[#B45309] inline-flex items-center gap-1"
                          >
                            <Wand2 className={`w-3 h-3 ${busyProp ? 'animate-spin' : ''}`} />
                            {busyProp ? 'Rendering...' : prop.imageUrl ? 'Regen AI Image' : 'Gen AI Image'}
                          </button>

                          <button
                            type="button"
                            disabled={busyProp}
                            onClick={() => {
                              setUploadTargetId(prop.id);
                              cardPropUploadRef.current?.click();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#F4F4F7] hover:bg-[#EAEAEF] border border-[#DCDCE2] text-[11px] font-medium text-[#18181B] inline-flex items-center gap-1"
                          >
                            <Upload className="w-3 h-3" />
                            Upload Art
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPromptId(promptOpen ? null : `prop:${prop.id}`)
                            }
                            className="px-2 py-1 rounded-lg text-[11px] font-medium text-[#6E6E73] hover:text-[#161618] inline-flex items-center gap-1 ml-auto"
                          >
                            <Copy className="w-3 h-3" />
                            {promptOpen ? 'Hide Prompt' : 'Prompt'}
                          </button>
                        </div>

                        {promptOpen && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-semibold text-[#52525B]">
                                External / AI Prop Prompt
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  copyText(
                                    `prop:${prop.id}`,
                                    prop.imagePrompt || `${prop.name}: ${prop.description}`
                                  )
                                }
                                className="text-[10px] font-semibold text-[#D96B0B] inline-flex items-center gap-1"
                              >
                                {copiedId === `prop:${prop.id}` ? (
                                  <>
                                    <Check className="w-3 h-3 text-[#15803D]" /> Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" /> Copy
                                  </>
                                )}
                              </button>
                            </div>
                            <textarea
                              rows={2}
                              value={prop.imagePrompt || ''}
                              onChange={(e) => {
                                setPropsList((prev) =>
                                  prev.map((p) =>
                                    p.id === prop.id ? { ...p, imagePrompt: e.target.value } : p
                                  )
                                );
                                setDirty(true);
                              }}
                              className="w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2 py-1 text-[10px] font-mono text-[#3F3F46]"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
            </>
          )}
        </div>
      </div>

      {/* Full-Size Character & Prop Preview Lightbox Modal */}
      {previewLightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${previewLightbox.title} full preview`}
          onClick={() => setPreviewLightbox(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl w-full bg-[#18181B] border border-white/15 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 bg-black/40">
              <div className="min-w-0 flex items-center gap-2">
                <h3 className="text-sm font-bold text-white truncate">
                  {previewLightbox.title}
                </h3>
                {previewLightbox.subtitle && (
                  <span className="text-xs text-[#FDBA74] font-medium truncate">
                    · {previewLightbox.subtitle}
                  </span>
                )}
                {previewLightbox.badge && (
                  <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-mono text-white/85 shrink-0">
                    {previewLightbox.badge}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewLightbox(null)}
                aria-label="Close preview"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 flex items-center justify-center p-4 bg-[#111114] overflow-auto">
              <img
                src={previewLightbox.src}
                alt={previewLightbox.title}
                referrerPolicy="no-referrer"
                className="max-h-[68vh] max-w-full w-auto h-auto object-contain rounded-xl shadow-lg"
              />
            </div>

            {previewLightbox.description && (
              <div className="px-4 py-3 border-t border-white/10 bg-black/40 text-xs text-white/80 leading-relaxed max-h-28 overflow-y-auto">
                {previewLightbox.description}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

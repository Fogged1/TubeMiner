import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shapes,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  CharacterProfile,
  CustomVectorAsset,
  ProjectConfig,
  StoryScene,
  VectorAssetCategory,
  VectorAssetManifestEntry,
  VectorAssetPackId,
  VectorCastPlacement,
  VectorEpisodeAssetPlan,
  VectorExpression,
  VectorGraphicPlacement,
  VectorPropPlacement,
  VectorSceneChoreography,
} from '../shared/types.ts';
import {
  STORYCRAFT_ASSETS,
  STORYCRAFT_RECIPES,
  VECTOR_EXPRESSIONS,
  buildDefaultVectorChoreography,
  buildFallbackVectorSvg,
  getRecipesForAsset,
  getVectorAssetById,
  getVectorAssetPreviewUrl,
  getVectorAssetsByCategory,
  getVectorGraphicsAndEffects,
} from '../shared/vectorLibrary.ts';
import { studioApi, svgToDataUrl } from '../lib/api.ts';
import { areRealVectorAssetsDetected } from '../lib/vectorMotionRuntime.ts';
import { PresetPreviewSelect, type PresetPreviewOption } from './PresetPreviewSelect.tsx';
import { VectorAssetLivePreview, VectorSceneStage } from './VectorSceneStage.tsx';

const CLEAN_PAPER_MINI = svgToDataUrl(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64"><rect width="96" height="64" fill="#F6EEDB"/><rect x="4" y="4" width="88" height="56" rx="6" fill="none" stroke="#263735" stroke-width="2" stroke-dasharray="4 3" opacity="0.35"/></svg>`
);

const FAMILY_BADGE_LABELS: Record<string, string> = {
  'storycraft-editorial': 'Editorial',
  'block-avatar': 'Block',
  stickman: 'Stick',
  'everyday-cartoon': 'Cartoon',
  'surreal-mascot': 'Mascot',
  'reaction-effect': 'FX',
};

function formatAssetBadge(asset: VectorAssetManifestEntry): string {
  if (asset.family && FAMILY_BADGE_LABELS[asset.family]) {
    return FAMILY_BADGE_LABELS[asset.family];
  }
  if (asset.category === 'characters') return 'Rig';
  if (asset.category === 'environments') return '16:9';
  if (asset.category === 'effects') return 'FX';
  return 'SVG';
}

function buildAssetPreviewOptions(
  category: VectorAssetCategory | 'graphics-and-effects',
  customAssets: CustomVectorAsset[] = [],
  includeNoneOption?: { label: string; subtitle: string }
): PresetPreviewOption<string>[] {
  const options: PresetPreviewOption<string>[] = [];
  if (includeNoneOption) {
    options.push({
      value: '',
      label: includeNoneOption.label,
      badge: 'Clean',
      subtitle: includeNoneOption.subtitle,
      group: 'Backdrop',
      miniImage: CLEAN_PAPER_MINI,
      cardImage: CLEAN_PAPER_MINI,
    });
  }
  const builtIn =
    category === 'graphics-and-effects'
      ? getVectorGraphicsAndEffects()
      : getVectorAssetsByCategory(category);
  const vol1 = builtIn.filter((a) => (a.pack || 'storycraft-50') === 'storycraft-50');
  const vol2 = builtIn.filter((a) => a.pack === 'everyday-50');

  for (const a of [...vol1, ...vol2]) {
    const fallbackSvg = svgToDataUrl(buildFallbackVectorSvg(a));
    options.push({
      value: a.id,
      label: a.title,
      badge: formatAssetBadge(a),
      subtitle: a.description,
      group:
        a.pack === 'everyday-50'
          ? 'Vol 02 · Everyday & Meme 50'
          : 'Vol 01 · Storycraft 50',
      miniImage: getVectorAssetPreviewUrl(a, 'mini'),
      cardImage: getVectorAssetPreviewUrl(a, 'card'),
      fallbackImage: fallbackSvg,
    });
  }
  for (const c of customAssets.filter((x) =>
    category === 'graphics-and-effects'
      ? x.category === 'graphics' || x.category === 'effects'
      : x.category === category
  )) {
    const thumb = svgToDataUrl(c.svgCode);
    options.push({
      value: c.id,
      label: c.title,
      badge: 'Custom',
      subtitle: c.description,
      group: 'Custom Authored SVGs',
      miniImage: thumb,
      cardImage: thumb,
    });
  }
  return options;
}

const SVG_AUTHOR_MODELS = [
  { id: 'anthropic/claude-sonnet-5.5', label: 'Claude Sonnet 5.5 (Flagship SVG & Animation · Default)' },
  { id: 'openai/gpt-6.2-astra', label: 'GPT-6.2 Astra (Flagship Geometry & Detail)' },
  { id: 'google/gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro (Flagship Spatial SVG)' },
  { id: 'anthropic/claude-opus-5.5', label: 'Claude Opus 5.5 (Ultra-Detailed Craft)' },
  { id: 'openai/gpt-6-astra', label: 'GPT-6 Astra (Flagship Vector Rigging)' },
  { id: 'google/gemini-3-flash-preview', label: 'Gemini 3 Flash (Fast Modern SVG)' },
] as const;

const VECTOR_CATEGORY_PILLS: Array<{ id: VectorAssetCategory; label: string; size: string }> = [
  { id: 'characters', label: 'Character Rig', size: '512×768' },
  { id: 'props', label: 'Story Prop', size: '512×512' },
  { id: 'environments', label: '4-Layer World', size: '1600×900' },
  { id: 'graphics', label: 'Diagram', size: '512×512' },
  { id: 'effects', label: 'Comic FX', size: '512×512' },
];

/**
 * Interactive Episode Vector Kit + AI Asset Scout + 100-Asset Reusable SVG Library Browser
 * (Vol 01 Storycraft 50 + Vol 02 Everyday & Meme 50 + Account-Wide Generated Art)
 * used inside Script & Cast for Vector & Character Animation channels.
 */
export function VectorLibraryBrowser({
  characters,
  customAssets,
  episodeAssetPlan,
  scoutingAssets = false,
  creatingCustomAsset,
  onAssignRigToCharacter,
  onToggleEpisodeAsset,
  onScoutEpisodeAssets,
  onGenerateCustomAsset,
}: {
  characters: CharacterProfile[];
  customAssets: CustomVectorAsset[];
  episodeAssetPlan?: VectorEpisodeAssetPlan;
  scoutingAssets?: boolean;
  creatingCustomAsset: boolean;
  onAssignRigToCharacter: (charId: string, rigAssetId: string) => void;
  onToggleEpisodeAsset?: (assetId: string) => void;
  onScoutEpisodeAssets?: () => Promise<void>;
  onGenerateCustomAsset: (payload: {
    title?: string;
    category: VectorAssetCategory;
    prompt: string;
    suggestionId?: string;
    svgModel?: string;
    assignCharacterId?: string;
  }) => Promise<void>;
}) {
  const [packFilter, setPackFilter] = useState<'all' | VectorAssetPackId>('all');
  const [category, setCategory] = useState<VectorAssetCategory>('characters');
  const [search, setSearch] = useState('');
  const [userSavedAssets, setUserSavedAssets] = useState<CustomVectorAsset[]>([]);
  const [generatingSuggestionId, setGeneratingSuggestionId] = useState<string | null>(null);
  const [forgingCastId, setForgingCastId] = useState<string | null>(null);
  const [batchForgeProgress, setBatchForgeProgress] = useState<{
    current: number;
    total: number;
    title: string;
  } | null>(null);
  const [movingAssetId, setMovingAssetId] = useState<string | null>(null);

  // Default preview to the first actual bound episode cast member (NEVER a random unrelated character!)
  const firstCastRigId =
    characters.find((c) => Boolean(c.vectorRigAssetId))?.vectorRigAssetId ||
    'cha-01-narrator-teal';
  const [selectedAssetId, setSelectedAssetId] = useState<string>(firstCastRigId);
  const [activeRecipeId, setActiveRecipeId] = useState<string>('character-talk');
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customCategory, setCustomCategory] = useState<VectorAssetCategory>('characters');
  const [customSvgModel, setCustomSvgModel] = useState<string>('anthropic/claude-sonnet-5.5');
  const [assignCharId, setAssignCharId] = useState<string>('');
  const [customPrompt, setCustomPrompt] = useState('');

  // Load persistent account-wide generated vector assets so previously generated art is always available
  useEffect(() => {
    let active = true;
    studioApi
      .listUserVectorAssets()
      .then((res) => {
        if (active) setUserSavedAssets(res.assets || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [customAssets.length]);

  const mergedCustomAssets = useMemo(() => {
    const byId = new Map<string, CustomVectorAsset>();
    // Prefer userSavedAssets (latest category updates) while keeping project-local entries
    for (const a of customAssets) {
      if (a?.id) byId.set(a.id, a);
    }
    for (const a of userSavedAssets) {
      if (a?.id) byId.set(a.id, a);
    }
    return Array.from(byId.values());
  }, [customAssets, userSavedAssets]);

  const handleMoveCustomAssetCategory = async (assetId: string, nextCategory: VectorAssetCategory) => {
    setMovingAssetId(assetId);
    try {
      const res = await studioApi.updateUserVectorAsset(assetId, { category: nextCategory });
      setUserSavedAssets(res.assets || []);
      setCategory(nextCategory);
    } catch {
      // ignore quietly
    } finally {
      setMovingAssetId(null);
    }
  };

  // Keep preview synced to first bound episode cast member when characters load/change
  useEffect(() => {
    if (firstCastRigId && !characters.some((c) => c.vectorRigAssetId === selectedAssetId)) {
      const isCurrentlyCustom = mergedCustomAssets.some((a) => a.id === selectedAssetId);
      const isInEpisodeKit = episodeAssetPlan?.selectedAssetIds?.includes(selectedAssetId);
      if (!isCurrentlyCustom && !isInEpisodeKit) {
        setSelectedAssetId(firstCastRigId);
      }
    }
  }, [firstCastRigId]);

  const charRigOptions = useMemo(
    () => buildAssetPreviewOptions('characters', mergedCustomAssets),
    [mergedCustomAssets]
  );

  const selectedEpisodeIds = useMemo(
    () => new Set(episodeAssetPlan?.selectedAssetIds || []),
    [episodeAssetPlan?.selectedAssetIds]
  );

  const categoryCounts = useMemo(
    () => ({
      characters: getVectorAssetsByCategory('characters', packFilter).length,
      environments: getVectorAssetsByCategory('environments', packFilter).length,
      props: getVectorAssetsByCategory('props', packFilter).length,
      graphics: getVectorAssetsByCategory('graphics', packFilter).length,
      effects: getVectorAssetsByCategory('effects', packFilter).length,
    }),
    [packFilter]
  );

  useEffect(() => {
    if (categoryCounts[category] === 0) {
      if (category === 'effects' && categoryCounts.graphics > 0) setCategory('graphics');
      else if (category === 'graphics' && categoryCounts.effects > 0) setCategory('effects');
      else setCategory('characters');
    }
  }, [packFilter, category, categoryCounts]);

  const builtIn = useMemo(() => {
    const q = search.trim().toLowerCase();
    return getVectorAssetsByCategory(category, packFilter).filter(
      (a) =>
        !q ||
        a.title.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        (a.family || '').toLowerCase().includes(q)
    );
  }, [category, packFilter, search]);

  const customInCat = useMemo(
    () => mergedCustomAssets.filter((a) => a.category === category),
    [mergedCustomAssets, category]
  );

  const selectedEntry = useMemo(
    () => getVectorAssetById(selectedAssetId),
    [selectedAssetId]
  );

  const selectedCustomEntry = useMemo(
    () => mergedCustomAssets.find((a) => a.id === selectedAssetId),
    [mergedCustomAssets, selectedAssetId]
  );

  const availableRecipes = useMemo(
    () => (selectedEntry ? getRecipesForAsset(selectedEntry) : []),
    [selectedEntry]
  );

  useEffect(() => {
    if (availableRecipes.length > 0 && !availableRecipes.some((r) => r.id === activeRecipeId)) {
      setActiveRecipeId(availableRecipes[0].id);
    } else if (availableRecipes.length === 0) {
      setActiveRecipeId('');
    }
  }, [selectedAssetId, availableRecipes]);

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customPrompt.trim()) return;
    await onGenerateCustomAsset({
      title: customTitle.trim() || undefined,
      category: customCategory,
      prompt: customPrompt.trim(),
      svgModel: customSvgModel,
      ...(customCategory === 'characters' && assignCharId
        ? { assignCharacterId: assignCharId }
        : {}),
    });
    setCustomTitle('');
    setCustomPrompt('');
    setAssignCharId('');
    setShowCustomForm(false);
    setCategory(customCategory);
  };

  const handleGenerateSuggestion = async (s: {
    id: string;
    title: string;
    category: VectorAssetCategory;
    generationPrompt: string;
  }) => {
    setGeneratingSuggestionId(s.id);
    try {
      await onGenerateCustomAsset({
        title: s.title,
        category: s.category,
        prompt: s.generationPrompt,
        suggestionId: s.id,
        svgModel: customSvgModel,
      });
    } finally {
      setGeneratingSuggestionId(null);
    }
  };

  const pendingSuggestions = useMemo(
    () => (episodeAssetPlan?.suggestions || []).filter((s) => !s.generatedAssetId),
    [episodeAssetPlan?.suggestions]
  );

  const handleForgeAllMissingSuggestions = async () => {
    if (pendingSuggestions.length === 0 || batchForgeProgress) return;
    const queue = [...pendingSuggestions];
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      setBatchForgeProgress({ current: i + 1, total: queue.length, title: item.title });
      try {
        await handleGenerateSuggestion(item);
      } catch {
        // Continue forging remaining story assets if a single one errors
      }
    }
    setBatchForgeProgress(null);
  };

  const handleForgeCastCharacterSvg = async (ch: CharacterProfile) => {
    if (creatingCustomAsset || forgingCastId || batchForgeProgress) return;
    setForgingCastId(ch.id);
    try {
      const prompt = `Bespoke rigged 2D animated character "${ch.name}" (${ch.role}). Appearance: ${ch.visualSignature || ch.role}. Signature prop/detail: ${ch.accentProp || 'story-matched detail'}. Expressive face, clear silhouette, niche-matched colors & shading.`;
      await onGenerateCustomAsset({
        title: ch.name,
        category: 'characters',
        prompt,
        svgModel: customSvgModel,
        assignCharacterId: ch.id,
      });
    } finally {
      setForgingCastId(null);
    }
  };

  const realAssetsReady = areRealVectorAssetsDetected();

  return (
    <div className="space-y-4">
      {/* Header + AI Scout + Custom Builder */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-[#1D4E4B] inline-flex items-center gap-1.5">
            <Shapes className="w-3.5 h-3.5 text-[#357B78]" />
            Story-First Vector Cast &amp; Asset Studio
          </div>
          <p className="text-[11px] text-[#52525B]">
            Forge bespoke rigged characters, worlds &amp; props for this story — with smart library reuse when helpful.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {onScoutEpisodeAssets && (
            <button
              type="button"
              disabled={scoutingAssets}
              onClick={() => void onScoutEpisodeAssets()}
              className="px-2.5 py-1.5 rounded-lg bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#F58216]/45 text-[11px] font-semibold text-[#B45309] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className={`w-3 h-3 ${scoutingAssets ? 'animate-spin' : ''}`} />
              {scoutingAssets ? 'Scouting...' : 'AI Scout Kit'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCustomForm((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg bg-[#E6F4F1] hover:bg-[#D5ECE7] border border-[#9CD3CB] text-[11px] font-semibold text-[#1D4E4B] inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Generate SVG
          </button>
        </div>
      </div>

      {realAssetsReady === false && (
        <div className="px-3 py-2 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[11px] text-[#92400E] flex items-start gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#D97706]" />
          <span>
            Running on built-in contract placeholders for packs whose SVG files haven&apos;t been mounted yet.
          </span>
        </div>
      )}

      {/* Custom SVG Component Authoring Form */}
      {showCustomForm && (
        <form
          onSubmit={handleCreateCustom}
          className="p-3.5 rounded-xl bg-[#F4FAF8] border-2 border-[#357B78]/45 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#1D4E4B]">
              Generate New Reusable Vector SVG (Saved to My Account Library)
            </div>
            <select
              value={customSvgModel}
              onChange={(e) => setCustomSvgModel(e.target.value)}
              title="Flagship AI model used to craft the SVG vector geometry"
              className="bg-white border border-[#9CD3CB] rounded-lg px-2 py-1 text-[10px] font-semibold text-[#1D4E4B]"
            >
              {SVG_AUTHOR_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {/* Step 1: Unmistakable Asset Type Selection (Character vs Prop vs World vs Diagram vs FX) */}
          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase tracking-wide text-[#2D5552] block">
              1. What are you creating? (Character vs. Prop vs. World)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {VECTOR_CATEGORY_PILLS.map((cat) => {
                const active = customCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCustomCategory(cat.id)}
                    className={`px-2 py-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-[#357B78] border-[#266461] text-white shadow-2xs'
                        : 'bg-white border-[#C6DFDA] text-[#1D4E4B] hover:border-[#357B78]'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">{cat.label}</div>
                    <div className={`text-[9px] font-mono ${active ? 'text-white/80' : 'text-[#527471]'}`}>
                      {cat.size}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder={
                customCategory === 'characters'
                  ? 'Character name (e.g., Hungry Grizzly Bear, Clever Caveman)'
                  : customCategory === 'environments'
                    ? 'World name (e.g., Ancient Forest Clearing)'
                    : 'Prop name (e.g., Dripping Beehive, Stone Spear)'
              }
              className="bg-white border border-[#C6DFDA] rounded-lg px-2.5 py-1.5 text-xs text-[#161618]"
            />
            {customCategory === 'characters' && characters.length > 0 ? (
              <select
                value={assignCharId}
                onChange={(e) => setAssignCharId(e.target.value)}
                className="bg-white border border-[#C6DFDA] rounded-lg px-2.5 py-1.5 text-xs text-[#161618]"
              >
                <option value="">Save to Cast Library (assign manually)</option>
                {characters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    Auto-assign rig to: {ch.name}
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex items-center px-2.5 py-1.5 rounded-lg bg-white/75 border border-[#DCECE9] text-[10px] text-[#4B6B68]">
                {customCategory === 'characters'
                  ? 'Builds rigged head, eyes, 6 mouths, torso, arms & legs.'
                  : customCategory === 'environments'
                    ? 'Builds 4 parallax layers: sky, distant, midground, ground.'
                    : 'Builds detailed multi-part prop ready for bounce/glow FX.'}
              </div>
            )}
          </div>

          <textarea
            rows={2}
            required
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder={
              customCategory === 'characters'
                ? 'Describe appearance, outfit/fur, expression & signature details...'
                : 'Describe the artwork, colors, and its moving parts...'
            }
            className="w-full bg-white border border-[#C6DFDA] rounded-lg px-2.5 py-1.5 text-xs text-[#161618]"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCustomForm(false)}
              className="px-2.5 py-1 rounded-lg bg-white border border-[#D4D4DC] text-[11px] font-medium text-[#52525B]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingCustomAsset || !customPrompt.trim()}
              className="px-3 py-1.5 rounded-lg bg-[#357B78] hover:bg-[#2A6461] disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <Sparkles className={`w-3 h-3 ${creatingCustomAsset ? 'animate-spin' : ''}`} />
              {creatingCustomAsset
                ? 'Crafting SVG...'
                : `Generate ${VECTOR_CATEGORY_PILLS.find((c) => c.id === customCategory)?.label || 'SVG'}`}
            </button>
          </div>
        </form>
      )}

      {/* 1. Episode Cast -> Forge Bespoke Custom SVG or Pick Library Rig */}
      {characters.length > 0 && (
        <div className="p-3 rounded-xl bg-[#FAFAFC] border border-[#E5E5EA] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#27272A]">
              1. Episode Cast ({characters.length})
            </span>
            <span className="text-[10px] text-[#6E6E73]">Forge custom SVG or pick rig</span>
          </div>
          <div className="space-y-1.5">
            {characters.map((ch) => {
              const boundId = ch.vectorRigAssetId || 'cha-01-narrator-teal';
              const isCustomBound = boundId.startsWith('custom_');
              const isPreviewing = selectedAssetId === boundId;
              const isForgingThis = forgingCastId === ch.id;
              return (
                <div
                  key={ch.id}
                  onClick={() => setSelectedAssetId(boundId)}
                  className={`flex flex-col gap-2 p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    isPreviewing
                      ? 'bg-[#F0FAF7] border-[#357B78]'
                      : 'bg-white border-[#ECECF0] hover:border-[#B8D9D3]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-semibold text-[#161618] truncate">{ch.name}</span>
                        {isCustomBound ? (
                          <span className="px-1.5 py-0.5 rounded bg-[#E6F4F1] border border-[#9CD3CB] text-[#1D4E4B] text-[9px] font-bold">
                            Custom SVG
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-[#FFF7ED] border border-[#FDBA74] text-[#B45309] text-[9px] font-semibold">
                            Library Placeholder
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-[#6E6E73] truncate">{ch.role}</div>
                    </div>
                    <button
                      type="button"
                      disabled={creatingCustomAsset || Boolean(forgingCastId) || Boolean(batchForgeProgress)}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleForgeCastCharacterSvg(ch);
                      }}
                      className={`px-2 py-1 rounded-md text-[10px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50 ${
                        isCustomBound
                          ? 'bg-white border border-[#9CD3CB] text-[#1D4E4B] hover:bg-[#E6F4F1]'
                          : 'bg-[#E57A17] hover:bg-[#C86610] text-white'
                      }`}
                    >
                      <Sparkles className={`w-3 h-3 ${isForgingThis ? 'animate-spin' : ''}`} />
                      {isForgingThis ? 'Forging...' : isCustomBound ? 'Regen SVG' : 'Forge Custom SVG'}
                    </button>
                  </div>
                  <div
                    className="w-full"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <PresetPreviewSelect
                      size="xs"
                      value={boundId}
                      options={charRigOptions}
                      onChange={(rigId) => {
                        onAssignRigToCharacter(ch.id, rigId);
                        setSelectedAssetId(rigId);
                      }}
                      ariaLabel={`Select vector rig for ${ch.name}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. Story-Native Custom SVGs (Hero: Bespoke Characters, Worlds & Props for THIS Story!) */}
      {episodeAssetPlan?.suggestions && episodeAssetPlan.suggestions.length > 0 && (
        <div className="p-3 rounded-xl bg-[#FFFBF5] border border-[#F58216]/35 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold text-[#9A3412] inline-flex items-center gap-1">
                <Wand2 className="w-3 h-3 text-[#E57A17]" />
                2. Story-Native Custom SVGs ({episodeAssetPlan.suggestions.length})
              </div>
              <p className="text-[10px] text-[#7C2D12]/80">
                Bespoke characters, worlds &amp; props designed fresh for this story — saved &amp; tagged to this channel.
              </p>
            </div>
            {pendingSuggestions.length > 0 && (
              <button
                type="button"
                disabled={creatingCustomAsset || Boolean(batchForgeProgress) || Boolean(forgingCastId)}
                onClick={() => void handleForgeAllMissingSuggestions()}
                className="px-2.5 py-1.5 rounded-lg bg-[#E57A17] hover:bg-[#C86610] disabled:opacity-55 text-white text-[10px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer shadow-2xs"
              >
                <Sparkles className={`w-3 h-3 ${batchForgeProgress ? 'animate-spin' : ''}`} />
                {batchForgeProgress
                  ? `Forging ${batchForgeProgress.current}/${batchForgeProgress.total}: ${batchForgeProgress.title}`
                  : `Forge All Missing SVGs (${pendingSuggestions.length})`}
              </button>
            )}
          </div>
          <div className="space-y-1.5">
            {episodeAssetPlan.suggestions.map((sug) => {
              const done = Boolean(sug.generatedAssetId);
              const busy = generatingSuggestionId === sug.id;
              return (
                <div
                  key={sug.id}
                  className="p-2.5 rounded-lg bg-white border border-[#F3DEC4] flex items-start justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-[#161618]">{sug.title}</span>
                      <span className="px-1.5 py-0.5 rounded bg-[#FFF7ED] border border-[#FDBA74] text-[9px] font-mono font-semibold uppercase text-[#B45309]">
                        {sug.category}
                      </span>
                    </div>
                    <p className="text-[10px] text-[#52525B] mt-0.5 leading-snug">{sug.reason}</p>
                  </div>
                  {done ? (
                    <button
                      type="button"
                      onClick={() => sug.generatedAssetId && setSelectedAssetId(sug.generatedAssetId)}
                      className="px-2 py-1 rounded-md bg-[#E6F4F1] border border-[#9CD3CB] text-[#1D4E4B] text-[10px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      Added
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={creatingCustomAsset || busy || Boolean(batchForgeProgress) || Boolean(forgingCastId)}
                      onClick={() => void handleGenerateSuggestion(sug)}
                      className="px-2.5 py-1.5 rounded-md bg-[#357B78] hover:bg-[#2A6461] disabled:opacity-50 text-white text-[10px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Sparkles className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} />
                      {busy ? 'Generating...' : 'Generate'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. Smart-Matched Reusable Library Helpers (Optional Saved & Built-In Assets) */}
      <div className="p-3 rounded-xl bg-[#F4FAF8] border border-[#CBE2DD] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold text-[#1D4E4B]">
              3. Smart-Matched Reusable Helpers ({episodeAssetPlan?.selectedAssetIds?.length || 0} Active)
            </div>
            <p className="text-[10px] text-[#4B6B68]">
              Optional reusable FX, charts, props &amp; saved channel assets passed to the Storyboard Director.
            </p>
          </div>
        </div>
        {episodeAssetPlan?.selectedAssetIds && episodeAssetPlan.selectedAssetIds.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {episodeAssetPlan.selectedAssetIds.map((assetId) => {
              const built = getVectorAssetById(assetId);
              const custom = mergedCustomAssets.find((c) => c.id === assetId);
              const label = built?.title || custom?.title || assetId;
              const thumb = built
                ? getVectorAssetPreviewUrl(built, 'mini')
                : custom
                  ? svgToDataUrl(custom.svgCode)
                  : undefined;
              const active = selectedAssetId === assetId;
              return (
                <div
                  key={assetId}
                  className={`inline-flex items-center gap-1.5 pl-1 pr-1.5 py-1 rounded-lg border text-[11px] transition-colors ${
                    active
                      ? 'bg-white border-[#357B78] text-[#1D4E4B] font-semibold shadow-xs'
                      : 'bg-white/90 border-[#C6DFDA] text-[#27272A]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedAssetId(assetId)}
                    className="inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {thumb && (
                      <img
                        src={thumb}
                        alt=""
                        className="w-6 h-4 rounded object-cover border border-black/10 bg-[#F6EEDB]"
                      />
                    )}
                    <span className="max-w-[115px] truncate">{label}</span>
                  </button>
                  {onToggleEpisodeAsset && (
                    <button
                      type="button"
                      onClick={() => onToggleEpisodeAsset(assetId)}
                      title={`Remove ${label} from episode kit`}
                      className="text-[#8E8E93] hover:text-[#DC2626] p-0.5 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-[11px] text-[#4B6B68] bg-white/70 border border-dashed border-[#B8D9D3] rounded-lg px-3 py-2">
            Click <strong>AI Scout Kit</strong> above to scan your story for custom SVGs &amp; reusable helpers, or click <strong>+ Add</strong> on any card below.
          </div>
        )}
      </div>

      {/* Live Animated SVG Inspector (Synced to Active Selection) */}
      <div className="rounded-xl border border-[#D4E4E0] bg-[#F6EEDB]/60 p-3 space-y-2">
        <div className="h-40 rounded-lg bg-[#F6EEDB] border border-[#263735]/10 overflow-hidden flex items-center justify-center p-2">
          <VectorAssetLivePreview
            assetId={selectedAssetId}
            recipeId={activeRecipeId || undefined}
            customAssets={mergedCustomAssets}
            playing={true}
            fps={30}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-[#161618] flex items-center gap-1.5">
              <span className="truncate">
                {selectedEntry?.title || selectedCustomEntry?.title || selectedAssetId}
              </span>
              {selectedEntry ? (
                <span className="px-1.5 py-0.5 rounded bg-[#E6F4F1] text-[#1D4E4B] font-mono text-[9px] font-semibold shrink-0">
                  {selectedEntry.pack === 'everyday-50' ? 'Vol 02' : 'Vol 01'}
                </span>
              ) : (
                <span className="px-1.5 py-0.5 rounded bg-[#263735] text-[#EBA94D] font-mono text-[9px] font-semibold shrink-0">
                  {selectedCustomEntry?.channelName
                    ? `My Art · ${selectedCustomEntry.channelName}`
                    : 'My Art'}
                </span>
              )}
            </div>
            <div className="text-[10px] text-[#52525B] line-clamp-2">
              {selectedEntry?.description || selectedCustomEntry?.description}
            </div>
          </div>
          {availableRecipes.length > 0 && (
            <select
              value={activeRecipeId}
              onChange={(e) => setActiveRecipeId(e.target.value)}
              className="bg-white border border-[#C6DFDA] rounded-lg px-2 py-1 text-[11px] font-mono text-[#1D4E4B]"
            >
              {availableRecipes.map((r) => (
                <option key={r.id} value={r.id}>
                  ▶ {r.id}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Browse & Add From 100-Asset Library + My Generated Art */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-[#27272A]">
            Browse &amp; Add From Library (100 + {mergedCustomAssets.length} My Art)
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 bg-[#E8F1EF] rounded-lg">
          {(
            [
              ['all', 'All Packs (100)'],
              ['storycraft-50', 'Storycraft 50'],
              ['everyday-50', 'Everyday & Meme 50'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setPackFilter(id)}
              className={`py-1 text-[10px] font-semibold rounded-md transition-colors cursor-pointer ${
                packFilter === id
                  ? 'bg-[#357B78] text-white shadow-xs'
                  : 'text-[#2D5552] hover:text-[#161618]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-5 gap-1 p-1 bg-[#EFEFF3] rounded-lg">
          {(
            [
              ['characters', `Cast (${categoryCounts.characters})`],
              ['environments', `Worlds (${categoryCounts.environments})`],
              ['props', `Props (${categoryCounts.props})`],
              ['graphics', `Charts (${categoryCounts.graphics})`],
              ['effects', `FX (${categoryCounts.effects})`],
            ] as const
          ).map(([id, label]) => {
            const disabled = categoryCounts[id] === 0 && customInCat.length === 0;
            return (
              <button
                key={id}
                type="button"
                disabled={disabled}
                onClick={() => setCategory(id)}
                className={`py-1.5 text-[10px] font-semibold rounded-md transition-colors ${
                  category === id
                    ? 'bg-white text-[#161618] shadow-xs'
                    : disabled
                      ? 'text-[#B4B4BC] cursor-not-allowed'
                      : 'text-[#6E6E73] hover:text-[#161618] cursor-pointer'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#8E8E93] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${category} (name, ID, or family)...`}
            className="w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#161618]"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-0.5">
          {customInCat.map((item) => {
            const active = selectedAssetId === item.id;
            const inKit = selectedEpisodeIds.has(item.id);
            return (
              <div
                key={item.id}
                onClick={() => setSelectedAssetId(item.id)}
                className={`group text-left rounded-xl border overflow-hidden transition-all flex flex-col cursor-pointer ${
                  active
                    ? 'bg-[#E6F4F1] border-[#357B78] ring-1 ring-[#357B78]/30'
                    : 'bg-white border-[#E5E5EA] hover:border-[#9CD3CB]'
                }`}
              >
                <div className="relative aspect-[352/208] w-full bg-[#F6EEDB] overflow-hidden border-b border-black/5 flex items-center justify-center p-1.5">
                  <img
                    src={svgToDataUrl(item.svgCode)}
                    alt={item.title}
                    className="w-full h-full object-contain"
                  />
                  <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#263735]/85 text-[#EBA94D] text-[9px] font-mono font-semibold">
                    My Art
                  </span>
                  {onToggleEpisodeAsset && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleEpisodeAsset(item.id);
                      }}
                      className={`absolute bottom-1 right-1 px-1.5 py-0.5 rounded text-[9px] font-semibold inline-flex items-center gap-0.5 shadow cursor-pointer ${
                        inKit
                          ? 'bg-[#357B78] text-white'
                          : 'bg-white/95 text-[#1D4E4B] border border-[#9CD3CB] hover:bg-[#357B78] hover:text-white'
                      }`}
                    >
                      {inKit ? <Check className="w-2.5 h-2.5" /> : <Plus className="w-2.5 h-2.5" />}
                      {inKit ? 'In Kit' : 'Add'}
                    </button>
                  )}
                </div>
                <div className="px-2 py-1.5 flex items-center justify-between gap-1">
                  <div className="text-[11px] font-semibold text-[#161618] truncate">{item.title}</div>
                  <button
                    type="button"
                    disabled={movingAssetId === item.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      const nextCat: VectorAssetCategory =
                        item.category === 'characters' ? 'props' : 'characters';
                      void handleMoveCustomAssetCategory(item.id, nextCat);
                    }}
                    title={
                      item.category === 'characters'
                        ? 'Move this SVG to Props'
                        : 'Move this SVG to Characters so you can assign it to Episode Cast Rigs'
                    }
                    className="px-1.5 py-0.5 rounded bg-[#F4F4F7] hover:bg-[#E6F4F1] border border-[#DCDCE2] hover:border-[#9CD3CB] text-[9px] font-semibold text-[#1D4E4B] shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {movingAssetId === item.id
                      ? '...'
                      : item.category === 'characters'
                        ? '→ Prop'
                        : '→ Cast'}
                  </button>
                </div>
              </div>
            );
          })}
          {builtIn.map((item) => {
            const active = selectedAssetId === item.id;
            const inKit = selectedEpisodeIds.has(item.id);
            const fallbackUrl = svgToDataUrl(buildFallbackVectorSvg(item));
            return (
              <div
                key={item.id}
                onClick={() => setSelectedAssetId(item.id)}
                className={`group text-left rounded-xl border overflow-hidden transition-all flex flex-col cursor-pointer ${
                  active
                    ? 'bg-[#E6F4F1] border-[#357B78] ring-1 ring-[#357B78]/30 shadow-xs'
                    : 'bg-white border-[#E5E5EA] hover:border-[#9CD3CB]'
                }`}
              >
                <div className="relative aspect-[352/208] w-full bg-[#F6EEDB] overflow-hidden border-b border-black/5">
                  <img
                    src={getVectorAssetPreviewUrl(item, 'card')}
                    alt={item.title}
                    loading="lazy"
                    onError={(e) => {
                      if (e.currentTarget.src !== fallbackUrl) {
                        e.currentTarget.src = fallbackUrl;
                      }
                    }}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                  <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#263735]/80 text-[#F6EEDB] text-[9px] font-mono font-semibold">
                    {formatAssetBadge(item)}
                  </span>
                  {onToggleEpisodeAsset && item.category !== 'characters' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleEpisodeAsset(item.id);
                      }}
                      className={`absolute bottom-1 right-1 px-1.5 py-0.5 rounded text-[9px] font-semibold inline-flex items-center gap-0.5 shadow cursor-pointer ${
                        inKit
                          ? 'bg-[#357B78] text-white'
                          : 'bg-white/95 text-[#1D4E4B] border border-[#9CD3CB] hover:bg-[#357B78] hover:text-white'
                      }`}
                    >
                      {inKit ? <Check className="w-2.5 h-2.5" /> : <Plus className="w-2.5 h-2.5" />}
                      {inKit ? 'In Kit' : 'Add'}
                    </button>
                  )}
                </div>
                <div className="px-2 py-1.5">
                  <div className="text-[11px] font-semibold text-[#161618] truncate">{item.title}</div>
                  <div className="text-[9px] font-mono text-[#8E8E93] truncate">{item.id}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Deterministic Interactive Choreography Editor for StoryboardStage when running
 * on the Vector & Character Animation engine. Replaces "Generate Image" & "Animate Shot (AI Video)".
 */
export function VectorChoreographyEditor({
  scene,
  config,
  characters,
  customAssets,
  buildingScene,
  onChangeChoreography,
  onRebuildWithAi,
}: {
  scene: StoryScene;
  config: ProjectConfig;
  characters: CharacterProfile[];
  customAssets: CustomVectorAsset[];
  buildingScene: boolean;
  onChangeChoreography: (next: VectorSceneChoreography) => void;
  onRebuildWithAi: (note?: string) => Promise<void>;
}) {
  const fps = config.fps || 30;
  const totalFrames = Math.max(30, Math.round((scene.audioDurationSec || scene.durationSec || 4) * fps));
  const [playing, setPlaying] = useState(true);
  const [frame, setFrame] = useState(0);
  const [directorNote, setDirectorNote] = useState('');

  const choreography = useMemo<VectorSceneChoreography>(
    () =>
      scene.vectorChoreography ||
      buildDefaultVectorChoreography(scene, config, characters),
    [scene, config, characters]
  );

  useEffect(() => {
    setFrame(0);
  }, [scene.id]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const startMs = performance.now() - (frame / fps) * 1000;
    const tick = (now: number) => {
      const elapsedSec = (now - startMs) / 1000;
      setFrame(Math.floor(elapsedSec * fps) % totalFrames);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, fps, totalFrames, scene.id]);

  const activeArtKitPack =
    config.vectorArtKit &&
    ['everyday-cartoon', 'block-world-2d', 'minimal-stick', 'surreal-mascot'].includes(
      config.vectorArtKit
    )
      ? 'everyday-50'
      : 'storycraft-50';
  const charRigs = useMemo(
    () => getVectorAssetsByCategory('characters', activeArtKitPack),
    [activeArtKitPack]
  );
  const envOptions = useMemo(
    () =>
      buildAssetPreviewOptions('environments', customAssets, {
        label: 'Clean Paper Backdrop',
        subtitle: 'Solid art-kit paper canvas without background architecture',
      }),
    [customAssets]
  );
  const castOptions = useMemo(
    () => buildAssetPreviewOptions('characters', customAssets),
    [customAssets]
  );
  const propOptions = useMemo(
    () => buildAssetPreviewOptions('props', customAssets),
    [customAssets]
  );
  const graphicOptions = useMemo(
    () => buildAssetPreviewOptions('graphics-and-effects', customAssets),
    [customAssets]
  );

  const charRecipes = useMemo(
    () => STORYCRAFT_RECIPES.filter((r) => r.category === 'characters'),
    []
  );
  const propGraphicRecipes = useMemo(
    () => STORYCRAFT_RECIPES.filter((r) => r.category !== 'characters'),
    []
  );

  const updateCast = (idx: number, patch: Partial<VectorCastPlacement>) => {
    const nextCast = choreography.cast.map((c, i) => (i === idx ? { ...c, ...patch } : c));
    onChangeChoreography({ ...choreography, cast: nextCast });
  };

  const addCast = () => {
    const nextIdx = choreography.cast.length;
    const pool = charRigs.length > 0 ? charRigs : getVectorAssetsByCategory('characters');
    const nextRig = pool[nextIdx % pool.length];
    onChangeChoreography({
      ...choreography,
      cast: [
        ...choreography.cast,
        {
          instanceId: `cast_${Date.now().toString(36)}`,
          assetId: nextRig.id,
          label: nextRig.title,
          x: nextIdx === 0 ? 35 : 68,
          y: 88,
          scale: 0.85,
          zIndex: 30 + nextIdx * 2,
          expression: 'neutral',
          recipeId: 'character-talk',
          clips: [],
        },
      ],
    });
  };

  const removeCast = (idx: number) => {
    onChangeChoreography({
      ...choreography,
      cast: choreography.cast.filter((_, i) => i !== idx),
    });
  };

  const updateProp = (idx: number, patch: Partial<VectorPropPlacement>) => {
    const nextProps = choreography.props.map((p, i) => (i === idx ? { ...p, ...patch } : p));
    onChangeChoreography({ ...choreography, props: nextProps });
  };

  const addProp = () => {
    onChangeChoreography({
      ...choreography,
      props: [
        ...choreography.props,
        {
          instanceId: `prop_${Date.now().toString(36)}`,
          assetId:
            activeArtKitPack === 'everyday-50'
              ? 'm2-pro-03-smartphone'
              : 'pro-03-serving-bowl',
          x: 50,
          y: 66,
          scale: 0.45,
          rotation: 0,
          zIndex: 48 + choreography.props.length,
          recipeId:
            activeArtKitPack === 'everyday-50' ? 'phone-notification' : 'prop-enter',
          clips: [],
        },
      ],
    });
  };

  const removeProp = (idx: number) => {
    onChangeChoreography({
      ...choreography,
      props: choreography.props.filter((_, i) => i !== idx),
    });
  };

  const updateGraphic = (idx: number, patch: Partial<VectorGraphicPlacement>) => {
    const nextGraphics = choreography.graphics.map((g, i) => (i === idx ? { ...g, ...patch } : g));
    onChangeChoreography({ ...choreography, graphics: nextGraphics });
  };

  const addGraphic = () => {
    onChangeChoreography({
      ...choreography,
      graphics: [
        ...choreography.graphics,
        {
          instanceId: `graphic_${Date.now().toString(36)}`,
          assetId:
            activeArtKitPack === 'everyday-50'
              ? 'm2-eff-01-reaction-burst'
              : 'gra-01-growth-chart',
          x: 55,
          y: 44,
          scale: 0.95,
          zIndex: 65 + choreography.graphics.length,
          recipeId: activeArtKitPack === 'everyday-50' ? 'prop-enter' : 'chart-grow',
          clips: [],
        },
      ],
    });
  };

  const removeGraphic = (idx: number) => {
    onChangeChoreography({
      ...choreography,
      graphics: choreography.graphics.filter((_, i) => i !== idx),
    });
  };

  return (
    <div className="space-y-4">
      {/* Live Deterministic Vector Stage + Timeline Scrubber */}
      <div className="rounded-xl overflow-hidden border border-[#CBE2DD] bg-[#161618]">
        <div
          className={`mx-auto relative ${
            config.aspectRatio === '9:16' ? 'aspect-[9/16] max-h-[420px]' : 'aspect-video w-full'
          }`}
        >
          <VectorSceneStage
            choreography={choreography}
            frame={frame}
            totalFrames={totalFrames}
            fps={fps}
            aspectRatio={config.aspectRatio}
            motionPersonality={config.vectorMotionPersonality}
            palette={config.palette}
            customAssets={customAssets}
          />
          <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-[#263735]/90 text-[#F6EEDB] text-[10px] font-mono inline-flex items-center gap-1.5">
            <Shapes className="w-3 h-3 text-[#EBA94D]" />
            <span>
              Vector Frame {frame}/{totalFrames} · {fps}fps
            </span>
          </div>
        </div>

        <div className="px-3 py-2 bg-[#1D2423] border-t border-white/10 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="w-7 h-7 rounded-lg bg-[#357B78] hover:bg-[#2A6461] text-white flex items-center justify-center shrink-0"
            title={playing ? 'Pause vector preview' : 'Play vector preview'}
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <input
            type="range"
            min={0}
            max={Math.max(1, totalFrames - 1)}
            value={frame}
            onChange={(e) => {
              setPlaying(false);
              setFrame(Number(e.target.value));
            }}
            className="flex-1 accent-[#EBA94D]"
          />
          <span className="text-[11px] font-mono text-white/80 tabular-nums shrink-0">
            {(frame / fps).toFixed(2)}s
          </span>
        </div>
      </div>

      {/* Honest Missing Capabilities Reporting (per AI-GUIDANCE.md) */}
      {choreography.missingCapabilities && choreography.missingCapabilities.length > 0 && (
        <div className="px-3 py-2 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[11px] text-[#92400E] space-y-1">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 text-[#D97706]" />
            Requested actions outside starter front-view rigs:
          </div>
          <ul className="list-disc pl-4 space-y-0.5">
            {choreography.missingCapabilities.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      {/* AI Build Vector Scene Bar (Replaces "Generate Image") */}
      <div className="p-3 rounded-xl bg-[#F4FAF8] border border-[#CBE2DD] flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={directorNote}
          onChange={(e) => setDirectorNote(e.target.value)}
          placeholder="Director note (e.g., move merchant left, show empty bowl, traveler looks surprised)..."
          className="flex-1 min-w-[200px] bg-white border border-[#C6DFDA] rounded-lg px-3 py-1.5 text-xs text-[#161618]"
        />
        <button
          type="button"
          disabled={buildingScene}
          onClick={async () => {
            await onRebuildWithAi(directorNote.trim() || undefined);
            setDirectorNote('');
          }}
          className="px-3.5 py-1.5 rounded-lg bg-[#357B78] hover:bg-[#2A6461] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
        >
          {buildingScene ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Wand2 className="w-3.5 h-3.5" />
          )}
          {buildingScene ? 'Building Scene...' : 'Build Vector Scene'}
        </button>
      </div>

      {/* Environment (with WebP Preview Dropdown) & Camera Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-[#FAFAFC] border border-[#E5E5EA]">
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-[#27272A] block">
            Layered Environment Plate
          </label>
          <PresetPreviewSelect
            size="compact"
            value={choreography.environmentId || ''}
            options={envOptions}
            onChange={(val) =>
              onChangeChoreography({
                ...choreography,
                environmentId: val || undefined,
              })
            }
            ariaLabel="Layered Environment Plate"
          />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-[#27272A] block">
            Camera Push / Drift
          </label>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={
                (choreography.camera?.endZoom ?? 1) > (choreography.camera?.startZoom ?? 1) + 0.01
                  ? 'zoom-in'
                  : (choreography.camera?.endZoom ?? 1) < (choreography.camera?.startZoom ?? 1) - 0.01
                    ? 'zoom-out'
                    : 'static'
              }
              onChange={(e) => {
                const mode = e.target.value;
                onChangeChoreography({
                  ...choreography,
                  camera: {
                    startZoom: mode === 'zoom-out' ? 1.07 : 1,
                    endZoom: mode === 'zoom-in' ? 1.07 : 1,
                    panX: choreography.camera?.panX ?? 0,
                    panY: choreography.camera?.panY ?? 0,
                  },
                });
              }}
              className="bg-white border border-[#DCDCE2] rounded-lg px-2 py-2 text-xs text-[#161618]"
            >
              <option value="static">Static Frame</option>
              <option value="zoom-in">Slow Push In</option>
              <option value="zoom-out">Slow Pull Out</option>
            </select>
            <select
              value={
                (choreography.camera?.panX ?? 0) > 0.5
                  ? 'right'
                  : (choreography.camera?.panX ?? 0) < -0.5
                    ? 'left'
                    : 'none'
              }
              onChange={(e) => {
                const pan = e.target.value === 'right' ? 3 : e.target.value === 'left' ? -3 : 0;
                onChangeChoreography({
                  ...choreography,
                  camera: {
                    startZoom: choreography.camera?.startZoom ?? 1,
                    endZoom: choreography.camera?.endZoom ?? 1.04,
                    panX: pan,
                    panY: 0,
                  },
                });
              }}
              className="bg-white border border-[#DCDCE2] rounded-lg px-2 py-2 text-xs text-[#161618]"
            >
              <option value="none">No Pan</option>
              <option value="left">Pan Left</option>
              <option value="right">Pan Right</option>
            </select>
          </div>
        </div>
      </div>

      {/* Cast Choreography Controls with Visual Rig Pickers */}
      <div className="p-3 rounded-xl bg-white border border-[#E5E5EA] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#161618]">
            Cast Rigs, Poses &amp; Expressions ({choreography.cast.length})
          </span>
          <button
            type="button"
            onClick={addCast}
            className="px-2 py-1 rounded-md bg-[#E6F4F1] hover:bg-[#D5ECE7] text-[11px] font-semibold text-[#1D4E4B] inline-flex items-center gap-1"
          >
            <Plus className="w-3 h-3" /> Add Character
          </button>
        </div>

        {choreography.cast.length === 0 ? (
          <p className="text-[11px] text-[#6E6E73]">
            No characters in this beat (ideal for pure explainer diagrams or prop inserts).
          </p>
        ) : (
          <div className="space-y-2">
            {choreography.cast.map((c, idx) => (
              <div
                key={c.instanceId}
                className="p-2.5 rounded-lg bg-[#FAFAFC] border border-[#E5E5EA] space-y-2"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                  <PresetPreviewSelect
                    size="xs"
                    value={c.assetId}
                    options={castOptions}
                    onChange={(val) => updateCast(idx, { assetId: val })}
                    ariaLabel="Character Rig"
                  />
                  <select
                    value={c.recipeId || 'character-idle'}
                    onChange={(e) => updateCast(idx, { recipeId: e.target.value })}
                    className="bg-white border border-[#DCDCE2] rounded-lg px-2 py-1.5 text-xs text-[#1D4E4B] font-medium"
                  >
                    {charRecipes.map((r) => (
                      <option key={r.id} value={r.id}>
                        Action: {r.id}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={c.expression || 'neutral'}
                      onChange={(e) =>
                        updateCast(idx, { expression: e.target.value as VectorExpression })
                      }
                      className="flex-1 bg-white border border-[#DCDCE2] rounded-lg px-2 py-1.5 text-xs text-[#161618]"
                    >
                      {VECTOR_EXPRESSIONS.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          Face: {ex.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => removeCast(idx)}
                      className="p-1.5 rounded-md text-[#8E8E93] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                      title="Remove character from scene"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[10px] text-[#52525B]">
                  <label className="flex items-center gap-1.5">
                    <span>X:{Math.round(c.x)}%</span>
                    <input
                      type="range"
                      min={10}
                      max={90}
                      value={c.x}
                      onChange={(e) => updateCast(idx, { x: Number(e.target.value) })}
                      className="flex-1 accent-[#357B78]"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span>Scale:{c.scale.toFixed(2)}</span>
                    <input
                      type="range"
                      min={0.45}
                      max={1.35}
                      step={0.05}
                      value={c.scale}
                      onChange={(e) => updateCast(idx, { scale: Number(e.target.value) })}
                      className="flex-1 accent-[#357B78]"
                    />
                  </label>
                  <label className="inline-flex items-center justify-end gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(c.flipX)}
                      onChange={(e) => updateCast(idx, { flipX: e.target.checked })}
                      className="accent-[#357B78]"
                    />
                    <span>Flip Left/Right</span>
                  </label>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Props & Explainer Graphics Controls with Visual WebP Dropdowns */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Props */}
        <div className="p-3 rounded-xl bg-white border border-[#E5E5EA] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#161618]">
              Props ({choreography.props.length})
            </span>
            <button
              type="button"
              onClick={addProp}
              className="px-2 py-1 rounded-md bg-[#F4F4F7] hover:bg-[#E8E8EE] text-[11px] font-semibold text-[#27272A] inline-flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Add Prop
            </button>
          </div>
          {choreography.props.map((p, idx) => (
            <div key={p.instanceId} className="p-2 rounded-lg bg-[#FAFAFC] border border-[#E5E5EA] space-y-1.5">
              <div className="flex items-center gap-1.5">
                <div className="flex-1 min-w-0">
                  <PresetPreviewSelect
                    size="xs"
                    value={p.assetId}
                    options={propOptions}
                    onChange={(val) => updateProp(idx, { assetId: val })}
                    ariaLabel="Prop Asset"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeProp(idx)}
                  className="p-1 text-[#8E8E93] hover:text-[#DC2626] shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={p.recipeId || 'prop-enter'}
                  onChange={(e) => updateProp(idx, { recipeId: e.target.value })}
                  className="bg-white border border-[#DCDCE2] rounded-md px-1.5 py-1 text-[10px] text-[#1D4E4B]"
                >
                  {propGraphicRecipes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id}
                    </option>
                  ))}
                </select>
                <select
                  value={p.attachTo ? `${p.attachTo.castInstanceId}:${p.attachTo.anchor}` : ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) {
                      updateProp(idx, { attachTo: undefined });
                    } else {
                      const [castInstanceId, anchor] = val.split(':');
                      updateProp(idx, {
                        attachTo: {
                          castInstanceId,
                          anchor: anchor as 'left-hand' | 'right-hand' | 'head',
                        },
                      });
                    }
                  }}
                  className="bg-white border border-[#DCDCE2] rounded-md px-1.5 py-1 text-[10px] text-[#52525B]"
                >
                  <option value="">Free Placement</option>
                  {choreography.cast.map((c) => (
                    <option key={`${c.instanceId}:right-hand`} value={`${c.instanceId}:right-hand`}>
                      Attach: {c.label || c.instanceId} R-Hand
                    </option>
                  ))}
                  {choreography.cast.map((c) => (
                    <option key={`${c.instanceId}:left-hand`} value={`${c.instanceId}:left-hand`}>
                      Attach: {c.label || c.instanceId} L-Hand
                    </option>
                  ))}
                </select>
              </div>
              {!p.attachTo && (
                <div className="grid grid-cols-2 gap-2 text-[10px] text-[#6E6E73]">
                  <label className="flex items-center gap-1">
                    X:{Math.round(p.x)}%
                    <input
                      type="range"
                      min={8}
                      max={92}
                      value={p.x}
                      onChange={(e) => updateProp(idx, { x: Number(e.target.value) })}
                      className="flex-1 accent-[#357B78]"
                    />
                  </label>
                  <label className="flex items-center gap-1">
                    Y:{Math.round(p.y)}%
                    <input
                      type="range"
                      min={15}
                      max={88}
                      value={p.y}
                      onChange={(e) => updateProp(idx, { y: Number(e.target.value) })}
                      className="flex-1 accent-[#357B78]"
                    />
                  </label>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Explainer Graphics & Reaction Effects */}
        <div className="p-3 rounded-xl bg-white border border-[#E5E5EA] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#161618]">
              Graphics &amp; Reaction FX ({choreography.graphics.length})
            </span>
            <button
              type="button"
              onClick={addGraphic}
              className="px-2 py-1 rounded-md bg-[#F4F4F7] hover:bg-[#E8E8EE] text-[11px] font-semibold text-[#27272A] inline-flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Add Graphic / FX
            </button>
          </div>
          {choreography.graphics.map((g, idx) => (
            <div key={g.instanceId} className="p-2 rounded-lg bg-[#FAFAFC] border border-[#E5E5EA] space-y-1.5">
              <div className="flex items-center gap-1.5">
                <div className="flex-1 min-w-0">
                  <PresetPreviewSelect
                    size="xs"
                    value={g.assetId}
                    options={graphicOptions}
                    onChange={(val) => updateGraphic(idx, { assetId: val })}
                    ariaLabel="Explainer Graphic"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeGraphic(idx)}
                  className="p-1 text-[#8E8E93] hover:text-[#DC2626] shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={g.recipeId || 'prop-enter'}
                  onChange={(e) => updateGraphic(idx, { recipeId: e.target.value })}
                  className="bg-white border border-[#DCDCE2] rounded-md px-1.5 py-1 text-[10px] text-[#1D4E4B]"
                >
                  {propGraphicRecipes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1 text-[10px] text-[#6E6E73]">
                  X:{Math.round(g.x)}%
                  <input
                    type="range"
                    min={15}
                    max={85}
                    value={g.x}
                    onChange={(e) => updateGraphic(idx, { x: Number(e.target.value) })}
                    className="flex-1 accent-[#357B78]"
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

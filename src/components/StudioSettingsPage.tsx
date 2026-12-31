import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Save,
  ShieldCheck,
  Sliders,
  Sparkles,
  User,
  XCircle,
} from 'lucide-react';
import type {
  AiProviderId,
  AspectRatio,
  AssetVisualMode,
  CharacterArtStyle,
  GeminiVoiceName,
  OpenRouterSpeechCatalogModel,
  ProviderKeyStatus,
  RoutingMode,
  SettingsTabKey,
  StudioProject,
  StudioSettings,
} from '../shared/types.ts';
import {
  CHARACTER_ART_STYLES,
  HEYGEN_DEFAULT_VOICES,
  HEYGEN_STYLE_TAGS,
  OPENROUTER_SPEECH_MODELS,
  OPENROUTER_VIDEO_MODELS,
  VOICE_PRESETS,
} from '../shared/catalog.ts';
import { studioApi } from '../lib/api.ts';
import { PresetPreviewSelect, type PresetPreviewOption } from './PresetPreviewSelect.tsx';

interface StudioSettingsPageProps {
  settings: StudioSettings;
  providers: ProviderKeyStatus[];
  projects: StudioProject[];
  activeTab: SettingsTabKey;
  saving: boolean;
  onChangeTab: (tab: SettingsTabKey) => void;
  onSaveSettings: (patch: Partial<StudioSettings>) => Promise<void>;
  onRefreshSettings: () => Promise<void>;
  onOpenSetup: () => void;
  onTestProvider: (
    provider: AiProviderId
  ) => Promise<{ ok: boolean; provider: AiProviderId; latencyMs: number; message: string }>;
  onBackToHub: () => void;
  onOpenProject: (id: string) => void;
}

const DIRECTOR_PRESETS: Record<
  StudioSettings['taskRouting']['director']['provider'],
  Array<{ id: string; label: string }>
> = {
  gemini: [
    { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Recommended)' },
    { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite (Fast High-Volume)' },
  ],
  openrouter: [
    { id: 'anthropic/claude-sonnet-5.5', label: 'Claude Sonnet 5.5 (New · Best Storytelling & SVG)' },
    { id: 'openai/gpt-6.2-astra', label: 'GPT-6.2 Astra (New · Flagship Reasoning & SVG)' },
    { id: 'google/gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro (New · Flagship Spatial & SVG)' },
    { id: 'google/gemini-3-flash-preview', label: 'Gemini 3 Flash (Fast Modern Reasoning)' },
    { id: 'anthropic/claude-opus-5.5', label: 'Claude Opus 5.5 (Max Craft & Long-Form)' },
    { id: 'openai/gpt-6.2-sol', label: 'GPT-6.2 Sol (Fast & Balanced GPT-6)' },
    { id: 'openai/gpt-6-astra', label: 'GPT-6 Astra (Flagship Geometry & Detail)' },
    { id: 'anthropic/claude-sonnet-5', label: 'Claude Sonnet 5 (Editorial Writing & SVG)' },
    { id: 'google/gemini-2.5-flash', label: 'Google Gemini 2.5 Flash (Budget Concept Ideas)' },
    { id: 'google/gemini-2.5-pro', label: 'Google Gemini 2.5 Pro (Deep Story)' },
    { id: 'anthropic/claude-3.7-sonnet', label: 'Claude 3.7 Sonnet (Legacy Writing)' },
    { id: 'openai/gpt-4.1-mini', label: 'OpenAI GPT-4.1 Mini (Reliable JSON)' },
    { id: 'deepseek/deepseek-chat-v3-0324', label: 'DeepSeek V3 (Ultra Low-Cost)' },
  ],
  openai: [
    { id: 'gpt-6.2-astra', label: 'GPT-6.2 Astra (New · Flagship Reasoning & SVG)' },
    { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol (Fast Balanced GPT-6)' },
    { id: 'gpt-6-astra', label: 'GPT-6 Astra (Flagship)' },
    { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini (Fast Daily Scale)' },
    { id: 'gpt-4.1', label: 'GPT-4.1 (Rich Storytelling)' },
  ],
  anthropic: [
    { id: 'claude-sonnet-5-5-latest', label: 'Claude Sonnet 5.5 (New · Best Storytelling & SVG)' },
    { id: 'claude-opus-5-5-latest', label: 'Claude Opus 5.5 (Max Craft)' },
    { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet (Legacy Scriptwriting)' },
    { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku (Fast Daily Runs)' },
  ],
};

const VECTOR_SVG_PRESETS: Record<
  NonNullable<StudioSettings['taskRouting']['vectorSvg']>['provider'],
  Array<{ id: string; label: string }>
> = {
  openrouter: [
    { id: 'anthropic/claude-sonnet-5.5', label: 'Claude Sonnet 5.5 (Best Overall SVG & Animation · Default)' },
    { id: 'openai/gpt-6.2-astra', label: 'GPT-6.2 Astra (Best Complex SVG Geometry & Occlusion)' },
    { id: 'google/gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro (Best Spatial Layout & Multi-Beat Direction)' },
    { id: 'anthropic/claude-opus-5.5', label: 'Claude Opus 5.5 (Ultra-Detailed Flagship Craft)' },
    { id: 'openai/gpt-6-astra', label: 'GPT-6 Astra (Flagship Vector Rigging)' },
    { id: 'google/gemini-3-flash-preview', label: 'Gemini 3 Flash (Fast Modern SVG & Direction)' },
  ],
  anthropic: [
    { id: 'claude-sonnet-5-5-latest', label: 'Claude Sonnet 5.5 (Best SVG & Animation)' },
    { id: 'claude-opus-5-5-latest', label: 'Claude Opus 5.5 (Max Craft)' },
    { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet (Clean Vector Craft)' },
  ],
  openai: [
    { id: 'gpt-6.2-astra', label: 'GPT-6.2 Astra (Flagship SVG & Geometry)' },
    { id: 'gpt-6-astra', label: 'GPT-6 Astra (Flagship)' },
    { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol (Balanced)' },
  ],
  gemini: [
    { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Direct)' },
    { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite (Fast)' },
  ],
};

const IMAGE_PRESETS: Record<
  StudioSettings['taskRouting']['image']['provider'],
  Array<{ id: string; label: string }>
> = {
  gemini: [
    { id: 'gemini-3.1-flash-lite-image', label: 'Gemini 3.1 Flash Lite Image (Fast Nano Banana)' },
    { id: 'gemini-nano-banana-2.1', label: 'Gemini Nano Banana 2.1 (Flagship 1K/2K Consistency)' },
  ],
  openrouter: [
    {
      id: 'google/gemini-3.1-flash-image',
      label: 'Gemini 3.1 Flash Image — Nano Banana 2 (Fast Multimodal Refs)',
    },
    {
      id: 'google/gemini-nano-banana-2.1',
      label: 'Gemini Nano Banana 2.1 (Flagship Character & Style Consistency)',
    },
    {
      id: 'google/gemini-2.5-flash-image',
      label: 'Gemini 2.5 Flash Image (Classic Fast Multimodal Refs)',
    },
    {
      id: 'openai/gpt-5-image',
      label: 'OpenAI GPT-5 Image (Flagship Rich Illustration & Detail)',
    },
    {
      id: 'openai/gpt-5-image-mini',
      label: 'OpenAI GPT-5 Image Mini (Fast Stylized Art)',
    },
    {
      id: 'openai/gpt-image-1',
      label: 'OpenAI GPT-Image-1 (Direct Image Generation)',
    },
  ],
  openai: [
    { id: 'gpt-image-1', label: 'GPT-Image-1 (Rich 2D/3D Cartoon Art)' },
    { id: 'dall-e-3', label: 'DALL-E 3 (Stylized HD Frames)' },
  ],
};

const TTS_PRESETS: Record<
  StudioSettings['taskRouting']['tts']['provider'],
  Array<{ id: string; label: string }>
> = {
  openrouter: OPENROUTER_SPEECH_MODELS,
  gemini: [
    { id: 'gemini-3.8-flash-lite-tts', label: 'Gemini 3.8 Flash Lite TTS (24kHz WAV)' },
    { id: 'gemini-3.8-flash-tts', label: 'Gemini 3.8 Flash TTS (Expressive Dialogue)' },
  ],
  openai: [
    { id: 'gpt-4o-mini-tts', label: 'OpenAI GPT-4o Mini TTS (Natural WAV)' },
    { id: 'tts-1-hd', label: 'OpenAI TTS-1 HD (Studio Narration)' },
  ],
  elevenlabs: [
    { id: 'eleven_multilingual_v2', label: 'ElevenLabs Multilingual v2 (Creator Grade)' },
    { id: 'eleven_turbo_v2_5', label: 'ElevenLabs Turbo v2.5 (Low Latency)' },
  ],
};

const VIDEO_PRESETS: Record<'openrouter' | 'gemini', Array<{ id: string; label: string }>> = {
  openrouter: OPENROUTER_VIDEO_MODELS.map((m) => ({
    id: m.id,
    label: `${m.label}`,
  })),
  gemini: [
    { id: 'gemini-omni-1.2-flash', label: 'Google Gemini Omni 1.2 Flash Direct' },
  ],
};

const MODEL_COLORS = ['#F58216', '#3B82F6', '#8B5CF6', '#10B981', '#EC4899', '#64748B'];

export function StudioSettingsPage({
  settings,
  providers,
  projects,
  activeTab,
  saving,
  onChangeTab,
  onSaveSettings,
  onRefreshSettings,
  onOpenSetup,
  onTestProvider,
  onBackToHub,
  onOpenProject,
}: StudioSettingsPageProps) {
  const [draft, setDraft] = useState<StudioSettings>(settings);
  const [dirty, setDirty] = useState(false);
  const [copiedEnv, setCopiedEnv] = useState<string | null>(null);
  const [testingProvider, setTestingProvider] = useState<AiProviderId | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, { ok: boolean; latencyMs: number; message: string }>
  >({});
  const [refreshing, setRefreshing] = useState(false);
  const [logStageFilter, setLogStageFilter] = useState<string>('all');
  const [speechCatalog, setSpeechCatalog] = useState<OpenRouterSpeechCatalogModel | null>(null);

  const lastSyncedUpdatedAtRef = useRef<string>(settings.updatedAt);

  // Sync draft ONLY when a newer settings object arrives from the server (prevents snapping back while an auto-save is in flight!)
  useEffect(() => {
    if (!dirty && settings.updatedAt !== lastSyncedUpdatedAtRef.current) {
      lastSyncedUpdatedAtRef.current = settings.updatedAt;
      setDraft(settings);
    }
  }, [settings, dirty]);

  useEffect(() => {
    if (draft.taskRouting.tts.provider !== 'openrouter') return;
    let cancelled = false;
    const modelId = draft.taskRouting.tts.model || 'heygen/heygen-voice-1-turbo';
    void studioApi
      .getOpenRouterSpeechCatalog(modelId)
      .then(({ catalog }) => {
        if (!cancelled) setSpeechCatalog(catalog);
      })
      .catch(() => {
        // fallback defaults used automatically
      });
    return () => {
      cancelled = true;
    };
  }, [draft.taskRouting.tts.provider, draft.taskRouting.tts.model]);

  const updateDraft = (updater: (prev: StudioSettings) => StudioSettings) => {
    setDraft((prev) => updater(prev));
    setDirty(true);
  };

  // Immediately persist critical routing/voice/style dropdown changes to Supabase without snapping back!
  const updateDraftAndSave = (updater: (prev: StudioSettings) => StudioSettings) => {
    const next = updater(draft);
    setDraft(next);
    setDirty(false);
    void onSaveSettings(next);
  };

  const handleSelectRoutingMode = (mode: RoutingMode) => {
    updateDraftAndSave((prev) => {
      if (mode === 'openrouter-unified') {
        return {
          ...prev,
          routingMode: mode,
          taskRouting: {
            director: {
              provider: 'openrouter',
              model:
                prev.taskRouting.director.provider === 'openrouter'
                  ? prev.taskRouting.director.model
                  : 'google/gemini-2.5-flash',
            },
            vectorSvg: {
              provider: 'openrouter',
              model:
                prev.taskRouting.vectorSvg?.provider === 'openrouter' &&
                prev.taskRouting.vectorSvg?.model
                  ? prev.taskRouting.vectorSvg.model
                  : 'anthropic/claude-sonnet-5.5',
            },
            image: {
              provider: 'openrouter',
              model:
                prev.taskRouting.image.provider === 'openrouter' &&
                prev.taskRouting.image.model !== 'google/gemini-2.5-flash-image-preview'
                  ? prev.taskRouting.image.model
                  : 'google/gemini-2.5-flash-image',
            },
            tts: {
              provider: 'openrouter',
              model:
                prev.taskRouting.tts.provider === 'openrouter' && prev.taskRouting.tts.model
                  ? prev.taskRouting.tts.model
                  : 'heygen/heygen-voice-1-turbo',
              voiceId:
                prev.taskRouting.tts.provider === 'openrouter' && prev.taskRouting.tts.voiceId
                  ? prev.taskRouting.tts.voiceId
                  : 'nadine',
              styleTag: prev.taskRouting.tts.styleTag || '',
            },
            video: {
              provider: 'openrouter',
              model:
                prev.taskRouting.video?.provider === 'openrouter' && prev.taskRouting.video?.model
                  ? prev.taskRouting.video.model
                  : 'x-ai/grok-imagine-video-1.5-lite',
            },
          },
        };
      }
      if (mode === 'gemini-direct') {
        return {
          ...prev,
          routingMode: mode,
          taskRouting: {
            director: { provider: 'gemini', model: 'gemini-4-hydrogen' },
            vectorSvg: { provider: 'gemini', model: 'gemini-4-hydrogen' },
            image: { provider: 'gemini', model: 'gemini-3.1-flash-lite-image' },
            tts: {
              provider: 'gemini',
              model: 'gemini-3.8-flash-lite-tts',
              voiceId: prev.defaults.primaryVoice,
            },
            video: {
              provider: 'gemini',
              model: 'gemini-omni-1.2-flash',
            },
          },
        };
      }
      return { ...prev, routingMode: mode };
    });
  };

  const handleSave = async () => {
    await onSaveSettings(draft);
    setDirty(false);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshSettings();
    } finally {
      setRefreshing(false);
    }
  };

  const handleTest = async (id: AiProviderId) => {
    setTestingProvider(id);
    try {
      const res = await onTestProvider(id);
      setTestResults((prev) => ({
        ...prev,
        [id]: { ok: res.ok, latencyMs: res.latencyMs, message: res.message },
      }));
    } finally {
      setTestingProvider(null);
    }
  };

  const copyEnvName = (envVar: string) => {
    void navigator.clipboard.writeText(envVar);
    setCopiedEnv(envVar);
    window.setTimeout(() => setCopiedEnv((curr) => (curr === envVar ? null : curr)), 1600);
  };

  // Aggregated Studio Stats & Logs for Usage tab
  const stats = useMemo(() => {
    const channelSet = new Set<string>();
    let totalScenes = 0;
    let voicedScenes = 0;
    let renderedMp4s = 0;
    let totalSpend = 0;
    const allLogs: Array<{
      id: string;
      projectId: string;
      projectTitle: string;
      timestamp: string;
      stage: string;
      model: string;
      summary: string;
      estimatedCostUsd: number;
    }> = [];
    const modelMap = new Map<string, { model: string; calls: number; cost: number }>();

    for (const p of projects) {
      channelSet.add(p.config.channelName);
      totalScenes += p.scenes.length;
      voicedScenes += p.scenes.filter((s) => Boolean(s.audioUrl)).length;
      renderedMp4s += p.renders.filter((r) => r.status === 'completed').length;
      for (const log of p.generationLogs || []) {
        const cost = Number(log.estimatedCostUsd) || 0;
        totalSpend += cost;
        allLogs.push({
          ...log,
          projectId: p.id,
          projectTitle: p.title,
        });
        const entry = modelMap.get(log.model) || { model: log.model, calls: 0, cost: 0 };
        entry.calls += 1;
        entry.cost += cost;
        modelMap.set(log.model, entry);
      }
    }

    allLogs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    const modelBreakdown = Array.from(modelMap.values()).sort((a, b) => b.calls - a.calls);

    return {
      channels: channelSet.size,
      episodes: projects.length,
      totalScenes,
      voicedScenes,
      renderedMp4s,
      totalSpend,
      totalCalls: allLogs.length,
      allLogs,
      modelBreakdown,
    };
  }, [projects]);

  const filteredLogs = useMemo(
    () =>
      logStageFilter === 'all'
        ? stats.allLogs
        : stats.allLogs.filter((l) => l.stage === logStageFilter),
    [stats.allLogs, logStageFilter]
  );

  const configuredCount = providers.filter((p) => p.configured).length;
  const inputClass =
    'w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-3 py-2 text-xs text-[#161618] placeholder:text-[#8E8E93] focus:outline-none focus:bg-white focus:border-[#F58216]';

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-7 space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E5E5EA]">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBackToHub}
            className="text-xs font-medium text-[#6E6E73] hover:text-[#161618] inline-flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Projects Hub
          </button>
          <h1 className="text-lg sm:text-xl font-bold text-[#161618] tracking-tight">
            Studio Settings, BYOK Providers &amp; Usage
          </h1>
          <p className="text-xs text-[#6E6E73]">
            Route episodes through Google Gemini Direct, a single all-in-one OpenRouter key, or custom model-specific provider keys stored securely in server secrets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={handleRefresh}
            className="px-3.5 py-2 rounded-lg bg-white border border-[#DCDCE2] hover:border-[#C7C7D1] text-xs font-medium text-[#18181B] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh Secrets Status
          </button>
          <button
            type="button"
            disabled={saving || !dirty}
            onClick={handleSave}
            className="px-4 py-2 rounded-lg bg-[#F58216] hover:bg-[#E4730D] disabled:opacity-45 text-[#161618] font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : dirty ? 'Save Studio Settings' : 'All Changes Saved'}
          </button>
        </div>
      </div>

      {/* DiskBuddy Underline Tabs */}
      <div className="flex items-center gap-5 sm:gap-6 border-b border-[#E5E5EA] text-xs font-medium overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
        {(
          [
            ['providers', 'AI Providers & BYOK Routing', KeyRound],
            ['usage', 'Usage, Costs & Model Stats', Activity],
            ['profile', 'Creator Profile & Defaults', User],
          ] as const
        ).map(([key, label, Icon]) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onChangeTab(key)}
              className={`pb-3 border-b-2 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'border-[#161618] text-[#161618] font-semibold'
                  : 'border-transparent text-[#6E6E73] hover:text-[#161618]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: AI PROVIDERS & BYOK ROUTING */}
      {activeTab === 'providers' && (
        <div className="space-y-6">
          {/* Secure Server-Side BYOK Callout */}
          <div className="bg-white border border-[#E5E5EA] rounded-2xl p-5 flex flex-wrap items-start justify-between gap-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
            <div className="flex items-start gap-3 max-w-2xl">
              <div className="w-9 h-9 rounded-xl bg-[#FFF7ED] border border-[#F58216]/35 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-[#D96B0B]" />
              </div>
              <div className="space-y-1">
                <div className="text-xs font-bold text-[#161618]">
                  Server-Side BYOK Architecture · {configuredCount} of {providers.length} Provider Keys Active
                </div>
                <p className="text-xs text-[#6E6E73] leading-relaxed">
                  To keep your keys protected, add your <strong>OpenRouter all-in-one key</strong> (
                  <code className="font-mono text-[11px] text-[#161618] bg-[#F4F4F6] px-1.5 py-0.5 rounded">
                    OPENROUTER_API_KEY
                  </code>
                  ) or direct provider keys in your server environment. Local installations can add keys through setup; cloud installations use the operator's hosting secrets. Keys are never included in project files or returned by the API.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenSetup}
              className="px-3 py-2 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5" /> Open installation setup
            </button>
          </div>

          {/* Master Routing Strategy */}
          <div className="bg-white border border-[#E5E5EA] rounded-2xl p-4 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#161618]">
                  01. Active Routing Mode
                </h2>
                <p className="text-xs text-[#6E6E73] mt-0.5">
                  Choose whether all AI calls run on Google Gemini Direct, a single unified OpenRouter key, or a per-task mix.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(
                [
                  [
                    'openrouter-unified',
                    'OpenRouter All-In-One',
                    '1 Key · All Modalities',
                    'Route Script, Storyboard, 2D/3D Images, HeyGen Speech TTS & AI Video Clips through one OPENROUTER_API_KEY balance.',
                  ],
                  [
                    'gemini-direct',
                    'Google Gemini Direct',
                    'Native SDK',
                    'Direct Google Gemini 4, Nano Banana 2.1 multimodal consistency, and native 24kHz WAV TTS via GEMINI_API_KEY.',
                  ],
                  [
                    'custom-mix',
                    'Custom Per-Task Mix',
                    'Multi-Provider',
                    'Assign different BYOK providers per stage (e.g. Claude for Script, OpenRouter for Images, OpenAI/ElevenLabs for TTS).',
                  ],
                ] as const
              ).map(([mode, title, badge, desc]) => {
                const selected = draft.routingMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => handleSelectRoutingMode(mode)}
                    className={`text-left p-4 rounded-xl border transition-colors ${
                      selected
                        ? 'bg-[#FFF7ED] border-[#F58216]'
                        : 'bg-[#FAFAFC] border-[#E5E5EA] hover:border-[#C7C7D1]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#161618]">{title}</span>
                      <span className="text-[10px] font-mono font-semibold text-[#D96B0B]">
                        {badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#6E6E73] mt-1.5 leading-snug">{desc}</p>
                  </button>
                );
              })}
            </div>

            {/* Smart Quota Failover Toggle */}
            <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F7F7F9] border border-[#E5E5EA] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.autoFallbackToOpenRouter}
                onChange={(e) =>
                  updateDraft((prev) => ({
                    ...prev,
                    autoFallbackToOpenRouter: e.target.checked,
                  }))
                }
                className="accent-[#F58216] w-4 h-4 mt-0.5"
              />
              <div>
                <div className="text-xs font-semibold text-[#161618]">
                  Automatic Failover to OpenRouter on Gemini Quota / Credit Limit (429)
                </div>
                <div className="text-[11px] text-[#6E6E73] mt-0.5">
                  When running in Gemini Direct mode, if your Gemini credits hit 0 or rate-limit, the server automatically retries through{' '}
                  <span className="font-mono">OPENROUTER_API_KEY</span> so episode production never stalls.
                </div>
              </div>
            </label>
          </div>

          {/* Per-Task Model Routing Matrix */}
          <div className="bg-white border border-[#E5E5EA] rounded-2xl p-4 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
            <div>
              <h2 className="text-sm font-bold text-[#161618] flex items-center gap-1.5">
                <Cpu className="w-4 h-4 text-[#E57A17]" />
                02. Per-Task Model Selection
              </h2>
              <p className="text-xs text-[#6E6E73] mt-0.5">
                Pick a preset or enter any valid OpenRouter / provider model slug (e.g.{' '}
                <code className="font-mono text-[11px]">anthropic/claude-3.7-sonnet</code> or{' '}
                <code className="font-mono text-[11px]">google/gemini-2.5-flash</code>).
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Director / Concepts / Ideas / Media Storyboarding */}
              <div className="p-4 rounded-xl bg-[#FAFAFC] border border-[#E5E5EA] space-y-3">
                <div>
                  <div className="text-xs font-bold text-[#161618]">
                    Concepts, AI Ideas &amp; Media Script/Storyboard
                  </div>
                  <div className="text-[10px] text-[#6E6E73] mt-0.5">
                    Fast daily ideation, YouTube channel pitches, inline AI helpers &amp; Image/Video directing.
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">Provider</label>
                  <select
                    disabled={draft.routingMode !== 'custom-mix'}
                    value={draft.taskRouting.director.provider}
                    onChange={(e) => {
                      const provider = e.target.value as StudioSettings['taskRouting']['director']['provider'];
                      const firstPreset = DIRECTOR_PRESETS[provider][0]?.id || '';
                      updateDraft((prev) => ({
                        ...prev,
                        taskRouting: {
                          ...prev.taskRouting,
                          director: { provider, model: firstPreset },
                        },
                      }));
                    }}
                    className={`${inputClass} disabled:opacity-65`}
                  >
                    <option value="gemini">Google Gemini Direct</option>
                    <option value="openrouter">OpenRouter (Unified)</option>
                    <option value="openai">OpenAI Direct</option>
                    <option value="anthropic">Anthropic Claude Direct</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">
                    Quick Preset
                  </label>
                  <select
                    value={
                      DIRECTOR_PRESETS[draft.taskRouting.director.provider].some(
                        (m) => m.id === draft.taskRouting.director.model
                      )
                        ? draft.taskRouting.director.model
                        : ''
                    }
                    onChange={(e) => {
                      const nextModel = e.target.value;
                      if (!nextModel) return;
                      updateDraftAndSave((prev) => ({
                        ...prev,
                        taskRouting: {
                          ...prev.taskRouting,
                          director: { ...prev.taskRouting.director, model: nextModel },
                        },
                      }));
                    }}
                    className={inputClass}
                  >
                    <option value="">Custom slug below...</option>
                    {DIRECTOR_PRESETS[draft.taskRouting.director.provider].map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">
                    Model Slug Override
                  </label>
                  <input
                    type="text"
                    value={draft.taskRouting.director.model}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        taskRouting: {
                          ...prev.taskRouting,
                          director: { ...prev.taskRouting.director, model: e.target.value },
                        },
                      }))
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>

              {/* Dedicated Flagship Vector SVG Art, Scripting & Animation Director */}
              {(() => {
                const vecRoute = draft.taskRouting.vectorSvg || {
                  provider: 'openrouter' as const,
                  model: 'anthropic/claude-sonnet-5.5',
                };
                const vecPresets = VECTOR_SVG_PRESETS[vecRoute.provider] || VECTOR_SVG_PRESETS.openrouter;
                return (
                  <div className="p-4 rounded-xl bg-[#F4FAF8] border border-[#9CD3CB] space-y-3">
                    <div>
                      <div className="text-xs font-bold text-[#1D4E4B] flex items-center justify-between gap-2">
                        <span>Vector SVG Art, Scripting &amp; Animation Director</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#357B78] text-white font-mono text-[9px] font-semibold">
                          Flagship SVG
                        </span>
                      </div>
                      <div className="text-[10px] text-[#4B6B68] mt-0.5">
                        Powers Vector scripting, Asset Scouting, Custom SVG creation &amp; multi-beat Animation Choreography.
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#2D5552] block">Provider</label>
                      <select
                        disabled={draft.routingMode !== 'custom-mix'}
                        value={vecRoute.provider}
                        onChange={(e) => {
                          const provider = e.target.value as NonNullable<
                            StudioSettings['taskRouting']['vectorSvg']
                          >['provider'];
                          const firstPreset = VECTOR_SVG_PRESETS[provider][0]?.id || '';
                          updateDraftAndSave((prev) => ({
                            ...prev,
                            taskRouting: {
                              ...prev.taskRouting,
                              vectorSvg: { provider, model: firstPreset },
                            },
                          }));
                        }}
                        className={`${inputClass} disabled:opacity-65`}
                      >
                        <option value="openrouter">OpenRouter (Unified — Claude / GPT / Gemini)</option>
                        <option value="anthropic">Anthropic Claude Direct</option>
                        <option value="openai">OpenAI Direct</option>
                        <option value="gemini">Google Gemini Direct</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#2D5552] block">
                        Flagship SVG Preset
                      </label>
                      <select
                        value={
                          vecPresets.some((m) => m.id === vecRoute.model) ? vecRoute.model : ''
                        }
                        onChange={(e) => {
                          const nextModel = e.target.value;
                          if (!nextModel) return;
                          updateDraftAndSave((prev) => ({
                            ...prev,
                            taskRouting: {
                              ...prev.taskRouting,
                              vectorSvg: {
                                provider: prev.taskRouting.vectorSvg?.provider || vecRoute.provider,
                                model: nextModel,
                              },
                            },
                          }));
                        }}
                        className={inputClass}
                      >
                        <option value="">Custom slug below...</option>
                        {vecPresets.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#2D5552] block">
                        SVG Director Model Slug Override
                      </label>
                      <input
                        type="text"
                        value={vecRoute.model}
                        onChange={(e) => {
                          const nextModel = e.target.value;
                          updateDraft((prev) => ({
                            ...prev,
                            taskRouting: {
                              ...prev.taskRouting,
                              vectorSvg: {
                                provider: prev.taskRouting.vectorSvg?.provider || vecRoute.provider,
                                model: nextModel,
                              },
                            },
                          }));
                        }}
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                  </div>
                );
              })()}

              {/* Full Image Generation */}
              <div className="p-4 rounded-xl bg-[#FAFAFC] border border-[#E5E5EA] space-y-3">
                <div className="text-xs font-bold text-[#161618]">
                  2D / 2.5D / 3D Scene &amp; Cast Art
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">Provider</label>
                  <select
                    disabled={draft.routingMode !== 'custom-mix'}
                    value={draft.taskRouting.image.provider}
                    onChange={(e) => {
                      const provider = e.target.value as StudioSettings['taskRouting']['image']['provider'];
                      const firstPreset = IMAGE_PRESETS[provider][0]?.id || '';
                      updateDraft((prev) => ({
                        ...prev,
                        taskRouting: {
                          ...prev.taskRouting,
                          image: { provider, model: firstPreset },
                        },
                      }));
                    }}
                    className={`${inputClass} disabled:opacity-65`}
                  >
                    <option value="gemini">Google Gemini Nano Banana</option>
                    <option value="openrouter">OpenRouter Image Models</option>
                    <option value="openai">OpenAI Images Direct</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">
                    Quick Preset
                  </label>
                  <select
                    value={
                      IMAGE_PRESETS[draft.taskRouting.image.provider].some(
                        (m) => m.id === draft.taskRouting.image.model
                      )
                        ? draft.taskRouting.image.model
                        : ''
                    }
                    onChange={(e) => {
                      const nextModel = e.target.value;
                      if (!nextModel) return;
                      updateDraftAndSave((prev) => ({
                        ...prev,
                        taskRouting: {
                          ...prev.taskRouting,
                          image: { ...prev.taskRouting.image, model: nextModel },
                        },
                      }));
                    }}
                    className={inputClass}
                  >
                    <option value="">Custom slug below...</option>
                    {IMAGE_PRESETS[draft.taskRouting.image.provider].map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-[#6E6E73] leading-snug">
                    Gemini &amp; GPT render raster characters, props, scenes &amp; thumbnails. Claude
                    Sonnet 5.5 authors Vector SVG art in the <strong>Vector / SVG</strong> route above.
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">
                    Image Model Slug Override
                  </label>
                  <input
                    type="text"
                    value={draft.taskRouting.image.model}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        taskRouting: {
                          ...prev.taskRouting,
                          image: { ...prev.taskRouting.image, model: e.target.value },
                        },
                      }))
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>

              {/* Voiceover TTS */}
              <div className="p-4 rounded-xl bg-[#FAFAFC] border border-[#E5E5EA] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[#161618]">Voiceover Speech TTS</div>
                  {draft.taskRouting.tts.provider === 'openrouter' && speechCatalog?.fetchedLive && (
                    <span className="text-[10px] font-mono text-[#15803D] font-semibold">
                      Live Catalog ({speechCatalog.voices.length} voices)
                    </span>
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">Provider</label>
                  <select
                    disabled={draft.routingMode !== 'custom-mix'}
                    value={draft.taskRouting.tts.provider}
                    onChange={(e) => {
                      const provider = e.target.value as StudioSettings['taskRouting']['tts']['provider'];
                      const firstPreset = TTS_PRESETS[provider][0]?.id || '';
                      updateDraft((prev) => ({
                        ...prev,
                        taskRouting: {
                          ...prev.taskRouting,
                          tts: {
                            provider,
                            model: firstPreset,
                            voiceId:
                              provider === 'openrouter'
                                ? 'nadine'
                                : provider === 'openai'
                                  ? 'onyx'
                                  : provider === 'elevenlabs'
                                    ? '21m00Tcm4TlvDq8ikWAM'
                                    : prev.defaults.primaryVoice,
                            styleTag: provider === 'openrouter' ? prev.taskRouting.tts.styleTag || '' : '',
                          },
                        },
                      }));
                    }}
                    className={`${inputClass} disabled:opacity-65`}
                  >
                    <option value="openrouter">OpenRouter Unified (HeyGen Voice 1 Turbo)</option>
                    <option value="elevenlabs">ElevenLabs Direct Studio Voices</option>
                    <option value="gemini">Google Gemini Native WAV TTS</option>
                    <option value="openai">OpenAI Audio Speech Direct</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">
                    Speech Model
                  </label>
                  <select
                    value={draft.taskRouting.tts.model}
                    onChange={(e) =>
                      updateDraftAndSave((prev) => ({
                        ...prev,
                        taskRouting: {
                          ...prev.taskRouting,
                          tts: { ...prev.taskRouting.tts, model: e.target.value },
                        },
                      }))
                    }
                    className={inputClass}
                  >
                    {(TTS_PRESETS[draft.taskRouting.tts.provider] || TTS_PRESETS.openrouter).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                {draft.taskRouting.tts.provider === 'openrouter' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#6E6E73] block">
                        Voice Selection <span className="text-[10px] text-[#15803D]">(Auto-saves)</span>
                      </label>
                      <select
                        value={draft.taskRouting.tts.voiceId || 'nadine'}
                        onChange={(e) =>
                          updateDraftAndSave((prev) => ({
                            ...prev,
                            taskRouting: {
                              ...prev.taskRouting,
                              tts: { ...prev.taskRouting.tts, voiceId: e.target.value },
                            },
                          }))
                        }
                        className={inputClass}
                      >
                        {(speechCatalog?.voices?.length
                          ? speechCatalog.voices
                          : HEYGEN_DEFAULT_VOICES
                        ).map((v) => (
                          <option key={v} value={v}>
                            {v.charAt(0).toUpperCase() + v.slice(1)}
                          </option>
                        ))}
                      </select>
                    </div>

                    {draft.taskRouting.tts.model.startsWith('heygen/') && (
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-[#6E6E73] block">
                          HeyGen Delivery Style <span className="text-[10px] text-[#15803D]">(Auto-saves)</span>
                        </label>
                        <select
                          value={draft.taskRouting.tts.styleTag || ''}
                          onChange={(e) =>
                            updateDraftAndSave((prev) => ({
                              ...prev,
                              taskRouting: {
                                ...prev.taskRouting,
                                tts: { ...prev.taskRouting.tts, styleTag: e.target.value },
                              },
                            }))
                          }
                          className={inputClass}
                        >
                          {HEYGEN_STYLE_TAGS.map((st) => (
                            <option key={st.id || 'default'} value={st.id}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#6E6E73] block">
                      Voice Name / ID
                    </label>
                    <input
                      type="text"
                      value={draft.taskRouting.tts.voiceId || ''}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          taskRouting: {
                            ...prev.taskRouting,
                            tts: { ...prev.taskRouting.tts, voiceId: e.target.value },
                          },
                        }))
                      }
                      placeholder="e.g. Charon, onyx, or ElevenLabs voice ID"
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                )}
              </div>

              {/* Selective AI Video Clips */}
              <div className="p-4 rounded-xl bg-[#FAFAFC] border border-[#E5E5EA] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[#161618]">
                    Selective AI Video Clips (Hero Shots)
                  </div>
                  <span className="text-[10px] font-mono text-[#D96B0B] font-semibold">
                    Async Poll Ready
                  </span>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">Provider</label>
                  <select
                    disabled={draft.routingMode !== 'custom-mix'}
                    value={draft.taskRouting.video?.provider || 'openrouter'}
                    onChange={(e) => {
                      const provider = e.target.value as 'openrouter' | 'gemini';
                      const firstPreset = VIDEO_PRESETS[provider][0]?.id || 'x-ai/grok-imagine-video-1.5-lite';
                      updateDraftAndSave((prev) => ({
                        ...prev,
                        taskRouting: {
                          ...prev.taskRouting,
                          video: { provider, model: firstPreset },
                        },
                      }));
                    }}
                    className={`${inputClass} disabled:opacity-65`}
                  >
                    <option value="openrouter">OpenRouter Unified Video API</option>
                    <option value="gemini">Google Gemini Direct (Omni Flash)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">
                    Video Model Preset <span className="text-[10px] text-[#15803D]">(Auto-saves)</span>
                  </label>
                  <select
                    value={
                      VIDEO_PRESETS[draft.taskRouting.video?.provider || 'openrouter'].some(
                        (m) => m.id === (draft.taskRouting.video?.model || 'x-ai/grok-imagine-video-1.5-lite')
                      )
                        ? draft.taskRouting.video?.model || 'x-ai/grok-imagine-video-1.5-lite'
                        : ''
                    }
                    onChange={(e) => {
                      if (!e.target.value) return;
                      updateDraftAndSave((prev) => ({
                        ...prev,
                        taskRouting: {
                          ...prev.taskRouting,
                          video: {
                            provider: prev.taskRouting.video?.provider || 'openrouter',
                            model: e.target.value,
                          },
                        },
                      }));
                    }}
                    className={inputClass}
                  >
                    <option value="">Custom video slug below...</option>
                    {VIDEO_PRESETS[draft.taskRouting.video?.provider || 'openrouter'].map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#6E6E73] block">
                    Video Model Slug Override
                  </label>
                  <input
                    type="text"
                    value={draft.taskRouting.video?.model || 'x-ai/grok-imagine-video-1.5-lite'}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        taskRouting: {
                          ...prev.taskRouting,
                          video: {
                            provider: prev.taskRouting.video?.provider || 'openrouter',
                            model: e.target.value,
                          },
                        },
                      }))
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Connected Provider Secrets Grid */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#161618]">
                03. Server Secret Keys &amp; Live Connection Diagnostics
              </h2>
              <span className="text-xs text-[#6E6E73]">
                Configure keys in AI Studio &rarr; Settings &rarr; Secrets
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {providers.map((prov) => {
                const test = testResults[prov.id];
                const isTesting = testingProvider === prov.id;
                return (
                  <div
                    key={prov.id}
                    className="bg-white border border-[#E5E5EA] rounded-2xl p-5 space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-[#161618] flex items-center gap-2">
                          {prov.label}
                        </div>
                        <p className="text-xs text-[#6E6E73] mt-1 leading-snug">
                          {prov.description}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-semibold shrink-0 ${
                          prov.configured ? 'text-[#15803D]' : 'text-[#86868B]'
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            prov.configured ? 'bg-[#16A34A]' : 'bg-[#D4D4D8]'
                          }`}
                        />
                        {prov.configured ? 'Secret Active' : 'Not Configured'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#52525B]">
                      {prov.capabilities.map((cap) => (
                        <span
                          key={cap}
                          className="px-2 py-0.5 rounded-md bg-[#F4F4F6] border border-[#E5E5EA]"
                        >
                          {cap}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F0F0F4]">
                      <div className="flex items-center gap-1.5">
                        <code className="font-mono text-[11px] font-semibold text-[#18181B] bg-[#F7F7F9] border border-[#E2E2E7] px-2 py-1 rounded-md">
                          {prov.envVar}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyEnvName(prov.envVar)}
                          title="Copy secret variable name"
                          className="p-1.5 rounded-md text-[#6E6E73] hover:text-[#161618] hover:bg-[#F4F4F6]"
                        >
                          {copiedEnv === prov.envVar ? (
                            <Check className="w-3.5 h-3.5 text-[#15803D]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <a
                          href={prov.docsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-medium text-[#6E6E73] hover:text-[#D96B0B] inline-flex items-center gap-1"
                        >
                          Get Key
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <button
                          type="button"
                          disabled={isTesting}
                          onClick={() => handleTest(prov.id)}
                          className="px-3 py-1.5 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] disabled:opacity-45 text-xs font-semibold text-[#18181B] inline-flex items-center gap-1.5"
                        >
                          <Sparkles className={`w-3 h-3 ${isTesting ? 'animate-spin' : ''}`} />
                          {isTesting ? 'Testing...' : 'Test Connection'}
                        </button>
                      </div>
                    </div>

                    {test && (
                      <div
                        className={`px-3 py-2 rounded-lg text-[11px] flex items-start gap-2 ${
                          test.ok
                            ? 'bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534]'
                            : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
                        }`}
                      >
                        {test.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        )}
                        <span className="flex-1 leading-snug">
                          {test.message}{' '}
                          <span className="font-mono opacity-75">({test.latencyMs}ms)</span>
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USAGE, COSTS & MODEL STATS */}
      {activeTab === 'usage' && (
        <div className="space-y-6">
          {/* Top KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E5E5EA] rounded-2xl p-5">
              <div className="text-xs text-[#6E6E73]">Estimated Total Spend</div>
              <div className="text-2xl font-bold text-[#161618] font-mono tabular-nums mt-1">
                ${stats.totalSpend.toFixed(3)}
              </div>
              <div className="text-[11px] text-[#86868B] mt-1">
                Across {stats.totalCalls} logged AI operations
              </div>
            </div>

            <div className="bg-white border border-[#E5E5EA] rounded-2xl p-5">
              <div className="text-xs text-[#6E6E73]">Channels &amp; Episodes</div>
              <div className="text-2xl font-bold text-[#161618] font-mono tabular-nums mt-1">
                {stats.channels} / {stats.episodes}
              </div>
              <div className="text-[11px] text-[#86868B] mt-1">
                {stats.totalScenes} authored storyboard shots
              </div>
            </div>

            <div className="bg-white border border-[#E5E5EA] rounded-2xl p-5">
              <div className="text-xs text-[#6E6E73]">Rendered MP4 Videos</div>
              <div className="text-2xl font-bold text-[#D96B0B] font-mono tabular-nums mt-1">
                {stats.renderedMp4s}
              </div>
              <div className="text-[11px] text-[#86868B] mt-1">
                {stats.voicedScenes} voiced scenes ready
              </div>
            </div>

            <div className="bg-white border border-[#E5E5EA] rounded-2xl p-5">
              <div className="text-xs text-[#6E6E73]">Active Routing Engine</div>
              <div className="text-sm font-bold text-[#161618] mt-2 truncate">
                {draft.routingMode === 'openrouter-unified'
                  ? 'OpenRouter All-In-One'
                  : draft.routingMode === 'custom-mix'
                    ? 'Custom Multi-Provider'
                    : 'Google Gemini Direct'}
              </div>
              <div className="text-[11px] text-[#15803D] font-medium mt-1">
                {configuredCount} server provider{configuredCount === 1 ? '' : 's'} active
              </div>
            </div>
          </div>

          {/* DiskBuddy-Style Segmented Model Usage Bar */}
          <div className="bg-white border border-[#E5E5EA] rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-[#161618]">Model Usage Breakdown</div>
              <div className="text-xs font-mono tabular-nums text-[#6E6E73]">
                {stats.totalCalls} calls · ${stats.totalSpend.toFixed(3)} est.
              </div>
            </div>

            {stats.modelBreakdown.length === 0 ? (
              <div className="text-xs text-[#86868B] py-4">
                No AI generation runs recorded yet. Generate a script, storyboard, or AI idea to populate model stats.
              </div>
            ) : (
              <>
                <div className="h-5 w-full rounded-lg bg-[#EFEFF3] overflow-hidden flex gap-0.5">
                  {stats.modelBreakdown.map((item, idx) => {
                    const pct = Math.max(4, (item.calls / Math.max(1, stats.totalCalls)) * 100);
                    return (
                      <div
                        key={item.model}
                        style={{
                          width: `${pct}%`,
                          backgroundColor: MODEL_COLORS[idx % MODEL_COLORS.length],
                        }}
                        title={`${item.model}: ${item.calls} calls ($${item.cost.toFixed(3)})`}
                        className="h-full first:rounded-l-lg last:rounded-r-lg"
                      />
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                  {stats.modelBreakdown.map((item, idx) => (
                    <div key={item.model} className="inline-flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: MODEL_COLORS[idx % MODEL_COLORS.length] }}
                      />
                      <span className="font-mono text-[#161618] font-medium">{item.model}</span>
                      <span className="text-[#6E6E73] font-mono tabular-nums">
                        {item.calls}x (${item.cost.toFixed(3)})
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Activity Log Table */}
          <div className="bg-white border border-[#E5E5EA] rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-6 py-4 border-b border-[#ECECF0] flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-bold text-[#161618]">Recent Studio Generation Log</div>
              <select
                value={logStageFilter}
                onChange={(e) => setLogStageFilter(e.target.value)}
                className="bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2.5 py-1.5 text-xs text-[#18181B]"
              >
                <option value="all">All Pipeline Stages</option>
                <option value="config">01. Direction / AI Ideas</option>
                <option value="script">02. Script, Cast &amp; Props</option>
                <option value="storyboard">03. Storyboard &amp; Images</option>
                <option value="audio">04. Voiceover Audio</option>
                <option value="render">06. MP4 Render</option>
                <option value="publish">Publishing Kit</option>
              </select>
            </div>

            {filteredLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#86868B]">
                No log entries match this filter.
              </div>
            ) : (
              <div className="divide-y divide-[#F0F0F4] max-h-[420px] overflow-y-auto">
                {filteredLogs.slice(0, 60).map((log) => (
                  <div
                    key={log.id}
                    className="px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAFAFC] text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenProject(log.projectId)}
                          className="font-semibold text-[#161618] hover:text-[#D96B0B] truncate"
                        >
                          {log.projectTitle}
                        </button>
                        <span className="font-mono text-[10px] uppercase text-[#6E6E73] bg-[#F4F4F6] px-1.5 py-0.5 rounded">
                          {log.stage}
                        </span>
                      </div>
                      <div className="text-[#52525B] leading-snug">{log.summary}</div>
                    </div>
                    <div className="text-right font-mono text-[11px] shrink-0">
                      <div className="text-[#27272A]">{log.model}</div>
                      <div className="text-[#86868B] tabular-nums">
                        ${Number(log.estimatedCostUsd || 0).toFixed(4)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CREATOR PROFILE & DEFAULTS */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-[#E5E5EA] rounded-2xl p-4 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
            <div>
              <h2 className="text-sm font-bold text-[#161618] flex items-center gap-1.5">
                <Sliders className="w-4 h-4 text-[#E57A17]" />
                Creator Profile &amp; New-Episode Defaults
              </h2>
              <p className="text-xs text-[#6E6E73] mt-0.5">
                Customize your workspace identity and default creative settings applied whenever you launch a new channel.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#27272A] block">
                  Studio / Creator Display Name
                </label>
                <input
                  type="text"
                  value={draft.profileName}
                  onChange={(e) =>
                    updateDraft((prev) => ({ ...prev, profileName: e.target.value }))
                  }
                  className={inputClass}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#27272A] block">
                  Studio Handle / Brand Tag
                </label>
                <input
                  type="text"
                  value={draft.studioHandle}
                  onChange={(e) =>
                    updateDraft((prev) => ({ ...prev, studioHandle: e.target.value }))
                  }
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#ECECF0]">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#27272A] block">
                  Default Character &amp; Scene Art Style
                </label>
                <PresetPreviewSelect
                  value={draft.defaults.characterArtStyle}
                  ariaLabel="Default Character and Scene Art Style"
                  options={CHARACTER_ART_STYLES.map<PresetPreviewOption<CharacterArtStyle>>((st) => ({
                    value: st.id,
                    label: st.label,
                    badge: st.badge,
                    subtitle: st.bestFor,
                    miniImage: st.previewMiniImage,
                    cardImage: st.previewCardImage,
                  }))}
                  onChange={(nextStyle) =>
                    updateDraft((prev) => ({
                      ...prev,
                      defaults: {
                        ...prev.defaults,
                        characterArtStyle: nextStyle,
                      },
                    }))
                  }
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#27272A] block">
                  Default Visual Asset Engine
                </label>
                <select
                  value={draft.defaults.assetVisualMode}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      defaults: {
                        ...prev.defaults,
                        assetVisualMode: e.target.value as AssetVisualMode,
                      },
                    }))
                  }
                  className={inputClass}
                >
                  <option value="premium-ai-image">Premium Full AI Images</option>
                  <option value="vector-svg">Fast Vector SVG</option>
                  <option value="external-byo">External Prompts + BYO Upload</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#27272A] block">
                  Default Aspect Ratio
                </label>
                <select
                  value={draft.defaults.aspectRatio}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      defaults: {
                        ...prev.defaults,
                        aspectRatio: e.target.value as AspectRatio,
                      },
                    }))
                  }
                  className={inputClass}
                >
                  <option value="16:9">16:9 YouTube Widescreen</option>
                  <option value="9:16">9:16 YouTube Shorts / Reels</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#27272A] block">
                  Default Narrator Voice
                </label>
                <select
                  value={draft.defaults.primaryVoice}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      defaults: {
                        ...prev.defaults,
                        primaryVoice: e.target.value as GeminiVoiceName,
                      },
                    }))
                  }
                  className={inputClass}
                >
                  {VOICE_PRESETS.map((v) => (
                    <option key={v.name} value={v.name}>
                      {v.name} — {v.vibe}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-[#E5E5EA] rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[#18181B] text-white font-bold text-base flex items-center justify-center">
                {draft.profileName
                  .split(/\s+/)
                  .map((w) => w[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase() || 'SD'}
              </div>
              <div>
                <div className="text-sm font-bold text-[#161618]">{draft.profileName}</div>
                <div className="text-xs text-[#6E6E73] font-mono">{draft.studioHandle}</div>
              </div>
            </div>
            <dl className="space-y-2 text-xs pt-3 border-t border-[#ECECF0]">
              <div className="flex justify-between">
                <dt className="text-[#6E6E73]">Active Routing</dt>
                <dd className="font-semibold text-[#161618]">{draft.routingMode}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#6E6E73]">Director Model</dt>
                <dd className="font-mono text-[#27272A]">{draft.taskRouting.director.model}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#6E6E73]">Image Model</dt>
                <dd className="font-mono text-[#27272A]">{draft.taskRouting.image.model}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#6E6E73]">OpenRouter Failover</dt>
                <dd className="font-medium text-[#161618]">
                  {draft.autoFallbackToOpenRouter ? 'Enabled' : 'Disabled'}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}

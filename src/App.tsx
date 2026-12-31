import { Component, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  PanelLeft,
  Plus,
  RefreshCw,
  Square,
  X,
} from 'lucide-react';
import type {
  AiProviderId,
  AiSuggestRequest,
  AiSuggestResponse,
  CharacterArtStyle,
  CharacterProfile,
  ProjectConfig,
  PropAsset,
  PropBlueprint,
  ProviderKeyStatus,
  SampleApproval,
  ScriptDocument,
  SettingsTabKey,
  StageKey,
  StoryScene,
  StyleId,
  StudioProject,
  StudioSettings,
  VaultMediaAsset,
  VectorAssetCategory,
} from './shared/types.ts';
import { formatTimecode, studioApi } from './lib/api.ts';
import {
  renderProjectInBrowser,
  type BrowserRenderQueueJob,
} from './lib/browserRenderer.ts';
import { isSupabaseConfigured, supabase, type AuthSession } from './lib/supabase.ts';
import { LandingAuthPage } from './components/LandingAuthPage.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { ProjectHub } from './components/ProjectHub.tsx';
import { NewProjectModal } from './components/NewProjectModal.tsx';
import { ConfigPanel } from './components/ConfigPanel.tsx';
import { ScriptCastStage } from './components/ScriptCastStage.tsx';
import { StoryboardStage } from './components/StoryboardStage.tsx';
import { AudioStudioStage } from './components/AudioStudioStage.tsx';
import { PreviewStage } from './components/PreviewStage.tsx';
import { RenderPublishStage } from './components/RenderPublishStage.tsx';
import { StudioSettingsPage } from './components/StudioSettingsPage.tsx';
import { StudioSetup } from './components/StudioSetup.tsx';

class StudioErrorBoundary extends Component<
  { children: ReactNode; onReset?: () => void },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode; onReset?: () => void }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Unexpected display error.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="max-w-lg mx-auto my-16 p-6 bg-white border border-[#E5E5EA] rounded-2xl text-center space-y-3">
          <div className="text-sm font-bold text-[#161618]">View recovered from an unexpected error</div>
          <p className="text-xs text-[#6E6E73]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              this.props.onReset?.();
            }}
            className="px-4 py-2 rounded-lg bg-[#F58216] hover:bg-[#E4730D] text-[#161618] font-semibold text-xs"
          >
            Reload Workspace
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const PIPELINE_STAGES: Array<{ key: StageKey; label: string }> = [
  { key: 'config', label: '01. Direction' },
  { key: 'script', label: '02. Script' },
  { key: 'storyboard', label: '03. Storyboard' },
  { key: 'audio', label: '04. Audio' },
  { key: 'preview', label: '05. Preview' },
  { key: 'render', label: '06. Render' },
];

export default function App() {
  // Supabase Auth session state (Landing Page shown until signed in)
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(isSupabaseConfigured);
  const [localBypassOpen, setLocalBypassOpen] = useState<boolean>(false);
  const [setupOpen, setSetupOpen] = useState(() => { try { return localStorage.getItem('tube-miner-setup-v1') !== 'done'; } catch { return true; } });

  const [projects, setProjects] = useState<StudioProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeStage, setActiveStage] = useState<StageKey>('config');

  // Responsive Side Panel state (desktop collapse + mobile slide-over drawer)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Studio BYOK / routing settings & profile page state
  const [studioSettings, setStudioSettings] = useState<StudioSettings | null>(null);
  const [providers, setProviders] = useState<ProviderKeyStatus[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabKey>('providers');
  const [savingSettings, setSavingSettings] = useState(false);

  // New project modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalInitialChannel, setModalInitialChannel] = useState<string | undefined>();
  const [modalInitialStyle, setModalInitialStyle] = useState<StyleId | undefined>();
  const [modalCloneId, setModalCloneId] = useState<string | undefined>();

  // Operation flags
  const [saving, setSaving] = useState(false);
  const [generatingScript, setGeneratingScript] = useState(false);
  const [generatingStoryboard, setGeneratingStoryboard] = useState(false);
  const [regeneratingSceneId, setRegeneratingSceneId] = useState<string | null>(null);
  const [batchAudioGenerating, setBatchAudioGenerating] = useState(false);
  const [batchAudioProgress, setBatchAudioProgress] = useState<{
    current: number;
    total: number;
    shotTitle: string;
  } | null>(null);
  const stopBatchAudioRef = useRef(false);
  const [voicingSceneId, setVoicingSceneId] = useState<string | null>(null);
  const [uploadingAudioSceneId, setUploadingAudioSceneId] = useState<string | null>(null);
  const [uploadingMasterAudio, setUploadingMasterAudio] = useState(false);
  const [creatingCharacter, setCreatingCharacter] = useState(false);
  const [creatingProp, setCreatingProp] = useState(false);
  const [creatingCustomVectorAsset, setCreatingCustomVectorAsset] = useState(false);
  const [buildingVectorSceneId, setBuildingVectorSceneId] = useState<string | null>(null);
  const [generatingCharImgId, setGeneratingCharImgId] = useState<string | null>(null);
  const [scoutingProps, setScoutingProps] = useState(false);
  const [forgingPropsBatch, setForgingPropsBatch] = useState(false);
  const [forgePropsProgress, setForgePropsProgress] = useState<{
    current: number;
    total: number;
    propName: string;
  } | null>(null);
  const [generatingPropImgId, setGeneratingPropImgId] = useState<string | null>(null);
  const [generatingSceneImgId, setGeneratingSceneImgId] = useState<string | null>(null);
  const [animatingVideoSceneId, setAnimatingVideoSceneId] = useState<string | null>(null);
  const resumingVideoJobsRef = useRef<Set<string>>(new Set());
  const [splittingBeats, setSplittingBeats] = useState(false);
  const [batchGeneratingSceneImgs, setBatchGeneratingSceneImgs] = useState(false);
  const [batchImgProgress, setBatchImgProgress] = useState<{
    current: number;
    total: number;
    shotTitle: string;
  } | null>(null);
  const stopBatchImgRef = useRef(false);
  const [renderingMp4, setRenderingMp4] = useState(false);
  const [renderQueueJob, setRenderQueueJob] = useState<BrowserRenderQueueJob | null>(null);
  const renderAbortRef = useRef<AbortController | null>(null);
  const [generatingKit, setGeneratingKit] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const showToast = useCallback((kind: 'success' | 'error', message: string) => {
    setToast({ kind, message });
    window.setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 5000);
  }, []);

  useEffect(() => {
    if (!supabase || !isSupabaseConfigured) {
      setAuthChecking(false);
      return;
    }
    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setAuthSession(data.session ?? null);
      setAuthChecking(false);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      setAuthSession(session ?? null);
      if (!session) {
        setProjects([]);
        setActiveProjectId(null);
        setSettingsOpen(false);
      }
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const canAccessWorkspace = isSupabaseConfigured ? Boolean(authSession) : localBypassOpen;

  const loadProjects = useCallback(async () => {
    setLoading(true);
    try {
      const { projects: list } = await studioApi.listProjects();
      setProjects(list);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load studio projects.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadSettings = useCallback(async () => {
    try {
      const payload = await studioApi.getSettings();
      setStudioSettings(payload.settings);
      setProviders(payload.providers);
    } catch {
      // Non-blocking: settings can be refreshed when opening the Settings view
    }
  }, []);

  useEffect(() => {
    if (!canAccessWorkspace) return;
    void loadProjects();
    void loadSettings();
  }, [canAccessWorkspace, authSession?.user?.id, loadProjects, loadSettings]);

  const handleSignOut = async () => {
    if (supabase && isSupabaseConfigured) {
      await supabase.auth.signOut();
    }
    setLocalBypassOpen(false);
    setProjects([]);
    setActiveProjectId(null);
    setSettingsOpen(false);
  };

  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileSidebarOpen]);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const upsertProject = useCallback((updated: StudioProject) => {
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === updated.id);
      const next = exists ? prev.map((p) => (p.id === updated.id ? updated : p)) : [updated, ...prev];
      return next.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    });
  }, []);

  // Auto-resume any OpenRouter AI video jobs persisted in Supabase (survives browser refresh / closed tabs!)
  useEffect(() => {
    if (!activeProject) return;
    const pendingScenes = activeProject.scenes.filter((s) => Boolean(s.pendingVideoJobId));
    if (pendingScenes.length === 0) return;

    for (const scene of pendingScenes) {
      const jobId = scene.pendingVideoJobId!;
      if (resumingVideoJobsRef.current.has(jobId)) continue;
      resumingVideoJobsRef.current.add(jobId);

      setAnimatingVideoSceneId(scene.id);
      showToast(
        'success',
        `Resuming in-flight AI video clip for Shot ${scene.index} (${scene.pendingVideoModel || 'OpenRouter'})...`
      );

      void studioApi
        .pollSceneVideoJob(activeProject.id, scene.id, jobId, {
          modelUsed: scene.pendingVideoModel,
          durationSec: scene.pendingVideoDurationSec,
          estimatedCostUsd: scene.pendingVideoCostUsd,
        })
        .then(({ project }) => {
          upsertProject(project);
          showToast('success', `Recovered completed AI video clip for Shot ${scene.index}!`);
        })
        .catch((err) => {
          showToast(
            'error',
            err instanceof Error
              ? err.message
              : `Could not recover pending video for Shot ${scene.index}.`
          );
          void loadProjects();
        })
        .finally(() => {
          resumingVideoJobsRef.current.delete(jobId);
          setAnimatingVideoSceneId((curr) => (curr === scene.id ? null : curr));
        });
    }
  }, [activeProject, upsertProject, showToast, loadProjects]);

  const openNewProjectModal = (opts?: { channel?: string; styleId?: StyleId; cloneId?: string }) => {
    setModalInitialChannel(opts?.channel);
    setModalInitialStyle(opts?.styleId);
    setModalCloneId(opts?.cloneId);
    setModalOpen(true);
  };

  const handleOpenSettings = (tab: SettingsTabKey = 'providers') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
    void loadSettings();
  };

  const handleSaveSettings = async (patch: Partial<StudioSettings>) => {
    setSavingSettings(true);
    try {
      const payload = await studioApi.updateSettings(patch);
      setStudioSettings(payload.settings);
      setProviders(payload.providers);
      showToast('success', 'Studio routing & profile settings saved.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save studio settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestProvider = async (provider: AiProviderId) => {
    try {
      const res = await studioApi.testProvider(provider);
      showToast(res.ok ? 'success' : 'error', res.message);
      await loadSettings();
      return res;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Provider connection check failed.';
      showToast('error', message);
      return { ok: false, provider, latencyMs: 0, message };
    }
  };

  const handleOpenProject = (id: string) => {
    setSettingsOpen(false);
    setActiveProjectId(id);
    const found = projects.find((p) => p.id === id);
    if (found) {
      if (found.renders.length > 0) setActiveStage('render');
      else if (found.scenes.length > 0) setActiveStage('storyboard');
      else if (found.script) setActiveStage('script');
      else setActiveStage('config');
    } else {
      setActiveStage('config');
    }
  };

  const handleCreateProject = async (payload: {
    title: string;
    config: Partial<ProjectConfig>;
    cloneFromId?: string;
  }) => {
    try {
      const { project } = await studioApi.createProject(payload);
      upsertProject(project);
      setModalOpen(false);
      setSettingsOpen(false);
      setActiveProjectId(project.id);
      setActiveStage('config');
      showToast('success', `Created "${project.title}" in ${project.config.channelName}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to create project.');
    }
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await studioApi.deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      if (activeProjectId === id) setActiveProjectId(null);
      showToast('success', 'Episode deleted.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to delete episode.');
    }
  };

  const handleDeleteChannel = async (channelName: string) => {
    const targets = projects.filter((p) => p.config.channelName === channelName);
    if (targets.length === 0) return;
    try {
      for (const proj of targets) {
        await studioApi.deleteProject(proj.id);
      }
      const deletedIds = new Set(targets.map((t) => t.id));
      setProjects((prev) => prev.filter((p) => !deletedIds.has(p.id)));
      if (activeProjectId && deletedIds.has(activeProjectId)) {
        setActiveProjectId(null);
      }
      showToast(
        'success',
        `Deleted channel "${channelName}" (${targets.length} episode${targets.length === 1 ? '' : 's'}).`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to delete channel.');
      void loadProjects();
    }
  };

  const handleUpdateScenePatch = async (sceneId: string, patch: Partial<StoryScene>) => {
    if (!activeProject) return;
    const nextScenes = activeProject.scenes.map((s) =>
      s.id === sceneId ? { ...s, ...patch } : s
    );
    try {
      const { project } = await studioApi.updateProject(activeProject.id, { scenes: nextScenes });
      upsertProject(project);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update scene settings.');
    }
  };

  const handleSaveConfig = async (title: string, config: ProjectConfig) => {
    if (!activeProject) return;
    setSaving(true);
    try {
      const { project } = await studioApi.updateProject(activeProject.id, { title, config });
      upsertProject(project);
      showToast('success', 'Direction configuration saved.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save configuration.');
    } finally {
      setSaving(false);
    }
  };

  const renderMissingCharacterPortraits = useCallback(
    async (proj: StudioProject) => {
      const missing = (proj.characters || []).filter(
        (c) =>
          !c.avatarImageUrl &&
          (c.artStyle || proj.config.characterArtStyle) !== 'classic-stickman'
      );
      if (missing.length === 0) return;

      let rendered = 0;
      let lastErr = '';
      for (const ch of missing) {
        setGeneratingCharImgId(ch.id);
        try {
          const { project: updatedProj } = await studioApi.generateCharacterImage(proj.id, ch.id);
          upsertProject(updatedProj);
          rendered++;
        } catch (err) {
          lastErr = err instanceof Error ? err.message : 'Character portrait render failed.';
          break;
        }
      }
      setGeneratingCharImgId(null);
      if (rendered > 0 && rendered === missing.length) {
        showToast('success', `Rendered full AI turnaround portraits for ${rendered} cast member(s).`);
      } else if (rendered > 0) {
        showToast('error', `Rendered ${rendered}/${missing.length} portraits. Remaining paused: ${lastErr}`);
      } else if (lastErr) {
        showToast('error', `AI character portrait failed: ${lastErr}`);
      }
    },
    [showToast, upsertProject]
  );

  const handleGenerateScript = async (overrideId?: string) => {
    const id = overrideId || activeProject?.id;
    if (!id) return;
    setGeneratingScript(true);
    try {
      const { project, portraitWarning } = await studioApi.generateScript(id);
      upsertProject(project);
      setActiveStage('script');
      if (portraitWarning) {
        showToast(
          'error',
          `Script saved, but AI character portrait failed (${portraitWarning}). Click "Gen AI Portrait" or check AI Provider Settings.`
        );
      } else if (project.config.assetVisualMode === 'vector-svg') {
        showToast('success', 'Script & cast saved! Scouting matching library & story SVGs...');
        setGeneratingScript(false);
        setScoutingProps(true);
        studioApi
          .scoutVectorAssets(project.id)
          .then(({ project: scouted }) => {
            upsertProject(scouted);
          })
          .catch(() => {
            // User can still manually click "AI Scout Kit" anytime
          })
          .finally(() => {
            setScoutingProps(false);
          });
        return;
      } else {
        const hasMoreMissing =
          project.config.assetVisualMode !== 'external-byo' &&
          project.characters.some(
            (c) =>
              !c.avatarImageUrl &&
              (c.artStyle || project.config.characterArtStyle) !== 'classic-stickman'
          );
        if (hasMoreMissing) {
          showToast('success', 'Script & cast generated! Rendering 2D/3D cast portraits...');
          setGeneratingScript(false);
          void renderMissingCharacterPortraits(project);
          return;
        }
        showToast('success', 'Generated script acts and full character cast sheet.');
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Script generation failed.');
    } finally {
      setGeneratingScript(false);
    }
  };

  const handleSaveConfigAndGenerateScript = async (title: string, config: ProjectConfig) => {
    if (!activeProject) return;
    await handleSaveConfig(title, config);
    await handleGenerateScript(activeProject.id);
  };

  const handleSaveScriptAndCast = async (
    script: ScriptDocument | null,
    characters: CharacterProfile[],
    props: PropAsset[]
  ) => {
    if (!activeProject) return;
    setSaving(true);
    try {
      const { project } = await studioApi.updateProject(activeProject.id, {
        script,
        characters,
        props,
      });
      upsertProject(project);
      showToast('success', 'Script, cast & side props saved.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save script.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCharacter = async (payload: {
    name?: string;
    role?: string;
    prompt: string;
    artStyle: CharacterArtStyle;
    styleReference?: string;
    isMainCharacter: boolean;
    referenceDataUrl?: string;
    generateAiImage?: boolean;
  }) => {
    if (!activeProject) return;
    setCreatingCharacter(true);
    try {
      const { project, character } = await studioApi.createCharacter(activeProject.id, {
        ...payload,
        generateFullImage: payload.generateAiImage,
      });
      upsertProject(project);
      showToast(
        'success',
        `Forged character "${character.name}"${character.avatarImageUrl ? ' with full AI portrait' : ''}.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Character creation failed.');
    } finally {
      setCreatingCharacter(false);
    }
  };

  const handleGenerateCharacterImage = async (
    charId: string,
    note?: string,
    styleReference?: string
  ) => {
    if (!activeProject) return;
    setGeneratingCharImgId(charId);
    try {
      const { project } = await studioApi.generateCharacterImage(
        activeProject.id,
        charId,
        note || styleReference
          ? { promptOverride: note, styleReference }
          : undefined
      );
      upsertProject(project);
      void refreshVaultAssets();
      showToast('success', 'Full AI character portrait rendered and linked for scene consistency.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Character portrait render failed.');
    } finally {
      setGeneratingCharImgId(null);
    }
  };

  const handleUploadCharacterImage = async (charId: string, dataUrl: string) => {
    if (!activeProject) return;
    setGeneratingCharImgId(charId);
    try {
      const { project, visionUpdated, visionSummary } = await studioApi.uploadCharacterImage(
        activeProject.id,
        charId,
        dataUrl
      );
      upsertProject(project);
      showToast(
        'success',
        visionUpdated && visionSummary
          ? `Uploaded art · ${visionSummary}`
          : 'Custom character artwork uploaded and linked for Prop Scout & Storyboard.'
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Character image upload failed.');
    } finally {
      setGeneratingCharImgId(null);
    }
  };

  const handleCreateProp = async (payload: {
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
  }) => {
    if (!activeProject) return;
    setCreatingProp(true);
    try {
      const { project, prop } = await studioApi.createProp(activeProject.id, {
        ...payload,
        generateFullImage: payload.generateAiImage,
      });
      upsertProject(project);
      showToast('success', `Created side prop "${prop.name}".`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Prop creation failed.');
    } finally {
      setCreatingProp(false);
    }
  };

  const handleSuggestCastAsset = async (
    kind: 'character' | 'prop',
    excludeNames: string[] = []
  ) => {
    if (!activeProject) return null;
    try {
      const { suggestion } = await studioApi.suggestCastAsset(
        activeProject.id,
        kind,
        excludeNames
      );
      return suggestion;
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'AI story suggestion failed.');
      return null;
    }
  };

  const [vaultAssets, setVaultAssets] = useState<VaultMediaAsset[]>([]);
  const [importingVaultId, setImportingVaultId] = useState<string | null>(null);

  const refreshVaultAssets = useCallback(async () => {
    try {
      const { assets } = await studioApi.listVaultAssets();
      setVaultAssets(assets);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    if (canAccessWorkspace) {
      void refreshVaultAssets();
    } else {
      setVaultAssets([]);
    }
  }, [canAccessWorkspace, refreshVaultAssets]);

  const handleImportVaultAsset = async (
    assetId: string,
    opts?: { asMainLead?: boolean; actNumbers?: number[] }
  ) => {
    if (!activeProject) return;
    setImportingVaultId(assetId);
    try {
      const { project, importedName, importedKind } = await studioApi.importVaultAsset(
        activeProject.id,
        { assetId, ...opts }
      );
      upsertProject(project);
      showToast(
        'success',
        `Added "${importedName}" (${importedKind === 'prop' ? 'Side Prop' : 'Cast'}) from your Vault ($0).`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not import Vault asset.');
    } finally {
      setImportingVaultId(null);
    }
  };

  const handleDeleteVaultAsset = async (assetId: string) => {
    try {
      const { assets } = await studioApi.deleteVaultAsset(assetId);
      setVaultAssets(assets);
      showToast('success', 'Removed asset from your Vault.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not delete Vault asset.');
    }
  };

  const handleScoutProps = async (): Promise<PropBlueprint[]> => {
    if (!activeProject) return [];
    setScoutingProps(true);
    try {
      const { blueprints } = await studioApi.scoutProps(activeProject.id);
      showToast(
        'success',
        `Scouted ${blueprints.length} story-connected prop blueprints across your Acts & Main Cast.`
      );
      return blueprints;
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Smart Prop Scout failed.');
      return [];
    } finally {
      setScoutingProps(false);
    }
  };

  const handleForgePropsBatch = async (blueprints: PropBlueprint[], generateImages: boolean) => {
    if (!activeProject || blueprints.length === 0) return;
    setForgingPropsBatch(true);
    let forgedTotal = 0;
    try {
      for (let i = 0; i < blueprints.length; i++) {
        const bp = blueprints[i];
        setForgePropsProgress({
          current: i + 1,
          total: blueprints.length,
          propName: bp.name || `Prop ${i + 1}`,
        });
        const { project, forgedCount } = await studioApi.forgePropsBatch(
          activeProject.id,
          [bp],
          generateImages
        );
        upsertProject(project);
        forgedTotal += forgedCount;
      }
      showToast(
        'success',
        `Forged ${forgedTotal} Act-linked prop(s) one-by-one and saved each to Supabase.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Batch prop forge failed.';
      showToast(
        'error',
        forgedTotal > 0
          ? `Forged & saved ${forgedTotal}/${blueprints.length} props before error: ${msg}`
          : msg
      );
    } finally {
      setForgingPropsBatch(false);
      setForgePropsProgress(null);
    }
  };

  const handleGeneratePropImage = async (
    propId: string,
    _note?: string,
    styleReference?: string
  ) => {
    if (!activeProject) return;
    setGeneratingPropImgId(propId);
    try {
      const { project } = await studioApi.generatePropImage(
        activeProject.id,
        propId,
        styleReference ? { styleReference } : undefined
      );
      upsertProject(project);
      void refreshVaultAssets();
      showToast('success', 'Full AI side prop artwork rendered.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Prop image generation failed.');
    } finally {
      setGeneratingPropImgId(null);
    }
  };

  const handleUploadPropImage = async (propId: string, dataUrl: string) => {
    if (!activeProject) return;
    setGeneratingPropImgId(propId);
    try {
      const { project } = await studioApi.uploadPropImage(activeProject.id, propId, dataUrl);
      upsertProject(project);
      showToast('success', 'Custom side prop artwork uploaded.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Prop image upload failed.');
    } finally {
      setGeneratingPropImgId(null);
    }
  };

  const handleSuggestIdea = async (req: AiSuggestRequest): Promise<AiSuggestResponse | null> => {
    if (!activeProject) return null;
    try {
      const { suggestion } = await studioApi.suggestIdea(activeProject.id, req);
      const count = suggestion.updatedFields.length;
      if (count === 0) {
        showToast('error', 'AI returned no updated text — please try again.');
        return null;
      }
      showToast(
        'success',
        `${suggestion.summary}${count > 1 ? ` (${count} linked boxes synced)` : ''}`
      );
      return suggestion;
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'AI suggestion failed.');
      return null;
    }
  };

  const renderSceneImagesProgressively = useCallback(
    async (proj: StudioProject, onlyMissing: boolean) => {
      const targets = proj.scenes.filter((s) => (onlyMissing ? !s.customImageUrl : true));
      if (targets.length === 0) {
        showToast('success', 'All storyboard shots already have full AI images.');
        return;
      }
      stopBatchImgRef.current = false;
      setBatchGeneratingSceneImgs(true);
      let renderedCount = 0;
      let consecutiveFailures = 0;
      let lastErrorMsg = '';

      try {
        for (let i = 0; i < targets.length; i++) {
          if (stopBatchImgRef.current) break;
          const sc = targets[i];
          setGeneratingSceneImgId(sc.id);
          setBatchImgProgress({
            current: i + 1,
            total: targets.length,
            shotTitle: sc.title || `Shot #${sc.index}`,
          });
          try {
            const { project: updatedProj } = await studioApi.generateSceneImage(proj.id, sc.id);
            upsertProject(updatedProj);
            renderedCount++;
            consecutiveFailures = 0;
          } catch (err) {
            lastErrorMsg = err instanceof Error ? err.message : 'Image render failed.';
            consecutiveFailures++;
            if (consecutiveFailures >= 2) {
              break;
            }
          }
        }

        if (stopBatchImgRef.current) {
          showToast('success', `Stopped after rendering ${renderedCount} of ${targets.length} AI scene frame(s).`);
        } else if (renderedCount === targets.length) {
          showToast('success', `Rendered full AI scene images for all ${renderedCount} shot(s).`);
        } else if (renderedCount > 0) {
          showToast(
            'error',
            `Rendered ${renderedCount}/${targets.length} shots. Remaining paused: ${lastErrorMsg}`
          );
        } else {
          showToast('error', lastErrorMsg || 'AI scene image rendering failed — check your image model/API key.');
        }
      } finally {
        setGeneratingSceneImgId(null);
        setBatchGeneratingSceneImgs(false);
        setBatchImgProgress(null);
      }
    },
    [showToast, upsertProject]
  );

  const handleStopBatchSceneImgs = () => {
    stopBatchImgRef.current = true;
  };

  const handleGenerateStoryboard = async () => {
    if (!activeProject) return;
    setGeneratingStoryboard(true);
    try {
      const isVector = activeProject.config.productionEngine === 'vector-animation';
      const acts = activeProject.script?.acts || [];

      if (acts.length > 0) {
        let latestProject = activeProject;
        let shouldRenderImages = false;
        for (let i = 0; i < acts.length; i++) {
          const actLabel = acts[i]?.title ? `: ${acts[i].title}` : '';
          showToast(
            'success',
            `Directing ${isVector ? 'Vector ' : ''}Storyboard — Act ${i + 1} of ${acts.length}${actLabel}...`
          );
          const { project, needsImageRender } = await studioApi.generateStoryboardAct(
            activeProject.id,
            i,
            i === 0
          );
          latestProject = project;
          if (needsImageRender) shouldRenderImages = true;
          upsertProject(project);
          if (i === 0) setActiveStage('storyboard');
        }
        if (shouldRenderImages && !isVector) {
          showToast(
            'success',
            `Directed ${latestProject.scenes.length} storyboard shots across ${acts.length} Act${acts.length === 1 ? '' : 's'}! Review or edit any shot, then click "Render All Missing" or generate images individually.`
          );
          return;
        }
        showToast(
          'success',
          `${isVector ? 'Choreographed' : 'Directed'} & saved all ${latestProject.scenes.length} ${isVector ? 'vector ' : ''}scenes across ${acts.length} Act${acts.length === 1 ? '' : 's'}!`
        );
        return;
      }

      const { project, needsImageRender } = await studioApi.generateStoryboard(activeProject.id);
      upsertProject(project);
      setActiveStage('storyboard');
      if (needsImageRender) {
        showToast(
          'success',
          `Directed ${project.scenes.length} storyboard shots! Review or edit prompts first, then click "Render All Missing" or generate images individually.`
        );
        return;
      }
      showToast('success', `Generated ${project.scenes.length} storyboard scenes with custom art.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Storyboard generation failed.');
    } finally {
      setGeneratingStoryboard(false);
    }
  };

  const handleSaveScenes = async (scenes: StoryScene[]) => {
    if (!activeProject) return;
    setSaving(true);
    try {
      const { project } = await studioApi.updateProject(activeProject.id, { scenes });
      upsertProject(project);
      showToast('success', 'Storyboard changes saved.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save scenes.');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateSceneArt = async (sceneId: string, note?: string) => {
    if (!activeProject) return;
    setRegeneratingSceneId(sceneId);
    try {
      const { project } = await studioApi.regenerateSceneArt(activeProject.id, sceneId, note);
      upsertProject(project);
      showToast('success', 'Scene illustration redrawn.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Art redraw failed.');
    } finally {
      setRegeneratingSceneId(null);
    }
  };

  const handleUploadSceneImage = async (sceneId: string, dataUrl: string) => {
    if (!activeProject) return;
    try {
      const { project } = await studioApi.uploadSceneImage(activeProject.id, sceneId, dataUrl);
      upsertProject(project);
      showToast('success', 'Custom image uploaded to scene & queued for Preview/MP4 render.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Image upload failed.');
    }
  };

  const handleGenerateSceneImage = async (sceneId: string, note?: string) => {
    if (!activeProject) return;
    setGeneratingSceneImgId(sceneId);
    try {
      const { project } = await studioApi.generateSceneImage(activeProject.id, sceneId, note);
      upsertProject(project);
      showToast('success', 'Full AI scene image rendered with active cast & prop consistency.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'AI scene image generation failed.');
    } finally {
      setGeneratingSceneImgId(null);
    }
  };

  const handleBuildVectorScene = async (
    sceneId: string,
    note?: string,
    sceneOverride?: Partial<StoryScene>
  ) => {
    if (!activeProject) return;
    setBuildingVectorSceneId(sceneId);
    try {
      const { project } = await studioApi.buildVectorScene(
        activeProject.id,
        sceneId,
        note,
        sceneOverride
      );
      upsertProject(project);
      showToast('success', 'Vector scene choreography updated with Storycraft 50 assets.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Vector scene build failed.');
    } finally {
      setBuildingVectorSceneId(null);
    }
  };

  const handleGenerateCustomVectorAsset = async (payload: {
    title?: string;
    category: VectorAssetCategory;
    prompt: string;
    suggestionId?: string;
    svgModel?: string;
    assignCharacterId?: string;
  }) => {
    if (!activeProject) return;
    setCreatingCustomVectorAsset(true);
    try {
      const { project, asset, modelUsed } = await studioApi.generateCustomVectorAsset(
        activeProject.id,
        payload
      );
      upsertProject(project);
      const shortModel = modelUsed ? modelUsed.replace(/^openrouter\//, '') : 'GPT-6.2 Astra';
      showToast('success', `Generated "${asset.title}" (${asset.category}) via ${shortModel} & saved to My Library!`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Custom SVG generation failed.');
    } finally {
      setCreatingCustomVectorAsset(false);
    }
  };

  const handleScoutVectorAssets = async () => {
    if (!activeProject) return;
    setScoutingProps(true);
    try {
      const { project } = await studioApi.scoutVectorAssets(activeProject.id);
      upsertProject(project);
      const count = project.vectorEpisodeAssets?.selectedAssetIds?.length || 0;
      const sugs = project.vectorEpisodeAssets?.suggestions?.length || 0;
      showToast('success', `Scouted ${count} matching library assets + ${sugs} custom suggestions!`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Vector Asset Scout failed.');
    } finally {
      setScoutingProps(false);
    }
  };

  const handleToggleEpisodeVectorAsset = async (assetId: string) => {
    if (!activeProject) return;
    const prev = activeProject.vectorEpisodeAssets || { selectedAssetIds: [], suggestions: [] };
    const exists = prev.selectedAssetIds.includes(assetId);
    const nextSelected = exists
      ? prev.selectedAssetIds.filter((id) => id !== assetId)
      : [assetId, ...prev.selectedAssetIds];
    const nextPlan = { ...prev, selectedAssetIds: nextSelected };
    // Optimistic update + persist
    upsertProject({ ...activeProject, vectorEpisodeAssets: nextPlan });
    try {
      const { project } = await studioApi.updateProject(activeProject.id, {
        vectorEpisodeAssets: nextPlan,
      });
      upsertProject(project);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update episode kit.');
    }
  };

  const handleGenerateSceneImagesBatch = async (onlyMissing: boolean) => {
    if (!activeProject) return;
    await renderSceneImagesProgressively(activeProject, onlyMissing);
  };

  const handleGenerateSceneVideo = async (
    sceneId: string,
    customMotionPrompt?: string,
    videoModel?: string
  ) => {
    if (!activeProject) return;
    setAnimatingVideoSceneId(sceneId);
    const chosenModel =
      videoModel ||
      studioSettings?.taskRouting.video?.model ||
      'x-ai/grok-imagine-video-1.5-lite';
    showToast('success', `Animating shot with ${chosenModel} via OpenRouter (30–90s)...`);
    try {
      const { project } = await studioApi.generateSceneVideo(activeProject.id, sceneId, {
        customMotionPrompt,
        videoModel: chosenModel,
      });
      upsertProject(project);
      showToast('success', 'Animated AI video clip generated and synced to Preview & MP4 render.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'AI video animation failed.');
    } finally {
      setAnimatingVideoSceneId(null);
    }
  };

  const handleUploadSceneVideo = async (sceneId: string, dataUrl: string, filename: string) => {
    if (!activeProject) return;
    setAnimatingVideoSceneId(sceneId);
    try {
      const { project } = await studioApi.uploadSceneVideo(
        activeProject.id,
        sceneId,
        dataUrl,
        filename
      );
      upsertProject(project);
      showToast('success', `Uploaded "${filename}" and attached to shot timeline.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Video clip upload failed.');
    } finally {
      setAnimatingVideoSceneId(null);
    }
  };

  const handleRemoveSceneVideo = async (sceneId: string) => {
    if (!activeProject) return;
    try {
      const { project } = await studioApi.removeSceneVideo(activeProject.id, sceneId);
      upsertProject(project);
      showToast('success', 'Reverted shot to Tier 1 continuous motion graphics.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to remove video clip.');
    }
  };

  const handleSplitLongScenes = async () => {
    if (!activeProject) return;
    setSplittingBeats(true);
    try {
      const { project, splitCount, usedAiDirector } = await studioApi.splitLongScenes(
        activeProject.id,
        7.5
      );
      upsertProject(project);
      if (splitCount > 0) {
        showToast(
          'success',
          usedAiDirector
            ? `AI Director expanded ${splitCount} long shot(s) into ${project.scenes.length} distinct visual beats with unique shot grammar & prompts. Click "Render Missing AI Images" to paint the new beats!`
            : `Expanded ${splitCount} long shot(s) into ${project.scenes.length} visual beats with varied shot grammar & motion.`
        );
      } else {
        showToast('success', 'All scenes are already 7.5 seconds or shorter — pacing looks crisp!');
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to split long scenes.');
    } finally {
      setSplittingBeats(false);
    }
  };

  const handleUpdateConfigPatch = async (patch: Partial<ProjectConfig>) => {
    if (!activeProject) return;
    try {
      const { project } = await studioApi.updateProject(activeProject.id, {
        config: { ...activeProject.config, ...patch },
      });
      upsertProject(project);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save motion setting.');
    }
  };

  const handleGenerateSceneAudio = async (sceneId: string) => {
    if (!activeProject) return;
    setVoicingSceneId(sceneId);
    try {
      const { project } = await studioApi.generateSceneAudio(activeProject.id, sceneId);
      upsertProject(project);
      showToast('success', 'Voiceover WAV generated and synced to scene duration.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Voiceover generation failed.');
    } finally {
      setVoicingSceneId(null);
    }
  };

  const handleStopBatchAudio = () => {
    stopBatchAudioRef.current = true;
  };

  const handleGenerateAudioBatch = async (onlyMissing: boolean) => {
    if (!activeProject) return;
    const targets = activeProject.scenes.filter((s) => (onlyMissing ? !s.audioUrl : true));
    if (targets.length === 0) {
      showToast('success', 'All scenes already have voiceovers.');
      return;
    }

    stopBatchAudioRef.current = false;
    setBatchAudioGenerating(true);
    let voicedTotal = 0;

    try {
      for (let i = 0; i < targets.length; i++) {
        if (stopBatchAudioRef.current) break;
        const scene = targets[i];
        setVoicingSceneId(scene.id);
        setBatchAudioProgress({
          current: i + 1,
          total: targets.length,
          shotTitle: scene.title || `Shot ${scene.index}`,
        });
        const { project } = await studioApi.generateSceneAudio(activeProject.id, scene.id);
        upsertProject(project);
        voicedTotal++;
      }

      if (stopBatchAudioRef.current) {
        showToast(
          'success',
          `Stopped after voicing & saving ${voicedTotal}/${targets.length} scene(s).`
        );
      } else {
        showToast(
          'success',
          `Generated & saved WAV voiceovers for ${voicedTotal} scene(s) one-by-one.`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Batch voiceover generation failed.';
      showToast(
        'error',
        voicedTotal > 0
          ? `Saved ${voicedTotal}/${targets.length} voiceover(s) before error: ${msg}`
          : msg
      );
    } finally {
      setBatchAudioGenerating(false);
      setBatchAudioProgress(null);
      setVoicingSceneId(null);
    }
  };

  const handleUploadSceneAudio = async (sceneId: string, dataUrl: string, filename: string) => {
    if (!activeProject) return;
    setUploadingAudioSceneId(sceneId);
    try {
      const { project } = await studioApi.uploadSceneAudio(
        activeProject.id,
        sceneId,
        dataUrl,
        filename
      );
      upsertProject(project);
      showToast('success', `Uploaded "${filename}" & converted to 24kHz studio WAV.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Audio upload failed.');
    } finally {
      setUploadingAudioSceneId(null);
    }
  };

  const handleUploadMasterAudio = async (dataUrl: string, filename: string) => {
    if (!activeProject) return;
    setUploadingMasterAudio(true);
    try {
      const { project } = await studioApi.uploadMasterAudio(activeProject.id, dataUrl, filename);
      upsertProject(project);
      showToast('success', `Uploaded master narration "${filename}" for full-episode mixing.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Master audio upload failed.');
    } finally {
      setUploadingMasterAudio(false);
    }
  };

  const handleDeleteMasterAudio = async () => {
    if (!activeProject) return;
    try {
      const { project } = await studioApi.deleteMasterAudio(activeProject.id);
      upsertProject(project);
      showToast('success', 'Removed master audio override — using per-scene audio tracks.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to remove master audio.');
    }
  };

  const handleUpdateSampleApproval = async (sampleApproval: SampleApproval) => {
    if (!activeProject) return;
    setSaving(true);
    try {
      const { project } = await studioApi.updateProject(activeProject.id, { sampleApproval });
      upsertProject(project);
      showToast(
        'success',
        sampleApproval.approved
          ? 'Sample preview approved — final MP4 render unlocked.'
          : 'Sample approval revoked.'
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update approval gate.');
    } finally {
      setSaving(false);
    }
  };

  const handleRenderMp4 = async () => {
    if (!activeProject) return;
    setRenderingMp4(true);
    try {
      const { project } = await studioApi.renderMp4(activeProject.id);
      upsertProject(project);
      setActiveStage('render');
      showToast('success', 'Final MP4 video rendered and ready for download.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'MP4 render failed.');
    } finally {
      setRenderingMp4(false);
    }
  };

  const handleCancelBrowserRender = useCallback(() => {
    renderAbortRef.current?.abort();
    renderAbortRef.current = null;
    setRenderQueueJob((curr) => (curr?.status === 'rendering' ? null : curr));
    showToast('success', 'Background MP4 render cancelled.');
  }, [showToast]);

  const handleStartBrowserRender = useCallback(
    (targetProject: StudioProject) => {
      if (
        renderQueueJob?.status === 'rendering' ||
        renderQueueJob?.status === 'uploading'
      ) {
        showToast('error', 'Another video is already rendering in the background queue.');
        return;
      }

      // Clean up any previous local blob URL before starting a new render
      if (renderQueueJob?.result?.objectUrl) {
        URL.revokeObjectURL(renderQueueJob.result.objectUrl);
      }

      const controller = new AbortController();
      renderAbortRef.current = controller;
      const jobId = `q_${Date.now().toString(36)}`;

      setRenderQueueJob({
        id: jobId,
        projectId: targetProject.id,
        projectTitle: targetProject.title,
        aspectRatio: targetProject.config.aspectRatio,
        status: 'rendering',
        progress: {
          phase: 'loading',
          percent: 2,
          currentSceneIndex: 0,
          totalScenes: targetProject.scenes.length,
          elapsedSec: 0,
          totalSec: 0,
          encoderLabel: 'WebCodecs H.264 MP4 (Offline CFR)',
          detail: 'Initializing offline WebCodecs encoder...',
        },
        startedAt: new Date().toISOString(),
      });

      void (async () => {
        try {
          const result = await renderProjectInBrowser(targetProject, {
            signal: controller.signal,
            onProgress: (p) => {
              setRenderQueueJob((curr) =>
                curr && curr.id === jobId ? { ...curr, progress: p } : curr
              );
            },
          });

          // Upload finished H.264 MP4 straight to Supabase Storage & update episode status to "rendered"
          setRenderQueueJob((curr) =>
            curr && curr.id === jobId
              ? { ...curr, status: 'uploading', result }
              : curr
          );

          try {
            const { project: updated } = await studioApi.saveBrowserRender(targetProject.id, {
              blob: result.blob,
              fileExt: result.fileExt,
              durationSec: result.durationSec,
              resolution: result.resolutionLabel,
              aspectRatio: targetProject.config.aspectRatio,
              fileSizeBytes: result.fileSizeBytes,
            });
            upsertProject(updated);
            setRenderQueueJob((curr) =>
              curr && curr.id === jobId
                ? { ...curr, status: 'completed', result }
                : curr
            );
            showToast(
              'success',
              `MP4 render for "${targetProject.title}" complete & saved to your project builds!`
            );
          } catch (saveErr) {
            const saveMsg =
              saveErr instanceof Error ? saveErr.message : 'Cloud upload failed';
            setRenderQueueJob((curr) =>
              curr && curr.id === jobId
                ? {
                    ...curr,
                    status: 'completed',
                    result,
                    error: `Rendered cleanly (ready to download), but cloud backup failed: ${saveMsg}`,
                  }
                : curr
            );
          }
        } catch (err) {
          if (controller.signal.aborted) {
            setRenderQueueJob((curr) => (curr && curr.id === jobId ? null : curr));
            return;
          }
          const msg = err instanceof Error ? err.message : 'Browser MP4 render failed.';
          setRenderQueueJob((curr) =>
            curr && curr.id === jobId ? { ...curr, status: 'error', error: msg } : curr
          );
          showToast('error', msg);
        } finally {
          if (renderAbortRef.current === controller) {
            renderAbortRef.current = null;
          }
        }
      })();
    },
    [renderQueueJob, showToast, upsertProject]
  );

  const handleGeneratePublishingKit = async (
    thumbnailAspectRatio?: '16:9' | '9:16',
    revisionNote?: string
  ) => {
    if (!activeProject) return;
    setGeneratingKit(true);
    try {
      const { project } = await studioApi.generatePublishingKit(
        activeProject.id,
        thumbnailAspectRatio,
        revisionNote
      );
      upsertProject(project);
      showToast(
        'success',
        revisionNote?.trim()
          ? 'Updated YouTube Publishing Kit & Thumbnail with your requested changes.'
          : `YouTube ${thumbnailAspectRatio === '9:16' ? 'Shorts (9:16)' : 'Long-Form (16:9)'} thumbnail & publishing kit generated.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Publishing kit generation failed.');
    } finally {
      setGeneratingKit(false);
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen w-full bg-[#FAF9F6] text-[#141416] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#141416] flex items-center justify-center shadow-sm">
            <Film className="w-5 h-5 text-[#F58216] animate-pulse" />
          </div>
          <div className="text-xs font-mono text-[#6E6D68]">Verifying studio session...</div>
        </div>
      </div>
    );
  }

  if (!canAccessWorkspace) {
    return <LandingAuthPage onEnterLocalDemo={() => setLocalBypassOpen(true)} />;
  }
  if (setupOpen) {
    return <StudioSetup onExit={() => void handleSignOut()} onDone={() => { try { localStorage.setItem('tube-miner-setup-v1', 'done'); } catch {} setSetupOpen(false); void loadProjects(); void loadSettings(); }} />;
  }

  return (
    <div className="h-[100dvh] w-full overflow-hidden bg-[#F7F7F9] text-[#18181B] flex">
      {/* Persistent Soft-Matte Project Hierarchy Sidebar (Collapsible on Desktop, Slide-Over Drawer on Mobile) */}
      <Sidebar
        projects={projects}
        activeProjectId={activeProjectId}
        isSettingsOpen={settingsOpen}
        isCollapsedDesktop={sidebarCollapsed}
        isMobileOpen={mobileSidebarOpen}
        studioSettings={studioSettings}
        providers={providers}
        authUserEmail={authSession?.user?.email ?? null}
        onSignOut={handleSignOut}
        onSelectHub={() => {
          setSettingsOpen(false);
          setActiveProjectId(null);
        }}
        onSelectProject={handleOpenProject}
        onOpenNewProject={(channel) => openNewProjectModal({ channel })}
        onOpenSettings={handleOpenSettings}
        onToggleDesktopCollapse={() => setSidebarCollapsed((v) => !v)}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onDeleteProject={handleDeleteProject}
        onDeleteChannel={handleDeleteChannel}
      />

      {/* Main Studio Viewport */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Clean 3-Zone Top Bar (Crisp white surface + macOS bottom underline tabs) */}
        <header className="h-14 shrink-0 px-3 sm:px-6 border-b border-[#E5E5EA] bg-white flex items-center justify-between gap-2.5 sm:gap-6">
          {/* Zone 1: Side Panel Toggle + Contextual Breadcrumb */}
          <div className="flex items-center gap-2 text-xs text-[#6E6E73] min-w-0 flex-1 sm:flex-initial">
            {/* Mobile Drawer Open Button */}
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              title="Open navigation panel"
              aria-label="Open navigation panel"
              className="lg:hidden h-9 w-9 -ml-1 rounded-lg border border-[#E5E5EA] bg-[#F7F7F9] hover:bg-[#EFEFF3] text-[#18181B] flex items-center justify-center shrink-0 transition-colors"
            >
              <PanelLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setActiveProjectId(null);
              }}
              title="Tube Miner Home"
              className="lg:hidden h-7 w-7 rounded-md flex items-center justify-center shrink-0"
            >
              <img
                src="/brand/side-menu-icon.webp"
                alt="Tube Miner"
                className="h-6 w-6 object-contain"
              />
            </button>

            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setActiveProjectId(null);
              }}
              className="hover:text-[#161618] font-medium transition-colors whitespace-nowrap shrink-0"
            >
              Projects
            </button>
            {settingsOpen ? (
              <>
                <span aria-hidden="true">/</span>
                <span className="text-[#161618] font-semibold truncate">
                  Studio Settings
                </span>
              </>
            ) : (
              activeProject && (
                <>
                  <span aria-hidden="true" className="hidden sm:inline">/</span>
                  <span className="hidden sm:inline truncate max-w-[140px]">
                    {activeProject.config.channelName}
                  </span>
                  <span aria-hidden="true">/</span>
                  <span className="text-[#161618] font-semibold truncate max-w-[150px] sm:max-w-[240px]">
                    {activeProject.title}
                  </span>
                </>
              )
            )}
          </div>

          {/* Zone 2: Single-line Pipeline Stage Navigation (Crisp DiskBuddy underline style) */}
          {settingsOpen ? (
            <div className="hidden md:flex items-center gap-4 text-xs text-[#6E6E73]">
              <span className="whitespace-nowrap">
                Routing:{' '}
                <strong className="text-[#161618] font-semibold">
                  {studioSettings?.routingMode === 'openrouter-unified'
                    ? 'OpenRouter All-In-One'
                    : studioSettings?.routingMode === 'custom-mix'
                    ? 'Custom Per-Task Mix'
                    : 'Google Gemini Direct'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">
                {providers.filter((p) => p.configured).length}/{providers.length || 5} Server Keys Ready
              </span>
            </div>
          ) : activeProject ? (
            <nav className="hidden lg:flex items-center gap-5 text-xs font-medium">
              {PIPELINE_STAGES.map((stage) => {
                const isCurrent = activeStage === stage.key;
                return (
                  <button
                    key={stage.key}
                    type="button"
                    onClick={() => setActiveStage(stage.key)}
                    className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      isCurrent
                        ? 'border-[#161618] text-[#161618] font-semibold'
                        : 'border-transparent text-[#6E6E73] hover:text-[#161618]'
                    }`}
                  >
                    {stage.label}
                  </button>
                );
              })}
            </nav>
          ) : (
            <div className="hidden md:flex items-center gap-5 text-xs text-[#6E6E73]">
              <span className="whitespace-nowrap">22 Styles (A1–E6)</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">Multi-Provider BYOK</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">WebCodecs MP4</span>
            </div>
          )}

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            {!settingsOpen && activeProject ? (
              <button
                type="button"
                onClick={() => setActiveStage('render')}
                className="px-3 sm:px-3.5 py-2 rounded-lg bg-[#F58216] hover:bg-[#E4730D] text-[#161618] font-semibold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Film className="w-3.5 h-3.5" />
                <span className="sm:hidden">Render</span>
                <span className="hidden sm:inline">Render &amp; Export</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openNewProjectModal()}
                className="px-3 sm:px-3.5 py-2 rounded-lg bg-[#F58216] hover:bg-[#E4730D] text-[#161618] font-semibold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="sm:hidden">New</span>
                <span className="hidden sm:inline">New Project</span>
              </button>
            )}
          </div>
        </header>

        {/* Compact Stage Switcher for narrow screens when inside a project */}
        {!settingsOpen && activeProject && (
          <div className="lg:hidden px-3 py-2 border-b border-[#E5E5EA] bg-white flex items-center gap-1.5 overflow-x-auto shrink-0">
            {PIPELINE_STAGES.map((stage) => (
              <button
                key={stage.key}
                type="button"
                onClick={() => setActiveStage(stage.key)}
                className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap shrink-0 transition-colors ${
                  activeStage === stage.key
                    ? 'bg-[#18181B] text-white font-semibold'
                    : 'bg-[#F4F4F7] text-[#52525B] hover:text-[#161618]'
                }`}
              >
                {stage.label}
              </button>
            ))}
          </div>
        )}

        {/* Scrollable Content Viewport */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden">
          {loading ? (
            <div className="max-w-[1320px] mx-auto px-4 sm:px-8 py-8 sm:py-12 space-y-4">
              <div className="h-8 w-64 bg-[#E8E8EE] rounded-lg animate-pulse" />
              <div className="h-36 w-full bg-[#EFEFF3] rounded-2xl animate-pulse" />
              <div className="h-64 w-full bg-[#EFEFF3] rounded-2xl animate-pulse" />
            </div>
          ) : settingsOpen && studioSettings ? (
            <StudioSettingsPage
              settings={studioSettings}
              providers={providers}
              projects={projects}
              activeTab={settingsTab}
              saving={savingSettings}
              onChangeTab={setSettingsTab}
              onSaveSettings={handleSaveSettings}
              onRefreshSettings={loadSettings}
              onOpenSetup={() => setSetupOpen(true)}
              onTestProvider={handleTestProvider}
              onBackToHub={() => {
                setSettingsOpen(false);
                setActiveProjectId(null);
              }}
              onOpenProject={handleOpenProject}
            />
          ) : !activeProject ? (
            <ProjectHub
              projects={projects}
              onOpenProject={handleOpenProject}
              onCreateNew={(styleId) => openNewProjectModal({ styleId })}
              onCloneNextEpisode={(proj) => openNewProjectModal({ cloneId: proj.id })}
              onDeleteProject={handleDeleteProject}
              onDeleteChannel={handleDeleteChannel}
            />
          ) : (
            <>
              {activeStage === 'config' && (
                <ConfigPanel
                  key={activeProject.id}
                  project={activeProject}
                  studioSettings={studioSettings}
                  saving={saving}
                  generating={generatingScript}
                  onSave={handleSaveConfig}
                  onSaveAndGenerateScript={handleSaveConfigAndGenerateScript}
                  onSuggestIdea={handleSuggestIdea}
                  onOpenSettings={() => {
                    setSettingsTab('providers');
                    setSettingsOpen(true);
                  }}
                />
              )}

              {activeStage === 'script' && (
                <ScriptCastStage
                  project={activeProject}
                  generating={generatingScript}
                  saving={saving}
                  creatingCharacter={creatingCharacter}
                  creatingProp={creatingProp}
                  creatingCustomVectorAsset={creatingCustomVectorAsset}
                  scoutingVectorAssets={scoutingProps}
                  generatingCharImgId={generatingCharImgId}
                  scoutingProps={scoutingProps}
                  forgingPropsBatch={forgingPropsBatch}
                  forgePropsProgress={forgePropsProgress}
                  generatingPropImgId={generatingPropImgId}
                  onGenerateScript={() => handleGenerateScript()}
                  onSaveScriptAndCast={handleSaveScriptAndCast}
                  onCreateCharacter={handleCreateCharacter}
                  onGenerateCharacterImage={handleGenerateCharacterImage}
                  onRenderAllCharacterPortraits={() =>
                    activeProject ? renderMissingCharacterPortraits(activeProject) : Promise.resolve()
                  }
                  onUploadCharacterImage={handleUploadCharacterImage}
                  onCreateProp={handleCreateProp}
                  onSuggestCastAsset={handleSuggestCastAsset}
                  vaultAssets={vaultAssets}
                  importingVaultId={importingVaultId}
                  onImportVaultAsset={handleImportVaultAsset}
                  onDeleteVaultAsset={handleDeleteVaultAsset}
                  onRefreshVault={refreshVaultAssets}
                  onGenerateCustomVectorAsset={handleGenerateCustomVectorAsset}
                  onScoutVectorAssets={handleScoutVectorAssets}
                  onToggleEpisodeVectorAsset={handleToggleEpisodeVectorAsset}
                  onScoutProps={handleScoutProps}
                  onForgePropsBatch={handleForgePropsBatch}
                  onGeneratePropImage={handleGeneratePropImage}
                  onUploadPropImage={handleUploadPropImage}
                  onSuggestIdea={handleSuggestIdea}
                  onAdvanceToStoryboard={() => setActiveStage('storyboard')}
                />
              )}

              {activeStage === 'storyboard' && (
                <StudioErrorBoundary onReset={() => void loadProjects()}>
                  <StoryboardStage
                    project={activeProject}
                    generating={generatingStoryboard}
                    regeneratingSceneId={regeneratingSceneId}
                    generatingSceneImgId={generatingSceneImgId}
                    buildingVectorSceneId={buildingVectorSceneId}
                    animatingVideoSceneId={animatingVideoSceneId}
                    splittingBeats={splittingBeats}
                    batchGeneratingSceneImgs={batchGeneratingSceneImgs}
                    batchImgProgress={batchImgProgress}
                    onStopBatchSceneImgs={handleStopBatchSceneImgs}
                    saving={saving}
                    onGenerateStoryboard={handleGenerateStoryboard}
                    onSaveScenes={handleSaveScenes}
                    onRegenerateSceneArt={handleRegenerateSceneArt}
                    onGenerateSceneImage={handleGenerateSceneImage}
                    onBuildVectorScene={handleBuildVectorScene}
                    onGenerateSceneImagesBatch={handleGenerateSceneImagesBatch}
                    onUploadSceneImage={handleUploadSceneImage}
                    defaultVideoModel={studioSettings?.taskRouting?.video?.model}
                    onGenerateSceneVideo={handleGenerateSceneVideo}
                    onUploadSceneVideo={handleUploadSceneVideo}
                    onRemoveSceneVideo={handleRemoveSceneVideo}
                    onSplitLongScenes={handleSplitLongScenes}
                    onSuggestIdea={handleSuggestIdea}
                    onAdvanceToAudio={() => setActiveStage('audio')}
                  />
                </StudioErrorBoundary>
              )}

              {activeStage === 'audio' && (
                <AudioStudioStage
                  project={activeProject}
                  batchGenerating={batchAudioGenerating}
                  batchAudioProgress={batchAudioProgress}
                  onStopBatchAudio={handleStopBatchAudio}
                  voicingSceneId={voicingSceneId}
                  uploadingAudioSceneId={uploadingAudioSceneId}
                  uploadingMasterAudio={uploadingMasterAudio}
                  onGenerateBatchAudio={handleGenerateAudioBatch}
                  onGenerateSceneAudio={handleGenerateSceneAudio}
                  onUploadSceneAudio={handleUploadSceneAudio}
                  onUploadMasterAudio={handleUploadMasterAudio}
                  onDeleteMasterAudio={handleDeleteMasterAudio}
                  onAdvanceToPreview={() => setActiveStage('preview')}
                />
              )}

              {activeStage === 'preview' && (
                <PreviewStage
                  project={activeProject}
                  saving={saving}
                  animatingVideoSceneId={animatingVideoSceneId}
                  splittingBeats={splittingBeats}
                  defaultVideoModel={studioSettings?.taskRouting?.video?.model}
                  onUpdateConfigPatch={handleUpdateConfigPatch}
                  onUpdateScenePatch={handleUpdateScenePatch}
                  onGenerateSceneVideo={handleGenerateSceneVideo}
                  onUploadSceneVideo={handleUploadSceneVideo}
                  onRemoveSceneVideo={handleRemoveSceneVideo}
                  onSplitLongScenes={handleSplitLongScenes}
                  onUpdateSampleApproval={handleUpdateSampleApproval}
                  onAdvanceToRender={() => setActiveStage('render')}
                />
              )}

              {activeStage === 'render' && (
                <RenderPublishStage
                  project={activeProject}
                  rendering={renderingMp4}
                  generatingKit={generatingKit}
                  activeRenderJob={renderQueueJob}
                  onStartBrowserRender={handleStartBrowserRender}
                  onCancelBrowserRender={handleCancelBrowserRender}
                  onRenderMp4={handleRenderMp4}
                  onGeneratePublishingKit={handleGeneratePublishingKit}
                  onGoToPreviewGate={() => setActiveStage('preview')}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* New Project Modal */}
      {modalOpen && (
        <NewProjectModal
          existingProjects={projects}
          initialChannel={modalInitialChannel}
          initialStyleId={modalInitialStyle}
          initialCloneId={modalCloneId}
          onClose={() => setModalOpen(false)}
          onSubmit={handleCreateProject}
        />
      )}

      {/* Persistent Floating Render Queue Toast (stays active while user works on other tasks/projects!) */}
      {renderQueueJob && (
        <div
          role="status"
          className={`fixed right-3 left-3 sm:left-auto sm:right-5 z-[60] sm:w-[370px] rounded-2xl border bg-white shadow-[0_18px_48px_rgba(0,0,0,0.16)] overflow-hidden transition-all ${
            toast ? 'bottom-20 sm:bottom-20' : 'bottom-4 sm:bottom-5'
          } ${
            renderQueueJob.status === 'error'
              ? 'border-[#FECACA]'
              : renderQueueJob.status === 'completed'
                ? 'border-[#A7F3D0]'
                : 'border-[#FED7AA]'
          }`}
        >
          <div className="px-3.5 py-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {renderQueueJob.status === 'rendering' || renderQueueJob.status === 'uploading' ? (
                  <span className="w-7 h-7 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-[#EA580C] flex items-center justify-center shrink-0">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  </span>
                ) : renderQueueJob.status === 'completed' ? (
                  <span className="w-7 h-7 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                  </span>
                ) : (
                  <span className="w-7 h-7 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] flex items-center justify-center shrink-0">
                    <AlertCircle className="w-4 h-4" />
                  </span>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#161618] truncate">
                    {renderQueueJob.status === 'rendering'
                      ? `Rendering · ${renderQueueJob.projectTitle}`
                      : renderQueueJob.status === 'uploading'
                        ? `Saving to Cloud · ${renderQueueJob.projectTitle}`
                        : renderQueueJob.status === 'completed'
                          ? `MP4 Ready · ${renderQueueJob.projectTitle}`
                          : `Render Failed · ${renderQueueJob.projectTitle}`}
                  </div>
                  <div className="text-[10px] font-mono text-[#6E6E73] truncate">
                    {renderQueueJob.status === 'rendering' && renderQueueJob.progress
                      ? `${renderQueueJob.progress.encoderLabel} · ${renderQueueJob.progress.percent}%`
                      : renderQueueJob.status === 'uploading'
                        ? 'Uploading H.264 MP4 to Supabase Storage...'
                        : renderQueueJob.status === 'completed' && renderQueueJob.result
                          ? `${renderQueueJob.result.resolutionLabel} · ${formatTimecode(renderQueueJob.result.durationSec)} · Exact MP4`
                          : renderQueueJob.error || 'Encoding error'}
                  </div>
                </div>
              </div>

              {renderQueueJob.status === 'rendering' ? (
                <button
                  type="button"
                  onClick={handleCancelBrowserRender}
                  title="Cancel render"
                  className="px-2 py-1 rounded-md bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C] text-[10px] font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  <Square className="w-2.5 h-2.5 fill-current" />
                  Cancel
                </button>
              ) : renderQueueJob.status !== 'uploading' ? (
                <button
                  type="button"
                  onClick={() => setRenderQueueJob(null)}
                  title="Dismiss"
                  className="p-1 text-[#86868B] hover:text-[#161618] shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>

            {renderQueueJob.status === 'rendering' && renderQueueJob.progress && (
              <>
                <div className="w-full h-1.5 rounded-full bg-[#FFEDD5] overflow-hidden">
                  <div
                    className="h-full bg-[#F58216] transition-all duration-150"
                    style={{ width: `${Math.max(3, renderQueueJob.progress.percent)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-[#6E6E73] font-mono">
                  <span className="truncate pr-2">{renderQueueJob.progress.detail}</span>
                  <span className="shrink-0 tabular-nums">
                    {renderQueueJob.progress.totalSec > 0
                      ? `${formatTimecode(renderQueueJob.progress.elapsedSec)}/${formatTimecode(renderQueueJob.progress.totalSec)}`
                      : ''}
                  </span>
                </div>
              </>
            )}

            {renderQueueJob.status === 'uploading' && (
              <div className="w-full h-1.5 rounded-full bg-[#D1FAE5] overflow-hidden">
                <div className="h-full w-4/5 bg-[#10B981] animate-pulse" />
              </div>
            )}

            {renderQueueJob.status === 'completed' && (
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    setActiveProjectId(renderQueueJob.projectId);
                    setActiveStage('render');
                  }}
                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#F2F2F5] hover:bg-[#E5E5EA] text-[#161618] text-[11px] font-semibold"
                >
                  Open Render Tab
                </button>
                {renderQueueJob.result?.objectUrl && (
                  <a
                    href={renderQueueJob.result.objectUrl}
                    download={`${renderQueueJob.projectTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'episode'}.${renderQueueJob.result.fileExt}`}
                    className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    Download MP4
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Beautified Matte Toast Notification (Graceful Timeout / Error / Success) */}
      {toast && (() => {
        const isTimeout =
          toast.kind === 'error' &&
          /^(TIMEOUT:|.*timed out|.*60-second|.*504)/i.test(toast.message);
        const cleanMessage = toast.message.replace(/^TIMEOUT:\s*/i, '');
        return (
          <div
            role="status"
            className={`fixed bottom-4 left-3 right-3 sm:left-auto sm:bottom-5 sm:right-5 z-50 sm:max-w-md rounded-2xl border shadow-[0_14px_38px_rgba(0,0,0,0.14)] overflow-hidden backdrop-blur-md ${
              isTimeout
                ? 'bg-[#FFFBF2] border-[#F5C57B] text-[#78350F]'
                : toast.kind === 'error'
                  ? 'bg-[#FFF5F5] border-[#FECACA] text-[#991B1B]'
                  : 'bg-white border-[#D9E7DC] text-[#161618]'
            }`}
          >
            <div className="flex items-start gap-3 px-4 py-3.5">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                  isTimeout
                    ? 'bg-[#FEF3C7] text-[#D97706]'
                    : toast.kind === 'error'
                      ? 'bg-[#FEE2E2] text-[#DC2626]'
                      : 'bg-[#ECFDF5] text-[#16A34A]'
                }`}
              >
                {isTimeout || toast.kind === 'error' ? (
                  <AlertCircle className="w-4 h-4" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-bold tracking-tight">
                  {isTimeout
                    ? 'Generation paused at 60s server limit'
                    : toast.kind === 'error'
                      ? 'Action needed'
                      : 'Studio updated'}
                </div>
                <p className="text-[11px] leading-relaxed mt-0.5 opacity-90">
                  {cleanMessage}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="p-1 rounded-lg text-[#86868B] hover:text-[#161618] hover:bg-black/5 shrink-0 transition-colors"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clapperboard,
  Film,
  Layers,
  Package,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import type {
  ProjectConfig,
  SampleApproval,
  StoryScene,
  StudioProject,
  VfxOverlayStyle,
} from '../shared/types.ts';
import {
  OPENROUTER_VIDEO_MODELS,
  SHOT_FUNCTION_OPTIONS,
  STAGE_MOTION_STYLE_OPTIONS,
  VFX_OVERLAY_OPTIONS,
  estimateEpisodeCost,
  getProductionModeById,
  resolveEffectiveVfx,
} from '../shared/catalog.ts';
import {
  buildKineticCaptionTimeline,
  computeDynamicCameraTransform,
} from '../shared/motion.ts';
import { formatTimecode, playWebAudioSfx, svgToDataUrl } from '../lib/api.ts';
import { PreviewMusicEngine } from '../lib/previewAudio.ts';
import {
  computeTimelineStripMotion,
  getTimelineBannerTheme,
} from '../shared/timelineScroll.ts';
import { VfxCanvasOverlay } from './VfxCanvasOverlay.tsx';
import { VectorSceneStage } from './VectorSceneStage.tsx';
import { buildDefaultVectorChoreography, isVectorProject } from '../shared/vectorLibrary.ts';

interface PreviewStageProps {
  project: StudioProject;
  saving: boolean;
  animatingVideoSceneId?: string | null;
  splittingBeats?: boolean;
  defaultVideoModel?: string;
  onUpdateConfigPatch: (patch: Partial<ProjectConfig>) => Promise<void>;
  onUpdateScenePatch?: (sceneId: string, patch: Partial<StoryScene>) => Promise<void>;
  onGenerateSceneVideo: (
    sceneId: string,
    customMotionPrompt?: string,
    videoModel?: string
  ) => Promise<void>;
  onUploadSceneVideo: (sceneId: string, dataUrl: string, filename: string) => Promise<void>;
  onRemoveSceneVideo: (sceneId: string) => Promise<void>;
  onSplitLongScenes: () => Promise<void>;
  onUpdateSampleApproval: (approval: SampleApproval) => Promise<void>;
  onAdvanceToRender: () => void;
}

export function PreviewStage({
  project,
  saving,
  animatingVideoSceneId,
  splittingBeats,
  defaultVideoModel,
  onUpdateConfigPatch,
  onUpdateScenePatch,
  onGenerateSceneVideo,
  onUploadSceneVideo,
  onRemoveSceneVideo,
  onSplitLongScenes,
  onUpdateSampleApproval,
  onAdvanceToRender,
}: PreviewStageProps) {
  const [sampleOnly, setSampleOnly] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [elapsedInScene, setElapsedInScene] = useState(0);
  const [notes, setNotes] = useState(project.sampleApproval.notes || '');
  const [selectedVideoModel, setSelectedVideoModel] = useState<string>(
    defaultVideoModel || 'x-ai/grok-imagine-video-1.5-lite'
  );
  useEffect(() => {
    if (defaultVideoModel) {
      setSelectedVideoModel(defaultVideoModel);
    }
  }, [defaultVideoModel]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const masterAudioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoUploadInputRef = useRef<HTMLInputElement | null>(null);
  const musicEngineRef = useRef<PreviewMusicEngine | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTsRef = useRef<number>(0);

  const kineticEnabled = project.config.kineticCaptions !== false;
  const beatPunchEnabled = project.config.beatPunchEnabled !== false;
  const showPropPopIns = project.config.showPropPopIns !== false;
  const sfxImpactShake = project.config.sfxImpactShake !== false;
  const vfxIntensity = project.config.vfxIntensity ?? 0.55;

  useEffect(() => {
    setNotes(project.sampleApproval.notes || '');
    setPlaying(false);
    setActiveIndex(0);
    setElapsedInScene(0);
  }, [project.id]);

  // Cleanup music engine on unmount
  useEffect(() => {
    return () => {
      musicEngineRef.current?.stop();
    };
  }, []);

  const segments = useMemo(() => {
    const pause = project.config.interScenePauseSec;
    const list: Array<{
      scene: StudioProject['scenes'][number];
      startSec: number;
      durSec: number;
    }> = [];
    let cursor = 0;
    for (const scene of project.scenes) {
      const dur = Math.max(2, scene.audioDurationSec ?? scene.durationSec);
      if (sampleOnly && list.length > 0 && cursor >= project.config.sampleGateSeconds) {
        break;
      }
      list.push({ scene, startSec: cursor, durSec: dur });
      cursor += dur + pause;
    }
    return list;
  }, [
    project.scenes,
    project.config.interScenePauseSec,
    project.config.sampleGateSeconds,
    sampleOnly,
  ]);

  // Clamp activeIndex if segments shrink (e.g., toggle sample gate)
  useEffect(() => {
    if (activeIndex >= segments.length && segments.length > 0) {
      setActiveIndex(0);
      setElapsedInScene(0);
    }
  }, [segments.length, activeIndex]);

  const totalSec = useMemo(() => {
    if (segments.length === 0) return 0;
    const last = segments[segments.length - 1];
    return last.startSec + last.durSec;
  }, [segments]);

  const currentSeg = segments[activeIndex] ?? segments[0];

  const longSceneCount = useMemo(
    () => project.scenes.filter((s) => (s.audioDurationSec ?? s.durationSec) > 7.5).length,
    [project.scenes]
  );

  const hybridVideoCount = useMemo(
    () => project.scenes.filter((s) => Boolean(s.videoUrl)).length,
    [project.scenes]
  );

  // Sync WebAudio Ambient Music Bed with playing/mood/muted state
  useEffect(() => {
    if (!musicEngineRef.current) {
      musicEngineRef.current = new PreviewMusicEngine();
    }
    if (playing) {
      musicEngineRef.current.start(project.config.musicMood, project.config.musicVolume, muted);
    } else {
      musicEngineRef.current.stop();
    }
  }, [playing, project.config.musicMood, project.config.musicVolume]);

  useEffect(() => {
    musicEngineRef.current?.setVolume(project.config.musicVolume, muted);
  }, [muted, project.config.musicVolume]);

  // Sync Voiceover audio + SFX + Hybrid <video> element on scene change or play/pause
  useEffect(() => {
    const audio = audioRef.current;
    const masterAudio = masterAudioRef.current;
    const vid = videoRef.current;

    if (!playing || !currentSeg) {
      if (audio) audio.pause();
      if (masterAudio) masterAudio.pause();
      if (vid) vid.pause();
      return;
    }

    if (!muted && currentSeg.scene.sfxCue !== 'none') {
      playWebAudioSfx(currentSeg.scene.sfxCue, project.config.sfxVolume);
    }

    if (vid && currentSeg.scene.videoUrl) {
      vid.muted = true;
      const vidDur = Math.max(0.5, vid.duration || currentSeg.durSec);
      vid.currentTime = currentSeg.scene.allowVideoLoop
        ? elapsedInScene % vidDur
        : Math.min(elapsedInScene, Math.max(0, vidDur - 0.05));
      if (currentSeg.scene.allowVideoLoop || elapsedInScene < vidDur - 0.08) {
        void vid.play().catch(() => {});
      } else {
        vid.pause();
      }
    }

    if (project.masterAudioUrl && masterAudio) {
      if (audio) audio.pause();
      masterAudio.muted = muted;
      const targetTime = currentSeg.startSec + elapsedInScene;
      if (Math.abs(masterAudio.currentTime - targetTime) > 0.6 || masterAudio.paused) {
        masterAudio.currentTime = targetTime;
        void masterAudio.play().catch(() => {});
      }
      return;
    }

    if (audio) {
      if (currentSeg.scene.audioUrl) {
        if (!audio.src.endsWith(currentSeg.scene.audioUrl)) {
          audio.src = currentSeg.scene.audioUrl;
        }
        audio.muted = muted;
        audio.currentTime = Math.min(elapsedInScene, Math.max(0, currentSeg.durSec - 0.1));
        void audio.play().catch(() => {});
      } else {
        audio.pause();
        audio.removeAttribute('src');
      }
    }
  }, [playing, activeIndex, currentSeg?.scene.id, currentSeg?.scene.videoUrl, muted, project.masterAudioUrl]);

  // Smooth 60fps requestAnimationFrame timeline clock (NEVER freezes after 6 seconds!)
  useEffect(() => {
    if (!playing || !currentSeg) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      return;
    }

    lastFrameTsRef.current = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastFrameTsRef.current) / 1000));
      lastFrameTsRef.current = now;

      setElapsedInScene((prev) => {
        const next = prev + dt;
        const limit = currentSeg.durSec + project.config.interScenePauseSec;
        if (next >= limit) {
          if (activeIndex < segments.length - 1) {
            setActiveIndex((idx) => idx + 1);
            return 0;
          } else {
            setPlaying(false);
            return currentSeg.durSec;
          }
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, activeIndex, segments.length, currentSeg, project.config.interScenePauseSec]);

  const currentTimeSec = currentSeg
    ? currentSeg.startSec + Math.min(elapsedInScene, currentSeg.durSec)
    : 0;

  // Continuous full-duration camera & stage choreography (Tier 1 + Layered/Scroll/Reveal/Diagram)
  const cameraFrame = useMemo(() => {
    if (!currentSeg) {
      return {
        scale: 1,
        translateXPercent: 0,
        translateYPercent: 0,
        rotateDeg: 0,
        subBeatIndex: 0,
        subBeatCount: 1,
        subBeatPulse: 0,
        stageStyle: 'standard-cinematic' as const,
        progress: 0,
        revealPercent: 100,
        splitDividerPercent: 50,
        parallaxOffsetX: 0,
        parallaxOffsetY: 0,
        diagramStepIndex: 0 as const,
      };
    }
    if (currentSeg.scene.videoUrl) {
      return computeDynamicCameraTransform({
        motion: 'static',
        stageStyle: 'standard-cinematic',
        productionMode: project.config.productionMode,
        sceneIndex: activeIndex,
        elapsedSec: elapsedInScene,
        durationSec: currentSeg.durSec,
        beatPunchEnabled: false,
        sfxImpactShake,
        hasSfx: currentSeg.scene.sfxCue !== 'none',
      });
    }
    return computeDynamicCameraTransform({
      motion: currentSeg.scene.cameraMotion,
      stageStyle: currentSeg.scene.stageStyle,
      productionMode: project.config.productionMode,
      sceneIndex: activeIndex,
      elapsedSec: elapsedInScene,
      durationSec: currentSeg.durSec,
      beatPunchEnabled,
      sfxImpactShake,
      hasSfx: currentSeg.scene.sfxCue !== 'none',
    });
  }, [
    currentSeg,
    elapsedInScene,
    beatPunchEnabled,
    sfxImpactShake,
    project.config.productionMode,
    activeIndex,
  ]);

  const finishCostEstimate = useMemo(
    () => estimateEpisodeCost(project.config, project.scenes),
    [project.config, project.scenes]
  );
  const recommendedAiClipCount = useMemo(
    () => project.scenes.filter((s) => s.recommendAiVideo).length,
    [project.scenes]
  );
  const activeProductionMode = useMemo(
    () => getProductionModeById(project.config.productionMode),
    [project.config.productionMode]
  );

  // Kinetic caption word timeline (Tier 1)
  const kineticChunks = useMemo(() => {
    if (!currentSeg) return [];
    return buildKineticCaptionTimeline(currentSeg.scene, currentSeg.durSec, project.config);
  }, [currentSeg, project.config]);

  const activeKineticChunk = useMemo(() => {
    if (kineticChunks.length === 0) return null;
    return (
      kineticChunks.find(
        (c) => elapsedInScene >= c.startSec && elapsedInScene <= c.endSec + 0.08
      ) ||
      (elapsedInScene >= kineticChunks[kineticChunks.length - 1].startSec
        ? kineticChunks[kineticChunks.length - 1]
        : kineticChunks[0])
    );
  }, [kineticChunks, elapsedInScene]);

  // Real scene entry transitions (0..0.42s)
  const transitionEffects = useMemo(() => {
    if (!currentSeg) return { mediaOpacity: 1, extraTransform: '', overlayColor: '', overlayOpacity: 0 };
    const tr = currentSeg.scene.transition;
    const t = elapsedInScene;

    if (tr === 'fade' && t < 0.38) {
      return { mediaOpacity: Math.min(1, t / 0.38), extraTransform: '', overlayColor: '', overlayOpacity: 0 };
    }
    if (tr === 'flash' && t < 0.28) {
      return {
        mediaOpacity: 1,
        extraTransform: '',
        overlayColor: '#FFFFFF',
        overlayOpacity: Math.max(0, 1 - t / 0.28) * 0.88,
      };
    }
    if (tr === 'dip-black') {
      if (t < 0.35) {
        return {
          mediaOpacity: 1,
          extraTransform: '',
          overlayColor: '#000000',
          overlayOpacity: Math.max(0, 1 - t / 0.35),
        };
      }
      const rem = currentSeg.durSec - t;
      if (rem < 0.28 && rem > 0) {
        return {
          mediaOpacity: 1,
          extraTransform: '',
          overlayColor: '#000000',
          overlayOpacity: Math.min(1, (0.28 - rem) / 0.28),
        };
      }
    }
    if (tr === 'whip-pan' && t < 0.24) {
      const k = 1 - t / 0.24;
      return {
        mediaOpacity: 1,
        extraTransform: `translateX(${(k * 14).toFixed(2)}%)`,
        overlayColor: '#FFFFFF',
        overlayOpacity: k * 0.22,
      };
    }
    if (tr === 'zoom-burst' && t < 0.26) {
      const k = 1 - t / 0.26;
      return {
        mediaOpacity: 1,
        extraTransform: `scale(${(1 + k * 0.18).toFixed(3)})`,
        overlayColor: '#FFFFFF',
        overlayOpacity: k * 0.28,
      };
    }
    // Subtle micro-flash on multi-beat cut inside long still scenes
    if (cameraFrame.subBeatPulse > 0) {
      return {
        mediaOpacity: 1,
        extraTransform: '',
        overlayColor: '#FFFFFF',
        overlayOpacity: cameraFrame.subBeatPulse * 0.16,
      };
    }
    return { mediaOpacity: 1, extraTransform: '', overlayColor: '', overlayOpacity: 0 };
  }, [currentSeg, elapsedInScene, cameraFrame.subBeatPulse]);

  // Active linked Side Prop Pop-In (appears between 20% and 84% of scene duration)
  const activePropPopIn = useMemo(() => {
    if (!showPropPopIns || !currentSeg || !currentSeg.scene.propIds?.length) return null;
    const linked = (project.props || []).filter((p) => currentSeg.scene.propIds?.includes(p.id));
    if (linked.length === 0) return null;
    const progress = elapsedInScene / Math.max(1, currentSeg.durSec);
    if (playing && (progress < 0.16 || progress > 0.88)) return null;
    const propIdx = Math.min(
      linked.length - 1,
      Math.floor((Math.max(0, progress - 0.16) / 0.72) * linked.length)
    );
    return linked[propIdx] ?? linked[0];
  }, [showPropPopIns, currentSeg, project.props, elapsedInScene, playing]);

  const effectiveVfx = useMemo(
    () => (currentSeg ? resolveEffectiveVfx(project.config, currentSeg.scene) : 'none'),
    [project.config, currentSeg]
  );

  const handleUploadVideoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentSeg) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        await onUploadSceneVideo(currentSeg.scene.id, reader.result, file.name);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const renderStaticHighlightedCaption = (text: string, highlight?: string) => {
    if (
      !project.config.highlightKeywords ||
      !highlight ||
      !text.toLowerCase().includes(highlight.toLowerCase())
    ) {
      return text;
    }
    const re = new RegExp(`(${highlight.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'i');
    return text.split(re).map((part, i) =>
      part.toLowerCase() === highlight.toLowerCase() ? (
        <span key={i} style={{ color: project.config.palette.accent }}>
          {part}
        </span>
      ) : (
        <span key={i}>{part}</span>
      )
    );
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-7 space-y-6">
      <audio ref={audioRef} className="hidden" />
      {project.masterAudioUrl && (
        <audio ref={masterAudioRef} src={project.masterAudioUrl} className="hidden" />
      )}
      <input
        ref={videoUploadInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        onChange={handleUploadVideoFile}
        className="hidden"
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E5E5EA]">
        <div>
          <h2 className="text-lg font-bold text-[#161618] flex items-center gap-2">
            Interactive Preview Stage &amp; Hybrid Motion Studio
          </h2>
          <p className="text-xs text-[#6E6E73] mt-0.5">
            Live Tier 1 continuous camera choreography, kinetic captions, VFX atmosphere &amp; Tier 3 AI/BYO video clips — synced with final MP4 export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {longSceneCount > 0 && (
            <button
              type="button"
              disabled={splittingBeats}
              onClick={onSplitLongScenes}
              className="px-3 py-1.5 rounded-lg bg-[#FFF7ED] border border-[#F58216]/50 hover:bg-[#FFEDD5] text-[#9A3412] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              title="Automatically break long scenes (>7.5s) into punchy 3.5-5.5s beats with varied camera moves"
            >
              <Scissors className="w-3.5 h-3.5 text-[#F58216]" />
              {splittingBeats
                ? 'Splitting Beats...'
                : `Auto-Split ${longSceneCount} Long Scene${longSceneCount === 1 ? '' : 's'}`}
            </button>
          )}

          <div className="flex items-center gap-1 p-1 bg-[#EFEFF3] border border-[#E5E5EA] rounded-lg">
            <button
              type="button"
              onClick={() => {
                setSampleOnly(true);
                setPlaying(false);
                setActiveIndex(0);
                setElapsedInScene(0);
              }}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                sampleOnly
                  ? 'bg-white text-[#161618] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-[#6E6E73] hover:text-[#161618]'
              }`}
            >
              {project.config.sampleGateSeconds}s Sample Gate
            </button>
            <button
              type="button"
              onClick={() => {
                setSampleOnly(false);
                setPlaying(false);
                setActiveIndex(0);
                setElapsedInScene(0);
              }}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                !sampleOnly
                  ? 'bg-white text-[#161618] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-[#6E6E73] hover:text-[#161618]'
              }`}
            >
              Full Timeline ({project.scenes.length} shots)
            </button>
          </div>
        </div>
      </div>

      {segments.length === 0 ? (
        <div className="bg-white border border-[#E5E5EA] rounded-2xl py-16 text-center text-xs text-[#6E6E73]">
          Generate storyboard scenes in Stage 3 to preview your episode here.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left 8 cols: Live Animated Stage Player + Tier 1 VFX Bar + Hybrid Video Actions */}
          <div className="xl:col-span-8 bg-white border border-[#E5E5EA] rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="flex justify-center bg-[#F2F2F5] rounded-xl p-3 sm:p-4 border border-[#E5E5EA]">
              <div
                className={`relative overflow-hidden rounded-lg bg-[#0D0F14] shadow-[0_8px_28px_rgba(0,0,0,0.16)] ${
                  project.config.aspectRatio === '9:16'
                    ? 'w-full max-w-[290px] aspect-[9/16]'
                    : 'w-full max-w-[740px] aspect-video'
                }`}
              >
                {/* Layer 1: Deterministic Vector Choreography OR Animated Hybrid Video Clip OR Motion Image */}
                {currentSeg &&
                  (isVectorProject(project.config) ? (
                    <div
                      className="w-full h-full"
                      style={{ opacity: transitionEffects.mediaOpacity }}
                    >
                      <VectorSceneStage
                        choreography={
                          currentSeg.scene.vectorChoreography ||
                          buildDefaultVectorChoreography(
                            currentSeg.scene,
                            project.config,
                            project.characters
                          )
                        }
                        frame={Math.max(
                          0,
                          Math.round(elapsedInScene * (project.config.fps || 30))
                        )}
                        totalFrames={Math.max(
                          1,
                          Math.round(currentSeg.durSec * (project.config.fps || 30))
                        )}
                        fps={project.config.fps || 30}
                        aspectRatio={project.config.aspectRatio}
                        motionPersonality={project.config.vectorMotionPersonality}
                        palette={project.config.palette}
                        customAssets={project.customVectorAssets || []}
                      />
                    </div>
                  ) : project.config.productionMode === 'timeline-scroll-strip' ? (() => {
                    const visiblePanels =
                      project.config.aspectRatio === '9:16'
                        ? 1
                        : Math.max(1, Math.min(4, project.config.timelineScroll?.visiblePanels || 3));
                    const theme = getTimelineBannerTheme(project.config.timelineScroll?.bannerTheme);
                    const globalElapsed = (currentSeg?.startSec || 0) + elapsedInScene;
                    const stripMotion = computeTimelineStripMotion({
                      elapsedSec: globalElapsed,
                      totalDurationSec: Math.max(1, totalSec),
                      panelCount: segments.length,
                      visiblePanels,
                      segmentTimings: segments.map((s) => ({
                        startSec: s.startSec,
                        endSec: s.startSec + s.durSec + project.config.interScenePauseSec,
                      })),
                    });
                    const stripTranslatePct = -(stripMotion.scrollPanelsX / Math.max(1, segments.length)) * 100;

                    return (
                      <div
                        className="relative w-full h-full overflow-hidden"
                        style={{ backgroundColor: theme.borderColor }}
                      >
                        <div
                          className="flex h-full will-change-transform"
                          style={{
                            width: `${(segments.length / visiblePanels) * 100}%`,
                            transform: `translate3d(${stripTranslatePct.toFixed(4)}%, 0, 0)`,
                          }}
                        >
                          {segments.map((seg, idx) => {
                            const isInitialPausedFrame = !playing && globalElapsed < 0.05 && idx < visiblePanels;
                            const intro = isInitialPausedFrame ? 1 : stripMotion.introProgressForPanel(idx);
                            const slideOffsetPct = (1 - intro) * 105;
                            const badgeText =
                              seg.scene.timelineBadge ||
                              `${project.config.timelineScroll?.timeUnit?.toUpperCase() || 'DAY'} ${idx + 1}`;
                            const captionLine =
                              seg.scene.timelineCaption || seg.scene.captionText || '';

                            return (
                              <div
                                key={seg.scene.id}
                                className="h-full flex flex-col shrink-0 overflow-hidden box-border"
                                style={{
                                  width: `${100 / Math.max(1, segments.length)}%`,
                                  borderRight: `2px solid ${theme.borderColor}`,
                                  backgroundColor: theme.captionBg,
                                  transform: `translate3d(${slideOffsetPct.toFixed(2)}%, 0, 0)`,
                                  opacity: intro > 0.02 ? 1 : 0,
                                }}
                              >
                                <div
                                  className="px-2 py-2 text-center font-black uppercase tracking-wide leading-none border-b-2 shrink-0"
                                  style={{
                                    backgroundColor: theme.headerBg,
                                    color: theme.headerText,
                                    borderColor: theme.borderColor,
                                    fontSize: project.config.aspectRatio === '9:16' ? '22px' : '18px',
                                  }}
                                >
                                  {badgeText}
                                </div>
                                <div
                                  className="px-2 py-1.5 text-center font-extrabold leading-tight border-b-2 truncate shrink-0"
                                  style={{
                                    backgroundColor: theme.titleBg,
                                    color: theme.titleText,
                                    borderColor: theme.borderColor,
                                    fontSize: project.config.aspectRatio === '9:16' ? '16px' : '14px',
                                  }}
                                >
                                  {seg.scene.title}
                                </div>
                                {captionLine && (
                                  <div
                                    className="px-2.5 py-1.5 text-center font-medium leading-snug shrink-0 line-clamp-2"
                                    style={{
                                      backgroundColor: theme.captionBg,
                                      color: theme.captionText,
                                      fontSize: project.config.aspectRatio === '9:16' ? '13px' : '11px',
                                    }}
                                  >
                                    {captionLine}
                                  </div>
                                )}
                                <div className="relative flex-1 min-h-0 overflow-hidden bg-black">
                                  {seg.scene.videoUrl && idx <= activeIndex ? (
                                    <video
                                      ref={idx === activeIndex ? videoRef : undefined}
                                      key={seg.scene.videoUrl}
                                      src={seg.scene.videoUrl}
                                      poster={seg.scene.customImageUrl || undefined}
                                      loop={idx === activeIndex && Boolean(seg.scene.allowVideoLoop)}
                                      muted
                                      playsInline
                                      onLoadedMetadata={(e) => {
                                        if (idx < activeIndex) {
                                          const v = e.currentTarget;
                                          v.pause();
                                          if (Number.isFinite(v.duration) && v.duration > 0.1) {
                                            v.currentTime = Math.max(0, v.duration - 0.05);
                                          }
                                        }
                                      }}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <img
                                      src={
                                        seg.scene.customImageUrl ||
                                        svgToDataUrl(seg.scene.svgCode)
                                      }
                                      alt={seg.scene.title}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                    />
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })() : (
                    <div
                      className="w-full h-full will-change-transform"
                      style={{
                        opacity: transitionEffects.mediaOpacity,
                        transform: `scale(${cameraFrame.scale.toFixed(4)}) translate(${cameraFrame.translateXPercent.toFixed(2)}%, ${cameraFrame.translateYPercent.toFixed(2)}%) rotate(${cameraFrame.rotateDeg.toFixed(2)}deg) ${transitionEffects.extraTransform}`,
                      }}
                    >
                      {currentSeg.scene.videoUrl ? (
                        <video
                          ref={videoRef}
                          key={currentSeg.scene.videoUrl}
                          src={currentSeg.scene.videoUrl}
                          loop={Boolean(currentSeg.scene.allowVideoLoop)}
                          muted
                          playsInline
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <img
                          key={currentSeg.scene.id}
                          src={
                            currentSeg.scene.customImageUrl ||
                            svgToDataUrl(currentSeg.scene.svgCode)
                          }
                          alt={currentSeg.scene.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                  ))}

                {/* Layer 1b: Progressive Curtain Reveal Veil */}
                {currentSeg &&
                  !currentSeg.scene.videoUrl &&
                  cameraFrame.stageStyle === 'progressive-reveal' &&
                  cameraFrame.revealPercent < 99.5 && (
                    <div
                      className="absolute inset-y-0 right-0 pointer-events-none z-10 transition-none"
                      style={{
                        left: `${cameraFrame.revealPercent.toFixed(1)}%`,
                        background: `linear-gradient(90deg, ${project.config.palette.accent}55 0%, ${project.config.palette.background}F2 12%, ${project.config.palette.background} 100%)`,
                      }}
                    />
                  )}

                {/* Layer 1c: Split-Comparison Divider & Labels */}
                {currentSeg && cameraFrame.stageStyle === 'split-comparison' && (
                  <div className="absolute inset-0 pointer-events-none z-15">
                    <div
                      className="absolute top-3 bottom-16 w-[2px]"
                      style={{
                        left: `${cameraFrame.splitDividerPercent.toFixed(1)}%`,
                        background: `repeating-linear-gradient(to bottom, ${project.config.palette.accent} 0px, ${project.config.palette.accent} 8px, transparent 8px, transparent 14px)`,
                        boxShadow: `0 0 12px ${project.config.palette.accent}`,
                      }}
                    />
                    <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded bg-black/75 border border-white/15 text-[10px] font-bold text-white/90 truncate max-w-[44%]">
                        {(currentSeg.scene.beatState?.startVisual || 'Before').slice(0, 26)}
                      </span>
                      <span
                        className="px-2 py-0.5 rounded bg-black/80 border text-[10px] font-bold truncate max-w-[44%]"
                        style={{
                          borderColor: project.config.palette.accent,
                          color: project.config.palette.accent,
                        }}
                      >
                        {(currentSeg.scene.beatState?.endVisual || 'After').slice(0, 26)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Layer 1d: Deterministic Kinetic Beat Diagram Bar (Start -> Change -> End) */}
                {currentSeg &&
                  cameraFrame.stageStyle === 'kinetic-diagram' &&
                  currentSeg.scene.beatState && (
                    <div className="absolute top-2.5 inset-x-2.5 pointer-events-none z-20 grid grid-cols-3 gap-1.5">
                      {[
                        currentSeg.scene.beatState.startVisual,
                        currentSeg.scene.beatState.visualChange,
                        currentSeg.scene.beatState.endVisual,
                      ]
                        .filter(Boolean)
                        .map((stepText, stepIdx) => {
                          const isActive = stepIdx === cameraFrame.diagramStepIndex;
                          const isDone = stepIdx < cameraFrame.diagramStepIndex;
                          return (
                            <div
                              key={stepIdx}
                              className="px-2 py-1 rounded-lg backdrop-blur-sm border transition-all duration-200 flex items-center gap-1.5 min-w-0"
                              style={{
                                backgroundColor: isActive
                                  ? 'rgba(11,14,20,0.92)'
                                  : 'rgba(11,14,20,0.68)',
                                borderColor: isActive
                                  ? project.config.palette.accent
                                  : 'rgba(255,255,255,0.14)',
                                opacity: isActive || isDone || !playing ? 1 : 0.55,
                                transform: isActive ? 'translateY(0) scale(1.02)' : 'scale(0.98)',
                              }}
                            >
                              <span
                                className="w-4 h-4 rounded text-[9px] font-mono font-extrabold flex items-center justify-center shrink-0"
                                style={{
                                  backgroundColor: isActive
                                    ? project.config.palette.accent
                                    : 'rgba(255,255,255,0.14)',
                                  color: isActive ? '#0F172A' : '#FFFFFF',
                                }}
                              >
                                {stepIdx + 1}
                              </span>
                              <span className="text-[10px] font-semibold text-white truncate">
                                {stepText}
                              </span>
                            </div>
                          );
                        })}
                    </div>
                  )}

                {/* Layer 1e: Lateral Story Scroll Directional Progress Ribbon */}
                {currentSeg && cameraFrame.stageStyle === 'lateral-story-scroll' && (
                  <div className="absolute top-0 inset-x-0 h-1 bg-black/35 z-20 pointer-events-none">
                    <div
                      className="h-full transition-none"
                      style={{
                        width: `${(cameraFrame.progress * 100).toFixed(1)}%`,
                        backgroundColor: project.config.palette.accent,
                      }}
                    />
                  </div>
                )}

                {/* Layer 2: Real-Time 60fps Atmospheric VFX Overlay Canvas */}
                <VfxCanvasOverlay
                  effect={effectiveVfx}
                  intensity={vfxIntensity}
                  playing={playing}
                  accentColor={project.config.palette.accent}
                  elapsedSec={elapsedInScene}
                />

                {/* Layer 3: Real Transition Flash / Dip-Black Overlay */}
                {transitionEffects.overlayOpacity > 0.01 && (
                  <div
                    className="absolute inset-0 pointer-events-none z-20"
                    style={{
                      backgroundColor: transitionEffects.overlayColor,
                      opacity: transitionEffects.overlayOpacity,
                    }}
                  />
                )}

                {/* Layer 4: Live Source, Shot Function & Stage Style HUD (Top-Right subtle monitor badge) */}
                {currentSeg && project.config.productionMode !== 'timeline-scroll-strip' && (
                  <div className="absolute top-2.5 right-2.5 z-20 flex flex-wrap items-center justify-end gap-1 pointer-events-none max-w-[75%]">
                    {currentSeg.scene.shotFunction && (
                      <span className="px-1.5 py-0.5 rounded bg-black/70 text-[#FDBA74] text-[9px] font-mono font-bold uppercase tracking-wide shadow">
                        {SHOT_FUNCTION_OPTIONS.find((o) => o.id === currentSeg.scene.shotFunction)
                          ?.shortLabel || currentSeg.scene.shotFunction}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold uppercase tracking-wide shadow ${
                        currentSeg.scene.videoUrl
                          ? 'bg-[#16A34A] text-white'
                          : 'bg-black/65 text-white/90'
                      }`}
                    >
                      {currentSeg.scene.videoUrl
                        ? currentSeg.scene.videoSource === 'uploaded-video'
                          ? 'BYO MP4'
                          : 'AI VIDEO'
                        : STAGE_MOTION_STYLE_OPTIONS.find(
                              (o) => o.id === (currentSeg.scene.stageStyle || 'standard-cinematic')
                            )?.shortLabel || currentSeg.scene.cameraMotion}
                    </span>
                  </div>
                )}

                {/* Layer 5: Animated Parallax Side-Prop Callout Card (glides independently for 2.5D depth!) */}
                {activePropPopIn && (
                  <div
                    className={`absolute left-3 z-20 pointer-events-none transition-opacity duration-200 ${
                      cameraFrame.stageStyle === 'kinetic-diagram' ||
                      cameraFrame.stageStyle === 'split-comparison'
                        ? 'top-14'
                        : 'top-3'
                    }`}
                    style={{
                      transform: `translate(${(cameraFrame.parallaxOffsetX * 1.4).toFixed(1)}px, ${(cameraFrame.parallaxOffsetY * 1.2).toFixed(1)}px)`,
                    }}
                  >
                    <div
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#0D1017]/90 backdrop-blur-sm border shadow-lg max-w-[215px]"
                      style={{ borderColor: project.config.palette.accent }}
                    >
                      <img
                        src={activePropPopIn.imageUrl || svgToDataUrl(activePropPopIn.svgCode)}
                        alt={activePropPopIn.name}
                        className="w-10 h-10 rounded-lg object-cover bg-black/40 shrink-0"
                      />
                      <div className="min-w-0">
                        <div
                          className="text-[8px] font-mono font-bold uppercase tracking-wider truncate"
                          style={{ color: project.config.palette.accent }}
                        >
                          {activePropPopIn.storyRole
                            ? activePropPopIn.storyRole.replace('-', ' ')
                            : activePropPopIn.category || 'Story Prop'}
                        </div>
                        <div className="text-[11px] font-bold text-white truncate">
                          {activePropPopIn.name}
                        </div>
                        {activePropPopIn.states && activePropPopIn.states.length > 0 && (
                          <div className="text-[9px] text-white/70 truncate">
                            State: {activePropPopIn.states[Math.min(activePropPopIn.states.length - 1, cameraFrame.diagramStepIndex)] || activePropPopIn.states[0]}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Layer 6: Post-Motion Razor-Sharp Kinetic / Static Captions */}
                {currentSeg && project.config.captionMode !== 'off' && (
                  <div
                    className={`absolute inset-x-4 pointer-events-none z-30 ${
                      project.config.captionPosition === 'center'
                        ? 'top-1/2 -translate-y-1/2 text-center'
                        : project.config.captionPosition === 'upper-right'
                          ? 'top-10 right-4 left-auto text-right max-w-[60%]'
                          : project.config.captionPosition === 'lower-third'
                            ? 'bottom-11 text-center'
                            : 'bottom-4 text-center'
                    }`}
                  >
                    {kineticEnabled && activeKineticChunk ? (
                      <div
                        className="inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 px-3.5 py-1.5 rounded-lg font-extrabold leading-snug"
                        style={{
                          backgroundColor: 'rgba(8, 10, 14, 0.68)',
                          fontSize:
                            project.config.captionSize === 'sm'
                              ? '14px'
                              : project.config.captionSize === 'lg'
                                ? '22px'
                                : '18px',
                        }}
                      >
                        {activeKineticChunk.words.map((w, wIdx) => {
                          const isSpokenNow =
                            elapsedInScene >= w.startSec && elapsedInScene <= w.endSec + 0.04;
                          const isPast = elapsedInScene > w.endSec + 0.04;
                          return (
                            <span
                              key={`${wIdx}-${w.text}`}
                              className="inline-block transition-transform duration-100"
                              style={{
                                color:
                                  isSpokenNow || w.isHighlight
                                    ? project.config.palette.accent
                                    : project.config.palette.captionText,
                                opacity: isSpokenNow || isPast || !playing ? 1 : 0.72,
                                transform: isSpokenNow ? 'scale(1.12) translateY(-1px)' : 'scale(1)',
                                textShadow: project.config.captionOutlineEnabled
                                  ? `0 2px 6px ${project.config.palette.captionOutline}`
                                  : 'none',
                              }}
                            >
                              {w.text}
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      currentSeg.scene.captionText && (
                        <span
                          className="inline-block px-3.5 py-1.5 rounded font-bold leading-snug"
                          style={{
                            color: project.config.palette.captionText,
                            backgroundColor: 'rgba(0,0,0,0.62)',
                            fontSize:
                              project.config.captionSize === 'sm'
                                ? '14px'
                                : project.config.captionSize === 'lg'
                                  ? '22px'
                                  : '18px',
                            textShadow: project.config.captionOutlineEnabled
                              ? `0 2px 6px ${project.config.palette.captionOutline}`
                              : 'none',
                          }}
                        >
                          {renderStaticHighlightedCaption(
                            currentSeg.scene.captionText,
                            currentSeg.scene.highlightWord
                          )}
                        </span>
                      )
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Playback Controls + Scene Progress */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setActiveIndex(0);
                    setElapsedInScene(0);
                  }}
                  className="p-2 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] text-[#27272A]"
                  title="Restart"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveIndex((i) => Math.max(0, i - 1));
                    setElapsedInScene(0);
                  }}
                  className="p-2 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] text-[#27272A]"
                  title="Previous shot"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      !playing &&
                      activeIndex === segments.length - 1 &&
                      elapsedInScene >= currentSeg.durSec
                    ) {
                      setActiveIndex(0);
                      setElapsedInScene(0);
                    }
                    setPlaying((p) => !p);
                  }}
                  className="px-4 py-2 rounded-lg bg-[#F58216] hover:bg-[#E4730D] text-[#161618] font-semibold text-xs inline-flex items-center gap-1.5"
                >
                  {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {playing ? 'Pause' : 'Play Live Preview'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveIndex((i) => Math.min(segments.length - 1, i + 1));
                    setElapsedInScene(0);
                  }}
                  className="p-2 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] text-[#27272A]"
                  title="Next shot"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  className="p-2 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] text-[#27272A]"
                  title={muted ? 'Unmute audio & music' : 'Mute audio & music'}
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              </div>

              <div className="font-mono text-xs tabular-nums text-[#52525B]">
                {formatTimecode(currentTimeSec)} / {formatTimecode(totalSec)} · Shot{' '}
                {activeIndex + 1}/{segments.length}
              </div>
            </div>

            {/* Interactive Scene Timeline Bar (with live playhead fill & AI Video indicators) */}
            <div className="space-y-2 pt-3 border-t border-[#ECECF0]">
              <div className="flex gap-1.5 h-11 overflow-x-auto pb-0.5">
                {segments.map((seg, idx) => {
                  const pct = totalSec > 0 ? (seg.durSec / totalSec) * 100 : 100 / segments.length;
                  const isCurrent = idx === activeIndex;
                  const fillPct = isCurrent
                    ? Math.min(100, (elapsedInScene / Math.max(0.5, seg.durSec)) * 100)
                    : idx < activeIndex
                      ? 100
                      : 0;
                  return (
                    <button
                      key={seg.scene.id}
                      type="button"
                      onClick={() => {
                        setActiveIndex(idx);
                        setElapsedInScene(0);
                      }}
                      style={{ width: `${Math.max(10, pct)}%`, minWidth: '142px' }}
                      className={`relative shrink-0 h-full rounded-lg px-2.5 text-left overflow-hidden border transition-colors ${
                        isCurrent
                          ? 'bg-[#FFF7ED] border-[#F58216] text-[#161618]'
                          : 'bg-[#F5F5F7] border-[#E5E5EA] text-[#52525B] hover:border-[#C7C7D1]'
                      }`}
                    >
                      <div
                        className="absolute inset-y-0 left-0 bg-[#F58216]/15 pointer-events-none transition-all duration-75"
                        style={{ width: `${fillPct}%` }}
                      />
                      <div className="relative flex items-center justify-between gap-1 text-[10px] font-mono font-medium">
                        <span className="truncate">
                          {idx + 1}. {seg.scene.title}
                        </span>
                        {seg.scene.videoUrl ? (
                          <span className="shrink-0 px-1 rounded bg-[#16A34A] text-white text-[8px] font-bold">
                            VID
                          </span>
                        ) : seg.scene.recommendAiVideo ? (
                          <span
                            title={seg.scene.aiVideoReason || 'Director-recommended selective AI video shot'}
                            className="shrink-0 px-1 rounded bg-[#F58216] text-[#161618] text-[8px] font-bold"
                          >
                            AI★
                          </span>
                        ) : null}
                      </div>
                      <div className="relative text-[9px] font-mono text-[#86868B] tabular-nums truncate">
                        {seg.durSec.toFixed(1)}s · {seg.scene.shotFunction || seg.scene.cameraMotion} ·{' '}
                        {seg.scene.stageStyle && seg.scene.stageStyle !== 'standard-cinematic'
                          ? seg.scene.stageStyle.replace(/-/g, ' ')
                          : seg.scene.transition}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tier 1 Motion & VFX Live Controls + Tier 3 Hybrid Shot Video Actions */}
            <div className="pt-3 border-t border-[#ECECF0] grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* Tier 1 Controls */}
              <div className="bg-[#FAFAFC] border border-[#E5E5EA] rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#161618] inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#E57A17]" />
                    Tier 1 · Live Motion &amp; VFX Engine
                  </span>
                  <span className="text-[10px] font-mono text-[#6E6E73]">
                    Synced to MP4 Export
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void onUpdateConfigPatch({ kineticCaptions: !kineticEnabled })}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                      kineticEnabled
                        ? 'bg-[#FFF7ED] border-[#F58216] text-[#B45309] font-semibold'
                        : 'bg-white border-[#DCDCE2] text-[#6E6E73]'
                    }`}
                  >
                    {kineticEnabled ? '✓ ' : ''}Kinetic Captions
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void onUpdateConfigPatch({ beatPunchEnabled: !beatPunchEnabled })
                    }
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                      beatPunchEnabled
                        ? 'bg-[#FFF7ED] border-[#F58216] text-[#B45309] font-semibold'
                        : 'bg-white border-[#DCDCE2] text-[#6E6E73]'
                    }`}
                  >
                    {beatPunchEnabled ? '✓ ' : ''}Multi-Beat Framing
                  </button>
                  <button
                    type="button"
                    onClick={() => void onUpdateConfigPatch({ showPropPopIns: !showPropPopIns })}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                      showPropPopIns
                        ? 'bg-[#FFF7ED] border-[#F58216] text-[#B45309] font-semibold'
                        : 'bg-white border-[#DCDCE2] text-[#6E6E73]'
                    }`}
                  >
                    <Package className="w-3 h-3" />
                    {showPropPopIns ? '✓ ' : ''}Prop Pop-Ins
                  </button>
                </div>

                {currentSeg && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] font-medium text-[#52525B] shrink-0">
                        Shot {activeIndex + 1} VFX:
                      </label>
                      {(() => {
                        const aiAuto = resolveEffectiveVfx(
                          { ...project.config, vfxOverlay: 'auto' },
                          { ...currentSeg.scene, vfxOverride: undefined }
                        );
                        const aiLabel =
                          VFX_OVERLAY_OPTIONS.find((o) => o.id === aiAuto)?.label || aiAuto;
                        return (
                          <select
                            value={currentSeg.scene.vfxOverride || 'auto'}
                            onChange={(e) => {
                              const nextVal = e.target.value as VfxOverlayStyle;
                              if (onUpdateScenePatch) {
                                void onUpdateScenePatch(currentSeg.scene.id, {
                                  vfxOverride: nextVal === 'auto' ? undefined : nextVal,
                                });
                              } else {
                                void onUpdateConfigPatch({ vfxOverlay: nextVal });
                              }
                            }}
                            className="flex-1 bg-white border border-[#DCDCE2] rounded-lg px-2 py-1 text-[11px] text-[#161618] focus:outline-none focus:border-[#F58216]"
                          >
                            {VFX_OVERLAY_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.id === 'auto' ? `AI Auto → ${aiLabel}` : opt.label}
                              </option>
                            ))}
                          </select>
                        );
                      })()}
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-[#6E6E73]">
                      <span>
                        {currentSeg.scene.vfxOverride
                          ? `Custom VFX applied only to Shot ${activeIndex + 1}.`
                          : 'AI Auto picks different VFX per scene based on mood & action.'}
                      </span>
                      {currentSeg.scene.vfxOverride && (
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateConfigPatch({
                              vfxOverlay: currentSeg.scene.vfxOverride,
                            })
                          }
                          className="text-[#D96B0B] hover:text-[#B45309] font-semibold shrink-0 ml-2"
                        >
                          Apply to All
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Tier 3 Hybrid AI Video / BYO MP4 Controls (Hidden for Vector Engine) */}
              {currentSeg && isVectorProject(project.config) ? (
                <div className="bg-[#F0FAF7] border border-[#CBE2DD] rounded-xl p-3 space-y-1.5">
                  <div className="text-[11px] font-bold text-[#1D4E4B]">
                    Deterministic Vector &amp; Character Animation · Shot {activeIndex + 1}
                  </div>
                  <p className="text-[11px] text-[#3F5C59] leading-snug">
                    Preview and WebCodecs MP4 export evaluate the exact same frame-driven SVG choreography (
                    {project.config.fps || 30}fps). Edit character poses, expressions, props, or recipes in Storyboard.
                  </p>
                </div>
              ) : currentSeg ? (
                <div className="bg-[#FAFAFC] border border-[#E5E5EA] rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#161618] inline-flex items-center gap-1.5">
                      <Clapperboard className="w-3.5 h-3.5 text-[#E57A17]" />
                      Tier 3 Hybrid · Shot {activeIndex + 1} Video
                    </span>
                    <span className="text-[10px] font-mono text-[#6E6E73]">
                      {hybridVideoCount}/{project.scenes.length} live · {recommendedAiClipCount} rec
                    </span>
                  </div>

                  {currentSeg.scene.recommendAiVideo && !currentSeg.scene.videoUrl && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-[10px] text-[#9A3412] leading-snug">
                      <span className="font-bold">★ Director Pick for AI Video:</span>{' '}
                      {currentSeg.scene.aiVideoReason ||
                        'High-impact hero action or reveal that benefits from full motion.'}
                    </div>
                  )}

                  <p className="text-[11px] text-[#6E6E73] leading-snug">
                    {currentSeg.scene.videoUrl
                      ? `Live ${currentSeg.scene.videoDurationSec || 6}s animated clip (${currentSeg.scene.videoModel || 'Video'}) · ${
                          currentSeg.scene.allowVideoLoop
                            ? 'Seamless loop enabled'
                            : 'Plays once & holds cleanly (no awkward loop)'
                        }.`
                      : 'Upgrade hero moments from staged motion graphics to real AI video animation or upload your own MP4 clip.'}
                  </p>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#6E6E73] shrink-0">
                      Model
                    </span>
                    <select
                      aria-label="AI Video Model"
                      value={selectedVideoModel}
                      onChange={(e) => setSelectedVideoModel(e.target.value)}
                      disabled={animatingVideoSceneId === currentSeg.scene.id}
                      className="flex-1 min-w-0 bg-white border border-[#DCDCE2] rounded-lg px-2 py-1 text-[11px] font-medium text-[#161618] focus:outline-none focus:border-[#F58216]"
                    >
                      {OPENROUTER_VIDEO_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.shortLabel} · {m.badge}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={animatingVideoSceneId === currentSeg.scene.id}
                      onClick={() =>
                        void onGenerateSceneVideo(
                          currentSeg.scene.id,
                          undefined,
                          selectedVideoModel
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] disabled:opacity-45 text-white text-[11px] font-semibold inline-flex items-center gap-1.5"
                    >
                      <Wand2
                        className={`w-3 h-3 text-[#F58216] ${
                          animatingVideoSceneId === currentSeg.scene.id ? 'animate-spin' : ''
                        }`}
                      />
                      {animatingVideoSceneId === currentSeg.scene.id
                        ? 'Animating via OpenRouter...'
                        : currentSeg.scene.videoUrl
                          ? 'Re-Animate (AI Video)'
                          : 'Animate Shot (AI Video)'}
                    </button>

                    <button
                      type="button"
                      disabled={animatingVideoSceneId === currentSeg.scene.id}
                      onClick={() => videoUploadInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-[#DCDCE2] hover:border-[#F58216] text-[#18181B] text-[11px] font-medium inline-flex items-center gap-1"
                    >
                      <Upload className="w-3 h-3 text-[#E57A17]" />
                      Upload MP4
                    </button>

                    {currentSeg.scene.videoUrl && (
                      <button
                        type="button"
                        onClick={() => void onRemoveSceneVideo(currentSeg.scene.id)}
                        title="Remove video clip and return to Tier 1 Motion Graphics"
                        className="p-1.5 rounded-lg bg-white border border-[#DCDCE2] hover:border-[#DC2626] hover:text-[#DC2626] text-[#6E6E73]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {/* Right 4 cols: Directed Animatic Review & Sample Approval Gate */}
          <div className="xl:col-span-4 bg-white border border-[#E5E5EA] rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="flex items-start justify-between gap-2 pb-3.5 border-b border-[#ECECF0]">
              <div>
                <h3 className="text-sm font-bold text-[#161618] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#E57A17]" />
                  Animatic Review &amp; Approval Gate
                </h3>
                <p className="text-xs text-[#6E6E73] mt-1">
                  Verify shot progression, stage styles, beat pacing, and cost-to-finish before encoding the final MP4.
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#6E6E73]">Production Mode</span>
                <span className="text-[#161618] font-semibold">
                  {activeProductionMode.label}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E6E73]">Gate Policy</span>
                <span className="text-[#161618] font-medium">
                  {project.config.enforceSampleGate ? 'Required before MP4' : 'Optional'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E6E73]">Approval Status</span>
                <span
                  className={`font-semibold ${
                    project.sampleApproval.approved ? 'text-[#15803D]' : 'text-[#D96B0B]'
                  }`}
                >
                  {project.sampleApproval.approved ? 'Approved for Render' : 'Pending Review'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E6E73]">Motion Engine</span>
                <span className="font-mono text-[11px] text-[#161618] inline-flex items-center gap-1">
                  <Layers className="w-3 h-3 text-[#E57A17]" />
                  {hybridVideoCount > 0
                    ? `Hybrid (${hybridVideoCount} Video + Staged)`
                    : `${recommendedAiClipCount} AI Hero Pick${recommendedAiClipCount === 1 ? '' : 's'} + Staged`}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E6E73]">Voiced Coverage</span>
                <span className="font-mono tabular-nums text-[#161618]">
                  {project.masterAudioUrl
                    ? `Master Track (${formatTimecode(project.masterAudioDurationSec || totalSec)})`
                    : `${project.scenes.filter((s) => Boolean(s.audioUrl)).length}/${project.scenes.length} shots`}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E6E73]">Music Bed</span>
                <span className="font-mono text-[11px] text-[#161618]">
                  {project.config.musicMood} ({Math.round(project.config.musicVolume * 100)}%)
                </span>
              </div>
            </div>

            {/* Active Shot Beat Progression (Start -> Change -> End) */}
            {currentSeg?.scene.beatState && (
              <div className="bg-[#FAFAFC] border border-[#E5E5EA] rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#B45309]">
                    Shot {activeIndex + 1} Beat Progression
                  </span>
                  {currentSeg.scene.shotFunction && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#FFF7ED] text-[#B45309] border border-[#FED7AA]">
                      {currentSeg.scene.shotFunction}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[#27272A] space-y-1 leading-snug">
                  <div>
                    <span className="font-semibold text-[#6E6E73]">Start:</span>{' '}
                    {currentSeg.scene.beatState.startVisual}
                  </div>
                  <div>
                    <span className="font-semibold text-[#D96B0B]">Change:</span>{' '}
                    {currentSeg.scene.beatState.visualChange}
                  </div>
                  <div>
                    <span className="font-semibold text-[#15803D]">End:</span>{' '}
                    {currentSeg.scene.beatState.endVisual}
                  </div>
                  {currentSeg.scene.beatState.viewerLearns && (
                    <div className="pt-1 border-t border-[#ECECF0] text-[10px] text-[#52525B]">
                      <span className="font-semibold text-[#161618]">Viewer Learns:</span>{' '}
                      {currentSeg.scene.beatState.viewerLearns}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Realistic Cost-to-Finish (incl. Selective AI Video & 15% Retry Allowance) */}
            <div className="bg-[#F7F7F9] border border-[#E5E5EA] rounded-xl p-3 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#161618]">Estimated Cost to Finish</span>
                <span className="font-mono font-bold text-[#161618] tabular-nums">
                  ${finishCostEstimate.totalUsd.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-[#6E6E73] text-[10px]">
                <span>Storyboard Art ({project.scenes.length} shots)</span>
                <span className="font-mono tabular-nums">${finishCostEstimate.storyboardCost.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-[#6E6E73] text-[10px]">
                <span>Selective AI Video ({finishCostEstimate.selectiveVideoSec}s)</span>
                <span className="font-mono tabular-nums">${finishCostEstimate.selectiveVideoCost.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-[#6E6E73] text-[10px]">
                <span>Voiceover + Script + 15% Retry Buffer</span>
                <span className="font-mono tabular-nums">
                  ${(finishCostEstimate.scriptCost + finishCostEstimate.audioCost + finishCostEstimate.retryAllowanceUsd).toFixed(2)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#27272A] block">
                Director Review Notes
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Record pacing notes, motion tweaks, hybrid clip feedback, or approval sign-off..."
                className="w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-3 py-2 text-xs text-[#161618] focus:outline-none focus:bg-white focus:border-[#F58216]"
              />
            </div>

            <div className="space-y-2 pt-1">
              {!project.sampleApproval.approved ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    onUpdateSampleApproval({
                      approved: true,
                      approvedAt: new Date().toISOString(),
                      reviewedSeconds: Math.round(totalSec),
                      notes: notes.trim() || 'Opening preview approved for full MP4 render.',
                    })
                  }
                  className="w-full py-2.5 px-4 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] disabled:opacity-50 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#6EE7A8]" />
                  {saving ? 'Saving Approval...' : 'Approve Sample & Unlock Render'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onAdvanceToRender}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#F58216] hover:bg-[#E4730D] text-[#161618] font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Film className="w-3.5 h-3.5" />
                    Proceed to Final MP4 Render
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      onUpdateSampleApproval({
                        approved: false,
                        reviewedSeconds: project.sampleApproval.reviewedSeconds,
                        notes,
                      })
                    }
                    className="w-full py-2 px-4 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] text-[#52525B] text-xs font-medium"
                  >
                    Revoke Approval
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

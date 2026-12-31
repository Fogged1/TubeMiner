import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  FileAudio,
  Mic,
  Play,
  RefreshCw,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import type { MusicMood, SfxCue, StudioProject } from '../shared/types.ts';
import { MUSIC_MOODS, SFX_OPTIONS } from '../shared/catalog.ts';
import { formatTimecode, playWebAudioSfx } from '../lib/api.ts';
import { PreviewMusicEngine } from '../lib/previewAudio.ts';

interface AudioStudioStageProps {
  project: StudioProject;
  batchGenerating: boolean;
  batchAudioProgress?: { current: number; total: number; shotTitle: string } | null;
  onStopBatchAudio?: () => void;
  voicingSceneId: string | null;
  uploadingAudioSceneId: string | null;
  uploadingMasterAudio: boolean;
  onGenerateBatchAudio: (onlyMissing: boolean) => Promise<void>;
  onGenerateSceneAudio: (sceneId: string) => Promise<void>;
  onUploadSceneAudio: (sceneId: string, dataUrl: string, filename: string) => Promise<void>;
  onUploadMasterAudio: (dataUrl: string, filename: string) => Promise<void>;
  onDeleteMasterAudio: () => Promise<void>;
  onAdvanceToPreview: () => void;
}

export function AudioStudioStage({
  project,
  batchGenerating,
  batchAudioProgress,
  onStopBatchAudio,
  voicingSceneId,
  uploadingAudioSceneId,
  uploadingMasterAudio,
  onGenerateBatchAudio,
  onGenerateSceneAudio,
  onUploadSceneAudio,
  onUploadMasterAudio,
  onDeleteMasterAudio,
  onAdvanceToPreview,
}: AudioStudioStageProps) {
  const masterInputRef = useRef<HTMLInputElement | null>(null);
  const sceneFileInputRef = useRef<HTMLInputElement | null>(null);
  const targetSceneIdRef = useRef<string | null>(null);
  const bgmEngineRef = useRef<PreviewMusicEngine | null>(null);
  const [auditioningMood, setAuditioningMood] = useState<MusicMood | null>(null);

  useEffect(() => {
    return () => {
      bgmEngineRef.current?.stop();
    };
  }, []);

  const toggleAuditionMood = (mood: MusicMood) => {
    if (!bgmEngineRef.current) bgmEngineRef.current = new PreviewMusicEngine();
    if (auditioningMood === mood || mood === 'none') {
      bgmEngineRef.current.stop();
      setAuditioningMood(null);
      return;
    }
    bgmEngineRef.current.start(mood, Math.max(0.28, project.config.musicVolume || 0.28), false);
    setAuditioningMood(mood);
  };

  const voicedCount = project.scenes.filter((s) => Boolean(s.audioUrl)).length;
  const totalSec = project.masterAudioDurationSec
    ? project.masterAudioDurationSec
    : project.scenes.reduce(
        (sum, s) => sum + (s.audioDurationSec ?? s.durationSec) + project.config.interScenePauseSec,
        0
      );
  const activeMood = MUSIC_MOODS.find((m) => m.id === project.config.musicMood);

  const readAudioFile = (file: File, onLoaded: (dataUrl: string, name: string) => void) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoaded(reader.result, file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-7 space-y-6">
      {/* Hidden shared scene audio upload input */}
      <input
        ref={sceneFileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const sid = targetSceneIdRef.current;
          if (file && sid) {
            readAudioFile(file, (dataUrl, filename) => {
              void onUploadSceneAudio(sid, dataUrl, filename);
            });
          }
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Hidden master full-episode narration upload input */}
      <input
        ref={masterInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            readAudioFile(file, (dataUrl, filename) => {
              void onUploadMasterAudio(dataUrl, filename);
            });
          }
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E5E5EA]">
        <div>
          <h2 className="text-lg font-bold text-[#161618]">Voiceover &amp; Sound Design Studio</h2>
          <p className="text-xs text-[#6E6E73] mt-0.5 font-mono tabular-nums">
            {project.masterAudioUrl
              ? `Custom Master Narration (${formatTimecode(project.masterAudioDurationSec || 0)})`
              : `${voicedCount}/${project.scenes.length} scenes voiced`}{' '}
            · {project.config.ttsModel} ({project.config.primaryVoice}) · {formatTimecode(totalSec)} timeline
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={batchGenerating || project.scenes.length === 0}
            onClick={() => onGenerateBatchAudio(true)}
            className="px-4 py-2 rounded-lg bg-[#F58216] hover:bg-[#E4730D] disabled:opacity-40 text-[#161618] font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Mic className="w-3.5 h-3.5" />
            {batchGenerating
              ? batchAudioProgress
                ? `Voicing ${batchAudioProgress.current}/${batchAudioProgress.total} · ${batchAudioProgress.shotTitle.slice(0, 22)}`
                : 'Generating WAV Voiceovers...'
              : voicedCount === project.scenes.length
                ? 'All Scenes Voiced'
                : `AI Voice Remaining (${project.scenes.length - voicedCount})`}
          </button>

          {batchGenerating && onStopBatchAudio && (
            <button
              type="button"
              onClick={onStopBatchAudio}
              className="px-3 py-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] hover:bg-[#FEE2E2] text-[#B91C1C] font-semibold text-xs whitespace-nowrap"
            >
              Stop (Keep Completed)
            </button>
          )}

          {voicedCount > 0 && !batchGenerating && (
            <button
              type="button"
              disabled={batchGenerating}
              onClick={() => onGenerateBatchAudio(false)}
              className="px-3.5 py-2 rounded-lg bg-white border border-[#DCDCE2] hover:border-[#C7C7D1] disabled:opacity-40 text-xs font-medium text-[#161618] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${batchGenerating ? 'animate-spin' : ''}`} />
              Re-Voice All
            </button>
          )}

          <button
            type="button"
            disabled={project.scenes.length === 0}
            onClick={onAdvanceToPreview}
            className="px-4 py-2 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            Next: Live Preview &amp; Gate
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Custom Device Narration Upload Panel (Full Episode Master Override) */}
      <div className="bg-white border border-[#E5E5EA] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
        <div className="space-y-1">
          <div className="text-xs font-bold text-[#161618] flex items-center gap-2">
            <FileAudio className="w-4 h-4 text-[#E57A17]" />
            Upload Your Own Narration From Device (Full Episode Track)
          </div>
          <p className="text-xs text-[#6E6E73]">
            Recorded your own voiceover on your mic or phone? Upload MP3, WAV, M4A, or WebM to use as the master narration track (automatically converted to 24kHz studio WAV &amp; mixed with SFX), or upload per-scene clips below.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {project.masterAudioUrl ? (
            <>
              <div className="flex items-center gap-2 bg-[#F5F5F7] border border-[#E2E2E7] rounded-xl px-3 py-1.5">
                <span className="text-[11px] font-medium text-[#161618] max-w-[140px] truncate">
                  {project.masterAudioName || 'Master Narration'}
                </span>
                <audio
                  controls
                  preload="metadata"
                  src={project.masterAudioUrl}
                  className="h-8 w-48 sm:w-56"
                />
              </div>
              <button
                type="button"
                disabled={uploadingMasterAudio}
                onClick={() => masterInputRef.current?.click()}
                className="px-3 py-2 rounded-lg bg-white border border-[#DCDCE2] hover:border-[#C7C7D1] text-xs font-medium text-[#161618] inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Replace
              </button>
              <button
                type="button"
                onClick={onDeleteMasterAudio}
                title="Remove master track and use per-scene voiceovers"
                className="p-2 rounded-lg bg-[#EFEFF3] hover:bg-[#FEF2F2] text-[#6E6E73] hover:text-[#DC2626]"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={uploadingMasterAudio}
              onClick={() => masterInputRef.current?.click()}
              className="px-4 py-2 rounded-lg bg-white border border-[#DCDCE2] hover:border-[#F58216] hover:bg-[#FFF7ED] disabled:opacity-45 text-xs font-semibold text-[#161618] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#E57A17]" />
              {uploadingMasterAudio ? 'Converting to Studio WAV...' : 'Upload Full Narration (MP3 / WAV / M4A)'}
            </button>
          )}
        </div>
      </div>

      {/* Sound Mix & Procedural SFX Audition Strip */}
      <div className="bg-white border border-[#E5E5EA] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="text-xs font-bold text-[#161618]">
              Master Audio Mix · {activeMood?.label || 'Voice Only'}
            </div>
            {project.config.musicMood !== 'none' && (
              <button
                type="button"
                onClick={() => toggleAuditionMood(project.config.musicMood)}
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 border cursor-pointer transition-colors ${
                  auditioningMood === project.config.musicMood
                    ? 'bg-[#161618] text-white border-[#161618]'
                    : 'bg-[#FFF7ED] text-[#B45309] border-[#FDBA74] hover:bg-[#FFEDD5]'
                }`}
              >
                {auditioningMood === project.config.musicMood ? (
                  <Square className="w-2.5 h-2.5 fill-current" />
                ) : (
                  <Play className="w-2.5 h-2.5 fill-current" />
                )}
                {auditioningMood === project.config.musicMood ? 'Stop BGM' : 'Play Loop BGM'}
              </button>
            )}
          </div>
          <div className="text-xs text-[#6E6E73] font-mono tabular-nums">
            Music Level: {Math.round(project.config.musicVolume * 100)}% · SFX Level: {Math.round(project.config.sfxVolume * 100)}% · Scene Pause: {project.config.interScenePauseSec.toFixed(2)}s
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-[#86868B] mr-1">Audition SFX:</span>
          {SFX_OPTIONS.filter((s) => s.id !== 'none').map((sfx) => (
            <button
              key={sfx.id}
              type="button"
              onClick={() => playWebAudioSfx(sfx.id as SfxCue, project.config.sfxVolume)}
              className="px-2.5 py-1.5 rounded-lg bg-[#F5F5F7] border border-[#E2E2E7] hover:border-[#F58216] hover:bg-[#FFF7ED] text-[11px] font-medium text-[#3F3F46] hover:text-[#161618] inline-flex items-center gap-1 transition-colors"
            >
              <Volume2 className="w-3 h-3 text-[#E57A17]" />
              {sfx.id}
            </button>
          ))}
        </div>
      </div>

      {/* Per-Scene Voiceover Tracks */}
      {project.scenes.length === 0 ? (
        <div className="bg-white border border-[#E5E5EA] rounded-2xl py-16 text-center text-xs text-[#6E6E73]">
          Generate storyboard scenes in Stage 3 first to synthesize or upload per-scene narration clips.
        </div>
      ) : (
        <div className="bg-white border border-[#E5E5EA] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
          <div className="divide-y divide-[#F0F0F4]">
            {project.scenes.map((scene) => {
              const isVoicing = voicingSceneId === scene.id || batchGenerating;
              const isUploading = uploadingAudioSceneId === scene.id;
              const isBusy = isVoicing || isUploading;
              return (
                <div
                  key={scene.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAFAFC]"
                >
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-[#D96B0B] tabular-nums">
                        Shot {String(scene.index).padStart(2, '0')}
                      </span>
                      <span className="font-semibold text-[#161618]">{scene.title}</span>
                      <span className="text-[#C7C7CC]" aria-hidden="true">·</span>
                      <span className="text-[#6E6E73]">
                        {scene.audioSource === 'uploaded' ? scene.audioVoice || 'Uploaded Audio' : scene.speaker}
                      </span>
                      <span className="text-[#C7C7CC]" aria-hidden="true">·</span>
                      <span className="font-mono text-[#6E6E73] tabular-nums">
                        {(scene.audioDurationSec ?? scene.durationSec).toFixed(2)}s
                      </span>
                      {scene.sfxCue !== 'none' && (
                        <>
                          <span className="text-[#C7C7CC]" aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => playWebAudioSfx(scene.sfxCue, project.config.sfxVolume)}
                            className="text-[#D96B0B] hover:text-[#B45309] font-mono text-[11px]"
                          >
                            sfx:{scene.sfxCue}
                          </button>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-[#3F3F46] leading-relaxed">{scene.narration}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
                    {scene.audioUrl ? (
                      <audio
                        controls
                        preload="metadata"
                        src={scene.audioUrl}
                        className="h-9 w-full sm:w-56"
                      />
                    ) : (
                      <span className="text-xs text-[#8E8E93] font-mono sm:w-32 sm:text-right">
                        Not yet voiced
                      </span>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        targetSceneIdRef.current = scene.id;
                        sceneFileInputRef.current?.click();
                      }}
                      title="Upload your own narration clip from device (MP3, WAV, M4A, WebM)"
                      className="px-3 py-2 rounded-lg bg-white border border-[#DCDCE2] hover:border-[#F58216] hover:bg-[#FFF7ED] disabled:opacity-40 text-xs font-medium text-[#18181B] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#E57A17]" />
                      {isUploading ? 'Converting...' : 'Upload Audio'}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onGenerateSceneAudio(scene.id)}
                      className="px-3 py-2 rounded-lg bg-[#EFEFF3] hover:bg-[#F58216] hover:text-[#161618] disabled:opacity-40 text-xs font-semibold text-[#18181B] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {scene.audioUrl ? (
                        <>
                          <RefreshCw className={`w-3.5 h-3.5 ${isVoicing ? 'animate-spin' : ''}`} />
                          {isVoicing ? 'Voicing...' : 'AI Voice'}
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          {isVoicing ? 'Voicing...' : 'AI WAV'}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

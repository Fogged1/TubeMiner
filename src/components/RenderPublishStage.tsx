import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  FileText,
  Film,
  Image as ImageIcon,
  MonitorPlay,
  RefreshCw,
  ShieldAlert,
  Square,
} from 'lucide-react';
import type { StudioProject } from '../shared/types.ts';
import {
  formatBytes,
  formatRelativeDate,
  formatTimecode,
  studioApi,
  svgToDataUrl,
} from '../lib/api.ts';
import type { BrowserRenderQueueJob } from '../lib/browserRenderer.ts';

interface RenderPublishStageProps {
  project: StudioProject;
  rendering: boolean;
  generatingKit: boolean;
  activeRenderJob?: BrowserRenderQueueJob | null;
  onStartBrowserRender: (project: StudioProject) => void;
  onCancelBrowserRender: () => void;
  onRenderMp4: () => Promise<void>;
  onGeneratePublishingKit: (
    thumbnailAspectRatio?: '16:9' | '9:16',
    revisionNote?: string
  ) => Promise<void>;
  onGoToPreviewGate: () => void;
}

export function RenderPublishStage({
  project,
  rendering,
  generatingKit,
  activeRenderJob,
  onStartBrowserRender,
  onCancelBrowserRender,
  onRenderMp4,
  onGeneratePublishingKit,
  onGoToPreviewGate,
}: RenderPublishStageProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedTitleIdx, setSelectedTitleIdx] = useState(
    project.publishingKit?.selectedTitleIndex ?? 0
  );
  const [selectedRenderId, setSelectedRenderId] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [kitRevisionNote, setKitRevisionNote] = useState('');
  const [thumbSize, setThumbSize] = useState<'16:9' | '9:16'>(
    project.publishingKit?.thumbnailAspectRatio ||
      (project.config.aspectRatio === '9:16' ? '9:16' : '16:9')
  );
  const [downloadingThumb, setDownloadingThumb] = useState(false);

  useEffect(() => {
    setSelectedRenderId(null);
    setExportError(null);
    setThumbSize(
      project.publishingKit?.thumbnailAspectRatio ||
        (project.config.aspectRatio === '9:16' ? '9:16' : '16:9')
    );
  }, [project.id, project.publishingKit?.thumbnailAspectRatio, project.config.aspectRatio]);

  const isThisProjectJob = activeRenderJob?.projectId === project.id;
  const anyJobBusy =
    activeRenderJob?.status === 'rendering' || activeRenderJob?.status === 'uploading';
  const browserRendering = Boolean(isThisProjectJob && activeRenderJob?.status === 'rendering');
  const savingRenderCloud = Boolean(isThisProjectJob && activeRenderJob?.status === 'uploading');
  const browserProgress = isThisProjectJob ? activeRenderJob?.progress ?? null : null;
  const browserResult =
    isThisProjectJob && activeRenderJob?.status === 'completed' ? activeRenderJob.result : undefined;
  const browserError =
    exportError || (isThisProjectJob && activeRenderJob?.status === 'error' ? activeRenderJob.error : null);

  const gateBlocked = project.config.enforceSampleGate && !project.sampleApproval.approved;
  const completedRenders = project.renders.filter((r) => r.status === 'completed' && Boolean(r.videoUrl));
  const selectedSavedRender =
    (selectedRenderId ? completedRenders.find((r) => r.id === selectedRenderId) : null) ||
    completedRenders[0];
  const totalLoggedCost = project.generationLogs.reduce((s, l) => s + l.estimatedCostUsd, 0);
  const safeSlug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'episode';

  const showingSelectedSaved = Boolean(selectedRenderId && selectedSavedRender);
  const activeVideoUrl = showingSelectedSaved
    ? selectedSavedRender?.videoUrl
    : selectedSavedRender?.videoUrl || browserResult?.objectUrl;
  const activeVideoExt = showingSelectedSaved
    ? selectedSavedRender?.fileExt || (selectedSavedRender?.videoUrl?.endsWith('.webm') ? 'webm' : 'mp4')
    : selectedSavedRender?.fileExt ||
      browserResult?.fileExt ||
      (selectedSavedRender?.videoUrl?.endsWith('.webm') ? 'webm' : 'mp4');
  const activeResolution = showingSelectedSaved
    ? selectedSavedRender?.resolution
    : selectedSavedRender?.resolution || browserResult?.resolutionLabel;
  const activeDuration = showingSelectedSaved
    ? selectedSavedRender?.durationSec
    : selectedSavedRender?.durationSec ?? browserResult?.durationSec;
  const activeSizeBytes = showingSelectedSaved
    ? selectedSavedRender?.fileSizeBytes
    : selectedSavedRender?.fileSizeBytes ?? browserResult?.fileSizeBytes;
  const activeAspect = showingSelectedSaved
    ? selectedSavedRender?.aspectRatio || project.config.aspectRatio
    : project.config.aspectRatio;

  const handleExportDownload = async (
    kind: 'srt' | 'vtt' | 'manifest' | 'mode-a-prompts',
    ext: string
  ) => {
    try {
      setExportError(null);
      await studioApi.downloadExport(project.id, kind, `${safeSlug}.${ext}`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : `Failed to export ${kind}.`);
    }
  };

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-7 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E5E5EA]">
        <div>
          <h2 className="text-lg font-bold text-[#161618]">Final Video Render &amp; Publishing Kit</h2>
          <p className="text-xs text-[#6E6E73] mt-0.5 font-mono tabular-nums">
            WebCodecs Offline H.264/AAC MP4 (Locked CFR · Exact Duration) · {project.config.resolution} · {project.config.aspectRatio} · {project.config.fps}fps · Logged spend ${totalLoggedCost.toFixed(3)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={generatingKit}
            onClick={() => onGeneratePublishingKit(thumbSize)}
            className="px-3.5 py-2 rounded-lg bg-white border border-[#DCDCE2] hover:border-[#C7C7D1] disabled:opacity-40 text-xs font-medium text-[#161618] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${generatingKit ? 'animate-spin' : ''}`} />
            {generatingKit
              ? 'Generating Publishing Kit...'
              : project.publishingKit
                ? 'Regenerate Publishing Kit'
                : 'Generate YouTube Kit & Thumbnail'}
          </button>

          {browserRendering ? (
            <button
              type="button"
              onClick={onCancelBrowserRender}
              className="px-4 py-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] hover:bg-[#FEE2E2] text-[#B91C1C] font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Cancel Render
            </button>
          ) : (
            <button
              type="button"
              disabled={rendering || anyJobBusy || gateBlocked || project.scenes.length === 0}
              onClick={() => {
                setSelectedRenderId(null);
                setExportError(null);
                onStartBrowserRender(project);
              }}
              className="px-4 py-2 rounded-lg bg-[#F58216] hover:bg-[#E4730D] disabled:opacity-40 text-[#161618] font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <MonitorPlay className="w-3.5 h-3.5" />
              {savingRenderCloud
                ? 'Saving MP4 to Cloud...'
                : anyJobBusy
                  ? 'Render Queue Busy...'
                  : completedRenders.length > 0 || browserResult
                    ? 'Render New MP4 (WebCodecs)'
                    : 'Render MP4 (WebCodecs)'}
            </button>
          )}

          <button
            type="button"
            disabled={rendering || anyJobBusy || gateBlocked || project.scenes.length === 0}
            onClick={onRenderMp4}
            title="Uses server-side FFmpeg (requires local machine or dedicated Railway/Render worker; Vercel Serverless has a 60s limit and no FFmpeg)."
            className="px-3.5 py-2 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] disabled:opacity-40 text-white font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Film className="w-3.5 h-3.5 text-[#F58216]" />
            {rendering ? 'Encoding via Server FFmpeg...' : 'Server FFmpeg MP4'}
          </button>
        </div>
      </div>

      {/* Live WebCodecs Background Render Progress */}
      {browserRendering && browserProgress && (
        <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#9A3412] inline-flex items-center gap-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#EA580C]" />
              {browserProgress.detail}
            </span>
            <span className="font-mono font-bold text-[#9A3412] tabular-nums">
              {browserProgress.percent}%
              {browserProgress.totalSec > 0
                ? ` · ${formatTimecode(browserProgress.elapsedSec)} / ${formatTimecode(browserProgress.totalSec)}`
                : ''}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#FFEDD5] overflow-hidden">
            <div
              className="h-full bg-[#F58216] transition-all duration-200"
              style={{ width: `${Math.max(3, browserProgress.percent)}%` }}
            />
          </div>
          <p className="text-[11px] text-[#9A3412]/85">
            <strong>{browserProgress.encoderLabel}</strong> — encoding frame-by-frame offline with exact duration headers. You can freely navigate to Direction, Script, Storyboard, or other projects while this finishes in the floating queue toast!
          </p>
        </div>
      )}

      {savingRenderCloud && (
        <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl px-4 py-3 text-xs text-[#047857] flex items-center gap-2 font-medium">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          Uploading finished H.264 MP4 to your cloud library &amp; marking episode as Rendered...
        </div>
      )}

      {browserError && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-3 text-xs text-[#B91C1C]">
          {browserError}
        </div>
      )}

      {/* Gate Warning Banner */}
      {gateBlocked && (
        <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-[#9A3412]">
            <ShieldAlert className="w-4 h-4 text-[#EA580C] shrink-0" />
            <span>
              Sample Approval Gate is active for this project. Inspect and approve the opening preview in Stage 5 to unlock final rendering.
            </span>
          </div>
          <button
            type="button"
            onClick={onGoToPreviewGate}
            className="px-3.5 py-1.5 rounded-lg bg-[#18181B] text-white font-semibold text-xs whitespace-nowrap"
          >
            Open Preview Gate
          </button>
        </div>
      )}

      {/* Video Player + Export Deliverables */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-white border border-[#E5E5EA] rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-[#161618]">Master Video Output</h3>
              {activeVideoUrl && (
                <span className="px-2 py-0.5 rounded-md bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] text-[10px] font-bold uppercase tracking-wider">
                  {selectedSavedRender?.renderEngine === 'server-ffmpeg' && showingSelectedSaved
                    ? 'Server FFmpeg'
                    : 'Saved Build'}{' '}
                  · {activeVideoExt.toUpperCase()}
                </span>
              )}
            </div>
            {activeResolution && activeDuration !== undefined && (
              <span className="font-mono text-xs font-semibold text-[#15803D] tabular-nums">
                {activeResolution} · {formatTimecode(activeDuration)} ·{' '}
                {formatBytes(activeSizeBytes)}
              </span>
            )}
          </div>

          {activeVideoUrl ? (
            <div className="space-y-3">
              <div className="bg-[#0E1015] rounded-xl overflow-hidden border border-[#E5E5EA] flex justify-center">
                <video
                  key={activeVideoUrl}
                  controls
                  src={activeVideoUrl}
                  className={
                    activeAspect === '9:16'
                      ? 'max-h-[460px] aspect-[9/16]'
                      : 'w-full aspect-video'
                  }
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={activeVideoUrl}
                  download={`${safeSlug}.${activeVideoExt}`}
                  className="px-4 py-2 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] text-white font-semibold text-xs inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download {activeVideoExt.toUpperCase()} Video
                </a>
                <button
                  type="button"
                  onClick={() => void handleExportDownload('srt', 'srt')}
                  className="px-3 py-2 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] text-[#18181B] text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  SRT Subtitles
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportDownload('vtt', 'vtt')}
                  className="px-3 py-2 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] text-[#18181B] text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  VTT Captions
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportDownload('manifest', 'json')}
                  className="px-3 py-2 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] text-[#18181B] text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  Autopilot JSON
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportDownload('mode-a-prompts', 'txt')}
                  className="px-3 py-2 rounded-lg bg-[#EFEFF3] hover:bg-[#E4E4E9] text-[#18181B] text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Mode A Prompts
                </button>
              </div>
            </div>
          ) : (
            <div className="py-16 px-6 text-center bg-[#F7F7F9] rounded-xl border border-[#ECECF0] space-y-3">
              <MonitorPlay className="w-8 h-8 text-[#E57A17] mx-auto" />
              <div className="text-sm font-semibold text-[#161618]">Ready to Export Full Video</div>
              <p className="text-xs text-[#6E6E73] max-w-md mx-auto">
                Click <strong>Render Video in Browser</strong> to composite all {project.scenes.length} shots, AI video clips, dynamic camera choreography, VFX overlays, kinetic captions, voiceovers, music &amp; SFX directly on your machine — <strong>no 60s cloud timeout</strong>, and every version is saved to your library.
              </p>
              <div className="pt-1 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportDownload('manifest', 'json')}
                  className="px-3 py-1.5 rounded-lg bg-white border border-[#DCDCE2] hover:border-[#C7C7D1] text-[#27272A] text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  Export Autopilot JSON
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportDownload('srt', 'srt')}
                  className="px-3 py-1.5 rounded-lg bg-white border border-[#DCDCE2] hover:border-[#C7C7D1] text-[#27272A] text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Export SRT
                </button>
              </div>
            </div>
          )}

          {/* Render History Table (All Saved Versions — Click to Watch or Download) */}
          {project.renders.length > 0 && (
            <div className="pt-3 border-t border-[#ECECF0] space-y-2">
              <div className="text-xs font-bold text-[#161618]">
                Saved Render Versions ({project.renders.length})
              </div>
              <div className="divide-y divide-[#F0F0F4] text-xs">
                {project.renders.map((r, idx) => {
                  const ext = r.fileExt || (r.videoUrl?.endsWith('.webm') ? 'webm' : 'mp4');
                  const isViewing = activeVideoUrl === r.videoUrl;
                  return (
                    <div
                      key={r.id}
                      className={`py-2 px-2 rounded-lg flex flex-wrap items-center justify-between gap-2 ${
                        isViewing ? 'bg-[#FFF7ED]' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedRenderId(r.id)}
                        className="text-left font-mono text-[11px] text-[#27272A] hover:text-[#D96B0B] tabular-nums"
                      >
                        <span className="font-bold text-[#161618]">
                          v{project.renders.length - idx}
                        </span>{' '}
                        · {r.resolution} · {ext.toUpperCase()} · {formatTimecode(r.durationSec)} ·{' '}
                        {formatBytes(r.fileSizeBytes)}
                      </button>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-[11px] text-[#86868B]">
                          {formatRelativeDate(r.createdAt)}
                        </span>
                        {r.videoUrl && (
                          <>
                            <button
                              type="button"
                              onClick={() => setSelectedRenderId(r.id)}
                              className="text-[#52525B] hover:text-[#161618] font-medium"
                            >
                              {isViewing ? 'Playing' : 'Preview'}
                            </button>
                            <a
                              href={r.videoUrl}
                              download={`${safeSlug}-v${project.renders.length - idx}.${ext}`}
                              className="text-[#D96B0B] hover:text-[#B45309] font-semibold"
                            >
                              Download
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right 5 cols: YouTube Publishing Kit */}
        <div className="xl:col-span-5 bg-white border border-[#E5E5EA] rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#161618]">YouTube Publishing Kit</h3>
            {project.publishingKit?.thumbnailPngUrl && (
              <button
                type="button"
                disabled={downloadingThumb}
                onClick={async () => {
                  setDownloadingThumb(true);
                  setExportError(null);
                  try {
                    const isShort = project.publishingKit?.thumbnailAspectRatio === '9:16';
                    const fname = `${safeSlug}-thumbnail-${isShort ? '1080x1920-shorts' : '1280x720'}.png`;
                    await studioApi.downloadPublishingThumbnail(project.id, fname);
                  } catch (err) {
                    setExportError(
                      err instanceof Error ? err.message : 'Thumbnail PNG download failed.'
                    );
                  } finally {
                    setDownloadingThumb(false);
                  }
                }}
                className="text-xs font-semibold text-[#D96B0B] hover:text-[#B45309] disabled:opacity-50 inline-flex items-center gap-1"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                {downloadingThumb ? 'Downloading...' : 'Download PNG'}
              </button>
            )}
          </div>

          {/* Thumbnail Size Selector: Long-Form (16:9) vs Shorts (9:16) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#52525B]">Thumbnail Size</span>
              {project.publishingKit &&
                project.publishingKit.thumbnailAspectRatio !== thumbSize && (
                  <button
                    type="button"
                    disabled={generatingKit}
                    onClick={() => onGeneratePublishingKit(thumbSize)}
                    className="text-[11px] font-semibold text-[#D96B0B] hover:text-[#B45309] inline-flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3 h-3 ${generatingKit ? 'animate-spin' : ''}`} />
                    {generatingKit ? 'Generating...' : `Regenerate ${thumbSize}`}
                  </button>
                )}
            </div>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F4F4F7] border border-[#E5E5EA]">
              <button
                type="button"
                onClick={() => setThumbSize('16:9')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                  thumbSize === '16:9'
                    ? 'bg-white text-[#161618] shadow-xs border border-[#E2E2E7]'
                    : 'text-[#6E6E73] hover:text-[#161618]'
                }`}
              >
                Long-Form (16:9 · 1280×720)
              </button>
              <button
                type="button"
                onClick={() => setThumbSize('9:16')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                  thumbSize === '9:16'
                    ? 'bg-white text-[#161618] shadow-xs border border-[#E2E2E7]'
                    : 'text-[#6E6E73] hover:text-[#161618]'
                }`}
              >
                Shorts (9:16 · 1080×1920)
              </button>
            </div>
          </div>

          {!project.publishingKit ? (
            <div className="py-10 px-4 text-center bg-[#F7F7F9] rounded-xl border border-[#ECECF0] space-y-3">
              <div className="text-xs font-semibold text-[#161618]">
                Ready to Package for YouTube Studio
              </div>
              <p className="text-xs text-[#6E6E73]">
                Generate a{' '}
                <strong>
                  {thumbSize === '9:16' ? '1080×1920 Shorts' : '1280×720 Long-Form'}
                </strong>{' '}
                thumbnail, 5 high-CTR titles, SEO description, tags, and an engagement pinned comment matched to your episode.
              </p>
              <button
                type="button"
                disabled={generatingKit}
                onClick={() => onGeneratePublishingKit(thumbSize)}
                className="px-4 py-2 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] text-white font-semibold text-xs transition-colors"
              >
                {generatingKit
                  ? 'Generating Kit...'
                  : `Generate ${thumbSize === '9:16' ? 'Shorts (9:16)' : 'Long-Form (16:9)'} Kit`}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Thumbnail Preview */}
              <div
                className={
                  project.publishingKit.thumbnailAspectRatio === '9:16'
                    ? 'aspect-[9/16] max-w-[230px] mx-auto w-full rounded-xl overflow-hidden bg-[#111318] border border-[#E2E2E7]'
                    : 'aspect-video w-full rounded-xl overflow-hidden bg-[#111318] border border-[#E2E2E7]'
                }
              >
                <img
                  src={
                    project.publishingKit.thumbnailPngUrl ||
                    svgToDataUrl(project.publishingKit.thumbnailSvg)
                  }
                  alt="Generated YouTube thumbnail"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>

              {/* Request Changes & Re-Run with Full Episode Context */}
              <div className="p-3 rounded-xl bg-[#FFFBF5] border border-[#F58216]/40 space-y-2">
                <label className="text-[11px] font-bold text-[#9A3412] block">
                  Want tweaks? Tell AI what to change (keeps full episode context)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={kitRevisionNote}
                    onChange={(e) => setKitRevisionNote(e.target.value)}
                    placeholder="e.g., Make titles punchier, put Day 30 twist in thumbnail headline, shorter description..."
                    className="flex-1 bg-white border border-[#FDBA74] rounded-lg px-2.5 py-1.5 text-xs text-[#161618] focus:outline-none focus:border-[#E57A17]"
                  />
                  <button
                    type="button"
                    disabled={generatingKit || !kitRevisionNote.trim()}
                    onClick={async () => {
                      const note = kitRevisionNote.trim();
                      if (!note) return;
                      await onGeneratePublishingKit(thumbSize, note);
                      setKitRevisionNote('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#E57A17] hover:bg-[#C86610] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${generatingKit ? 'animate-spin' : ''}`} />
                    {generatingKit ? 'Updating...' : 'Apply Changes'}
                  </button>
                </div>
              </div>

              {/* 5 Title Options */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#27272A]">
                    High-CTR Title Candidates
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        'title',
                        project.publishingKit?.titles[selectedTitleIdx] || project.title
                      )
                    }
                    className="text-[11px] font-medium text-[#6E6E73] hover:text-[#D96B0B] inline-flex items-center gap-1"
                  >
                    {copiedKey === 'title' ? <Check className="w-3 h-3 text-[#15803D]" /> : <Copy className="w-3 h-3" />}
                    Copy selected
                  </button>
                </div>
                <div className="space-y-1">
                  {project.publishingKit.titles.map((t, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedTitleIdx(idx)}
                      className={`w-full text-left px-3 py-2 rounded-lg text-xs border transition-colors ${
                        selectedTitleIdx === idx
                          ? 'bg-[#FFF7ED] border-[#F58216] text-[#161618] font-semibold'
                          : 'bg-[#FAFAFC] border-[#E5E5EA] text-[#52525B] hover:text-[#161618]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#27272A]">Description</label>
                  <button
                    type="button"
                    onClick={() => copyText('desc', project.publishingKit?.description || '')}
                    className="text-[11px] font-medium text-[#6E6E73] hover:text-[#D96B0B] inline-flex items-center gap-1"
                  >
                    {copiedKey === 'desc' ? <Check className="w-3 h-3 text-[#15803D]" /> : <Copy className="w-3 h-3" />}
                    Copy
                  </button>
                </div>
                <div className="bg-[#F7F7F9] border border-[#E5E5EA] rounded-lg p-3 text-xs text-[#27272A] whitespace-pre-wrap max-h-32 overflow-y-auto leading-relaxed">
                  {project.publishingKit.description}
                </div>
              </div>

              {/* Pinned Comment & Tags */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#27272A]">Pinned Comment Hook</label>
                  <button
                    type="button"
                    onClick={() => copyText('pin', project.publishingKit?.pinnedComment || '')}
                    className="text-[11px] font-medium text-[#6E6E73] hover:text-[#D96B0B] inline-flex items-center gap-1"
                  >
                    {copiedKey === 'pin' ? <Check className="w-3 h-3 text-[#15803D]" /> : <Copy className="w-3 h-3" />}
                    Copy
                  </button>
                </div>
                <div className="bg-[#F7F7F9] border border-[#E5E5EA] rounded-lg p-2.5 text-xs text-[#27272A]">
                  {project.publishingKit.pinnedComment}
                </div>
              </div>

              <div className="text-[11px] text-[#86868B]">
                Tags: {project.publishingKit.tags.join(' · ')}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Stored Generation History Ledger */}
      {project.generationLogs.length > 0 && (
        <div className="bg-white border border-[#E5E5EA] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
          <div className="px-5 py-3.5 border-b border-[#ECECF0] flex items-center justify-between bg-[#FAFAFC]">
            <h3 className="text-xs font-bold text-[#161618]">
              Project Generation &amp; Cost Audit Ledger
            </h3>
            <span className="font-mono text-xs font-semibold text-[#D96B0B] tabular-nums">
              Total Logged: ${totalLoggedCost.toFixed(4)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#ECECF0] text-[11px] font-semibold text-[#71717A] bg-[#FAFAFC]">
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Stage</th>
                  <th className="py-2.5 px-4">Engine / Model</th>
                  <th className="py-2.5 px-4">Output Summary</th>
                  <th className="py-2.5 px-4 text-right">Est. Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F4]">
                {project.generationLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#FAFAFC]">
                    <td className="py-2.5 px-4 font-mono text-[11px] text-[#86868B] whitespace-nowrap">
                      {formatRelativeDate(log.timestamp)}
                    </td>
                    <td className="py-2.5 px-4 capitalize text-[#18181B] font-medium whitespace-nowrap">
                      {log.stage}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-[#6E6E73] whitespace-nowrap">
                      {log.model}
                    </td>
                    <td className="py-2.5 px-4 text-[#3F3F46]">{log.summary}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#18181B] whitespace-nowrap">
                      ${log.estimatedCostUsd.toFixed(4)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

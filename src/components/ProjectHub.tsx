import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Copy,
  Film,
  Plus,
  Search,
  Shapes,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { AspectRatio, EngineMode, ProjectStatus, StyleId, StudioProject } from '../shared/types.ts';
import { STYLE_CATALOG, getStyleById } from '../shared/catalog.ts';
import {
  buildFallbackVectorSvg,
  getVectorArtKitById,
  getVectorAssetById,
  getVectorAssetPreviewUrl,
  getVectorFormatById,
  isVectorProject,
} from '../shared/vectorLibrary.ts';
import { formatRelativeDate, formatTimecode, STATUS_LABELS, svgToDataUrl } from '../lib/api.ts';

interface ProjectHubProps {
  projects: StudioProject[];
  onOpenProject: (id: string) => void;
  onCreateNew: (presetStyleId?: StyleId) => void;
  onCloneNextEpisode: (project: StudioProject) => void;
  onDeleteProject: (id: string) => Promise<void> | void;
  onDeleteChannel?: (channelName: string) => Promise<void> | void;
}

const PIPELINE_ORDER: ProjectStatus[] = [
  'draft',
  'scripted',
  'storyboarded',
  'voiced',
  'approved',
  'rendered',
];

export function ProjectHub({
  projects,
  onOpenProject,
  onCreateNew,
  onCloneNextEpisode,
  onDeleteProject,
  onDeleteChannel,
}: ProjectHubProps) {
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<'all' | EngineMode>('all');
  const [styleFilter, setStyleFilter] = useState<'all' | StyleId>('all');
  const [ratioFilter, setRatioFilter] = useState<'all' | AspectRatio>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'duration'>('updated');
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'episode'; id: string; title: string; channel: string }
    | { kind: 'channel'; channel: string; episodeCount: number }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const channels = useMemo(
    () => Array.from(new Set(projects.map((p) => p.config.channelName))).sort(),
    [projects]
  );

  const featuredStyles = useMemo(
    () => STYLE_CATALOG.filter((s) => Boolean(s.showcaseImage)),
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects
      .filter((p) => {
        if (channelFilter !== 'all' && p.config.channelName !== channelFilter) return false;
        if (modeFilter !== 'all' && p.config.engineMode !== modeFilter) return false;
        if (styleFilter !== 'all' && p.config.styleId !== styleFilter) return false;
        if (ratioFilter !== 'all' && p.config.aspectRatio !== ratioFilter) return false;
        if (statusFilter !== 'all' && p.status !== statusFilter) return false;
        if (q) {
          const hay = `${p.title} ${p.config.channelName} ${p.config.nicheCategory} ${p.config.topicPrompt} ${p.config.styleId}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        if (sortBy === 'duration') return b.config.targetDurationSec - a.config.targetDurationSec;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [projects, search, channelFilter, modeFilter, styleFilter, ratioFilter, statusFilter, sortBy]);

  const stats = useMemo(() => {
    const totalScenes = projects.reduce((sum, p) => sum + p.scenes.length, 0);
    const totalVoiced = projects.reduce(
      (sum, p) => sum + p.scenes.filter((s) => Boolean(s.audioUrl)).length,
      0
    );
    const totalRendered = projects.reduce(
      (sum, p) => sum + p.renders.filter((r) => r.status === 'completed').length,
      0
    );
    const byStatus = PIPELINE_ORDER.map((st) => ({
      status: st,
      count: projects.filter((p) => p.status === st).length,
      meta: STATUS_LABELS[st],
    }));
    return {
      channels: channels.length,
      episodes: projects.length,
      totalScenes,
      totalVoiced,
      totalRendered,
      byStatus,
    };
  }, [projects, channels]);

  const resetFilters = () => {
    setSearch('');
    setChannelFilter('all');
    setModeFilter('all');
    setStyleFilter('all');
    setRatioFilter('all');
    setStatusFilter('all');
    setSortBy('updated');
  };

  const hasActiveFilters =
    search !== '' ||
    channelFilter !== 'all' ||
    modeFilter !== 'all' ||
    styleFilter !== 'all' ||
    ratioFilter !== 'all' ||
    statusFilter !== 'all';

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-8 space-y-6 sm:space-y-8">
      {/* Studio Overview Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 sm:gap-6">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl lg:text-[34px] font-extrabold tracking-tight text-[#161618] leading-tight">
            Direct daily episodes in <span className="text-[#E57A17]">one studio.</span>
          </h1>
          <p className="text-sm sm:text-[15px] text-[#6E6E73] leading-relaxed">
            Configure every storyline, visual style, voiceover, and FFmpeg render parameter across your channels—every step persisted cleanly through final export.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6 lg:gap-8 shrink-0 pb-1">
          <div>
            <div className="text-xs text-[#86868B]">Channels</div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#161618] mt-0.5">
              {stats.channels}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#86868B]">Episodes</div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#161618] mt-0.5">
              {stats.episodes}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#86868B]">Scenes Voiced</div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#161618] mt-0.5">
              {stats.totalVoiced}/{stats.totalScenes}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#86868B]">MP4 Renders</div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#D96B0B] mt-0.5">
              {stats.totalRendered}
            </div>
          </div>
        </div>
      </section>

      {/* DiskBuddy-Inspired Segmented Pipeline Distribution Bar */}
      <section className="bg-white border border-[#E5E5EA] rounded-2xl p-5 space-y-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[13px] font-semibold text-[#161618]">
            Studio Production Pipeline
          </div>
          <div className="text-xs text-[#6E6E73] font-mono tabular-nums">
            <span className="font-semibold text-[#161618]">{stats.episodes}</span> total episodes ·{' '}
            <span className="font-semibold text-[#161618]">{stats.totalScenes}</span> authored scenes
          </div>
        </div>

        {/* Segmented Matte Bar */}
        <div className="h-5 w-full rounded-lg bg-[#EFEFF3] overflow-hidden flex gap-[2px] p-[2px]">
          {stats.episodes === 0 ? (
            <div className="w-full h-full rounded-md bg-[#E4E4E9]" />
          ) : (
            stats.byStatus
              .filter((item) => item.count > 0)
              .map((item) => {
                const pct = (item.count / stats.episodes) * 100;
                const isSelected = statusFilter === item.status;
                return (
                  <button
                    key={item.status}
                    type="button"
                    onClick={() =>
                      setStatusFilter(isSelected ? 'all' : item.status)
                    }
                    title={`${item.meta.label}: ${item.count} episode(s) — click to filter`}
                    style={{
                      width: `${pct}%`,
                      backgroundColor: item.meta.barColor,
                    }}
                    className={`h-full rounded-[5px] transition-opacity ${
                      statusFilter !== 'all' && !isSelected ? 'opacity-30' : 'opacity-100 hover:opacity-85'
                    }`}
                  />
                );
              })
          )}
        </div>

        {/* Interactive Legend Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {stats.byStatus.map((item) => {
              const isSelected = statusFilter === item.status;
              return (
                <button
                  key={item.status}
                  type="button"
                  onClick={() => setStatusFilter(isSelected ? 'all' : item.status)}
                  className={`inline-flex items-center gap-1.5 transition-colors ${
                    isSelected
                      ? 'text-[#161618] font-semibold'
                      : item.count === 0
                        ? 'text-[#A1A1AA]'
                        : 'text-[#6E6E73] hover:text-[#161618]'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.meta.barColor }}
                  />
                  <span>{item.meta.label}</span>
                  <span className="font-mono tabular-nums text-[11px] text-[#8E8E93]">
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>
          {statusFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className="text-xs font-medium text-[#D96B0B] hover:text-[#B45309]"
            >
              Show all stages
            </button>
          )}
        </div>
      </section>

      {/* Featured Visual Style Presets Strip */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#161618]">
              Start From Signature Direction Styles
            </h2>
            <p className="text-xs text-[#6E6E73] mt-0.5">
              Launch a pre-configured episode with matched palettes, line weights, captions, and pacing across all {STYLE_CATALOG.length} visual styles.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onCreateNew()}
            className="text-xs font-semibold text-[#D96B0B] hover:text-[#B45309] transition-colors whitespace-nowrap shrink-0"
          >
            Browse all {STYLE_CATALOG.length} styles →
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {featuredStyles.map((style) => (
            <button
              key={style.id}
              type="button"
              onClick={() => onCreateNew(style.id)}
              className="group text-left rounded-xl overflow-hidden bg-white border border-[#E5E5EA] hover:border-[#D4D4DC] hover:shadow-[0_4px_16px_rgba(0,0,0,0.06)] transition-all flex flex-col"
            >
              <div className="relative aspect-video w-full bg-[#ECECF0] overflow-hidden">
                {style.showcaseImage ? (
                  <img
                    src={style.showcaseImage}
                    alt={`${style.code} ${style.name} visual style reference`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#86868B] text-xs">
                    {style.name}
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs text-white">
                  <span className="font-semibold">
                    {style.code} · {style.name}
                  </span>
                  <span className="text-[11px] text-[#FDBA74] opacity-0 group-hover:opacity-100 transition-opacity font-medium">
                    Use style →
                  </span>
                </div>
              </div>
              <div className="p-3.5 text-xs text-[#52525B] line-clamp-2 leading-relaxed">
                {style.bestFor}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Complete Multi-Dimensional Filter Bar */}
      <section className="space-y-4">
        <div className="bg-white border border-[#E5E5EA] rounded-2xl p-4 space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#161618]">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#E57A17]" />
              <span>Filter &amp; Query Projects</span>
              <span className="text-[#86868B] font-mono font-normal tabular-nums">
                ({filtered.length} of {projects.length})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 max-w-full">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-medium text-[#6E6E73] hover:text-[#161618] px-2.5 py-1 rounded-md hover:bg-[#F2F2F5] transition-colors whitespace-nowrap"
                >
                  Reset filters
                </button>
              )}
              <div className="flex items-center gap-1 p-1 bg-[#F2F2F5] rounded-lg border border-[#E5E5EA] max-w-full overflow-x-auto">
                {(['all', 'mode-b', 'mode-a'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setModeFilter(m)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      modeFilter === m
                        ? 'bg-white text-[#161618] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                        : 'text-[#6E6E73] hover:text-[#161618]'
                    }`}
                  >
                    {m === 'all' ? 'All Engines' : m === 'mode-b' ? 'Mode B · Code' : 'Mode A · Prompts'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="w-3.5 h-3.5 text-[#86868B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, topic, niche, or style..."
                className="w-full bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg pl-8 pr-3 py-2 text-xs text-[#161618] placeholder:text-[#8E8E93] focus:outline-none focus:bg-white focus:border-[#F58216]"
              />
            </div>

            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2.5 py-2 text-xs text-[#18181B] focus:outline-none focus:bg-white focus:border-[#F58216]"
            >
              <option value="all">All Channels</option>
              {channels.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>

            <select
              value={styleFilter}
              onChange={(e) => setStyleFilter(e.target.value as 'all' | StyleId)}
              className="bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2.5 py-2 text-xs text-[#18181B] focus:outline-none focus:bg-white focus:border-[#F58216]"
            >
              <option value="all">All {STYLE_CATALOG.length} Styles</option>
              {STYLE_CATALOG.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.code} · {st.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ProjectStatus)}
              className="bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2.5 py-2 text-xs text-[#18181B] focus:outline-none focus:bg-white focus:border-[#F58216]"
            >
              <option value="all">All Pipeline Stages</option>
              <option value="draft">Draft</option>
              <option value="scripted">Scripted</option>
              <option value="storyboarded">Storyboard Ready</option>
              <option value="voiced">Voiced</option>
              <option value="approved">Sample Approved</option>
              <option value="rendered">Rendered MP4</option>
            </select>

            <div className="flex gap-2">
              <select
                value={ratioFilter}
                onChange={(e) => setRatioFilter(e.target.value as 'all' | AspectRatio)}
                className="flex-1 bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2 py-2 text-xs text-[#18181B] focus:outline-none focus:bg-white focus:border-[#F58216]"
              >
                <option value="all">Ratio</option>
                <option value="16:9">16:9</option>
                <option value="9:16">9:16</option>
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'updated' | 'title' | 'duration')}
                className="flex-1 bg-[#F7F7F9] border border-[#E2E2E7] rounded-lg px-2 py-2 text-xs text-[#18181B] focus:outline-none focus:bg-white focus:border-[#F58216]"
              >
                <option value="updated">Recent</option>
                <option value="title">A–Z</option>
                <option value="duration">Length</option>
              </select>
            </div>
          </div>
        </div>

        {/* High-Density Clean Studio Project Table */}
        {filtered.length === 0 ? (
          <div className="bg-white border border-[#E5E5EA] rounded-2xl py-16 px-6 text-center space-y-3">
            <Film className="w-8 h-8 text-[#A1A1AA] mx-auto" />
            <div className="text-sm font-semibold text-[#161618]">No episodes match your filter</div>
            <p className="text-xs text-[#6E6E73] max-w-md mx-auto">
              Adjust your active search filters or launch a fresh stickman episode with custom niche direction.
            </p>
            <div className="pt-2 flex items-center justify-center gap-3">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-3.5 py-2 text-xs font-medium text-[#18181B] bg-[#EFEFF3] hover:bg-[#E4E4E9] rounded-lg transition-colors"
                >
                  Clear Filters
                </button>
              )}
              <button
                type="button"
                onClick={() => onCreateNew()}
                className="px-4 py-2 text-xs font-semibold text-[#161618] bg-[#F58216] hover:bg-[#E4730D] rounded-lg transition-colors inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Create First Episode
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-[#E5E5EA] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            {/* Mobile Stacked Episode Cards (< md) */}
            <div className="md:hidden divide-y divide-[#F0F0F4]">
              {filtered.map((proj) => {
                const style = getStyleById(proj.config.styleId);
                const statusInfo = STATUS_LABELS[proj.status];
                const firstScene = proj.scenes[0];
                const thumbSrc = firstScene?.customImageUrl
                  ? firstScene.customImageUrl
                  : firstScene?.svgCode
                    ? svgToDataUrl(firstScene.svgCode)
                    : style.showcaseImage || style.previewCardImage || '';
                const totalRuntime =
                  proj.scenes.length > 0
                    ? proj.scenes.reduce((s, sc) => s + (sc.audioDurationSec ?? sc.durationSec), 0)
                    : proj.config.targetDurationSec;
                const voicedCount = proj.scenes.filter((s) => Boolean(s.audioUrl)).length;

                return (
                  <div key={proj.id} className="p-4 space-y-3">
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        className="w-20 h-12 rounded-lg overflow-hidden bg-[#ECECF0] border border-[#E2E2E7] shrink-0"
                      >
                        {thumbSrc ? (
                          <img
                            src={thumbSrc}
                            alt={proj.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[10px] font-mono text-[#86868B]">
                            {proj.config.styleId}
                          </div>
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onOpenProject(proj.id)}
                          className="text-sm font-semibold text-[#161618] hover:text-[#D96B0B] text-left leading-snug line-clamp-2"
                        >
                          {proj.title}
                        </button>
                        <div className="text-[11px] text-[#6E6E73] mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span className="truncate max-w-[140px]">{proj.config.channelName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">Ep {proj.episodeNumber}</span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${statusInfo.colorClass}`}>
                            {statusInfo.label}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E6E73] font-mono tabular-nums bg-[#F7F7F9] rounded-lg px-3 py-2 border border-[#ECECF0]">
                      <span>
                        {style.code} · {proj.config.aspectRatio} · {formatTimecode(totalRuntime)}
                      </span>
                      <span>
                        {proj.scenes.length} shots · {voicedCount} voiced · {formatRelativeDate(proj.updatedAt)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        className="flex-1 py-2 px-3 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5"
                      >
                        Open Studio
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onCloneNextEpisode(proj)}
                        className="py-2 px-3 rounded-lg bg-[#F2F2F5] hover:bg-[#E5E5EA] text-[#18181B] font-medium text-xs inline-flex items-center gap-1"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Next Ep
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'episode',
                            id: proj.id,
                            title: proj.title,
                            channel: proj.config.channelName,
                          })
                        }
                        aria-label={`Delete ${proj.title}`}
                        className="p-2 rounded-lg text-[#86868B] hover:text-[#DC2626] hover:bg-[#FEF2F2] border border-[#ECECF0]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Data Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#ECECF0] text-[11px] font-semibold text-[#71717A] bg-[#FAFAFC]">
                    <th className="py-3 px-4">Episode &amp; Channel</th>
                    <th className="py-3 px-4">Style &amp; Format</th>
                    <th className="py-3 px-4">Pipeline Progress</th>
                    <th className="py-3 px-4 text-right">Runtime</th>
                    <th className="py-3 px-4">Updated</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F4] text-xs">
                  {filtered.map((proj) => {
                    const style = getStyleById(proj.config.styleId);
                    const statusInfo = STATUS_LABELS[proj.status];
                    const firstScene = proj.scenes[0];
                    const thumbSrc = firstScene?.customImageUrl
                      ? firstScene.customImageUrl
                      : firstScene?.svgCode
                        ? svgToDataUrl(firstScene.svgCode)
                        : style.showcaseImage || style.previewCardImage || '';
                    const totalRuntime =
                      proj.scenes.length > 0
                        ? proj.scenes.reduce((s, sc) => s + (sc.audioDurationSec ?? sc.durationSec), 0)
                        : proj.config.targetDurationSec;
                    const voicedCount = proj.scenes.filter((s) => Boolean(s.audioUrl)).length;
                    const projIsVector = isVectorProject(proj.config);

                    return (
                      <tr
                        key={proj.id}
                        className="hover:bg-[#FAFAFC] transition-colors group"
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3 min-w-[260px]">
                            <button
                              type="button"
                              onClick={() => onOpenProject(proj.id)}
                              className="w-16 h-10 rounded-md overflow-hidden bg-[#ECECF0] border border-[#E2E2E7] shrink-0"
                            >
                              {projIsVector ? (
                                (() => {
                                  const previewAssetId =
                                    firstScene?.vectorChoreography?.environmentId ||
                                    firstScene?.vectorChoreography?.graphics?.[0]?.assetId ||
                                    getVectorArtKitById(proj.config.vectorArtKit).defaultEnvironmentId;
                                  const previewEntry = getVectorAssetById(previewAssetId);
                                  const fallbackSrc = previewEntry
                                    ? svgToDataUrl(buildFallbackVectorSvg(previewEntry))
                                    : undefined;
                                  return (
                                    <img
                                      src={getVectorAssetPreviewUrl(previewAssetId, 'mini')}
                                      alt={proj.title}
                                      onError={(e) => {
                                        if (fallbackSrc && e.currentTarget.src !== fallbackSrc) {
                                          e.currentTarget.src = fallbackSrc;
                                        }
                                      }}
                                      className="w-full h-full object-cover"
                                    />
                                  );
                                })()
                              ) : thumbSrc ? (
                                <img
                                  src={thumbSrc}
                                  alt={proj.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-[10px] font-mono text-[#86868B]">
                                  {proj.config.styleId}
                                </div>
                              )}
                            </button>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onOpenProject(proj.id)}
                                className="text-[13px] font-semibold text-[#161618] hover:text-[#D96B0B] transition-colors text-left block truncate max-w-[300px]"
                              >
                                {proj.title}
                              </button>
                              <div className="text-[11px] text-[#6E6E73] mt-0.5 flex items-center gap-1.5 truncate">
                                <span>{proj.config.channelName}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">Ep {proj.episodeNumber}</span>
                                <span aria-hidden="true">·</span>
                                <span>{proj.config.nicheCategory}</span>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {projIsVector ? (
                            <div className="inline-flex items-center gap-1.5 text-[#1D4E4B] font-semibold">
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#E6F4F1] border border-[#9CD3CB] text-[10px] font-mono">
                                <Shapes className="w-3 h-3 text-[#357B78]" />
                                Vector SVG
                              </span>
                              <span className="text-xs">{getVectorFormatById(proj.config.vectorFormat).label}</span>
                            </div>
                          ) : (
                            <div className="text-[#18181B] font-medium">
                              {style.code} · {style.name}
                            </div>
                          )}
                          <div className="text-[11px] text-[#86868B] mt-0.5 font-mono tabular-nums">
                            {proj.config.aspectRatio} · {proj.config.resolution} · {proj.config.fps}fps
                          </div>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className={`font-semibold ${statusInfo.colorClass}`}>
                            {statusInfo.label}
                          </div>
                          <div className="text-[11px] text-[#86868B] mt-0.5 font-mono tabular-nums">
                            {proj.scenes.length} scenes · {voicedCount} voiced · {proj.renders.length} renders
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#27272A] whitespace-nowrap">
                          {formatTimecode(totalRuntime)}
                        </td>

                        <td className="py-3.5 px-4 text-[#6E6E73] font-mono tabular-nums text-[11px] whitespace-nowrap">
                          {formatRelativeDate(proj.updatedAt)}
                        </td>

                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenProject(proj.id)}
                              className="px-3 py-1.5 rounded-lg bg-[#18181B] hover:bg-[#2E2E33] text-white font-medium text-xs transition-colors inline-flex items-center gap-1"
                            >
                              Open
                              <ArrowRight className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onCloneNextEpisode(proj)}
                              title="Clone niche, style & cast for next daily episode"
                              className="p-1.5 rounded-lg text-[#6E6E73] hover:text-[#161618] hover:bg-[#EFEFF3] transition-colors"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: 'episode',
                                  id: proj.id,
                                  title: proj.title,
                                  channel: proj.config.channelName,
                                })
                              }
                              title="Delete episode"
                              className="p-1.5 rounded-lg text-[#8E8E93] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {channelFilter !== 'all' && onDeleteChannel && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                setDeleteTarget({
                  kind: 'channel',
                  channel: channelFilter,
                  episodeCount: projects.filter((p) => p.config.channelName === channelFilter).length,
                })
              }
              className="px-3 py-1.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] hover:bg-[#FEE2E2] text-[#B91C1C] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Entire Channel &ldquo;{channelFilter}&rdquo;
            </button>
          </div>
        )}
      </section>

      {/* Mini Delete Confirmation Popup */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[70] bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-white border border-[#E5E5EA] rounded-2xl p-5 shadow-[0_24px_64px_rgba(0,0,0,0.22)] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#161618]">
                  {deleteTarget.kind === 'channel' ? 'Delete Entire Channel?' : 'Delete Episode?'}
                </h3>
                <p className="text-xs text-[#6E6E73] mt-1 leading-relaxed">
                  {deleteTarget.kind === 'channel' ? (
                    <>
                      Permanently delete <strong className="text-[#161618]">{deleteTarget.channel}</strong> and all{' '}
                      <strong className="text-[#161618]">{deleteTarget.episodeCount}</strong> episode
                      {deleteTarget.episodeCount === 1 ? '' : 's'} inside it? This cannot be undone.
                    </>
                  ) : (
                    <>
                      Permanently delete <strong className="text-[#161618]">{deleteTarget.title}</strong> (from{' '}
                      {deleteTarget.channel}) along with its scenes, audio, and saved renders? This cannot be undone.
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 rounded-lg bg-[#F2F2F5] hover:bg-[#E5E5EA] text-[#18181B] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    if (deleteTarget.kind === 'channel') {
                      await onDeleteChannel?.(deleteTarget.channel);
                      setChannelFilter('all');
                    } else {
                      await onDeleteProject(deleteTarget.id);
                    }
                    setDeleteTarget(null);
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="px-3.5 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 text-white text-xs font-semibold"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

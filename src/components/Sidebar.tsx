import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  Cpu,
  Film,
  Folder,
  KeyRound,
  LayoutGrid,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Shapes,
  Trash2,
  User,
  Video,
  X,
} from 'lucide-react';
import type {
  ProviderKeyStatus,
  SettingsTabKey,
  StudioProject,
  StudioSettings,
} from '../shared/types.ts';
import { isVectorProject } from '../shared/vectorLibrary.ts';
import { STATUS_LABELS } from '../lib/api.ts';

interface SidebarProps {
  projects: StudioProject[];
  activeProjectId: string | null;
  isSettingsOpen: boolean;
  isCollapsedDesktop: boolean;
  isMobileOpen: boolean;
  studioSettings: StudioSettings | null;
  providers: ProviderKeyStatus[];
  authUserEmail?: string | null;
  onSignOut?: () => void;
  onSelectHub: () => void;
  onSelectProject: (id: string) => void;
  onOpenNewProject: (channelName?: string) => void;
  onOpenSettings: (tab?: SettingsTabKey) => void;
  onToggleDesktopCollapse: () => void;
  onCloseMobile: () => void;
  onDeleteProject?: (id: string) => Promise<void> | void;
  onDeleteChannel?: (channelName: string) => Promise<void> | void;
}

export function Sidebar({
  projects,
  activeProjectId,
  isSettingsOpen,
  isCollapsedDesktop,
  isMobileOpen,
  studioSettings,
  providers,
  authUserEmail,
  onSignOut,
  onSelectHub,
  onSelectProject,
  onOpenNewProject,
  onOpenSettings,
  onToggleDesktopCollapse,
  onCloseMobile,
  onDeleteProject,
  onDeleteChannel,
}: SidebarProps) {
  const [quickSearch, setQuickSearch] = useState('');
  const [engineFilter, setEngineFilter] = useState<'all' | 'vector' | 'media'>('all');
  const [collapsedChannels, setCollapsedChannels] = useState<Record<string, boolean>>({});
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'episode'; id: string; title: string; channel: string }
    | { kind: 'channel'; channel: string; episodeCount: number }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);
  const profileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [profileMenuOpen]);

  // Close profile menu whenever drawer closes
  useEffect(() => {
    if (!isMobileOpen) {
      setProfileMenuOpen(false);
    }
  }, [isMobileOpen]);

  const engineCounts = useMemo(() => {
    let vector = 0;
    let media = 0;
    for (const p of projects) {
      if (isVectorProject(p.config)) vector++;
      else media++;
    }
    return { all: projects.length, vector, media };
  }, [projects]);

  const grouped = projects.reduce<Record<string, StudioProject[]>>((acc, proj) => {
    const vec = isVectorProject(proj.config);
    if (engineFilter === 'vector' && !vec) return acc;
    if (engineFilter === 'media' && vec) return acc;
    const query = quickSearch.trim().toLowerCase();
    if (
      query &&
      !proj.title.toLowerCase().includes(query) &&
      !proj.config.channelName.toLowerCase().includes(query) &&
      !proj.config.styleId.toLowerCase().includes(query) &&
      !(proj.config.vectorArtKit || '').toLowerCase().includes(query)
    ) {
      return acc;
    }
    const ch = proj.config.channelName || 'Uncategorized Channel';
    if (!acc[ch]) acc[ch] = [];
    acc[ch].push(proj);
    return acc;
  }, {});

  const channelNames = Object.keys(grouped).sort((a, b) => a.localeCompare(b));

  const quickStats = useMemo(() => {
    const uniqueChannels = new Set(projects.map((p) => p.config.channelName)).size;
    let rendered = 0;
    let spend = 0;
    for (const p of projects) {
      rendered += p.renders.filter((r) => r.status === 'completed').length;
      for (const l of p.generationLogs || []) {
        spend += Number(l.estimatedCostUsd) || 0;
      }
    }
    return {
      channels: uniqueChannels,
      episodes: projects.length,
      rendered,
      spend,
    };
  }, [projects]);

  const toggleChannel = (name: string) => {
    setCollapsedChannels((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const profileName = studioSettings?.profileName || 'Creative Director';
  const studioHandle = studioSettings?.studioHandle || '@stickmandirector';
  const initials =
    profileName
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'SD';

  const routingBadge =
    studioSettings?.routingMode === 'openrouter-unified'
      ? 'OpenRouter'
      : studioSettings?.routingMode === 'custom-mix'
        ? 'Custom Mix'
        : 'Gemini Direct';

  const configuredProviders = providers.filter((p) => p.configured);

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      <div
        aria-hidden="true"
        onClick={onCloseMobile}
        className={`fixed inset-0 z-40 bg-black/35 backdrop-blur-[1px] transition-opacity duration-200 lg:hidden ${
          isMobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      <aside
        aria-label="Studio navigation"
        className={`fixed inset-y-0 left-0 z-50 w-[min(86vw,296px)] bg-[#F2F2F5] border-r border-[#E4E4E9] flex flex-col h-full select-none shadow-[0_18px_48px_rgba(0,0,0,0.18)] lg:shadow-none transition-[transform,width] duration-200 ease-out lg:static lg:z-auto lg:shrink-0 lg:relative ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${
          isCollapsedDesktop
            ? 'lg:w-[68px] lg:min-w-[68px] lg:overflow-visible'
            : 'lg:w-[268px] lg:overflow-visible'
        }`}
      >
        {/* Desktop Icon-Only Collapsed Rail */}
        {isCollapsedDesktop && (
          <div className="hidden lg:flex flex-col items-center h-full w-[68px] py-2.5 gap-2">
            <button
              type="button"
              onClick={() => onSelectHub()}
              title="Tube Miner — All Projects Hub"
              className="h-10 w-10 rounded-xl bg-white border border-[#E2E2E7] hover:border-[#F58216] flex items-center justify-center p-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors"
            >
              <img
                src="/brand/side-menu-icon.webp"
                alt="Tube Miner"
                className="w-full h-full object-contain"
              />
            </button>

            <button
              type="button"
              onClick={onToggleDesktopCollapse}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="h-8 w-8 rounded-lg bg-white/80 border border-[#DCDCE2] text-[#52525B] hover:text-[#161618] hover:border-[#C7C7D1] flex items-center justify-center transition-colors"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>

            <div className="w-8 border-t border-[#E4E4E9] my-0.5" />

            <button
              type="button"
              onClick={() => onOpenNewProject()}
              title="New Episode / Project"
              className="h-9 w-9 rounded-lg bg-[#F58216] hover:bg-[#E4730D] text-[#161618] flex items-center justify-center shadow-xs transition-colors"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
            </button>

            <button
              type="button"
              onClick={() => onSelectHub()}
              title="All Projects Hub"
              className={`h-9 w-9 rounded-lg flex items-center justify-center transition-colors ${
                activeProjectId === null && !isSettingsOpen
                  ? 'bg-white text-[#161618] border border-[#DCDCE2] shadow-xs'
                  : 'text-[#52525B] hover:text-[#161618] hover:bg-white/70'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>

            <div className="flex-1" />

            <button
              type="button"
              onClick={() => onOpenSettings('providers')}
              title="Studio Settings & API Routing"
              className={`h-9 w-9 rounded-lg flex items-center justify-center transition-colors ${
                isSettingsOpen
                  ? 'bg-[#18181B] text-white'
                  : 'text-[#52525B] hover:text-[#161618] hover:bg-white/70'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>

            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                title="Sign Out"
                className="h-9 w-9 rounded-lg text-[#71717A] hover:text-[#B91C1C] hover:bg-[#FEF2F2] flex items-center justify-center transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Full Expanded Sidebar (Always on mobile drawer; desktop when not collapsed) */}
        <div
          className={`w-full lg:w-[268px] flex-col h-full min-w-0 ${
            isCollapsedDesktop ? 'flex lg:hidden' : 'flex'
          }`}
        >
          {/* Studio Brand Row */}
          <div className="h-14 px-3.5 border-b border-[#E4E4E9] bg-[#F5F5F8] flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onSelectHub();
                onCloseMobile();
              }}
              title="Tube Miner — All Projects Hub"
              className="flex items-center min-w-0 shrink hover:opacity-90 transition-opacity"
            >
              <img
                src="/brand/dashboard-logo.webp"
                alt="Tube Miner"
                className="h-7 w-auto object-contain"
              />
            </button>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onOpenNewProject();
                  onCloseMobile();
                }}
                title="Create new project"
                aria-label="Create new project"
                className="h-8 w-8 lg:h-7 lg:w-7 rounded-md bg-white border border-[#DCDCE2] text-[#18181B] hover:border-[#F58216] hover:text-[#D96B0B] flex items-center justify-center transition-colors shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
              >
                <Plus className="w-4 h-4" />
              </button>
              {/* Desktop Collapse Toggle */}
              <button
                type="button"
                onClick={onToggleDesktopCollapse}
                title="Collapse side panel to icons"
                aria-label="Collapse side panel"
                className="hidden lg:flex h-7 w-7 rounded-md bg-white/80 border border-[#DCDCE2] text-[#52525B] hover:text-[#161618] hover:border-[#C7C7D1] items-center justify-center transition-colors shrink-0"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </button>
              {/* Mobile Drawer Close */}
              <button
                type="button"
                onClick={onCloseMobile}
                title="Close navigation"
                aria-label="Close navigation"
                className="flex lg:hidden h-8 w-8 rounded-md bg-white border border-[#DCDCE2] text-[#52525B] hover:text-[#161618] items-center justify-center transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Primary Workspace Link + Quick Search */}
          <div className="p-3 space-y-2.5 border-b border-[#E4E4E9] shrink-0">
            <button
              type="button"
              onClick={() => {
                onSelectHub();
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 lg:py-2 rounded-lg text-[13px] font-medium transition-colors ${
                activeProjectId === null && !isSettingsOpen
                  ? 'bg-white text-[#161618] border border-[#E2E2E7] shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
                  : 'text-[#52525B] hover:text-[#161618] hover:bg-white/60 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5 whitespace-nowrap">
                <LayoutGrid className="w-4 h-4 shrink-0" />
                All Projects Hub
              </span>
              <span className="font-mono text-xs tabular-nums text-[#86868B]">
                {projects.length}
              </span>
            </button>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#86868B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Filter channels or episodes..."
                className="w-full bg-white border border-[#E2E2E7] rounded-lg pl-8 pr-2.5 py-2 lg:py-1.5 text-xs text-[#18181B] placeholder:text-[#8E8E93] focus:outline-none focus:border-[#F58216]"
              />
            </div>

            {/* 3-Tab Pipeline Filter Switch (All / Vector / Media) */}
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#E6E6EC] border border-[#DDDDE4]">
              {(
                [
                  { id: 'all', label: 'All', count: engineCounts.all, activeCls: 'bg-white text-[#161618]' },
                  { id: 'vector', label: 'Vector', count: engineCounts.vector, activeCls: 'bg-[#357B78] text-white' },
                  { id: 'media', label: 'Media', count: engineCounts.media, activeCls: 'bg-[#E57A17] text-white' },
                ] as const
              ).map((tab) => {
                const active = engineFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setEngineFilter(tab.id)}
                    className={`py-1 px-1.5 rounded-md text-[10px] font-semibold transition-all inline-flex items-center justify-center gap-1 cursor-pointer ${
                      active
                        ? `${tab.activeCls} shadow-[0_1px_2px_rgba(0,0,0,0.08)]`
                        : 'text-[#52525B] hover:text-[#161618]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className={`font-mono text-[9px] tabular-nums ${active ? 'opacity-90' : 'opacity-65'}`}>
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Channel / Niche Project Hierarchy */}
          <div className="flex-1 overflow-y-auto px-2.5 py-2.5 space-y-2">
            <div className="px-1.5 flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider font-bold text-[#71717A]">
                {engineFilter === 'vector'
                  ? 'Vector Channels'
                  : engineFilter === 'media'
                    ? 'Image / Video Channels'
                    : 'Channels & Series'}
              </span>
              <span className="font-mono text-[10px] tabular-nums text-[#8E8E93]">
                {channelNames.length}
              </span>
            </div>

            {channelNames.length === 0 ? (
              <div className="px-2 py-6 text-center text-xs text-[#86868B]">
                No matching episodes.
              </div>
            ) : (
              channelNames.map((channel) => {
                const items = grouped[channel];
                const isCollapsed = Boolean(collapsedChannels[channel]);
                const channelIsVector = items.length > 0 && isVectorProject(items[0].config);
                return (
                  <div
                    key={channel}
                    className={`rounded-xl border transition-colors ${
                      channelIsVector
                        ? 'bg-[#F5FAF9]/70 border-[#D8EAE6]'
                        : 'bg-white/55 border-[#E6E6EC]'
                    }`}
                  >
                    <div className="flex items-center justify-between group px-2 py-1.5 rounded-t-xl hover:bg-black/[0.025]">
                      <button
                        type="button"
                        onClick={() => toggleChannel(channel)}
                        className="flex items-center gap-1.5 text-xs font-semibold text-[#18181B] truncate min-w-0 flex-1 text-left cursor-pointer"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="w-3 h-3 text-[#86868B] shrink-0" />
                        ) : (
                          <ChevronDown className="w-3 h-3 text-[#86868B] shrink-0" />
                        )}
                        {channelIsVector ? (
                          <Shapes className="w-3.5 h-3.5 text-[#357B78] shrink-0" />
                        ) : (
                          <Folder className="w-3.5 h-3.5 text-[#E57A17] shrink-0" />
                        )}
                        <span className="truncate">{channel}</span>
                      </button>
                      <div className="flex items-center gap-1 shrink-0 ml-1">
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-bold uppercase tracking-tight ${
                            channelIsVector
                              ? 'bg-[#DFF2EE] text-[#1D4E4B] border border-[#B2DCD4]'
                              : 'bg-[#FFF1E0] text-[#B45309] border border-[#F8D0A4]'
                          }`}
                        >
                          {channelIsVector ? 'SVG' : 'IMG'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onOpenNewProject(channel);
                            onCloseMobile();
                          }}
                          title={`New episode in ${channel}`}
                          className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 p-1 text-[#71717A] hover:text-[#D96B0B] transition-opacity"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        {onDeleteChannel && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget({
                                kind: 'channel',
                                channel,
                                episodeCount: items.length,
                              });
                            }}
                            title={`Delete entire channel "${channel}" (${items.length} episode${items.length === 1 ? '' : 's'})`}
                            className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 p-1 text-[#8E8E93] hover:text-[#DC2626] transition-opacity"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {!isCollapsed && (
                      <div className="px-1.5 pb-1.5 space-y-1">
                        {items.map((proj) => {
                          const isActive = proj.id === activeProjectId && !isSettingsOpen;
                          const statusMeta = STATUS_LABELS[proj.status];
                          const epIsVector = isVectorProject(proj.config);
                          return (
                            <div
                              key={proj.id}
                              className={`group/ep relative rounded-lg transition-colors border ${
                                isActive
                                  ? epIsVector
                                    ? 'bg-white text-[#161618] border-[#357B78]/60 shadow-[0_1px_2px_rgba(53,123,120,0.12)]'
                                    : 'bg-white text-[#161618] border-[#F58216]/60 shadow-[0_1px_2px_rgba(245,130,22,0.12)]'
                                  : 'text-[#3F3F46] border-transparent hover:bg-white/80'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectProject(proj.id);
                                  onCloseMobile();
                                }}
                                className="w-full text-left px-2 py-1.5 pr-7 cursor-pointer"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {epIsVector ? (
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                        isActive ? 'bg-[#357B78]' : 'bg-[#7BB6B1]'
                                      }`}
                                    />
                                  ) : (
                                    <Film
                                      className={`w-3 h-3 shrink-0 ${
                                        isActive ? 'text-[#E57A17]' : 'text-[#A1A1AA]'
                                      }`}
                                    />
                                  )}
                                  <span className="text-[12px] font-medium truncate">{proj.title}</span>
                                </div>
                                <div className="mt-0.5 pl-3.5 flex items-center gap-1.5 text-[10px] text-[#71717A] font-mono tabular-nums truncate">
                                  <span>Ep {proj.episodeNumber}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className={`font-sans font-semibold ${statusMeta.colorClass}`}>
                                    {statusMeta.label}
                                  </span>
                                </div>
                              </button>
                              {onDeleteProject && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDeleteTarget({
                                      kind: 'episode',
                                      id: proj.id,
                                      title: proj.title,
                                      channel,
                                    });
                                  }}
                                  title={`Delete episode "${proj.title}"`}
                                  className="absolute right-1 top-1/2 -translate-y-1/2 opacity-100 lg:opacity-0 lg:group-hover/ep:opacity-100 p-1 rounded-md text-[#8E8E93] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-opacity"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Bottom Primary Action + Studio Profile Dropdown Modal */}
          <div className="p-3 border-t border-[#E4E4E9] bg-[#F5F5F8] space-y-2.5 shrink-0" ref={profileRef}>
            <button
              type="button"
              onClick={() => {
                onOpenNewProject();
                onCloseMobile();
              }}
              className="w-full py-2.5 px-3 rounded-lg bg-[#F58216] hover:bg-[#E4730D] text-[#161618] font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
            >
              <Plus className="w-3.5 h-3.5" />
              New Episode Project
            </button>

            {/* Studio Profile Popover Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                className={`w-full p-2 rounded-xl border transition-colors flex items-center gap-2.5 text-left ${
                  profileMenuOpen || isSettingsOpen
                    ? 'bg-white border-[#F58216] shadow-[0_1px_4px_rgba(0,0,0,0.06)]'
                    : 'bg-white/80 border-[#E2E2E7] hover:bg-white hover:border-[#C7C7D1]'
                }`}
              >
                <div className="w-8 h-8 rounded-lg bg-[#18181B] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {initials}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[#161618] truncate">{profileName}</div>
                  <div className="text-[10px] font-mono text-[#6E6E73] truncate flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] inline-block shrink-0" />
                    {routingBadge} · {configuredProviders.length}/{providers.length || 5} keys
                  </div>
                </div>
                <ChevronsUpDown className="w-3.5 h-3.5 text-[#86868B] shrink-0" />
              </button>

              {/* Floating Profile, Stats & Model Routing Dropdown Modal */}
              {profileMenuOpen && (
                <div className="absolute left-0 bottom-[calc(100%+10px)] w-[min(calc(100vw-32px),304px)] max-h-[72dvh] overflow-y-auto bg-white border border-[#DCDCE2] rounded-2xl shadow-[0_18px_45px_rgba(0,0,0,0.14)] z-50">
                  {/* Header */}
                  <div className="px-4 py-3.5 bg-[#FAFAFC] border-b border-[#ECECF0] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[#18181B] text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#161618] truncate">{profileName}</div>
                        <div className="text-[11px] font-mono text-[#6E6E73] truncate">
                          {studioHandle}
                        </div>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-[#FFF7ED] border border-[#F58216]/40 text-[10px] font-mono font-semibold text-[#B45309] shrink-0">
                      {routingBadge}
                    </span>
                  </div>

                  {/* Quick Studio Stats */}
                  <div className="p-3.5 border-b border-[#ECECF0] grid grid-cols-2 gap-2">
                    <div className="px-2.5 py-2 rounded-lg bg-[#F7F7F9] border border-[#ECECF0]">
                      <div className="text-[10px] text-[#6E6E73]">Channels / Eps</div>
                      <div className="text-xs font-bold font-mono tabular-nums text-[#161618] mt-0.5">
                        {quickStats.channels} ch · {quickStats.episodes} eps
                      </div>
                    </div>
                    <div className="px-2.5 py-2 rounded-lg bg-[#F7F7F9] border border-[#ECECF0]">
                      <div className="text-[10px] text-[#6E6E73]">Rendered / Est. Spend</div>
                      <div className="text-xs font-bold font-mono tabular-nums text-[#161618] mt-0.5">
                        {quickStats.rendered} MP4 · ${quickStats.spend.toFixed(2)}
                      </div>
                    </div>
                  </div>

                  {/* Active AI Models Summary */}
                  <div className="px-4 py-3 border-b border-[#ECECF0] space-y-1.5 text-[11px]">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-[#86868B] flex items-center gap-1">
                      <Cpu className="w-3 h-3 text-[#E57A17]" />
                      Active AI Engine Routing
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#6E6E73]">Director</span>
                      <span className="font-mono text-[#161618] truncate max-w-[175px]">
                        {studioSettings?.taskRouting.director.model || 'gemini-4-hydrogen'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#6E6E73]">Image Art</span>
                      <span className="font-mono text-[#161618] truncate max-w-[175px]">
                        {studioSettings?.taskRouting.image.model || 'gemini-3.1-flash-lite-image'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#6E6E73]">Secrets Ready</span>
                      <span className="font-medium text-[#15803D] truncate max-w-[175px]">
                        {configuredProviders.length
                          ? configuredProviders.map((p) => p.id).join(', ')
                          : 'None detected'}
                      </span>
                    </div>
                  </div>

                  {/* Settings Navigation Links */}
                  <div className="p-2 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onOpenSettings('providers');
                        onCloseMobile();
                      }}
                      className="w-full px-3 py-2.5 lg:py-2 rounded-lg hover:bg-[#FFF7ED] text-left text-xs font-semibold text-[#161618] flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="inline-flex items-center gap-2">
                        <KeyRound className="w-3.5 h-3.5 text-[#E57A17]" />
                        AI Providers &amp; BYOK Routing
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#86868B]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onOpenSettings('usage');
                        onCloseMobile();
                      }}
                      className="w-full px-3 py-2.5 lg:py-2 rounded-lg hover:bg-[#F5F5F7] text-left text-xs font-medium text-[#27272A] flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Activity className="w-3.5 h-3.5 text-[#6E6E73]" />
                        Usage, Costs &amp; Model Stats
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#86868B]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onOpenSettings('profile');
                        onCloseMobile();
                      }}
                      className="w-full px-3 py-2.5 lg:py-2 rounded-lg hover:bg-[#F5F5F7] text-left text-xs font-medium text-[#27272A] flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="inline-flex items-center gap-2">
                        <User className="w-3.5 h-3.5 text-[#6E6E73]" />
                        Creator Profile &amp; Defaults
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#86868B]" />
                    </button>

                    {onSignOut && (
                      <div className="pt-1.5 mt-1.5 border-t border-[#ECECF0]">
                        {authUserEmail && (
                          <div className="px-3 py-1 text-[10px] font-mono text-[#86868B] truncate">
                            {authUserEmail}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            onCloseMobile();
                            onSignOut();
                          }}
                          className="w-full px-3 py-2.5 lg:py-2 rounded-lg hover:bg-[#FEF2F2] text-left text-xs font-semibold text-[#B91C1C] flex items-center gap-2 transition-colors"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          Sign Out
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Compact Settings Quick Icon Link for instant access */}
            <button
              type="button"
              onClick={() => {
                onOpenSettings('providers');
                onCloseMobile();
              }}
              className={`w-full py-2 lg:py-1.5 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                isSettingsOpen
                  ? 'bg-[#18181B] text-white'
                  : 'text-[#6E6E73] hover:text-[#161618] hover:bg-black/[0.04]'
              }`}
            >
              <Settings className="w-3 h-3" />
              Manage API Routing &amp; Settings
            </button>
          </div>
        </div>
      </aside>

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
                    } else {
                      await onDeleteProject?.(deleteTarget.id);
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
    </>
  );
}


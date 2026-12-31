import type {
  TimelineBannerThemeId,
  TimelineProgressionFrequency,
  TimelineScrollConfig,
  TimelineTimeUnit,
} from './types.ts';

export interface TimelineBannerTheme {
  id: TimelineBannerThemeId;
  label: string;
  headerBg: string;
  headerText: string;
  titleBg: string;
  titleText: string;
  captionBg: string;
  captionText: string;
  borderColor: string;
}

export const TIMELINE_BANNER_THEMES: TimelineBannerTheme[] = [
  {
    id: 'crimson-classic',
    label: 'Crimson Classic',
    headerBg: '#991B1B',
    headerText: '#FFFFFF',
    titleBg: '#FFFFFF',
    titleText: '#111827',
    captionBg: '#D8CEBE',
    captionText: '#1F2937',
    borderColor: '#18181B',
  },
  {
    id: 'amber-survival',
    label: 'Amber Survival',
    headerBg: '#B45309',
    headerText: '#FFFBEB',
    titleBg: '#FEF3C7',
    titleText: '#451A03',
    captionBg: '#EFE6D5',
    captionText: '#292524',
    borderColor: '#292524',
  },
  {
    id: 'emerald-nature',
    label: 'Forest Emerald',
    headerBg: '#166534',
    headerText: '#F0FDF4',
    titleBg: '#FFFFFF',
    titleText: '#14532D',
    captionBg: '#DCE8DF',
    captionText: '#1F2937',
    borderColor: '#14532D',
  },
  {
    id: 'cobalt-science',
    label: 'Cobalt Science',
    headerBg: '#1D4ED8',
    headerText: '#EFF6FF',
    titleBg: '#FFFFFF',
    titleText: '#1E3A8A',
    captionBg: '#E2E8F0',
    captionText: '#0F172A',
    borderColor: '#1E293B',
  },
  {
    id: 'obsidian-gold',
    label: 'Obsidian & Gold',
    headerBg: '#18181B',
    headerText: '#FACC15',
    titleBg: '#27272A',
    titleText: '#FAFAFA',
    captionBg: '#E4E4E7',
    captionText: '#18181B',
    borderColor: '#09090B',
  },
  {
    id: 'violet-mystery',
    label: 'Violet Mystery',
    headerBg: '#5B21B6',
    headerText: '#F5F3FF',
    titleBg: '#FFFFFF',
    titleText: '#2E1065',
    captionBg: '#EDE9FE',
    captionText: '#1E1B4B',
    borderColor: '#2E1065',
  },
];

export function getTimelineBannerTheme(id?: TimelineBannerThemeId): TimelineBannerTheme {
  return TIMELINE_BANNER_THEMES.find((t) => t.id === id) ?? TIMELINE_BANNER_THEMES[0];
}

/**
 * Recommends an ideal number of timeline panels based on target video duration
 * (~10 panels per minute, e.g., 50 panels for a 5-min video, 10 for a 1-min Short).
 */
export function computeRecommendedPanelCount(targetDurationSec: number): number {
  const safeSec = Math.max(20, targetDurationSec || 60);
  return Math.max(6, Math.min(60, Math.round((safeSec / 60) * 10)));
}

export function getDefaultTimelineScrollConfig(
  targetDurationSec = 60,
  aspectRatio: '16:9' | '9:16' = '16:9',
  branch: 'transition' | 'story' = 'transition'
): TimelineScrollConfig {
  return {
    branch,
    panelCount: computeRecommendedPanelCount(targetDurationSec),
    timeUnit: 'Day',
    progressionFrequency: 'none',
    bannerTheme: 'crimson-classic',
    narrationDensity: 'medium',
    visiblePanels: aspectRatio === '9:16' ? 1 : 3,
  };
}

/**
 * Computes deterministic milestone labels (e.g. "DAY 1", "DAY 2", ..., "DAY 10", "DAY 14", ...)
 * following the user's progressionFrequency rule:
 * - none:   +1 every panel (Day 1..N)
 * - low:    Day 1..10 (+1), then +2 (Day 12, 14, 16...)
 * - medium: Day 1..10 (+1), then +4 (Day 14, 18, 22...)
 * - high:   Day 1..10 (+1), then +5 (Day 15, 20, 25...)
 * - hybrid: Day 1..10 (+1), then escalating dramatic milestones (+2, +3, +5, +5, +10...)
 */
export function computeTimelineMilestones(
  panelCount: number,
  frequency: TimelineProgressionFrequency = 'none',
  timeUnit: TimelineTimeUnit = 'Day'
): string[] {
  const count = Math.max(1, Math.min(60, Math.round(panelCount || 12)));
  const unitUpper = timeUnit.toUpperCase();
  const labels: string[] = [];
  let current = 1;

  const hybridSteps = [2, 2, 3, 3, 5, 5, 5, 10, 10, 15, 20];
  let hybridIdx = 0;

  for (let i = 0; i < count; i++) {
    if (i === 0) {
      current = 1;
    } else if (i < 10 || frequency === 'none') {
      current += 1;
    } else if (frequency === 'low') {
      current += 2;
    } else if (frequency === 'medium') {
      current += 4;
    } else if (frequency === 'high') {
      current += 5;
    } else {
      const step = hybridSteps[Math.min(hybridIdx, hybridSteps.length - 1)];
      hybridIdx += 1;
      current += step;
    }

    if (timeUnit === 'Day' || timeUnit === 'Week' || timeUnit === 'Year') {
      labels.push(`${unitUpper} ${current}`);
    } else {
      labels.push(`${current} ${current === 1 ? unitUpper : `${unitUpper}S`}`);
    }
  }
  return labels;
}

/**
 * Computes the horizontal strip scroll offset & entrance animation for Timeline Side-Scroll Cards:
 * - Phase 1 (panels 0..visiblePanels-1): cards slide in one-by-one from the right to fill the frame
 *   (e.g., Panel 1 slides in -> Panel 2 slides in -> Panel 3 completes the 3-column viewport).
 * - Phase 2 (panel visiblePanels..panelCount-1): the entire horizontal strip glides smoothly leftward
 *   at an exact constant speed so the final panel settles cleanly at totalDurationSec.
 */
export function computeTimelineStripMotion(params: {
  elapsedSec: number;
  totalDurationSec: number;
  panelCount: number;
  visiblePanels: number;
  /** Optional exact per-panel timing intervals from actual voiceover durations so each card stays 100% synced with its narration */
  segmentTimings?: Array<{ startSec: number; endSec: number }>;
}): {
  /** Number of panel-widths the strip has scrolled left (0 during intro, up to max(0, panelCount - visiblePanels)) */
  scrollPanelsX: number;
  /** Per-panel slide-in progress (0 = off-right, 1 = seated in slot) for the first `visiblePanels` cards */
  introProgressForPanel: (panelIndex: number) => number;
  /** Index of the currently featured panel */
  activePanelIndex: number;
} {
  const count = Math.max(1, params.panelCount);
  const visible = Math.max(1, Math.min(count, params.visiblePanels));
  const totalDur = Math.max(1, params.totalDurationSec);
  const clamped = Math.max(0, Math.min(totalDur, params.elapsedSec));
  const timings =
    params.segmentTimings && params.segmentTimings.length === count
      ? params.segmentTimings
      : Array.from({ length: count }, (_, i) => ({
          startSec: (i * totalDur) / count,
          endSec: ((i + 1) * totalDur) / count,
        }));

  // Find active panel by exact segment timing
  let activePanelIndex = count - 1;
  for (let i = 0; i < count; i++) {
    if (clamped < timings[i].endSec) {
      activePanelIndex = i;
      break;
    }
  }

  // Piecewise-linear horizontal scroll locked 1:1 to each panel's actual narration interval:
  // - During panels 0..visible-1: scrollPanelsX = 0 (panels slide in to fill the frame)
  // - During panel k (k >= visible): scroll glides smoothly from (k - visible) -> (k - visible + 1)
  //   over the exact duration of panel k (entering cleanly at the start of panel k and holding readable!)
  const maxScrollPanels = Math.max(0, count - visible);
  let scrollPanelsX = 0;
  if (maxScrollPanels > 0 && activePanelIndex >= visible) {
    const seg = timings[activePanelIndex];
    const segDur = Math.max(0.2, seg.endSec - seg.startSec);
    const localProgress = Math.max(0, Math.min(1, (clamped - seg.startSec) / segDur));
    // Continuous, silky non-stop sideways glide locked 1:1 to each shot's exact voiceover duration
    scrollPanelsX = Math.min(maxScrollPanels, activePanelIndex - visible + localProgress);
  }

  const introProgressForPanel = (panelIndex: number): number => {
    if (panelIndex >= visible) return 1;
    const seg = timings[panelIndex];
    const segDur = Math.max(0.2, seg.endSec - seg.startSec);
    const slideDur = Math.min(0.65, segDur * 0.25);
    if (clamped <= seg.startSec) return 0;
    const raw = Math.min(1, (clamped - seg.startSec) / Math.max(0.15, slideDur));
    return 1 - Math.pow(1 - raw, 3);
  };

  return { scrollPanelsX, introProgressForPanel, activePanelIndex };
}

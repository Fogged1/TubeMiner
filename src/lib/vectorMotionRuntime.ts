import type {
  CustomVectorAsset,
  PaletteConfig,
  VectorMotionClip,
  VectorMotionPersonality,
  VectorSceneChoreography,
} from '../shared/types.ts';
import {
  buildFallbackVectorSvg,
  getVectorArtKitById,
  getVectorAssetById,
  getVectorAssetSvgUrl,
  resolveClipsForPlacement,
} from '../shared/vectorLibrary.ts';

export interface VectorMotionEvalOptions {
  personality?: VectorMotionPersonality;
  layerKind?: 'cast' | 'prop' | 'graphic' | 'environment';
  totalFrames?: number;
  phaseOffset?: number;
}

interface PersonalityPhysics {
  amp: number;
  speed: number;
  overshoot: number;
  idleEnergy: number;
  parallaxScale: number;
}

const PERSONALITY_PHYSICS: Record<VectorMotionPersonality, PersonalityPhysics> = {
  restrained: {
    amp: 0.95,
    speed: 0.92,
    overshoot: 0,
    idleEnergy: 0.85,
    parallaxScale: 0.8,
  },
  diagrammatic: {
    amp: 0.88,
    speed: 1.08,
    overshoot: 0.04,
    idleEnergy: 0.75,
    parallaxScale: 0.65,
  },
  elastic: {
    amp: 1.32,
    speed: 1.22,
    overshoot: 0.16,
    idleEnergy: 1.2,
    parallaxScale: 1.15,
  },
  theatrical: {
    amp: 1.48,
    speed: 1.12,
    overshoot: 0.12,
    idleEnergy: 1.3,
    parallaxScale: 1.25,
  },
};

interface PartSnapshot {
  el: Element;
  transform: string | null;
  opacity: string | null;
  display: string;
}

const snapshots = new WeakMap<SVGElement, PartSnapshot[]>();
const svgSourceCache = new Map<string, { svg: string; isFallback: boolean }>();
let realAssetsDetected: boolean | null = null;

function clamp(v: number, a = 0, b = 1): number {
  return Math.min(b, Math.max(a, v));
}

function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

function easeWithPersonality(t: number, overshoot: number): number {
  const c = clamp(t);
  if (overshoot <= 0.001) return ease(c);
  // Smooth easeOutBack spring feel for Elastic & Theatrical personalities
  const c1 = 1.70158 * (overshoot / 0.12);
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function prepare(svg: SVGElement): PartSnapshot[] {
  const existing = snapshots.get(svg);
  if (existing) return existing;
  const list: PartSnapshot[] = Array.from(svg.querySelectorAll('[data-part]')).map((el) => ({
    el,
    transform: el.getAttribute('transform'),
    opacity: el.getAttribute('opacity'),
    display: (el as HTMLElement | SVGElement).style?.display || '',
  }));
  snapshots.set(svg, list);
  return list;
}

export function resetVectorSvg(svg: SVGElement): void {
  for (const s of prepare(svg)) {
    if (s.transform === null) s.el.removeAttribute('transform');
    else s.el.setAttribute('transform', s.transform);
    if (s.opacity === null) s.el.removeAttribute('opacity');
    else s.el.setAttribute('opacity', s.opacity);
    if ((s.el as SVGElement).style) {
      (s.el as SVGElement).style.display = s.display;
    }
  }
}

function findPart(svg: SVGElement, name: string): SVGElement | undefined {
  return Array.from(svg.querySelectorAll('[data-part]')).find(
    (el) => el.getAttribute('data-part') === name
  ) as SVGElement | undefined;
}

function appendTransform(el: Element | undefined, value: string): void {
  if (!el) return;
  const prev = el.getAttribute('transform') || '';
  el.setAttribute('transform', prev ? `${prev} ${value}` : value);
}

function getPivot(el: Element | undefined): [number, number] {
  const raw = el?.getAttribute('data-pivot') || '256 256';
  const parts = raw.trim().split(/\s+/).map(Number);
  return [Number.isFinite(parts[0]) ? parts[0] : 256, Number.isFinite(parts[1]) ? parts[1] : 256];
}

function rotatePart(svg: SVGElement, name: string, angle: number): void {
  const el = findPart(svg, name);
  if (!el) return;
  const [x, y] = getPivot(el);
  appendTransform(el, `rotate(${angle.toFixed(3)} ${x} ${y})`);
}

function setExpression(svg: SVGElement, name: string): void {
  for (const el of Array.from(svg.querySelectorAll('[data-part^="mouth-"]'))) {
    const partName = el.getAttribute('data-part');
    if ((el as SVGElement).style) {
      (el as SVGElement).style.display = partName === `mouth-${name}` ? '' : 'none';
    }
  }
}

/**
 * Deterministic frame-driven SVG animation evaluator with MotionPersonality physics,
 * continuous living secondary motion (preventing 2–3s static holds), and 4-layer
 * environment parallax. Frame N always evaluates identically in Live Preview and MP4 Export.
 */
export function applyVectorFrame(
  svg: SVGElement,
  frame: number,
  fps: number,
  clips: VectorMotionClip[] = [],
  options: VectorMotionEvalOptions = {}
): void {
  if (!Number.isFinite(frame) || !Number.isFinite(fps) || fps <= 0) return;
  resetVectorSvg(svg);

  const phys = PERSONALITY_PHYSICS[options.personality || 'restrained'] || PERSONALITY_PHYSICS.restrained;
  const sec = frame / fps;
  const phase = options.phaseOffset || 0;
  const totalFrames = Math.max(30, options.totalFrames || fps * 4);
  const normT = clamp(frame / totalFrames);

  // 4-Layer Environment Parallax (sky, distant, midground, ground drift at distinct depth planes)
  if (options.layerKind === 'environment') {
    const pScale = phys.parallaxScale;
    const drift = (normT - 0.5) * 2; // -1 .. +1 smoothly over shot duration
    const sway = Math.sin(sec * 0.75 + phase) * 5 * pScale;
    const sky = findPart(svg, 'sky');
    const distant = findPart(svg, 'distant');
    const midground = findPart(svg, 'midground');
    const ground = findPart(svg, 'ground');
    if (sky) appendTransform(sky, `translate(${(drift * 8 * pScale + sway * 0.5).toFixed(2)} 0)`);
    if (distant) {
      appendTransform(
        distant,
        `translate(${(-drift * 18 * pScale).toFixed(2)} ${(Math.sin(sec * 0.6) * 2).toFixed(2)})`
      );
    }
    if (midground) {
      appendTransform(midground, `translate(${(-drift * 34 * pScale).toFixed(2)} 0)`);
    }
    if (ground) {
      appendTransform(ground, `translate(${(-drift * 14 * pScale).toFixed(2)} 0)`);
    }
    return;
  }

  let hasExplicitBlink = false;
  let hasActiveArmGesture = false;
  let hasExplicitExpression = false;

  for (const clip of clips) {
    const start = clip.startFrame || 0;
    const dur = Math.max(1, clip.durationFrames || fps);
    if (frame < start) continue;

    const f = frame - start;
    const rawT = clamp(f / dur);
    const progress = easeWithPersonality(rawT, clip.type === 'scale' || clip.type === 'move' ? phys.overshoot : 0);
    const target = clip.target || 'asset-root';
    const el = findPart(svg, target);
    const strength = (clip.strength ?? 1) * phys.amp;

    if (clip.type === 'move') {
      const a = Array.isArray(clip.from) ? clip.from : [0, 0];
      const b = Array.isArray(clip.to) ? clip.to : [0, 0];
      const tx = a[0] + (b[0] - a[0]) * progress;
      const ty = a[1] + (b[1] - a[1]) * progress;
      appendTransform(el, `translate(${tx.toFixed(3)} ${ty.toFixed(3)})`);
    } else if (clip.type === 'rotate') {
      const a = typeof clip.from === 'number' ? clip.from : 0;
      const b = typeof clip.to === 'number' ? clip.to : 0;
      rotatePart(svg, target, a + (b - a) * ease(rawT));
    } else if (clip.type === 'fade') {
      if (el) {
        const a = typeof clip.from === 'number' ? clip.from : 0;
        const b = typeof clip.to === 'number' ? clip.to : 1;
        el.setAttribute('opacity', clamp(a + (b - a) * ease(rawT), 0, 1).toFixed(4));
      }
    } else if (clip.type === 'scale') {
      const [x, y] = clip.pivot || getPivot(el);
      const a = typeof clip.from === 'number' ? clip.from : 0;
      const b = typeof clip.to === 'number' ? clip.to : 1;
      const s = Math.max(0.01, a + (b - a) * progress);
      appendTransform(el, `translate(${x} ${y}) scale(${s.toFixed(4)}) translate(${-x} ${-y})`);
    } else if (clip.type === 'idle') {
      const t = (f / fps) * phys.speed + phase;
      rotatePart(svg, 'head', Math.sin(t * 1.9) * 3.2 * strength);
      rotatePart(svg, 'torso', Math.sin(t * 1.15) * 1.8 * strength);
      rotatePart(svg, 'left-arm', Math.sin(t * 1.5 + 0.6) * 4.5 * strength);
      rotatePart(svg, 'right-arm', -Math.sin(t * 1.5) * 4.5 * strength);
    } else if (clip.type === 'blink') {
      hasExplicitBlink = true;
      const eyes = findPart(svg, 'eyes');
      const period = clip.periodFrames || Math.round(fps * 3.1);
      const phaseF = f % Math.max(4, period);
      const span = Math.max(4, Math.round(fps * 0.2));
      const s = phaseF < span ? Math.max(0.08, 1 - Math.sin((phaseF / span) * Math.PI)) : 1;
      const [ex, ey] = getPivot(eyes);
      appendTransform(eyes, `translate(${ex} ${ey}) scale(1 ${s.toFixed(4)}) translate(${-ex} ${-ey})`);
    } else if (clip.type === 'talk') {
      // Loop speaking mouth + alternating expressive hand gestures & head emphasis across the ENTIRE shot!
      hasActiveArmGesture = true;
      hasExplicitExpression = true;
      const t = (f / fps) * phys.speed + phase;
      const syllable = Math.floor(f / Math.max(2, Math.round(fps * 0.11))) % 5;
      setExpression(svg, syllable === 0 || syllable === 3 ? 'neutral' : 'talk');
      // Expressive alternating presenter hand gestures + torso & head rhythm
      const gestureBeat = Math.sin(t * 2.6);
      const emphPulse = Math.sin(t * 5.2) * 0.5 + 0.5;
      rotatePart(svg, 'head', Math.sin(t * 3.4) * 5.2 * strength);
      rotatePart(svg, 'torso', Math.sin(t * 1.7) * 2.6 * strength);
      rotatePart(svg, 'right-arm', (-26 - emphPulse * 24 * Math.max(0, gestureBeat)) * Math.min(1.4, strength));
      rotatePart(svg, 'right-forearm', (14 + Math.sin(t * 6.0) * 16) * Math.min(1.4, strength));
      rotatePart(svg, 'left-arm', (18 + emphPulse * 22 * Math.max(0, -gestureBeat)) * Math.min(1.4, strength));
      rotatePart(svg, 'left-forearm', (-10 + Math.cos(t * 5.4) * 14) * Math.min(1.4, strength));
      const brows = findPart(svg, 'brows');
      if (brows) {
        appendTransform(brows, `translate(0 ${(-emphPulse * 3.5 * strength).toFixed(2)})`);
      }
    } else if (clip.type === 'expression') {
      if (f < dur || clip.hold === true) {
        hasExplicitExpression = true;
        setExpression(svg, String(clip.value || 'neutral'));
      }
    } else if (clip.type === 'nod') {
      const cycle = Math.max(dur, Math.round(fps * 2.2));
      const localF = f % cycle;
      if (localF < dur) {
        rotatePart(svg, 'head', Math.sin((localF / dur) * Math.PI * 2) * 9.5 * strength);
        rotatePart(svg, 'torso', Math.sin((localF / dur) * Math.PI * 2) * 2.5 * strength);
      }
    } else if (clip.type === 'wave') {
      hasActiveArmGesture = true;
      const cycle = Math.max(dur + Math.round(fps * 0.6), Math.round(fps * 2.8));
      const localF = f % cycle;
      if (localF < dur) {
        const ramp =
          ease(clamp(localF / (fps * 0.28))) * ease(clamp((dur - localF) / (fps * 0.28)));
        rotatePart(svg, 'right-arm', -126 * ramp);
        rotatePart(svg, 'right-forearm', Math.sin((localF / fps) * 10.5 * phys.speed) * 20 * ramp * Math.min(1.3, phys.amp));
        rotatePart(svg, 'head', Math.sin((localF / fps) * 4.5) * 4.5 * ramp);
      }
    } else if (clip.type === 'walk') {
      hasActiveArmGesture = true;
      // Continuous stride loop across entire shot!
      const t = (f / fps) * 7.8 * phys.speed + phase;
      rotatePart(svg, 'left-leg', Math.sin(t) * 15 * strength);
      rotatePart(svg, 'right-leg', -Math.sin(t) * 15 * strength);
      rotatePart(svg, 'left-arm', -Math.sin(t) * 14 * strength);
      rotatePart(svg, 'right-arm', Math.sin(t) * 14 * strength);
      rotatePart(svg, 'torso', Math.cos(t) * 3.0 * strength);
      rotatePart(svg, 'head', Math.sin(t * 0.5) * 3.5 * strength);
      appendTransform(
        findPart(svg, 'asset-root'),
        `translate(0 ${(-Math.abs(Math.sin(t)) * 6.5 * Math.min(1.4, phys.amp)).toFixed(3)})`
      );
    } else if (clip.type === 'pulse') {
      const cycle = Math.max(dur + Math.round(fps * 0.9), Math.round(fps * 2.0));
      const localF = f % cycle;
      if (localF < dur) {
        const [x, y] = clip.pivot || getPivot(el);
        const s = 1 + Math.sin((localF / dur) * Math.PI) * 0.1 * strength;
        appendTransform(el, `translate(${x} ${y}) scale(${s.toFixed(4)}) translate(${-x} ${-y})`);
      }
    }
  }

  // CONTINUOUS LIVING SECONDARY MOTION LAYER — guarantees zero dead 2–3s static holds!
  const rootEl = findPart(svg, 'asset-root');
  if (options.layerKind === 'cast') {
    const t = sec * phys.speed + phase;
    // Continuous breathing lift + subtle weight shift on root
    if (rootEl) {
      const breathY = Math.sin(t * 2.3) * 2.8 * phys.idleEnergy;
      const swayX = Math.sin(t * 1.15) * 2.4 * phys.idleEnergy;
      appendTransform(rootEl, `translate(${swayX.toFixed(2)} ${breathY.toFixed(2)})`);
    }
    // If no active arm gesture clip ran on this frame, keep subtle living arms + head life
    if (!hasActiveArmGesture) {
      rotatePart(svg, 'torso', Math.sin(t * 1.45) * 2.1 * phys.idleEnergy);
      rotatePart(svg, 'head', Math.sin(t * 2.1 + 0.5) * 3.6 * phys.idleEnergy);
      rotatePart(svg, 'left-arm', Math.sin(t * 1.85) * 6.2 * phys.idleEnergy);
      rotatePart(svg, 'right-arm', -Math.sin(t * 1.85 + 0.7) * 6.8 * phys.idleEnergy);
      rotatePart(svg, 'right-forearm', Math.sin(t * 2.6) * 7.5 * phys.idleEnergy);
    }
    // Automatic natural eye blink even if clips omitted blink
    if (!hasExplicitBlink) {
      const eyes = findPart(svg, 'eyes');
      if (eyes) {
        const period = Math.round(fps * 3.2);
        const phaseF = (frame + Math.round(phase * fps)) % Math.max(4, period);
        const span = Math.max(4, Math.round(fps * 0.2));
        if (phaseF < span) {
          const s = Math.max(0.08, 1 - Math.sin((phaseF / span) * Math.PI));
          const [ex, ey] = getPivot(eyes);
          appendTransform(eyes, `translate(${ex} ${ey}) scale(1 ${s.toFixed(4)}) translate(${-ex} ${-ey})`);
        }
      }
    }
    if (!hasExplicitExpression) {
      // Subtle expressive brow movement during non-talking moments
      const brows = findPart(svg, 'brows');
      if (brows) {
        appendTransform(brows, `translate(0 ${(Math.sin(t * 1.9) * 1.8 * phys.idleEnergy).toFixed(2)})`);
      }
    }
  } else if (options.layerKind === 'prop' && rootEl) {
    // Post-entrance continuous living hover + subtle playful tilt + rhythmic micro-pulse
    const settle = ease(clamp(sec / 0.55));
    const t = sec * phys.speed + phase;
    const floatY = Math.sin(t * 2.7) * 5.5 * phys.idleEnergy * settle;
    const tiltDeg = Math.sin(t * 1.9 + 0.4) * 3.2 * phys.idleEnergy * settle;
    const beatScale = 1 + Math.max(0, Math.sin(t * 2.9)) * 0.032 * phys.idleEnergy * settle;
    const [px, py] = getPivot(rootEl);
    appendTransform(
      rootEl,
      `translate(0 ${floatY.toFixed(2)}) translate(${px} ${py}) rotate(${tiltDeg.toFixed(2)}) scale(${beatScale.toFixed(4)}) translate(${-px} ${-py})`
    );
  } else if (options.layerKind === 'graphic' && rootEl) {
    // Crisp continuous breathing pulse & gentle float for charts and reaction FX
    const settle = ease(clamp(sec / 0.45));
    const t = sec * phys.speed + phase;
    const floatY = Math.sin(t * 2.4) * 3.2 * phys.idleEnergy * settle;
    const pulseS = 1 + Math.sin(t * 3.1) * 0.022 * phys.idleEnergy * settle;
    const [px, py] = getPivot(rootEl);
    appendTransform(
      rootEl,
      `translate(0 ${floatY.toFixed(2)}) translate(${px} ${py}) scale(${pulseS.toFixed(4)}) translate(${-px} ${-py})`
    );
  }
}

export function parseTrustedSvg(svgSource: string, instanceId: string): SVGElement {
  const safeId = /^[a-zA-Z][\w-]*$/.test(instanceId) ? instanceId : 'asset';
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgSource, 'image/svg+xml');
  if (doc.querySelector('parsererror')) {
    throw new Error(`Invalid SVG source for ${safeId}`);
  }
  const svg = doc.documentElement as unknown as SVGElement;
  for (const el of Array.from(svg.querySelectorAll('[id]'))) {
    el.id = `${safeId}-${el.id}`;
  }
  for (const el of [svg, ...Array.from(svg.querySelectorAll('*'))]) {
    for (const a of Array.from(el.attributes)) {
      if (a.name === 'aria-labelledby' || a.name === 'aria-describedby') {
        el.setAttribute(
          a.name,
          a.value
            .split(/\s+/)
            .map((x) => `${safeId}-${x}`)
            .join(' ')
        );
      } else if (a.value.includes('url(#')) {
        el.setAttribute(
          a.name,
          a.value.replace(/url\(#([^)]*)\)/g, (_, id) => `url(#${safeId}-${id})`)
        );
      }
    }
  }
  prepare(svg);
  return svg;
}

export function mountVectorSvg(
  container: HTMLElement,
  svgSource: string,
  instanceId = 'asset'
): SVGElement {
  const svg = parseTrustedSvg(svgSource, instanceId);
  const imported = document.importNode(svg, true) as SVGElement;
  imported.setAttribute('width', '100%');
  imported.setAttribute('height', '100%');
  imported.style.display = 'block';
  imported.style.overflow = 'visible';
  container.replaceChildren(imported);
  prepare(imported);
  return imported;
}

/**
 * Loads an SVG asset from `/assets/vector-library/...` (or a custom project SVG asset),
 * falling back seamlessly to a matching Storycraft-contract SVG if the real artwork ZIP
 * hasn't been installed in `public/assets/vector-library/` yet.
 */
export async function loadVectorAssetSvg(
  assetId: string,
  customAssets: CustomVectorAsset[] = []
): Promise<{ svg: string; isFallback: boolean }> {
  const custom = customAssets.find((a) => a.id === assetId);
  if (custom?.svgCode?.includes('<svg')) {
    return { svg: custom.svgCode, isFallback: false };
  }

  const cached = svgSourceCache.get(assetId);
  if (cached) return cached;

  const entry = getVectorAssetById(assetId);
  if (!entry) {
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g data-part="asset-root"></g></svg>`,
      isFallback: true,
    };
  }

  const url = getVectorAssetSvgUrl(entry);
  try {
    const res = await fetch(url);
    if (res.ok) {
      const text = await res.text();
      if (text.trim().startsWith('<svg') || text.includes('<svg')) {
        realAssetsDetected = true;
        const result = { svg: text, isFallback: false };
        svgSourceCache.set(assetId, result);
        return result;
      }
    }
  } catch {
    // Fallback gracefully when asset file isn't mounted yet
  }

  if (realAssetsDetected === null) realAssetsDetected = false;
  const fallback = { svg: buildFallbackVectorSvg(entry), isFallback: true };
  svgSourceCache.set(assetId, fallback);
  return fallback;
}

export function areRealVectorAssetsDetected(): boolean | null {
  return realAssetsDetected;
}

export function clearVectorAssetCache(): void {
  svgSourceCache.clear();
  realAssetsDetected = null;
}

/**
 * Preloads all SVG layers referenced by a choreography for instant scrubbing & WebCodecs export.
 */
export async function preloadChoreographySvgs(
  choreography: VectorSceneChoreography,
  customAssets: CustomVectorAsset[] = []
): Promise<Map<string, string>> {
  const ids = new Set<string>();
  if (choreography.environmentId) ids.add(choreography.environmentId);
  for (const c of choreography.cast) ids.add(c.assetId);
  for (const p of choreography.props) ids.add(p.assetId);
  for (const g of choreography.graphics) ids.add(g.assetId);

  const map = new Map<string, string>();
  await Promise.all(
    Array.from(ids).map(async (id) => {
      const { svg } = await loadVectorAssetSvg(id, customAssets);
      map.set(id, svg);
    })
  );
  return map;
}

export interface PreparedVectorExportScene {
  choreography: VectorSceneChoreography;
  envSvg?: SVGElement;
  layers: Array<{
    kind: 'cast' | 'prop' | 'graphic';
    zIndex: number;
    svg: SVGElement;
    viewBox: [number, number, number, number];
    xPct: number;
    yPct: number;
    scale: number;
    flipX?: boolean;
    rotation?: number;
    clips: VectorMotionClip[];
    anchorMode: 'feet' | 'center';
    overlayLabels?: string[];
  }>;
  backgroundColor: string;
}

/**
 * Prepares all DOM-parsed SVG layers for a vector scene once before frame-by-frame WebCodecs export.
 */
export async function prepareVectorSceneForExport(
  choreography: VectorSceneChoreography,
  projectFps: number,
  palette: PaletteConfig,
  customAssets: CustomVectorAsset[] = []
): Promise<PreparedVectorExportScene> {
  const svgMap = await preloadChoreographySvgs(choreography, customAssets);
  const artKit = getVectorArtKitById(choreography.artKitId);
  const bg = choreography.backgroundColor || palette.background || artKit.palette.background;

  let envSvg: SVGElement | undefined;
  if (choreography.environmentId && svgMap.has(choreography.environmentId)) {
    envSvg = parseTrustedSvg(svgMap.get(choreography.environmentId)!, 'env_bg');
  }

  const layers: PreparedVectorExportScene['layers'] = [];

  for (const c of choreography.cast) {
    const src = svgMap.get(c.assetId);
    if (!src) continue;
    const entry = getVectorAssetById(c.assetId);
    const custom = customAssets.find((a) => a.id === c.assetId);
    const vb: [number, number, number, number] = entry?.viewBox || custom?.viewBox || [0, 0, 512, 768];
    layers.push({
      kind: 'cast',
      zIndex: c.zIndex,
      svg: parseTrustedSvg(src, c.instanceId),
      viewBox: vb,
      xPct: c.x,
      yPct: c.y,
      scale: c.scale,
      flipX: c.flipX,
      clips: resolveClipsForPlacement({
        recipeId: c.recipeId,
        clips: c.clips,
        expression: c.expression,
        projectFps,
      }),
      anchorMode: 'feet',
    });
  }

  for (const p of choreography.props) {
    const src = svgMap.get(p.assetId);
    if (!src) continue;
    const entry = getVectorAssetById(p.assetId);
    const custom = customAssets.find((a) => a.id === p.assetId);
    const vb: [number, number, number, number] = entry?.viewBox || custom?.viewBox || [0, 0, 512, 512];

    let xPct = p.x;
    let yPct = p.y;
    if (p.attachTo) {
      const host = choreography.cast.find((c) => c.instanceId === p.attachTo?.castInstanceId);
      if (host) {
        const dx = p.attachTo.anchor === 'left-hand' ? -6.5 * host.scale : p.attachTo.anchor === 'right-hand' ? 6.5 * host.scale : 0;
        const dy = p.attachTo.anchor === 'head' ? -46 * host.scale : -22 * host.scale;
        xPct = host.x + (host.flipX ? -dx : dx);
        yPct = host.y + dy;
      }
    }

    layers.push({
      kind: 'prop',
      zIndex: p.zIndex,
      svg: parseTrustedSvg(src, p.instanceId),
      viewBox: vb,
      xPct,
      yPct,
      scale: p.scale,
      rotation: p.rotation,
      clips: resolveClipsForPlacement({
        recipeId: p.recipeId,
        clips: p.clips,
        projectFps,
      }),
      anchorMode: 'center',
    });
  }

  for (const g of choreography.graphics) {
    const src = svgMap.get(g.assetId);
    if (!src) continue;
    const entry = getVectorAssetById(g.assetId);
    const custom = customAssets.find((a) => a.id === g.assetId);
    const vb: [number, number, number, number] = entry?.viewBox || custom?.viewBox || [0, 0, 512, 512];
    layers.push({
      kind: 'graphic',
      zIndex: g.zIndex,
      svg: parseTrustedSvg(src, g.instanceId),
      viewBox: vb,
      xPct: g.x,
      yPct: g.y,
      scale: g.scale,
      clips: resolveClipsForPlacement({
        recipeId: g.recipeId,
        clips: g.clips,
        projectFps,
      }),
      anchorMode: 'center',
      overlayLabels: g.overlayLabels,
    });
  }

  layers.sort((a, b) => a.zIndex - b.zIndex);

  return {
    choreography,
    envSvg,
    layers,
    backgroundColor: bg,
  };
}

const xmlSerializer = typeof XMLSerializer !== 'undefined' ? new XMLSerializer() : null;

async function svgElementToImage(svg: SVGElement, w: number, h: number): Promise<HTMLImageElement> {
  if (!xmlSerializer) throw new Error('XMLSerializer unavailable');
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  const raw = xmlSerializer.serializeToString(svg);
  const blob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * Deterministic frame-by-frame Canvas renderer for WebCodecs MP4 export.
 * Evaluates every SVG rig/prop/graphic using the exact same `applyVectorFrame` math as live Preview!
 */
export async function drawPreparedVectorFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  prepared: PreparedVectorExportScene,
  width: number,
  height: number,
  frame: number,
  totalFrames: number,
  fps: number,
  envImageCache?: { img: HTMLImageElement | null }
): Promise<void> {
  ctx.save();
  ctx.fillStyle = prepared.backgroundColor;
  ctx.fillRect(0, 0, width, height);

  // Smooth deterministic camera pan/zoom
  const cam = prepared.choreography.camera;
  if (cam) {
    const t = clamp(frame / Math.max(1, totalFrames));
    const z = cam.startZoom + (cam.endZoom - cam.startZoom) * t;
    const px = ((cam.panX || 0) * t * width) / 100;
    const py = ((cam.panY || 0) * t * height) / 100;
    ctx.translate(width / 2 + px, height / 2 + py);
    ctx.scale(z, z);
    ctx.translate(-width / 2, -height / 2);
  }

  const artKit = getVectorArtKitById(prepared.choreography.artKitId);
  const personality: VectorMotionPersonality =
    prepared.choreography.motionPersonality || artKit.motionPersonality;

  // 1. Environment background plate with live 4-layer depth parallax
  if (prepared.envSvg) {
    applyVectorFrame(prepared.envSvg, frame, fps, [], {
      personality,
      layerKind: 'environment',
      totalFrames,
      phaseOffset: 0,
    });
    const envImg = await svgElementToImage(prepared.envSvg, 1600, 900);
    if (envImageCache) envImageCache.img = envImg;
    // Cover-crop 16:9 environment onto target aspect ratio (works cleanly for both 16:9 and 9:16)
    const scaleCover = Math.max(width / 1600, height / 900);
    const dw = 1600 * scaleCover;
    const dh = 900 * scaleCover;
    ctx.drawImage(envImg, (width - dw) / 2, (height - dh) / 2, dw, dh);
  }

  // 2. Animated Cast, Props, and Explainer Graphics in strict zIndex order
  const baseUnit = Math.min(width, height);
  for (let layerIdx = 0; layerIdx < prepared.layers.length; layerIdx++) {
    const layer = prepared.layers[layerIdx];
    applyVectorFrame(layer.svg, frame, fps, layer.clips, {
      personality,
      layerKind: layer.kind,
      totalFrames,
      phaseOffset: layerIdx * 0.85,
    });
    const [, , vw, vh] = layer.viewBox;
    const img = await svgElementToImage(layer.svg, vw, vh);

    // Match VectorSceneStage.tsx sizing proportionally
    const targetH =
      layer.kind === 'cast'
        ? baseUnit * 0.62 * layer.scale
        : layer.kind === 'graphic'
          ? baseUnit * 0.54 * layer.scale
          : baseUnit * 0.34 * layer.scale;
    const targetW = targetH * (vw / Math.max(1, vh));

    const cx = (layer.xPct / 100) * width;
    const cy = (layer.yPct / 100) * height;

    ctx.save();
    if (layer.anchorMode === 'feet') {
      ctx.translate(cx, cy);
      if (layer.flipX) ctx.scale(-1, 1);
      ctx.drawImage(img, -targetW / 2, -targetH * 0.92, targetW, targetH);
    } else {
      ctx.translate(cx, cy);
      if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);
      ctx.drawImage(img, -targetW / 2, -targetH / 2, targetW, targetH);
    }
    ctx.restore();
  }

  ctx.restore();
}

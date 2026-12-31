import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CustomVectorAsset,
  PaletteConfig,
  VectorMotionClip,
  VectorMotionPersonality,
  VectorSceneChoreography,
} from '../shared/types.ts';
import {
  getVectorArtKitById,
  getVectorAssetById,
  resolveClipsForPlacement,
} from '../shared/vectorLibrary.ts';
import {
  applyVectorFrame,
  loadVectorAssetSvg,
  mountVectorSvg,
  type VectorMotionEvalOptions,
} from '../lib/vectorMotionRuntime.ts';

interface MountedSvgLayerProps {
  assetId: string;
  instanceId: string;
  frame: number;
  fps: number;
  clips: VectorMotionClip[];
  motionOptions?: VectorMotionEvalOptions;
  customAssets?: CustomVectorAsset[];
  preserveAspectRatio?: string;
  className?: string;
}

function MountedSvgLayer({
  assetId,
  instanceId,
  frame,
  fps,
  clips,
  motionOptions,
  customAssets,
  preserveAspectRatio,
  className,
}: MountedSvgLayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGElement | null>(null);
  const [svgSource, setSvgSource] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadVectorAssetSvg(assetId, customAssets).then(({ svg }) => {
      if (active) setSvgSource(svg);
    });
    return () => {
      active = false;
    };
  }, [assetId, customAssets]);

  useEffect(() => {
    if (!containerRef.current || !svgSource) return;
    try {
      const mounted = mountVectorSvg(containerRef.current, svgSource, instanceId);
      if (preserveAspectRatio) {
        mounted.setAttribute('preserveAspectRatio', preserveAspectRatio);
      }
      svgRef.current = mounted;
      applyVectorFrame(mounted, frame, fps, clips, motionOptions);
    } catch {
      svgRef.current = null;
    }
  }, [svgSource, instanceId, preserveAspectRatio]);

  useEffect(() => {
    if (!svgRef.current) return;
    applyVectorFrame(svgRef.current, frame, fps, clips, motionOptions);
  }, [
    frame,
    fps,
    clips,
    motionOptions?.personality,
    motionOptions?.layerKind,
    motionOptions?.totalFrames,
    motionOptions?.phaseOffset,
  ]);

  return <div ref={containerRef} className={className} />;
}

export interface VectorSceneStageProps {
  choreography: VectorSceneChoreography;
  frame: number;
  totalFrames: number;
  fps: number;
  aspectRatio: '16:9' | '9:16';
  motionPersonality?: VectorMotionPersonality;
  palette?: PaletteConfig;
  customAssets?: CustomVectorAsset[];
  className?: string;
}

/**
 * Deterministic React SVG compositor for Vector & Character Animation scenes.
 * Every visual element is evaluated purely from (frame, fps) using the exact same
 * math and layer geometry as WebCodecs MP4 export (`drawPreparedVectorFrameToCanvas`).
 */
export function VectorSceneStage({
  choreography,
  frame,
  totalFrames,
  fps,
  aspectRatio,
  motionPersonality,
  palette,
  customAssets = [],
  className = '',
}: VectorSceneStageProps) {
  const artKit = getVectorArtKitById(choreography.artKitId);
  const activePersonality: VectorMotionPersonality =
    motionPersonality || choreography.motionPersonality || artKit.motionPersonality;
  const bg = choreography.backgroundColor || palette?.background || artKit.palette.background;

  const camStyle = useMemo(() => {
    const cam = choreography.camera;
    if (!cam) return undefined;
    const t = Math.min(1, Math.max(0, frame / Math.max(1, totalFrames)));
    let punch = 0;
    if (typeof choreography.cameraPunchAt === 'number' && choreography.cameraPunchAt > 0) {
      const dist = Math.abs(t - choreography.cameraPunchAt);
      if (dist < 0.14) {
        punch = Math.cos((dist / 0.14) * (Math.PI / 2)) * 0.065;
      }
    }
    const zoom = cam.startZoom + (cam.endZoom - cam.startZoom) * t + punch;
    const tx = (cam.panX || 0) * t;
    const ty = (cam.panY || 0) * t;
    return {
      transform: `translate(${tx.toFixed(2)}%, ${ty.toFixed(2)}%) scale(${zoom.toFixed(4)})`,
      transformOrigin: 'center center',
    };
  }, [choreography.camera, choreography.cameraPunchAt, frame, totalFrames]);

  const orderedLayers = useMemo(() => {
    type LayerItem =
      | {
          kind: 'cast';
          key: string;
          zIndex: number;
          assetId: string;
          instanceId: string;
          x: number;
          y: number;
          scale: number;
          flipX?: boolean;
          clips: VectorMotionClip[];
          aspect: number;
        }
      | {
          kind: 'prop';
          key: string;
          zIndex: number;
          assetId: string;
          instanceId: string;
          x: number;
          y: number;
          scale: number;
          rotation?: number;
          clips: VectorMotionClip[];
          aspect: number;
        }
      | {
          kind: 'graphic';
          key: string;
          zIndex: number;
          assetId: string;
          instanceId: string;
          x: number;
          y: number;
          scale: number;
          clips: VectorMotionClip[];
          aspect: number;
          overlayLabels?: string[];
        };

    const items: LayerItem[] = [];

    for (const c of choreography.cast) {
      const entry = getVectorAssetById(c.assetId);
      const custom = customAssets.find((a) => a.id === c.assetId);
      const vb = entry?.viewBox || custom?.viewBox || [0, 0, 512, 768];
      items.push({
        kind: 'cast',
        key: `cast-${c.instanceId}`,
        zIndex: c.zIndex,
        assetId: c.assetId,
        instanceId: c.instanceId,
        x: c.x,
        y: c.y,
        scale: c.scale,
        flipX: c.flipX,
        clips: resolveClipsForPlacement({
          recipeId: c.recipeId,
          clips: c.clips,
          expression: c.expression,
          projectFps: fps,
        }),
        aspect: vb[2] / Math.max(1, vb[3]),
      });
    }

    for (const p of choreography.props) {
      const entry = getVectorAssetById(p.assetId);
      const custom = customAssets.find((a) => a.id === p.assetId);
      const vb = entry?.viewBox || custom?.viewBox || [0, 0, 512, 512];
      let x = p.x;
      let y = p.y;
      if (p.attachTo) {
        const host = choreography.cast.find((c) => c.instanceId === p.attachTo?.castInstanceId);
        if (host) {
          const dx =
            p.attachTo.anchor === 'left-hand'
              ? -6.5 * host.scale
              : p.attachTo.anchor === 'right-hand'
                ? 6.5 * host.scale
                : 0;
          const dy = p.attachTo.anchor === 'head' ? -46 * host.scale : -22 * host.scale;
          x = host.x + (host.flipX ? -dx : dx);
          y = host.y + dy;
        }
      }
      items.push({
        kind: 'prop',
        key: `prop-${p.instanceId}`,
        zIndex: p.zIndex,
        assetId: p.assetId,
        instanceId: p.instanceId,
        x,
        y,
        scale: p.scale,
        rotation: p.rotation,
        clips: resolveClipsForPlacement({
          recipeId: p.recipeId,
          clips: p.clips,
          projectFps: fps,
        }),
        aspect: vb[2] / Math.max(1, vb[3]),
      });
    }

    for (const g of choreography.graphics) {
      const entry = getVectorAssetById(g.assetId);
      const custom = customAssets.find((a) => a.id === g.assetId);
      const vb = entry?.viewBox || custom?.viewBox || [0, 0, 512, 512];
      items.push({
        kind: 'graphic',
        key: `graphic-${g.instanceId}`,
        zIndex: g.zIndex,
        assetId: g.assetId,
        instanceId: g.instanceId,
        x: g.x,
        y: g.y,
        scale: g.scale,
        clips: resolveClipsForPlacement({
          recipeId: g.recipeId,
          clips: g.clips,
          projectFps: fps,
        }),
        aspect: vb[2] / Math.max(1, vb[3]),
        overlayLabels: g.overlayLabels,
      });
    }

    items.sort((a, b) => a.zIndex - b.zIndex);
    return items;
  }, [choreography, customAssets, fps]);

  // Base height percentage relative to stage height so 16:9 and 9:16 scale identically to export
  const heightRatio = aspectRatio === '9:16' ? 9 / 16 : 1;

  return (
    <div
      className={`relative w-full h-full overflow-hidden select-none ${className}`}
      style={{ backgroundColor: bg }}
    >
      <div className="absolute inset-0 will-change-transform" style={camStyle}>
        {/* 1. Environment Background Plate (with 4-layer depth parallax) */}
        {choreography.environmentId && (
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            <MountedSvgLayer
              assetId={choreography.environmentId}
              instanceId={`env_${choreography.environmentId.replace(/[^a-zA-Z0-9_-]/g, '_')}`}
              frame={frame}
              fps={fps}
              clips={[]}
              motionOptions={{
                personality: activePersonality,
                layerKind: 'environment',
                totalFrames,
                phaseOffset: 0,
              }}
              customAssets={customAssets}
              preserveAspectRatio="xMidYMid slice"
              className="w-full h-full [&_svg]:w-full [&_svg]:h-full"
            />
          </div>
        )}

        {/* 2. Animated Cast, Props, and Explainer Graphics */}
        {orderedLayers.map((layer, layerIdx) => {
          const basePct =
            layer.kind === 'cast'
              ? 62 * heightRatio * layer.scale
              : layer.kind === 'graphic'
                ? 54 * heightRatio * layer.scale
                : 34 * heightRatio * layer.scale;

          const transform =
            layer.kind === 'cast'
              ? `translate(-50%, -92%)${layer.flipX ? ' scaleX(-1)' : ''}`
              : `translate(-50%, -50%)${layer.kind === 'prop' && layer.rotation ? ` rotate(${layer.rotation}deg)` : ''}`;

          return (
            <div
              key={layer.key}
              className="absolute pointer-events-none"
              style={{
                left: `${layer.x}%`,
                top: `${layer.y}%`,
                height: `${basePct}%`,
                aspectRatio: `${layer.aspect}`,
                zIndex: layer.zIndex,
                transform,
              }}
            >
              <MountedSvgLayer
                assetId={layer.assetId}
                instanceId={layer.instanceId}
                frame={frame}
                fps={fps}
                clips={layer.clips}
                motionOptions={{
                  personality: activePersonality,
                  layerKind: layer.kind,
                  totalFrames,
                  phaseOffset: layerIdx * 0.85,
                }}
                customAssets={customAssets}
                className="w-full h-full"
              />
            </div>
          );
        })}
        {/* 3. Niche-Matched Procedural Ambient FX Layer (bubbles, embers, dust, sparkles, speed-lines, spotlight) */}
        {choreography.ambientFx && choreography.ambientFx !== 'none' && (() => {
          const fx = choreography.ambientFx;
          const timeSec = frame / Math.max(1, fps);
          const accentColor = palette?.accent || artKit.palette.accent || '#F58216';
          return (
            <svg
              viewBox="0 0 1000 562"
              preserveAspectRatio="xMidYMid slice"
              className="absolute inset-0 w-full h-full pointer-events-none"
              style={{ zIndex: 45 }}
            >
              {fx === 'bubbles' &&
                Array.from({ length: 10 }).map((_, i) => {
                  const x = ((i * 97 + 60) % 920) + 40 + Math.sin(timeSec * 1.8 + i) * 14;
                  const y = 600 - (((timeSec * (55 + (i % 4) * 18) + i * 73) % 640));
                  const r = 6 + (i % 4) * 4;
                  return (
                    <g key={i} opacity={0.42}>
                      <circle cx={x} cy={y} r={r} fill="none" stroke="#E0F7FA" strokeWidth="2.5" />
                      <circle cx={x - r * 0.3} cy={y - r * 0.3} r={r * 0.22} fill="#FFFFFF" />
                    </g>
                  );
                })}
              {fx === 'embers' &&
                Array.from({ length: 12 }).map((_, i) => {
                  const x = ((i * 83 + 45) % 940) + 30 + Math.sin(timeSec * 2.4 + i * 1.3) * 18;
                  const y = 590 - (((timeSec * (70 + (i % 3) * 24) + i * 61) % 620));
                  const op = 0.35 + 0.55 * Math.abs(Math.sin(timeSec * 4 + i));
                  return (
                    <circle key={i} cx={x} cy={y} r={3 + (i % 3) * 1.8} fill={accentColor} opacity={op} />
                  );
                })}
              {fx === 'dust' &&
                Array.from({ length: 12 }).map((_, i) => {
                  const x = ((i * 89 + 50 + timeSec * (12 + (i % 3) * 6)) % 1020) - 10;
                  const y = ((i * 53 + 40) % 480) + Math.sin(timeSec * 1.2 + i) * 16;
                  const op = 0.22 + 0.35 * Math.abs(Math.sin(timeSec * 1.5 + i));
                  return <circle key={i} cx={x} cy={y} r={2.5 + (i % 3) * 1.5} fill="#FFFDF7" opacity={op} />;
                })}
              {fx === 'sparkles' &&
                Array.from({ length: 8 }).map((_, i) => {
                  const x = ((i * 127 + 90) % 860) + 70;
                  const y = ((i * 71 + 60) % 390) + 50;
                  const pulse = 0.35 + 0.65 * Math.abs(Math.sin(timeSec * 3.2 + i * 0.9));
                  const s = 10 + (i % 3) * 5;
                  return (
                    <path
                      key={i}
                      d={`M${x} ${y - s} L${x + s * 0.28} ${y - s * 0.28} L${x + s} ${y} L${x + s * 0.28} ${y + s * 0.28} L${x} ${y + s} L${x - s * 0.28} ${y + s * 0.28} L${x - s} ${y} L${x - s * 0.28} ${y - s * 0.28} Z`}
                      fill={accentColor}
                      opacity={pulse * 0.75}
                    />
                  );
                })}
              {fx === 'speed-lines' &&
                Array.from({ length: 14 }).map((_, i) => {
                  const angle = (i / 14) * Math.PI * 2 + Math.sin(timeSec * 6) * 0.03;
                  const r1 = 360 + (i % 3) * 28;
                  const r2 = 620;
                  return (
                    <line
                      key={i}
                      x1={500 + Math.cos(angle) * r1}
                      y1={281 + Math.sin(angle) * r1 * 0.65}
                      x2={500 + Math.cos(angle) * r2}
                      y2={281 + Math.sin(angle) * r2 * 0.65}
                      stroke={accentColor}
                      strokeWidth={i % 2 === 0 ? 3.5 : 2}
                      opacity={0.28}
                    />
                  );
                })}
              {fx === 'spotlight' && (
                <polygon
                  points={`${180 + Math.sin(timeSec * 0.9) * 35},0 ${420 + Math.sin(timeSec * 0.9) * 35},0 780,562 240,562`}
                  fill="#FFF8DC"
                  opacity="0.11"
                />
              )}
            </svg>
          );
        })()}
      </div>
    </div>
  );
}

/**
 * Compact live-looping SVG preview for a single asset + motion recipe.
 */
export function VectorAssetLivePreview({
  assetId,
  recipeId,
  playing = true,
  fps = 30,
  customAssets,
  className = '',
}: {
  assetId: string;
  recipeId?: string;
  playing?: boolean;
  fps?: number;
  customAssets?: CustomVectorAsset[];
  className?: string;
}) {
  const [frame, setFrame] = useState(0);
  const clips = useMemo(
    () =>
      resolveClipsForPlacement({
        recipeId,
        projectFps: fps,
      }),
    [recipeId, fps]
  );

  const previewLayerKind = useMemo<'cast' | 'prop' | 'graphic' | 'environment'>(() => {
    const entry = getVectorAssetById(assetId);
    const custom = customAssets?.find((a) => a.id === assetId);
    const cat = entry?.category || custom?.category;
    if (cat === 'characters') return 'cast';
    if (cat === 'environments') return 'environment';
    if (cat === 'graphics' || cat === 'effects') return 'graphic';
    return 'prop';
  }, [assetId, customAssets]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const start = performance.now();
    const loopFrames = 150;
    const tick = (now: number) => {
      const elapsedSec = (now - start) / 1000;
      setFrame(Math.floor(elapsedSec * fps) % loopFrames);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, fps, assetId, recipeId]);

  const instanceId = useMemo(
    () => `prev_${assetId.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
    [assetId]
  );

  return (
    <div className={`w-full h-full flex items-center justify-center ${className}`}>
      <MountedSvgLayer
        assetId={assetId}
        instanceId={instanceId}
        frame={frame}
        fps={fps}
        clips={clips}
        motionOptions={{
          personality: 'elastic',
          layerKind: previewLayerKind,
          totalFrames: 150,
          phaseOffset: 0,
        }}
        customAssets={customAssets}
        className="w-full h-full flex items-center justify-center"
      />
    </div>
  );
}

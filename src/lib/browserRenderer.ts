import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type {
  MusicMood,
  PropAsset,
  SfxCue,
  StoryScene,
  StudioProject,
  VfxOverlayStyle,
} from '../shared/types.ts';
import { getMusicMoodAudioUrl, resolveEffectiveVfx } from '../shared/catalog.ts';
import {
  computeTimelineStripMotion,
  getTimelineBannerTheme,
} from '../shared/timelineScroll.ts';
import {
  buildKineticCaptionTimeline,
  computeDynamicCameraTransform,
  type CameraTransformFrame,
  type KineticCaptionChunk,
} from '../shared/motion.ts';
import { svgToDataUrl } from './api.ts';
import {
  buildDefaultVectorChoreography,
  isVectorProject,
} from '../shared/vectorLibrary.ts';
import {
  drawPreparedVectorFrameToCanvas,
  prepareVectorSceneForExport,
  type PreparedVectorExportScene,
} from './vectorMotionRuntime.ts';

export interface BrowserRenderProgress {
  phase: 'loading' | 'audio' | 'encoding' | 'finalizing';
  percent: number;
  currentSceneIndex: number;
  totalScenes: number;
  currentFrame?: number;
  totalFrames?: number;
  elapsedSec: number;
  totalSec: number;
  encoderLabel: string;
  detail: string;
}

export interface BrowserRenderResult {
  blob: Blob;
  objectUrl: string;
  mimeType: string;
  fileExt: 'mp4' | 'webm';
  durationSec: number;
  width: number;
  height: number;
  resolutionLabel: string;
  fileSizeBytes: number;
  encoderLabel: string;
  createdAt: string;
}

export interface BrowserRenderQueueJob {
  id: string;
  projectId: string;
  projectTitle: string;
  aspectRatio: '16:9' | '9:16';
  status: 'rendering' | 'uploading' | 'completed' | 'error';
  progress: BrowserRenderProgress | null;
  result?: BrowserRenderResult;
  error?: string;
  startedAt: string;
}

interface PreparedScene {
  scene: StoryScene;
  startSec: number;
  endSec: number;
  durationSec: number;
  image: HTMLImageElement | null;
  video: HTMLVideoElement | null;
  propImages: Array<{ prop: PropAsset; image: HTMLImageElement }>;
  audioBuffer: AudioBuffer | null;
  captionChunks: KineticCaptionChunk[];
  vfxStyle: Exclude<VfxOverlayStyle, 'auto'>;
  vectorScene?: PreparedVectorExportScene | null;
  vectorEnvCache?: { img: HTMLImageElement | null };
}

interface Particle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  phase: number;
}

async function detectWebCodecsSupport(
  width: number,
  height: number,
  fps: number,
  videoBitrate: number
): Promise<{
  supported: boolean;
  videoCodec?: string;
  audioCodec?: 'aac' | 'opus';
  audioWebCodec?: string;
}> {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof AudioEncoder === 'undefined' ||
    typeof AudioData === 'undefined' ||
    typeof OfflineAudioContext === 'undefined'
  ) {
    return { supported: false };
  }

  // Ensure even dimensions for H.264
  const evenW = width % 2 === 0 ? width : width - 1;
  const evenH = height % 2 === 0 ? height : height - 1;

  const videoCandidates = [
    'avc1.640028', // High Profile L4.0 (crisp 1080p30)
    'avc1.4d002a', // Main Profile L4.2
    'avc1.42001f', // Baseline L3.1
    'avc1.42E01E', // Constrained Baseline
  ];

  let videoCodec: string | undefined;
  for (const codec of videoCandidates) {
    try {
      const check = await VideoEncoder.isConfigSupported({
        codec,
        width: evenW,
        height: evenH,
        bitrate: videoBitrate,
        framerate: fps,
      });
      if (check.supported) {
        videoCodec = codec;
        break;
      }
    } catch {
      // try next profile
    }
  }
  if (!videoCodec) return { supported: false };

  let audioCodec: 'aac' | 'opus' | undefined;
  let audioWebCodec: string | undefined;
  try {
    const aacCheck = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: 192_000,
    });
    if (aacCheck.supported) {
      audioCodec = 'aac';
      audioWebCodec = 'mp4a.40.2';
    }
  } catch {
    // try opus fallback
  }

  if (!audioCodec) {
    try {
      const opusCheck = await AudioEncoder.isConfigSupported({
        codec: 'opus',
        sampleRate: 48000,
        numberOfChannels: 2,
        bitrate: 160_000,
      });
      if (opusCheck.supported) {
        audioCodec = 'opus';
        audioWebCodec = 'opus';
      }
    } catch {
      // no supported audio encoder
    }
  }

  if (!audioCodec || !audioWebCodec) {
    return { supported: false };
  }

  return { supported: true, videoCodec, audioCodec, audioWebCodec };
}

function pickSupportedRecorderMime(): { mimeType: string; fileExt: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Your browser does not support video encoding.');
  }
  const candidates: Array<{ mimeType: string; fileExt: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', fileExt: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', fileExt: 'mp4' },
    { mimeType: 'video/mp4', fileExt: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', fileExt: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', fileExt: 'webm' },
    { mimeType: 'video/webm', fileExt: 'webm' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', fileExt: 'webm' };
}

async function loadImageCorsSafe(
  src: string,
  tempUrls: string[]
): Promise<HTMLImageElement | null> {
  if (!src) return null;

  const loadEl = (url: string, withCors: boolean) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      if (withCors) img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = url;
    });

  if (src.startsWith('data:') || src.startsWith('blob:')) {
    try {
      return await loadEl(src, false);
    } catch {
      return null;
    }
  }

  try {
    const res = await fetch(src, { mode: 'cors' });
    if (res.ok) {
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      tempUrls.push(objUrl);
      return await loadEl(objUrl, false);
    }
  } catch {
    // Fall through to direct CORS load
  }

  try {
    return await loadEl(src, true);
  } catch {
    return null;
  }
}

async function loadVideoCorsSafe(
  src: string,
  allowLoop: boolean,
  tempUrls: string[]
): Promise<HTMLVideoElement | null> {
  if (!src) return null;

  let effectiveUrl = src;
  if (!src.startsWith('data:') && !src.startsWith('blob:')) {
    try {
      const res = await fetch(src, { mode: 'cors' });
      if (res.ok) {
        const blob = await res.blob();
        effectiveUrl = URL.createObjectURL(blob);
        tempUrls.push(effectiveUrl);
      }
    } catch {
      // Fallback to direct URL with crossOrigin
    }
  }

  return new Promise<HTMLVideoElement | null>((resolve) => {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.playsInline = true;
    video.loop = allowLoop;
    video.preload = 'auto';

    let settled = false;
    const finish = (v: HTMLVideoElement | null) => {
      if (settled) return;
      settled = true;
      resolve(v);
    };

    const timer = window.setTimeout(() => finish(null), 15000);
    video.onloadeddata = () => {
      window.clearTimeout(timer);
      finish(video);
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      finish(null);
    };
    video.src = effectiveUrl;
    video.load();
  });
}

/**
 * Deterministic frame-accurate video seek used by the offline WebCodecs renderer.
 * Waits for the browser decoder to emit the decoded frame before drawing to Canvas,
 * completely eliminating frozen/stuttering frames on AI video clips!
 */
async function seekVideoExact(video: HTMLVideoElement, targetSec: number): Promise<void> {
  const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
  const clamped = Math.max(0, Math.min(Math.max(0, dur - 0.03), targetSec));
  if (Math.abs(video.currentTime - clamped) < 0.008 && video.readyState >= 2) {
    return;
  }

  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video.removeEventListener('seeked', onSeeked);
      window.clearTimeout(timer);
      resolve();
    };
    const onSeeked = () => finish();
    const timer = window.setTimeout(finish, 320);
    video.addEventListener('seeked', onSeeked, { once: true });
    try {
      video.currentTime = clamped;
    } catch {
      finish();
    }
  });
}

async function decodeAudioUrl(
  ctx: BaseAudioContext,
  url: string | undefined
): Promise<AudioBuffer | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    return await ctx.decodeAudioData(arr.slice(0));
  } catch {
    return null;
  }
}

function scheduleSfxCue(
  ctx: BaseAudioContext,
  dest: AudioNode,
  cue: SfxCue,
  atTime: number,
  volume: number
) {
  if (cue === 'none' || volume <= 0.01) return;
  const gain = ctx.createGain();
  const peak = Math.min(0.45, volume * 0.35);
  gain.connect(dest);

  const osc = ctx.createOscillator();
  osc.connect(gain);

  if (cue === 'whoosh') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, atTime);
    osc.frequency.exponentialRampToValueAtTime(520, atTime + 0.14);
    osc.frequency.exponentialRampToValueAtTime(110, atTime + 0.32);
    gain.gain.setValueAtTime(0.0001, atTime);
    gain.gain.linearRampToValueAtTime(peak, atTime + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, atTime + 0.34);
    osc.start(atTime);
    osc.stop(atTime + 0.36);
  } else if (cue === 'pop') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, atTime);
    osc.frequency.exponentialRampToValueAtTime(860, atTime + 0.09);
    gain.gain.setValueAtTime(peak, atTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, atTime + 0.14);
    osc.start(atTime);
    osc.stop(atTime + 0.16);
  } else if (cue === 'chime') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046.5, atTime);
    gain.gain.setValueAtTime(peak * 0.85, atTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, atTime + 0.5);
    osc.start(atTime);
    osc.stop(atTime + 0.52);
  } else if (cue === 'thud' || cue === 'tension-hit') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(cue === 'thud' ? 115 : 155, atTime);
    osc.frequency.exponentialRampToValueAtTime(34, atTime + 0.55);
    gain.gain.setValueAtTime(peak * 1.15, atTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, atTime + 0.62);
    osc.start(atTime);
    osc.stop(atTime + 0.65);
  } else if (cue === 'glitch') {
    osc.type = 'square';
    osc.frequency.setValueAtTime(640, atTime);
    osc.frequency.setValueAtTime(220, atTime + 0.05);
    osc.frequency.setValueAtTime(890, atTime + 0.1);
    gain.gain.setValueAtTime(peak * 0.55, atTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, atTime + 0.19);
    osc.start(atTime);
    osc.stop(atTime + 0.21);
  } else if (cue === 'paper') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, atTime);
    osc.frequency.exponentialRampToValueAtTime(260, atTime + 0.16);
    gain.gain.setValueAtTime(peak * 0.45, atTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, atTime + 0.18);
    osc.start(atTime);
    osc.stop(atTime + 0.2);
  } else {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, atTime);
    osc.frequency.exponentialRampToValueAtTime(310, atTime + 0.1);
    gain.gain.setValueAtTime(peak * 0.5, atTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, atTime + 0.12);
    osc.start(atTime);
    osc.stop(atTime + 0.14);
  }
}

function scheduleAmbientMusic(
  ctx: BaseAudioContext,
  dest: AudioNode,
  mood: MusicMood,
  volume: number,
  startTime: number,
  totalDurSec: number
): void {
  if (mood === 'none' || volume <= 0.005 || totalDurSec <= 0) return;
  const master = ctx.createGain();
  const target = Math.min(0.28, volume * 0.5);
  master.gain.setValueAtTime(0.0001, startTime);
  master.gain.linearRampToValueAtTime(target, startTime + 0.5);
  master.gain.setValueAtTime(target, Math.max(startTime + 0.5, startTime + totalDurSec - 0.6));
  master.gain.linearRampToValueAtTime(0.0001, startTime + totalDurSec);
  master.connect(dest);

  if (mood === 'dark-tension' || mood === 'mythic-drone') {
    const freqs = mood === 'dark-tension' ? [55, 82.41, 110] : [73.42, 110, 146.83];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const subGain = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, startTime);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(mood === 'dark-tension' ? 240 : 380, startTime);
      subGain.gain.setValueAtTime(idx === 0 ? 0.5 : idx === 1 ? 0.28 : 0.14, startTime);
      osc.connect(filter);
      filter.connect(subGain);
      subGain.connect(master);
      osc.start(startTime);
      osc.stop(startTime + totalDurSec + 0.1);
    });
    return;
  }

  const stepSec = mood === 'minimal-pulse' ? 0.56 : mood === 'retro-synth' ? 0.42 : 0.48;
  const notes =
    mood === 'minimal-pulse'
      ? [110, 110, 130.81, 98]
      : mood === 'retro-synth'
        ? [130.81, 164.81, 196.0, 146.83, 130.81, 196.0, 220.0, 164.81]
        : [261.63, 329.63, 392.0, 329.63, 293.66, 349.23, 440.0, 392.0];
  const wave: OscillatorType =
    mood === 'minimal-pulse' ? 'triangle' : mood === 'retro-synth' ? 'sawtooth' : 'sine';
  const cutoff = mood === 'minimal-pulse' ? 340 : mood === 'retro-synth' ? 620 : 900;
  const peak = mood === 'minimal-pulse' ? 0.4 : mood === 'retro-synth' ? 0.22 : 0.34;

  const totalSteps = Math.min(2600, Math.ceil(totalDurSec / stepSec));
  for (let i = 0; i < totalSteps; i++) {
    const t = startTime + i * stepSec;
    if (t >= startTime + totalDurSec) break;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(notes[i % notes.length], t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(stepSec * 0.9, 0.44));
    osc.connect(filter);
    filter.connect(env);
    env.connect(master);
    osc.start(t);
    osc.stop(t + stepSec);
  }
}

function drawCoverMedia(
  ctx: CanvasRenderingContext2D,
  media: HTMLImageElement | HTMLVideoElement,
  width: number,
  height: number
) {
  const srcW = media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth;
  const srcH = media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight;
  if (!srcW || !srcH) return;

  const scale = Math.max(width / srcW, height / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const dx = (width - drawW) / 2;
  const dy = (height - drawH) / 2;
  ctx.drawImage(media, dx, dy, drawW, drawH);
}

/**
 * High-fidelity studio VFX layer matching VfxCanvasOverlay.tsx 1:1
 * (true procedural film grain noise, glowing radial embers/dust, angled multi-depth rain,
 * crisp CRT scanlines, radial speedlines, and breathing cinematic vignette).
 */
function drawStudioVfxOverlay(
  ctx: CanvasRenderingContext2D,
  style: Exclude<VfxOverlayStyle, 'auto'>,
  intensity: number,
  accent: string,
  width: number,
  height: number,
  tSec: number,
  frameIndex: number,
  particles: Particle[]
) {
  if (style === 'none' || intensity <= 0.02) return;
  ctx.save();

  if (style === 'vignette-pulse' || style === 'dust-motes' || style === 'sparks-embers' || style === 'film-grain') {
    const pulse = style === 'vignette-pulse' ? 0.8 + Math.sin(tSec * 2.8) * 0.2 : 1;
    const edgeAlpha =
      style === 'vignette-pulse'
        ? 0.56 * intensity * pulse
        : style === 'film-grain'
          ? 0.34 * intensity
          : 0.4 * intensity;
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.28,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.74
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${edgeAlpha.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  if (style === 'dust-motes') {
    for (const p of particles) {
      const px = (((p.x + p.vx * tSec + Math.sin(tSec * 0.7 + p.phase) * 0.015) % 1) + 1) % 1;
      const py = (((p.y + p.vy * tSec) % 1) + 1) % 1;
      const cx = px * width;
      const cy = py * height;
      const radius = p.r * (width / 640) * 2.1;
      const twinkle = 0.65 + 0.35 * Math.sin(tSec * 2.1 + p.phase);
      const a = p.alpha * 0.58 * intensity * twinkle;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 2.2);
      g.addColorStop(0, `rgba(255, 248, 226, ${a.toFixed(3)})`);
      g.addColorStop(0.5, `rgba(255, 232, 188, ${(a * 0.45).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 232, 188, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === 'sparks-embers') {
    for (const p of particles) {
      const px = (((p.x + p.vx * 1.4 * tSec + Math.sin(tSec * 2.4 + p.phase) * 0.025) % 1) + 1) % 1;
      const py = (((p.y - p.vy * 2.1 * tSec) % 1) + 1) % 1;
      const cx = px * width;
      const cy = py * height;
      const radius = p.r * (width / 640) * 2.3;
      const flicker = 0.6 + 0.4 * Math.sin(tSec * 7.5 + p.phase);
      const a = p.alpha * 0.82 * intensity * flicker;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 2.4);
      g.addColorStop(0, `rgba(255, 244, 214, ${a.toFixed(3)})`);
      g.addColorStop(0.4, `rgba(249, 115, 22, ${(a * 0.75).toFixed(3)})`);
      g.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === 'rain-streaks') {
    ctx.lineCap = 'round';
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const depth = 0.65 + (i % 3) * 0.3;
      const px = (((p.x + tSec * 0.16 * depth) % 1) + 1) % 1 * width;
      const py = (((p.y + tSec * 1.65 * depth) % 1) + 1) % 1 * height;
      const len = 24 * depth * (height / 720);
      ctx.strokeStyle = `rgba(186, 230, 253, ${(0.34 * intensity * depth).toFixed(3)})`;
      ctx.lineWidth = 1.4 * depth;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - len * 0.24, py + len);
      ctx.stroke();
    }
  } else if (style === 'crt-scanlines') {
    ctx.fillStyle = `rgba(0, 0, 0, ${(0.22 * intensity).toFixed(3)})`;
    const step = Math.max(3, Math.round(height / 210));
    for (let y = 0; y < height; y += step) {
      ctx.fillRect(0, y, width, Math.max(1, Math.round(step * 0.42)));
    }
    // Subtle rolling refresh bar
    const rollY = ((tSec * 0.22) % 1) * height;
    const bar = ctx.createLinearGradient(0, rollY - 28, 0, rollY + 28);
    bar.addColorStop(0, 'rgba(255,255,255,0)');
    bar.addColorStop(0.5, `rgba(255,255,255,${(0.06 * intensity).toFixed(3)})`);
    bar.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = bar;
    ctx.fillRect(0, rollY - 28, width, 56);
  } else if (style === 'film-grain') {
    // Deterministic per-frame fine cinema grain speckles (authentic analog texture, zero scanlines!)
    let seed = (frameIndex * 1103515245 + 12345) >>> 0;
    const speckCount = Math.round(320 * intensity);
    const sz = Math.max(1.5, width / 720);
    for (let i = 0; i < speckCount; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const rx = (seed & 0xffff) / 0xffff;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const ry = (seed & 0xffff) / 0xffff;
      const light = (seed & 1) === 0;
      ctx.fillStyle = light
        ? `rgba(255,255,255,${(0.11 * intensity).toFixed(3)})`
        : `rgba(0,0,0,${(0.14 * intensity).toFixed(3)})`;
      ctx.fillRect(rx * width, ry * height, sz, sz);
    }
  } else if (style === 'comic-speedlines') {
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.34 * intensity).toFixed(3)})`;
    ctx.lineWidth = Math.max(2, width / 540);
    const cx = width / 2;
    const cy = height / 2;
    const inner = Math.min(width, height) * 0.38;
    const outer = Math.max(width, height) * 0.8;
    for (let i = 0; i < 32; i++) {
      const jitter = Math.sin(tSec * 14 + i * 2.1) * 0.028;
      const angle = (i / 32) * Math.PI * 2 + jitter;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
      ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
      ctx.stroke();
    }
    // Subtle accent edge flash
    ctx.strokeStyle = accent || '#F58216';
    ctx.globalAlpha = 0.22 * intensity;
    ctx.lineWidth = Math.max(1.5, width / 720);
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 + 0.14 + Math.cos(tSec * 10 + i) * 0.02;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * (inner * 1.08), cy + Math.sin(angle) * (inner * 1.08));
      ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Draws the Stage Presentation Overlays (split-comparison divider, progressive-reveal edge,
 * and kinetic-diagram 3-step beat bar) matching PreviewStage.tsx 1:1.
 */
function drawStagePresentationOverlay(
  ctx: CanvasRenderingContext2D,
  cam: CameraTransformFrame,
  scene: StoryScene,
  accent: string,
  width: number,
  height: number
) {
  ctx.save();

  if (cam.stageStyle === 'progressive-reveal' && cam.revealPercent < 99.5) {
    const edgeX = (width * cam.revealPercent) / 100;
    const grad = ctx.createLinearGradient(edgeX - 18, 0, edgeX + 18, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, accent || '#F58216');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = grad;
    ctx.fillRect(edgeX - 18, 0, 36, height);
  } else if (cam.stageStyle === 'split-comparison') {
    const splitX = (width * cam.splitDividerPercent) / 100;
    ctx.strokeStyle = accent || '#F58216';
    ctx.lineWidth = Math.max(3, Math.round(width / 360));
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.moveTo(splitX, 0);
    ctx.lineTo(splitX, height);
    ctx.stroke();
    ctx.setLineDash([]);

    // Center glowing handle dot
    ctx.fillStyle = accent || '#F58216';
    ctx.beginPath();
    ctx.arc(splitX, height * 0.5, Math.max(7, Math.round(width / 150)), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else if (cam.stageStyle === 'kinetic-diagram' && scene.beatState) {
    const steps = [
      { label: '01', text: scene.beatState.startVisual || 'Setup' },
      { label: '02', text: scene.beatState.visualChange || 'Shift' },
      { label: '03', text: scene.beatState.endVisual || 'Payoff' },
    ];
    const pad = Math.round(Math.min(width, height) * 0.035);
    const pillH = Math.max(26, Math.round(height * 0.042));
    const pillW = Math.min(Math.round(width * 0.25), 240);
    const gap = 8;

    steps.forEach((step, idx) => {
      const active = idx <= cam.diagramStepIndex;
      const isCurrent = idx === cam.diagramStepIndex;
      const x = pad + idx * (pillW + gap);
      const y = pad;
      ctx.fillStyle = isCurrent ? 'rgba(18, 18, 22, 0.88)' : 'rgba(18, 18, 22, 0.58)';
      ctx.strokeStyle = active ? accent || '#F58216' : 'rgba(255,255,255,0.22)';
      ctx.lineWidth = isCurrent ? 2.5 : 1.2;
      ctx.beginPath();
      ctx.roundRect(x, y, pillW, pillH, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = active ? accent || '#F58216' : 'rgba(255,255,255,0.55)';
      ctx.font = `800 ${Math.max(10, Math.round(pillH * 0.42))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(step.label, x + 10, y + pillH / 2);

      ctx.fillStyle = active ? '#FFFFFF' : 'rgba(255,255,255,0.6)';
      ctx.font = `600 ${Math.max(10, Math.round(pillH * 0.42))}px "Plus Jakarta Sans", sans-serif`;
      const clipped = step.text.length > 22 ? `${step.text.slice(0, 21)}…` : step.text;
      ctx.fillText(clipped, x + 34, y + pillH / 2);
    });
  }

  ctx.restore();
}

function drawPropPopIn(
  ctx: CanvasRenderingContext2D,
  propEntry: { prop: PropAsset; image: HTMLImageElement },
  cam: CameraTransformFrame,
  elapsedInScene: number,
  sceneDuration: number,
  width: number,
  height: number,
  accent: string
) {
  if (elapsedInScene < 0.25 || elapsedInScene > sceneDuration - 0.15) return;
  const enterT = Math.min(1, (elapsedInScene - 0.25) / 0.32);
  const scale = 0.75 + 0.25 * (1 - Math.pow(1 - enterT, 3));
  const cardSize = Math.round(Math.min(width, height) * 0.2);
  const pad = Math.round(Math.min(width, height) * 0.04);
  const parallaxDx = cam.stageStyle === 'layered-parallax' ? cam.parallaxOffsetX * 3.2 : 0;
  const parallaxDy = cam.stageStyle === 'layered-parallax' ? cam.parallaxOffsetY * 3.2 : 0;
  const x = width - cardSize - pad + parallaxDx;
  const y = pad + parallaxDy;

  ctx.save();
  ctx.translate(x + cardSize / 2, y + cardSize / 2);
  ctx.scale(scale, scale);
  ctx.translate(-cardSize / 2, -cardSize / 2);

  ctx.fillStyle = 'rgba(18, 18, 22, 0.84)';
  ctx.strokeStyle = accent || '#F58216';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(0, 0, cardSize, cardSize + 28, 14);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(6, 6, cardSize - 12, cardSize - 12, 10);
  ctx.clip();
  drawCoverMedia(ctx, propEntry.image, cardSize - 12, cardSize - 12);
  ctx.restore();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.max(12, Math.round(cardSize * 0.1))}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(propEntry.prop.name.slice(0, 18), cardSize / 2, cardSize + 12);
  ctx.restore();
}

function drawKineticCaptions(
  ctx: CanvasRenderingContext2D,
  chunks: KineticCaptionChunk[],
  elapsedInScene: number,
  project: StudioProject,
  width: number,
  height: number
) {
  if (chunks.length === 0 || project.config.captionMode === 'off') return;
  const activeChunk =
    chunks.find((c) => elapsedInScene >= c.startSec && elapsedInScene <= c.endSec + 0.08) ||
    chunks[chunks.length - 1];
  if (!activeChunk) return;

  const isPortrait = project.config.aspectRatio === '9:16';
  const baseFontSize =
    project.config.captionSize === 'lg'
      ? isPortrait
        ? Math.round(width * 0.064)
        : Math.round(height * 0.068)
      : project.config.captionSize === 'sm'
        ? isPortrait
          ? Math.round(width * 0.044)
          : Math.round(height * 0.044)
        : isPortrait
          ? Math.round(width * 0.054)
          : Math.round(height * 0.056);

  const fontFamily = project.config.captionFont || 'Archivo Black';
  ctx.save();
  ctx.font = `900 ${baseFontSize}px "${fontFamily}", "Plus Jakarta Sans", sans-serif`;
  ctx.textBaseline = 'middle';

  const maxLineWidth = width * 0.86;
  const spaceW = ctx.measureText(' ').width * 1.15;

  const lines: Array<typeof activeChunk.words> = [[]];
  let currW = 0;
  for (const w of activeChunk.words) {
    const ww = ctx.measureText(w.text).width;
    if (lines[lines.length - 1].length > 0 && currW + spaceW + ww > maxLineWidth) {
      lines.push([w]);
      currW = ww;
    } else {
      lines[lines.length - 1].push(w);
      currW += (lines[lines.length - 1].length > 1 ? spaceW : 0) + ww;
    }
  }

  const lineHeight = baseFontSize * 1.28;
  const blockHeight = lines.length * lineHeight;
  let anchorY = height * 0.84;
  if (project.config.captionPosition === 'center') anchorY = height * 0.5;
  else if (project.config.captionPosition === 'lower-third') anchorY = height * 0.74;
  else if (project.config.captionPosition === 'upper-right') anchorY = height * 0.16;

  const startY = anchorY - blockHeight / 2 + lineHeight / 2;
  const accent = project.config.palette.accent || '#F58216';
  const textColor = project.config.palette.captionText || '#FFFFFF';
  const outlineColor = project.config.palette.captionOutline || '#000000';
  const kinetic = project.config.kineticCaptions !== false;

  lines.forEach((lineWords, li) => {
    const widths = lineWords.map((w) => ctx.measureText(w.text).width);
    const totalW = widths.reduce((a, b) => a + b, 0) + Math.max(0, lineWords.length - 1) * spaceW;
    let cursorX = (width - totalW) / 2;
    const y = startY + li * lineHeight;

    ctx.fillStyle = 'rgba(10, 10, 14, 0.56)';
    ctx.beginPath();
    ctx.roundRect(cursorX - 18, y - baseFontSize * 0.66, totalW + 36, baseFontSize * 1.32, 12);
    ctx.fill();

    lineWords.forEach((word, wi) => {
      const wWidth = widths[wi];
      const isSpoken =
        kinetic && elapsedInScene >= word.startSec && elapsedInScene <= word.endSec + 0.08;

      ctx.save();
      if (isSpoken) {
        ctx.translate(cursorX + wWidth / 2, y);
        ctx.scale(1.08, 1.08);
        ctx.translate(-(cursorX + wWidth / 2), -y);
      }

      if (project.config.captionOutlineEnabled) {
        ctx.lineWidth = Math.max(4, Math.round(baseFontSize * 0.15));
        ctx.lineJoin = 'round';
        ctx.strokeStyle = outlineColor;
        ctx.strokeText(word.text, cursorX, y);
      }

      ctx.fillStyle = isSpoken || word.isHighlight ? accent : textColor;
      ctx.fillText(word.text, cursorX, y);
      ctx.restore();

      cursorX += wWidth + spaceW;
    });
  });

  ctx.restore();
}

function drawComposedFrame(params: {
  ctx: CanvasRenderingContext2D;
  project: StudioProject;
  seg: PreparedScene;
  segIdx: number;
  elapsedSec: number;
  elapsedInScene: number;
  frameIndex: number;
  width: number;
  height: number;
  particles: Particle[];
  skipBaseMedia?: boolean;
}) {
  const {
    ctx,
    project,
    seg,
    segIdx,
    elapsedSec,
    elapsedInScene,
    frameIndex,
    width,
    height,
    particles,
    skipBaseMedia,
  } = params;

  const cam = computeDynamicCameraTransform({
    motion: seg.scene.cameraMotion,
    stageStyle: seg.scene.stageStyle,
    productionMode: project.config.productionMode,
    sceneIndex: segIdx,
    elapsedSec: elapsedInScene,
    durationSec: seg.durationSec,
    beatPunchEnabled: project.config.beatPunchEnabled !== false,
    sfxImpactShake: project.config.sfxImpactShake !== false,
    hasSfx: seg.scene.sfxCue !== 'none',
  });

  const transDur = 0.35;
  const transT = Math.min(1, elapsedInScene / transDur);
  const transition = seg.scene.transition || project.config.defaultTransition || 'fade';

  if (!skipBaseMedia) {
    ctx.fillStyle = project.config.palette.background || '#0E1015';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    if (segIdx > 0 && transT < 1) {
      if (transition === 'fade' || transition === 'dip-black') {
        ctx.globalAlpha = transT;
      } else if (transition === 'whip-pan') {
        ctx.translate((1 - transT) * width * 0.3, 0);
        ctx.globalAlpha = Math.min(1, transT * 1.4);
      } else if (transition === 'zoom-burst') {
        const z = 1.22 - 0.22 * transT;
        ctx.translate(width / 2, height / 2);
        ctx.scale(z, z);
        ctx.translate(-width / 2, -height / 2);
        ctx.globalAlpha = transT;
      }
    }

    if (cam.stageStyle === 'progressive-reveal' && cam.revealPercent < 99.5) {
      ctx.beginPath();
      ctx.rect(0, 0, (width * cam.revealPercent) / 100, height);
      ctx.clip();
    }

    ctx.translate(width / 2, height / 2);
    ctx.translate((cam.translateXPercent / 100) * width, (cam.translateYPercent / 100) * height);
    ctx.rotate((cam.rotateDeg * Math.PI) / 180);
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-width / 2, -height / 2);

    if (seg.video && seg.video.readyState >= 2) {
      drawCoverMedia(ctx, seg.video, width, height);
    } else if (seg.image) {
      drawCoverMedia(ctx, seg.image, width, height);
    }
    ctx.restore();
  } else if (segIdx > 0 && transT < 1 && (transition === 'fade' || transition === 'dip-black')) {
    ctx.fillStyle = `rgba(14,16,21,${(1 - transT).toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  }

  if (segIdx > 0 && transition === 'flash' && transT < 0.65) {
    ctx.fillStyle = `rgba(255,255,255,${((1 - transT / 0.65) * 0.72).toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  }

  // Stage presentation layer (split-comparison divider, progressive reveal edge, kinetic diagram steps)
  if (!skipBaseMedia) {
    drawStagePresentationOverlay(
      ctx,
      cam,
      seg.scene,
      project.config.palette.accent || '#F58216',
      width,
      height
    );
  }

  // Studio-grade VFX overlay (only if explicitly enabled for vector mode, or always for generated-media)
  if (!skipBaseMedia || (project.config.vfxOverlay && project.config.vfxOverlay !== 'none' && project.config.vfxOverlay !== 'auto')) {
    drawStudioVfxOverlay(
      ctx,
      seg.vfxStyle,
      project.config.vfxIntensity ?? 0.55,
      project.config.palette.accent || '#F58216',
      width,
      height,
      elapsedSec,
      frameIndex,
      particles
    );
  }

  // Bound side prop pop-in
  if (seg.propImages.length > 0) {
    drawPropPopIn(
      ctx,
      seg.propImages[0],
      cam,
      elapsedInScene,
      seg.durationSec,
      width,
      height,
      project.config.palette.accent || '#F58216'
    );
  }

  // Kinetic captions
  drawKineticCaptions(ctx, seg.captionChunks, elapsedInScene, project, width, height);
}

/**
 * Offline deterministic WebCodecs + mp4-muxer encoder!
 * Produces spec-compliant Constant Frame Rate H.264/AAC MP4 with exact duration metadata
 * (fastStart moov atom at byte 0), zero dropped/stuck frames, and non-blocking background execution.
 * Falls back cleanly to MediaRecorder only on legacy browsers without WebCodecs.
 */
export async function renderProjectInBrowser(
  project: StudioProject,
  options?: {
    signal?: AbortSignal;
    onProgress?: (p: BrowserRenderProgress) => void;
  }
): Promise<BrowserRenderResult> {
  if (project.scenes.length === 0) {
    throw new Error('Add at least one storyboard scene before rendering.');
  }

  const signal = options?.signal;
  const report = (p: BrowserRenderProgress) => options?.onProgress?.(p);

  const isPortrait = project.config.aspectRatio === '9:16';
  const is1080 = project.config.resolution === '1080p';
  const width = isPortrait ? (is1080 ? 1080 : 720) : is1080 ? 1920 : 1280;
  const height = isPortrait ? (is1080 ? 1920 : 1280) : is1080 ? 1080 : 720;
  const fps = project.config.fps || 30;
  const videoBitsPerSecond = is1080 ? 8_500_000 : 5_500_000;

  const webCodecs = await detectWebCodecsSupport(width, height, fps, videoBitsPerSecond);
  const encoderLabel = webCodecs.supported ? 'WebCodecs H.264 MP4 (Offline CFR)' : 'Browser MediaRecorder';

  const tempUrls: string[] = [];
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const decodeCtx = new AudioCtx();

  const prepared: PreparedScene[] = [];
  let masterAudioBuffer: AudioBuffer | null = null;

  const cleanup = () => {
    for (const ps of prepared) {
      if (ps.video) {
        try {
          ps.video.pause();
          ps.video.src = '';
        } catch {
          // ignore
        }
      }
    }
    for (const u of tempUrls) {
      URL.revokeObjectURL(u);
    }
    void decodeCtx.close().catch(() => {});
  };

  try {
    // 1. Preload all scene visuals, AI videos, prop artwork, and audio clips
    report({
      phase: 'loading',
      percent: 2,
      currentSceneIndex: 0,
      totalScenes: project.scenes.length,
      elapsedSec: 0,
      totalSec: 0,
      encoderLabel,
      detail: 'Loading master audio, scene artwork, AI clips, and voiceovers...',
    });

    if (project.masterAudioUrl) {
      masterAudioBuffer = await decodeAudioUrl(decodeCtx, project.masterAudioUrl);
    }

    const pauseSec = project.masterAudioUrl ? 0 : Math.max(0, project.config.interScenePauseSec || 0);
    const totalRawSceneDur = project.scenes.reduce(
      (sum, s) => sum + Math.max(1, s.audioDurationSec ?? s.durationSec),
      0
    );
    const masterScale =
      masterAudioBuffer && totalRawSceneDur > 0 ? masterAudioBuffer.duration / totalRawSceneDur : 1;

    let timelineCursor = 0;
    for (let i = 0; i < project.scenes.length; i++) {
      if (signal?.aborted) throw new Error('Render cancelled.');
      const scene = project.scenes[i];

      report({
        phase: 'loading',
        percent: Math.round(3 + ((i + 1) / project.scenes.length) * 11),
        currentSceneIndex: i + 1,
        totalScenes: project.scenes.length,
        elapsedSec: 0,
        totalSec: 0,
        encoderLabel,
        detail: `Preloading Shot ${i + 1}/${project.scenes.length}: ${scene.title}`,
      });

      const vectorMode = isVectorProject(project.config);
      let image: HTMLImageElement | null = null;
      let video: HTMLVideoElement | null = null;
      let vectorScene: PreparedVectorExportScene | null = null;
      let audioBuffer: AudioBuffer | null = null;

      if (vectorMode) {
        const choreography =
          scene.vectorChoreography ||
          buildDefaultVectorChoreography(scene, project.config, project.characters);
        const [vs, ab] = await Promise.all([
          prepareVectorSceneForExport(
            choreography,
            fps,
            project.config.palette,
            project.customVectorAssets || []
          ),
          !project.masterAudioUrl && scene.audioUrl
            ? decodeAudioUrl(decodeCtx, scene.audioUrl)
            : Promise.resolve(null),
        ]);
        vectorScene = vs;
        audioBuffer = ab;
      } else {
        const imageSrc =
          scene.customImageUrl || (scene.svgCode ? svgToDataUrl(scene.svgCode) : '');
        const [img, vid, ab] = await Promise.all([
          loadImageCorsSafe(imageSrc, tempUrls),
          scene.videoUrl
            ? loadVideoCorsSafe(scene.videoUrl, Boolean(scene.allowVideoLoop), tempUrls)
            : Promise.resolve(null),
          !project.masterAudioUrl && scene.audioUrl
            ? decodeAudioUrl(decodeCtx, scene.audioUrl)
            : Promise.resolve(null),
        ]);
        image = img;
        video = vid;
        audioBuffer = ab;
      }

      const propImages: Array<{ prop: PropAsset; image: HTMLImageElement }> = [];
      if (!vectorMode && project.config.showPropPopIns !== false && scene.propIds?.length) {
        const boundProp = (project.props || []).find(
          (p) => scene.propIds?.includes(p.id) && (p.imageUrl || p.svgCode)
        );
        if (boundProp) {
          const pImg = await loadImageCorsSafe(
            boundProp.imageUrl || (boundProp.svgCode ? svgToDataUrl(boundProp.svgCode) : ''),
            tempUrls
          );
          if (pImg) propImages.push({ prop: boundProp, image: pImg });
        }
      }

      const rawDur = audioBuffer?.duration || scene.audioDurationSec || scene.durationSec || 4;
      const durationSec = Math.max(1.0, rawDur * masterScale);
      const startSec = timelineCursor;
      const endSec = startSec + durationSec + pauseSec;
      timelineCursor = endSec;

      prepared.push({
        scene,
        startSec,
        endSec,
        durationSec,
        image,
        video,
        propImages,
        audioBuffer,
        captionChunks: buildKineticCaptionTimeline(scene, durationSec, project.config),
        vfxStyle: resolveEffectiveVfx(project.config, scene),
        vectorScene,
        vectorEnvCache: { img: null },
      });
    }

    const totalSec = Math.max(1, timelineCursor);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context for rendering.');
    }

    const particles: Particle[] = Array.from({ length: 48 }, (_, idx) => ({
      x: ((idx * 37) % 100) / 100,
      y: ((idx * 61) % 100) / 100,
      r: 1.4 + (idx % 4) * 0.85,
      vx: ((idx % 5) - 2) * 0.015,
      vy: 0.018 + (idx % 3) * 0.016,
      alpha: 0.42 + (idx % 5) * 0.12,
      phase: idx * 1.37,
    }));

    // =========================================================================
    // PATH A: TRUE OFFLINE WEBCODECS + MP4-MUXER (Locked CFR, Exact Duration!)
    // =========================================================================
    if (webCodecs.supported && webCodecs.videoCodec && webCodecs.audioCodec && webCodecs.audioWebCodec) {
      const sampleRate = 48000;
      const totalFrames = Math.max(1, Math.ceil(totalSec * fps));
      const frameDurationUs = Math.round(1_000_000 / fps);

      // Step 2: Offline Audio Mix (faster than real time, zero live speaker interference!)
      report({
        phase: 'audio',
        percent: 16,
        currentSceneIndex: 0,
        totalScenes: prepared.length,
        currentFrame: 0,
        totalFrames,
        elapsedSec: 0,
        totalSec,
        encoderLabel,
        detail: 'Mixing voiceovers, ambient music & SFX offline (48kHz stereo)...',
      });

      const offlineFrames = Math.max(sampleRate, Math.ceil(totalSec * sampleRate));
      const offlineCtx = new OfflineAudioContext(2, offlineFrames, sampleRate);

      if (masterAudioBuffer) {
        const src = offlineCtx.createBufferSource();
        src.buffer = masterAudioBuffer;
        src.connect(offlineCtx.destination);
        src.start(0);
      } else {
        for (const ps of prepared) {
          if (ps.audioBuffer) {
            const src = offlineCtx.createBufferSource();
            src.buffer = ps.audioBuffer;
            src.connect(offlineCtx.destination);
            src.start(ps.startSec);
          }
        }
      }

      for (const ps of prepared) {
        scheduleSfxCue(
          offlineCtx,
          offlineCtx.destination,
          ps.scene.sfxCue,
          ps.startSec,
          project.config.sfxVolume ?? 0.6
        );
      }
      let scheduledRealBgm = false;
      const bgmUrl = getMusicMoodAudioUrl(project.config.musicMood);
      const bgmVol = project.config.musicVolume ?? 0.14;
      if (bgmUrl && bgmVol > 0.005) {
        try {
          const bgmResp = await fetch(bgmUrl);
          if (bgmResp.ok) {
            const bgmArr = await bgmResp.arrayBuffer();
            const bgmBuf = await offlineCtx.decodeAudioData(bgmArr);
            const bgmSrc = offlineCtx.createBufferSource();
            bgmSrc.buffer = bgmBuf;
            bgmSrc.loop = true;
            const bgmGain = offlineCtx.createGain();
            bgmGain.gain.setValueAtTime(Math.min(0.45, bgmVol * 0.85), 0);
            bgmSrc.connect(bgmGain);
            bgmGain.connect(offlineCtx.destination);
            bgmSrc.start(0);
            bgmSrc.stop(totalSec);
            scheduledRealBgm = true;
          }
        } catch {
          // fall back to procedural bed
        }
      }
      if (!scheduledRealBgm) {
        scheduleAmbientMusic(
          offlineCtx,
          offlineCtx.destination,
          project.config.musicMood,
          bgmVol,
          0,
          totalSec
        );
      }

      const mixedAudioBuffer = await offlineCtx.startRendering();
      if (signal?.aborted) throw new Error('Render cancelled.');

      // Step 3: Initialize MP4 Muxer with fastStart:'in-memory' (writes exact duration moov atom!)
      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target,
        video: {
          codec: 'avc',
          width,
          height,
          frameRate: fps,
        },
        audio: {
          codec: webCodecs.audioCodec,
          numberOfChannels: 2,
          sampleRate,
        },
        fastStart: 'in-memory',
        firstTimestampBehavior: 'offset',
      });

      let encoderErr: Error | null = null;

      const videoEncoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (err) => {
          encoderErr = err instanceof Error ? err : new Error(String(err));
        },
      });
      videoEncoder.configure({
        codec: webCodecs.videoCodec,
        width,
        height,
        bitrate: videoBitsPerSecond,
        framerate: fps,
        latencyMode: 'quality',
      });

      const audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: (err) => {
          encoderErr = err instanceof Error ? err : new Error(String(err));
        },
      });
      audioEncoder.configure({
        codec: webCodecs.audioWebCodec,
        sampleRate,
        numberOfChannels: 2,
        bitrate: webCodecs.audioCodec === 'aac' ? 192_000 : 160_000,
      });

      // Encode offline audio track in clean planar Float32 chunks
      report({
        phase: 'audio',
        percent: 20,
        currentSceneIndex: 0,
        totalScenes: prepared.length,
        currentFrame: 0,
        totalFrames,
        elapsedSec: 0,
        totalSec,
        encoderLabel,
        detail: `Encoding ${webCodecs.audioCodec.toUpperCase()} master soundtrack...`,
      });

      const leftCh = mixedAudioBuffer.getChannelData(0);
      const rightCh =
        mixedAudioBuffer.numberOfChannels > 1 ? mixedAudioBuffer.getChannelData(1) : leftCh;
      const chunkSamples = 2048;

      for (let offset = 0; offset < mixedAudioBuffer.length; offset += chunkSamples) {
        if (signal?.aborted) throw new Error('Render cancelled.');
        if (encoderErr) throw encoderErr;
        const count = Math.min(chunkSamples, mixedAudioBuffer.length - offset);
        const planar = new Float32Array(count * 2);
        planar.set(leftCh.subarray(offset, offset + count), 0);
        planar.set(rightCh.subarray(offset, offset + count), count);

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate,
          numberOfFrames: count,
          numberOfChannels: 2,
          timestamp: Math.round((offset / sampleRate) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();

        if (audioEncoder.encodeQueueSize > 16) {
          await new Promise((r) => window.setTimeout(r, 4));
        }
      }

      const isTimelineScrollMode = project.config.productionMode === 'timeline-scroll-strip';

      // Step 4: Deterministic Frame-by-Frame Offline Video Render (ZERO Jitter / Stuck Frames!)
      let lastReportMs = 0;
      for (let f = 0; f < totalFrames; f++) {
        if (signal?.aborted) {
          videoEncoder.close();
          audioEncoder.close();
          throw new Error('Render cancelled.');
        }
        if (encoderErr) throw encoderErr;

        const tSec = f / fps;
        let segIdx = prepared.findIndex((p) => tSec >= p.startSec && tSec < p.endSec);
        if (segIdx < 0) segIdx = prepared.length - 1;
        const seg = prepared[segIdx];
        const elapsedInScene = Math.max(0, tSec - seg.startSec);

        if (isTimelineScrollMode) {
          const visiblePanels =
            project.config.aspectRatio === '9:16'
              ? 1
              : Math.max(1, Math.min(4, project.config.timelineScroll?.visiblePanels || 3));
          const theme = getTimelineBannerTheme(project.config.timelineScroll?.bannerTheme);
          const stripMotion = computeTimelineStripMotion({
            elapsedSec: tSec,
            totalDurationSec: Math.max(1, totalSec),
            panelCount: prepared.length,
            visiblePanels,
            segmentTimings: prepared.map((p) => ({
              startSec: p.startSec,
              endSec: p.endSec,
            })),
          });
          const panelW = width / visiblePanels;
          const headerH = Math.round(height * (project.config.aspectRatio === '9:16' ? 0.08 : 0.095));
          const titleH = Math.round(height * (project.config.aspectRatio === '9:16' ? 0.055 : 0.068));
          const captionH = Math.round(height * (project.config.aspectRatio === '9:16' ? 0.085 : 0.095));
          const imgTop = headerH + titleH + captionH;
          const imgH = height - imgTop;

          // Use dark borderColor as canvas backdrop so sub-pixel scrolling NEVER flickers a bright seam
          ctx.fillStyle = theme.borderColor;
          ctx.fillRect(0, 0, width, height);

          for (let i = 0; i < prepared.length; i++) {
            const p = prepared[i];
            const intro = stripMotion.introProgressForPanel(i);
            if (intro <= 0.01) continue;
            const rawX = (i - stripMotion.scrollPanelsX) * panelW + (1 - intro) * panelW * 1.05;
            if (rawX + panelW < -4 || rawX > width + 4) continue;

            // Integer pixel snapping + 1px right overlap eliminates sub-pixel gaps/flicker while scrolling
            const x = Math.floor(rawX);
            const nextX = Math.ceil(rawX + panelW);
            const w = Math.max(1, nextX - x);

            // If this panel has an animated AI/BYO video clip, seek it deterministically
            // and hold cleanly on its FINAL frame once finished (never snapping back to still!)
            let activeVideoEl: HTMLVideoElement | null = null;
            if (p.video && tSec >= p.startSec) {
              const elapsedInPanel = Math.max(0, tSec - p.startSec);
              const clipDur =
                Number.isFinite(p.video.duration) && p.video.duration > 0
                  ? p.video.duration
                  : p.durationSec;
              const clipTime = p.scene.allowVideoLoop
                ? elapsedInPanel % Math.max(0.25, clipDur)
                : Math.min(Math.max(0, clipDur - 0.04), elapsedInPanel);
              await seekVideoExact(p.video, clipTime);
              activeVideoEl = p.video;
            }

            ctx.save();
            ctx.beginPath();
            ctx.rect(x, 0, w, height);
            ctx.clip();

            ctx.fillStyle = theme.captionBg;
            ctx.fillRect(x, 0, w, height);

            // Top colored banner
            ctx.fillStyle = theme.headerBg;
            ctx.fillRect(x, 0, w, headerH);
            ctx.fillStyle = theme.headerText;
            ctx.font = `900 ${Math.round(headerH * 0.52)}px "Archivo Black", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const badge =
              p.scene.timelineBadge ||
              `${project.config.timelineScroll?.timeUnit?.toUpperCase() || 'DAY'} ${i + 1}`;
            ctx.fillText(badge.toUpperCase(), x + w / 2, headerH / 2, w - 20);

            // Crisp title bar
            ctx.fillStyle = theme.titleBg;
            ctx.fillRect(x, headerH, w, titleH);
            ctx.fillStyle = theme.titleText;
            ctx.font = `800 ${Math.round(titleH * 0.52)}px "Plus Jakarta Sans", sans-serif`;
            ctx.fillText(p.scene.title || '', x + w / 2, headerH + titleH / 2, w - 20);

            // Mini caption text (up to 2 wrapped lines)
            const capText = (p.scene.timelineCaption || p.scene.captionText || '').trim();
            if (capText) {
              ctx.fillStyle = theme.captionText;
              const capFontSize = Math.max(14, Math.round(captionH * 0.27));
              ctx.font = `600 ${capFontSize}px "Plus Jakarta Sans", sans-serif`;
              const words = capText.split(/\s+/);
              const lines: string[] = [];
              let cur = '';
              for (const word of words) {
                const test = cur ? `${cur} ${word}` : word;
                if (ctx.measureText(test).width > w - 28 && cur) {
                  lines.push(cur);
                  cur = word;
                  if (lines.length === 2) break;
                } else {
                  cur = test;
                }
              }
              if (cur && lines.length < 2) lines.push(cur);
              lines.forEach((ln, li) => {
                const ly =
                  headerH +
                  titleH +
                  captionH / 2 +
                  (lines.length === 2 ? (li === 0 ? -capFontSize * 0.62 : capFontSize * 0.62) : 0);
                ctx.fillText(ln, x + w / 2, ly, w - 24);
              });
            }

            // Draw animated video frame (if panel has a video clip) or still portrait image
            const mediaSource: CanvasImageSource | null = activeVideoEl || p.image;
            if (mediaSource) {
              const mw = activeVideoEl
                ? activeVideoEl.videoWidth || w
                : p.image?.naturalWidth || p.image?.width || 1;
              const mh = activeVideoEl
                ? activeVideoEl.videoHeight || imgH
                : p.image?.naturalHeight || p.image?.height || 1;
              const scale = Math.max(w / Math.max(1, mw), imgH / Math.max(1, mh));
              const dw = mw * scale;
              const dh = mh * scale;
              const dx = x + (w - dw) / 2;
              const dy = imgTop + (imgH - dh) / 2;
              ctx.save();
              ctx.beginPath();
              ctx.rect(x, imgTop, w, imgH);
              ctx.clip();
              ctx.drawImage(mediaSource, dx, dy, dw, dh);
              ctx.restore();
            }

            // Crisp non-flickering horizontal & vertical divider borders
            ctx.strokeStyle = theme.borderColor;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(x, headerH);
            ctx.lineTo(x + w, headerH);
            ctx.moveTo(x, headerH + titleH);
            ctx.lineTo(x + w, headerH + titleH);
            ctx.moveTo(x + w - 1.5, 0);
            ctx.lineTo(x + w - 1.5, height);
            ctx.stroke();

            ctx.restore();
          }
        } else {
          // If this shot is a Vector & Character Animation scene, render deterministic SVG choreography frame!
          if (seg.vectorScene) {
            const sceneFrame = Math.max(0, Math.round(elapsedInScene * fps));
            const sceneTotalFrames = Math.max(1, Math.round(seg.durationSec * fps));
            await drawPreparedVectorFrameToCanvas(
              ctx,
              seg.vectorScene,
              width,
              height,
              sceneFrame,
              sceneTotalFrames,
              fps,
              seg.vectorEnvCache
            );
          } else if (seg.video) {
            // If this shot has an AI/uploaded video clip, seek deterministically and wait for decoded frame!
            const clipDur =
              Number.isFinite(seg.video.duration) && seg.video.duration > 0
                ? seg.video.duration
                : seg.durationSec;
            const clipTime = seg.scene.allowVideoLoop
              ? elapsedInScene % Math.max(0.25, clipDur)
              : Math.min(Math.max(0, clipDur - 0.04), elapsedInScene);
            await seekVideoExact(seg.video, clipTime);
          }

          drawComposedFrame({
            ctx,
            project,
            seg,
            segIdx,
            elapsedSec: tSec,
            elapsedInScene,
            frameIndex: f,
            width,
            height,
            particles,
            skipBaseMedia: Boolean(seg.vectorScene),
          });
        }

        // Apply backpressure so browser stays responsive & memory stays low
        while (videoEncoder.encodeQueueSize > 6) {
          await new Promise((r) => window.setTimeout(r, 4));
        }

        const timestampUs = Math.round((f * 1_000_000) / fps);
        const frame = new VideoFrame(canvas, {
          timestamp: timestampUs,
          duration: frameDurationUs,
        });
        videoEncoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
        frame.close();

        // Yield periodically so the user can freely work on Direction/Script/other projects!
        if (f % 3 === 0) {
          await new Promise((r) => window.setTimeout(r, 0));
        }

        const nowMs = performance.now();
        if (nowMs - lastReportMs > 180 || f === totalFrames - 1) {
          lastReportMs = nowMs;
          const pct = Math.min(96, Math.round(20 + ((f + 1) / totalFrames) * 76));
          report({
            phase: 'encoding',
            percent: pct,
            currentSceneIndex: segIdx + 1,
            totalScenes: prepared.length,
            currentFrame: f + 1,
            totalFrames,
            elapsedSec: tSec,
            totalSec,
            encoderLabel,
            detail: `Encoding Shot ${segIdx + 1}/${prepared.length} · Frame ${f + 1}/${totalFrames}`,
          });
        }
      }

      report({
        phase: 'finalizing',
        percent: 98,
        currentSceneIndex: prepared.length,
        totalScenes: prepared.length,
        currentFrame: totalFrames,
        totalFrames,
        elapsedSec: totalSec,
        totalSec,
        encoderLabel,
        detail: 'Writing MP4 duration header (moov fast-start) & finalizing...',
      });

      await videoEncoder.flush();
      await audioEncoder.flush();
      videoEncoder.close();
      audioEncoder.close();
      muxer.finalize();

      const blob = new Blob([target.buffer], { type: 'video/mp4' });
      const objectUrl = URL.createObjectURL(blob);

      report({
        phase: 'finalizing',
        percent: 100,
        currentSceneIndex: prepared.length,
        totalScenes: prepared.length,
        currentFrame: totalFrames,
        totalFrames,
        elapsedSec: totalSec,
        totalSec,
        encoderLabel,
        detail: 'MP4 Render Complete!',
      });

      return {
        blob,
        objectUrl,
        mimeType: 'video/mp4',
        fileExt: 'mp4',
        durationSec: Number(totalSec.toFixed(2)),
        width,
        height,
        resolutionLabel: `${width}x${height}`,
        fileSizeBytes: blob.size,
        encoderLabel,
        createdAt: new Date().toISOString(),
      };
    }

    // =========================================================================
    // PATH B: LEGACY FALLBACK (MediaRecorder only if browser lacks WebCodecs)
    // =========================================================================
    if (decodeCtx.state === 'suspended') {
      await decodeCtx.resume();
    }
    const { mimeType, fileExt } = pickSupportedRecorderMime();
    const audioDest = decodeCtx.createMediaStreamDestination();
    const canvasStream = canvas.captureStream(fps);
    const combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...audioDest.stream.getAudioTracks(),
    ]);
    const recorder = new MediaRecorder(combinedStream, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond,
      audioBitsPerSecond: 192_000,
    });

    const recordedChunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) recordedChunks.push(ev.data);
    };
    const stoppedPromise = new Promise<void>((resolve, reject) => {
      recorder.onstop = () => resolve();
      recorder.onerror = (ev) => reject(new Error(`MediaRecorder error: ${String(ev)}`));
    });

    const audioStartAt = decodeCtx.currentTime + 0.12;
    if (masterAudioBuffer) {
      const srcNode = decodeCtx.createBufferSource();
      srcNode.buffer = masterAudioBuffer;
      srcNode.connect(audioDest);
      srcNode.start(audioStartAt);
    } else {
      for (const ps of prepared) {
        if (ps.audioBuffer) {
          const srcNode = decodeCtx.createBufferSource();
          srcNode.buffer = ps.audioBuffer;
          srcNode.connect(audioDest);
          srcNode.start(audioStartAt + ps.startSec);
        }
      }
    }
    for (const ps of prepared) {
      scheduleSfxCue(decodeCtx, audioDest, ps.scene.sfxCue, audioStartAt + ps.startSec, project.config.sfxVolume ?? 0.6);
    }
    scheduleAmbientMusic(decodeCtx, audioDest, project.config.musicMood, project.config.musicVolume ?? 0.12, audioStartAt, totalSec);

    recorder.start(250);
    let lastActiveIdx = -1;
    let frameCounter = 0;
    let lastProgressMs = 0;

    await new Promise<void>((resolve, reject) => {
      let rafId = 0;
      const tick = () => {
        if (signal?.aborted) {
          window.cancelAnimationFrame(rafId);
          reject(new Error('Render cancelled.'));
          return;
        }
        const elapsedSec = Math.max(0, decodeCtx.currentTime - audioStartAt);
        if (elapsedSec >= totalSec) {
          window.cancelAnimationFrame(rafId);
          resolve();
          return;
        }
        let segIdx = prepared.findIndex((p) => elapsedSec >= p.startSec && elapsedSec < p.endSec);
        if (segIdx < 0) segIdx = prepared.length - 1;
        const seg = prepared[segIdx];
        const elapsedInScene = Math.max(0, elapsedSec - seg.startSec);

        if (segIdx !== lastActiveIdx) {
          if (lastActiveIdx >= 0 && prepared[lastActiveIdx]?.video) {
            prepared[lastActiveIdx].video!.pause();
          }
          if (seg.video) {
            seg.video.currentTime = 0;
            void seg.video.play().catch(() => {});
          }
          lastActiveIdx = segIdx;
        }

        drawComposedFrame({
          ctx,
          project,
          seg,
          segIdx,
          elapsedSec,
          elapsedInScene,
          frameIndex: frameCounter++,
          width,
          height,
          particles,
        });

        const nowMs = performance.now();
        if (nowMs - lastProgressMs > 240) {
          lastProgressMs = nowMs;
          const pct = Math.min(96, Math.round(18 + (elapsedSec / totalSec) * 78));
          report({
            phase: 'encoding',
            percent: pct,
            currentSceneIndex: segIdx + 1,
            totalScenes: prepared.length,
            elapsedSec,
            totalSec,
            encoderLabel,
            detail: `Recording Shot ${segIdx + 1}/${prepared.length}: ${seg.scene.title}`,
          });
        }
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    });

    if (recorder.state !== 'inactive') recorder.stop();
    await stoppedPromise;

    const blob = new Blob(recordedChunks, {
      type: mimeType || (fileExt === 'mp4' ? 'video/mp4' : 'video/webm'),
    });
    const objectUrl = URL.createObjectURL(blob);

    return {
      blob,
      objectUrl,
      mimeType: blob.type,
      fileExt,
      durationSec: Number(totalSec.toFixed(2)),
      width,
      height,
      resolutionLabel: `${width}x${height}`,
      fileSizeBytes: blob.size,
      encoderLabel,
      createdAt: new Date().toISOString(),
    };
  } finally {
    cleanup();
  }
}

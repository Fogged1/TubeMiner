import { dataDirectory } from './deployment.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import type {
  CameraMotion,
  MusicMood,
  ProjectConfig,
  PropAsset,
  RenderRecord,
  SfxCue,
  StoryScene,
  StudioProject,
} from '../src/shared/types.ts';
import { resolveEffectiveVfx } from '../src/shared/catalog.ts';
import { buildKineticCaptionTimeline } from '../src/shared/motion.ts';
import {
  buildAutopilotManifest,
  buildSubtitles,
  projectDir,
  resolveProjectMediaPath,
  saveProjectMedia,
} from './storage.ts';

const execFileAsync = promisify(execFile);
const SAMPLE_RATE = 24000;

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hexToAssBgr(hex: string, fallback = 'FFFFFF'): string {
  const clean = (hex || '').replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = clean.slice(0, 2);
    const g = clean.slice(2, 4);
    const b = clean.slice(4, 6);
    return `${b}${g}${r}`.toUpperCase();
  }
  return fallback;
}

function formatAssTime(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const cs = Math.min(99, Math.floor((safe % 1) * 100));
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function escapeAssText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\r?\n/g, ' ');
}

function escapeFilterPath(filePath: string): string {
  return filePath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

/**
 * Generates an ASS subtitle file with word-by-word kinetic highlight styling
 * rendered AFTER camera motion via FFmpeg libass so captions stay razor-sharp.
 */
function buildKineticAssFile(
  scene: StoryScene,
  durationSec: number,
  config: ProjectConfig,
  width: number,
  height: number
): string | null {
  if (config.captionMode === 'off') return null;

  const chunks = buildKineticCaptionTimeline(scene, durationSec, config);
  if (chunks.length === 0) return null;

  const fontSize =
    config.captionSize === 'sm'
      ? Math.round(height * 0.042)
      : config.captionSize === 'lg'
        ? Math.round(height * 0.062)
        : Math.round(height * 0.052);

  const fontName = config.captionFont === 'JetBrains Mono' ? 'DejaVu Sans Mono' : 'DejaVu Sans';
  const primaryBgr = hexToAssBgr(config.palette.captionText, 'FFFFFF');
  const accentBgr = hexToAssBgr(config.palette.accent, '1682F5');
  const outlineBgr = hexToAssBgr(config.palette.captionOutline, '000000');

  let alignment = 2; // bottom-center
  let marginV = Math.round(height * 0.06);
  if (config.captionPosition === 'lower-third') {
    alignment = 2;
    marginV = Math.round(height * 0.14);
  } else if (config.captionPosition === 'center') {
    alignment = 5;
    marginV = 20;
  } else if (config.captionPosition === 'upper-right') {
    alignment = 9;
    marginV = Math.round(height * 0.08);
  }

  const outlineWidth = config.captionOutlineEnabled ? Math.max(3, Math.round(fontSize * 0.09)) : 0;
  const marginH = Math.round(width * 0.06);

  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Kinetic,${fontName},${fontSize},&H00${primaryBgr},&H00${accentBgr},&H00${outlineBgr},&H78000000,-1,0,0,0,100,100,0,0,1,${outlineWidth},2,${alignment},${marginH},${marginH},${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const events: string[] = [];
  const isKinetic = config.kineticCaptions !== false;

  if (!isKinetic) {
    // Clean static full-shot caption rendered AFTER camera motion
    const fullText = escapeAssText((scene.captionText || scene.narration || '').trim());
    events.push(
      `Dialogue: 0,${formatAssTime(0)},${formatAssTime(durationSec)},Kinetic,,0,0,0,,${fullText}`
    );
  } else {
    // Word-by-word active pop highlight per chunk
    for (const chunk of chunks) {
      for (let activeIdx = 0; activeIdx < chunk.words.length; activeIdx++) {
        const activeWord = chunk.words[activeIdx];
        const startT = activeWord.startSec;
        const endT =
          activeIdx === chunk.words.length - 1
            ? Math.max(activeWord.endSec, chunk.endSec)
            : activeWord.endSec;

        const renderedLine = chunk.words
          .map((w, idx) => {
            const safe = escapeAssText(w.text);
            if (idx === activeIdx) {
              return `{\\c&H00${accentBgr}&\\fscx108\\fscy108}${safe}{\\r}`;
            }
            if (w.isHighlight) {
              return `{\\c&H00${accentBgr}&}${safe}{\\r}`;
            }
            return safe;
          })
          .join(' ');

        events.push(
          `Dialogue: 0,${formatAssTime(startT)},${formatAssTime(endT)},Kinetic,,0,0,0,,${renderedLine}`
        );
      }
    }
  }

  return [...header, ...events, ''].join('\n');
}

/**
 * Generates a subtle transparent CRT scanline / speedline PNG overlay when needed for FFmpeg compositing.
 */
async function buildAtmosphericOverlayPng(
  vfx: Exclude<ReturnType<typeof resolveEffectiveVfx>, 'none'>,
  width: number,
  height: number,
  intensity: number
): Promise<Buffer | null> {
  const alpha = Math.max(0.08, Math.min(0.45, intensity * 0.35));
  if (vfx === 'crt-scanlines') {
    const lines: string[] = [];
    for (let y = 0; y < height; y += 6) {
      lines.push(`<rect x="0" y="${y}" width="${width}" height="2" fill="#000000" fill-opacity="${alpha.toFixed(2)}"/>`);
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${lines.join('')}</svg>`;
    return sharp(Buffer.from(svg, 'utf8')).png().toBuffer();
  }
  if (vfx === 'comic-speedlines') {
    const cx = width / 2;
    const cy = height / 2;
    const maxR = Math.hypot(cx, cy);
    const rays: string[] = [];
    for (let i = 0; i < 36; i++) {
      const ang = (i / 36) * Math.PI * 2;
      const r1 = maxR * (0.72 + (i % 3) * 0.05);
      const x1 = (cx + Math.cos(ang) * r1).toFixed(1);
      const y1 = (cy + Math.sin(ang) * r1).toFixed(1);
      const x2 = (cx + Math.cos(ang) * maxR * 1.1).toFixed(1);
      const y2 = (cy + Math.sin(ang) * maxR * 1.1).toFixed(1);
      rays.push(
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#FFFFFF" stroke-opacity="${(alpha * 0.7).toFixed(2)}" stroke-width="${i % 2 === 0 ? 3 : 1.5}"/>`
      );
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${rays.join('')}</svg>`;
    return sharp(Buffer.from(svg, 'utf8')).png().toBuffer();
  }
  return null;
}

/**
 * Renders a sleek floating Side Prop Callout card PNG (including story role & active state)
 * to composite with parallax entrance/drift onto scenes with linked props.
 */
async function buildPropPopInBadgePng(
  projectId: string,
  prop: PropAsset,
  accentHex: string,
  width: number
): Promise<Buffer | null> {
  try {
    const cardW = Math.round(Math.min(300, Math.max(195, width * 0.22)));
    const thumbSize = Math.round(cardW * 0.32);
    const cardH = thumbSize + 24;

    let thumbBuf: Buffer | null = null;
    if (prop.imageUrl) {
      const pFilename = path.basename(prop.imageUrl);
      const pPath = resolveProjectMediaPath(projectId, 'assets', pFilename);
      if (pPath) {
        thumbBuf = await sharp(pPath)
          .resize(thumbSize, thumbSize, { fit: 'cover' })
          .png()
          .toBuffer();
      }
    }
    if (!thumbBuf && prop.svgCode) {
      thumbBuf = await sharp(Buffer.from(prop.svgCode, 'utf8'))
        .resize(thumbSize, thumbSize, { fit: 'cover' })
        .png()
        .toBuffer();
    }
    if (!thumbBuf) return null;

    const label = escapeXml(prop.name.slice(0, 20));
    const roleTag = prop.storyRole ? prop.storyRole.replace('-', ' ').toUpperCase() : (prop.category || 'STORY PROP').toUpperCase();
    const cat = escapeXml(roleTag.slice(0, 18));
    const stateHint = prop.states?.[0] ? escapeXml(prop.states[0].slice(0, 22)) : '';
    const bgSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cardW}" height="${cardH}">
      <rect x="2" y="2" width="${cardW - 4}" height="${cardH - 4}" rx="14" fill="#101218" fill-opacity="0.88" stroke="${escapeXml(accentHex)}" stroke-width="2.5"/>
      <text x="${thumbSize + 22}" y="${Math.round(cardH * 0.36)}" fill="${escapeXml(accentHex)}" font-family="sans-serif" font-size="10" font-weight="700">${cat}</text>
      <text x="${thumbSize + 22}" y="${Math.round(cardH * 0.62)}" fill="#FFFFFF" font-family="sans-serif" font-size="14" font-weight="700">${label}</text>
      ${stateHint ? `<text x="${thumbSize + 22}" y="${Math.round(cardH * 0.84)}" fill="#CBD5E1" font-family="sans-serif" font-size="10">${stateHint}</text>` : ''}
    </svg>`;

    return await sharp(Buffer.from(bgSvg, 'utf8'))
      .composite([{ input: thumbBuf, top: 12, left: 12 }])
      .png()
      .toBuffer();
  } catch {
    return null;
  }
}

/**
 * Deterministic graphic overlay for kinetic-diagram and split-comparison stage styles
 * rendered sharply via sharp AFTER camera motion (no garbled AI text).
 */
async function buildBeatStageOverlayPng(
  scene: StoryScene,
  accentHex: string,
  width: number,
  height: number
): Promise<Buffer | null> {
  try {
    if (scene.stageStyle === 'kinetic-diagram' && scene.beatState) {
      const steps = [
        scene.beatState.startVisual,
        scene.beatState.visualChange,
        scene.beatState.endVisual,
      ]
        .map((s) => s.trim())
        .filter(Boolean);
      if (steps.length === 0) return null;

      const barW = Math.round(width * 0.88);
      const barH = Math.round(Math.max(54, height * 0.075));
      const padX = Math.round((width - barW) / 2);
      const padY = Math.round(height * 0.035);
      const colW = Math.floor(barW / steps.length);

      const cells = steps
        .map((step, idx) => {
          const x = padX + idx * colW;
          const safeText = escapeXml(step.slice(0, 32));
          const pillColor = idx === 1 ? accentHex : '#334155';
          const textColor = idx === 1 ? '#0F172A' : '#F8FAFC';
          return `
            <rect x="${x + 4}" y="${padY}" width="${colW - 8}" height="${barH}" rx="10" fill="#0B0E14" fill-opacity="0.82" stroke="${idx === 1 ? escapeXml(accentHex) : '#475569'}" stroke-width="1.8"/>
            <rect x="${x + 12}" y="${padY + 9}" width="20" height="20" rx="6" fill="${escapeXml(pillColor)}"/>
            <text x="${x + 22}" y="${padY + 23}" text-anchor="middle" fill="${textColor}" font-family="sans-serif" font-size="11" font-weight="800">${idx + 1}</text>
            <text x="${x + 40}" y="${padY + Math.round(barH * 0.56)}" fill="#F8FAFC" font-family="sans-serif" font-size="${Math.round(Math.max(11, barH * 0.24))}" font-weight="700">${safeText}</text>
          `;
        })
        .join('');

      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${cells}</svg>`;
      return await sharp(Buffer.from(svg, 'utf8')).png().toBuffer();
    }

    if (scene.stageStyle === 'split-comparison') {
      const midX = Math.round(width / 2);
      const leftLabel = escapeXml((scene.beatState?.startVisual || 'BEFORE').slice(0, 22).toUpperCase());
      const rightLabel = escapeXml((scene.beatState?.endVisual || 'AFTER').slice(0, 22).toUpperCase());
      const topY = Math.round(height * 0.04);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
        <line x1="${midX}" y1="${topY}" x2="${midX}" y2="${Math.round(height * 0.8)}" stroke="${escapeXml(accentHex)}" stroke-width="3" stroke-opacity="0.85" stroke-dasharray="10 6"/>
        <rect x="${Math.round(width * 0.04)}" y="${topY}" width="${Math.round(width * 0.36)}" height="32" rx="8" fill="#0B0E14" fill-opacity="0.82" stroke="#475569" stroke-width="1.5"/>
        <text x="${Math.round(width * 0.06)}" y="${topY + 21}" fill="#E2E8F0" font-family="sans-serif" font-size="12" font-weight="700">${leftLabel}</text>
        <rect x="${Math.round(width * 0.6)}" y="${topY}" width="${Math.round(width * 0.36)}" height="32" rx="8" fill="#0B0E14" fill-opacity="0.82" stroke="${escapeXml(accentHex)}" stroke-width="1.8"/>
        <text x="${Math.round(width * 0.62)}" y="${topY + 21}" fill="${escapeXml(accentHex)}" font-family="sans-serif" font-size="12" font-weight="700">${rightLabel}</text>
      </svg>`;
      return await sharp(Buffer.from(svg, 'utf8')).png().toBuffer();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Builds a continuous full-duration FFmpeg zoompan expression (ZERO early freezing!),
 * including wide panoramic sideways travel for lateral-story-scroll scenes.
 */
function buildContinuousZoompanFilter(
  motion: CameraMotion,
  totalFrames: number,
  width: number,
  height: number,
  fps: number,
  subBeatIndex = 0,
  stageStyle?: StoryScene['stageStyle'],
  sceneIndex = 0
): string {
  const denom = Math.max(1, totalFrames - 1);
  const scaleFactor = stageStyle === 'lateral-story-scroll' ? 1.24 : 1.15;
  const preW = Math.round(width * scaleFactor);
  const preH = Math.round(height * scaleFactor);
  const preScale = `scale=${preW}:${preH}:force_original_aspect_ratio=increase,crop=${preW}:${preH}`;

  if (stageStyle === 'lateral-story-scroll' && motion !== 'static') {
    const leftToRight = sceneIndex % 2 === 0;
    const xExpr = leftToRight
      ? `(iw-iw/zoom)*(0.05+0.90*(on/${denom}))`
      : `(iw-iw/zoom)*(0.95-0.90*(on/${denom}))`;
    return `${preScale},zoompan=z='1.20':x='${xExpr}':y='(ih-ih/zoom)/2+sin(on*0.04)*6':d=${totalFrames}:s=${width}x${height}:fps=${fps}`;
  }

  switch (motion) {
    case 'static':
      return `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=${fps}`;
    case 'zoom-in':
      return `${preScale},zoompan=z='1.02+0.14*(on/${denom})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)-ih*0.015*(on/${denom})':d=${totalFrames}:s=${width}x${height}:fps=${fps}`;
    case 'zoom-out':
      return `${preScale},zoompan=z='1.16-0.13*(on/${denom})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${width}x${height}:fps=${fps}`;
    case 'pan-left':
      return `${preScale},zoompan=z='1.12':x='(iw-iw/zoom)*(0.85-0.7*(on/${denom}))':y='(ih-ih/zoom)/2':d=${totalFrames}:s=${width}x${height}:fps=${fps}`;
    case 'pan-right':
      return `${preScale},zoompan=z='1.12':x='(iw-iw/zoom)*(0.15+0.7*(on/${denom}))':y='(ih-ih/zoom)/2':d=${totalFrames}:s=${width}x${height}:fps=${fps}`;
    case 'drift-ken-burns':
      return `${preScale},zoompan=z='1.04+0.12*(on/${denom})':x='(iw-iw/zoom)*(0.25+0.5*(on/${denom}))':y='(ih-ih/zoom)*(0.6-0.25*(on/${denom}))':d=${totalFrames}:s=${width}x${height}:fps=${fps}`;
    case 'dolly-push': {
      const xBias = subBeatIndex % 2 === 0 ? '0.62' : '0.38';
      return `${preScale},zoompan=z='1.05+0.15*(on/${denom})':x='(iw-iw/zoom)*${xBias}':y='(ih-ih/zoom)*(0.52-0.12*(on/${denom}))':d=${totalFrames}:s=${width}x${height}:fps=${fps}`;
    }
    case 'handheld-breathe':
      return `${preScale},zoompan=z='1.07+0.03*sin(on*0.06)+0.04*(on/${denom})':x='(iw-iw/zoom)/2+sin(on*0.08)*12':y='(ih-ih/zoom)/2+cos(on*0.09)*8':d=${totalFrames}:s=${width}x${height}:fps=${fps}`;
    case 'whip-zoom':
      return `${preScale},zoompan=z='if(lt(on,12),1.0+0.14*(on/12),1.14+0.05*((on-12)/${Math.max(1, denom - 12)}))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${width}x${height}:fps=${fps}`;
    case 'shake':
      return `${preScale},zoompan=z='1.08+0.05*(on/${denom})':x='(iw-iw/zoom)/2+sin(on*1.5)*14*exp(-on*0.05)':y='(ih-ih/zoom)/2+cos(on*1.8)*9*exp(-on*0.05)':d=${totalFrames}:s=${width}x${height}:fps=${fps}`;
  }
}

function createWavFromFloat32(samples: Float32Array, sampleRate = SAMPLE_RATE): Buffer {
  const numBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + numBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + numBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(numBytes, 40);

  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buf;
}

function readWavToFloat32(wavBuf: Buffer): Float32Array<ArrayBuffer> {
  if (wavBuf.length <= 44) return new Float32Array(0);
  const sampleCount = Math.floor((wavBuf.length - 44) / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = wavBuf.readInt16LE(44 + i * 2) / 32768;
  }
  return out;
}

function synthesizeSfxSamples(cue: SfxCue): Float32Array {
  if (cue === 'none') return new Float32Array(0);
  const len = Math.floor(SAMPLE_RATE * 0.45);
  const out = new Float32Array(len);

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 11);
    if (cue === 'pop') {
      const freq = 260 + 520 * Math.exp(-t * 25);
      out[i] = Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 22) * 0.65;
    } else if (cue === 'tap') {
      out[i] = Math.sin(2 * Math.PI * 680 * t) * Math.exp(-t * 36) * 0.55;
    } else if (cue === 'paper') {
      out[i] = (Math.random() * 2 - 1) * Math.exp(-t * 14) * Math.sin(t * 22) * 0.3;
    } else if (cue === 'whoosh') {
      const wEnv = Math.sin((Math.PI * i) / len);
      out[i] = (Math.random() * 2 - 1) * wEnv * 0.35;
    } else if (cue === 'chime') {
      out[i] =
        (Math.sin(2 * Math.PI * 523.25 * t) * 0.5 + Math.sin(2 * Math.PI * 783.99 * t) * 0.35) *
        Math.exp(-t * 5.5) *
        0.5;
    } else if (cue === 'thud') {
      const freq = 115 * Math.exp(-t * 8) + 42;
      out[i] = Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 9) * 0.8;
    } else if (cue === 'glitch') {
      out[i] = ((i % 90 < 45 ? 1 : -1) * 0.3 + (Math.random() * 2 - 1) * 0.35) * Math.exp(-t * 18);
    } else if (cue === 'tension-hit') {
      const s1 = Math.sin(2 * Math.PI * 65 * t);
      const s2 = Math.sin(2 * Math.PI * 98 * t) * 0.6;
      out[i] = (s1 + s2) * env * 0.55;
    }
  }
  return out;
}

function addAmbientBed(target: Float32Array, mood: MusicMood, volume: number): void {
  if (mood === 'none' || volume <= 0.001) return;
  const total = target.length;

  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    let sample = 0;
    if (mood === 'minimal-pulse') {
      const beat = Math.exp(-((t % 0.6) * 8));
      sample = (Math.sin(2 * Math.PI * 110 * t) * 0.5 + Math.sin(2 * Math.PI * 220 * t) * 0.25) * (0.35 + 0.65 * beat);
    } else if (mood === 'dark-tension') {
      const lfo = 0.75 + 0.25 * Math.sin(2 * Math.PI * 0.28 * t);
      sample = (Math.sin(2 * Math.PI * 55 * t) * 0.65 + Math.sin(2 * Math.PI * 82.4 * t) * 0.3) * lfo;
    } else if (mood === 'retro-synth') {
      const step = Math.floor(t * 2) % 4;
      const notes = [130.8, 164.8, 196.0, 146.8];
      const f = notes[step];
      sample = Math.sin(2 * Math.PI * f * t) * 0.45 + Math.sin(2 * Math.PI * (f * 2) * t) * 0.15;
    } else if (mood === 'cozy-pluck') {
      const beatT = t % 0.5;
      const pluck = Math.exp(-beatT * 7);
      const chord = [261.6, 329.6, 392.0, 329.6][Math.floor(t * 2) % 4];
      sample = Math.sin(2 * Math.PI * chord * t) * pluck * 0.55;
    } else if (mood === 'mythic-drone') {
      sample =
        Math.sin(2 * Math.PI * 73.4 * t) * 0.5 +
        Math.sin(2 * Math.PI * 110.0 * t) * 0.35 +
        Math.sin(2 * Math.PI * 146.8 * t) * 0.18;
    }

    const progress = total > 0 ? i / total : 0;
    // Dynamic narrative arc: crisp opening rise, breathing middle, pre-payoff lift, resolved ending fade
    const arcEnvelope =
      progress < 0.08
        ? 0.72 + (progress / 0.08) * 0.32
        : progress > 0.78 && progress < 0.94
          ? 1.0 + Math.sin(((progress - 0.78) / 0.16) * Math.PI) * 0.28
          : 0.88 + 0.12 * Math.sin(progress * Math.PI * 4);

    const fadeIn = Math.min(1, t / 0.8);
    const fadeOut = Math.min(1, (total - i) / (SAMPLE_RATE * 1.2));
    target[i] += sample * volume * arcEnvelope * fadeIn * fadeOut;
  }
}

export async function rasterizeThumbnailPng(projectId: string, svgCode: string): Promise<string> {
  const pngBuffer = await sharp(Buffer.from(svgCode, 'utf8'))
    .resize(1280, 720, { fit: 'cover' })
    .png()
    .toBuffer();
  return saveProjectMedia(projectId, 'exports', 'thumbnail.png', pngBuffer);
}

export async function convertAudioBufferTo24kWav(
  inputBuffer: Buffer,
  ext = 'mp3'
): Promise<{ wavBuffer: Buffer; durationSec: number }> {
  const tmpId = `aud_${crypto.randomBytes(5).toString('hex')}`;
  const tmpDir = path.join(dataDirectory(), 'tmp_audio');
  fs.mkdirSync(tmpDir, { recursive: true });
  const safeExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'audio';
  const inPath = path.join(tmpDir, `${tmpId}.${safeExt}`);
  const outPath = path.join(tmpDir, `${tmpId}.wav`);

  try {
    fs.writeFileSync(inPath, inputBuffer);
    await execFileAsync('ffmpeg', [
      '-y',
      '-i', inPath,
      '-vn',
      '-ar', String(SAMPLE_RATE),
      '-ac', '1',
      '-c:a', 'pcm_s16le',
      outPath,
    ]);
    const wavBuffer = fs.readFileSync(outPath);
    const pcmBytes = Math.max(0, wavBuffer.length - 44);
    const durationSec = Number(Math.max(1.0, pcmBytes / (SAMPLE_RATE * 2)).toFixed(2));
    return { wavBuffer, durationSec };
  } finally {
    if (fs.existsSync(inPath)) fs.unlinkSync(inPath);
    if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
  }
}

/**
 * Validates and normalizes an uploaded MP4/WebM/MOV clip into browser-friendly H.264 MP4
 * and measures its real duration with ffprobe.
 */
export async function normalizeUploadedVideoBuffer(
  inputBuffer: Buffer,
  ext = 'mp4'
): Promise<{ mp4Buffer: Buffer; durationSec: number }> {
  const tmpId = `vid_${crypto.randomBytes(5).toString('hex')}`;
  const tmpDir = path.join(dataDirectory(), 'tmp_video');
  fs.mkdirSync(tmpDir, { recursive: true });
  const safeExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'mp4';
  const inPath = path.join(tmpDir, `${tmpId}.${safeExt}`);
  const outPath = path.join(tmpDir, `${tmpId}_norm.mp4`);

  try {
    fs.writeFileSync(inPath, inputBuffer);
    await execFileAsync('ffmpeg', [
      '-y',
      '-i', inPath,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '22',
      '-pix_fmt', 'yuv420p',
      '-an',
      '-movflags', '+faststart',
      outPath,
    ]);

    let durationSec = 5.0;
    try {
      const { stdout } = await execFileAsync('ffprobe', [
        '-v', 'error',
        '-show_entries', 'format=duration',
        '-of', 'default=noprint_wrappers=1:nokey=1',
        outPath,
      ]);
      const parsed = parseFloat(stdout.trim());
      if (Number.isFinite(parsed) && parsed > 0.2) {
        durationSec = Number(parsed.toFixed(2));
      }
    } catch {
      // Fallback default duration
    }

    const mp4Buffer = fs.readFileSync(outPath);
    return { mp4Buffer, durationSec };
  } finally {
    if (fs.existsSync(inPath)) fs.unlinkSync(inPath);
    if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
  }
}

export async function renderProjectMp4(project: StudioProject): Promise<RenderRecord> {
  if (project.scenes.length === 0) {
    throw new Error('Add or generate at least one storyboard scene before rendering.');
  }

  const renderId = `render_${crypto.randomBytes(4).toString('hex')}`;
  const isPortrait = project.config.aspectRatio === '9:16';
  const is1080 = project.config.resolution === '1080p';
  const width = isPortrait ? (is1080 ? 1080 : 720) : (is1080 ? 1920 : 1280);
  const height = isPortrait ? (is1080 ? 1920 : 1280) : (is1080 ? 1080 : 720);
  const fps = project.config.fps;
  const pauseSec = Math.max(0, project.config.interScenePauseSec);
  const beatPunchEnabled = project.config.beatPunchEnabled !== false;
  const showPropPopIns = project.config.showPropPopIns !== false;
  const vfxIntensity = project.config.vfxIntensity ?? 0.55;

  const workDir = path.join(projectDir(project.id), 'renders', `tmp_${renderId}`);
  fs.mkdirSync(workDir, { recursive: true });

  try {
    // 1. Measure each scene's duration and build full mixed WAV track
    const sceneDurations: number[] = [];
    const sceneAudioBuffers: Array<Float32Array<ArrayBuffer>> = [];

    let masterVoiceSamples: Float32Array<ArrayBuffer> | null = null;
    if (project.masterAudioUrl) {
      const mFilename = path.basename(project.masterAudioUrl);
      const mPath = resolveProjectMediaPath(project.id, 'audio', mFilename);
      if (mPath) {
        masterVoiceSamples = readWavToFloat32(fs.readFileSync(mPath));
      }
    }

    for (const scene of project.scenes) {
      let voiceSamples: Float32Array<ArrayBuffer> = new Float32Array(0);
      if (!masterVoiceSamples && scene.audioUrl) {
        const filename = path.basename(scene.audioUrl);
        const audioPath = resolveProjectMediaPath(project.id, 'audio', filename);
        if (audioPath) {
          voiceSamples = readWavToFloat32(fs.readFileSync(audioPath));
        }
      }
      const voiceDur = voiceSamples.length / SAMPLE_RATE;
      const dur = Math.max(2, Number((voiceDur > 0.5 ? voiceDur : scene.durationSec).toFixed(2)));
      sceneDurations.push(dur);
      sceneAudioBuffers.push(voiceSamples);
    }

    if (masterVoiceSamples && masterVoiceSamples.length > SAMPLE_RATE) {
      const masterDur = masterVoiceSamples.length / SAMPLE_RATE;
      const sumScenes = sceneDurations.reduce((a, b) => a + b, 0);
      const pausesTotal = pauseSec * project.scenes.length;
      if (sumScenes > 0 && Math.abs(masterDur - (sumScenes + pausesTotal)) > 1.0) {
        const availableForScenes = Math.max(project.scenes.length * 2, masterDur - pausesTotal);
        const scale = availableForScenes / sumScenes;
        for (let i = 0; i < sceneDurations.length; i++) {
          sceneDurations[i] = Math.max(1.5, Number((sceneDurations[i] * scale).toFixed(2)));
        }
      }
    }

    const totalDurSec = sceneDurations.reduce((acc, d) => acc + d + pauseSec, 0);
    const totalSamples = Math.max(
      Math.ceil(totalDurSec * SAMPLE_RATE),
      masterVoiceSamples ? masterVoiceSamples.length : 0
    );
    const mixedAudio = new Float32Array(totalSamples);

    addAmbientBed(mixedAudio, project.config.musicMood, project.config.musicVolume);

    if (masterVoiceSamples) {
      for (let k = 0; k < masterVoiceSamples.length && k < totalSamples; k++) {
        mixedAudio[k] += masterVoiceSamples[k] * 0.94;
      }
    }

    let sampleCursor = 0;
    for (let i = 0; i < project.scenes.length; i++) {
      const scene = project.scenes[i];
      const durSamples = Math.round(sceneDurations[i] * SAMPLE_RATE);
      if (!masterVoiceSamples) {
        const voice = sceneAudioBuffers[i];
        for (let k = 0; k < voice.length && sampleCursor + k < totalSamples; k++) {
          mixedAudio[sampleCursor + k] += voice[k] * 0.92;
        }
      }

      if (scene.sfxCue && scene.sfxCue !== 'none' && project.config.sfxVolume > 0) {
        const sfx = synthesizeSfxSamples(scene.sfxCue);
        const sfxVol = Math.min(1, project.config.sfxVolume * 0.55);
        for (let k = 0; k < sfx.length && sampleCursor + k < totalSamples; k++) {
          mixedAudio[sampleCursor + k] += sfx[k] * sfxVol;
        }
      }

      sampleCursor += durSamples + Math.round(pauseSec * SAMPLE_RATE);
    }

    for (let i = 0; i < totalSamples; i++) {
      if (mixedAudio[i] > 0.96) mixedAudio[i] = 0.96;
      else if (mixedAudio[i] < -0.96) mixedAudio[i] = -0.96;
    }

    const masterWavPath = path.join(workDir, 'master_audio.wav');
    fs.writeFileSync(masterWavPath, createWavFromFloat32(mixedAudio, SAMPLE_RATE));

    // 2. Render each scene clip with Tier 3 Hybrid Video OR Tier 1 Multi-Beat Camera Motion + VFX + Prop Pop-In + Kinetic ASS Captions!
    const clipPaths: string[] = [];

    for (let i = 0; i < project.scenes.length; i++) {
      const scene = project.scenes[i];
      const clipDur = sceneDurations[i] + pauseSec;
      const clipPath = path.join(workDir, `clip_${i}.mp4`);
      const rawMotionClipPath = path.join(workDir, `raw_motion_${i}.mp4`);

      // Check for Tier 3 Hybrid animated video clip first
      let hybridVideoPath: string | null = null;
      if (scene.videoUrl) {
        const vFilename = path.basename(scene.videoUrl);
        hybridVideoPath = resolveProjectMediaPath(project.id, 'assets', vFilename);
      }

      if (hybridVideoPath) {
        // Respect allowVideoLoop: only loop motion that genuinely loops; one-time actions hold cleanly on their final frame!
        const loopArgs = scene.allowVideoLoop ? ['-stream_loop', '-1'] : [];
        const vfBase = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=${fps}`;
        const vfVideo = scene.allowVideoLoop
          ? vfBase
          : `${vfBase},tpad=stop_mode=clone:stop_duration=${clipDur.toFixed(2)}`;
        await execFileAsync('ffmpeg', [
          '-y',
          ...loopArgs,
          '-i', hybridVideoPath,
          '-t', clipDur.toFixed(2),
          '-vf', vfVideo,
          '-an',
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-pix_fmt', 'yuv420p',
          '-r', String(fps),
          rawMotionClipPath,
        ]);
      } else {
        // Prepare clean base art PNG (NO captions baked yet — captions go AFTER camera motion!)
        const framePath = path.join(workDir, `frame_${i}.png`);
        const scaleOverscan = scene.stageStyle === 'lateral-story-scroll' ? 1.24 : 1.15;
        const targetW = Math.round(width * scaleOverscan);
        const targetH = Math.round(height * scaleOverscan);
        let baseImg: ReturnType<typeof sharp>;
        if (scene.customImageUrl) {
          const imgFilename = path.basename(scene.customImageUrl);
          const imgPath = resolveProjectMediaPath(project.id, 'assets', imgFilename);
          baseImg = imgPath
            ? sharp(imgPath).resize(targetW, targetH, { fit: 'cover' })
            : sharp(Buffer.from(scene.svgCode, 'utf8')).resize(targetW, targetH, { fit: 'cover' });
        } else {
          baseImg = sharp(Buffer.from(scene.svgCode, 'utf8')).resize(targetW, targetH, { fit: 'cover' });
        }
        await baseImg.png().toFile(framePath);

        // Fallback multi-beat reframing only for long still scenes (> 6.5s) not already doing lateral scroll or progressive reveal
        const subBeatCount =
          beatPunchEnabled &&
          scene.cameraMotion !== 'static' &&
          scene.stageStyle !== 'lateral-story-scroll' &&
          scene.stageStyle !== 'progressive-reveal' &&
          clipDur > 6.5
            ? Math.min(5, Math.max(2, Math.round(clipDur / 4.8)))
            : 1;

        if (subBeatCount === 1) {
          const totalFrames = Math.max(12, Math.round(clipDur * fps));
          const vf = buildContinuousZoompanFilter(
            scene.cameraMotion,
            totalFrames,
            width,
            height,
            fps,
            0,
            scene.stageStyle,
            i
          );
          await execFileAsync('ffmpeg', [
            '-y',
            '-loop', '1',
            '-i', framePath,
            '-t', clipDur.toFixed(2),
            '-vf', vf,
            '-c:v', 'libx264',
            '-preset', 'veryfast',
            '-pix_fmt', 'yuv420p',
            '-r', String(fps),
            rawMotionClipPath,
          ]);
        } else {
          const beatMotions: CameraMotion[] = [
            scene.cameraMotion,
            scene.cameraMotion === 'pan-left' ? 'dolly-push' : 'pan-right',
            scene.cameraMotion === 'zoom-out' ? 'drift-ken-burns' : 'zoom-out',
            'pan-left',
            'dolly-push',
          ];
          const subDur = clipDur / subBeatCount;
          const subPaths: string[] = [];

          for (let b = 0; b < subBeatCount; b++) {
            const subPath = path.join(workDir, `sub_${i}_${b}.mp4`);
            const subFrames = Math.max(12, Math.round(subDur * fps));
            const subVf = buildContinuousZoompanFilter(
              beatMotions[b % beatMotions.length],
              subFrames,
              width,
              height,
              fps,
              b,
              scene.stageStyle,
              i
            );
            await execFileAsync('ffmpeg', [
              '-y',
              '-loop', '1',
              '-i', framePath,
              '-t', subDur.toFixed(2),
              '-vf', subVf,
              '-c:v', 'libx264',
              '-preset', 'veryfast',
              '-pix_fmt', 'yuv420p',
              '-r', String(fps),
              subPath,
            ]);
            subPaths.push(subPath);
          }

          const subConcatPath = path.join(workDir, `sub_concat_${i}.txt`);
          fs.writeFileSync(
            subConcatPath,
            subPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
            'utf8'
          );
          await execFileAsync('ffmpeg', [
            '-y',
            '-f', 'concat',
            '-safe', '0',
            '-i', subConcatPath,
            '-c:v', 'copy',
            rawMotionClipPath,
          ]);
        }
      }

      // Now apply Tier 1 Finishing Pass: VFX atmosphere + Transitions + Stage Graphics + Animated Parallax Prop + Crisp Post-Motion Kinetic ASS Captions!
      const effectiveVfx = resolveEffectiveVfx(project.config, scene);
      const inputArgs: string[] = ['-y', '-i', rawMotionClipPath];
      const filterSteps: string[] = [];
      let currentLabel = '[0:v]';
      let nextInputIdx = 1;

      // 2a. Atmospheric VFX Filters
      const vfxChain: string[] = [];
      if (effectiveVfx === 'film-grain' || effectiveVfx === 'dust-motes' || effectiveVfx === 'sparks-embers' || effectiveVfx === 'rain-streaks') {
        const noiseStrength = Math.max(3, Math.round(vfxIntensity * 9));
        vfxChain.push(`noise=alls=${noiseStrength}:allf=t+u`);
        vfxChain.push('vignette=angle=PI/5');
      } else if (effectiveVfx === 'vignette-pulse') {
        vfxChain.push('vignette=angle=PI/4');
      } else if (effectiveVfx === 'crt-scanlines') {
        vfxChain.push('vignette=angle=PI/4.5');
      }

      // 2b. Real Scene Transitions (+ smooth progressive reveal open)
      if (scene.stageStyle === 'progressive-reveal') {
        vfxChain.push('fade=t=in:st=0:d=0.55');
      } else if (scene.transition === 'fade') {
        vfxChain.push('fade=t=in:st=0:d=0.35');
      } else if (scene.transition === 'flash') {
        vfxChain.push('fade=t=in:st=0:d=0.22:color=white');
      } else if (scene.transition === 'dip-black') {
        const fadeOutStart = Math.max(0.3, clipDur - 0.25).toFixed(2);
        vfxChain.push(`fade=t=in:st=0:d=0.35:color=black,fade=t=out:st=${fadeOutStart}:d=0.25:color=black`);
      } else if (scene.transition === 'whip-pan' || scene.transition === 'zoom-burst') {
        vfxChain.push('fade=t=in:st=0:d=0.14:color=white');
      }

      if (vfxChain.length > 0) {
        filterSteps.push(`${currentLabel}${vfxChain.join(',')}[vfx]`);
        currentLabel = '[vfx]';
      }

      // 2c. Optional Scanlines / Speedlines PNG overlay
      if (effectiveVfx === 'crt-scanlines' || effectiveVfx === 'comic-speedlines') {
        const overlayPng = await buildAtmosphericOverlayPng(effectiveVfx, width, height, vfxIntensity);
        if (overlayPng) {
          const ovPath = path.join(workDir, `vfx_ov_${i}.png`);
          fs.writeFileSync(ovPath, overlayPng);
          inputArgs.push('-i', ovPath);
          filterSteps.push(`${currentLabel}[${nextInputIdx}:v]overlay=0:0:shortest=1[vfxov]`);
          currentLabel = '[vfxov]';
          nextInputIdx++;
        }
      }

      // 2c-ii. Deterministic Beat Diagram / Split-Comparison Graphic Overlay
      if (scene.stageStyle === 'kinetic-diagram' || scene.stageStyle === 'split-comparison') {
        const stageOvPng = await buildBeatStageOverlayPng(
          scene,
          project.config.palette.accent,
          width,
          height
        );
        if (stageOvPng) {
          const stPath = path.join(workDir, `stage_ov_${i}.png`);
          fs.writeFileSync(stPath, stageOvPng);
          inputArgs.push('-i', stPath);
          filterSteps.push(`${currentLabel}[${nextInputIdx}:v]overlay=0:0:shortest=1[vstage]`);
          currentLabel = '[vstage]';
          nextInputIdx++;
        }
      }

      // 2d. Animated Parallax Side Prop Callout Overlay (motivated slide-in + gentle float!)
      if (showPropPopIns && scene.propIds && scene.propIds.length > 0) {
        const primaryProp = (project.props || []).find((p) => scene.propIds?.includes(p.id));
        if (primaryProp) {
          const propPng = await buildPropPopInBadgePng(
            project.id,
            primaryProp,
            project.config.palette.accent,
            width
          );
          if (propPng) {
            const propPath = path.join(workDir, `prop_badge_${i}.png`);
            fs.writeFileSync(propPath, propPng);
            inputArgs.push('-i', propPath);
            const tIn = Number((clipDur * 0.16).toFixed(2));
            const tOut = Number((clipDur * 0.88).toFixed(2));
            const padX = Math.round(width * 0.035);
            const padY =
              scene.stageStyle === 'kinetic-diagram' || scene.stageStyle === 'split-comparison'
                ? Math.round(height * 0.14)
                : Math.round(height * 0.05);
            // Smooth slide-in over 0.35s + gentle parallax float
            const xExpr = `if(lt(t-${tIn},0.35),${padX}-40*(1-(t-${tIn})/0.35),${padX}+6*sin((t-${tIn})*1.8))`;
            const yExpr = `${padY}+4*cos((t-${tIn})*1.5)`;
            filterSteps.push(
              `${currentLabel}[${nextInputIdx}:v]overlay=x='${xExpr}':y='${yExpr}':enable='between(t,${tIn},${tOut})'[vprop]`
            );
            currentLabel = '[vprop]';
            nextInputIdx++;
          }
        }
      }

      // 2e. Crisp Kinetic ASS Subtitles rendered AFTER camera motion
      const assContent = buildKineticAssFile(scene, sceneDurations[i], project.config, width, height);
      if (assContent) {
        const assPath = path.join(workDir, `subs_${i}.ass`);
        fs.writeFileSync(assPath, assContent, 'utf8');
        filterSteps.push(`${currentLabel}ass='${escapeFilterPath(assPath)}'[vfinal]`);
        currentLabel = '[vfinal]';
      }

      if (filterSteps.length > 0) {
        await execFileAsync('ffmpeg', [
          ...inputArgs,
          '-filter_complex', filterSteps.join(';'),
          '-map', currentLabel,
          '-t', clipDur.toFixed(2),
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-pix_fmt', 'yuv420p',
          '-r', String(fps),
          clipPath,
        ]);
      } else {
        fs.copyFileSync(rawMotionClipPath, clipPath);
      }

      clipPaths.push(clipPath);
    }

    // 3. Concatenate video clips + mux master WAV audio into final MP4
    const concatListPath = path.join(workDir, 'concat.txt');
    fs.writeFileSync(
      concatListPath,
      clipPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
      'utf8'
    );

    const outputFilename = `${renderId}.mp4`;
    const finalMp4Path = path.join(projectDir(project.id), 'renders', outputFilename);

    await execFileAsync('ffmpeg', [
      '-y',
      '-f', 'concat',
      '-safe', '0',
      '-i', concatListPath,
      '-i', masterWavPath,
      '-c:v', 'copy',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-shortest',
      '-movflags', '+faststart',
      finalMp4Path,
    ]);

    const stat = fs.statSync(finalMp4Path);

    // 4. Write companion SRT, VTT, and Autopilot JSON exports
    const { srt, vtt } = buildSubtitles(project.scenes, pauseSec);
    const srtUrl = saveProjectMedia(project.id, 'exports', `${renderId}.srt`, srt);
    const vttUrl = saveProjectMedia(project.id, 'exports', `${renderId}.vtt`, vtt);
    const manifestUrl = saveProjectMedia(
      project.id,
      'exports',
      `${renderId}-manifest.json`,
      JSON.stringify(buildAutopilotManifest(project), null, 2)
    );

    return {
      id: renderId,
      createdAt: new Date().toISOString(),
      status: 'completed',
      videoUrl: `/api/media/${project.id}/renders/${outputFilename}`,
      srtUrl,
      vttUrl,
      manifestUrl,
      durationSec: Number(totalDurSec.toFixed(2)),
      resolution: `${width}x${height}`,
      aspectRatio: project.config.aspectRatio,
      fileSizeBytes: stat.size,
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

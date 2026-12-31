import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  ProjectStatus,
  StoryScene,
  StudioProject,
} from '../src/shared/types.ts';
import { createDefaultConfig } from '../src/shared/catalog.ts';
import { getCurrentAuthUser } from './requestContext.ts';
import {
  dbDeleteProjectForUser,
  dbGetProjectForUser,
  dbListProjectsForUser,
  dbSaveProjectForUser,
  dbUploadProjectMedia,
  isSupabaseBackendEnabled,
} from './supabaseAdmin.ts';

import { dataDirectory } from './deployment.ts';
const DATA_ROOT = path.join(dataDirectory(), 'projects');

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

export function isValidId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{3,80}$/.test(id);
}

export function projectDir(projectId: string): string {
  if (!isValidId(projectId)) {
    throw new Error('Invalid project identifier.');
  }
  const resolved = path.resolve(DATA_ROOT, projectId);
  if (resolved !== DATA_ROOT && !resolved.startsWith(DATA_ROOT + path.sep)) {
    throw new Error('Invalid project path.');
  }
  return resolved;
}

export function computeProjectStatus(project: StudioProject): ProjectStatus {
  if (project.renders.some((r) => r.status === 'completed')) return 'rendered';
  if (project.sampleApproval.approved) return 'approved';
  if (
    project.scenes.length > 0 &&
    (Boolean(project.masterAudioUrl) || project.scenes.some((s) => Boolean(s.audioUrl)))
  ) {
    return 'voiced';
  }
  if (project.scenes.length > 0) return 'storyboarded';
  if (project.script) return 'scripted';
  return 'draft';
}

export function saveProject(project: StudioProject): StudioProject {
  ensureDir(DATA_ROOT);
  const dir = projectDir(project.id);
  ensureDir(dir);
  ensureDir(path.join(dir, 'audio'));
  ensureDir(path.join(dir, 'assets'));
  ensureDir(path.join(dir, 'renders'));
  ensureDir(path.join(dir, 'exports'));

  const updated: StudioProject = {
    ...project,
    status: computeProjectStatus(project),
    updatedAt: new Date().toISOString(),
  };

  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(updated, null, 2), 'utf8');
  return updated;
}

export function getProject(projectId: string): StudioProject | null {
  try {
    const filePath = path.join(projectDir(projectId), 'project.json');
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as StudioProject;
    return {
      ...parsed,
      config: {
        ...parsed.config,
        characterArtStyle: parsed.config?.characterArtStyle || 'classic-stickman',
        assetVisualMode: parsed.config?.assetVisualMode || 'premium-ai-image',
        imageModel: parsed.config?.imageModel || 'gemini-3.1-flash-lite-image',
        imageQuality: parsed.config?.imageQuality || '1K',
        productionMode: parsed.config?.productionMode || 'animated-visual-essay',
        budgetTier: parsed.config?.budgetTier || 'balanced',
        autoCoveragePlanning: parsed.config?.autoCoveragePlanning ?? true,
        contentFormat:
          parsed.config?.contentFormat ||
          ((parsed.config?.targetDurationSec || 60) <= 90
            ? 'short'
            : (parsed.config?.targetDurationSec || 60) >= 600
              ? 'long-form'
              : 'mid-form'),
        kineticCaptions: parsed.config?.kineticCaptions ?? true,
        vfxOverlay: parsed.config?.vfxOverlay || 'auto',
        vfxIntensity: parsed.config?.vfxIntensity ?? 0.55,
        showPropPopIns: parsed.config?.showPropPopIns ?? true,
        beatPunchEnabled: parsed.config?.beatPunchEnabled ?? true,
        sfxImpactShake: parsed.config?.sfxImpactShake ?? true,
      },
      characters: Array.isArray(parsed.characters) ? parsed.characters : [],
      props: Array.isArray(parsed.props) ? parsed.props : [],
      scenes: Array.isArray(parsed.scenes) ? parsed.scenes : [],
      renders: Array.isArray(parsed.renders) ? parsed.renders : [],
      generationLogs: Array.isArray(parsed.generationLogs) ? parsed.generationLogs : [],
    };
  } catch {
    return null;
  }
}

export function listProjects(): StudioProject[] {
  ensureDir(DATA_ROOT);
  if (process.env.STUDIO_SEED_DEMOS === 'true') seedStarterProjectsIfEmpty();

  const entries = fs.readdirSync(DATA_ROOT, { withFileTypes: true });
  const projects: StudioProject[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const proj = getProject(entry.name);
    if (proj) projects.push(proj);
  }
  return projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function deleteProject(projectId: string): boolean {
  const dir = projectDir(projectId);
  if (!fs.existsSync(dir)) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}

export function saveProjectMedia(
  projectId: string,
  folder: 'audio' | 'assets' | 'renders' | 'exports',
  filename: string,
  data: Buffer | string
): string {
  if (!/^[a-zA-Z0-9._-]{3,120}$/.test(filename)) {
    throw new Error('Invalid media filename.');
  }
  const dir = path.join(projectDir(projectId), folder);
  ensureDir(dir);
  const filePath = path.join(dir, filename);
  fs.writeFileSync(filePath, data);
  return `/api/media/${projectId}/${folder}/${filename}`;
}

export function resolveProjectMediaPath(
  projectId: string,
  folder: string,
  filename: string
): string | null {
  if (!isValidId(projectId)) return null;
  if (!['audio', 'assets', 'renders', 'exports'].includes(folder)) return null;
  if (!/^[a-zA-Z0-9._-]{3,120}$/.test(filename)) return null;
  const baseDir = projectDir(projectId);
  const fullPath = path.resolve(baseDir, folder, filename);
  if (!fullPath.startsWith(baseDir + path.sep)) return null;
  if (!fs.existsSync(fullPath)) return null;
  return fullPath;
}

function formatSrtTime(totalSeconds: number): string {
  const ms = Math.round((totalSeconds % 1) * 1000);
  const totalInt = Math.floor(totalSeconds);
  const s = totalInt % 60;
  const m = Math.floor(totalInt / 60) % 60;
  const h = Math.floor(totalInt / 3600);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function formatVttTime(totalSeconds: number): string {
  return formatSrtTime(totalSeconds).replace(',', '.');
}

export function buildSubtitles(scenes: StoryScene[], pauseSec: number): { srt: string; vtt: string } {
  let cursor = 0;
  const srtLines: string[] = [];
  const vttLines: string[] = ['WEBVTT', ''];

  scenes.forEach((scene, idx) => {
    const dur = Math.max(1.5, scene.audioDurationSec ?? scene.durationSec ?? 4);
    const start = cursor;
    const end = cursor + dur;
    const text = (scene.captionText || scene.narration || scene.title).trim();

    srtLines.push(`${idx + 1}`);
    srtLines.push(`${formatSrtTime(start)} --> ${formatSrtTime(end)}`);
    srtLines.push(text);
    srtLines.push('');

    vttLines.push(`${formatVttTime(start)} --> ${formatVttTime(end)}`);
    vttLines.push(text);
    vttLines.push('');

    cursor = end + Math.max(0, pauseSec);
  });

  return { srt: srtLines.join('\n'), vtt: vttLines.join('\n') };
}

export function buildAutopilotManifest(project: StudioProject): Record<string, unknown> {
  let cursor = 0;
  const pause = project.config.interScenePauseSec;
  const shots = project.scenes.map((scene, idx) => {
    const duration = Number((scene.audioDurationSec ?? scene.durationSec).toFixed(2));
    const startSec = Number(cursor.toFixed(2));
    cursor += duration + pause;
    return {
      shotIndex: idx + 1,
      id: scene.id,
      title: scene.title,
      act: scene.actNumber,
      startSec,
      durationSec: duration,
      speaker: scene.speaker,
      narration: scene.narration,
      caption: scene.captionText,
      highlightWord: scene.highlightWord ?? null,
      cameraMotion: scene.cameraMotion,
      transition: scene.transition,
      sfxCue: scene.sfxCue,
      visualDescription: scene.visualDescription,
      modeAVideoPrompt: scene.modeAVideoPrompt,
      audioUrl: scene.audioUrl ?? null,
    };
  });

  return {
    schemaVersion: 'stickman-director-autopilot-v1',
    projectId: project.id,
    title: project.title,
    channel: project.config.channelName,
    engineMode: project.config.engineMode,
    styleId: project.config.styleId,
    aspectRatio: project.config.aspectRatio,
    fps: project.config.fps,
    resolution: project.config.resolution,
    voice: {
      model: project.config.ttsModel,
      primary: project.config.primaryVoice,
      secondary: project.config.secondaryVoice,
      language: project.config.language,
    },
    captionStyle: {
      mode: project.config.captionMode,
      font: project.config.captionFont,
      position: project.config.captionPosition,
      outline: project.config.captionOutlineEnabled,
    },
    sampleApproval: project.sampleApproval,
    totalDurationSec: Number(cursor.toFixed(2)),
    shots,
  };
}

function seedStarterProjectsIfEmpty(): void {
  const existing = fs.readdirSync(DATA_ROOT).filter((f) => !f.startsWith('.'));
  if (existing.length > 0) return;

  const now = new Date().toISOString();

  // Starter Project 1: B4 Survival Thriller (Ready to Voice & Render!)
  const p1Id = 'proj_night_train_ep01';
  const p1Config = createDefaultConfig({
    channelName: '3 AM Survival Protocol',
    nicheCategory: 'Survival Thriller',
    topicPrompt: 'You wake up on an empty midnight commuter train that never stops. Follow 3 survival rules to reach sunrise.',
    targetAudience: '16–34 YouTube thriller, rules-horror & survival storytelling fans',
    toneStyle: 'Tense, atmospheric, second-person suspense with crisp 3-second beats',
    hookStrategy: 'countdown-stakes',
    storyStructure: 'survival-rules',
    pacing: 'fast',
    targetDurationSec: 32,
    sceneCount: 4,
    styleId: 'B4',
    engineMode: 'mode-b',
    aspectRatio: '16:9',
    primaryVoice: 'Fenrir',
    voiceDeliveryStyle: 'Low, urgent, measured thriller narrator with sharp pauses',
    recurringCharacterName: 'Traveler',
    recurringCharacterTrait: 'Outlined white stick figure in a dark rain coat holding a flickering ticket stub',
  });

  const p1: StudioProject = {
    id: p1Id,
    title: 'The Midnight Train That Never Stops',
    episodeNumber: 1,
    status: 'storyboarded',
    createdAt: now,
    updatedAt: now,
    config: p1Config,
    characters: [
      {
        id: 'char_traveler',
        name: 'Traveler',
        role: 'Protagonist',
        visualSignature: 'Crisp off-white stick silhouette with wide alert eyes and rumpled collar',
        lineColor: '#F1F5F9',
        accentProp: 'Glowing coral-red emergency ticket',
        expressions: ['alert', 'frozen', 'panicked', 'relieved'],
        svgAvatar: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240"><rect width="240" height="240" fill="#12141C"/><circle cx="120" cy="74" r="32" fill="none" stroke="#F1F5F9" stroke-width="5"/><circle cx="110" cy="70" r="3.5" fill="#F1F5F9"/><circle cx="132" cy="70" r="3.5" fill="#F1F5F9"/><path d="M108 86 Q120 82 132 88" fill="none" stroke="#F1F5F9" stroke-width="3.5" stroke-linecap="round"/><line x1="120" y1="106" x2="120" y2="178" stroke="#F1F5F9" stroke-width="5" stroke-linecap="round"/><path d="M120 124 L82 150 M120 124 L158 140" stroke="#F1F5F9" stroke-width="5" stroke-linecap="round"/><rect x="154" y="128" width="28" height="16" rx="3" fill="#F43F5E"/><path d="M120 178 L96 222 M120 178 L144 222" stroke="#F1F5F9" stroke-width="5" stroke-linecap="round"/></svg>`,
      },
      {
        id: 'char_conductor',
        name: 'The Conductor',
        role: 'Uncanny Threat',
        visualSignature: 'Tall shadowed figure with tilted cap and faintly glowing coral visor glint',
        lineColor: '#F1F5F9',
        accentProp: 'Brass ticket puncher with red gleam',
        expressions: ['blank', 'leaning'],
        svgAvatar: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240"><rect width="240" height="240" fill="#0B0C11"/><path d="M84 54 L156 54 L148 36 L92 36 Z" fill="#1E2230" stroke="#F1F5F9" stroke-width="4"/><circle cx="120" cy="80" r="28" fill="#0B0C11" stroke="#F1F5F9" stroke-width="4.5"/><circle cx="110" cy="78" r="4" fill="#F43F5E"/><circle cx="130" cy="78" r="4" fill="#F43F5E"/><line x1="120" y1="108" x2="120" y2="195" stroke="#F1F5F9" stroke-width="5.5"/><path d="M120 128 L86 165 M120 128 L156 162" stroke="#F1F5F9" stroke-width="5"/></svg>`,
      },
    ],
    props: [
      {
        id: 'prop_red_ticket',
        name: 'Emergency Red Ticket',
        category: 'Handheld Prop',
        description: 'Glowing coral commuter ticket stub stamped VOID in bold monospace.',
        artStyle: 'classic-stickman',
        svgCode: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240"><rect width="240" height="240" fill="#12141C"/><rect x="38" y="76" width="164" height="88" rx="10" fill="#F43F5E" stroke="#F1F5F9" stroke-width="4"/><line x1="80" y1="76" x2="80" y2="164" stroke="#0C0D12" stroke-width="3" stroke-dasharray="6 6"/><text x="142" y="130" fill="#0C0D12" font-family="monospace" font-size="28" font-weight="800" text-anchor="middle">VOID</text></svg>`,
        createdAt: now,
      },
    ],
    script: {
      hookLine: 'The digital clock just flickered to 3:07 AM—and this train has passed the same empty station four times.',
      hookVisualNote: 'Sudden coral emergency lamp flicker inside a dark swaying train car as Traveler looks up from phone.',
      logline: 'Trapped aboard an endless 3 AM commuter loop, you have three strict survival rules to reach daylight.',
      estimatedWordCount: 68,
      estimatedDurationSec: 28,
      acts: [
        {
          actNumber: 1,
          title: 'The Loop Begins',
          beatSummary: 'Realization that the train never stops and the lights turn red.',
          estimatedSec: 8,
          narrationText: 'The clock flickers to 3:07 AM. You realize this train has passed the exact same empty platform four times without slowing down.',
        },
        {
          actNumber: 2,
          title: 'Rule One & Rule Two',
          beatSummary: 'Never look at your reflection in the black window; keep your ticket face-down.',
          estimatedSec: 12,
          narrationText: 'Rule one: do not stare at your reflection in the black window. If it blinks a second after you do, change cars immediately. Rule two: when the conductor asks for tickets, never hand him the red stub.',
        },
        {
          actNumber: 3,
          title: 'Dawn Escape',
          beatSummary: 'Reaching Car 1 before sunrise breaks the loop.',
          estimatedSec: 8,
          narrationText: 'Walk calmly to the front carriage and wait until pale orange light hits the floor. Only then may you step off.',
        },
      ],
      fullTranscript:
        'The clock flickers to 3:07 AM. You realize this train has passed the exact same empty platform four times without slowing down.\n\nRule one: do not stare at your reflection in the black window. If it blinks a second after you do, change cars immediately. Rule two: when the conductor asks for tickets, never hand him the red stub.\n\nWalk calmly to the front carriage and wait until pale orange light hits the floor. Only then may you step off.',
      updatedAt: now,
    },
    scenes: [
      {
        id: 'scene_nt_01',
        index: 1,
        actNumber: 1,
        title: '3:07 AM Flicker',
        speaker: 'Narrator',
        narration: 'The clock flickers to 3:07 AM. This train has passed the exact same empty platform four times.',
        captionText: 'This train passed the same station four times.',
        highlightWord: 'four',
        visualDescription: 'Stickman Traveler sits alone inside a dark subway car lit by an overhead coral emergency bulb; LED display reads 03:07.',
        visualMetaphor: 'Endless red-lit tunnel streaking past black glass.',
        modeAVideoPrompt: 'Noir 2D stickman animation, tense atmosphere, minimalist white stick figure seated in a dim swaying midnight train carriage under a flickering coral-red emergency light, black windows streaking past an empty platform.',
        cameraMotion: 'zoom-in',
        transition: 'cut',
        sfxCue: 'tension-hit',
        durationSec: 6,
        svgCode: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720"><defs><radialGradient id="lamp1" cx="50%" cy="18%" r="55%"><stop offset="0%" stop-color="#F43F5E" stop-opacity="0.45"/><stop offset="100%" stop-color="#0C0D12" stop-opacity="0"/></radialGradient></defs><rect width="1280" height="720" fill="#0C0D12"/><rect width="1280" height="720" fill="url(#lamp1)"/><rect x="110" y="130" width="420" height="230" rx="14" fill="#06070A" stroke="#334155" stroke-width="5"/><rect x="750" y="130" width="420" height="230" rx="14" fill="#06070A" stroke="#334155" stroke-width="5"/><line x1="140" y1="245" x2="500" y2="245" stroke="#1E293B" stroke-width="3" stroke-dasharray="40 24"/><line x1="780" y1="245" x2="1140" y2="245" stroke="#1E293B" stroke-width="3" stroke-dasharray="40 24"/><rect x="550" y="54" width="180" height="58" rx="8" fill="#161822" stroke="#F43F5E" stroke-width="3"/><text x="640" y="94" fill="#F43F5E" font-family="monospace" font-size="34" font-weight="700" text-anchor="middle">03:07</text><rect x="80" y="470" width="1120" height="32" rx="8" fill="#181C26" stroke="#334155" stroke-width="3"/><circle cx="430" cy="310" r="46" fill="#0C0D12" stroke="#F1F5F9" stroke-width="6"/><circle cx="416" cy="304" r="4.5" fill="#F1F5F9"/><circle cx="446" cy="304" r="4.5" fill="#F1F5F9"/><path d="M418 326 Q430 320 442 328" fill="none" stroke="#F1F5F9" stroke-width="4" stroke-linecap="round"/><path d="M430 356 L430 470 M430 388 L372 442 M430 388 L492 436 M430 470 L398 552 M430 470 L468 552" stroke="#F1F5F9" stroke-width="6" stroke-linecap="round"/><rect x="486" y="424" width="42" height="22" rx="4" fill="#F43F5E"/></svg>`,
        artGeneratedAt: now,
      },
      {
        id: 'scene_nt_02',
        index: 2,
        actNumber: 2,
        title: 'Rule 1: The Window Reflection',
        speaker: 'Narrator',
        narration: 'Rule one: do not stare at your reflection in the black glass. If it blinks after you do, leave the car.',
        captionText: 'RULE 1: Never stare into the black glass.',
        highlightWord: 'RULE 1:',
        visualDescription: 'Close shot of Traveler looking cautiously sideways while their reflection in the dark window smiles with glowing coral eyes.',
        visualMetaphor: 'Delayed uncanny reflection splitting from the protagonist.',
        modeAVideoPrompt: 'Close-up 2D noir stickman animation, white stick figure turning away from dark train window while their glass reflection keeps staring back with subtle glowing red eyes, moody ink texture.',
        cameraMotion: 'pan-right',
        transition: 'cut',
        sfxCue: 'glitch',
        durationSec: 6.5,
        svgCode: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720"><rect width="1280" height="720" fill="#0C0D12"/><rect x="520" y="95" width="620" height="430" rx="16" fill="#050609" stroke="#334155" stroke-width="6"/><text x="150" y="135" fill="#F43F5E" font-family="sans-serif" font-size="38" font-weight="800">RULE 01</text><line x1="150" y1="152" x2="310" y2="152" stroke="#F43F5E" stroke-width="4"/><circle cx="320" cy="315" r="56" fill="#0C0D12" stroke="#F1F5F9" stroke-width="6"/><circle cx="305" cy="308" r="5" fill="#F1F5F9"/><circle cx="336" cy="308" r="5" fill="#F1F5F9"/><line x1="308" y1="336" x2="334" y2="336" stroke="#F1F5F9" stroke-width="4" stroke-linecap="round"/><path d="M320 371 L320 530 M320 415 L252 480 M320 415 L392 475" stroke="#F1F5F9" stroke-width="6" stroke-linecap="round"/><g opacity="0.72"><circle cx="830" cy="310" r="58" fill="none" stroke="#94A3B8" stroke-width="5" stroke-dasharray="10 6"/><circle cx="812" cy="302" r="6" fill="#F43F5E"/><circle cx="848" cy="302" r="6" fill="#F43F5E"/><path d="M804 330 Q830 354 856 330" fill="none" stroke="#F43F5E" stroke-width="4.5" stroke-linecap="round"/><path d="M830 368 L830 515" stroke="#94A3B8" stroke-width="5"/></g></svg>`,
        artGeneratedAt: now,
      },
      {
        id: 'scene_nt_03',
        index: 3,
        actNumber: 2,
        title: 'Rule 2: The Red Ticket',
        speaker: 'Narrator',
        narration: 'Rule two: when the conductor walks down the aisle, keep the red stub hidden in your pocket.',
        captionText: 'RULE 2: Hide the red ticket stub.',
        highlightWord: 'red',
        visualDescription: 'Tall shadowed Conductor silhouette looms at the end of the train aisle with glowing visor dots while Traveler clutches the coral ticket behind their back.',
        visualMetaphor: 'Dramatic long corridor perspective narrowing toward the looming conductor.',
        modeAVideoPrompt: 'Dramatic perspective shot down a dark empty train aisle, looming silhouette of a stickman conductor with glowing red dots for eyes approaching from the far door, foreground protagonist hiding a red ticket.',
        cameraMotion: 'shake',
        transition: 'flash',
        sfxCue: 'thud',
        durationSec: 6.5,
        svgCode: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720"><rect width="1280" height="720" fill="#0B0C11"/><polygon points="240,60 1040,60 800,520 480,520" fill="#131620"/><line x1="240" y1="60" x2="480" y2="520" stroke="#334155" stroke-width="4"/><line x1="1040" y1="60" x2="800" y2="520" stroke="#334155" stroke-width="4"/><rect x="560" y="135" width="160" height="310" fill="#07080C" stroke="#475569" stroke-width="4"/><path d="M602 184 L678 184 L670 164 L610 164 Z" fill="#1E2230" stroke="#F1F5F9" stroke-width="3.5"/><circle cx="640" cy="216" r="34" fill="#07080C" stroke="#F1F5F9" stroke-width="4.5"/><circle cx="628" cy="212" r="4.5" fill="#F43F5E"/><circle cx="652" cy="212" r="4.5" fill="#F43F5E"/><path d="M640 250 L640 410 M640 284 L592 345 M640 284 L688 345" stroke="#F1F5F9" stroke-width="5.5" stroke-linecap="round"/><text x="120" y="140" fill="#F43F5E" font-family="sans-serif" font-size="38" font-weight="800">RULE 02</text><rect x="935" y="385" width="120" height="62" rx="8" fill="#F43F5E" transform="rotate(-10 995 416)"/><text x="995" y="424" fill="#0B0C11" font-family="monospace" font-size="22" font-weight="800" text-anchor="middle" transform="rotate(-10 995 416)">VOID</text></svg>`,
        artGeneratedAt: now,
      },
      {
        id: 'scene_nt_04',
        index: 4,
        actNumber: 3,
        title: 'First Light at Car 1',
        speaker: 'Narrator',
        narration: 'Wait calmly in the front car until warm sunrise light hits the floor. Only then may you step off.',
        captionText: 'Wait for sunrise light before stepping off.',
        highlightWord: 'sunrise',
        visualDescription: 'Warm amber dawn sunlight pours across the carriage floor as the train doors open onto a peaceful empty station.',
        visualMetaphor: 'Shift from cold coral-black noir to warm amber daylight relief.',
        modeAVideoPrompt: '2D stickman animation resolution, sliding train doors open revealing warm golden morning sunrise light spilling across the dark floor, relieved white stick figure stepping toward the light.',
        cameraMotion: 'zoom-out',
        transition: 'fade',
        sfxCue: 'chime',
        durationSec: 6.5,
        svgCode: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720"><defs><linearGradient id="dawn" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#F59E0B" stop-opacity="0.72"/><stop offset="60%" stop-color="#D97706" stop-opacity="0.22"/><stop offset="100%" stop-color="#0C0D12" stop-opacity="1"/></linearGradient></defs><rect width="1280" height="720" fill="#0C0D12"/><rect x="440" y="90" width="400" height="440" fill="url(#dawn)" stroke="#F59E0B" stroke-width="5"/><polygon points="440,530 840,530 1080,680 200,680" fill="#F59E0B" opacity="0.22"/><circle cx="640" cy="215" r="54" fill="#FDE68A" opacity="0.88"/><circle cx="315" cy="318" r="46" fill="#0C0D12" stroke="#F1F5F9" stroke-width="6"/><circle cx="328" cy="312" r="4.5" fill="#F1F5F9"/><path d="M312 332 Q328 342 342 330" fill="none" stroke="#F1F5F9" stroke-width="4" stroke-linecap="round"/><path d="M315 364 L315 495 M315 404 L378 446 M315 404 L268 462 M315 495 L286 584 M315 495 L350 584" stroke="#F1F5F9" stroke-width="6" stroke-linecap="round"/></svg>`,
        artGeneratedAt: now,
      },
    ],
    sampleApproval: {
      approved: false,
      reviewedSeconds: 20,
      notes: '',
    },
    renders: [],
    publishingKit: null,
    generationLogs: [
      {
        id: 'log_seed_1',
        timestamp: now,
        stage: 'storyboard',
        model: 'starter-template',
        summary: 'Initialized 4-scene B4 Survival Thriller starter template ready for voiceover and MP4 render.',
        estimatedCostUsd: 0,
      },
    ],
  };

  // Starter Project 2: B1 Minimal Line Art Explainer
  const p2Id = 'proj_brain_glitches_ep01';
  const p2Config = createDefaultConfig({
    channelName: 'Everyday Brain Glitches',
    nicheCategory: 'Psychology & Comedy',
    topicPrompt: 'Why your brain replays a cringe conversation from 2014 the exact second your head hits the pillow.',
    targetAudience: '18–35 curious YouTube viewers who enjoy deadpan Casually Explained comedy',
    toneStyle: 'Deadpan, witty, sharp relatable visual metaphors',
    hookStrategy: 'relatable-confession',
    storyStructure: 'deadpan-essay',
    pacing: 'balanced',
    targetDurationSec: 28,
    sceneCount: 3,
    styleId: 'B1',
    engineMode: 'mode-b',
    aspectRatio: '16:9',
    primaryVoice: 'Puck',
    recurringCharacterName: 'Chip',
    recurringCharacterTrait: 'Deadpan chalk-white stickman with one perpetually raised eyebrow and a tiny amber coffee mug',
  });

  const p2: StudioProject = {
    id: p2Id,
    title: 'Why Your Brain Plays 2014 Cringe at 2 AM',
    episodeNumber: 1,
    status: 'storyboarded',
    createdAt: now,
    updatedAt: now,
    config: p2Config,
    characters: [
      {
        id: 'char_chip',
        name: 'Chip',
        role: 'Deadpan Host',
        visualSignature: 'Minimal white chalk stickman with skeptical eyebrow and tiny amber coffee mug',
        lineColor: '#F8FAFC',
        accentProp: 'Glowing amber mug',
        expressions: ['deadpan', 'exhausted', 'pointing'],
        svgAvatar: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240"><rect width="240" height="240" fill="#151923"/><circle cx="120" cy="76" r="32" fill="none" stroke="#F8FAFC" stroke-width="5"/><circle cx="108" cy="74" r="3.5" fill="#F8FAFC"/><circle cx="132" cy="74" r="3.5" fill="#F8FAFC"/><line x1="124" y1="62" x2="140" y2="58" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round"/><line x1="110" y1="90" x2="132" y2="90" stroke="#F8FAFC" stroke-width="3.5" stroke-linecap="round"/><line x1="120" y1="108" x2="120" y2="180" stroke="#F8FAFC" stroke-width="5"/><path d="M120 128 L82 154 M120 128 L156 146" stroke="#F8FAFC" stroke-width="5" stroke-linecap="round"/><rect x="156" y="132" width="22" height="24" rx="4" fill="#F59E0B"/><path d="M120 180 L98 220 M120 180 L142 220" stroke="#F8FAFC" stroke-width="5" stroke-linecap="round"/></svg>`,
      },
    ],
    props: [
      {
        id: 'prop_amber_mug',
        name: '2 AM Amber Coffee Mug',
        category: 'Desk Prop',
        description: 'Steaming amber ceramic mug for deadpan punchline moments.',
        artStyle: 'classic-stickman',
        svgCode: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240"><rect width="240" height="240" fill="#151923"/><rect x="68" y="96" width="88" height="92" rx="14" fill="#F59E0B" stroke="#F8FAFC" stroke-width="4.5"/><path d="M156 116 C188 116 188 164 156 164" fill="none" stroke="#F8FAFC" stroke-width="5" stroke-linecap="round"/><path d="M94 78 Q86 60 98 44 M124 76 Q116 58 128 42" fill="none" stroke="#F8FAFC" stroke-width="4" stroke-linecap="round"/></svg>`,
        createdAt: now,
      },
    ],
    script: {
      hookLine: 'All day long your brain forgets where you put your keys—yet at 2 AM it streams a 4K director’s cut of you saying "you too" to a waiter in 2014.',
      hookVisualNote: 'Stickman tucked peacefully in bed while a giant floating amber cinema screen plays "YOU TOO" overhead.',
      logline: 'A deadpan breakdown of why idle brains treat awkward memories like urgent survival threats.',
      estimatedWordCount: 54,
      estimatedDurationSec: 22,
      acts: [
        {
          actNumber: 1,
          title: 'The 2 AM Cinema',
          beatSummary: 'Contrast daytime forgetfulness with midnight HD cringe playback.',
          estimatedSec: 8,
          narrationText: 'All day your brain forgets why you walked into the kitchen. Yet the second you close your eyes, it boots up 4K cringe theater from 2014.',
        },
        {
          actNumber: 2,
          title: 'Default Mode Sabotage',
          beatSummary: 'Explain the Default Mode Network mistaking social embarrassment for danger.',
          estimatedSec: 8,
          narrationText: 'Psychologists call this the Default Mode Network. When external tasks stop, your brain audits old social mistakes like a paranoid security guard.',
        },
        {
          actNumber: 3,
          title: 'The Quiet Reset',
          beatSummary: 'Remind viewers nobody else remembers, turning the screen off.',
          estimatedSec: 6,
          narrationText: 'The cure is simple: remember that the waiter forgot five seconds later. Now turn off the projector and sleep.',
        },
      ],
      fullTranscript:
        'All day your brain forgets why you walked into the kitchen. Yet the second you close your eyes, it boots up 4K cringe theater from 2014.\n\nPsychologists call this the Default Mode Network. When external tasks stop, your brain audits old social mistakes like a paranoid security guard.\n\nThe cure is simple: remember that the waiter forgot five seconds later. Now turn off the projector and sleep.',
      updatedAt: now,
    },
    scenes: [
      {
        id: 'scene_bg_01',
        index: 1,
        actNumber: 1,
        title: '2 AM Cringe Cinema',
        speaker: 'Narrator',
        narration: 'All day your brain forgets why you entered the kitchen—yet at 2 AM it boots up 4K cringe theater from 2014.',
        captionText: 'At 2 AM your brain launches 4K cringe theater.',
        highlightWord: '4K',
        visualDescription: 'Chip lies wide awake in a minimalist bed while an amber floating cinema screen projects "YOU TOO!" above him.',
        visualMetaphor: 'Home theater projector inside a dark bedroom.',
        modeAVideoPrompt: 'Minimalist white chalk stickman animation on matte dark charcoal background, stickman lying wide awake in bed staring at a glowing amber floating cinema screen reading 2014.',
        cameraMotion: 'zoom-in',
        transition: 'cut',
        sfxCue: 'pop',
        durationSec: 6.5,
        svgCode: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720"><rect width="1280" height="720" fill="#11141B"/><rect x="520" y="96" width="560" height="270" rx="14" fill="#1A1F2B" stroke="#F59E0B" stroke-width="5"/><text x="800" y="210" fill="#F59E0B" font-family="sans-serif" font-size="52" font-weight="800" text-anchor="middle">"YOU TOO!"</text><text x="800" y="268" fill="#94A3B8" font-family="monospace" font-size="24" text-anchor="middle">REPLAY · 2014 · 4K HDR</text><rect x="140" y="455" width="440" height="58" rx="12" fill="#1A1F2B" stroke="#F8FAFC" stroke-width="5"/><circle cx="240" cy="422" r="42" fill="#11141B" stroke="#F8FAFC" stroke-width="5"/><circle cx="232" cy="414" r="5" fill="#F8FAFC"/><circle cx="256" cy="414" r="5" fill="#F8FAFC"/><line x1="230" y1="438" x2="258" y2="438" stroke="#F8FAFC" stroke-width="4" stroke-linecap="round"/><path d="M295 395 L515 240" stroke="#F59E0B" stroke-width="3" stroke-dasharray="10 10" opacity="0.6"/></svg>`,
        artGeneratedAt: now,
      },
      {
        id: 'scene_bg_02',
        index: 2,
        actNumber: 2,
        title: 'The Paranoid Brain Guard',
        speaker: 'Narrator',
        narration: 'When daytime tasks stop, your Default Mode Network audits old social slip-ups like an overworked security guard.',
        captionText: 'Your idle brain audits mistakes like a security guard.',
        highlightWord: 'audits',
        visualDescription: 'Stickman wearing an amber cap sits before 3 glowing chalkboard monitors labeled AWKWARD WAVE, VOICE CRACK, and REPLY-ALL.',
        visualMetaphor: 'Security monitor room inside the mind.',
        modeAVideoPrompt: 'Minimalist white chalk stickman wearing an amber security cap staring at three glowing chalkboard monitors displaying awkward social memory icons, clean whiteboard animation.',
        cameraMotion: 'pan-left',
        transition: 'cut',
        sfxCue: 'tap',
        durationSec: 6.5,
        svgCode: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720"><rect width="1280" height="720" fill="#11141B"/><rect x="130" y="110" width="300" height="190" rx="12" fill="#1A1F2B" stroke="#F8FAFC" stroke-width="4"/><rect x="490" y="110" width="300" height="190" rx="12" fill="#1A1F2B" stroke="#F59E0B" stroke-width="5"/><rect x="850" y="110" width="300" height="190" rx="12" fill="#1A1F2B" stroke="#F8FAFC" stroke-width="4"/><text x="280" y="212" fill="#F8FAFC" font-family="monospace" font-size="22" text-anchor="middle">AWKWARD WAVE</text><text x="640" y="212" fill="#F59E0B" font-family="monospace" font-size="24" font-weight="700" text-anchor="middle">VOICE CRACK</text><text x="1000" y="212" fill="#F8FAFC" font-family="monospace" font-size="22" text-anchor="middle">REPLY-ALL</text><circle cx="640" cy="400" r="46" fill="#11141B" stroke="#F8FAFC" stroke-width="5"/><path d="M598 370 L682 370 L674 352 L606 352 Z" fill="#F59E0B"/><path d="M640 446 L640 555 M640 475 L565 515 M640 475 L715 515" stroke="#F8FAFC" stroke-width="5" stroke-linecap="round"/></svg>`,
        artGeneratedAt: now,
      },
      {
        id: 'scene_bg_03',
        index: 3,
        actNumber: 3,
        title: 'Power Off The Projector',
        speaker: 'Narrator',
        narration: 'The cure is simple: nobody else remembers it past five seconds. Pull the plug and go to sleep.',
        captionText: 'Nobody else remembers. Pull the plug.',
        highlightWord: 'Pull',
        visualDescription: 'Chip casually yanks a glowing amber power plug from the wall as the floating screen shrinks to a tiny dot.',
        visualMetaphor: 'Unplugging the overthinking projector.',
        modeAVideoPrompt: 'Minimalist white chalk stickman smiling calmly while pulling a glowing amber power cord out of a dark wall socket, simple humorous ending beat.',
        cameraMotion: 'zoom-out',
        transition: 'fade',
        sfxCue: 'chime',
        durationSec: 6,
        svgCode: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720"><rect width="1280" height="720" fill="#11141B"/><circle cx="380" cy="270" r="48" fill="#11141B" stroke="#F8FAFC" stroke-width="5"/><circle cx="368" cy="264" r="4" fill="#F8FAFC"/><circle cx="394" cy="264" r="4" fill="#F8FAFC"/><path d="M366 286 Q380 298 396 284" fill="none" stroke="#F8FAFC" stroke-width="4" stroke-linecap="round"/><path d="M380 318 L380 468 M380 364 L540 382 M380 364 L318 424 M380 468 L344 562 M380 468 L416 562" stroke="#F8FAFC" stroke-width="5" stroke-linecap="round"/><rect x="536" y="362" width="46" height="36" rx="6" fill="#F59E0B"/><path d="M582 372 L602 372 M582 388 L602 388" stroke="#F8FAFC" stroke-width="5" stroke-linecap="round"/><rect x="760" y="334" width="90" height="92" rx="10" fill="#1A1F2B" stroke="#64748B" stroke-width="4"/><circle cx="805" cy="366" r="6" fill="#0B0E14"/><circle cx="805" cy="394" r="6" fill="#0B0E14"/><text x="980" y="210" fill="#94A3B8" font-family="sans-serif" font-size="38" font-weight="700">Zzz...</text></svg>`,
        artGeneratedAt: now,
      },
    ],
    sampleApproval: {
      approved: true,
      approvedAt: now,
      reviewedSeconds: 20,
      notes: 'Opening 20s pacing and chalk palette approved for full render.',
    },
    renders: [],
    publishingKit: null,
    generationLogs: [
      {
        id: 'log_seed_2',
        timestamp: now,
        stage: 'storyboard',
        model: 'starter-template',
        summary: 'Initialized 3-scene B1 Minimal Line Art starter project.',
        estimatedCostUsd: 0,
      },
    ],
  };

  saveProject(p1);
  saveProject(p2);
}

export function createNewProject(params: {
  title: string;
  config: StudioProject['config'];
  cloneFrom?: StudioProject | null;
}): StudioProject {
  const now = new Date().toISOString();
  const id = `proj_${crypto.randomBytes(5).toString('hex')}`;
  const existing = listProjects();
  const sameChannel = existing.filter(
    (p) => p.config.channelName.toLowerCase() === params.config.channelName.toLowerCase()
  );

  const isStyleFocused = (params.config.mediaDirectionMode || 'character-focused') === 'style-focused';
  const clonedCharacters =
    params.cloneFrom && !isStyleFocused
      ? params.cloneFrom.characters.filter((c) => c.isMainCharacter)
      : [];

  const project: StudioProject = {
    id,
    title: params.title.trim() || `Episode ${sameChannel.length + 1}`,
    episodeNumber: sameChannel.length + 1,
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    config: params.config,
    characters: clonedCharacters,
    props: [],
    script: null,
    scenes: [],
    sampleApproval: {
      approved: false,
      reviewedSeconds: params.config.sampleGateSeconds,
      notes: '',
    },
    renders: [],
    publishingKit: null,
    generationLogs: [],
  };

  return saveProject(project);
}

// ============================================================================
// Request-Scoped Per-User Storage (Supabase Postgres + Storage when active,
// local filesystem fallback when running offline without Supabase credentials)
// ============================================================================

function useRemoteSupabaseForRequest(): { enabled: boolean; userId: string | null } {
  const user = getCurrentAuthUser();
  if (isSupabaseBackendEnabled() && user?.id) {
    return { enabled: true, userId: user.id };
  }
  return { enabled: false, userId: null };
}

export async function listProjectsScoped(): Promise<StudioProject[]> {
  const { enabled, userId } = useRemoteSupabaseForRequest();
  if (enabled && userId) {
    return dbListProjectsForUser(userId);
  }
  return listProjects();
}

export async function getProjectScoped(projectId: string): Promise<StudioProject | null> {
  const { enabled, userId } = useRemoteSupabaseForRequest();
  if (enabled && userId) {
    return dbGetProjectForUser(userId, projectId);
  }
  return getProject(projectId);
}

export async function saveProjectScoped(project: StudioProject): Promise<StudioProject> {
  const { enabled, userId } = useRemoteSupabaseForRequest();
  if (enabled && userId) {
    const updated: StudioProject = {
      ...project,
      status: computeProjectStatus(project),
      updatedAt: new Date().toISOString(),
    };
    return dbSaveProjectForUser(userId, updated);
  }
  return saveProject(project);
}

export async function deleteProjectScoped(projectId: string): Promise<boolean> {
  const { enabled, userId } = useRemoteSupabaseForRequest();
  if (enabled && userId) {
    return dbDeleteProjectForUser(userId, projectId);
  }
  return deleteProject(projectId);
}

export async function saveProjectMediaScoped(
  projectId: string,
  folder: 'audio' | 'assets' | 'renders' | 'exports',
  filename: string,
  data: Buffer | string
): Promise<string> {
  if (!/^[a-zA-Z0-9._-]{3,120}$/.test(filename)) {
    throw new Error('Invalid media filename.');
  }
  const { enabled, userId } = useRemoteSupabaseForRequest();
  if (enabled && userId) {
    return dbUploadProjectMedia(userId, projectId, folder, filename, data);
  }
  return saveProjectMedia(projectId, folder, filename, data);
}

export async function createNewProjectScoped(params: {
  title: string;
  config: StudioProject['config'];
  cloneFrom?: StudioProject | null;
}): Promise<StudioProject> {
  const { enabled, userId } = useRemoteSupabaseForRequest();
  if (enabled && userId) {
    const now = new Date().toISOString();
    const id = `proj_${crypto.randomBytes(5).toString('hex')}`;
    const existing = await dbListProjectsForUser(userId);
    const sameChannel = existing.filter(
      (p) => p.config.channelName.toLowerCase() === params.config.channelName.toLowerCase()
    );

    const isStyleFocused = (params.config.mediaDirectionMode || 'character-focused') === 'style-focused';
    const clonedCharacters =
      params.cloneFrom && !isStyleFocused
        ? params.cloneFrom.characters.filter((c) => c.isMainCharacter)
        : [];

    const project: StudioProject = {
      id,
      title: params.title.trim() || `Episode ${sameChannel.length + 1}`,
      episodeNumber: sameChannel.length + 1,
      status: 'draft',
      createdAt: now,
      updatedAt: now,
      config: params.config,
      characters: clonedCharacters,
      props: [],
      script: null,
      scenes: [],
      sampleApproval: {
        approved: false,
        reviewedSeconds: params.config.sampleGateSeconds,
        notes: '',
      },
      renders: [],
      publishingKit: null,
      generationLogs: [],
    };
    return dbSaveProjectForUser(userId, project);
  }
  return createNewProject(params);
}


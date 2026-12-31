import type {
  CameraMotion,
  ProductionMode,
  ProjectConfig,
  SceneTransition,
  ShotFunction,
  StageMotionStyle,
  StoryScene,
} from './types.ts';
import { getProductionModeById } from './catalog.ts';

export interface KineticCaptionWord {
  text: string;
  startSec: number;
  endSec: number;
  isHighlight: boolean;
}

export interface KineticCaptionChunk {
  words: KineticCaptionWord[];
  startSec: number;
  endSec: number;
}

/**
 * Splits a scene's caption/narration into timed word-level chunks for YouTube Shorts
 * kinetic karaoke highlighting in both the live Preview Stage and server FFmpeg ASS renderer.
 */
export function buildKineticCaptionTimeline(
  scene: Pick<StoryScene, 'captionText' | 'narration' | 'highlightWord'>,
  durationSec: number,
  config: Pick<ProjectConfig, 'aspectRatio' | 'captionMode' | 'highlightKeywords'>
): KineticCaptionChunk[] {
  const rawSource = (scene.narration?.trim() || scene.captionText?.trim() || '').replace(/\s+/g, ' ');
  if (!rawSource || config.captionMode === 'off') return [];

  const textToAnimate =
    durationSec >= 5.0 && scene.narration && scene.narration.trim().split(/\s+/).length >= 6
      ? scene.narration.trim().replace(/\s+/g, ' ')
      : (scene.captionText?.trim() || scene.narration?.trim() || '').replace(/\s+/g, ' ');

  const rawWords = textToAnimate.split(' ').filter(Boolean);
  if (rawWords.length === 0) return [];

  const highlightLower = (scene.highlightWord || '').trim().toLowerCase();
  const safeDur = Math.max(1.2, durationSec);

  const weights = rawWords.map((w) => {
    const cleanLen = w.replace(/[^a-zA-Z0-9]/g, '').length;
    const base = Math.max(2.5, cleanLen);
    const pauseBoost = /[.!?]$/.test(w) ? 3.2 : /[,;:—-]$/.test(w) ? 1.6 : 0;
    return base + pauseBoost;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  const timedWords: KineticCaptionWord[] = [];
  let cursor = 0;
  for (let i = 0; i < rawWords.length; i++) {
    const wDur = (weights[i] / totalWeight) * safeDur;
    const stripped = rawWords[i].replace(/[^a-zA-Z0-9'-]/g, '').toLowerCase();
    const isHighlight = Boolean(
      config.highlightKeywords &&
        highlightLower &&
        (stripped === highlightLower || rawWords[i].toLowerCase().includes(highlightLower))
    );
    timedWords.push({
      text: rawWords[i],
      startSec: cursor,
      endSec: cursor + wDur,
      isHighlight,
    });
    cursor += wDur;
  }

  const maxWordsPerChunk =
    config.captionMode === 'single-line'
      ? config.aspectRatio === '9:16'
        ? 3
        : 5
      : config.aspectRatio === '9:16'
        ? 4
        : 7;

  const chunks: KineticCaptionChunk[] = [];
  let bucket: KineticCaptionWord[] = [];

  for (let i = 0; i < timedWords.length; i++) {
    const word = timedWords[i];
    bucket.push(word);
    const endsSentence = /[.!?]$/.test(word.text);
    const endsClause = /[,;:—]$/.test(word.text) && bucket.length >= Math.max(2, maxWordsPerChunk - 1);
    const reachedLimit = bucket.length >= maxWordsPerChunk;
    const isLast = i === timedWords.length - 1;

    if (endsSentence || endsClause || reachedLimit || isLast) {
      chunks.push({
        words: bucket,
        startSec: bucket[0].startSec,
        endSec: bucket[bucket.length - 1].endSec,
      });
      bucket = [];
    }
  }

  return chunks;
}

export interface CameraTransformFrame {
  scale: number;
  translateXPercent: number;
  translateYPercent: number;
  rotateDeg: number;
  subBeatIndex: number;
  subBeatCount: number;
  subBeatPulse: number; // 0..1 flash right at sub-beat change
  // Stage presentation layer telemetry (shared by PreviewStage and Renderer)
  stageStyle: StageMotionStyle;
  progress: number; // 0..1 across shot
  revealPercent: number; // 0..100 for progressive-reveal wipe
  splitDividerPercent: number; // 0..100 for split-comparison sweep
  parallaxOffsetX: number; // px-like % shift for foreground layered props
  parallaxOffsetY: number;
  diagramStepIndex: 0 | 1 | 2; // 0=start, 1=change, 2=end
}

/**
 * Computes continuous 60fps camera & stage presentation choreography tailored to the
 * shot's StageMotionStyle (sideways story scroll, layered 2.5D parallax, progressive
 * curtain reveal, split comparison, kinetic beat diagram, or standard cinematic motion)
 * and the project's ProductionMode.
 */
export function computeDynamicCameraTransform(params: {
  motion: CameraMotion;
  stageStyle?: StageMotionStyle;
  productionMode?: ProductionMode;
  sceneIndex?: number;
  elapsedSec: number;
  durationSec: number;
  beatPunchEnabled: boolean;
  sfxImpactShake: boolean;
  hasSfx: boolean;
}): CameraTransformFrame {
  const {
    motion,
    stageStyle = 'standard-cinematic',
    productionMode = 'animated-visual-essay',
    sceneIndex = 0,
    elapsedSec,
    durationSec,
    beatPunchEnabled,
    sfxImpactShake,
    hasSfx,
  } = params;

  const safeDur = Math.max(1.5, durationSec);
  const progress = Math.max(0, Math.min(1, elapsedSec / safeDur));
  const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
  const easeInOutSine = (x: number) => -(Math.cos(Math.PI * x) - 1) / 2;

  const diagramStepIndex: 0 | 1 | 2 = progress < 0.34 ? 0 : progress < 0.7 ? 1 : 2;
  const revealPercent =
    stageStyle === 'progressive-reveal'
      ? Math.min(100, easeOutCubic(Math.min(1, progress / 0.52)) * 100)
      : 100;
  const splitDividerPercent =
    stageStyle === 'split-comparison'
      ? progress < 0.32
        ? 18
        : progress < 0.56
          ? 18 + easeInOutSine((progress - 0.32) / 0.24) * 64
          : 50 + Math.sin(elapsedSec * 1.6) * 1.5
      : 50;

  // Mode energy multiplier: high-energy / comedy punch harder; mystery / storybook glide smoother
  const energyMult =
    productionMode === 'high-energy-explainer' || productionMode === 'character-comedy'
      ? 1.15
      : productionMode === 'mystery-documentary' || productionMode === 'moving-storybook'
        ? 0.85
        : 1.0;

  // Special Stage Style 1: Sideways Story Scroll (smooth panoramic travel across the artwork)
  if (stageStyle === 'lateral-story-scroll' && motion !== 'static') {
    const dir = sceneIndex % 2 === 0 ? 1 : -1;
    const glide = easeInOutSine(progress);
    const scale = 1.2 + 0.03 * Math.sin(progress * Math.PI);
    const tx = dir * (-7.4 + 14.8 * glide);
    const ty = Math.sin(elapsedSec * 0.85) * 0.55;
    const rot = dir * (-0.35 + 0.7 * glide);
    return {
      scale,
      translateXPercent: tx,
      translateYPercent: ty,
      rotateDeg: rot,
      subBeatIndex: progress > 0.5 ? 1 : 0,
      subBeatCount: 2,
      subBeatPulse: 0,
      stageStyle,
      progress,
      revealPercent: 100,
      splitDividerPercent: 50,
      parallaxOffsetX: tx * 1.55,
      parallaxOffsetY: ty * 1.4,
      diagramStepIndex,
    };
  }

  // Fallback multi-beat reframing only for long still scenes (>6.5s) when beatPunchEnabled is on
  const subBeatCount =
    beatPunchEnabled &&
    motion !== 'static' &&
    stageStyle !== 'progressive-reveal' &&
    safeDur > 6.5
      ? Math.min(6, Math.max(2, Math.round(safeDur / 4.5)))
      : 1;

  const subBeatDur = safeDur / subBeatCount;
  const subBeatIndex = Math.min(subBeatCount - 1, Math.floor(elapsedSec / subBeatDur));
  const localT = Math.max(0, Math.min(1, (elapsedSec - subBeatIndex * subBeatDur) / subBeatDur));
  const subBeatElapsed = elapsedSec - subBeatIndex * subBeatDur;
  const subBeatPulse =
    subBeatIndex > 0 && subBeatElapsed < 0.22 ? 1 - subBeatElapsed / 0.22 : 0;

  let scale = 1.0;
  let tx = 0;
  let ty = 0;
  let rot = 0;

  if (motion === 'static') {
    return {
      scale: 1,
      translateXPercent: 0,
      translateYPercent: 0,
      rotateDeg: 0,
      subBeatIndex: 0,
      subBeatCount: 1,
      subBeatPulse: 0,
      stageStyle,
      progress,
      revealPercent,
      splitDividerPercent,
      parallaxOffsetX: 0,
      parallaxOffsetY: 0,
      diagramStepIndex,
    };
  }

  const effectiveMotion: CameraMotion =
    subBeatCount === 1
      ? motion
      : (
          [
            motion,
            motion === 'pan-left' ? 'dolly-push' : 'pan-right',
            motion === 'zoom-out' ? 'drift-ken-burns' : 'zoom-out',
            'pan-left',
            'dolly-push',
            'drift-ken-burns',
          ] as CameraMotion[]
        )[subBeatIndex % 6];

  const t = subBeatCount === 1 ? progress : localT;

  switch (effectiveMotion) {
    case 'zoom-in':
      scale = 1.02 + 0.14 * energyMult * t;
      ty = -1.6 * t;
      break;
    case 'zoom-out':
      scale = 1.16 - 0.13 * energyMult * t;
      ty = -1.2 * (1 - t);
      break;
    case 'pan-left':
      scale = 1.13 + 0.03 * t;
      tx = (3.8 - 7.6 * t) * energyMult;
      break;
    case 'pan-right':
      scale = 1.13 + 0.03 * t;
      tx = (-3.8 + 7.6 * t) * energyMult;
      break;
    case 'drift-ken-burns':
      scale = 1.05 + 0.12 * energyMult * t;
      tx = (-2.4 + 4.8 * t) * energyMult;
      ty = 1.2 - 2.4 * t;
      rot = (-0.5 + 1.0 * t) * energyMult;
      break;
    case 'dolly-push':
      scale = 1.06 + 0.14 * energyMult * easeOutCubic(t);
      tx = (subBeatIndex % 2 === 0 ? 1.8 : -1.8) * (1 - t * 0.5);
      ty = -1.5 * t;
      rot = (subBeatIndex % 2 === 0 ? 0.8 : -0.8) * t;
      break;
    case 'handheld-breathe':
      scale = 1.06 + 0.04 * t + 0.015 * Math.sin(elapsedSec * 1.3);
      tx = Math.sin(elapsedSec * 0.85) * 1.5;
      ty = Math.cos(elapsedSec * 1.05) * 1.0;
      rot = Math.sin(elapsedSec * 0.65) * 0.65;
      break;
    case 'whip-zoom': {
      const punch = easeOutCubic(Math.min(1, subBeatElapsed / 0.42));
      scale = 1.0 + 0.15 * energyMult * punch + 0.05 * t;
      rot = (1 - punch) * 1.8;
      break;
    }
    case 'shake': {
      const decay = Math.exp(-subBeatElapsed * 2.2);
      scale = 1.07 + 0.06 * t;
      tx = Math.sin(elapsedSec * 28) * 1.6 * decay + Math.sin(elapsedSec * 1.1) * 0.5;
      ty = Math.cos(elapsedSec * 33) * 1.1 * decay + Math.cos(elapsedSec * 1.3) * 0.4;
      rot = Math.sin(elapsedSec * 22) * 0.9 * decay;
      break;
    }
  }

  // Layered Parallax extra depth drift
  if (stageStyle === 'layered-parallax') {
    scale = Math.max(scale, 1.08 + 0.06 * t);
    tx += Math.sin(progress * Math.PI) * (sceneIndex % 2 === 0 ? 1.8 : -1.8);
  }

  // Subtle organic breathing micro-motion so frames feel alive
  if (effectiveMotion !== 'handheld-breathe' && effectiveMotion !== 'shake') {
    tx += Math.sin(elapsedSec * 0.9) * 0.25;
    ty += Math.cos(elapsedSec * 0.75) * 0.2;
  }

  // SFX impact micro-shake in first 0.35s when enabled
  if (sfxImpactShake && hasSfx && elapsedSec < 0.38) {
    const impactDecay = Math.exp(-elapsedSec * 9);
    tx += Math.sin(elapsedSec * 42) * 1.1 * impactDecay;
    ty += Math.cos(elapsedSec * 38) * 0.8 * impactDecay;
    scale += 0.025 * impactDecay;
  }

  return {
    scale,
    translateXPercent: tx,
    translateYPercent: ty,
    rotateDeg: rot,
    subBeatIndex,
    subBeatCount,
    subBeatPulse,
    stageStyle,
    progress,
    revealPercent,
    splitDividerPercent,
    parallaxOffsetX: tx * 1.65 + Math.sin(elapsedSec * 1.4) * 2.2,
    parallaxOffsetY: ty * 1.45 + Math.cos(elapsedSec * 1.1) * 1.6,
    diagramStepIndex,
  };
}

/**
 * Deterministic fallback beat splitter that assigns distinct Shot Functions, Stage Motion
 * Styles, and fresh artwork slots to each split beat rather than recycling identical crops.
 */
export function splitLongScenesIntoBeats(
  scenes: StoryScene[],
  thresholdSec = 7.5,
  productionMode: ProductionMode = 'animated-visual-essay'
): { scenes: StoryScene[]; splitCount: number } {
  const modePreset = getProductionModeById(productionMode);
  const motionCycle: CameraMotion[] = [
    'dolly-push',
    'pan-right',
    'drift-ken-burns',
    'zoom-out',
    'handheld-breathe',
    'pan-left',
    'whip-zoom',
  ];
  const shotFunctionCycle: ShotFunction[] = [
    'establishing',
    'detail-insert',
    'action',
    'reaction',
    'process-diagram',
    'scale-reveal',
  ];
  const transitionCycle: SceneTransition[] = ['cut', 'whip-pan', 'cut', 'zoom-burst', 'fade'];

  const output: StoryScene[] = [];
  let splitCount = 0;

  for (const scene of scenes) {
    const effDur = scene.audioDurationSec ?? scene.durationSec;
    const words = (scene.narration || '').trim().split(/\s+/).filter(Boolean);

    if (effDur <= thresholdSec || words.length < 10) {
      output.push(scene);
      continue;
    }

    const desiredParts = Math.min(5, Math.max(2, Math.round(effDur / 4.4)));

    const sentences = (scene.narration || '')
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    let chunks: string[] = [];
    if (sentences.length >= desiredParts) {
      const perBucket = Math.ceil(sentences.length / desiredParts);
      for (let i = 0; i < sentences.length; i += perBucket) {
        chunks.push(sentences.slice(i, i + perBucket).join(' '));
      }
    } else {
      const wordsPerPart = Math.ceil(words.length / desiredParts);
      for (let i = 0; i < words.length; i += wordsPerPart) {
        chunks.push(words.slice(i, i + wordsPerPart).join(' '));
      }
    }

    chunks = chunks.filter((c) => c.trim().length > 0);
    if (chunks.length < 2) {
      output.push(scene);
      continue;
    }

    splitCount++;
    const totalChars = chunks.reduce((acc, c) => acc + c.length, 0) || 1;

    chunks.forEach((chunkText, partIdx) => {
      const partDur = Math.max(
        2.5,
        Number(((chunkText.length / totalChars) * effDur).toFixed(1))
      );
      const shortCaption =
        chunkText.length > 68 ? chunkText.slice(0, 65).trimEnd() + '…' : chunkText;
      const partMotion =
        partIdx === 0
          ? scene.cameraMotion === 'static'
            ? 'zoom-in'
            : scene.cameraMotion
          : motionCycle[(scene.index + partIdx) % motionCycle.length];

      const partFunction: ShotFunction =
        partIdx === 0
          ? scene.shotFunction || 'establishing'
          : shotFunctionCycle[(partIdx + scene.index) % shotFunctionCycle.length];

      const partStageStyle: StageMotionStyle =
        partIdx === 0
          ? scene.stageStyle || modePreset.preferredStageStyles[0]
          : modePreset.preferredStageStyles[
              (scene.index + partIdx) % modePreset.preferredStageStyles.length
            ];

      const angleFocus =
        partFunction === 'detail-insert'
          ? 'Tight close-up detail insert focusing on the key prop, clue, or mechanism mentioned in this beat.'
          : partFunction === 'reaction'
            ? 'Expressive character reaction medium close-up responding to this story beat.'
            : partFunction === 'scale-reveal'
              ? 'Dramatic wider scale-reveal composition showing the escalating consequence.'
              : partFunction === 'process-diagram'
                ? 'Clear visual cause-and-effect staging illustrating the mechanism in this beat.'
                : 'Dynamic new camera angle advancing the physical action of this beat.';

      output.push({
        ...scene,
        id:
          partIdx === 0
            ? scene.id
            : `${scene.id}_b${partIdx + 1}_${Date.now().toString(36).slice(-3)}`,
        sequenceTitle: scene.sequenceTitle || scene.title,
        title: partIdx === 0 ? `${scene.title} (Beat 1)` : `${scene.title} — ${partFunction.replace('-', ' ')}`,
        narration: chunkText,
        captionText: shortCaption,
        durationSec: partDur,
        shotFunction: partFunction,
        stageStyle: partStageStyle,
        visualDescription:
          partIdx === 0
            ? scene.visualDescription
            : `${angleFocus} Visual beat for: "${chunkText.slice(0, 120)}"`,
        imagePrompt:
          partIdx === 0
            ? scene.imagePrompt
            : `${scene.imagePrompt || scene.visualDescription}. NEW VISUAL ANGLE (${partFunction.toUpperCase()}): ${angleFocus} Specifically illustrating: "${chunkText.slice(0, 120)}"`,
        // Keep Beat 1's rendered image, clear Beats 2..N so they render fresh distinct visuals instead of duplicate crops!
        customImageUrl: partIdx === 0 ? scene.customImageUrl : undefined,
        imageSource: partIdx === 0 ? scene.imageSource : 'svg',
        videoUrl: partIdx === 0 ? scene.videoUrl : undefined,
        audioUrl: undefined,
        audioDurationSec: undefined,
        cameraMotion: partMotion,
        transition:
          partIdx === 0
            ? scene.transition
            : transitionCycle[(scene.index + partIdx) % transitionCycle.length],
        sfxCue: partIdx === 0 ? scene.sfxCue : partIdx % 2 === 1 ? 'whoosh' : 'pop',
      });
    });
  }

  return {
    scenes: output.map((s, idx) => ({ ...s, index: idx + 1 })),
    splitCount,
  };
}

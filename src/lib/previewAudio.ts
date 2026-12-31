import type { MusicMood } from '../shared/types.ts';
import { getMusicMoodAudioUrl } from '../shared/catalog.ts';

/**
 * Real HTML5 Audio looping BGM engine for Interactive Preview & Track Auditioning.
 * Loads studio-crafted loopable WAV beds from /assets/bgm/*.wav so background music
 * plays reliably beneath narration with live volume ducking & mute controls.
 */
export class PreviewMusicEngine {
  private audioEl: HTMLAudioElement | null = null;
  private currentUrl: string | null = null;

  public start(mood: MusicMood, volume: number, muted: boolean): void {
    const url = getMusicMoodAudioUrl(mood);
    if (!url || volume <= 0.005) {
      this.stop();
      return;
    }

    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.loop = true;
      this.audioEl.preload = 'auto';
    }

    if (this.currentUrl !== url) {
      this.audioEl.src = url;
      this.currentUrl = url;
      this.audioEl.currentTime = 0;
    }

    this.audioEl.muted = muted;
    this.audioEl.volume = Math.max(0, Math.min(1, volume * 0.9));
    void this.audioEl.play().catch(() => {});
  }

  public setVolume(volume: number, muted: boolean): void {
    if (!this.audioEl) return;
    this.audioEl.muted = muted;
    this.audioEl.volume = Math.max(0, Math.min(1, volume * 0.9));
  }

  public stop(): void {
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.currentTime = 0;
      } catch {
        // ignore
      }
    }
  }
}

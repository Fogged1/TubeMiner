import { useEffect, useRef } from 'react';
import type { VfxOverlayStyle } from '../shared/types.ts';

interface VfxCanvasOverlayProps {
  effect: Exclude<VfxOverlayStyle, 'auto'>;
  intensity: number; // 0..1
  playing: boolean;
  accentColor: string;
  elapsedSec: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  phase: number;
}

export function VfxCanvasOverlay({
  effect,
  intensity,
  playing,
  accentColor,
  elapsedSec,
}: VfxCanvasOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);

  // Initialize deterministic particle pool whenever effect changes
  useEffect(() => {
    const count =
      effect === 'rain-streaks'
        ? 55
        : effect === 'sparks-embers'
          ? 34
          : effect === 'dust-motes'
            ? 30
            : 0;

    const list: Particle[] = [];
    for (let i = 0; i < count; i++) {
      const seed = (i + 1) * 9301 + 49297;
      const rand = (offset: number) => (((seed * (offset + 17)) % 233280) / 233280);
      list.push({
        x: rand(1),
        y: rand(2),
        vx:
          effect === 'rain-streaks'
            ? -0.06 - rand(3) * 0.04
            : effect === 'sparks-embers'
              ? (rand(3) - 0.5) * 0.05
              : (rand(3) - 0.5) * 0.025,
        vy:
          effect === 'rain-streaks'
            ? 0.65 + rand(4) * 0.45
            : effect === 'sparks-embers'
              ? -0.09 - rand(4) * 0.14
              : -0.015 - rand(4) * 0.025,
        r:
          effect === 'rain-streaks'
            ? 12 + rand(5) * 16
            : effect === 'sparks-embers'
              ? 1.2 + rand(5) * 2.4
              : 1.5 + rand(5) * 3.6,
        alpha: 0.25 + rand(6) * 0.65,
        phase: rand(7) * Math.PI * 2,
      });
    }
    particlesRef.current = list;
  }, [effect]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || effect === 'none') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const w = Math.max(160, Math.round(rect.width));
    const h = Math.max(160, Math.round(rect.height));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    ctx.clearRect(0, 0, w, h);
    const power = Math.max(0.1, Math.min(1, intensity));
    const t = elapsedSec;

    if (effect === 'dust-motes') {
      // Soft glowing atmospheric bokeh motes
      for (const p of particlesRef.current) {
        const px = (((p.x + p.vx * t + Math.sin(t * 0.7 + p.phase) * 0.015) % 1) + 1) % 1;
        const py = (((p.y + p.vy * t) % 1) + 1) % 1;
        const twinkle = 0.55 + 0.45 * Math.sin(t * 2.1 + p.phase);
        ctx.beginPath();
        ctx.arc(px * w, py * h, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 248, 232, ${(p.alpha * twinkle * power * 0.55).toFixed(3)})`;
        ctx.fill();
      }
      // Gentle cinematic vignette
      const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.28, w / 2, h / 2, w * 0.75);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${(0.32 * power).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (effect === 'sparks-embers') {
      for (const p of particlesRef.current) {
        const px = (((p.x + p.vx * t + Math.sin(t * 2.4 + p.phase) * 0.025) % 1) + 1) % 1;
        const py = (((p.y + p.vy * t) % 1) + 1) % 1;
        const flicker = 0.5 + 0.5 * Math.sin(t * 6 + p.phase);
        ctx.beginPath();
        ctx.arc(px * w, py * h, p.r, 0, Math.PI * 2);
        ctx.fillStyle = accentColor || '#F58216';
        ctx.globalAlpha = p.alpha * flicker * power * 0.85;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.72);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(12,6,2,${(0.38 * power).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (effect === 'rain-streaks') {
      ctx.strokeStyle = `rgba(215, 230, 255, ${(0.36 * power).toFixed(3)})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (const p of particlesRef.current) {
        const px = (((p.x + p.vx * t) % 1) + 1) % 1;
        const py = (((p.y + p.vy * t) % 1) + 1) % 1;
        const x1 = px * w;
        const y1 = py * h;
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 - p.r * 0.18, y1 + p.r);
      }
      ctx.stroke();
      const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.72);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(5,8,16,${(0.45 * power).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (effect === 'crt-scanlines') {
      const scanAlpha = 0.22 * power;
      ctx.fillStyle = `rgba(0, 0, 0, ${scanAlpha.toFixed(3)})`;
      for (let y = 0; y < h; y += 4) {
        ctx.fillRect(0, y, w, 1.5);
      }
      // Subtle moving CRT refresh band
      const bandY = ((t * 55) % (h + 60)) - 30;
      const bandGrad = ctx.createLinearGradient(0, bandY - 24, 0, bandY + 24);
      bandGrad.addColorStop(0, 'rgba(255,255,255,0)');
      bandGrad.addColorStop(0.5, `rgba(255,255,255,${(0.06 * power).toFixed(3)})`);
      bandGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = bandGrad;
      ctx.fillRect(0, bandY - 24, w, 48);
    } else if (effect === 'film-grain') {
      // Subtle animated speckles + cinematic frame vignette
      const grainDots = Math.round(95 * power);
      const tick = playing ? Math.floor(t * 24) : 1;
      for (let i = 0; i < grainDots; i++) {
        const s = (i + 1) * 2654435761 + tick * 1597334677;
        const gx = ((s >>> 8) % 1000) / 1000;
        const gy = ((s >>> 16) % 1000) / 1000;
        const bright = (s & 1) === 1;
        ctx.fillStyle = bright
          ? `rgba(255,255,255,${(0.08 * power).toFixed(3)})`
          : `rgba(0,0,0,${(0.11 * power).toFixed(3)})`;
        ctx.fillRect(gx * w, gy * h, 1.5, 1.5);
      }
      const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.78);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${(0.32 * power).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (effect === 'vignette-pulse') {
      const pulse = 0.75 + 0.25 * Math.sin(t * 3.1);
      const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.22, w / 2, h / 2, w * 0.68);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${(0.55 * power * pulse).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (effect === 'comic-speedlines') {
      const cx = w / 2;
      const cy = h / 2;
      const maxR = Math.hypot(cx, cy);
      const jitterStep = playing ? Math.floor(t * 14) : 0;
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.28 * power).toFixed(3)})`;
      for (let i = 0; i < 32; i++) {
        const ang = (i / 32) * Math.PI * 2 + (jitterStep % 3) * 0.03;
        const inner = maxR * (0.68 + ((i + jitterStep) % 3) * 0.05);
        ctx.lineWidth = i % 2 === 0 ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
        ctx.lineTo(cx + Math.cos(ang) * maxR * 1.08, cy + Math.sin(ang) * maxR * 1.08);
        ctx.stroke();
      }
    }
  }, [effect, intensity, playing, accentColor, elapsedSec]);

  if (effect === 'none') return null;

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none z-10"
      aria-hidden="true"
    />
  );
}

import React, { useEffect, useRef } from 'react';

interface Streak {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

interface DistantLight {
  xFrac: number;
  w: number;
  alpha: number;
}

const DISTANT_LIGHTS: DistantLight[] = [
  { xFrac: 0.44, w: 3, alpha: 0.42 },
  { xFrac: 0.452, w: 2, alpha: 0.28 },
  { xFrac: 0.463, w: 4, alpha: 0.55 },
  { xFrac: 0.478, w: 2, alpha: 0.32 },
  { xFrac: 0.489, w: 3, alpha: 0.48 },
  { xFrac: 0.502, w: 2, alpha: 0.62 },
  { xFrac: 0.514, w: 4, alpha: 0.36 },
  { xFrac: 0.526, w: 2, alpha: 0.52 },
  { xFrac: 0.539, w: 3, alpha: 0.30 },
  { xFrac: 0.553, w: 2, alpha: 0.44 },
];

/**
 * Ribbon ambient ground canvas: slow falling acoustic lines and a low
 * amber horizon row. No stars, no moons. Pauses off-screen and stays still
 * under `prefers-reduced-motion: reduce`.
 */
export const AmbientCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId: number | null = null;
    let visible = true;
    let width = 0;
    let height = 0;
    let streaks: Streak[] = [];

    const readColors = () => {
      const s = getComputedStyle(document.documentElement);
      return {
        streak: s.getPropertyValue('--color-streak').trim(),
        accent: s.getPropertyValue('--color-accent').trim(),
        horizon: s.getPropertyValue('--color-horizon').trim(),
        paper: s.getPropertyValue('--color-paper').trim(),
      };
    };

    const seedStreaks = (w: number, h: number) => {
      const count = Math.min(44, Math.max(18, Math.floor(w / 32)));
      streaks = Array.from({ length: count }, (_, idx) => {
        const seed = (idx * 73856093) % 1000;
        const frac = seed / 1000;
        return {
          x: ((idx * 0.6180339) % 1) * w,
          y: frac * h,
          len: 28 + (idx % 5) * 14,
          speed: 0.28 + (idx % 4) * 0.14,
          alpha: 0.045 + (idx % 3) * 0.025,
        };
      });
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seedStreaks(width, height);
    };

    const drawFrame = (advance: boolean) => {
      const { streak, accent, horizon, paper } = readColors();
      ctx.clearRect(0, 0, width, height);

      // Soft dusk horizon band feathered smoothly into the ground
      const horizonY = Math.round(height * 0.91);
      const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
      skyGrad.addColorStop(0, paper);
      skyGrad.addColorStop(0.75, horizon);
      skyGrad.addColorStop(0.92, horizon);
      skyGrad.addColorStop(1, paper);
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle low horizon glow line near bottom edge
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = accent;
      ctx.fillRect(width * 0.42, horizonY, width * 0.16, 1);

      // Subtle low horizon points
      for (const light of DISTANT_LIGHTS) {
        ctx.globalAlpha = light.alpha * 0.55;
        ctx.fillStyle = accent;
        ctx.fillRect(Math.round(width * light.xFrac), horizonY - 2, light.w, 2);
      }

      // Fine slow acoustic light streaks
      ctx.strokeStyle = streak;
      ctx.lineWidth = 1;
      for (const st of streaks) {
        if (advance) {
          st.y += st.speed;
          st.x += st.speed * 0.12;
          if (st.y - st.len > horizonY) {
            st.y = -st.len;
            st.x = ((st.x + width * 0.37) % width);
          }
        }
        ctx.globalAlpha = st.alpha;
        ctx.beginPath();
        ctx.moveTo(st.x, st.y);
        ctx.lineTo(st.x - st.len * 0.12, st.y - st.len);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };

    const loop = () => {
      if (!visible) {
        rafId = null;
        return;
      }
      drawFrame(true);
      rafId = requestAnimationFrame(loop);
    };

    resize();
    drawFrame(false);

    if (!prefersReduced) {
      rafId = requestAnimationFrame(loop);
    }

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver((entries) => {
            visible = Boolean(entries[0]?.isIntersecting);
            if (visible && !prefersReduced && rafId === null) {
              rafId = requestAnimationFrame(loop);
            }
          })
        : null;
    observer?.observe(canvas);

    // Repaint immediately when theme flips between light and dark
    const themeObserver = new MutationObserver(() => {
      if (prefersReduced || !visible) drawFrame(false);
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      observer?.disconnect();
      themeObserver.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  return <canvas ref={canvasRef} className="ambient-canvas" aria-hidden="true" />;
};

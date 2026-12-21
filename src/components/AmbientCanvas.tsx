import React, { useEffect, useRef } from 'react';

/**
 * Clean ambient audio visualizer background with soft Gaussian blur applied via CSS.
 * Replaces the rain streaks and horizon dots with calm, slow-breathing harmonic bars
 * tinted with the active theme accent (amber in dark, teal in light).
 * Pauses off-screen and stays static under `prefers-reduced-motion: reduce`.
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
    let phase = 0.6;

    const readColors = () => {
      const s = getComputedStyle(document.documentElement);
      return {
        accent: s.getPropertyValue('--color-accent').trim(),
        horizon: s.getPropertyValue('--color-horizon').trim(),
      };
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (advance: boolean) => {
      const { accent, horizon } = readColors();
      ctx.clearRect(0, 0, width, height);

      if (advance) {
        phase += 0.012;
      }

      const barCount = 34;
      const centerY = height * 0.56;
      const maxBarH = height * 0.52;
      const gap = width / (barCount + 2);
      const barW = Math.max(10, gap * 0.58);

      // Soft central ambient glow wash
      const glow = ctx.createRadialGradient(
        width * 0.52,
        centerY,
        0,
        width * 0.52,
        centerY,
        Math.max(width, height) * 0.52
      );
      glow.addColorStop(0, horizon);
      glow.addColorStop(1, 'transparent');
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // Smooth harmonic vertical visualizer bars
      ctx.fillStyle = accent;
      for (let i = 0; i < barCount; i++) {
        const norm = i / (barCount - 1);
        const envelope = Math.sin(norm * Math.PI); // taper gracefully at edges
        const waveA = 0.5 + 0.5 * Math.sin(norm * 6.2 + phase * 1.1);
        const waveB = 0.5 + 0.5 * Math.cos(norm * 10.5 - phase * 0.75);
        const energy = 0.16 + 0.84 * envelope * (0.62 * waveA + 0.38 * waveB);

        const h = Math.max(18, energy * maxBarH);
        const x = gap * (i + 1.5) - barW / 2;
        const y = centerY - h / 2;

        ctx.globalAlpha = 0.09 + 0.16 * envelope * waveA;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, h, barW / 2);
        ctx.fill();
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

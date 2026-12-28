import React, { useEffect, useState } from 'react';

const HOLD_MS = 1550;
const EXIT_MS = 450;

export const BootLoader: React.FC = () => {
  const [phase, setPhase] = useState<'loading' | 'exiting' | 'done'>('loading');
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

    if (reduced) {
      setProgress(100);
      const t = window.setTimeout(() => setPhase('done'), 180);
      return () => window.clearTimeout(t);
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / HOLD_MS);
      // Smooth cubic ease-out that settles right before the exit veil lifts
      const eased = 1 - Math.pow(1 - t, 3);
      setProgress(Math.round(eased * 100));
      if (t < 1) {
        raf = window.requestAnimationFrame(tick);
      }
    };
    raf = window.requestAnimationFrame(tick);

    const exitTimer = window.setTimeout(() => {
      setPhase('exiting');
      document.body.style.overflow = previousOverflow;
    }, HOLD_MS);

    const doneTimer = window.setTimeout(() => {
      setPhase('done');
    }, HOLD_MS + EXIT_MS);

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  if (phase === 'done') return null;

  return (
    <div
      className={`boot-loader${phase === 'exiting' ? ' is-exiting' : ''}`}
      role="status"
      aria-live="polite"
      aria-label="Loading HushMux"
    >
      <div className="boot-loader-grain" aria-hidden="true" />
      <div className="boot-loader-glow" aria-hidden="true" />

      <div className="boot-loader-core">
        <div className="boot-loader-mark-wrap">
          <span className="boot-loader-mark" aria-hidden="true" />
        </div>

        <div className="boot-loader-track" aria-hidden="true">
          <span
            className="boot-loader-fill"
            style={{ transform: `scaleX(${progress / 100})` }}
          />
        </div>

        <div className="boot-loader-meta">
          <span className="boot-loader-label">
            {progress < 100 ? 'Local audio studio' : 'Ready'}
          </span>
          <span className="boot-loader-pct num">{String(progress).padStart(2, '0')}%</span>
        </div>
      </div>
    </div>
  );
};

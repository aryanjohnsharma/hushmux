import React, { useEffect, useState } from 'react';
import { uiSound } from '../engines/uiSounds';

const HOLD_MS = 1480;
const EXIT_MS = 520;
const LOCK_SOUND_MS = 460;

export const BootLoader: React.FC = () => {
  const [phase, setPhase] = useState<'active' | 'exiting' | 'done'>('active');

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

    if (reduced) {
      const t = window.setTimeout(() => setPhase('done'), 200);
      return () => window.clearTimeout(t);
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Plays the wood studio lock-in cue if Web Audio is allowed/unlocked.
    const soundTimer = window.setTimeout(() => {
      uiSound.lockIn();
    }, LOCK_SOUND_MS);

    const exitTimer = window.setTimeout(() => {
      setPhase('exiting');
      document.body.style.overflow = previousOverflow;
    }, HOLD_MS);

    const doneTimer = window.setTimeout(() => {
      setPhase('done');
    }, HOLD_MS + EXIT_MS);

    return () => {
      window.clearTimeout(soundTimer);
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
      aria-label="HushMux"
    >
      <div className="boot-loader-grain" aria-hidden="true" />
      <div className="boot-loader-scan" aria-hidden="true" />

      <div className="boot-logo-stage" aria-hidden="true">
        <span className="boot-logo-layer boot-logo-layer--r" />
        <span className="boot-logo-layer boot-logo-layer--b" />
        <span className="boot-logo-layer boot-logo-layer--slice-a" />
        <span className="boot-logo-layer boot-logo-layer--slice-b" />
        <span className="boot-logo-layer boot-logo-layer--main" />
      </div>
    </div>
  );
};

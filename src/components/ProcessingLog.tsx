import React from 'react';
import type { ProcessingProgress, ProcessingStage } from '../types/media';

interface ProcessingLogProps {
  progress: ProcessingProgress;
}

const ORDERED_STAGES: { id: ProcessingStage; label: string }[] = [
  { id: 'extracting', label: 'Reading audio' },
  { id: 'loading-model', label: 'Loading cleaner' },
  { id: 'denoising', label: 'Removing noise' },
  { id: 'polishing', label: 'Polishing voice' },
  { id: 'exporting', label: 'Saving file' },
];

export const ProcessingLog: React.FC<ProcessingLogProps> = ({ progress }) => {
  const activeIdx =
    progress.stage === 'done'
      ? ORDERED_STAGES.length
      : ORDERED_STAGES.findIndex((s) => s.id === progress.stage);

  const overallPercent = (() => {
    if (progress.stage === 'done') return 100;
    if (activeIdx < 0) return 0;
    const weights = [0.15, 0.2, 0.45, 0.08, 0.12];
    let done = 0;
    for (let i = 0; i < activeIdx; i++) done += weights[i];
    done += weights[activeIdx] * progress.progress;
    return Math.round(Math.max(0, Math.min(1, done)) * 100);
  })();

  const elapsedSec = (progress.elapsedMs / 1000).toFixed(1);

  return (
    <section className="stage-panel" aria-live="polite" aria-label="Processing progress">
      <div className="stage-top">
        <div className="stage-heading">
          <span className="stage-title">{progress.message}</span>
          {progress.detail && <span className="stage-detail num">{progress.detail}</span>}
        </div>
        <div className="stage-right">
          {progress.activeProvider && (
            <span className="stage-provider">
              {progress.activeProvider === 'webgpu' ? 'WebGPU' : 'WASM'}
            </span>
          )}
          <span className="stage-percent num">{overallPercent}%</span>
          <span className="stage-time num">{elapsedSec} s</span>
        </div>
      </div>

      <div
        className="meter"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={overallPercent}
      >
        <span style={{ transform: `scaleX(${overallPercent / 100})` }} />
      </div>

      <ol className="stage-list">
        {ORDERED_STAGES.map((stage, idx) => {
          const state =
            idx < activeIdx ? 'done' : idx === activeIdx ? 'active' : 'pending';
          return (
            <li key={stage.id} className={`stage-item is-${state}`}>
              <span className="stage-step-num num">{idx + 1}</span>
              <span className="stage-step-label">{stage.label}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
};

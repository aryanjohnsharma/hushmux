import React from 'react';
import { Play, Square } from 'lucide-react';
import { uiSound } from '../engines/uiSounds';
import type { PolishPreset } from '../types/media';

interface ControlsBarProps {
  strength: number;
  onStrengthChange: (val: number) => void;
  polishPreset: PolishPreset;
  onPolishPresetChange: (preset: PolishPreset) => void;
  isProcessing: boolean;
  canProcess: boolean;
  hasResult: boolean;
  onProcess: () => void;
  onCancel: () => void;
}

const POLISH_OPTIONS: { id: PolishPreset; label: string; detail: string }[] = [
  { id: 'off', label: 'Off', detail: 'Just removes background noise. Keeps your original tone and volume.' },
  { id: 'podcast-16', label: 'Podcast', detail: 'Cuts low rumble, warms your voice, and evens out loudness for listening.' },
  { id: 'reels-14', label: 'Reels / Shorts', detail: 'Adds clarity and boosts volume so your voice stands out on social feeds.' },
];

export const ControlsBar: React.FC<ControlsBarProps> = ({
  strength,
  onStrengthChange,
  polishPreset,
  onPolishPresetChange,
  isProcessing,
  canProcess,
  hasResult,
  onProcess,
  onCancel,
}) => {
  const activePolish = POLISH_OPTIONS.find((p) => p.id === polishPreset) ?? POLISH_OPTIONS[0];
  const strengthFeel =
    strength < 25 ? 'Light touch' : strength < 65 ? 'Balanced' : strength < 90 ? 'Strong' : 'Maximum';

  return (
    <>
      <div className="panel-group">
        <div className="panel-header">
          <label htmlFor="strength-slider" className="panel-label">
            How much noise to remove
          </label>
          <output htmlFor="strength-slider" className="panel-value num">
            {strength}%
          </output>
        </div>
        <input
          id="strength-slider"
          type="range"
          min={0}
          max={100}
          step={1}
          value={strength}
          disabled={isProcessing}
          className="range-input"
          style={{ '--fader-pct': `${strength}%` } as React.CSSProperties}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (next !== strength) uiSound.tick();
            onStrengthChange(next);
          }}
          onKeyUp={(e) => {
            if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') {
              uiSound.tick();
            }
          }}
        />
        <div className="range-ends" aria-hidden="true">
          <span>Keep original</span>
          <span>{strengthFeel}</span>
          <span>Remove max</span>
        </div>
      </div>

      <div className="panel-group">
        <div className="panel-header">
          <span className="panel-label">Voice polish</span>
          <span className="panel-meta">
            {polishPreset === 'off' ? 'Natural' : polishPreset === 'podcast-16' ? 'Podcast volume' : 'Social volume'}
          </span>
        </div>
        <div className="segmented" role="radiogroup" aria-label="Voice polish preset">
          {POLISH_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={polishPreset === opt.id}
              className={`seg-btn${polishPreset === opt.id ? ' is-selected' : ''}`}
              disabled={isProcessing}
              onClick={() => {
                if (polishPreset !== opt.id) uiSound.select();
                onPolishPresetChange(opt.id);
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <p className="panel-hint">{activePolish.detail}</p>
      </div>

      <div className="panel-action">
        {isProcessing ? (
          <button type="button" className="btn btn--secondary btn--full" onClick={onCancel}>
            <Square size={14} strokeWidth={1.8} aria-hidden="true" />
            Stop processing
          </button>
        ) : (
          <button
            type="button"
            className="btn btn--primary btn--full"
            disabled={!canProcess}
            onClick={onProcess}
          >
            <Play size={15} strokeWidth={1.8} aria-hidden="true" />
            {hasResult ? 'Re-process audio' : 'Clean audio'}
          </button>
        )}
      </div>
    </>
  );
};

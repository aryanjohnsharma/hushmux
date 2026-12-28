import React from 'react';
import { Cpu, HardDrive, TriangleAlert } from 'lucide-react';
import { MODEL_SPECS, PRO_MODELS } from '../engines/engineRegistry';
import { uiSound } from '../engines/uiSounds';
import type { CacheStatus, ModelId, WebGpuInfo } from '../types/media';

interface ModelSelectorProps {
  selectedModelId: ModelId;
  onSelectModel: (id: ModelId) => void;
  webGpu: WebGpuInfo;
  cacheStatuses: Record<ModelId, CacheStatus>;
  allowWasmFallbackForPro: boolean;
  onToggleWasmFallback: (allow: boolean) => void;
  disabled?: boolean;
}

export const ModelSelector: React.FC<ModelSelectorProps> = ({
  selectedModelId,
  onSelectModel,
  webGpu,
  cacheStatuses,
  allowWasmFallbackForPro,
  onToggleWasmFallback,
  disabled = false,
}) => {
  const isProSelected = selectedModelId !== 'deepfilternet3';
  const selectedSpec = MODEL_SPECS[selectedModelId];
  const selectedCache = cacheStatuses[selectedModelId];

  const handleTierSwitch = (tier: 'standard' | 'pro') => {
    if (disabled) return;
    if (tier === 'standard') {
      if (isProSelected) uiSound.toggle(false);
      onSelectModel('deepfilternet3');
    } else if (selectedModelId === 'deepfilternet3') {
      uiSound.toggle(true);
      onSelectModel('mossformer2');
    }
  };

  return (
    <div className="panel-group">
      <div className="panel-header">
        <span className="panel-label">Cleaning mode</span>
        <span className="panel-meta">
          {selectedCache.cached ? 'Ready on device' : selectedSpec.downloadLabel}
        </span>
      </div>

      <div className="segmented" role="radiogroup" aria-label="Cleaning mode">
        <button
          type="button"
          role="radio"
          aria-checked={!isProSelected}
          className={`seg-btn${!isProSelected ? ' is-selected' : ''}`}
          disabled={disabled}
          onClick={() => handleTierSwitch('standard')}
        >
          Standard
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={isProSelected}
          className={`seg-btn${isProSelected ? ' is-selected' : ''}`}
          disabled={disabled}
          onClick={() => handleTierSwitch('pro')}
        >
          Pro quality
        </button>
      </div>

      {!isProSelected ? (
        <div className="model-detail">
          <div className="model-name-row">
            <h3>{MODEL_SPECS.deepfilternet3.name}</h3>
            <span className="num model-rate">Best default</span>
          </div>
          <p className="model-desc">{MODEL_SPECS.deepfilternet3.description}</p>
          <dl className="model-specs">
            <div>
              <dt>Speed</dt>
              <dd>{MODEL_SPECS.deepfilternet3.speedLabel}</dd>
            </div>
            <div>
              <dt>Best for</dt>
              <dd>{MODEL_SPECS.deepfilternet3.deviceLabel}</dd>
            </div>
            <div>
              <dt>Download</dt>
              <dd className="num">
                {cacheStatuses.deepfilternet3.cached ? 'Saved' : '22 MB once'}
              </dd>
            </div>
          </dl>
        </div>
      ) : (
        <div className="model-detail">
          <div className="pro-options" role="radiogroup" aria-label="Pro quality option">
            {PRO_MODELS.map((model) => {
              const active = selectedModelId === model.id;
              const cached = cacheStatuses[model.id].cached;
              return (
                <button
                  key={model.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`pro-option${active ? ' is-selected' : ''}`}
                  disabled={disabled}
                  onClick={() => {
                    if (!active) uiSound.select();
                    onSelectModel(model.id);
                  }}
                >
                  <div className="pro-option-top">
                    <span className="pro-option-title">{model.name}</span>
                    <span className="pro-option-size num">{model.downloadLabel}</span>
                  </div>
                  <div className="pro-option-sub">
                    <span>
                      {model.sampleRate === 48000
                        ? 'Full natural sound'
                        : 'Voice focused'}
                    </span>
                    <span>{cached ? 'Saved on device' : 'Downloads once'}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <p className="model-desc">{selectedSpec.description}</p>

          <div className={`hardware-note${!webGpu.supported || webGpu.isMobile ? ' is-warn' : ''}`}>
            <div className="hardware-note-head">
              {!webGpu.supported || webGpu.isMobile ? (
                <TriangleAlert size={15} strokeWidth={1.6} aria-hidden="true" />
              ) : (
                <Cpu size={15} strokeWidth={1.6} aria-hidden="true" />
              )}
              <span>
                {webGpu.supported && !webGpu.isMobile
                  ? `Fast GPU boost ready (${webGpu.adapterName ?? 'Graphics card'})`
                  : webGpu.isMobile
                    ? 'Phone or tablet detected'
                    : 'Fast GPU boost unavailable'}
              </span>
            </div>

            {(!webGpu.supported || webGpu.isMobile) && (
              <div className="hardware-note-body">
                <p>
                  {webGpu.isMobile
                    ? 'Pro quality is a larger download (57 to 94 MB) and can feel slow on mobile. Standard mode is recommended here.'
                    : 'Your browser cannot use graphics acceleration, so Pro quality will run more slowly. You can still try it or switch back to Standard.'}
                </p>
                <div className="hardware-note-actions">
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={allowWasmFallbackForPro}
                      disabled={disabled}
                      onChange={(e) => {
                        uiSound.toggle(e.target.checked);
                        onToggleWasmFallback(e.target.checked);
                      }}
                    />
                    <span>Run Pro anyway (slower)</span>
                  </label>
                  <button
                    type="button"
                    className="text-link"
                    disabled={disabled}
                    onClick={() => {
                      uiSound.toggle(false);
                      onSelectModel('deepfilternet3');
                    }}
                  >
                    Use Standard instead
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="cache-footnote">
        <HardDrive size={13} strokeWidth={1.5} aria-hidden="true" />
        <span>Saved on your device after the first run. No re-downloading needed.</span>
      </div>
    </div>
  );
};

import React from 'react';
import { Download, TriangleAlert } from 'lucide-react';
import { uiSound } from '../engines/uiSounds';
import type { MediaFileInfo, ProcessingResult } from '../types/media';

interface ExportBarProps {
  media: MediaFileInfo;
  result: ProcessingResult;
  remuxError: string | null;
}

function baseName(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx > 0 ? filename.slice(0, idx) : filename;
}

function triggerDownload(url: string, filename: string): void {
  uiSound.notify();
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const ExportBar: React.FC<ExportBarProps> = ({ media, result, remuxError }) => {
  const stem = baseName(media.name);
  const { metrics } = result;

  return (
    <section className="export-panel" aria-label="Export cleaned media">
      <div className="metrics-row">
        <div className="metric-item">
          <span className="metric-fig num">
            -{metrics.noiseFloorReductionDb.toFixed(1)}
            <span className="metric-unit">dB</span>
          </span>
          <span className="metric-label">Noise floor reduction</span>
        </div>
        <div className="metric-item">
          <span className="metric-fig num">
            {metrics.outputLufs.toFixed(1)}
            <span className="metric-unit">LUFS</span>
          </span>
          <span className="metric-label">Output loudness</span>
        </div>
        <div className="metric-item">
          <span className="metric-fig num">
            {metrics.processingSeconds.toFixed(1)}
            <span className="metric-unit">s</span>
          </span>
          <span className="metric-label">
            Processed via {metrics.providerUsed === 'webgpu' ? 'WebGPU' : 'WASM'}
          </span>
        </div>
      </div>

      {remuxError && (
        <div className="inline-alert" role="status">
          <TriangleAlert size={15} strokeWidth={1.6} aria-hidden="true" />
          <span>{remuxError}</span>
        </div>
      )}

      <div className="export-actions">
        {media.isVideo && result.remuxedMp4Url && (
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => triggerDownload(result.remuxedMp4Url!, `${stem}-cleaned.mp4`)}
          >
            <Download size={16} strokeWidth={1.7} aria-hidden="true" />
            Download cleaned .mp4
          </button>
        )}
        <button
          type="button"
          className={media.isVideo && result.remuxedMp4Url ? 'btn btn--secondary' : 'btn btn--primary'}
          onClick={() => triggerDownload(result.cleanedWavUrl, `${stem}-cleaned.wav`)}
        >
          <Download size={16} strokeWidth={1.7} aria-hidden="true" />
          Download cleaned .wav
        </button>
      </div>
    </section>
  );
};

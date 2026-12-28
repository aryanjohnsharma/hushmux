import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { uiSound } from '../engines/uiSounds';
import type { MediaFileInfo, ProcessingResult } from '../types/media';

interface WaveformABPlayerProps {
  media: MediaFileInfo;
  result: ProcessingResult | null;
}

const PREVIEW_WAVE_BINS = 220;

function formatTimecode(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00.0';
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${rem.toFixed(1).padStart(4, '0')}`;
}

function computePeaksFromBuffer(buffer: AudioBuffer, bins: number): Float32Array {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const total = ch0.length;
  const out = new Float32Array(bins);
  if (total === 0) return out;
  const block = Math.max(1, Math.floor(total / bins));
  for (let i = 0; i < bins; i++) {
    const start = i * block;
    const end = i === bins - 1 ? total : Math.min(total, start + block);
    let maxVal = 0;
    const stride = Math.max(1, Math.floor((end - start) / 128));
    for (let j = start; j < end; j += stride) {
      const s = ch1 ? 0.5 * (Math.abs(ch0[j]) + Math.abs(ch1[j])) : Math.abs(ch0[j]);
      if (s > maxVal) maxVal = s;
    }
    out[i] = maxVal;
  }
  return out;
}

export const WaveformABPlayer: React.FC<WaveformABPlayerProps> = ({ media, result }) => {
  const [mode, setMode] = useState<'original' | 'cleaned'>(result ? 'cleaned' : 'original');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(media.durationSeconds || 0);
  const [muted, setMuted] = useState(false);
  const [themeTick, setThemeTick] = useState(0);
  const [previewPeaks, setPreviewPeaks] = useState<Float32Array | null>(null);
  const [waveformFailed, setWaveformFailed] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const origMediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const cleanAudioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const isScrubbingRef = useRef(false);

  // Re-draw canvas colors immediately on theme switch
  useEffect(() => {
    const obs = new MutationObserver(() => setThemeTick((t) => t + 1));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  // Re-draw canvas smoothly on resize
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setThemeTick((t) => t + 1));
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  // Decode the uploaded file immediately so the waveform appears right away
  useEffect(() => {
    let active = true;
    setPreviewPeaks(null);
    setWaveformFailed(false);

    const decode = async () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        try {
          const bytes = await media.file.arrayBuffer();
          const buffer = await ctx.decodeAudioData(bytes);
          if (!active) return;
          setPreviewPeaks(computePeaksFromBuffer(buffer, PREVIEW_WAVE_BINS));
          if (buffer.duration > 0 && Number.isFinite(buffer.duration)) {
            setDuration((prev) => (prev > 0 ? prev : buffer.duration));
          }
        } finally {
          void ctx.close();
        }
      } catch {
        if (active) setWaveformFailed(true);
      }
    };

    void decode();
    return () => {
      active = false;
    };
  }, [media.file]);

  // Switch automatically to Cleaned when a fresh result arrives
  useEffect(() => {
    setMode(result ? 'cleaned' : 'original');
    setCurrentTime(0);
    setIsPlaying(false);
  }, [result]);

  // Reset playback when source file changes
  useEffect(() => {
    setMode('original');
    setCurrentTime(0);
    setIsPlaying(false);
    setDuration(media.durationSeconds || 0);
  }, [media.objectUrl, media.durationSeconds]);

  // Sync mute state across active elements immediately on A/B toggle
  useEffect(() => {
    const origEl = origMediaRef.current;
    const cleanEl = cleanAudioRef.current;
    if (!origEl) return;

    if (!result || mode === 'original') {
      origEl.muted = muted;
      if (cleanEl) cleanEl.muted = true;
    } else {
      origEl.muted = true;
      if (cleanEl) cleanEl.muted = muted;
    }
  }, [mode, muted, result]);

  // Draw crisp dual waveform canvas with sub-pixel playhead
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(200, Math.floor(rect.width));
    const height = Math.max(100, Math.floor(rect.height));

    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const styles = getComputedStyle(document.documentElement);
    const bg = styles.getPropertyValue('--color-bed').trim();
    const ruleColor = styles.getPropertyValue('--color-rule').trim();
    const mutedColor = styles.getPropertyValue('--color-muted').trim();
    const accentColor = styles.getPropertyValue('--color-accent').trim();
    const accentSoft = styles.getPropertyValue('--color-accent-soft').trim();
    const inkColor = styles.getPropertyValue('--color-ink').trim();
    const ghostFill = styles.getPropertyValue('--color-wave-ghost').trim();
    const origFill = styles.getPropertyValue('--color-wave-orig-fill').trim();

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const midY = height / 2;
    ctx.strokeStyle = ruleColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY + 0.5);
    ctx.lineTo(width, midY + 0.5);
    ctx.stroke();

    const playFrac = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
    const origPeaks = result?.originalPeaks ?? previewPeaks;
    const cleanPeaks = result?.cleanedPeaks ?? null;

    const traceEnvelope = (peaks: Float32Array, normMax: number) => {
      const count = peaks.length;
      const stepX = width / Math.max(1, count - 1);
      const maxAmp = height * 0.4;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const x = i * stepX;
        const amp = (peaks[i] / normMax) * maxAmp;
        if (i === 0) ctx.moveTo(x, midY - amp);
        else ctx.lineTo(x, midY - amp);
      }
      for (let i = count - 1; i >= 0; i--) {
        const x = i * stepX;
        const amp = (peaks[i] / normMax) * maxAmp;
        ctx.lineTo(x, midY + amp);
      }
      ctx.closePath();
    };

    if (origPeaks && origPeaks.length > 1) {
      let normMax = 0.01;
      for (let i = 0; i < origPeaks.length; i++) {
        if (origPeaks[i] > normMax) normMax = origPeaks[i];
      }
      if (cleanPeaks) {
        for (let i = 0; i < cleanPeaks.length; i++) {
          if (cleanPeaks[i] > normMax) normMax = cleanPeaks[i];
        }
      }

      if (cleanPeaks && cleanPeaks.length > 1) {
        const activePeaks = mode === 'cleaned' ? cleanPeaks : origPeaks;
        const ghostPeaks = mode === 'cleaned' ? origPeaks : cleanPeaks;

        traceEnvelope(ghostPeaks, normMax);
        ctx.fillStyle = ghostFill;
        ctx.fill();
        ctx.strokeStyle = ruleColor;
        ctx.lineWidth = 1;
        ctx.stroke();

        traceEnvelope(activePeaks, normMax);
        ctx.fillStyle = mode === 'cleaned' ? accentSoft : origFill;
        ctx.fill();
        ctx.strokeStyle = mode === 'cleaned' ? accentColor : mutedColor;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      } else {
        // Immediate pre-clean waveform using symmetric crisp bars + soft envelope
        traceEnvelope(origPeaks, normMax);
        ctx.fillStyle = origFill;
        ctx.fill();
        ctx.strokeStyle = mutedColor;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = mutedColor;
      ctx.font = '400 13px "Figtree", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        waveformFailed
          ? 'Waveform preview appears after cleaning'
          : 'Reading audio waveform…',
        width / 2,
        midY - 12
      );
    }

    // Smooth sub-pixel playhead line + machined dot
    const px = playFrac * width;
    const headColor = mode === 'cleaned' && result ? accentColor : inkColor;
    ctx.strokeStyle = headColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, height);
    ctx.stroke();

    ctx.fillStyle = headColor;
    ctx.beginPath();
    ctx.arc(px, midY, isScrubbing ? 5.5 : 4, 0, Math.PI * 2);
    ctx.fill();
  }, [result, previewPeaks, waveformFailed, mode, currentTime, duration, themeTick, isScrubbing]);

  // Smooth 60fps playhead animation loop while playing
  useEffect(() => {
    const tick = () => {
      const origEl = origMediaRef.current;
      const cleanEl = cleanAudioRef.current;
      if (origEl && !isScrubbingRef.current) {
        const t = origEl.currentTime;
        setCurrentTime(t);
        if (cleanEl && result && Math.abs(cleanEl.currentTime - t) > 0.04) {
          cleanEl.currentTime = t;
        }
      }
      if (isPlaying) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    if (isPlaying) {
      rafRef.current = requestAnimationFrame(tick);
    }
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, result]);

  const togglePlay = async () => {
    const origEl = origMediaRef.current;
    const cleanEl = cleanAudioRef.current;
    if (!origEl) return;

    if (isPlaying) {
      origEl.pause();
      cleanEl?.pause();
      setIsPlaying(false);
    } else {
      const target = origEl.currentTime >= duration - 0.05 ? 0 : origEl.currentTime;
      if (target === 0) origEl.currentTime = 0;
      if (cleanEl && result) {
        cleanEl.currentTime = target;
        cleanEl.muted = mode === 'original' ? true : muted;
      }
      origEl.muted = result && mode === 'cleaned' ? true : muted;
      try {
        await Promise.all([
          origEl.play(),
          cleanEl && result ? cleanEl.play() : Promise.resolve(),
        ]);
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const seekFromClientX = useCallback(
    (clientX: number, el: HTMLCanvasElement) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || duration <= 0) return;
      const clamped = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const target = clamped * duration;
      setCurrentTime(target);
      if (origMediaRef.current) origMediaRef.current.currentTime = target;
      if (cleanAudioRef.current) cleanAudioRef.current.currentTime = target;
    },
    [duration]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (duration <= 0) return;
    isScrubbingRef.current = true;
    setIsScrubbing(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    seekFromClientX(e.clientX, e.currentTarget);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isScrubbingRef.current) return;
    seekFromClientX(e.clientX, e.currentTarget);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isScrubbingRef.current) return;
    isScrubbingRef.current = false;
    setIsScrubbing(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture was already released.
    }
    seekFromClientX(e.clientX, e.currentTarget);
  };

  const handleToggleMode = (next: 'original' | 'cleaned') => {
    if (next === 'cleaned' && !result) return;
    if (next !== mode) uiSound.toggle(next === 'cleaned');
    setMode(next);
  };

  return (
    <section id="sample" className="player-stage" aria-label="A/B preview player">
      <div className="player-top">
        <div className="player-label-group">
          <span className="panel-label">Preview monitor</span>
          <span className="panel-meta">
            {result
              ? mode === 'cleaned'
                ? 'Listening to cleaned output'
                : 'Listening to original input'
              : 'Original waveform loaded'}
          </span>
        </div>

        <div className="segmented ab-switch" role="radiogroup" aria-label="A/B comparison">
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'original'}
            className={`seg-btn${mode === 'original' ? ' is-selected' : ''}`}
            onClick={() => handleToggleMode('original')}
          >
            Original
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'cleaned'}
            className={`seg-btn${mode === 'cleaned' ? ' is-selected is-accent' : ''}`}
            disabled={!result}
            onClick={() => handleToggleMode('cleaned')}
          >
            Cleaned
          </button>
        </div>
      </div>

      {media.isVideo ? (
        <div className="video-viewport">
          <video
            ref={origMediaRef as React.RefObject<HTMLVideoElement>}
            src={media.objectUrl}
            playsInline
            preload="metadata"
            onClick={togglePlay}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDuration(d);
            }}
            onEnded={() => {
              setIsPlaying(false);
              cleanAudioRef.current?.pause();
            }}
          />
        </div>
      ) : (
        <audio
          ref={origMediaRef as React.RefObject<HTMLAudioElement>}
          src={media.objectUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onEnded={() => {
            setIsPlaying(false);
            cleanAudioRef.current?.pause();
          }}
        />
      )}

      {result && <audio ref={cleanAudioRef} src={result.cleanedWavUrl} preload="auto" />}

      <div className="waveform-wrap">
        <canvas
          ref={canvasRef}
          className={`waveform-canvas${isScrubbing ? ' is-scrubbing' : ''}`}
          role="img"
          aria-label="Waveform timeline showing original and cleaned audio levels"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
      </div>

      <div className="player-controls">
        <div className="transport-left">
          <button
            type="button"
            className="btn btn--secondary btn--transport"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
          >
            {isPlaying ? <Pause size={16} strokeWidth={1.8} /> : <Play size={16} strokeWidth={1.8} />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
          <span className="timecode num">
            {formatTimecode(currentTime)} / {formatTimecode(duration)}
          </span>
        </div>

        <div className="transport-right">
          {result && (
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => handleToggleMode(mode === 'cleaned' ? 'original' : 'cleaned')}
            >
              Switch to {mode === 'cleaned' ? 'original' : 'cleaned'}
            </button>
          )}
          <button
            type="button"
            className="btn btn--ghost btn--icon"
            onClick={() => {
              uiSound.click();
              setMuted((m) => !m);
            }}
            aria-label={muted ? 'Unmute preview' : 'Mute preview'}
          >
            {muted ? <VolumeX size={18} strokeWidth={1.5} /> : <Volume2 size={18} strokeWidth={1.5} />}
          </button>
        </div>
      </div>
    </section>
  );
};

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Film, Pause, Play } from 'lucide-react';
import { DEMO_SHOWCASE } from '../engines/demoSample';
import { uiSound } from '../engines/uiSounds';

function formatShortTime(sec: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

interface SampleShowcaseProps {
  onPlayingChange?: (playing: boolean) => void;
}

/**
 * 9:16 hero showcase panel with:
 * - Sample-accurate Web Audio dual-GainNode A/B engine (zero drift, zero jitter, click-free switch)
 * - Ephemeral Blob URL video + transparent right-click/drag shield + disabled PiP/download
 */
export const SampleShowcase: React.FC<SampleShowcaseProps> = ({ onPlayingChange }) => {
  const [enhanced, setEnhanced] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(DEMO_SHOWCASE.durationSeconds);
  const [videoBlobUrl, setVideoBlobUrl] = useState<string>('');
  const [audioReady, setAudioReady] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const seekingRef = useRef(false);

  // Web Audio graph refs for jitter-free, sample-accurate A/B switching
  const audioCtxRef = useRef<AudioContext | null>(null);
  const origBufRef = useRef<AudioBuffer | null>(null);
  const cleanBufRef = useRef<AudioBuffer | null>(null);
  const origSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const cleanSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const origGainRef = useRef<GainNode | null>(null);
  const cleanGainRef = useRef<GainNode | null>(null);

  const hasMedia = DEMO_SHOWCASE.configured;

  const stopAudioNodes = useCallback(() => {
    try { origSrcRef.current?.stop(); } catch { /* already stopped */ }
    try { cleanSrcRef.current?.stop(); } catch { /* already stopped */ }
    origSrcRef.current?.disconnect();
    cleanSrcRef.current?.disconnect();
    origSrcRef.current = null;
    cleanSrcRef.current = null;
  }, []);

  // Load video as ephemeral Blob URL & decode both audio tracks once into Web Audio buffers
  useEffect(() => {
    if (!hasMedia) return;
    let active = true;
    let blobUrl = '';

    const loadVideo = async () => {
      try {
        const res = await fetch(DEMO_SHOWCASE.videoUrl, { credentials: 'same-origin' });
        if (!res.ok) return;
        const blob = await res.blob();
        blobUrl = URL.createObjectURL(blob);
        if (active) setVideoBlobUrl(blobUrl);
      } catch {
        // Ignore aborted fetch.
      }
    };

    const loadAudioBuffers = async () => {
      try {
        const [origRes, cleanRes] = await Promise.all([
          fetch(DEMO_SHOWCASE.originalAudioUrl, { credentials: 'same-origin' }),
          fetch(DEMO_SHOWCASE.cleanedAudioUrl, { credentials: 'same-origin' }),
        ]);
        if (!origRes.ok || !cleanRes.ok) return;
        const [origBytes, cleanBytes] = await Promise.all([
          origRes.arrayBuffer(),
          cleanRes.arrayBuffer(),
        ]);
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const [origBuf, cleanBuf] = await Promise.all([
          ctx.decodeAudioData(origBytes),
          ctx.decodeAudioData(cleanBytes),
        ]);
        if (!active) {
          void ctx.close();
          return;
        }
        audioCtxRef.current = ctx;
        origBufRef.current = origBuf;
        cleanBufRef.current = cleanBuf;

        const origGain = ctx.createGain();
        const cleanGain = ctx.createGain();
        origGain.gain.value = 0;
        cleanGain.gain.value = 1;
        origGain.connect(ctx.destination);
        cleanGain.connect(ctx.destination);
        origGainRef.current = origGain;
        cleanGainRef.current = cleanGain;

        setAudioReady(true);
      } catch {
        // Audio decoding failed silently; video still renders.
      }
    };

    void loadVideo();
    void loadAudioBuffers();

    return () => {
      active = false;
      stopAudioNodes();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      void audioCtxRef.current?.close();
      audioCtxRef.current = null;
      origBufRef.current = null;
      cleanBufRef.current = null;
    };
  }, [hasMedia, stopAudioNodes]);

  // Instant, click-free 15ms crossfade between Original and Cleaned GainNodes
  useEffect(() => {
    const ctx = audioCtxRef.current;
    const origGain = origGainRef.current;
    const cleanGain = cleanGainRef.current;
    if (!ctx || !origGain || !cleanGain) return;
    const now = ctx.currentTime;
    origGain.gain.cancelScheduledValues(now);
    cleanGain.gain.cancelScheduledValues(now);
    origGain.gain.setTargetAtTime(enhanced ? 0 : 1, now, 0.015);
    cleanGain.gain.setTargetAtTime(enhanced ? 1 : 0, now, 0.015);
  }, [enhanced]);

  // Notify parent so heavy background shader pauses while video plays
  useEffect(() => {
    onPlayingChange?.(isPlaying);
  }, [isPlaying, onPlayingChange]);

  // Smooth timeline update loop (read-only! NEVER force-seeks during playback)
  useEffect(() => {
    if (!hasMedia || !isPlaying) return;
    const tick = () => {
      const v = videoRef.current;
      if (v && !seekingRef.current) {
        setCurrentTime(v.currentTime);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [hasMedia, isPlaying]);

  const startAudioAt = useCallback(
    async (offsetSec: number) => {
      const ctx = audioCtxRef.current;
      const origBuf = origBufRef.current;
      const cleanBuf = cleanBufRef.current;
      const origGain = origGainRef.current;
      const cleanGain = cleanGainRef.current;
      if (!ctx || !origBuf || !cleanBuf || !origGain || !cleanGain) return;

      stopAudioNodes();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const safeOffset = Math.max(0, Math.min(offsetSec, Math.min(origBuf.duration, cleanBuf.duration) - 0.02));
      const startAt = ctx.currentTime + 0.01;

      const oSrc = ctx.createBufferSource();
      oSrc.buffer = origBuf;
      oSrc.connect(origGain);

      const cSrc = ctx.createBufferSource();
      cSrc.buffer = cleanBuf;
      cSrc.connect(cleanGain);

      origGain.gain.setValueAtTime(enhanced ? 0 : 1, ctx.currentTime);
      cleanGain.gain.setValueAtTime(enhanced ? 1 : 0, ctx.currentTime);

      oSrc.start(startAt, safeOffset);
      cSrc.start(startAt, safeOffset);
      origSrcRef.current = oSrc;
      cleanSrcRef.current = cSrc;
    },
    [enhanced, stopAudioNodes]
  );

  const handleTogglePlay = async () => {
    uiSound.click();
    if (!hasMedia) return;
    const v = videoRef.current;
    if (!v || !videoBlobUrl) return;

    if (isPlaying) {
      v.pause();
      stopAudioNodes();
      setIsPlaying(false);
    } else {
      const startOffset = v.currentTime >= (duration - 0.05) ? 0 : v.currentTime;
      if (startOffset === 0) v.currentTime = 0;
      try {
        await Promise.all([v.play(), startAudioAt(startOffset)]);
        setIsPlaying(true);
      } catch {
        stopAudioNodes();
        setIsPlaying(false);
      }
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    setCurrentTime(next);
    const v = videoRef.current;
    if (v) v.currentTime = next;
    if (isPlaying) {
      void startAudioAt(next);
    }
  };

  const handleSwitch = (nextEnhanced: boolean) => {
    if (nextEnhanced === enhanced) return;
    uiSound.toggle(nextEnhanced);
    setEnhanced(nextEnhanced);
  };

  const blockContext = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const pct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <aside
      id="sample"
      className="showcase-panel"
      aria-label="Sample before and after preview"
      onContextMenu={blockContext}
    >
      <div
        className="showcase-viewport showcase-protected"
        onContextMenu={blockContext}
        onDragStart={blockContext}
      >
        {hasMedia ? (
          <>
            <video
              ref={videoRef}
              src={videoBlobUrl || undefined}
              poster={DEMO_SHOWCASE.posterUrl}
              muted
              playsInline
              preload="auto"
              draggable={false}
              controlsList="nodownload noplaybackrate noremoteplayback nofullscreen"
              disablePictureInPicture
              disableRemotePlayback
              onContextMenu={blockContext}
              onDragStart={blockContext}
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d) && d > 0) setDuration(d);
              }}
              onEnded={() => {
                setIsPlaying(false);
                stopAudioNodes();
              }}
            />
            <div
              className="showcase-shield"
              role="button"
              tabIndex={-1}
              aria-label={isPlaying ? 'Pause sample preview' : 'Play sample preview'}
              onClick={handleTogglePlay}
              onContextMenu={blockContext}
              onDragStart={blockContext}
            />
          </>
        ) : (
          <div className="showcase-placeholder">
            <Film size={24} strokeWidth={1.35} aria-hidden="true" />
            <p className="showcase-placeholder-title">9:16 sample preview</p>
            <p className="showcase-placeholder-sub">
              10 s vertical clip ready for <code>sample.mp4</code> with Original and Cleaned audio tracks.
            </p>
          </div>
        )}
      </div>

      <div className="showcase-transport">
        <button
          type="button"
          className="showcase-play"
          onClick={handleTogglePlay}
          disabled={!hasMedia || !videoBlobUrl || (!audioReady && hasMedia)}
          aria-label={isPlaying ? 'Pause sample preview' : 'Play sample preview'}
        >
          {isPlaying ? (
            <Pause size={16} strokeWidth={1.8} aria-hidden="true" />
          ) : (
            <Play size={16} strokeWidth={1.8} aria-hidden="true" />
          )}
        </button>

        <span className="showcase-time num">{formatShortTime(currentTime)}</span>

        <input
          type="range"
          min={0}
          max={duration || 1}
          step={0.05}
          value={currentTime}
          disabled={!hasMedia}
          onPointerDown={() => { seekingRef.current = true; }}
          onPointerUp={() => { seekingRef.current = false; }}
          onChange={handleSeek}
          aria-label="Sample preview timeline"
          className="showcase-scrubber"
          style={{ '--fader-pct': `${pct}%` } as React.CSSProperties}
        />

        <span className="showcase-time num">{formatShortTime(duration)}</span>
      </div>

      <div className="showcase-ab-bar">
        <button
          type="button"
          className={`showcase-ab-label${!enhanced ? ' is-active' : ''}`}
          onClick={() => handleSwitch(false)}
        >
          Original
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={enhanced}
          aria-label="Toggle between Original and Cleaned sample audio"
          className={`pill-switch${enhanced ? ' is-on' : ''}`}
          onClick={() => handleSwitch(!enhanced)}
        >
          <span className="pill-switch-knob" aria-hidden="true" />
        </button>

        <button
          type="button"
          className={`showcase-ab-label${enhanced ? ' is-active is-accent' : ''}`}
          onClick={() => handleSwitch(true)}
        >
          Cleaned
        </button>
      </div>
    </aside>
  );
};

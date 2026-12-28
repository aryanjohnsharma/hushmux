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

const DRIFT_RESYNC_SECONDS = 0.08;
const RESYNC_COOLDOWN_MS = 280;

interface SampleShowcaseProps {
  onPlayingChange?: (playing: boolean) => void;
}

/**
 * 9:16 hero showcase panel with:
 * - Zero-delay FLAC dual-GainNode Web Audio A/B engine (MP3 fallback)
 * - Video-master-clock alignment: audio only starts once video is actually playing,
 *   pauses on buffering/waiting, and softly re-anchors if drift exceeds 80 ms on mobile/desktop.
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
  const wantPlayingRef = useRef(false);
  const enhancedRef = useRef(enhanced);

  // Web Audio graph refs for jitter-free, sample-accurate A/B switching
  const audioCtxRef = useRef<AudioContext | null>(null);
  const origBufRef = useRef<AudioBuffer | null>(null);
  const cleanBufRef = useRef<AudioBuffer | null>(null);
  const origSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const cleanSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const origGainRef = useRef<GainNode | null>(null);
  const cleanGainRef = useRef<GainNode | null>(null);

  // Sync clock anchor: audioTime = audioStartOffset + (ctx.currentTime - audioStartCtxTime)
  const audioRunningRef = useRef(false);
  const audioStartCtxTimeRef = useRef(0);
  const audioStartOffsetRef = useRef(0);
  const lastResyncMsRef = useRef(0);

  const hasMedia = DEMO_SHOWCASE.configured;

  useEffect(() => {
    enhancedRef.current = enhanced;
  }, [enhanced]);

  const stopAudioNodes = useCallback(() => {
    audioRunningRef.current = false;
    try { origSrcRef.current?.stop(); } catch { /* already stopped */ }
    try { cleanSrcRef.current?.stop(); } catch { /* already stopped */ }
    origSrcRef.current?.disconnect();
    cleanSrcRef.current?.disconnect();
    origSrcRef.current = null;
    cleanSrcRef.current = null;
  }, []);

  const startAudioAt = useCallback(
    (offsetSec: number) => {
      const ctx = audioCtxRef.current;
      const origBuf = origBufRef.current;
      const cleanBuf = cleanBufRef.current;
      const origGain = origGainRef.current;
      const cleanGain = cleanGainRef.current;
      if (!ctx || !origBuf || !cleanBuf || !origGain || !cleanGain) return;

      stopAudioNodes();

      const maxPlayable = Math.min(origBuf.duration, cleanBuf.duration);
      const safeOffset = Math.max(0, Math.min(offsetSec, Math.max(0, maxPlayable - 0.02)));
      // Schedule immediately inside the frame where video is already advancing
      const startAt = ctx.currentTime;

      const oSrc = ctx.createBufferSource();
      oSrc.buffer = origBuf;
      oSrc.connect(origGain);

      const cSrc = ctx.createBufferSource();
      cSrc.buffer = cleanBuf;
      cSrc.connect(cleanGain);

      const isEnh = enhancedRef.current;
      origGain.gain.cancelScheduledValues(startAt);
      cleanGain.gain.cancelScheduledValues(startAt);
      origGain.gain.setValueAtTime(isEnh ? 0 : 1, startAt);
      cleanGain.gain.setValueAtTime(isEnh ? 1 : 0, startAt);

      oSrc.start(startAt, safeOffset);
      cSrc.start(startAt, safeOffset);

      origSrcRef.current = oSrc;
      cleanSrcRef.current = cSrc;
      audioStartCtxTimeRef.current = startAt;
      audioStartOffsetRef.current = safeOffset;
      audioRunningRef.current = true;
    },
    [stopAudioNodes]
  );

  // Load video as ephemeral Blob URL & decode zero-delay FLAC tracks (with MP3 fallback)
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

    const decodePair = async (ctx: AudioContext, origUrl: string, cleanUrl: string) => {
      const [origRes, cleanRes] = await Promise.all([
        fetch(origUrl, { credentials: 'same-origin' }),
        fetch(cleanUrl, { credentials: 'same-origin' }),
      ]);
      if (!origRes.ok || !cleanRes.ok) throw new Error('Audio fetch failed');
      const [origBytes, cleanBytes] = await Promise.all([
        origRes.arrayBuffer(),
        cleanRes.arrayBuffer(),
      ]);
      return Promise.all([ctx.decodeAudioData(origBytes), ctx.decodeAudioData(cleanBytes)]);
    };

    const loadAudioBuffers = async () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        let pair: [AudioBuffer, AudioBuffer];

        if (DEMO_SHOWCASE.originalAudioSyncUrl && DEMO_SHOWCASE.cleanedAudioSyncUrl) {
          try {
            pair = await decodePair(
              ctx,
              DEMO_SHOWCASE.originalAudioSyncUrl,
              DEMO_SHOWCASE.cleanedAudioSyncUrl
            );
          } catch {
            pair = await decodePair(
              ctx,
              DEMO_SHOWCASE.originalAudioUrl,
              DEMO_SHOWCASE.cleanedAudioUrl
            );
          }
        } else {
          pair = await decodePair(
            ctx,
            DEMO_SHOWCASE.originalAudioUrl,
            DEMO_SHOWCASE.cleanedAudioUrl
          );
        }

        if (!active) {
          void ctx.close();
          return;
        }
        const [origBuf, cleanBuf] = pair;
        audioCtxRef.current = ctx;
        origBufRef.current = origBuf;
        cleanBufRef.current = cleanBuf;

        const origGain = ctx.createGain();
        const cleanGain = ctx.createGain();
        origGain.gain.value = enhancedRef.current ? 0 : 1;
        cleanGain.gain.value = enhancedRef.current ? 1 : 0;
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
      wantPlayingRef.current = false;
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

  // Pause cleanly if the user switches tabs / backgrounds the app on phone
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && wantPlayingRef.current) {
        wantPlayingRef.current = false;
        videoRef.current?.pause();
        stopAudioNodes();
        setIsPlaying(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [stopAudioNodes]);

  // Smooth timeline update loop + gentle drift correction (video is master clock)
  useEffect(() => {
    if (!hasMedia || !isPlaying) return;
    const tick = () => {
      const v = videoRef.current;
      const ctx = audioCtxRef.current;
      if (v && !seekingRef.current) {
        setCurrentTime(v.currentTime);

        if (audioRunningRef.current && ctx && !v.paused && v.readyState >= 3) {
          const expectedAudio =
            audioStartOffsetRef.current + (ctx.currentTime - audioStartCtxTimeRef.current);
          const drift = expectedAudio - v.currentTime;
          const nowMs = performance.now();
          if (
            Math.abs(drift) > DRIFT_RESYNC_SECONDS &&
            nowMs - lastResyncMsRef.current > RESYNC_COOLDOWN_MS
          ) {
            lastResyncMsRef.current = nowMs;
            startAudioAt(v.currentTime);
          }
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [hasMedia, isPlaying, startAudioAt]);

  const handleTogglePlay = async () => {
    uiSound.click();
    if (!hasMedia) return;
    const v = videoRef.current;
    const ctx = audioCtxRef.current;
    if (!v || !videoBlobUrl) return;

    if (isPlaying) {
      wantPlayingRef.current = false;
      v.pause();
      stopAudioNodes();
      setIsPlaying(false);
      return;
    }

    wantPlayingRef.current = true;
    const startOffset = v.currentTime >= duration - 0.05 ? 0 : v.currentTime;
    if (startOffset === 0) v.currentTime = 0;

    try {
      // Unlock Web Audio synchronously inside the user gesture (critical on iOS Safari)
      if (ctx && ctx.state === 'suspended') {
        await ctx.resume();
      }
      // Start video FIRST; `onPlaying` listener anchors audio to the actual first painted frame
      await v.play();
      if (!audioRunningRef.current && wantPlayingRef.current && !v.paused) {
        startAudioAt(v.currentTime);
      }
      setIsPlaying(true);
    } catch {
      wantPlayingRef.current = false;
      stopAudioNodes();
      setIsPlaying(false);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    setCurrentTime(next);
    const v = videoRef.current;
    if (v) v.currentTime = next;
    // Also stop audio immediately so stale audio never leaks while scrubbing
    if (isPlaying) {
      stopAudioNodes();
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
              onPlaying={(e) => {
                if (!wantPlayingRef.current) return;
                const ctx = audioCtxRef.current;
                if (ctx && ctx.state === 'suspended') {
                  void ctx.resume().then(() => {
                    if (wantPlayingRef.current && videoRef.current && !videoRef.current.paused) {
                      startAudioAt(videoRef.current.currentTime);
                    }
                  });
                } else {
                  startAudioAt(e.currentTarget.currentTime);
                }
              }}
              onWaiting={() => {
                stopAudioNodes();
              }}
              onSeeked={(e) => {
                if (wantPlayingRef.current && !e.currentTarget.paused) {
                  startAudioAt(e.currentTarget.currentTime);
                }
              }}
              onEnded={() => {
                wantPlayingRef.current = false;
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
          onPointerDown={() => {
            seekingRef.current = true;
            if (isPlaying) stopAudioNodes();
          }}
          onPointerUp={() => {
            seekingRef.current = false;
            const v = videoRef.current;
            if (wantPlayingRef.current && v && !v.paused) {
              startAudioAt(v.currentTime);
            }
          }}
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

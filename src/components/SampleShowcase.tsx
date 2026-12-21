import React, { useEffect, useRef, useState } from 'react';
import { Film, Pause, Play } from 'lucide-react';
import { DEMO_SHOWCASE } from '../engines/demoSample';
import { uiSound } from '../engines/uiSounds';

function formatShortTime(sec: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

/**
 * Adobe Podcast-style hero showcase panel.
 * Displays a 16:9 sample video viewport, play/scrub transport bar,
 * and a centered Original [switch] Cleaned toggle directly below.
 *
 * Until the user supplies real files in `public/demo/`, displays a clean
 * ready-to-wire preview slot with interactive A/B toggle preview.
 */
export const SampleShowcase: React.FC = () => {
  const [enhanced, setEnhanced] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(DEMO_SHOWCASE.durationSeconds);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const origAudioRef = useRef<HTMLAudioElement | null>(null);
  const cleanAudioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const hasMedia = DEMO_SHOWCASE.configured;

  // Sync mute across dual audio tracks on toggle
  useEffect(() => {
    if (!hasMedia) return;
    if (origAudioRef.current) origAudioRef.current.muted = enhanced;
    if (cleanAudioRef.current) cleanAudioRef.current.muted = !enhanced;
  }, [enhanced, hasMedia]);

  // Keep audio tracks locked to video clock
  useEffect(() => {
    if (!hasMedia || !isPlaying) return;
    const tick = () => {
      const v = videoRef.current;
      if (v) {
        setCurrentTime(v.currentTime);
        const o = origAudioRef.current;
        const c = cleanAudioRef.current;
        if (o && Math.abs(o.currentTime - v.currentTime) > 0.04) o.currentTime = v.currentTime;
        if (c && Math.abs(c.currentTime - v.currentTime) > 0.04) c.currentTime = v.currentTime;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [hasMedia, isPlaying]);

  const handleTogglePlay = async () => {
    uiSound.click();
    if (!hasMedia) {
      return;
    }
    const v = videoRef.current;
    const o = origAudioRef.current;
    const c = cleanAudioRef.current;
    if (!v) return;

    if (isPlaying) {
      v.pause();
      o?.pause();
      c?.pause();
      setIsPlaying(false);
    } else {
      const t = v.currentTime;
      if (o) {
        o.currentTime = t;
        o.muted = enhanced;
      }
      if (c) {
        c.currentTime = t;
        c.muted = !enhanced;
      }
      try {
        await Promise.all([
          v.play(),
          o ? o.play() : Promise.resolve(),
          c ? c.play() : Promise.resolve(),
        ]);
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    setCurrentTime(next);
    if (videoRef.current) videoRef.current.currentTime = next;
    if (origAudioRef.current) origAudioRef.current.currentTime = next;
    if (cleanAudioRef.current) cleanAudioRef.current.currentTime = next;
  };

  const handleSwitch = (nextEnhanced: boolean) => {
    if (nextEnhanced === enhanced) return;
    uiSound.toggle(nextEnhanced);
    setEnhanced(nextEnhanced);
  };

  const pct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <aside id="sample" className="showcase-panel" aria-label="Sample before and after preview">
      <div className="showcase-viewport">
        {hasMedia ? (
          <>
            <video
              ref={videoRef}
              src={DEMO_SHOWCASE.videoUrl}
              poster={DEMO_SHOWCASE.posterUrl}
              muted
              playsInline
              preload="metadata"
              onClick={handleTogglePlay}
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d) && d > 0) setDuration(d);
              }}
              onEnded={() => {
                setIsPlaying(false);
                origAudioRef.current?.pause();
                cleanAudioRef.current?.pause();
              }}
            />
            <audio ref={origAudioRef} src={DEMO_SHOWCASE.originalAudioUrl} preload="auto" />
            <audio ref={cleanAudioRef} src={DEMO_SHOWCASE.cleanedAudioUrl} preload="auto" />
          </>
        ) : (
          <div className="showcase-placeholder">
            <Film size={28} strokeWidth={1.35} aria-hidden="true" />
            <p className="showcase-placeholder-title">Sample video preview</p>
            <p className="showcase-placeholder-sub">
              Add your demo clip to <code>public/demo/sample.mp4</code> with Original and Cleaned audio tracks to activate synced playback here.
            </p>
          </div>
        )}
      </div>

      <div className="showcase-transport">
        <button
          type="button"
          className="showcase-play"
          onClick={handleTogglePlay}
          disabled={!hasMedia}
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
          step={0.1}
          value={currentTime}
          disabled={!hasMedia}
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

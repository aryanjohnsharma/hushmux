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
 * Adobe Podcast-style 9:16 hero showcase panel.
 * Loads media into ephemeral Blob URLs and places an interaction shield over
 * the video element to disable right-click menus, drag-to-save, PiP, and
 * direct DOM src inspection.
 */
export const SampleShowcase: React.FC = () => {
  const [enhanced, setEnhanced] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(DEMO_SHOWCASE.durationSeconds);

  const [videoBlobUrl, setVideoBlobUrl] = useState<string>('');
  const [origBlobUrl, setOrigBlobUrl] = useState<string>('');
  const [cleanBlobUrl, setCleanBlobUrl] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const origAudioRef = useRef<HTMLAudioElement | null>(null);
  const cleanAudioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const hasMedia = DEMO_SHOWCASE.configured;

  // Load demo video and audio via fetch -> Blob URL so raw paths are not exposed in DOM src attributes
  useEffect(() => {
    if (!hasMedia) return;
    let active = true;
    const urls: string[] = [];

    const loadBlob = async (path: string, setter: (url: string) => void) => {
      try {
        const res = await fetch(path, { credentials: 'same-origin' });
        if (!res.ok) return;
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        urls.push(url);
        if (active) setter(url);
      } catch {
        // Silent fallback if aborted.
      }
    };

    void loadBlob(DEMO_SHOWCASE.videoUrl, setVideoBlobUrl);
    void loadBlob(DEMO_SHOWCASE.originalAudioUrl, setOrigBlobUrl);
    void loadBlob(DEMO_SHOWCASE.cleanedAudioUrl, setCleanBlobUrl);

    return () => {
      active = false;
      for (const u of urls) URL.revokeObjectURL(u);
    };
  }, [hasMedia]);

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
    if (!hasMedia) return;
    const v = videoRef.current;
    const o = origAudioRef.current;
    const c = cleanAudioRef.current;
    if (!v || !videoBlobUrl) return;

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
          o && origBlobUrl ? o.play() : Promise.resolve(),
          c && cleanBlobUrl ? c.play() : Promise.resolve(),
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
              preload="metadata"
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
                origAudioRef.current?.pause();
                cleanAudioRef.current?.pause();
              }}
            />
            {/* Transparent shield intercepts right-click, long-press, and drag on the video */}
            <div
              className="showcase-shield"
              role="button"
              tabIndex={-1}
              aria-label={isPlaying ? 'Pause sample preview' : 'Play sample preview'}
              onClick={handleTogglePlay}
              onContextMenu={blockContext}
              onDragStart={blockContext}
            />
            <audio
              ref={origAudioRef}
              src={origBlobUrl || undefined}
              preload="auto"
              controlsList="nodownload"
              onContextMenu={blockContext}
            />
            <audio
              ref={cleanAudioRef}
              src={cleanBlobUrl || undefined}
              preload="auto"
              controlsList="nodownload"
              onContextMenu={blockContext}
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
          disabled={!hasMedia || !videoBlobUrl}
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

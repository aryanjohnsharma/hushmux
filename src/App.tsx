import React, { useCallback, useEffect, useRef, useState } from 'react';
import { HardDrive, Moon, Trash2, TriangleAlert, Sun } from 'lucide-react';
import { DropZone } from './components/DropZone';
import { ModelSelector } from './components/ModelSelector';
import { ControlsBar } from './components/ControlsBar';
import { WaveformABPlayer } from './components/WaveformABPlayer';
import { ProcessingLog } from './components/ProcessingLog';
import { ExportBar } from './components/ExportBar';
import { Footer } from './components/Footer';
import { BootLoader } from './components/BootLoader';
import PatternWaves from './components/PatternWaves';
import { clearModelCache, formatBytes, getModelCacheStatuses } from './engines/cache';
import {
  extractAudioToWav48k,
  probeMediaFile,
  remuxVideoWithCleanedAudio,
} from './engines/ffmpegClient';
import {
  MODEL_SPECS,
  SUPPORTED_AUDIO_EXTENSIONS,
  SUPPORTED_VIDEO_EXTENSIONS,
} from './engines/engineRegistry';
import { createRemoteStudioEngine } from './engines/remoteStudioHook';
import { DEMO_SHOWCASE } from './engines/demoSample';
import { generateSyntheticNoisyClip } from './engines/testClip';
import { detectWebGpu } from './engines/webGpu';
import { initUiSounds, uiSound } from './engines/uiSounds';
import { applyTheme, getInitialTheme, type AppTheme } from './engines/theme';
import type {
  AudioMetrics,
  CacheStatus,
  MediaFileInfo,
  ModelId,
  PolishPreset,
  ProcessingProgress,
  ProcessingResult,
  WebGpuInfo,
} from './types/media';

// Keep reference to the v2 remote adapter hook so tree-shaking never hides the seam.
void createRemoteStudioEngine;

const INITIAL_CACHE: Record<ModelId, CacheStatus> = {
  deepfilternet3: { cached: false, bytes: 0 },
  mossformer2: { cached: false, bytes: 0 },
  frcrn: { cached: false, bytes: 0 },
};

const IDLE_PROGRESS: ProcessingProgress = {
  stage: 'idle',
  progress: 0,
  message: '',
  elapsedMs: 0,
};

function getExtension(name: string): string {
  const parts = name.split('.');
  return parts.length > 1 ? parts.pop()!.toLowerCase() : 'audio';
}

export const App: React.FC = () => {
  const [media, setMedia] = useState<MediaFileInfo | null>(null);
  const [selectedModelId, setSelectedModelId] = useState<ModelId>('deepfilternet3');
  const [strength, setStrength] = useState<number>(85);
  const [polishPreset, setPolishPreset] = useState<PolishPreset>('podcast-16');
  const [allowWasmFallbackForPro, setAllowWasmFallbackForPro] = useState<boolean>(true);
  const [webGpu, setWebGpu] = useState<WebGpuInfo>({
    supported: false,
    isMobile: false,
    reason: 'Checking WebGPU support',
  });
  const [cacheStatuses, setCacheStatuses] = useState<Record<ModelId, CacheStatus>>(INITIAL_CACHE);
  const [progress, setProgress] = useState<ProcessingProgress>(IDLE_PROGRESS);
  const [result, setResult] = useState<ProcessingResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [remuxError, setRemuxError] = useState<string | null>(null);
  const [themeState, setThemeState] = useState<{ theme: AppTheme; isManual: boolean }>(() =>
    getInitialTheme()
  );
  const [activeNav, setActiveNav] = useState<'home' | 'about'>('home');
  const [demoPlaying, setDemoPlaying] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const extractedWavRef = useRef<{ fileKey: string; wavBytes: ArrayBuffer } | null>(null);
  const cancelledRef = useRef<boolean>(false);

  const isProcessing =
    progress.stage === 'extracting' ||
    progress.stage === 'loading-model' ||
    progress.stage === 'denoising' ||
    progress.stage === 'polishing' ||
    progress.stage === 'exporting';

  const totalCachedBytes = Object.values(cacheStatuses).reduce((sum, s) => sum + s.bytes, 0);

  const refreshCacheStatuses = useCallback(async () => {
    const next = await getModelCacheStatuses();
    setCacheStatuses(next);
  }, []);

  useEffect(() => {
    initUiSounds();
    void detectWebGpu().then(setWebGpu);
    void refreshCacheStatuses();
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, [refreshCacheStatuses]);

  // Keep theme synced with OS preference until the user picks one explicitly
  useEffect(() => {
    applyTheme(themeState.theme, themeState.isManual);
    if (themeState.isManual || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (ev: MediaQueryListEvent) => {
      setThemeState({ theme: ev.matches ? 'dark' : 'light', isManual: false });
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, [themeState]);

  // Revoke object URLs on unmount/replacement to avoid leaking large video/audio blobs
  useEffect(() => {
    return () => {
      if (media?.objectUrl) URL.revokeObjectURL(media.objectUrl);
    };
  }, [media]);

  useEffect(() => {
    return () => {
      if (result?.cleanedWavUrl) URL.revokeObjectURL(result.cleanedWavUrl);
      if (result?.remuxedMp4Url) URL.revokeObjectURL(result.remuxedMp4Url);
    };
  }, [result]);

  const ensureWorker = () => {
    if (!workerRef.current) {
      workerRef.current = new Worker(new URL('./workers/denoise.worker.ts', import.meta.url), {
        type: 'module',
      });
    }
    return workerRef.current;
  };

  const handleFileSelected = useCallback(async (file: File) => {
    const ext = getExtension(file.name);
    const mime = (file.type || '').toLowerCase();
    const isSupportedExt =
      SUPPORTED_AUDIO_EXTENSIONS.includes(ext) ||
      SUPPORTED_VIDEO_EXTENSIONS.includes(ext);
    const isSupportedMime = mime.startsWith('audio/') || mime.startsWith('video/');

    if (!isSupportedExt && !isSupportedMime) {
      uiSound.error();
      setErrorMessage('Not a video or audio file. Pick a format listed below.');
      return;
    }

    setErrorMessage(null);
    setRemuxError(null);
    setResult(null);
    setProgress(IDLE_PROGRESS);
    extractedWavRef.current = null;

    const probed = await probeMediaFile(file);
    setMedia({
      file,
      name: file.name,
      extension: ext,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      isVideo: probed.isVideo,
      durationSeconds: probed.durationSeconds,
      sampleRate: probed.sampleRate,
      channels: probed.channels,
      objectUrl: probed.objectUrl,
      hasAudioTrack: true,
    });
    uiSound.pop();
  }, []);

  const handleGenerateTestClip = useCallback(async () => {
    try {
      const res = await fetch(DEMO_SHOWCASE.originalAudioUrl, { credentials: 'same-origin' });
      if (!res.ok) throw new Error('Sample audio unavailable');
      const blob = await res.blob();
      const file = new File([blob], 'hushmux-sample-original.mp3', {
        type: blob.type || 'audio/mpeg',
      });
      await handleFileSelected(file);
    } catch {
      const file = generateSyntheticNoisyClip();
      await handleFileSelected(file);
    }
  }, [handleFileSelected]);

  const handleClearMedia = useCallback(() => {
    if (isProcessing) return;
    uiSound.swoosh();
    setMedia(null);
    setResult(null);
    setErrorMessage(null);
    setRemuxError(null);
    setProgress(IDLE_PROGRESS);
    extractedWavRef.current = null;
  }, [isProcessing]);

  const handleRenameMedia = useCallback((newName: string) => {
    setMedia((prev) => (prev ? { ...prev, name: newName } : prev));
    uiSound.success('subtle');
  }, []);

  const handleClearCache = useCallback(async () => {
    uiSound.swoosh();
    await clearModelCache();
    await refreshCacheStatuses();
  }, [refreshCacheStatuses]);

  const handleToggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: AppTheme = prev.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next, true);
      uiSound.toggle(next === 'dark');
      return { theme: next, isManual: true };
    });
  }, []);

  const handleCancel = useCallback(() => {
    cancelledRef.current = true;
    workerRef.current?.postMessage({ type: 'cancel' });
    setProgress(IDLE_PROGRESS);
    setErrorMessage('Processing stopped.');
    uiSound.warning();
  }, []);

  const handleProcess = useCallback(async () => {
    if (!media || isProcessing) return;

    const spec = MODEL_SPECS[selectedModelId];
    if (spec.tier === 'pro' && !webGpu.supported && !allowWasmFallbackForPro) {
      uiSound.error();
      setErrorMessage(
        'Fast GPU boost is unavailable in this browser. Enable "Run Pro anyway (slower)" or switch to Standard mode.'
      );
      return;
    }

    uiSound.click();
    cancelledRef.current = false;
    setErrorMessage(null);
    setRemuxError(null);
    setResult(null);

    const startedAt = performance.now();
    const fileKey = `${media.name}:${media.sizeBytes}:${media.file.lastModified}`;

    try {
      // 1. Extract 48 kHz mono PCM WAV (cached in memory across re-runs of the same clip!)
      let wavBytes: ArrayBuffer;
      if (extractedWavRef.current?.fileKey === fileKey) {
        wavBytes = extractedWavRef.current.wavBytes;
        setProgress({
          stage: 'extracting',
          progress: 1,
          message: 'Reusing extracted 48 kHz audio track',
          elapsedMs: performance.now() - startedAt,
        });
      } else if (media.extension === 'wav' && !media.isVideo) {
        setProgress({
          stage: 'extracting',
          progress: 0.4,
          message: 'Reading WAV audio buffer locally',
          elapsedMs: performance.now() - startedAt,
        });
        wavBytes = await media.file.arrayBuffer();
        extractedWavRef.current = { fileKey, wavBytes };
        setProgress({
          stage: 'extracting',
          progress: 1,
          message: 'WAV buffer ready',
          elapsedMs: performance.now() - startedAt,
        });
      } else {
        setProgress({
          stage: 'extracting',
          progress: 0.05,
          message: 'Loading FFmpeg extractor (WASM)',
          elapsedMs: performance.now() - startedAt,
        });
        wavBytes = await extractAudioToWav48k(media.file, (fraction, detail) => {
          if (cancelledRef.current) return;
          setProgress({
            stage: 'extracting',
            progress: fraction,
            message: 'Extracting 48 kHz audio track',
            detail,
            elapsedMs: performance.now() - startedAt,
          });
        });
        if (cancelledRef.current) return;
        extractedWavRef.current = { fileKey, wavBytes };
      }

      // 2. Run denoising + polish + WAV encode inside dedicated Web Worker
      const worker = ensureWorker();
      const workerResult = await new Promise<{
        cleanedWavBytes: ArrayBuffer;
        originalPeaks: Float32Array;
        cleanedPeaks: Float32Array;
        metrics: AudioMetrics;
      }>((resolve, reject) => {
        const handleMessage = (ev: MessageEvent) => {
          const data = ev.data;
          if (data.type === 'progress') {
            setProgress({
              stage: data.stage,
              progress: data.progress,
              message: data.message,
              activeProvider: data.activeProvider,
              detail: data.detail,
              elapsedMs: performance.now() - startedAt,
            });
          } else if (data.type === 'result') {
            worker.removeEventListener('message', handleMessage);
            worker.removeEventListener('error', handleError);
            resolve(data);
          } else if (data.type === 'error') {
            worker.removeEventListener('message', handleMessage);
            worker.removeEventListener('error', handleError);
            reject(new Error(data.message));
          }
        };
        const handleError = (ev: ErrorEvent) => {
          worker.removeEventListener('message', handleMessage);
          worker.removeEventListener('error', handleError);
          reject(new Error(ev.message || 'Worker execution failed.'));
        };

        worker.addEventListener('message', handleMessage);
        worker.addEventListener('error', handleError);

        // Clone the buffer so re-runs keep extractedWavRef intact
        const wavCopy = wavBytes.slice(0);
        worker.postMessage(
          {
            type: 'process',
            wavBytes: wavCopy,
            modelId: selectedModelId,
            strength,
            polishPreset,
            allowWasmFallbackForPro,
          },
          [wavCopy]
        );
      });

      if (cancelledRef.current) return;

      const cleanedWavBlob = new Blob([workerResult.cleanedWavBytes], { type: 'audio/wav' });
      const cleanedWavUrl = URL.createObjectURL(cleanedWavBlob);

      let remuxedMp4Blob: Blob | undefined;
      let remuxedMp4Url: string | undefined;

      // 3. Lossless `-c:v copy` remux back into MP4 for video uploads
      if (media.isVideo) {
        setProgress({
          stage: 'exporting',
          progress: 0.85,
          message: 'Remuxing cleaned audio onto original video (-c:v copy)',
          activeProvider: workerResult.metrics.providerUsed,
          elapsedMs: performance.now() - startedAt,
        });
        try {
          remuxedMp4Blob = await remuxVideoWithCleanedAudio(
            media.file,
            cleanedWavBlob,
            (fraction, detail) => {
              if (cancelledRef.current) return;
              setProgress({
                stage: 'exporting',
                progress: 0.85 + fraction * 0.14,
                message: 'Remuxing cleaned audio onto original video',
                detail,
                activeProvider: workerResult.metrics.providerUsed,
                elapsedMs: performance.now() - startedAt,
              });
            }
          );
          remuxedMp4Url = URL.createObjectURL(remuxedMp4Blob);
        } catch (muxErr) {
          setRemuxError(
            muxErr instanceof Error
              ? muxErr.message
              : 'Lossless video remux failed. You can still download the cleaned .wav audio.'
          );
        }
      }

      if (cancelledRef.current) return;

      setResult({
        cleanedWavBlob,
        cleanedWavUrl,
        remuxedMp4Blob,
        remuxedMp4Url,
        originalPeaks: workerResult.originalPeaks,
        cleanedPeaks: workerResult.cleanedPeaks,
        metrics: {
          ...workerResult.metrics,
          processingSeconds: (performance.now() - startedAt) / 1000,
        },
      });
      setProgress({
        stage: 'done',
        progress: 1,
        message: 'Ready to preview and export',
        activeProvider: workerResult.metrics.providerUsed,
        elapsedMs: performance.now() - startedAt,
      });
      uiSound.success();

      void refreshCacheStatuses();
    } catch (err) {
      if (!cancelledRef.current) {
        setProgress({
          stage: 'error',
          progress: 0,
          message: 'Processing failed',
          elapsedMs: performance.now() - startedAt,
        });
        setErrorMessage(
          err instanceof Error ? err.message : 'Something went wrong while cleaning this file.'
        );
        uiSound.error();
      }
    }
  }, [
    media,
    isProcessing,
    selectedModelId,
    webGpu.supported,
    allowWasmFallbackForPro,
    strength,
    polishPreset,
    refreshCacheStatuses,
  ]);

  // Track which section is currently in view for the floating navbar pill highlight
  useEffect(() => {
    const onScroll = () => {
      const footerEl = document.getElementById('about');
      if (footerEl) {
        const rect = footerEl.getBoundingClientRect();
        if (rect.top < window.innerHeight * 0.55) {
          setActiveNav('about');
          return;
        }
      }
      setActiveNav('home');
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleConfirmGoHome = useCallback(() => {
    cancelledRef.current = true;
    workerRef.current?.postMessage({ type: 'cancel' });
    setShowLeaveConfirm(false);
    setMedia(null);
    setResult(null);
    setErrorMessage(null);
    setRemuxError(null);
    setProgress(IDLE_PROGRESS);
    extractedWavRef.current = null;
    setActiveNav('home');
    uiSound.close();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleNavClick = useCallback(
    (section: 'home' | 'about') => {
      if (section === 'home') {
        if (media) {
          uiSound.open();
          setShowLeaveConfirm(true);
          return;
        }
        uiSound.click();
        setActiveNav('home');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      uiSound.click();
      setActiveNav('about');
      const el = document.getElementById('about');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    },
    [media]
  );

  // Allow Esc to dismiss the leave confirmation dialog
  useEffect(() => {
    if (!showLeaveConfirm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        uiSound.close();
        setShowLeaveConfirm(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showLeaveConfirm]);

  return (
    <div className="app-shell" id="top">
      <div className="page-bg-waves" aria-hidden="true">
        <PatternWaves
          preset="ocean"
          color={themeState.theme === 'dark' ? '#e6cca3' : '#18181b'}
          backgroundColor="transparent"
          opacity={themeState.theme === 'dark' ? 0.55 : 0.48}
          fade="edges"
          interactive
          cursorSize={50}
          cursorStrength={0.3}
          wave="swell"
          spacing={10}
          markSize={0.9}
          depth={0.4}
          light={-26}
          shine={1}
          contrast={1.35}
          speed={0.3}
          direction={100}
          paused={demoPlaying}
        />
      </div>
      <div className="floating-nav-wrap">
        <header className="topbar floating-nav">
          <div className="floating-nav-inner">
            <a
              href="#top"
              className="brand-lockup"
              onClick={(e) => {
                e.preventDefault();
                handleNavClick('home');
              }}
              aria-label="HushMux home"
            >
              <img
                src="/logo.png"
                alt="HushMux"
                className="brand-logo"
                width={44}
                height={32}
              />
            </a>

            <nav className="nav-pills" aria-label="Primary navigation">
              <button
                type="button"
                className={`nav-pill${activeNav === 'home' ? ' is-active' : ''}`}
                onClick={() => handleNavClick('home')}
              >
                Home
              </button>
              <button
                type="button"
                className={`nav-pill${activeNav === 'about' ? ' is-active' : ''}`}
                onClick={() => handleNavClick('about')}
              >
                About
              </button>
            </nav>

            <div className="topbar-right">
              <span
                className="nav-saved-pill"
                title="AI models stay saved on your device after the first run. No re-downloading needed."
              >
                <HardDrive size={13} strokeWidth={1.6} aria-hidden="true" />
                <span>Saved locally</span>
              </span>
              {totalCachedBytes > 0 && (
                <button
                  type="button"
                  className="btn btn--ghost btn--compact nav-cache-btn"
                  disabled={isProcessing}
                  onClick={handleClearCache}
                  title={`Delete cached model weights (${formatBytes(totalCachedBytes)})`}
                  aria-label={`Clear cache (${formatBytes(totalCachedBytes)})`}
                >
                  <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
                  <span className="num">{formatBytes(totalCachedBytes)}</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn--secondary btn--icon btn--theme"
                onClick={handleToggleTheme}
                aria-label={themeState.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={themeState.theme === 'dark' ? 'Switch to light mode (Dawn)' : 'Switch to dark mode (Two in the morning)'}
              >
                {themeState.theme === 'dark' ? (
                  <Sun size={16} strokeWidth={1.6} aria-hidden="true" />
                ) : (
                  <Moon size={16} strokeWidth={1.6} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </header>
      </div>

      <main className="container workspace">
        <DropZone
          media={media}
          disabled={isProcessing}
          errorMessage={!media ? errorMessage : null}
          onFileSelected={handleFileSelected}
          onRenameMedia={handleRenameMedia}
          onGenerateTestClip={handleGenerateTestClip}
          onClearMedia={handleClearMedia}
          onDemoPlayingChange={setDemoPlaying}
        />

        {media && errorMessage && (
          <div className="inline-alert is-error" role="alert">
            <TriangleAlert size={16} strokeWidth={1.6} aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {media && (
          <div className="workbench-grid">
            <div className="stage-column">
              <WaveformABPlayer media={media} result={result} />

              {progress.stage !== 'idle' && progress.stage !== 'error' && (
                <ProcessingLog progress={progress} />
              )}

              {result && (
                <ExportBar media={media} result={result} remuxError={remuxError} />
              )}
            </div>

            <aside className="inspector-column" aria-label="Processing configuration">
              <ModelSelector
                selectedModelId={selectedModelId}
                onSelectModel={setSelectedModelId}
                webGpu={webGpu}
                cacheStatuses={cacheStatuses}
                allowWasmFallbackForPro={allowWasmFallbackForPro}
                onToggleWasmFallback={setAllowWasmFallbackForPro}
                disabled={isProcessing}
              />

              <ControlsBar
                strength={strength}
                onStrengthChange={setStrength}
                polishPreset={polishPreset}
                onPolishPresetChange={setPolishPreset}
                isProcessing={isProcessing}
                canProcess={Boolean(media)}
                hasResult={Boolean(result)}
                onProcess={handleProcess}
                onCancel={handleCancel}
              />
            </aside>
          </div>
        )}
      </main>

      <Footer />
      <BootLoader />

      {showLeaveConfirm && (
        <div
          className="upi-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-dialog-title"
          onClick={() => {
            uiSound.close();
            setShowLeaveConfirm(false);
          }}
        >
          <div className="confirm-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="leave-dialog-title" className="confirm-title">
              Go back to Home?
            </h2>
            <p className="confirm-copy">
              Your current file and cleaned audio will be cleared.
            </p>
            <div className="confirm-actions">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => {
                  uiSound.close();
                  setShowLeaveConfirm(false);
                }}
              >
                Stay here
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleConfirmGoHome}
              >
                Go home
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;

/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web';
import { fetchWithCacheProgress, formatBytes } from '../engines/cache';
import { DeepFilterNet3Wasm } from '../engines/deepFilterEngine';
import {
  applyBroadcastPolish,
  blendDryWet,
  decodeWavToMono,
  encodeWav16BitMono,
  estimateNoiseFloorReductionDb,
  extractWaveformPeaks,
  measureLufs,
  measurePeakDb,
  measureRmsDb,
  resampleAudio,
} from '../engines/dspUtils';
import { MODEL_SPECS, ORT_WASM_CDN_BASE_URL } from '../engines/engineRegistry';
import {
  MOSS_NUM_FRAMES,
  MOSS_WINDOW_SAMPLES,
  MossFormer2Dsp,
} from '../engines/mossformerDsp';
import type {
  AudioMetrics,
  ExecutionProvider,
  ModelId,
  PolishPreset,
  ProcessingStage,
} from '../types/media';

interface StartMessage {
  type: 'process';
  wavBytes: ArrayBuffer;
  modelId: ModelId;
  strength: number; // 0..100
  polishPreset: PolishPreset;
  allowWasmFallbackForPro: boolean;
}

interface CancelMessage {
  type: 'cancel';
}

type WorkerInMessage = StartMessage | CancelMessage;

interface ProgressOut {
  type: 'progress';
  stage: ProcessingStage;
  progress: number;
  message: string;
  activeProvider?: ExecutionProvider;
  elapsedMs: number;
  detail?: string;
}

interface ResultOut {
  type: 'result';
  cleanedWavBytes: ArrayBuffer;
  originalPeaks: Float32Array;
  cleanedPeaks: Float32Array;
  metrics: AudioMetrics;
}

interface ErrorOut {
  type: 'error';
  message: string;
  cancelled?: boolean;
}

let activeAbort: AbortController | null = null;
let cachedOrtSession: { modelId: ModelId; provider: ExecutionProvider; session: ort.InferenceSession } | null = null;
let cachedDfWasmBytes: ArrayBuffer | null = null;
let cachedDfModelBytes: ArrayBuffer | null = null;

function post(msg: ProgressOut | ResultOut | ErrorOut, transfer: Transferable[] = []): void {
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg, transfer);
}

function configureOrt(): void {
  ort.env.wasm.wasmPaths = ORT_WASM_CDN_BASE_URL;
  const hw = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
  ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, Math.max(1, hw)) : 1;
  ort.env.wasm.simd = true;
}

async function createOrtSession(
  modelId: ModelId,
  modelBytes: ArrayBuffer,
  allowWasmFallback: boolean
): Promise<{ session: ort.InferenceSession; provider: ExecutionProvider }> {
  if (cachedOrtSession && cachedOrtSession.modelId === modelId) {
    return { session: cachedOrtSession.session, provider: cachedOrtSession.provider };
  }

  if (cachedOrtSession) {
    await cachedOrtSession.session.release?.().catch(() => {});
    cachedOrtSession = null;
  }

  configureOrt();

  const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
  const buffer = new Uint8Array(modelBytes);

  if (hasWebGpu) {
    try {
      const session = await ort.InferenceSession.create(buffer, {
        executionProviders: ['webgpu'],
        graphOptimizationLevel: 'all',
      });
      cachedOrtSession = { modelId, provider: 'webgpu', session };
      return { session, provider: 'webgpu' };
    } catch (gpuErr) {
      if (!allowWasmFallback) {
        throw new Error(
          `WebGPU failed to initialize ${MODEL_SPECS[modelId].name}. Enable WASM fallback or switch to DeepFilterNet3.`
        );
      }
      console.warn('WebGPU session creation failed, falling back to WASM:', gpuErr);
    }
  }

  if (!hasWebGpu && !allowWasmFallback) {
    throw new Error(
      `WebGPU is unavailable in this browser. Enable slow WASM fallback or switch to DeepFilterNet3.`
    );
  }

  const session = await ort.InferenceSession.create(buffer, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
  cachedOrtSession = { modelId, provider: 'wasm', session };
  return { session, provider: 'wasm' };
}

async function runMossFormer2(
  session: ort.InferenceSession,
  audio48k: Float32Array,
  onProgress: (fraction: number, detail?: string) => void,
  signal: AbortSignal
): Promise<Float32Array> {
  const dsp = new MossFormer2Dsp();
  const win = MOSS_WINDOW_SAMPLES; // 192,000 samples (4.0 s)
  const overlap = 48000; // 1.0 s overlap
  const hop = win - overlap; // 3.0 s step

  const inputName = session.inputNames[0] ?? 'fbanks';
  const outputName = session.outputNames[0] ?? 'mask';

  if (audio48k.length <= win) {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    const padded = new Float32Array(win);
    padded.set(audio48k);
    onProgress(0.15, 'Extracting 60-bin mel filterbanks');
    const feats = dsp.extractFeatures(padded);
    const stft = dsp.stft(padded);
    onProgress(0.45, 'Running MossFormer2 inference');
    const tensor = new ort.Tensor('float32', feats, [1, MOSS_NUM_FRAMES, 180]);
    const results = await session.run({ [inputName]: tensor });
    const mask = results[outputName].data as Float32Array;
    onProgress(0.85, 'Synthesizing cleaned 48 kHz audio');
    const restored = dsp.applyMaskAndIstft(stft.real, stft.imag, mask);
    onProgress(1, 'Done');
    return restored.slice(0, audio48k.length);
  }

  const out = new Float32Array(audio48k.length);
  const weightSum = new Float32Array(audio48k.length);
  const totalChunks = Math.max(1, Math.ceil((audio48k.length - overlap) / hop));
  const chunkBuf = new Float32Array(win);

  for (let c = 0; c < totalChunks; c++) {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    const start = c * hop;
    const validLen = Math.min(win, audio48k.length - start);
    chunkBuf.fill(0);
    chunkBuf.set(audio48k.subarray(start, start + validLen));

    onProgress(c / totalChunks, `Chunk ${c + 1} of ${totalChunks}`);
    const feats = dsp.extractFeatures(chunkBuf);
    const stft = dsp.stft(chunkBuf);
    const tensor = new ort.Tensor('float32', feats, [1, MOSS_NUM_FRAMES, 180]);
    const results = await session.run({ [inputName]: tensor });
    const mask = results[outputName].data as Float32Array;
    const restored = dsp.applyMaskAndIstft(stft.real, stft.imag, mask);

    for (let i = 0; i < validLen; i++) {
      let w = 1;
      if (c > 0 && i < overlap) {
        w = 0.5 * (1 - Math.cos((Math.PI * i) / overlap));
      } else if (c < totalChunks - 1 && i >= hop) {
        const j = win - 1 - i;
        w = 0.5 * (1 - Math.cos((Math.PI * j) / overlap));
      }
      out[start + i] += restored[i] * w;
      weightSum[start + i] += w;
    }
    onProgress((c + 1) / totalChunks, `Chunk ${c + 1} of ${totalChunks}`);
  }

  for (let i = 0; i < out.length; i++) {
    if (weightSum[i] > 1e-6) out[i] /= weightSum[i];
  }
  return out;
}

async function runFrcrn(
  session: ort.InferenceSession,
  audio48k: Float32Array,
  onProgress: (fraction: number, detail?: string) => void,
  signal: AbortSignal
): Promise<Float32Array> {
  onProgress(0.05, 'Resampling 48 kHz to 16 kHz');
  const audio16k = resampleAudio(audio48k, 48000, 16000);
  const inputName = session.inputNames[0] ?? 'noisy';
  const outputName = session.outputNames[0] ?? 'enhanced';

  const win = 16000 * 8; // 8-second chunks keep memory small & progress responsive
  const overlap = 16000 * 1;
  const hop = win - overlap;

  let clean16k: Float32Array;
  if (audio16k.length <= win) {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    onProgress(0.3, 'Running FRCRN inference');
    const tensor = new ort.Tensor('float32', audio16k, [1, audio16k.length]);
    const results = await session.run({ [inputName]: tensor });
    clean16k = (results[outputName].data as Float32Array).slice(0, audio16k.length);
  } else {
    clean16k = new Float32Array(audio16k.length);
    const weightSum = new Float32Array(audio16k.length);
    const totalChunks = Math.max(1, Math.ceil((audio16k.length - overlap) / hop));

    for (let c = 0; c < totalChunks; c++) {
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      const start = c * hop;
      const end = Math.min(audio16k.length, start + win);
      const segment = audio16k.slice(start, end);

      onProgress(0.1 + 0.8 * (c / totalChunks), `Chunk ${c + 1} of ${totalChunks}`);
      const tensor = new ort.Tensor('float32', segment, [1, segment.length]);
      const results = await session.run({ [inputName]: tensor });
      const enhanced = results[outputName].data as Float32Array;

      const len = segment.length;
      for (let i = 0; i < len; i++) {
        let w = 1;
        if (c > 0 && i < overlap) {
          w = 0.5 * (1 - Math.cos((Math.PI * i) / overlap));
        } else if (c < totalChunks - 1 && i >= len - overlap) {
          const j = len - 1 - i;
          w = 0.5 * (1 - Math.cos((Math.PI * j) / overlap));
        }
        clean16k[start + i] += enhanced[i] * w;
        weightSum[start + i] += w;
      }
    }

    for (let i = 0; i < clean16k.length; i++) {
      if (weightSum[i] > 1e-6) clean16k[i] /= weightSum[i];
    }
  }

  onProgress(0.92, 'Upsampling 16 kHz back to 48 kHz');
  const upsampled = resampleAudio(clean16k, 16000, 48000);
  const aligned = new Float32Array(audio48k.length);
  aligned.set(upsampled.subarray(0, Math.min(upsampled.length, audio48k.length)));
  onProgress(1, 'Done');
  return aligned;
}

async function handleProcess(msg: StartMessage): Promise<void> {
  activeAbort?.abort();
  const abort = new AbortController();
  activeAbort = abort;
  const startedAt = performance.now();
  const spec = MODEL_SPECS[msg.modelId];

  const report = (
    stage: ProcessingStage,
    progress: number,
    message: string,
    extra?: { activeProvider?: ExecutionProvider; detail?: string }
  ) => {
    post({
      type: 'progress',
      stage,
      progress: Math.max(0, Math.min(1, progress)),
      message,
      activeProvider: extra?.activeProvider,
      detail: extra?.detail,
      elapsedMs: performance.now() - startedAt,
    });
  };

  try {
    // 1. Decode extracted WAV inside worker
    report('extracting', 0.9, 'Parsing 48 kHz PCM audio buffer');
    const decoded = decodeWavToMono(msg.wavBytes);
    const original48k =
      decoded.sampleRate === 48000
        ? decoded.samples
        : resampleAudio(decoded.samples, decoded.sampleRate, 48000);

    // 2. Load & cache model weights
    let providerUsed: ExecutionProvider = 'wasm';
    let denoisedRaw48k: Float32Array;

    if (msg.modelId === 'deepfilternet3') {
      report('loading-model', 0.1, 'Loading DeepFilterNet3 WASM runtime', {
        activeProvider: 'wasm',
      });
      if (!cachedDfWasmBytes) {
        cachedDfWasmBytes = await fetchWithCacheProgress(
          spec.wasmUrl!,
          spec.runtimeSizeBytes ?? 14_643_565,
          (p) => {
            report(
              'loading-model',
              p.fraction * 0.6,
              p.fromCache ? 'Loaded WASM runtime from cache' : 'Downloading WASM runtime',
              {
                activeProvider: 'wasm',
                detail: `${formatBytes(p.loadedBytes)} / ${formatBytes(p.totalBytes)}`,
              }
            );
          },
          abort.signal
        );
      }
      if (!cachedDfModelBytes) {
        cachedDfModelBytes = await fetchWithCacheProgress(
          spec.modelUrl,
          7_983_136,
          (p) => {
            report(
              'loading-model',
              0.6 + p.fraction * 0.35,
              p.fromCache ? 'Loaded DeepFilterNet3 weights from cache' : 'Downloading DeepFilterNet3 weights',
              {
                activeProvider: 'wasm',
                detail: `${formatBytes(p.loadedBytes)} / ${formatBytes(p.totalBytes)}`,
              }
            );
          },
          abort.signal
        );
      }

      report('loading-model', 0.96, 'Initializing DeepFilterNet3 state', {
        activeProvider: 'wasm',
      });
      const df = await DeepFilterNet3Wasm.create(cachedDfWasmBytes, cachedDfModelBytes, 100);
      try {
        report('denoising', 0, 'Running DeepFilterNet3 (48 kHz WASM)', {
          activeProvider: 'wasm',
        });
        denoisedRaw48k = df.processBuffer(
          original48k,
          (frac) => {
            report('denoising', frac, 'Denoising audio locally', {
              activeProvider: 'wasm',
              detail: `${Math.round(frac * 100)}% of ${ (original48k.length / 48000).toFixed(1) } s`,
            });
          },
          abort.signal
        );
      } finally {
        df.dispose();
      }
    } else {
      report('loading-model', 0.05, `Loading ${spec.name}`, {
        activeProvider: spec.preferredProviders[0],
      });
      const modelBytes = await fetchWithCacheProgress(
        spec.modelUrl,
        spec.downloadSizeBytes,
        (p) => {
          report(
            'loading-model',
            p.fraction * 0.85,
            p.fromCache
              ? `Loaded ${spec.shortName} from local cache`
              : `Downloading ${spec.shortName} (cached after first run)`,
            {
              detail: `${formatBytes(p.loadedBytes)} / ${formatBytes(p.totalBytes)}`,
            }
          );
        },
        abort.signal
      );

      report('loading-model', 0.9, `Compiling ${spec.shortName} session`);
      const { session, provider } = await createOrtSession(
        msg.modelId,
        modelBytes,
        msg.allowWasmFallbackForPro
      );
      providerUsed = provider;

      report(
        'denoising',
        0,
        `Denoising with ${spec.shortName} (${provider === 'webgpu' ? 'WebGPU' : 'WASM'})`,
        { activeProvider: provider }
      );

      if (msg.modelId === 'mossformer2') {
        denoisedRaw48k = await runMossFormer2(
          session,
          original48k,
          (frac, detail) => {
            report('denoising', frac, `Denoising with MossFormer2 (${provider === 'webgpu' ? 'WebGPU' : 'WASM'})`, {
              activeProvider: provider,
              detail,
            });
          },
          abort.signal
        );
      } else {
        denoisedRaw48k = await runFrcrn(
          session,
          original48k,
          (frac, detail) => {
            report('denoising', frac, `Denoising with FRCRN (${provider === 'webgpu' ? 'WebGPU' : 'WASM'})`, {
              activeProvider: provider,
              detail,
            });
          },
          abort.signal
        );
      }
    }

    if (abort.signal.aborted) throw new DOMException('Cancelled', 'AbortError');

    // 3. Dry/Wet blend
    report('polishing', 0.2, `Blending dry/wet at ${msg.strength}%`, {
      activeProvider: providerUsed,
    });
    const blended = blendDryWet(original48k, denoisedRaw48k, msg.strength / 100);

    // 4. Broadcast Polish chain
    report(
      'polishing',
      0.65,
      msg.polishPreset === 'off'
        ? 'Skipping Broadcast Polish'
        : msg.polishPreset === 'podcast-16'
          ? 'Applying Podcast chain (-16 LUFS)'
          : 'Applying Reels chain (-14 LUFS)',
      { activeProvider: providerUsed }
    );
    const final48k = applyBroadcastPolish(blended, 48000, msg.polishPreset);

    // 5. Metrics + waveform peaks + WAV export
    report('exporting', 0.4, 'Computing waveform peaks & loudness metrics', {
      activeProvider: providerUsed,
    });
    const originalPeaks = extractWaveformPeaks(original48k, 420);
    const cleanedPeaks = extractWaveformPeaks(final48k, 420);
    const metrics: AudioMetrics = {
      originalRmsDb: measureRmsDb(original48k),
      cleanedRmsDb: measureRmsDb(final48k),
      noiseFloorReductionDb: estimateNoiseFloorReductionDb(original48k, blended, 48000),
      outputLufs: measureLufs(final48k, 48000),
      outputPeakDb: measurePeakDb(final48k),
      processingSeconds: (performance.now() - startedAt) / 1000,
      sampleRate: 48000,
      durationSeconds: original48k.length / 48000,
      providerUsed,
    };

    report('exporting', 0.8, 'Encoding 16-bit PCM WAV', {
      activeProvider: providerUsed,
    });
    const wavBytes = encodeWav16BitMono(final48k, 48000);
    const wavBuffer = wavBytes.buffer.slice(wavBytes.byteOffset, wavBytes.byteOffset + wavBytes.byteLength);

    post(
      {
        type: 'result',
        cleanedWavBytes: wavBuffer as ArrayBuffer,
        originalPeaks,
        cleanedPeaks,
        metrics,
      },
      [wavBuffer as ArrayBuffer, originalPeaks.buffer, cleanedPeaks.buffer]
    );
  } catch (err) {
    const isCancelled = err instanceof DOMException && err.name === 'AbortError';
    post({
      type: 'error',
      message: isCancelled
        ? 'Processing cancelled.'
        : err instanceof Error
          ? err.message
          : 'An unexpected error occurred while processing.',
      cancelled: isCancelled,
    });
  } finally {
    if (activeAbort === abort) activeAbort = null;
  }
}

(self as unknown as DedicatedWorkerGlobalScope).onmessage = (ev: MessageEvent<WorkerInMessage>) => {
  const data = ev.data;
  if (data.type === 'cancel') {
    activeAbort?.abort();
    return;
  }
  if (data.type === 'process') {
    void handleProcess(data);
  }
};

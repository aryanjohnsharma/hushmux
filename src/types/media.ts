export type ModelId = 'deepfilternet3' | 'mossformer2' | 'frcrn';

export type ModelTier = 'standard' | 'pro' | 'remote-studio';

export type PolishPreset = 'off' | 'podcast-16' | 'reels-14';

export type ProcessingStage =
  | 'idle'
  | 'extracting'
  | 'loading-model'
  | 'denoising'
  | 'polishing'
  | 'exporting'
  | 'done'
  | 'error';

export type ExecutionProvider = 'wasm' | 'webgpu' | 'remote';

export interface MediaFileInfo {
  file: File;
  name: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  isVideo: boolean;
  durationSeconds: number;
  sampleRate: number;
  channels: number;
  objectUrl: string;
  hasAudioTrack: boolean;
  audioCodecLabel?: string;
}

export interface ModelSpec {
  id: ModelId;
  name: string;
  shortName: string;
  tier: Exclude<ModelTier, 'remote-studio'>;
  sampleRate: 16000 | 48000;
  downloadSizeBytes: number;
  runtimeSizeBytes?: number;
  downloadLabel: string;
  speedLabel: string;
  deviceLabel: string;
  description: string;
  license: string;
  sourceLabel: string;
  preferredProviders: ExecutionProvider[];
  requiresWebGpuHint: boolean;
  modelUrl: string;
  wasmUrl?: string;
}

export interface CacheStatus {
  cached: boolean;
  bytes: number;
}

export interface ProcessingConfig {
  modelId: ModelId;
  strength: number; // 0 to 100
  polishPreset: PolishPreset;
  allowWasmFallbackForPro: boolean;
}

export interface ProcessingProgress {
  stage: ProcessingStage;
  progress: number; // 0 to 1
  message: string;
  activeProvider?: ExecutionProvider;
  elapsedMs: number;
  detail?: string;
}

export interface AudioMetrics {
  originalRmsDb: number;
  cleanedRmsDb: number;
  noiseFloorReductionDb: number;
  outputLufs: number;
  outputPeakDb: number;
  processingSeconds: number;
  sampleRate: number;
  durationSeconds: number;
  providerUsed: ExecutionProvider;
}

export interface ProcessingResult {
  cleanedWavBlob: Blob;
  cleanedWavUrl: string;
  remuxedMp4Blob?: Blob;
  remuxedMp4Url?: string;
  originalPeaks: Float32Array;
  cleanedPeaks: Float32Array;
  metrics: AudioMetrics;
}

export interface WebGpuInfo {
  supported: boolean;
  adapterName?: string;
  isMobile: boolean;
  reason?: string;
}

/**
 * Shared engine interface designed so a future v2 serverless GPU
 * "Studio Enhance" adapter (e.g. Resemble Enhance) plugs in cleanly
 * without changing UI or pipeline orchestration.
 */
export interface DenoiserEngineInput {
  audio48k: Float32Array;
  strength: number; // 0..1
  onProgress: (fraction: number, detail?: string) => void;
  signal?: AbortSignal;
}

export interface DenoiserEngineOutput {
  audio48k: Float32Array;
  providerUsed: ExecutionProvider;
}

export interface DenoiserEngine {
  readonly id: string;
  readonly tier: ModelTier;
  readonly label: string;
  isAvailable(): Promise<boolean>;
  denoise(input: DenoiserEngineInput): Promise<DenoiserEngineOutput>;
  dispose(): void;
}

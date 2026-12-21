import type { ModelSpec } from '../types/media';

export const MODEL_SPECS: Record<ModelSpec['id'], ModelSpec> = {
  deepfilternet3: {
    id: 'deepfilternet3',
    name: 'DeepFilterNet3',
    shortName: 'DFNet3',
    tier: 'standard',
    sampleRate: 48000,
    downloadSizeBytes: 7_983_136 + 14_643_565,
    runtimeSizeBytes: 14_643_565,
    downloadLabel: '22 MB local WASM',
    speedLabel: 'Fast CPU',
    deviceLabel: 'All browsers',
    description:
      '48 kHz full-band speech denoiser running locally via WebAssembly. Best default for voiceovers, calls, and mobile browsers.',
    license: 'Apache-2.0 / MIT',
    sourceLabel: 'Bundled locally',
    preferredProviders: ['wasm'],
    requiresWebGpuHint: false,
    modelUrl: '/models/deepfilternet/DeepFilterNet3_onnx.tar.gz',
    wasmUrl: '/models/deepfilternet/df_bg.wasm',
  },
  mossformer2: {
    id: 'mossformer2',
    name: 'MossFormer2 48 kHz',
    shortName: 'MossFormer2',
    tier: 'pro',
    sampleRate: 48000,
    downloadSizeBytes: 94_268_636,
    downloadLabel: '94 MB INT8',
    speedLabel: 'Heavy desktop',
    deviceLabel: 'WebGPU / WASM',
    description:
      'Full-band 48 kHz INT8 model from ClearerVoice-Studio. Strongest separation on harsh background noise and light room echo.',
    license: 'Apache-2.0',
    sourceLabel: 'Hugging Face (cached)',
    preferredProviders: ['webgpu', 'wasm'],
    requiresWebGpuHint: true,
    modelUrl: 'https://huggingface.co/ipsilondev/MossFormer2-SE-48K-ONNX/resolve/main/model.onnx',
  },
  frcrn: {
    id: 'frcrn',
    name: 'FRCRN 16 kHz',
    shortName: 'FRCRN',
    tier: 'pro',
    sampleRate: 16000,
    downloadSizeBytes: 57_480_770,
    downloadLabel: '57 MB FP32',
    speedLabel: 'Moderate desktop',
    deviceLabel: 'WebGPU / WASM',
    description:
      'Lighter Pro download (ClearerVoice-Studio). End-to-end waveform denoiser tuned for speech at 16 kHz, upsampled back to 48 kHz.',
    license: 'Apache-2.0',
    sourceLabel: 'Hugging Face (cached)',
    preferredProviders: ['webgpu', 'wasm'],
    requiresWebGpuHint: true,
    modelUrl: 'https://huggingface.co/OpenVoiceOS-Model-Exports/frcrn/resolve/main/frcrn.onnx',
  },
};

export const MODEL_LIST: ModelSpec[] = [
  MODEL_SPECS.deepfilternet3,
  MODEL_SPECS.mossformer2,
  MODEL_SPECS.frcrn,
];

export const PRO_MODELS: ModelSpec[] = [MODEL_SPECS.mossformer2, MODEL_SPECS.frcrn];

export const SUPPORTED_AUDIO_EXTENSIONS = ['wav', 'mp3', 'm4a', 'aac', 'flac', 'ogg'];
export const SUPPORTED_VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm', 'mkv'];
export const ACCEPT_ATTRIBUTE = [
  ...SUPPORTED_AUDIO_EXTENSIONS.map((e) => `.${e}`),
  ...SUPPORTED_VIDEO_EXTENSIONS.map((e) => `.${e}`),
  'audio/*',
  'video/*',
].join(',');

export const FFMPEG_CORE_BASE_URL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm';
export const ORT_WASM_CDN_BASE_URL = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
export const CACHE_NAME = 'hushmux-models-v1';

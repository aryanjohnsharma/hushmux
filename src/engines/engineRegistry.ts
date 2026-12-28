import type { ModelSpec } from '../types/media';

export const MODEL_SPECS: Record<ModelSpec['id'], ModelSpec> = {
  deepfilternet3: {
    id: 'deepfilternet3',
    name: 'Everyday Clean',
    shortName: 'DeepFilterNet3',
    tier: 'standard',
    sampleRate: 48000,
    downloadSizeBytes: 7_983_136 + 14_643_565,
    runtimeSizeBytes: 14_643_565,
    downloadLabel: '22 MB once',
    speedLabel: 'Fast',
    deviceLabel: 'All devices',
    description: 'Best for most videos, fans, and room noise.',
    license: 'Apache-2.0 / MIT',
    sourceLabel: 'Bundled locally',
    preferredProviders: ['wasm'],
    requiresWebGpuHint: false,
    modelUrl: '/models/deepfilternet/DeepFilterNet3_onnx.tar.gz',
    wasmUrl: '/models/deepfilternet/df_bg.wasm',
  },
  mossformer2: {
    id: 'mossformer2',
    name: 'Studio Clean',
    shortName: 'MossFormer2',
    tier: 'pro',
    sampleRate: 48000,
    downloadSizeBytes: 94_268_636,
    downloadLabel: '94 MB once',
    speedLabel: 'Slower',
    deviceLabel: 'Best on laptop',
    description: 'Strongest cleanup for loud noise or room echo.',
    license: 'Apache-2.0',
    sourceLabel: 'Hugging Face (cached)',
    preferredProviders: ['webgpu', 'wasm'],
    requiresWebGpuHint: true,
    modelUrl: 'https://huggingface.co/ipsilondev/MossFormer2-SE-48K-ONNX/resolve/main/model.onnx',
  },
  frcrn: {
    id: 'frcrn',
    name: 'Voice Clean',
    shortName: 'FRCRN',
    tier: 'pro',
    sampleRate: 16000,
    downloadSizeBytes: 57_480_770,
    downloadLabel: '57 MB once',
    speedLabel: 'Medium',
    deviceLabel: 'Best on laptop',
    description: 'Lighter option tuned just for speaking voices.',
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

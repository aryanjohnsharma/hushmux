import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import { FFMPEG_CORE_BASE_URL } from './engineRegistry';

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoading: Promise<FFmpeg> | null = null;

async function ensureFfmpeg(onLog?: (msg: string) => void): Promise<FFmpeg> {
  if (ffmpegInstance?.loaded) return ffmpegInstance;
  if (ffmpegLoading) return ffmpegLoading;

  ffmpegLoading = (async () => {
    const ffmpeg = new FFmpeg();
    ffmpeg.on('log', ({ message }) => {
      if (onLog && message) onLog(message);
    });

    const coreURL = await toBlobURL(
      `${FFMPEG_CORE_BASE_URL}/ffmpeg-core.js`,
      'text/javascript'
    );
    const wasmURL = await toBlobURL(
      `${FFMPEG_CORE_BASE_URL}/ffmpeg-core.wasm`,
      'application/wasm'
    );

    await ffmpeg.load({ coreURL, wasmURL });
    ffmpegInstance = ffmpeg;
    return ffmpeg;
  })();

  try {
    return await ffmpegLoading;
  } catch (err) {
    ffmpegLoading = null;
    throw err;
  }
}

function safeExt(filename: string, fallback: string): string {
  const parts = filename.toLowerCase().split('.');
  const ext = parts.length > 1 ? parts.pop() : '';
  return ext && /^[a-z0-9]{2,5}$/.test(ext) ? ext : fallback;
}

/**
 * Extracts mono 48 kHz 16-bit PCM WAV from any uploaded audio or video file.
 * Runs fully client-side inside `@ffmpeg/ffmpeg` WASM.
 */
export async function extractAudioToWav48k(
  file: File,
  onProgress?: (fraction: number, detail?: string) => void
): Promise<ArrayBuffer> {
  const ffmpeg = await ensureFfmpeg();
  const ext = safeExt(file.name, 'bin');
  const inName = `input_${Date.now()}.${ext}`;
  const outName = `extracted_${Date.now()}.wav`;

  const progressHandler = ({ progress }: { progress: number }) => {
    onProgress?.(Math.max(0, Math.min(1, progress)));
  };
  ffmpeg.on('progress', progressHandler);

  try {
    onProgress?.(0.05, 'Reading media into local memory');
    await ffmpeg.writeFile(inName, await fetchFile(file));

    onProgress?.(0.15, 'Decoding audio track to 48 kHz PCM');
    const exitCode = await ffmpeg.exec([
      '-y',
      '-i',
      inName,
      '-vn',
      '-ac',
      '1',
      '-ar',
      '48000',
      '-acodec',
      'pcm_s16le',
      outName,
    ]);

    if (exitCode !== 0) {
      throw new Error('Could not extract an audio track from this file. Verify it contains audio.');
    }

    const data = await ffmpeg.readFile(outName);
    if (!(data instanceof Uint8Array)) {
      throw new Error('Unexpected extraction output from FFmpeg.');
    }
    if (data.byteLength <= 44) {
      throw new Error('The extracted audio track is empty.');
    }

    onProgress?.(1, 'Extraction complete');
    return data.slice().buffer;
  } finally {
    ffmpeg.off('progress', progressHandler);
    await ffmpeg.deleteFile(inName).catch(() => {});
    await ffmpeg.deleteFile(outName).catch(() => {});
  }
}

/**
 * Losslessly remuxes cleaned WAV audio onto the original video stream (`-c:v copy`).
 * Audio is encoded to AAC 192 kbps for universal MP4 playback; video is never re-encoded.
 */
export async function remuxVideoWithCleanedAudio(
  videoFile: File,
  cleanedWavBlob: Blob,
  onProgress?: (fraction: number, detail?: string) => void
): Promise<Blob> {
  const ffmpeg = await ensureFfmpeg();
  const ext = safeExt(videoFile.name, 'mp4');
  const inVideo = `vid_${Date.now()}.${ext}`;
  const inAudio = `clean_${Date.now()}.wav`;
  const outMp4 = `muxed_${Date.now()}.mp4`;

  const progressHandler = ({ progress }: { progress: number }) => {
    onProgress?.(Math.max(0, Math.min(1, progress)));
  };
  ffmpeg.on('progress', progressHandler);

  try {
    onProgress?.(0.1, 'Preparing original video stream');
    await ffmpeg.writeFile(inVideo, await fetchFile(videoFile));
    await ffmpeg.writeFile(inAudio, await fetchFile(cleanedWavBlob));

    onProgress?.(0.35, 'Remuxing with -c:v copy (lossless video)');
    let exitCode = await ffmpeg.exec([
      '-y',
      '-i',
      inVideo,
      '-i',
      inAudio,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      '-shortest',
      '-movflags',
      '+faststart',
      outMp4,
    ]);

    // Some WebM/MKV video codecs (e.g. VP8/VP9/AV1) cannot be copied into MP4 in older FFmpeg builds.
    // Retry once without faststart or fall back with a clear error.
    if (exitCode !== 0) {
      onProgress?.(0.55, 'Retrying MP4 container remux');
      exitCode = await ffmpeg.exec([
        '-y',
        '-i',
        inVideo,
        '-i',
        inAudio,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-shortest',
        outMp4,
      ]);
    }

    if (exitCode !== 0) {
      throw new Error(
        `Could not losslessly copy the .${ext} video codec into an MP4 container. Export the cleaned .wav audio instead, or convert the video to H.264 MP4 first.`
      );
    }

    const output = await ffmpeg.readFile(outMp4);
    if (!(output instanceof Uint8Array) || output.byteLength === 0) {
      throw new Error('Remuxed MP4 output was empty.');
    }

    onProgress?.(1, 'Remux complete');
    return new Blob([output.slice()], { type: 'video/mp4' });
  } finally {
    ffmpeg.off('progress', progressHandler);
    await ffmpeg.deleteFile(inVideo).catch(() => {});
    await ffmpeg.deleteFile(inAudio).catch(() => {});
    await ffmpeg.deleteFile(outMp4).catch(() => {});
  }
}

export function isVideoMimeOrExt(file: File): boolean {
  if (file.type.startsWith('video/')) return true;
  const ext = safeExt(file.name, '');
  return ['mp4', 'mov', 'webm', 'mkv'].includes(ext);
}

/**
 * Probes media metadata cleanly via HTMLMediaElement / AudioContext without server calls.
 */
export async function probeMediaFile(file: File): Promise<{
  durationSeconds: number;
  sampleRate: number;
  channels: number;
  isVideo: boolean;
  objectUrl: string;
}> {
  const isVideo = isVideoMimeOrExt(file);
  const objectUrl = URL.createObjectURL(file);

  const durationSeconds = await new Promise<number>((resolve) => {
    const el = document.createElement(isVideo ? 'video' : 'audio');
    el.preload = 'metadata';
    el.src = objectUrl;
    const cleanup = () => {
      el.removeAttribute('src');
      el.load();
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve(0);
    }, 4000);
    el.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const d = Number.isFinite(el.duration) ? el.duration : 0;
      cleanup();
      resolve(d);
    };
    el.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(0);
    };
  });

  // For audio files we can quickly read sampleRate/channels if browser supports it
  let sampleRate = 48000;
  let channels = 1;
  if (!isVideo && file.size < 40 * 1024 * 1024 && typeof AudioContext !== 'undefined') {
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
      const buf = await file.slice(0, Math.min(file.size, 8 * 1024 * 1024)).arrayBuffer();
      const decoded = await ctx.decodeAudioData(buf);
      sampleRate = decoded.sampleRate || 48000;
      channels = decoded.numberOfChannels || 1;
    } catch {
      // Partial slice or unsupported container (e.g. FLAC/MKV) falls back to FFmpeg during extract.
    } finally {
      await ctx?.close().catch(() => {});
    }
  }

  return { durationSeconds, sampleRate, channels, isVideo, objectUrl };
}

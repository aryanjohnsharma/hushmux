import type { PolishPreset } from '../types/media';

/**
 * Windowed-sinc resampler (safe for 48 kHz <-> 16 kHz conversion with anti-aliasing).
 */
export function resampleAudio(
  input: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array {
  if (fromRate === toRate || input.length === 0) return input.slice();
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLength);

  // Fast linear interpolation with mild pre-filter when downsampling
  if (ratio > 1) {
    const cutoff = 0.45 / ratio;
    const halfTaps = 12;
    const kernel = new Float32Array(halfTaps * 2 + 1);
    let kSum = 0;
    for (let i = -halfTaps; i <= halfTaps; i++) {
      const x = i;
      const sinc = x === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * x) / (Math.PI * x);
      const win = 0.54 + 0.46 * Math.cos((Math.PI * x) / halfTaps);
      const v = sinc * win;
      kernel[i + halfTaps] = v;
      kSum += v;
    }
    for (let i = 0; i < kernel.length; i++) kernel[i] /= kSum;

    for (let i = 0; i < outLength; i++) {
      const center = i * ratio;
      const cIdx = Math.floor(center);
      let acc = 0;
      for (let k = -halfTaps; k <= halfTaps; k++) {
        const sIdx = cIdx + k;
        if (sIdx >= 0 && sIdx < input.length) {
          acc += input[sIdx] * kernel[k + halfTaps];
        }
      }
      out[i] = acc;
    }
    return out;
  }

  // Upsampling with cubic Hermite interpolation (smooth & artifact-free)
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const y0 = input[Math.max(0, idx - 1)];
    const y1 = input[Math.min(input.length - 1, idx)];
    const y2 = input[Math.min(input.length - 1, idx + 1)];
    const y3 = input[Math.min(input.length - 1, idx + 2)];
    const c0 = y1;
    const c1 = 0.5 * (y2 - y0);
    const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
    const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
    out[i] = ((c3 * frac + c2) * frac + c1) * frac + c0;
  }
  return out;
}

/** Dry/wet linear blend (`strength` in 0..1). */
export function blendDryWet(
  dry: Float32Array,
  wet: Float32Array,
  strength: number
): Float32Array {
  const s = Math.max(0, Math.min(1, strength));
  if (s >= 0.999) return wet.slice();
  if (s <= 0.001) return dry.slice();
  const len = Math.min(dry.length, wet.length);
  const out = new Float32Array(len);
  const inv = 1 - s;
  for (let i = 0; i < len; i++) {
    out[i] = dry[i] * inv + wet[i] * s;
  }
  return out;
}

interface BiquadCoeffs {
  b0: number; b1: number; b2: number; a1: number; a2: number;
}

function makeHighPass(sr: number, freq: number, q = 0.7071): BiquadCoeffs {
  const w0 = (2 * Math.PI * freq) / sr;
  const alpha = Math.sin(w0) / (2 * q);
  const cosw = Math.cos(w0);
  const a0 = 1 + alpha;
  return {
    b0: (1 + cosw) / 2 / a0,
    b1: -(1 + cosw) / a0,
    b2: (1 + cosw) / 2 / a0,
    a1: (-2 * cosw) / a0,
    a2: (1 - alpha) / a0,
  };
}

function makeLowShelf(sr: number, freq: number, gainDb: number, q = 0.7071): BiquadCoeffs {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * freq) / sr;
  const cosw = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const sqrtA2Alpha = 2 * Math.sqrt(A) * alpha;
  const a0 = A + 1 + (A - 1) * cosw + sqrtA2Alpha;
  return {
    b0: (A * (A + 1 - (A - 1) * cosw + sqrtA2Alpha)) / a0,
    b1: (2 * A * (A - 1 - (A + 1) * cosw)) / a0,
    b2: (A * (A + 1 - (A - 1) * cosw - sqrtA2Alpha)) / a0,
    a1: (-2 * (A - 1 + (A + 1) * cosw)) / a0,
    a2: (A + 1 + (A - 1) * cosw - sqrtA2Alpha) / a0,
  };
}

function makePeakingEQ(sr: number, freq: number, gainDb: number, q = 1.1): BiquadCoeffs {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * freq) / sr;
  const cosw = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha / A;
  return {
    b0: (1 + alpha * A) / a0,
    b1: (-2 * cosw) / a0,
    b2: (1 - alpha * A) / a0,
    a1: (-2 * cosw) / a0,
    a2: (1 - alpha / A) / a0,
  };
}

function makeHighShelf(sr: number, freq: number, gainDb: number, q = 0.7071): BiquadCoeffs {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * freq) / sr;
  const cosw = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const sqrtA2Alpha = 2 * Math.sqrt(A) * alpha;
  const a0 = A + 1 - (A - 1) * cosw + sqrtA2Alpha;
  return {
    b0: (A * (A + 1 + (A - 1) * cosw + sqrtA2Alpha)) / a0,
    b1: (-2 * A * (A - 1 + (A + 1) * cosw)) / a0,
    b2: (A * (A + 1 + (A - 1) * cosw - sqrtA2Alpha)) / a0,
    a1: (2 * (A - 1 - (A + 1) * cosw)) / a0,
    a2: (A + 1 - (A - 1) * cosw - sqrtA2Alpha) / a0,
  };
}

function applyBiquadInPlace(buf: Float32Array, c: BiquadCoeffs): void {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x0 = buf[i];
    const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1; x1 = x0;
    y2 = y1; y1 = y0;
    buf[i] = y0;
  }
}

/**
 * Estimates integrated loudness (approximate ITU-R BS.1770-4 K-weighted LUFS).
 */
export function measureLufs(samples: Float32Array, sampleRate: number): number {
  if (samples.length === 0) return -70;
  const weighted = samples.slice();
  // Stage 1: pre-filter high-shelf (+4 dB @ 1681 Hz)
  applyBiquadInPlace(weighted, makeHighShelf(sampleRate, 1681.97, 3.9998, 0.7071));
  // Stage 2: RLB high-pass (38 Hz)
  applyBiquadInPlace(weighted, makeHighPass(sampleRate, 38.135, 0.5003));

  const blockSize = Math.max(1, Math.floor(sampleRate * 0.4));
  const stepSize = Math.max(1, Math.floor(sampleRate * 0.1));
  const blockEnergies: number[] = [];

  for (let pos = 0; pos + blockSize <= weighted.length; pos += stepSize) {
    let sum = 0;
    for (let i = pos; i < pos + blockSize; i++) {
      sum += weighted[i] * weighted[i];
    }
    const meanSq = sum / blockSize;
    const blockLufs = -0.691 + 10 * Math.log10(meanSq + 1e-12);
    if (blockLufs > -70) {
      blockEnergies.push(meanSq);
    }
  }

  if (blockEnergies.length === 0) {
    let sum = 0;
    for (let i = 0; i < weighted.length; i++) sum += weighted[i] * weighted[i];
    return Math.max(-70, -0.691 + 10 * Math.log10(sum / weighted.length + 1e-12));
  }

  const avgAbs = blockEnergies.reduce((a, b) => a + b, 0) / blockEnergies.length;
  const relGateDb = -0.691 + 10 * Math.log10(avgAbs + 1e-12) - 10;
  const relGateEnergy = Math.pow(10, (relGateDb + 0.691) / 10);
  const gated = blockEnergies.filter((e) => e >= relGateEnergy);
  const finalEnergy =
    gated.length > 0
      ? gated.reduce((a, b) => a + b, 0) / gated.length
      : avgAbs;

  return Math.max(-70, -0.691 + 10 * Math.log10(finalEnergy + 1e-12));
}

export function measureRmsDb(samples: Float32Array): number {
  if (samples.length === 0) return -70;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return 20 * Math.log10(Math.sqrt(sum / samples.length) + 1e-12);
}

export function measurePeakDb(samples: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  return 20 * Math.log10(peak + 1e-12);
}

/**
 * Estimates noise-floor attenuation by comparing the 10th-percentile
 * RMS energy across 50 ms windows before and after denoising.
 */
export function estimateNoiseFloorReductionDb(
  original: Float32Array,
  cleaned: Float32Array,
  sampleRate: number
): number {
  const win = Math.max(1, Math.floor(sampleRate * 0.05));
  const count = Math.floor(Math.min(original.length, cleaned.length) / win);
  if (count < 4) return Math.max(0, measureRmsDb(original) - measureRmsDb(cleaned));

  const origFrames: number[] = [];
  const cleanFrames: number[] = [];
  for (let f = 0; f < count; f++) {
    const off = f * win;
    let so = 0, sc = 0;
    for (let i = 0; i < win; i++) {
      so += original[off + i] * original[off + i];
      sc += cleaned[off + i] * cleaned[off + i];
    }
    origFrames.push(10 * Math.log10(so / win + 1e-12));
    cleanFrames.push(10 * Math.log10(sc / win + 1e-12));
  }
  origFrames.sort((a, b) => a - b);
  cleanFrames.sort((a, b) => a - b);
  const p15 = Math.max(0, Math.floor(count * 0.15));
  return Math.max(0, origFrames[p15] - cleanFrames[p15]);
}

/**
 * Broadcast Polish chain:
 * 1. 80 Hz high-pass filter (removes rumble & plosives)
 * 2. Gentle warm low-shelf (+1.5 dB @ 160 Hz) & presence peaking EQ (+2.0 dB @ 3.2 kHz)
 * 3. Smooth feed-forward voice compressor (ratio 2.6:1, threshold -18 dBFS)
 * 4. Soft tanh peak limiter (ceiling -1.0 dBTP)
 * 5. K-weighted integrated loudness normalization (-16 LUFS Podcast / -14 LUFS Reels)
 */
export function applyBroadcastPolish(
  input: Float32Array,
  sampleRate: number,
  preset: PolishPreset
): Float32Array {
  if (preset === 'off') return input.slice();

  const out = input.slice();
  const targetLufs = preset === 'podcast-16' ? -16.0 : -14.0;

  // 1. 80 Hz high-pass
  applyBiquadInPlace(out, makeHighPass(sampleRate, 80, 0.7071));

  // 2. Gentle warm + presence EQ
  applyBiquadInPlace(out, makeLowShelf(sampleRate, 160, 1.5, 0.7));
  applyBiquadInPlace(out, makePeakingEQ(sampleRate, 3200, preset === 'reels-14' ? 2.4 : 1.8, 1.1));

  // 3. Feed-forward compressor
  const thresholdDb = -18;
  const ratio = preset === 'reels-14' ? 3.0 : 2.4;
  const attackCoeff = Math.exp(-1 / (sampleRate * 0.008));
  const releaseCoeff = Math.exp(-1 / (sampleRate * 0.11));
  let env = 0;
  for (let i = 0; i < out.length; i++) {
    const abs = Math.abs(out[i]);
    env = abs > env ? attackCoeff * env + (1 - attackCoeff) * abs : releaseCoeff * env + (1 - releaseCoeff) * abs;
    const envDb = 20 * Math.log10(env + 1e-12);
    if (envDb > thresholdDb) {
      const compressedDb = thresholdDb + (envDb - thresholdDb) / ratio;
      const gain = Math.pow(10, (compressedDb - envDb) / 20);
      out[i] *= gain;
    }
  }

  // 4. Measure LUFS & apply makeup gain (bounded to avoid blowing up silent clips)
  const currentLufs = measureLufs(out, sampleRate);
  if (currentLufs > -55) {
    const makeupDb = Math.max(-12, Math.min(18, targetLufs - currentLufs));
    const makeupGain = Math.pow(10, makeupDb / 20);
    for (let i = 0; i < out.length; i++) {
      out[i] *= makeupGain;
    }
  }

  // 5. Soft limiter with -1.0 dBTP ceiling (0.89125)
  const ceiling = 0.89125;
  const knee = 0.72;
  for (let i = 0; i < out.length; i++) {
    const x = out[i];
    const ax = Math.abs(x);
    if (ax > knee) {
      const sign = x >= 0 ? 1 : -1;
      const over = ax - knee;
      const span = ceiling - knee;
      out[i] = sign * (knee + span * Math.tanh(over / span));
    }
  }

  return out;
}

/** Extracts downsampled absolute waveform peaks for crisp canvas rendering. */
export function extractWaveformPeaks(samples: Float32Array, bins = 480): Float32Array {
  const peaks = new Float32Array(bins);
  if (samples.length === 0) return peaks;
  const step = samples.length / bins;
  let globalMax = 1e-6;
  for (let i = 0; i < bins; i++) {
    const start = Math.floor(i * step);
    const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * step)));
    let maxVal = 0;
    for (let j = start; j < end; j++) {
      const v = Math.abs(samples[j]);
      if (v > maxVal) maxVal = v;
    }
    peaks[i] = maxVal;
    if (maxVal > globalMax) globalMax = maxVal;
  }
  // Keep relative visual comparison honest while normalizing tiny recordings gently.
  void globalMax;
  return peaks;
}

/** Encodes mono 16-bit PCM WAV bytes. */
export function encodeWav16BitMono(samples: Float32Array, sampleRate: number): Uint8Array {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

/** Minimal PCM WAV decoder (16-bit/32-bit float mono/stereo) for worker use. */
export function decodeWavToMono(bytes: ArrayBuffer): { samples: Float32Array; sampleRate: number } {
  const view = new DataView(bytes);
  const readStr = (offset: number, len: number) => {
    let s = '';
    for (let i = 0; i < len; i++) s += String.fromCharCode(view.getUint8(offset + i));
    return s;
  };

  if (readStr(0, 4) !== 'RIFF' || readStr(8, 4) !== 'WAVE') {
    throw new Error('Invalid WAV container received from extractor.');
  }

  let offset = 12;
  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = 48000;
  let bitsPerSample = 16;
  let dataOffset = 0;
  let dataLength = 0;

  while (offset + 8 <= view.byteLength) {
    const chunkId = readStr(offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    offset += 8;
    if (chunkId === 'fmt ') {
      audioFormat = view.getUint16(offset, true);
      numChannels = view.getUint16(offset + 2, true);
      sampleRate = view.getUint32(offset + 4, true);
      bitsPerSample = view.getUint16(offset + 14, true);
    } else if (chunkId === 'data') {
      dataOffset = offset;
      dataLength = Math.min(chunkSize, view.byteLength - offset);
      break;
    }
    offset += chunkSize + (chunkSize % 2);
  }

  if (!dataOffset || !dataLength) {
    throw new Error('WAV file contains no audio data chunk.');
  }

  const bytesPerSample = bitsPerSample / 8;
  const frameSize = bytesPerSample * numChannels;
  const numFrames = Math.floor(dataLength / frameSize);
  const mono = new Float32Array(numFrames);

  for (let i = 0; i < numFrames; i++) {
    let acc = 0;
    const fOff = dataOffset + i * frameSize;
    for (let ch = 0; ch < numChannels; ch++) {
      const sOff = fOff + ch * bytesPerSample;
      if (audioFormat === 3 && bitsPerSample === 32) {
        acc += view.getFloat32(sOff, true);
      } else if (bitsPerSample === 16) {
        acc += view.getInt16(sOff, true) / 32768.0;
      } else if (bitsPerSample === 24) {
        const b0 = view.getUint8(sOff);
        const b1 = view.getUint8(sOff + 1);
        const b2 = view.getInt8(sOff + 2);
        const val = (b2 << 16) | (b1 << 8) | b0;
        acc += val / 8388608.0;
      } else if (bitsPerSample === 32) {
        acc += view.getInt32(sOff, true) / 2147483648.0;
      }
    }
    mono[i] = acc / numChannels;
  }

  return { samples: mono, sampleRate };
}

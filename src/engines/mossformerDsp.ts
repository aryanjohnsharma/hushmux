/**
 * Bit-accurate front-end & back-end DSP for ClearerVoice-Studio's
 * `MossFormer2_SE_48K` ONNX INT8 model (`ipsilondev/MossFormer2-SE-48K-ONNX`).
 *
 * Contract (verified from ClearerVoice-Studio MANIFEST.json):
 * - Sample rate: 48,000 Hz, scale_in = 32768.0
 * - Chunk window: 4.0 s = 192,000 samples -> 496 frames
 * - Kaldi fbank: frame_length=1920 (40 ms), frame_shift=384 (8 ms),
 *   num_mel_bins=60, preemphasis=0.97, remove_dc_offset=true,
 *   Hamming window (symmetric), FFT=2048, low_freq=20, high_freq=24000,
 *   log power mel filterbank (dither=0).
 * - Deltas: torchaudio compute_deltas(win_length=5, replicate), applied twice.
 * - Input tensor: `fbanks` float32 [1, 496, 180]
 * - Output tensor: `mask` float32 [1, 496, 961]
 * - STFT/iSTFT: n_fft=1920, hop=384, win=1920, symmetric Hamming (periodic=False),
 *   center=False, onesided=true -> 961 bins, apply real mask to re & im, divide by 32768.
 */

export const MOSS_SAMPLE_RATE = 48000;
export const MOSS_WIN_LEN = 1920;
export const MOSS_WIN_INC = 384;
export const MOSS_FFT_LEN = 1920;
export const MOSS_FBANK_FFT = 2048;
export const MOSS_NUM_BINS = 961; // 1920 / 2 + 1
export const MOSS_NUM_MELS = 60;
export const MOSS_WINDOW_SAMPLES = 192000; // 4.0 s at 48 kHz
export const MOSS_NUM_FRAMES = 496; // 1 + (192000 - 1920) / 384
export const MOSS_SCALE_IN = 32768.0;

const FLT_EPSILON = 1.1920929e-7;

/** In-place iterative radix-2 Cooley-Tukey FFT. `n` must be a power of 2. */
function fftRadix2(re: Float64Array, im: Float64Array, inverse: boolean): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }

  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (sign * 2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }

  if (inverse) {
    const invN = 1 / n;
    for (let i = 0; i < n; i++) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

/**
 * Reusable Bluestein (Chirp-Z) FFT for arbitrary length N = 1920
 * over power-of-2 size M = 4096. Runs in sub-millisecond per frame.
 */
class BluesteinFFT {
  readonly n: number;
  readonly m: number;
  private chirpRe: Float64Array;
  private chirpIm: Float64Array;
  private bRe: Float64Array;
  private bIm: Float64Array;
  private bInvRe: Float64Array;
  private bInvIm: Float64Array;
  private aRe: Float64Array;
  private aIm: Float64Array;

  constructor(n: number) {
    this.n = n;
    let m = 1;
    while (m < 2 * n - 1) m <<= 1;
    this.m = m;

    this.chirpRe = new Float64Array(n);
    this.chirpIm = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const angle = (Math.PI * ((k * k) % (2 * n))) / n;
      this.chirpRe[k] = Math.cos(angle);
      this.chirpIm[k] = -Math.sin(angle);
    }

    this.bRe = new Float64Array(m);
    this.bIm = new Float64Array(m);
    this.bRe[0] = this.chirpRe[0];
    this.bIm[0] = -this.chirpIm[0];
    for (let k = 1; k < n; k++) {
      const cr = this.chirpRe[k];
      const ci = -this.chirpIm[k];
      this.bRe[k] = cr;
      this.bIm[k] = ci;
      this.bRe[m - k] = cr;
      this.bIm[m - k] = ci;
    }
    fftRadix2(this.bRe, this.bIm, false);

    this.bInvRe = new Float64Array(m);
    this.bInvIm = new Float64Array(m);
    this.bInvRe[0] = this.chirpRe[0];
    this.bInvIm[0] = this.chirpIm[0];
    for (let k = 1; k < n; k++) {
      const cr = this.chirpRe[k];
      const ci = this.chirpIm[k];
      this.bInvRe[k] = cr;
      this.bInvIm[k] = ci;
      this.bInvRe[m - k] = cr;
      this.bInvIm[m - k] = ci;
    }
    fftRadix2(this.bInvRe, this.bInvIm, false);

    this.aRe = new Float64Array(m);
    this.aIm = new Float64Array(m);
  }

  transform(inRe: Float64Array, inIm: Float64Array, outRe: Float64Array, outIm: Float64Array, inverse: boolean): void {
    const { n, m, aRe, aIm, chirpRe, chirpIm } = this;
    aRe.fill(0);
    aIm.fill(0);

    if (!inverse) {
      for (let k = 0; k < n; k++) {
        const xr = inRe[k];
        const xi = inIm[k];
        const cr = chirpRe[k];
        const ci = chirpIm[k];
        aRe[k] = xr * cr - xi * ci;
        aIm[k] = xr * ci + xi * cr;
      }
      fftRadix2(aRe, aIm, false);
      for (let k = 0; k < m; k++) {
        const ar = aRe[k];
        const ai = aIm[k];
        const br = this.bRe[k];
        const bi = this.bIm[k];
        aRe[k] = ar * br - ai * bi;
        aIm[k] = ar * bi + ai * br;
      }
      fftRadix2(aRe, aIm, true);
      for (let k = 0; k < n; k++) {
        const ar = aRe[k];
        const ai = aIm[k];
        const cr = chirpRe[k];
        const ci = chirpIm[k];
        outRe[k] = ar * cr - ai * ci;
        outIm[k] = ar * ci + ai * cr;
      }
    } else {
      for (let k = 0; k < n; k++) {
        const xr = inRe[k];
        const xi = inIm[k];
        const cr = chirpRe[k];
        const ci = -chirpIm[k];
        aRe[k] = xr * cr - xi * ci;
        aIm[k] = xr * ci + xi * cr;
      }
      fftRadix2(aRe, aIm, false);
      for (let k = 0; k < m; k++) {
        const ar = aRe[k];
        const ai = aIm[k];
        const br = this.bInvRe[k];
        const bi = this.bInvIm[k];
        aRe[k] = ar * br - ai * bi;
        aIm[k] = ar * bi + ai * br;
      }
      fftRadix2(aRe, aIm, true);
      const invN = 1 / n;
      for (let k = 0; k < n; k++) {
        const ar = aRe[k];
        const ai = aIm[k];
        const cr = chirpRe[k];
        const ci = -chirpIm[k];
        outRe[k] = (ar * cr - ai * ci) * invN;
        outIm[k] = (ar * ci + ai * cr) * invN;
      }
    }
  }
}

function buildHammingWindow(length: number): Float64Array {
  const win = new Float64Array(length);
  for (let i = 0; i < length; i++) {
    win[i] = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (length - 1));
  }
  return win;
}

function hzToKaldiMel(freq: number): number {
  return 1127.0 * Math.log(1.0 + freq / 700.0);
}

interface MelFilter {
  startBin: number;
  weights: Float32Array;
}

function buildKaldiMelFilterbanks(
  sampleRate: number,
  fftSize: number,
  numMels: number,
  lowFreq: number,
  highFreq: number
): MelFilter[] {
  const numFftBins = fftSize / 2;
  const fftBinWidth = sampleRate / fftSize;
  const melLow = hzToKaldiMel(lowFreq);
  const melHigh = hzToKaldiMel(highFreq);
  const melDelta = (melHigh - melLow) / (numMels + 1);

  const filters: MelFilter[] = [];
  for (let bin = 0; bin < numMels; bin++) {
    const leftMel = melLow + bin * melDelta;
    const centerMel = melLow + (bin + 1) * melDelta;
    const rightMel = melLow + (bin + 2) * melDelta;

    let start = -1;
    let end = -1;
    const tmp = new Float32Array(numFftBins + 1);
    for (let i = 0; i < numFftBins; i++) {
      const freq = fftBinWidth * i;
      const mel = hzToKaldiMel(freq);
      const up = (mel - leftMel) / (centerMel - leftMel);
      const down = (rightMel - mel) / (rightMel - centerMel);
      const w = Math.max(0, Math.min(up, down));
      if (w > 0) {
        if (start === -1) start = i;
        end = i;
        tmp[i] = w;
      }
    }
    if (start === -1) {
      filters.push({ startBin: 0, weights: new Float32Array(0) });
    } else {
      filters.push({
        startBin: start,
        weights: tmp.slice(start, end + 1),
      });
    }
  }
  return filters;
}

/**
 * Replicates `torchaudio.functional.compute_deltas(spec, win_length=5, mode='replicate')`
 * over `[numFrames, numBins]`.
 */
function computeDeltas(src: Float32Array, numFrames: number, numBins: number): Float32Array {
  const out = new Float32Array(numFrames * numBins);
  const denom = 10.0; // 2 * (1^2 + 2^2)
  for (let t = 0; t < numFrames; t++) {
    const tm2 = Math.max(0, t - 2) * numBins;
    const tm1 = Math.max(0, t - 1) * numBins;
    const tp1 = Math.min(numFrames - 1, t + 1) * numBins;
    const tp2 = Math.min(numFrames - 1, t + 2) * numBins;
    const dst = t * numBins;
    for (let b = 0; b < numBins; b++) {
      out[dst + b] =
        (-2 * src[tm2 + b] - src[tm1 + b] + src[tp1 + b] + 2 * src[tp2 + b]) / denom;
    }
  }
  return out;
}

export class MossFormer2Dsp {
  private hamming = buildHammingWindow(MOSS_WIN_LEN);
  private melFilters = buildKaldiMelFilterbanks(
    MOSS_SAMPLE_RATE,
    MOSS_FBANK_FFT,
    MOSS_NUM_MELS,
    20,
    MOSS_SAMPLE_RATE / 2
  );
  private fft1920 = new BluesteinFFT(MOSS_FFT_LEN);
  private fbRe = new Float64Array(MOSS_FBANK_FFT);
  private fbIm = new Float64Array(MOSS_FBANK_FFT);
  private stftInRe = new Float64Array(MOSS_FFT_LEN);
  private stftInIm = new Float64Array(MOSS_FFT_LEN);
  private stftOutRe = new Float64Array(MOSS_FFT_LEN);
  private stftOutIm = new Float64Array(MOSS_FFT_LEN);

  /**
   * Extracts Kaldi 60-mel filterbank + delta + delta-delta features
   * with shape `[1, 496, 180]` flattened to Float32Array.
   */
  extractFeatures(chunk4s: Float32Array): Float32Array {
    const fbank = new Float32Array(MOSS_NUM_FRAMES * MOSS_NUM_MELS);
    const { fbRe, fbIm, hamming, melFilters } = this;
    const frameBuf = new Float64Array(MOSS_WIN_LEN);

    for (let t = 0; t < MOSS_NUM_FRAMES; t++) {
      const start = t * MOSS_WIN_INC;
      let sum = 0;
      for (let i = 0; i < MOSS_WIN_LEN; i++) {
        const v = chunk4s[start + i] * MOSS_SCALE_IN;
        frameBuf[i] = v;
        sum += v;
      }
      const mean = sum / MOSS_WIN_LEN;
      for (let i = 0; i < MOSS_WIN_LEN; i++) {
        frameBuf[i] -= mean;
      }

      // Pre-emphasis (0.97) with replicate first sample (Kaldi default)
      fbRe.fill(0);
      fbIm.fill(0);
      fbRe[0] = (frameBuf[0] - 0.97 * frameBuf[0]) * hamming[0];
      for (let i = 1; i < MOSS_WIN_LEN; i++) {
        fbRe[i] = (frameBuf[i] - 0.97 * frameBuf[i - 1]) * hamming[i];
      }

      fftRadix2(fbRe, fbIm, false);

      const powerLen = MOSS_FBANK_FFT / 2 + 1;
      const power = new Float32Array(powerLen);
      for (let k = 0; k < powerLen; k++) {
        power[k] = fbRe[k] * fbRe[k] + fbIm[k] * fbIm[k];
      }

      const rowOff = t * MOSS_NUM_MELS;
      for (let m = 0; m < MOSS_NUM_MELS; m++) {
        const filt = melFilters[m];
        let e = 0;
        const w = filt.weights;
        const s = filt.startBin;
        for (let j = 0; j < w.length; j++) {
          e += power[s + j] * w[j];
        }
        fbank[rowOff + m] = Math.log(Math.max(e, FLT_EPSILON));
      }
    }

    const d1 = computeDeltas(fbank, MOSS_NUM_FRAMES, MOSS_NUM_MELS);
    const d2 = computeDeltas(d1, MOSS_NUM_FRAMES, MOSS_NUM_MELS);

    const features = new Float32Array(MOSS_NUM_FRAMES * 180);
    for (let t = 0; t < MOSS_NUM_FRAMES; t++) {
      const src = t * MOSS_NUM_MELS;
      const dst = t * 180;
      features.set(fbank.subarray(src, src + MOSS_NUM_MELS), dst);
      features.set(d1.subarray(src, src + MOSS_NUM_MELS), dst + MOSS_NUM_MELS);
      features.set(d2.subarray(src, src + MOSS_NUM_MELS), dst + MOSS_NUM_MELS * 2);
    }
    return features;
  }

  /** Computes STFT of a 4.0 s chunk (scaled by 32768) -> real & imag [496 * 961]. */
  stft(chunk4s: Float32Array): { real: Float32Array; imag: Float32Array } {
    const real = new Float32Array(MOSS_NUM_FRAMES * MOSS_NUM_BINS);
    const imag = new Float32Array(MOSS_NUM_FRAMES * MOSS_NUM_BINS);
    const { hamming, stftInRe, stftInIm, stftOutRe, stftOutIm, fft1920 } = this;

    for (let t = 0; t < MOSS_NUM_FRAMES; t++) {
      const start = t * MOSS_WIN_INC;
      for (let i = 0; i < MOSS_WIN_LEN; i++) {
        stftInRe[i] = chunk4s[start + i] * MOSS_SCALE_IN * hamming[i];
        stftInIm[i] = 0;
      }
      fft1920.transform(stftInRe, stftInIm, stftOutRe, stftOutIm, false);
      const off = t * MOSS_NUM_BINS;
      for (let k = 0; k < MOSS_NUM_BINS; k++) {
        real[off + k] = stftOutRe[k];
        imag[off + k] = stftOutIm[k];
      }
    }

    return { real, imag };
  }

  /** Applies real spectral mask [496 * 961] and synthesizes time-domain 4.0 s chunk. */
  applyMaskAndIstft(
    real: Float32Array,
    imag: Float32Array,
    mask: Float32Array
  ): Float32Array {
    const out = new Float32Array(MOSS_WINDOW_SAMPLES);
    const winNorm = new Float32Array(MOSS_WINDOW_SAMPLES);
    const { hamming, stftInRe, stftInIm, stftOutRe, stftOutIm, fft1920 } = this;

    for (let t = 0; t < MOSS_NUM_FRAMES; t++) {
      const off = t * MOSS_NUM_BINS;
      for (let k = 0; k < MOSS_NUM_BINS; k++) {
        const mVal = mask[off + k];
        const r = real[off + k] * mVal;
        const im = imag[off + k] * mVal;
        stftInRe[k] = r;
        stftInIm[k] = im;
        if (k > 0 && k < MOSS_NUM_BINS - 1) {
          stftInRe[MOSS_FFT_LEN - k] = r;
          stftInIm[MOSS_FFT_LEN - k] = -im;
        }
      }
      fft1920.transform(stftInRe, stftInIm, stftOutRe, stftOutIm, true);
      const start = t * MOSS_WIN_INC;
      for (let i = 0; i < MOSS_WIN_LEN; i++) {
        const w = hamming[i];
        out[start + i] += stftOutRe[i] * w;
        winNorm[start + i] += w * w;
      }
    }

    const invScale = 1 / MOSS_SCALE_IN;
    for (let i = 0; i < MOSS_WINDOW_SAMPLES; i++) {
      const norm = winNorm[i];
      if (norm > 1e-8) {
        out[i] = (out[i] / norm) * invScale;
      }
    }
    return out;
  }
}

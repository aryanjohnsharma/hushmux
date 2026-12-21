import { encodeWav16BitMono } from './dspUtils';

/**
 * Generates a synthetic 5-second 48 kHz WAV containing voice-band harmonic
 * phrases layered over steady fan hum and broadband hiss, so users can test
 * the denoising pipeline and A/B player without uploading a personal file.
 */
export function generateSyntheticNoisyClip(): File {
  const sampleRate = 48000;
  const durationSec = 5;
  const total = sampleRate * durationSec;
  const samples = new Float32Array(total);

  // Deterministic PRNG for reproducible test noise
  let seed = 0x517cc1b7;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff - 0.5;
  };

  let pink = 0;
  for (let i = 0; i < total; i++) {
    const t = i / sampleRate;

    // Three speech-like cadence bursts with pauses in between so noise attenuation is obvious
    const env =
      (t > 0.35 && t < 1.65 ? Math.sin(((t - 0.35) / 1.3) * Math.PI) : 0) +
      (t > 2.05 && t < 3.45 ? Math.sin(((t - 2.05) / 1.4) * Math.PI) : 0) +
      (t > 3.85 && t < 4.7 ? Math.sin(((t - 3.85) / 0.85) * Math.PI) : 0);

    const syllableMod = 0.65 + 0.35 * Math.sin(2 * Math.PI * 4.5 * t);
    const f0 = 148 + 26 * Math.sin(2 * Math.PI * 1.1 * t);
    const voice =
      0.34 *
      env *
      syllableMod *
      (Math.sin(2 * Math.PI * f0 * t) +
        0.55 * Math.sin(2 * Math.PI * f0 * 2 * t) +
        0.3 * Math.sin(2 * Math.PI * f0 * 3 * t) +
        0.16 * Math.sin(2 * Math.PI * f0 * 5 * t));

    // Steady background hum + broadband hiss (fan / room noise)
    const hum = 0.045 * Math.sin(2 * Math.PI * 120 * t) + 0.025 * Math.sin(2 * Math.PI * 180 * t);
    const white = rand();
    pink = 0.94 * pink + 0.06 * white;
    const noise = 0.14 * pink + 0.065 * white + hum;

    samples[i] = Math.max(-0.98, Math.min(0.98, voice + noise));
  }

  const wavBytes = encodeWav16BitMono(samples, sampleRate);
  const copy = new Uint8Array(wavBytes.byteLength);
  copy.set(wavBytes);
  return new File([copy.buffer], 'hushmux-sample-noisy.wav', { type: 'audio/wav' });
}

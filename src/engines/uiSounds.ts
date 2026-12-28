import { defineCue, play, setEnabled, setTheme, setVolume } from '@anaarsonist/ruido';
import { struck, tick as tickLayer } from '@anaarsonist/ruido/layers';
import { wood } from '@anaarsonist/ruido/themes';

const MUTE_STORAGE_KEY = 'hushmux-ui-sounds-muted';

// Very quiet wood-material detent tick that blends naturally with the wood theme.
const detentTick = defineCue({
  room: 0.12,
  layers: [
    tickLayer(1120, {
      decay: 0.016,
      peak: 0.09,
    }),
  ],
});

// Subtle studio lock-in cue for the chromatic logo reveal on entry.
const studioLockIn = defineCue({
  room: 0.28,
  layers: [
    tickLayer(680, {
      decay: 0.022,
      peak: 0.08,
    }),
    struck({
      frequency: 262,
      material: 'wood',
      decay: 0.28,
      peak: 0.12,
      offset: 0.02,
    }),
    struck({
      frequency: 392,
      material: 'marimba',
      decay: 0.42,
      peak: 0.08,
      offset: 0.045,
    }),
  ],
});

let initialized = false;
let currentMuted = false;
let lastTickAt = 0;

function readStoredMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export function initUiSounds(): boolean {
  if (initialized) return currentMuted;
  currentMuted = readStoredMuted();
  setTheme(wood);
  setVolume(0.32);
  setEnabled(!currentMuted && !prefersReducedMotion());
  initialized = true;
  return currentMuted;
}

export function setUiSoundsMuted(muted: boolean): void {
  if (!initialized) initUiSounds();
  currentMuted = muted;
  setEnabled(!muted && !prefersReducedMotion());
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors in private browsing.
  }
}

export function isUiSoundsMuted(): boolean {
  if (!initialized) initUiSounds();
  return currentMuted;
}

function safePlay(
  cue: Parameters<typeof play>[0],
  options?: Parameters<typeof play>[1]
): void {
  if (!initialized) initUiSounds();
  if (currentMuted || prefersReducedMotion()) return;
  try {
    play(cue, options);
  } catch {
    // Non-fatal if Web Audio is unavailable or blocked.
  }
}

export const uiSound = {
  /** Subtle button or link press */
  tap: (emphasis: 'subtle' | 'normal' | 'strong' = 'normal') =>
    safePlay('tap', { emphasis }),
  /** Alias kept for compatibility across existing handlers */
  click: () => safePlay('tap', { emphasis: 'normal' }),
  /** Option, tab, or preset selection */
  select: () => safePlay('select', { emphasis: 'normal' }),
  /** Switch or checkbox state change */
  toggle: (on: boolean) =>
    safePlay('toggle', { emphasis: on ? 'normal' : 'subtle', pitch: on ? 2 : -1 }),
  /** Dialog or drawer opened */
  open: () => safePlay('open', { emphasis: 'normal' }),
  /** Dialog or drawer dismissed */
  close: () => safePlay('close', { emphasis: 'subtle' }),
  /** Soft throttled detent tick for range sliders */
  tick: () => {
    if (!initialized) initUiSounds();
    if (currentMuted || prefersReducedMotion()) return;
    const nowMs = performance.now();
    if (nowMs - lastTickAt < 34) return;
    lastTickAt = nowMs;
    safePlay(detentTick, { emphasis: 'subtle' });
  },
  /** Friendly reveal / pop (mapped to wood open cue) */
  pop: () => safePlay('open', { emphasis: 'subtle' }),
  /** Studio chromatic logo lock-in cue (wood + marimba) */
  lockIn: () => safePlay(studioLockIn, { emphasis: 'subtle' }),
  /** Soft navigation transition (mapped to wood tap subtle) */
  swoosh: () => safePlay('tap', { emphasis: 'subtle' }),
  /** Completed action or successful clean */
  success: (emphasis: 'subtle' | 'normal' | 'strong' = 'strong') =>
    safePlay('success', { emphasis }),
  /** Non-fatal notice needing attention */
  warning: () => safePlay('warning', { emphasis: 'normal' }),
  /** Failure or invalid input */
  error: () => safePlay('error', { emphasis: 'normal' }),
  /** Download or arrival cue */
  notify: () => safePlay('notify', { emphasis: 'normal' }),
};

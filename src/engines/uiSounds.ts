import { tiks } from '@rexa-developer/tiks';

const MUTE_STORAGE_KEY = 'hushmux-ui-sounds-muted';

let initialized = false;
let currentMuted = false;

function readStoredMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function initUiSounds(): boolean {
  if (initialized) return currentMuted;
  currentMuted = readStoredMuted();
  tiks.init({
    theme: 'soft',
    volume: 0.24,
    muted: currentMuted,
    respectReducedMotion: true,
  });
  initialized = true;
  return currentMuted;
}

export function setUiSoundsMuted(muted: boolean): void {
  if (!initialized) initUiSounds();
  currentMuted = muted;
  if (muted) {
    tiks.mute();
  } else {
    tiks.unmute();
  }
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

let lastTickAt = 0;
let tickCtx: AudioContext | null = null;

function playSoftDetentTick(): void {
  if (currentMuted || typeof window === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const nowMs = performance.now();
  if (nowMs - lastTickAt < 34) return;
  lastTickAt = nowMs;

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!tickCtx) tickCtx = new AudioCtx();
    if (tickCtx.state === 'suspended') {
      void tickCtx.resume();
    }
    const t = tickCtx.currentTime;
    const osc = tickCtx.createOscillator();
    const gain = tickCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180, t);
    osc.frequency.exponentialRampToValueAtTime(540, t + 0.014);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.055, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);
    osc.connect(gain);
    gain.connect(tickCtx.destination);
    osc.start(t);
    osc.stop(t + 0.02);
  } catch {
    // Non-fatal if Web Audio is unavailable.
  }
}

export const uiSound = {
  click: () => {
    if (!initialized) initUiSounds();
    tiks.click();
  },
  tick: () => {
    if (!initialized) initUiSounds();
    playSoftDetentTick();
  },
  toggle: (on: boolean) => {
    if (!initialized) initUiSounds();
    tiks.toggle(on);
  },
  pop: () => {
    if (!initialized) initUiSounds();
    tiks.pop();
  },
  swoosh: () => {
    if (!initialized) initUiSounds();
    tiks.swoosh();
  },
  success: () => {
    if (!initialized) initUiSounds();
    tiks.success();
  },
  warning: () => {
    if (!initialized) initUiSounds();
    tiks.warning();
  },
  error: () => {
    if (!initialized) initUiSounds();
    tiks.error();
  },
  notify: () => {
    if (!initialized) initUiSounds();
    tiks.notify();
  },
};

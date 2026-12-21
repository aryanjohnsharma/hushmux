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
    theme: 'crisp',
    volume: 0.25,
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

export const uiSound = {
  click: () => {
    if (!initialized) initUiSounds();
    tiks.click();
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

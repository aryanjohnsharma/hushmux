export type AppTheme = 'light' | 'dark';

const STORAGE_KEY = 'hushmux-theme';

export function getSystemTheme(): AppTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function getInitialTheme(): { theme: AppTheme; isManual: boolean } {
  if (typeof window === 'undefined') return { theme: 'dark', isManual: false };
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return { theme: saved, isManual: true };
    }
  } catch {
    // Ignore storage access errors.
  }
  return { theme: getSystemTheme(), isManual: false };
}

export function applyTheme(theme: AppTheme, persist = false): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
  if (persist && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage access errors.
    }
  }
}

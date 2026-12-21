import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/instrument-sans/400.css';
import '@fontsource/instrument-sans/500.css';
import '@fontsource/figtree/400.css';
import '@fontsource/figtree/500.css';
import '@fontsource/jetbrains-mono/400.css';
import './styles/app.css';
import App from './App.tsx';
import { applyTheme, getInitialTheme } from './engines/theme';

// Apply device-preferred (or saved) Ribbon colourway before first paint
applyTheme(getInitialTheme().theme, false);

// Generate Ribbon's subtle 160px procedural grain texture tile once on startup
function installProceduralGrain(): void {
  if (typeof document === 'undefined') return;
  try {
    const size = 160;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(size, size);
    const data = img.data;
    let seed = 0x9e3779b9;
    for (let i = 0; i < data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const v = 110 + ((seed >>> 24) % 36);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 26;
    }
    ctx.putImageData(img, 0, 0);
    document.documentElement.style.setProperty('--grain', `url(${canvas.toDataURL('image/png')})`);
  } catch {
    // Non-fatal if canvas is unavailable.
  }
}

installProceduralGrain();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

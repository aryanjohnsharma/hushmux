# HushMux

Remove background noise in seconds. 100% in your browser.

Local-first audio and video background noise removal powered by WebAssembly and WebGPU. Zero uploads, zero GPU backend bills, and lossless video remuxing (`-c:v copy`).

**Live:** [hushmux.vercel.app](https://hushmux.vercel.app)

## Features
- **Dual media input:** Drag and drop audio (`.wav`, `.mp3`, `.m4a`, `.aac`, `.flac`, `.ogg`) or video (`.mp4`, `.mov`, `.webm`, `.mkv`) files with strict format validation, inline project renaming, and a one-click **Try sample** clip using the demo audio.
- **9:16 Hero A/B Showcase:** Vertical preview with a centered frosted play button, top `Original` / `Cleaned` toggle, clean bottom scrubber (no timestamps), zero-delay FLAC sync tracks with video-master-clock alignment for phone and desktop, and right-click/download protection.
- **Beginner-friendly cleaning modes:**
  - **Everyday Clean** *(default, `DeepFilterNet3`)*: Fast 48 kHz full-band WASM denoiser bundled locally in `public/models/deepfilternet/`. Works on every device.
  - **Studio Clean** *(`MossFormer2`)*: Full-band 48 kHz INT8 (`~94 MB`, ClearerVoice-Studio) for heavy noise or light room echo.
  - **Voice Clean** *(`FRCRN`)*: Lighter 16 kHz FP32 (`~57 MB`, ClearerVoice-Studio) tuned purely for speaking voices.
  - Automatic `navigator.gpu` WebGPU detection, mobile warning, and optional CPU fallback.
- **Controls:** Simple **How much noise to remove** slider (`0%–100%`) with subtle detent ticks and **Voice polish** presets (`Off` / `Podcast` / `Reels / Shorts`) applying high-pass filtering, warm + presence EQ, compression, soft limiting, and loudness normalization (`-16` / `-14 LUFS`).
- **Instant waveform & smooth scrubbing:** Decodes uploaded audio/video immediately into a real waveform before cleaning, with full pointer-drag scrubbing, sub-pixel playhead rendering, and synced Original vs. Cleaned A/B playback.
- **Lossless exports:** Download cleaned 16-bit PCM `.wav` (for any file) or losslessly remuxed `.mp4` (`-c:v copy`) for video uploads, preserving your custom renamed filename.
- **Procedural UI sounds:** Zero-asset Web Audio synthesis powered by `@anaarsonist/ruido` (`wood` theme) across taps, selections, toggles, modals, slider detent ticks, warnings, errors, and a custom wood/marimba studio lock-in cue on entry. Respects `prefers-reduced-motion`.
- **Visual design & motion:** Device-synced light/dark theming (Hallmark Ribbon `dawn` / `two-in-the-morning`), interactive WebGL2 `<PatternWaves />` background, floating pill navigation with a leave-home confirmation modal, pure chromatic glitch logo boot reveal, and in-app UPI **Buy me a Diet Coke** QR modal.
- **Cross-engine optimization:** Explicit build targeting for Chromium, WebKit (Safari/iOS), and Gecko (Firefox) with logo preloading, `viewport-fit=cover`, and theme-aware browser chrome tinting.
- **Future v2 seam:** `src/engines/remoteStudioHook.ts` exposes the `DenoiserEngine` interface for an optional future serverless GPU mode with zero network calls in v1.

All model weights are cached locally in the browser Cache API (`hushmux-models-v1`) and can be cleared anytime from the top bar.

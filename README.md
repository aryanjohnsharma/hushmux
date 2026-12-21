# HushMux

Hush the noise. Mux it back. 100% in your browser.

Local-first audio and video background noise removal powered by WebAssembly and WebGPU. Zero uploads, zero GPU backend bills, and lossless video remuxing (`-c:v copy`).

## Features
- **Dual media input:** Audio (`.wav`, `.mp3`, `.m4a`, `.aac`, `.flac`, `.ogg`) and video (`.mp4`, `.mov`, `.webm`, `.mkv`) drag-and-drop or picker, plus a synthetic test clip generator.
- **Standard model (default):** `DeepFilterNet3` (48 kHz full-band WASM, bundled locally in `public/models/deepfilternet/`, cached via Cache API).
- **Pro desktop models (switchable):**
  - `MossFormer2 48 kHz` INT8 (`~94 MB`, ClearerVoice-Studio, `ipsilondev/MossFormer2-SE-48K-ONNX`)
  - `FRCRN 16 kHz` FP32 (`~57 MB`, ClearerVoice-Studio, `OpenVoiceOS-Model-Exports/frcrn`)
  - Automatic `navigator.gpu` WebGPU detection, mobile warning, and optional WASM fallback.
- **Controls:** Dry/wet noise reduction strength (`0%–100%`) and Broadcast Polish (`Off` / `Podcast -16 LUFS` / `Reels -14 LUFS`) with 80 Hz high-pass, warm + presence EQ, voice compressor, soft limiter, and K-weighted integrated LUFS normalization.
- **Synced A/B player:** Aligned Original vs. Cleaned waveform canvas with click-to-seek and synced video playback when a video file is loaded.
- **Exports (v1):** Cleaned 16-bit PCM `.wav`, plus losslessly remuxed `.mp4` (`-c:v copy`) for video uploads.
- **Procedural UI sounds:** Zero-asset Web Audio API interface feedback via `@rexa-developer/tiks` (`crisp` theme, muteable from the top bar, persisted in `localStorage`, respects `prefers-reduced-motion`).
- **Future v2 seam:** `src/engines/remoteStudioHook.ts` exposes the `DenoiserEngine` interface for an optional future serverless GPU mode with zero network calls in v1.

## Development
```bash
npm install
npm run dev
```

## Production Build & Vercel Deployment
```bash
npm run build
```

`vercel.json` sets the required isolation headers for multi-threaded WASM (`SharedArrayBuffer`):
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Embedder-Policy: require-corp`

All model weights are cached locally in the browser Cache API (`hushmux-models-v1`) and can be cleared anytime from the top bar.

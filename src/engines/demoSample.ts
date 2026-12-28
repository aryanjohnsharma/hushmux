/**
 * Configuration for the home-page hero sample showcase (Adobe Podcast style).
 *
 * To activate your real demo video with two selectable audio tracks, drop:
 *   - public/demo/sample.mp4           (video stream — played muted when Cleaned track active)
 *   - public/demo/sample-original.wav  (or .mp3 — noisy original audio)
 *   - public/demo/sample-cleaned.wav   (or .mp3 — HushMux cleaned audio)
 *
 * Setting `configured: true` automatically enables synced playback and A/B switching.
 */
export interface DemoShowcaseConfig {
  configured: boolean;
  label: string;
  durationSeconds: number;
  videoUrl: string;
  originalAudioUrl: string;
  cleanedAudioUrl: string;
  originalAudioSyncUrl?: string;
  cleanedAudioSyncUrl?: string;
  posterUrl?: string;
}

export const DEMO_SHOWCASE: DemoShowcaseConfig = {
  configured: true,
  label: 'sample.mp4',
  durationSeconds: 4.87,
  videoUrl: '/demo/sample.mp4',
  originalAudioUrl: '/demo/sample-original.mp3',
  cleanedAudioUrl: '/demo/sample-cleaned.mp3',
  originalAudioSyncUrl: '/demo/sample-original.flac',
  cleanedAudioSyncUrl: '/demo/sample-cleaned.flac',
  posterUrl: '/demo/sample-poster.jpg',
};

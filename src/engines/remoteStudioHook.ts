import type { DenoiserEngine, DenoiserEngineInput, DenoiserEngineOutput } from '../types/media';

/**
 * Architectural seam for a future v2 optional serverless GPU
 * "Studio Enhance" backend (for example, Resemble Enhance).
 *
 * Intentionally unconfigured in v1: zero network calls, zero uploads.
 */
export interface StudioEnhanceAdapterConfig {
  endpointUrl: string;
  label?: string;
}

export class UnconfiguredRemoteStudioEngine implements DenoiserEngine {
  readonly id = 'remote-studio';
  readonly tier = 'remote-studio' as const;
  readonly label = 'Studio Enhance (v2 remote GPU)';

  async isAvailable(): Promise<boolean> {
    return false;
  }

  async denoise(_input: DenoiserEngineInput): Promise<DenoiserEngineOutput> {
    throw new Error(
      'Remote Studio Enhance is not enabled in v1. HushMux runs 100% locally in your browser.'
    );
  }

  dispose(): void {
    // No resources allocated in v1.
  }
}

export function createRemoteStudioEngine(
  _config?: StudioEnhanceAdapterConfig
): DenoiserEngine {
  return new UnconfiguredRemoteStudioEngine();
}

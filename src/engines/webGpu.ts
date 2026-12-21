import type { WebGpuInfo } from '../types/media';

interface NavigatorWithGpu extends Navigator {
  gpu?: {
    requestAdapter(): Promise<{
      info?: { vendor?: string; architecture?: string; description?: string };
    } | null>;
  };
}

export function isLikelyMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

export async function detectWebGpu(): Promise<WebGpuInfo> {
  const isMobile = isLikelyMobileDevice();
  const nav = navigator as NavigatorWithGpu;

  if (!nav.gpu) {
    return {
      supported: false,
      isMobile,
      reason: 'This browser does not expose WebGPU (`navigator.gpu`).',
    };
  }

  try {
    const adapter = await nav.gpu.requestAdapter();
    if (!adapter) {
      return {
        supported: false,
        isMobile,
        reason: 'No compatible WebGPU adapter was found on this device.',
      };
    }
    const label = adapter.info?.description || adapter.info?.architecture || adapter.info?.vendor;
    return {
      supported: true,
      adapterName: label ? String(label) : 'WebGPU GPU adapter',
      isMobile,
    };
  } catch {
    return {
      supported: false,
      isMobile,
      reason: 'WebGPU adapter initialization failed.',
    };
  }
}

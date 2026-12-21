import { CACHE_NAME, MODEL_SPECS } from './engineRegistry';
import type { CacheStatus, ModelId } from '../types/media';

export interface DownloadProgress {
  loadedBytes: number;
  totalBytes: number;
  fraction: number;
  fromCache: boolean;
}

function getCacheApi(): CacheStorage | null {
  if (typeof globalThis !== 'undefined' && 'caches' in globalThis) {
    return globalThis.caches;
  }
  return null;
}

export async function fetchWithCacheProgress(
  url: string,
  expectedBytes: number,
  onProgress?: (progress: DownloadProgress) => void,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const cachesApi = getCacheApi();

  if (cachesApi) {
    try {
      const cache = await cachesApi.open(CACHE_NAME);
      const cached = await cache.match(url);
      if (cached) {
        const buffer = await cached.arrayBuffer();
        onProgress?.({
          loadedBytes: buffer.byteLength,
          totalBytes: buffer.byteLength,
          fraction: 1,
          fromCache: true,
        });
        return buffer;
      }
    } catch {
      // Cache API may be unavailable in private browsing or restricted contexts.
    }
  }

  const isCrossOrigin = /^https?:\/\//i.test(url) && !url.startsWith(globalThis.location?.origin ?? '');
  const response = await fetch(url, {
    mode: isCrossOrigin ? 'cors' : 'same-origin',
    signal,
  });

  if (!response.ok) {
    throw new Error(`Model download failed (${response.status} ${response.statusText}) for ${url}`);
  }

  const headerLen = Number(response.headers.get('content-length') ?? 0);
  const totalBytes = headerLen > 0 ? headerLen : expectedBytes;

  let arrayBuffer: ArrayBuffer;
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loadedBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loadedBytes += value.byteLength;
        onProgress?.({
          loadedBytes,
          totalBytes: Math.max(totalBytes, loadedBytes),
          fraction: totalBytes > 0 ? Math.min(0.99, loadedBytes / totalBytes) : 0,
          fromCache: false,
        });
      }
    }

    const merged = new Uint8Array(loadedBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    arrayBuffer = merged.buffer;
  } else {
    arrayBuffer = await response.arrayBuffer();
  }

  if (cachesApi) {
    try {
      const cache = await cachesApi.open(CACHE_NAME);
      const cacheResponse = new Response(arrayBuffer.slice(0), {
        status: 200,
        headers: {
          'Content-Type': response.headers.get('content-type') ?? 'application/octet-stream',
          'Content-Length': String(arrayBuffer.byteLength),
        },
      });
      await cache.put(url, cacheResponse);
    } catch {
      // Non-fatal: quota exceeded or storage unavailable.
    }
  }

  onProgress?.({
    loadedBytes: arrayBuffer.byteLength,
    totalBytes: arrayBuffer.byteLength,
    fraction: 1,
    fromCache: false,
  });

  return arrayBuffer;
}

export async function getModelCacheStatuses(): Promise<Record<ModelId, CacheStatus>> {
  const result: Record<ModelId, CacheStatus> = {
    deepfilternet3: { cached: false, bytes: 0 },
    mossformer2: { cached: false, bytes: 0 },
    frcrn: { cached: false, bytes: 0 },
  };

  const cachesApi = getCacheApi();
  if (!cachesApi) return result;

  try {
    const cache = await cachesApi.open(CACHE_NAME);
    for (const id of Object.keys(MODEL_SPECS) as ModelId[]) {
      const spec = MODEL_SPECS[id];
      const urls = [spec.modelUrl];
      if (spec.wasmUrl) urls.push(spec.wasmUrl);

      let foundAll = true;
      let totalBytes = 0;
      for (const u of urls) {
        const res = await cache.match(u);
        if (!res) {
          foundAll = false;
        } else {
          const len = Number(res.headers.get('content-length') ?? 0);
          totalBytes += len;
        }
      }
      result[id] = { cached: foundAll, bytes: foundAll ? totalBytes : 0 };
    }
  } catch {
    return result;
  }

  return result;
}

export async function clearModelCache(): Promise<void> {
  const cachesApi = getCacheApi();
  if (!cachesApi) return;
  try {
    await cachesApi.delete(CACHE_NAME);
  } catch {
    // Ignore storage deletion errors.
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

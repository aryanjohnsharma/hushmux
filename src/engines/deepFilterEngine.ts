/**
 * Direct WebAssembly binding for DeepFilterNet3 (`df_bg.wasm`)
 * extracted from `@workadventure/noise-suppression` (Apache-2.0 / MIT).
 *
 * Designed to run offline inside a Web Worker at full CPU speed.
 */

interface DfWasmExports {
  memory: WebAssembly.Memory;
  __wbindgen_start(): void;
  __wbindgen_externrefs: WebAssembly.Table;
  __externref_table_alloc_command_export(): number;
  __wbindgen_exn_store_command_export(idx: number): void;
  __wbindgen_malloc_command_export(size: number, align: number): number;
  __wbg_dfstate_free(ptr: number, flag: number): void;
  df_create(ptr: number, len: number, attenLim: number): number;
  df_get_frame_length(st: number): number;
  df_process_frame(st: number, ptr: number, len: number): Float32Array;
}

export class DeepFilterNet3Wasm {
  private wasm: DfWasmExports;
  private cachedF32: Float32Array | null = null;
  private cachedU8: Uint8Array | null = null;
  private vectorLen = 0;
  private textDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
  private statePtr = 0;
  public readonly frameLength: number;

  private constructor(wasm: DfWasmExports, modelBytes: Uint8Array, attenLimDb: number) {
    this.wasm = wasm;
    const ptr = this.passU8(modelBytes);
    this.statePtr = this.wasm.df_create(ptr, this.vectorLen, attenLimDb) >>> 0;
    this.frameLength = this.wasm.df_get_frame_length(this.statePtr) >>> 0;
    if (!this.statePtr || !this.frameLength) {
      throw new Error('DeepFilterNet3 failed to initialize state from model weights.');
    }
  }

  static async create(
    wasmBytes: ArrayBuffer,
    modelBytes: ArrayBuffer,
    attenLimDb = 100
  ): Promise<DeepFilterNet3Wasm> {
    let instanceRef: DeepFilterNet3Wasm | null = null;

    const getU8 = (): Uint8Array => {
      if (!instanceRef) throw new Error('WASM instance not ready.');
      return instanceRef.getU8Memory();
    };
    const getF32 = (): Float32Array => {
      if (!instanceRef) throw new Error('WASM instance not ready.');
      return instanceRef.getF32Memory();
    };

    const imports: WebAssembly.Imports = {
      './df_bg.js': {
        __wbg___wbindgen_throw_6b64449b9b9ed33c: (ptr: number, len: number) => {
          const slice = getU8().subarray(ptr >>> 0, (ptr >>> 0) + len);
          throw new Error(new TextDecoder('utf-8').decode(slice));
        },
        __wbg_getRandomValues_cc7f052a444bb2ce: (ptr: number, len: number) => {
          try {
            const view = getU8().subarray(ptr >>> 0, (ptr >>> 0) + len);
            globalThis.crypto.getRandomValues(view);
          } catch (err) {
            if (instanceRef) {
              const idx = instanceRef.wasm.__externref_table_alloc_command_export();
              instanceRef.wasm.__wbindgen_externrefs.set(idx, err);
              instanceRef.wasm.__wbindgen_exn_store_command_export(idx);
            }
          }
        },
        __wbg_new_from_slice_b6858b485924da4e: (ptr: number, len: number) => {
          const p = ptr >>> 0;
          return new Float32Array(getF32().subarray(p / 4, p / 4 + len));
        },
        __wbindgen_init_externref_table: () => {
          if (!instanceRef) return;
          const table = instanceRef.wasm.__wbindgen_externrefs;
          const offset = table.grow(4);
          table.set(0, undefined);
          table.set(offset + 0, undefined);
          table.set(offset + 1, null);
          table.set(offset + 2, true);
          table.set(offset + 3, false);
        },
      },
    };

    const compiled = await WebAssembly.compile(wasmBytes);
    const instance = await WebAssembly.instantiate(compiled, imports);
    const exports = instance.exports as unknown as DfWasmExports;

    // Temporarily attach exports for __wbindgen_init_externref_table during __wbindgen_start
    const bootstrap = Object.create(DeepFilterNet3Wasm.prototype) as DeepFilterNet3Wasm;
    bootstrap.wasm = exports;
    bootstrap.cachedF32 = null;
    bootstrap.cachedU8 = null;
    bootstrap.textDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
    instanceRef = bootstrap;

    exports.__wbindgen_start();

    const modelU8 = await ensureGzipped(modelBytes);
    const df = new DeepFilterNet3Wasm(exports, modelU8, attenLimDb);
    instanceRef = df;
    return df;
  }

  private getU8Memory(): Uint8Array {
    if (this.cachedU8 === null || this.cachedU8.byteLength === 0) {
      this.cachedU8 = new Uint8Array(this.wasm.memory.buffer);
    }
    return this.cachedU8;
  }

  private getF32Memory(): Float32Array {
    if (this.cachedF32 === null || this.cachedF32.byteLength === 0) {
      this.cachedF32 = new Float32Array(this.wasm.memory.buffer);
    }
    return this.cachedF32;
  }

  private passU8(data: Uint8Array): number {
    const ptr = this.wasm.__wbindgen_malloc_command_export(data.length, 1) >>> 0;
    this.getU8Memory().set(data, ptr);
    this.vectorLen = data.length;
    return ptr;
  }

  private passF32(data: Float32Array): number {
    const ptr = this.wasm.__wbindgen_malloc_command_export(data.length * 4, 4) >>> 0;
    this.getF32Memory().set(data, ptr / 4);
    this.vectorLen = data.length;
    return ptr;
  }

  processFrame(frame: Float32Array): Float32Array {
    if (!this.statePtr) {
      throw new Error('DeepFilterNet3 instance has been disposed.');
    }
    if (frame.length !== this.frameLength) {
      throw new Error(`Expected ${this.frameLength} samples per frame, received ${frame.length}.`);
    }
    const ptr = this.passF32(frame);
    return this.wasm.df_process_frame(this.statePtr, ptr, this.vectorLen);
  }

  /**
   * Processes a full mono 48 kHz Float32Array buffer offline with progress updates.
   * Pads the tail to a full frame boundary and slices back to original length.
   */
  processBuffer(
    input: Float32Array,
    onProgress?: (fraction: number) => void,
    signal?: AbortSignal
  ): Float32Array {
    const fl = this.frameLength;
    const totalSamples = input.length;
    const totalFrames = Math.ceil(totalSamples / fl);
    const output = new Float32Array(totalSamples);
    const frameBuf = new Float32Array(fl);

    const progressStep = Math.max(1, Math.floor(totalFrames / 80));

    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) {
        throw new DOMException('Processing cancelled', 'AbortError');
      }
      const offset = f * fl;
      const remaining = totalSamples - offset;
      if (remaining >= fl) {
        frameBuf.set(input.subarray(offset, offset + fl));
      } else {
        frameBuf.fill(0);
        frameBuf.set(input.subarray(offset, totalSamples));
      }
      const cleaned = this.processFrame(frameBuf);
      const copyLen = Math.min(fl, remaining);
      output.set(cleaned.subarray(0, copyLen), offset);

      if (f % progressStep === 0 || f === totalFrames - 1) {
        onProgress?.((f + 1) / totalFrames);
      }
    }

    // Keep textDecoder referenced for potential future debug reads.
    void this.textDecoder;
    return output;
  }

  dispose(): void {
    if (this.statePtr) {
      // `df_create` returns a raw DFState pointer managed inside Rust/wasm.
      try {
        this.wasm.__wbg_dfstate_free(this.statePtr, 0);
      } catch {
        // Ignore if runtime freed it during abort/teardown.
      }
      this.statePtr = 0;
    }
    this.cachedF32 = null;
    this.cachedU8 = null;
  }
}

async function ensureGzipped(bytes: ArrayBuffer): Promise<Uint8Array> {
  const header = new Uint8Array(bytes, 0, 2);
  if (header[0] === 0x1f && header[1] === 0x8b) {
    return new Uint8Array(bytes);
  }
  if (typeof CompressionStream !== 'undefined') {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return new Uint8Array(bytes);
}

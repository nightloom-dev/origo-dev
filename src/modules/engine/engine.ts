import type { Engine, Outcome } from '../../contracts';
import { loadCore } from '../../core';

const failed = (code: 'core_failed' | 'server_down', detail: string): Outcome<never> => ({ ok: false, code, detail });

/** The engine without the worker around it. `loadWasm` returns the bytes of the module. */
export function createEngine(loadWasm: () => Promise<ArrayBuffer>): Engine {
  return {
    async ready() {
      try {
        const wasm = await loadWasm();
        await loadCore(wasm);
        return { ok: true, value: { wasmBytes: wasm.byteLength } };
      } catch (error) {
        return failed('core_failed', String(error));
      }
    },
    checkAddress: async () => failed('server_down', 'no relay is connected yet'),
    checkDocument: async () => failed('server_down', 'no relay is connected yet'),
  };
}

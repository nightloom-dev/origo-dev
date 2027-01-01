// The public API of the npm package.
import type { Core } from '../../contracts';
import { loadCore as instantiate } from '../../core';

export type * from '../../contracts';
export * from './rpc';

/** The module that the package ships, next to this file. Node cannot `fetch` a file, a browser has no file system. */
async function ownWasm(): Promise<BufferSource> {
  const url = new URL('./origo_core.wasm', import.meta.url);
  if (url.protocol === 'file:') {
    const { readFile } = await import(/* @vite-ignore */ /* webpackIgnore: true */ 'node:fs/promises');
    return new Uint8Array(await readFile(url));
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`cannot load the WebAssembly module: HTTP ${response.status}`);
  return response.arrayBuffer();
}

/** Starts the checks. Without `wasm` the module of the package is loaded; pass the bytes to load it your own way. */
export async function loadCore(wasm?: BufferSource): Promise<Core> {
  return instantiate(wasm ?? (await ownWasm()));
}

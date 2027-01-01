// The Web Worker: runs the engine off the main thread, so a long check does not freeze the page.
import { createEngine } from './engine';
import type { Call, Reply } from './index';

const engine = createEngine(
  async () => {
    const response = await fetch(new URL('../../core/origo_core.wasm', import.meta.url));
    if (!response.ok) throw new Error(`the core did not load: HTTP ${response.status}`);
    return response.arrayBuffer();
  },
  // The relay answers under the address of the site.
  (path) => fetch(path),
);

self.onmessage = async ({ data }: MessageEvent<Call>) => {
  const method = engine[data.method] as (...args: unknown[]) => Promise<unknown>;
  const reply: Reply = { id: data.id, outcome: await method(...data.args) };
  self.postMessage(reply);
};

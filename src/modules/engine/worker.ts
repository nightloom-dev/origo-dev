// The Web Worker: runs the engine off the main thread, so a long check does not freeze the page.
import { createEngine } from './engine';
import type { TipStage } from '../../contracts';
import type { Call, Reply } from './index';
import { RECORDED, recordedFetch } from './recorded';
import type { Fetch } from './relay';

// The relay answers under the address of the site.
const site: Fetch = (path) => fetch(path);

const engine = createEngine(
  async () => {
    const response = await fetch(new URL('../../core/origo_core.wasm', import.meta.url));
    if (!response.ok) throw new Error(`the core did not load: HTTP ${response.status}`);
    return response.arrayBuffer();
  },
  RECORDED ? recordedFetch(site) : site,
);

self.onmessage = async ({ data }: MessageEvent<Call>) => {
  const method = engine[data.method] as (...args: unknown[]) => Promise<unknown>;
  const send = (reply: Reply) => self.postMessage(reply);
  const onStage = (stage: TipStage) => send({ id: data.id, stage });
  const args = data.method === 'checkTip' ? [onStage] : data.args;
  send({ id: data.id, outcome: await method(...args) });
};

// Load the core now: a file may be opened after the network is gone. A failure is an outcome, and the next call tries again.
void engine.ready();

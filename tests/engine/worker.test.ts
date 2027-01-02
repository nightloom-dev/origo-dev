// The worker with the real module behind a network that goes away.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Call, Reply } from '../../src/modules/engine/index';

const receipt = new Uint8Array(readFileSync('tests/engine/payment-receipt.hex'));
// Built by `npm run wasm:debug`.
const wasm = new Uint8Array(readFileSync('target/wasm32-unknown-unknown/debug/origo_core.wasm'));
const readAlone = { ok: true, value: { kind: 'payment_receipt', trust: null, verdict: { status: 'well_formed', reason: 'no_verified_block' } } };

let online: boolean;
let coreRequests: number;
let scope: { onmessage?: (event: { data: Call }) => Promise<void>; postMessage: (reply: Reply) => void };
let replies: Reply[];

beforeEach(() => {
  online = true;
  coreRequests = 0;
  replies = [];
  scope = { postMessage: (reply) => replies.push(reply) };
  vi.resetModules();
  vi.stubGlobal('self', scope);
  vi.stubGlobal('fetch', async (url: URL | string) => {
    const isCore = String(url).endsWith('origo_core.wasm');
    if (isCore) coreRequests++;
    if (!online) throw new TypeError('Failed to fetch');
    return isCore ? new Response(wasm) : new Response('{}', { status: 502 });
  });
});
afterEach(() => vi.unstubAllGlobals());

const startWorker = () => import('../../src/modules/engine/worker');

/** Lets everything that is ready to run finish. */
const settled = () => new Promise((resolve) => setImmediate(resolve));

async function checkReceipt(): Promise<unknown> {
  await scope.onmessage!({ data: { id: 1, method: 'checkDocument', args: [receipt] } });
  const reply = replies.pop()!;
  return 'outcome' in reply && reply.outcome;
}

test('loads the core when it starts, and a receipt is read after the network is gone', async () => {
  await startWorker();
  expect(coreRequests).toBe(1);
  await settled();
  online = false;
  expect(await checkReceipt()).toMatchObject(readAlone);
  expect(coreRequests).toBe(1);
  expect(replies).toEqual([]);
});

test('a call made while the core is loading does not load it again', async () => {
  await startWorker();
  expect(await checkReceipt()).toMatchObject(readAlone);
  expect(coreRequests).toBe(1);
});

test('loads the core again on the next call when the first load failed', async () => {
  online = false;
  await startWorker();
  await settled();
  expect(coreRequests).toBe(1);
  online = true;
  expect(await checkReceipt()).toMatchObject(readAlone);
  expect(coreRequests).toBe(2);
});

import { readFileSync } from 'node:fs';
import { beforeAll, expect, test } from 'vitest';
import type { Core } from '../src/contracts';
import { loadCore } from '../src/core';

// Built by `npm run wasm:debug`.
const WASM = 'target/wasm32-unknown-unknown/debug/origo_core.wasm';
const ZERO = '00'.repeat(32);

let core: Core;
beforeAll(async () => {
  core = await loadCore(readFileSync(WASM));
});

test('the module imports nothing', async () => {
  expect(WebAssembly.Module.imports(await WebAssembly.compile(readFileSync(WASM)))).toEqual([]);
});

test('the module does not name the folders of the machine that built it', () => {
  const bytes = readFileSync(WASM).toString('latin1');
  expect(bytes).toContain('/cargo/registry/src/');
  expect(bytes).not.toMatch(/(?<!\/cargo)\/registry\/src\//);
});

test('a 64-bit number above 2^53 reaches the core as it is', () => {
  const huge = 2n ** 64n - 1n;
  const proof = { height: huge, blockHash: ZERO, logSlots: 24, slots: [], siblings: [] };
  expect(core.verifySlots({ chain: 0, height: huge }, 'not an address', proof)).toMatchObject({
    status: 'rejected',
    reason: 'malformed',
  });
  expect(() => core.verifySlots({ chain: 0, height: huge + 1n }, '', proof)).toThrow('64-bit');
});

test('random bytes do not break the module', () => {
  let seed = 1;
  for (let size = 0; size < 2000; size += 97) {
    const file = Uint8Array.from({ length: size }, () => (seed = (seed * 48271) % 2147483647) & 255);
    expect(core.detectDocument(file)).toBe('unknown');
    for (const verdict of [core.verifyPaymentReceipt(file), core.decodeContract(file), core.decodeVotingRecovery(file), core.verifyContractReceipt(file)]) {
      expect(['unverified', 'rejected']).toContain(verdict.status);
    }
  }
});

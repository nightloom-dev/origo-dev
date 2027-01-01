import { readFileSync } from 'node:fs';
import { beforeAll, expect, test } from 'vitest';
import type { Core } from '../../src/contracts';
import { loadCore } from '../../src/core';

// Damaged documents given to the built module, where a panic is a trap that fails the call. The Rust tests damage
// every byte; the debug module is too slow for that, so a sample with a fixed seed is taken here.

// Built by `npm run wasm:debug`.
const WASM = 'target/wasm32-unknown-unknown/debug/origo_core.wasm';
const SAMPLES = 20;
/** Hashing is slow in the debug module. */
const TIMEOUT = 60_000;

let core: Core;
beforeAll(async () => {
  core = await loadCore(readFileSync(WASM));
});

const fixture = (name: string) =>
  Uint8Array.from(Buffer.from(readFileSync(`crates/documents/tests/fixtures/${name}.hex`, 'utf8').trim(), 'hex'));

let seed = 1;
const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;

/** One bit changed, a cut, and eight bytes of ones where a length may be read. */
function damaged(file: Uint8Array): Uint8Array[] {
  const at = random(file.length);
  const flipped = file.slice();
  flipped[at]! ^= 1 << random(8);
  const huge = file.slice();
  huge.fill(0xff, at, at + 8);
  return [flipped, file.slice(0, at), huge];
}

// A recovery file is any file with a contract attached to it.
const recovery = () => new Uint8Array([...Buffer.from('head'), ...fixture('vault')]);

test.each([
  ['payment_receipt', () => fixture('payment_receipt'), (file: Uint8Array) => core.verifyPaymentReceipt(file)],
  ['contract_receipt', () => fixture('contract_receipt'), (file: Uint8Array) => core.verifyContractReceipt(file)],
  ['contract', () => fixture('contract'), (file: Uint8Array) => core.decodeContract(file)],
  ['voting_recovery', recovery, (file: Uint8Array) => core.decodeVotingRecovery(file)],
] as const)('a damaged %s gets an answer and is never verified', (kind, make, parse) => {
  const good = make();
  expect(core.detectDocument(good)).toBe(kind);
  expect(parse(good).status).toBe('well_formed');
  for (let sample = 0; sample < SAMPLES; sample++) {
    for (const file of damaged(good)) {
      core.detectDocument(file);
      expect(parse(file).status).not.toBe('verified');
    }
  }
}, TIMEOUT);

test('noise after a true start gets an answer', () => {
  const starts = ['payment_receipt', 'contract_receipt', 'contract'].map((name) => fixture(name).slice(0, 10));
  for (const start of starts) {
    for (let sample = 0; sample < SAMPLES; sample++) {
      const noise = Uint8Array.from({ length: random(2000) }, () => random(256));
      const file = new Uint8Array([...start, ...noise]);
      core.detectDocument(file);
      // No block is verified in this session, so no answer may say `verified`.
      const verdicts = [
        core.verifyPaymentReceipt(file),
        core.verifyContractReceipt(file),
        core.decodeContract(file),
        core.decodeVotingRecovery(file),
      ];
      expect(verdicts.map((verdict) => verdict.status)).not.toContain('verified');
    }
  }
}, TIMEOUT);

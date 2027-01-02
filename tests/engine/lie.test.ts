// The forgeries against a small network, judged by the rules of the real core.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { Reason } from '../../src/contracts';
import { ADDRESS, ENTRY, OWNER, contract, network, ownerOf, real, rootOf } from './network';

const MAX = 2n ** 64n - 1n;
const hexOf = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');
const walletFile = (bytes: Uint8Array) =>
  new TextEncoder().encode(JSON.stringify({ format: 'parano1d-contract', version: 1, name: 'Rent', opening_hex: hexOf(bytes) }));
const receipt = new Uint8Array(readFileSync('tests/engine/payment-receipt.hex'));
const refused = (reason: Reason) => ({ status: 'rejected', reason });

describe('an inflated balance', () => {
  test('is refused by the state root, and the real one is verified', async () => {
    const result = await network().play({ kind: 'inflated_balance', address: ADDRESS });
    expect(result).toMatchObject({
      honest: { status: 'verified', facts: { total: 100n } },
      trust: { kind: 'checkpoint' },
      played: { change: { what: 'balance', real: 100n, said: 1000n }, verdict: refused('state_root') },
    });
    expect(result.played!.milliseconds).toBeGreaterThan(0);
  });

  test.each([
    [0n, 0n],
    [70n, 70n],
    [99n, 99n],
    [101n, 101n],
    [MAX, MAX],
    [MAX + 1n, MAX],
    [-5n, 0n],
  ])('the number %s of the reader is played as %s and refused', async (claim, said) => {
    const { played } = await network().play({ kind: 'inflated_balance', address: ADDRESS, said: claim });
    expect(played).toMatchObject({ change: { real: 100n, said }, verdict: refused('state_root') });
  });

  test('the truth is verified', async () => {
    const { played } = await network().play({ kind: 'inflated_balance', address: ADDRESS, said: 100n });
    expect(played).toMatchObject({ change: { real: 100n, said: 100n }, verdict: { status: 'verified', facts: { total: 100n } } });
  });

  test('is not played when the server itself lies or names no coins', async () => {
    const lying = network({ owner: '08'.repeat(32) });
    expect(await lying.play({ kind: 'inflated_balance', address: ADDRESS })).toMatchObject({ honest: refused('owner_mismatch'), played: null });
    const empty = await network({ values: [] }).play({ kind: 'inflated_balance', address: ADDRESS });
    expect(empty).toMatchObject({ honest: { status: 'well_formed', reason: 'no_coins_named' }, played: null });
  });

  test('of a mistyped address asks the server nothing', async () => {
    const { engine, requests } = network();
    expect(await engine.playLie({ kind: 'inflated_balance', address: `${ADDRESS}x` })).toMatchObject({ ok: false, code: 'bad_address' });
    expect(requests).toEqual([]);
  });
});

describe('a forged receipt', () => {
  const binary = new Uint8Array(Buffer.from(Buffer.from(receipt).toString().replace(/\s/g, ''), 'hex'));

  test.each([['hex', receipt], ['binary', binary]])('of a %s file is refused by its summary', async (_, file) => {
    const before = file.slice();
    const { play, chains } = network();
    expect(await play({ kind: 'forged_receipt', file })).toMatchObject({
      honest: { status: 'verified' },
      trust: { kind: 'checkpoint' },
      played: { change: { what: 'payment', real: 9n, said: 90n }, verdict: refused('summary_mismatch') },
    });
    expect(file).toEqual(before);
    expect(chains.size).toBe(0);
  });

  test('is not played when the block of the receipt is not verified', async () => {
    const result = await network({ tip: 499 }).play({ kind: 'forged_receipt', file: receipt });
    expect(result).toMatchObject({ honest: { status: 'well_formed', reason: 'no_verified_block' }, trust: null, played: null });
  });

  test.each(['/v1/tip', '/checkpoint.json', '/v1/headers'])('needs a server that answers %s', async (broken) => {
    const { engine, state } = network();
    state.onRequest = (path) => {
      if (path.startsWith(broken)) throw new TypeError('Failed to fetch');
    };
    expect(await engine.playLie({ kind: 'forged_receipt', file: receipt })).toMatchObject({ ok: false, code: 'server_down' });
  });
});

describe('changed terms', () => {
  const file = contract();

  test.each([
    ['binary', file],
    ['hex', new TextEncoder().encode(hexOf(file))],
    ['wallet', walletFile(file)],
  ])('of a %s file lead to an address without the coins', async (_, form) => {
    const { address } = real.decodeContract(file).facts!;
    const other = contract(900n + 525_600n);
    expect(await network({ owner: ownerOf(address) }).play({ kind: 'changed_terms', file: form })).toMatchObject({
      honest: { status: 'verified', facts: { address } },
      played: {
        change: {
          what: 'terms',
          real: { deadline: 900n, address },
          said: { deadline: 526_500n, address: real.decodeContract(other).facts!.address },
        },
        verdict: refused('owner_mismatch'),
      },
    });
  });

  test('move the last possible deadline back', async () => {
    const late = contract(MAX);
    const owner = ownerOf(real.decodeContract(late).facts!.address);
    const { played } = await network({ owner }).play({ kind: 'changed_terms', file: late });
    expect(played).toMatchObject({ change: { said: { deadline: MAX - 525_600n } }, verdict: refused('owner_mismatch') });
  });

  test('are not played for a contract without coins or a file that cannot be read', async () => {
    const empty = await network({ values: [] }).play({ kind: 'changed_terms', file });
    expect(empty).toMatchObject({ honest: { reason: 'no_coins_named' }, played: null });
    const { play, requests } = network();
    expect(await play({ kind: 'changed_terms', file: file.slice(0, 600) })).toMatchObject({ honest: refused('malformed'), played: null });
    expect(requests).toEqual([]);
  });
});

test.each(['forged_receipt', 'changed_terms'] as const)('%s of another kind of file is not a forgery', async (kind) => {
  const { play, requests } = network();
  const file = kind === 'forged_receipt' ? contract() : receipt;
  expect(await play({ kind, file })).toMatchObject({ honest: { status: 'unverified', reason: 'not_supported_here' }, played: null });
  expect(requests).toEqual([]);
});

describe('a weaker chain', () => {
  test('is refused by the work of its last block', async () => {
    const { play, requests, chains } = network();
    const { honest, played } = await play({ kind: 'weaker_chain' });
    expect(honest).toMatchObject({ status: 'verified', block: { height: 481n } });
    expect(played).toMatchObject({ change: { what: 'state_root', height: 481n }, verdict: refused('proof_of_work') });
    const { change } = played!;
    expect(change.said).not.toBe(change.real);
    expect(change.real).toBe(rootOf([70n, 30n].map((value, i) => ({ slotIndex: i + 7, value, creationId: BigInt(i + 1), owner: OWNER }))));
    expect(requests).toContain('/v1/headers?from=445&count=37');
    expect(chains.size).toBe(0);
  });

  test('is not played when the headers of the server do not pass', async () => {
    expect(await network({ spoilHeaders: true }).play({ kind: 'weaker_chain' })).toMatchObject({ honest: refused('broken_chain'), played: null });
  });

  test('needs a server that has a block after the checkpoint', async () => {
    const { engine } = network({ tip: ENTRY });
    expect(await engine.playLie({ kind: 'weaker_chain' })).toMatchObject({ ok: false, code: 'server_answer' });
  });
});

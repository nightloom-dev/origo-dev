// The forgeries against a small network. No build trusts a test checkpoint, so a stand-in plays the chain and the slots, and it
// follows the rules of the real core: a root over the slots, one owner, work of each new block. The real module reads files.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import type { BlockAt, BlockRef, Core, Lie, LieResult, Reason, SlotProof, Verdict } from '../../src/contracts';
import { loadCore } from '../../src/core';
import { createEngine } from '../../src/modules/engine/engine';

const SIZE = 212;
const ENTRY = 480;
const TIP = 600;
const OWNER = '07'.repeat(32);
const ADDRESS = 'o1qurswpc8qurswpc8qurswpc8qurswpc8qurswpc8qurswpc8qursnp6gz8';
const MAX = 2n ** 64n - 1n;
const DEADLINE = 602;

const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const rootOf = (slots: SlotProof['slots']) => sha(slots.map((s) => [s.slotIndex, s.value, s.creationId, s.owner].join()).join(';'));
const enough = (hash: string) => hash.startsWith('00');

/** The 32 bytes of an address: its letters without the prefix and the checksum, 5 bits each. */
function ownerOf(address: string): string {
  const bits = [...address.slice(2, -6)].map((c) => 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'.indexOf(c).toString(2).padStart(5, '0')).join('');
  return bits.slice(0, 256).replace(/.{4}/g, (four) => parseInt(four, 2).toString(16));
}

/** Linked headers up to the tip, in the layout of the network. Those above the entry carry work. */
function mine(root: string): Buffer[] {
  const headers: Buffer[] = [];
  for (let height = 0; height <= TIP; height++) {
    const header = Buffer.alloc(SIZE);
    header.write(height ? sha(headers[height - 1]!) : '', 0, 'hex');
    header.write(root, 32, 'hex');
    header.writeBigUInt64LE(1_798_000_000n + BigInt(height) * 30n, 96);
    header.writeBigUInt64LE(BigInt(height), 104);
    while (height > ENTRY && !enough(sha(header))) header.writeUInt32LE(header.readUInt32LE(144) + 1, 144);
    headers.push(header);
  }
  return headers;
}

const no = (status: 'rejected' | 'unverified' | 'well_formed', reason: Reason) =>
  ({ status, reason, block: null, checked: [], notChecked: [], facts: null }) satisfies Verdict<never>;

let real: Core;
beforeAll(async () => {
  // Built by `npm run wasm:debug`.
  real = await loadCore(new Uint8Array(readFileSync('target/wasm32-unknown-unknown/debug/origo_core.wasm')));
});

interface Options {
  values?: bigint[];
  owner?: string;
  spoilHeaders?: boolean;
  tip?: number;
}

function network({ values = [70n, 30n], owner = OWNER, spoilHeaders, tip = TIP }: Options = {}) {
  const slots = values.map((value, i) => ({ slotIndex: i + 7, value, creationId: BigInt(i + 1), owner }));
  const headers = mine(rootOf(slots));
  const requests: string[] = [];
  const text = (value: object) =>
    new Response(JSON.stringify(value, (_, v: unknown) => (typeof v === 'bigint' ? String(v) : v)));
  const fetch = async (path: string) => {
    requests.push(path);
    const url = new URL(path, 'http://relay');
    const at = { height: BigInt(tip), logSlots: 24 };
    if (url.pathname === '/checkpoint.json') {
      const entries = [{ height: BigInt(ENTRY), hash: sha(headers[ENTRY]!) }];
      return text({ publisher: 'test', publishedAt: 1n, entries, signature: '00' });
    }
    if (url.pathname === '/v1/tip') return text({ ...at, hash: sha(headers[tip]!) });
    if (url.pathname.startsWith('/v1/owners/')) return text({ slots });
    if (url.pathname === '/v1/slot-proofs') return text({ ...at, blockHash: sha(headers[tip]!), slots, siblings: [] });
    const from = Number(url.searchParams.get('from'));
    const part = Buffer.concat(headers.slice(from, from + Number(url.searchParams.get('count'))));
    if (spoilHeaders) part[40]! ^= 1;
    return new Response(new Uint8Array(part));
  };

  const chains = new Map<number, Buffer[]>();
  let made = 0;
  const blockOf = (header: Buffer) => ({ height: header.readBigUInt64LE(104), hash: sha(header), time: header.readBigUInt64LE(96) });
  const core: Core = {
    ...real,
    verifyHeaderChain({ entries }, bytes) {
      const chain = Array.from({ length: bytes.length / SIZE }, (_, i) => Buffer.from(bytes.slice(i * SIZE, (i + 1) * SIZE)));
      const refused = (reason: Reason) => ({ verdict: no('rejected', reason), chain: null, trust: null });
      if (chain.some((header, i) => i > 0 && header.toString('hex', 0, 32) !== sha(chain[i - 1]!))) return refused('broken_chain');
      if (!chain.some((header) => sha(header) === entries[0]!.hash)) return refused('checkpoint_mismatch');
      if (chain.some((header) => blockOf(header).height > entries[0]!.height && !enough(sha(header)))) return refused('proof_of_work');
      chains.set(++made, chain);
      const block = blockOf(chain.at(-1)!);
      const verdict: Verdict<BlockRef> = { status: 'verified', reason: null, block, checked: [], notChecked: [], facts: block };
      return { verdict, chain: made, trust: { kind: 'checkpoint', publisher: 'test', publishedAt: 1n, height: BigInt(ENTRY) } };
    },
    forgetChain: (chain) => void chains.delete(chain),
    verifySlots(at, address, proof) {
      const header = find(at);
      if (!header) return real.verifySlots({ chain: 0, height: 0n }, address, proof);
      if (!proof.slots.length) return no('well_formed', 'no_coins_named');
      if (proof.slots.some((slot) => slot.owner !== ownerOf(address))) return no('rejected', 'owner_mismatch');
      if (rootOf(proof.slots) !== header.toString('hex', 32, 64)) return no('rejected', 'state_root');
      const total = proof.slots.reduce((sum, slot) => sum + slot.value, 0n);
      return { ...no('unverified', 'state_root'), status: 'verified', reason: null, facts: { address, total, coins: proof.slots } };
    },
    verifyPaymentReceipt(file, at) {
      const verdict = real.verifyPaymentReceipt(file);
      return at && find(at) && verdict.status === 'well_formed' ? { ...verdict, status: 'verified', reason: null } : verdict;
    },
  };
  const find = ({ chain, height }: BlockAt) => chains.get(chain)?.find((header) => blockOf(header).height === height);
  const engine = createEngine(async () => new ArrayBuffer(8), fetch, async () => core);
  return {
    requests,
    chains,
    async play(lie: Lie): Promise<LieResult> {
      const result = await engine.playLie(lie);
      if (!result.ok) throw new Error(`${result.code}: ${result.detail}`);
      return result.value;
    },
    engine,
  };
}

/** A contract that only returns its coins to one address after the deadline. */
function contract(deadline = 900n): Uint8Array {
  const bytes = Buffer.alloc(699);
  bytes.write('NOIDOBJ3');
  bytes.writeUInt16LE(3, 8);
  bytes.writeBigUInt64LE(deadline, DEADLINE);
  bytes[698] = 8;
  return new Uint8Array(bytes);
}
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

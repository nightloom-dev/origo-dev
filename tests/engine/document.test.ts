// Dropped files against a stand-in relay. No build trusts a test checkpoint, so a stand-in core plays the verified chain: it
// follows the rules of the real one for the range of headers and for the depth of a block. The real module reads a receipt.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { BlockAt, ChainResult, Checkpoint, Core, DocumentKind, Trust } from '../../src/contracts';
import { loadCore } from '../../src/core';
import { createEngine } from '../../src/modules/engine/engine';

const HEADER_BYTES = 212;
const CONTRACT = 'o1contract';
const FILE = new TextEncoder().encode('secret content');
const hash = 'aa'.repeat(32);
const trust: Trust = { kind: 'checkpoint', publisher: 'test', publishedAt: 1798761600n, height: 3000n };

interface RelayOptions {
  tip?: number;
  entries?: number[];
  status?: (path: string) => Response | undefined;
}

/** Every header carries its height in the first 8 bytes. */
function relay({ tip = 6100, entries = [3000, 6000], status }: RelayOptions = {}) {
  const requests: string[] = [];
  const fetch = async (path: string): Promise<Response> => {
    requests.push(path);
    const refused = status?.(path);
    if (refused) return refused;
    const url = new URL(path, 'http://relay');
    if (url.pathname === '/checkpoint.json') {
      return Response.json({
        publisher: 'test',
        publishedAt: '1798761600',
        entries: entries.map((height) => ({ height: String(height), hash })),
        signature: '00'.repeat(64),
      });
    }
    if (url.pathname === '/v1/tip') return Response.json({ height: String(tip), hash, logSlots: 24 });
    if (url.pathname.startsWith('/v1/owners/')) return Response.json({ slots: [] });
    const [from, count] = ['from', 'count'].map((name) => Number(url.searchParams.get(name)));
    const bytes = new Uint8Array(count! * HEADER_BYTES);
    for (let i = 0; i < count!; i++) new DataView(bytes.buffer).setBigUint64(i * HEADER_BYTES, BigInt(from! + i));
    return new Response(bytes);
  };
  return { fetch, requests, headerRequests: () => requests.filter((path) => path.startsWith('/v1/headers')) };
}

interface CoreOptions {
  kind?: DocumentKind;
  height?: bigint;
  /** What the check without a block says. */
  alone?: 'well_formed' | 'rejected' | 'unverified';
  otherBlock?: boolean;
  badChain?: boolean;
}

function core({ kind = 'payment_receipt', height = 4000n, alone = 'well_formed', otherBlock, badChain }: CoreOptions = {}) {
  const kept = new Map<number, { first: bigint; last: bigint }>();
  const forgotten: number[] = [];
  const block = { height, hash, time: 1798761600n };
  const facts = { claimedHeight: height };
  const untied = { status: alone, reason: 'no_verified_block', block: null, checked: [], notChecked: [], facts };
  const receipt = (_: Uint8Array, at?: BlockAt) => {
    if (!at || alone !== 'well_formed') return alone === 'well_formed' ? untied : { ...untied, facts: null };
    const range = kept.get(at.chain);
    if (!range || at.height < range.first || at.height > range.last) return untied;
    if (otherBlock) return { ...untied, reason: 'block_mismatch' };
    const notChecked = range.last - at.height < 18n ? ['block_not_final'] : [];
    return { ...untied, status: 'verified', reason: null, block, notChecked };
  };
  const contract = { address: CONTRACT, template: null, parties: [], unlockHeight: null, rules: [] };
  const decoded = (value: object) => ({ ...untied, facts: alone === 'well_formed' ? value : null });
  const stand = {
    detectDocument: () => kind,
    verifyPaymentReceipt: vi.fn(receipt),
    verifyContractReceipt: vi.fn(receipt),
    decodeContract: () => decoded(contract),
    decodeVotingRecovery: () => decoded({ contract, unlockHeight: 9n, returnAddress: 'o1back' }),
    verifyHeaderChain({ entries }: Checkpoint, headers: Uint8Array): ChainResult {
      const at = (offset: number) => new DataView(headers.buffer).getBigUint64(offset);
      const [first, last] = [at(0), at(headers.length - HEADER_BYTES)];
      const anchor = entries.findLast((entry) => entry.height >= first && entry.height <= last)?.height;
      const context = anchor !== undefined && (last === anchor || anchor - first >= (anchor < 35n ? anchor : 35n));
      const newest = { height: last, hash, time: 1798761600n };
      const verdict = { reason: null, block: newest, checked: [], notChecked: [], facts: newest };
      if (!context || badChain) {
        return { verdict: { ...verdict, status: 'rejected', reason: 'malformed', block: null, facts: null }, chain: null, trust: null };
      }
      kept.set(3, { first, last });
      return { verdict: { ...verdict, status: 'verified' }, chain: 3, trust };
    },
    verifySlots: (_: BlockAt, address: string) => ({
      ...untied,
      status: 'verified',
      reason: null,
      facts: { address, total: 0n, coins: [] },
    }),
    forgetChain(chain: number) {
      kept.delete(chain);
      forgotten.push(chain);
    },
  };
  return { stand, forgotten };
}

const check = (fetch: (path: string) => Promise<Response>, stand: object) =>
  createEngine(async () => new ArrayBuffer(8), fetch, async () => stand as Core).checkDocument(FILE);

const down = () => new Response('{}', { status: 502 });

let spies: { mock: { calls: unknown[][] } }[];
beforeEach(() => {
  spies = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((name) => vi.spyOn(console, name));
});
afterEach(() => {
  expect(spies.flatMap((spy) => spy.mock.calls)).toEqual([]);
  vi.restoreAllMocks();
});

test('an unknown file asks the server nothing', async () => {
  const server = relay();
  expect(await check(server.fetch, core({ kind: 'unknown' }).stand)).toEqual({ ok: true, value: { kind: 'unknown', trust: null } });
  expect(server.requests).toEqual([]);
});

describe('a receipt', () => {
  test.each([
    ['far below an entry', 2900, 6100, 'from=2900&count=101', true],
    ['just below an entry', 2990, 6100, 'from=2965&count=44', true],
    ['on an entry', 3000, 6100, 'from=2965&count=54', true],
    ['between two entries', 4000, 6100, 'from=4000&count=2001', true],
    ['above the newest entry', 6050, 6100, 'from=5965&count=104', true],
    ['18 blocks below the tip', 6082, 6100, 'from=5965&count=136', true],
    ['17 blocks below the tip', 6083, 6100, 'from=5965&count=136', false],
    ['at the tip', 6100, 6100, 'from=5965&count=136', false],
    ['on an entry that is the tip', 6000, 6000, 'from=6000&count=1', false],
    ['of a server behind the newest entry', 4000, 5000, 'from=2965&count=1054', true],
  ])('%s is verified with the headers it needs', async (_, height, tip, range, final) => {
    const server = relay({ tip });
    const { stand, forgotten } = core({ height: BigInt(height) });
    const result = await check(server.fetch, stand);
    expect(result).toMatchObject({
      ok: true,
      value: { kind: 'payment_receipt', trust, verdict: { status: 'verified', notChecked: final ? [] : ['block_not_final'] } },
    });
    expect(server.requests).toEqual(['/v1/tip', '/checkpoint.json', `/v1/headers?${range}`]);
    expect(forgotten).toEqual([3]);
  });

  test('near the first block the context starts at the first block', async () => {
    const server = relay({ entries: [10] });
    expect(await check(server.fetch, core({ height: 5n }).stand)).toMatchObject({ value: { verdict: { status: 'verified' } } });
    expect(server.headerRequests()).toEqual(['/v1/headers?from=0&count=24']);
  });

  test('above the tip stays well formed without a download', async () => {
    for (const height of [6101n, 2n ** 64n - 1n]) {
      const server = relay();
      const result = await check(server.fetch, core({ height }).stand);
      expect(result).toMatchObject({ ok: true, value: { trust: null, verdict: { status: 'well_formed', reason: 'no_verified_block' } } });
      expect(server.headerRequests()).toEqual([]);
    }
  });

  test.each(['rejected', 'unverified'] as const)('that is %s by itself asks the server nothing', async (alone) => {
    const server = relay();
    expect(await check(server.fetch, core({ alone }).stand)).toMatchObject({ ok: true, value: { trust: null, verdict: { status: alone } } });
    expect(server.requests).toEqual([]);
  });

  test('of a contract is checked by its own check', async () => {
    const { stand } = core({ kind: 'contract_receipt' });
    expect(await check(relay().fetch, stand)).toMatchObject({ value: { kind: 'contract_receipt', trust, verdict: { status: 'verified' } } });
    expect(stand.verifyContractReceipt).toHaveBeenLastCalledWith(FILE, { chain: 3, height: 4000n });
    expect(stand.verifyPaymentReceipt).not.toHaveBeenCalled();
  });

  test('from another block keeps the answer of the core', async () => {
    const { stand, forgotten } = core({ otherBlock: true });
    expect(await check(relay().fetch, stand)).toMatchObject({ value: { verdict: { status: 'well_formed', reason: 'block_mismatch' } } });
    expect(forgotten).toEqual([3]);
  });

  test('is not rejected because of headers that do not pass', async () => {
    const result = await check(relay().fetch, core({ badChain: true }).stand);
    expect(result).toMatchObject({ ok: true, value: { trust: null, verdict: { status: 'well_formed', reason: 'no_verified_block' } } });
  });

  test('forgets the chain when the core fails', async () => {
    const { stand, forgotten } = core();
    const { getMockImplementation } = stand.verifyPaymentReceipt;
    const receipt = getMockImplementation()!;
    stand.verifyPaymentReceipt.mockImplementation((file, at) => {
      if (at) throw new Error('unreachable');
      return receipt(file, at);
    });
    expect(await check(relay().fetch, stand)).toMatchObject({ ok: false, code: 'core_failed' });
    expect(forgotten).toEqual([3]);
  });

  describe.each(['payment_receipt', 'contract_receipt'] as const)('of the kind %s', (kind) => {
    const alone = { ok: true, value: { kind, trust: null, verdict: { status: 'well_formed', reason: 'no_verified_block', block: null } } };

    test.each(['/v1/tip', '/checkpoint.json', '/v1/headers'])('is checked by itself when %s is down', async (broken) => {
      const server = relay({ status: (path) => (path.startsWith(broken) ? down() : undefined) });
      expect(await check(server.fetch, core({ kind }).stand)).toMatchObject(alone);
      expect(server.requests.at(-1)).toContain(broken);
    });

    test('is checked by itself without a network', async () => {
      const offline = () => Promise.reject(new TypeError('Failed to fetch'));
      expect(await check(offline, core({ kind }).stand)).toMatchObject(alone);
    });

    test('is still rejected when the server is down', async () => {
      const result = await check(relay({ status: down }).fetch, core({ kind, alone: 'rejected' }).stand);
      expect(result).toMatchObject({ ok: true, value: { kind, trust: null, verdict: { status: 'rejected' } } });
    });

    test('has no verdict when the core fails and the server is down', async () => {
      const { stand } = core({ kind });
      for (const verify of [stand.verifyPaymentReceipt, stand.verifyContractReceipt]) {
        verify.mockImplementation(() => {
          throw new Error('unreachable');
        });
      }
      expect(await check(relay({ status: down }).fetch, stand)).toMatchObject({ ok: false, code: 'core_failed' });
    });
  });

  test.each<[string, RelayOptions]>([
    ['cuts the headers short', { status: (path) => (path.startsWith('/v1/headers') ? new Response(new Uint8Array(212)) : undefined) }],
    ['is behind every entry', { tip: 2000 }],
  ])('is checked by itself when the server %s', async (_, options) => {
    const result = await check(relay(options).fetch, core({ height: 1000n }).stand);
    expect(result).toMatchObject({ ok: true, value: { trust: null, verdict: { status: 'well_formed', reason: 'no_verified_block' } } });
  });
});

describe.each(['contract', 'voting_recovery'] as const)('a file of the kind %s', (kind) => {
  test('comes with the coins at the address of the contract', async () => {
    const server = relay();
    const result = await check(server.fetch, core({ kind }).stand);
    expect(result).toMatchObject({
      ok: true,
      value: { kind, trust, verdict: { status: 'well_formed' }, coins: { trust, coins: { status: 'verified', facts: { address: CONTRACT } } } },
    });
    expect(server.requests).toContain(`/v1/owners/${CONTRACT}/slots`);
  });

  test('is shown without coins when the server is down', async () => {
    const result = await check(relay({ status: down }).fetch, core({ kind }).stand);
    expect(result).toMatchObject({ ok: true, value: { kind, trust: null, coins: null, verdict: { status: 'well_formed' } } });
  });

  test('that cannot be read asks the server nothing', async () => {
    const server = relay();
    const result = await check(server.fetch, core({ kind, alone: 'rejected' }).stand);
    expect(result).toMatchObject({ ok: true, value: { kind, trust: null, coins: null, verdict: { status: 'rejected' } } });
    expect(server.requests).toEqual([]);
  });
});

describe('the real module', () => {
  // A receipt for block 500, built with the code of the network.
  const receipt = readFileSync('tests/engine/payment-receipt.hex');
  // Built by `npm run wasm:debug`.
  const wasm = readFileSync('target/wasm32-unknown-unknown/debug/origo_core.wasm');

  test('reads a receipt, and a checkpoint of an unknown key does not reject it', async () => {
    const server = relay({ tip: 700, entries: [600] });
    const chains: ChainResult[] = [];
    const engine = createEngine(async () => new Uint8Array(wasm).buffer, server.fetch, async (bytes) => {
      const real = await loadCore(bytes);
      return {
        ...real,
        verifyHeaderChain(...args) {
          const chain = real.verifyHeaderChain(...args);
          chains.push(chain);
          return chain;
        },
      };
    });
    expect(await engine.checkDocument(receipt)).toMatchObject({
      ok: true,
      value: {
        kind: 'payment_receipt',
        trust: null,
        verdict: {
          status: 'well_formed',
          reason: 'no_verified_block',
          checked: ['document_form', 'inclusion'],
          facts: { claimedHeight: 500n, fee: 1n, outputs: [{ slotIndex: 1000, value: 80n }, { slotIndex: 1001, value: 9n }] },
        },
      },
    });
    expect(chains.map((chain) => chain.verdict.reason)).toEqual(['checkpoint_signature']);
    expect(server.requests).toEqual(['/v1/tip', '/checkpoint.json', '/v1/headers?from=500&count=101']);
  });

  test('rejects a forged receipt without the server', async () => {
    const server = relay();
    const forged = Buffer.from(receipt.toString().replace(/\s/g, ''), 'hex');
    forged[forged.length - 24]! ^= 1; // the fee in the summary
    const engine = createEngine(async () => new Uint8Array(wasm).buffer, server.fetch);
    expect(await engine.checkDocument(forged)).toMatchObject({ value: { trust: null, verdict: { status: 'rejected', reason: 'summary_mismatch' } } });
    expect(server.requests).toEqual([]);
  });
});

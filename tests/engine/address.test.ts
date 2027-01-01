// The engine against a stand-in relay that follows the HTTP contract. The chain checks of the core are not written
// yet, so a stand-in core plays them here; one test runs the real module.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ChainResult, CoinsFacts, Core, SlotProof, Verdict } from '../../src/contracts';
import { loadCore } from '../../src/core';
import { createEngine } from '../../src/modules/engine/engine';

const ADDRESS = 'o1stand-in';
const HUGE = '9007199254740993'; // 2^53 + 1
const hex = (byte: string) => byte.repeat(32);
const ENTRY = 5000;

interface RelayOptions {
  slots?: number[];
  /** The block of each proof request in turn; the last one repeats. */
  blocks?: string[];
  headers?: (bytes: number) => number;
  status?: (path: string) => Response | undefined;
}

function relay({ slots = [7], blocks = [hex('aa')], headers = (n) => n, status }: RelayOptions = {}) {
  const requests: string[] = [];
  let proofCount = 0;
  const slot = (slotIndex: number) => ({ slotIndex, value: HUGE, creationId: HUGE, owner: hex('01') });
  const fetch = async (path: string): Promise<Response> => {
    requests.push(path);
    const refused = status?.(path);
    if (refused) return refused;
    const url = new URL(path, 'http://relay');
    if (url.pathname === '/checkpoint.json') {
      const entries = [{ height: String(ENTRY), hash: hex('cc') }];
      return Response.json({ publisher: 'test', publishedAt: '1798761600', entries, signature: '00' });
    }
    if (url.pathname === '/v1/tip') return Response.json({ height: '5010', hash: hex('aa'), logSlots: 24 });
    if (url.pathname.startsWith('/v1/owners/')) return Response.json({ slots: slots.map(slot) });
    if (url.pathname === '/v1/slot-proofs') {
      const blockHash = blocks[Math.min(proofCount++, blocks.length - 1)];
      const indices = url.searchParams.get('indices')!.split(',').map(Number);
      return Response.json({ height: '5010', blockHash, logSlots: 24, slots: indices.map(slot), siblings: [] });
    }
    return new Response(new Uint8Array(headers(Number(url.searchParams.get('count')) * 212)));
  };
  return { fetch, requests, proofRequests: () => requests.filter((path) => path.startsWith('/v1/slot-proofs')) };
}

const block = { height: 5010n, hash: hex('aa'), time: 1798761600n };

function core(slotsVerdict?: (proof: SlotProof) => Verdict<CoinsFacts>) {
  const proofs: SlotProof[] = [];
  const forgotten: number[] = [];
  const verified = (proof: SlotProof): Verdict<CoinsFacts> => ({
    status: 'verified',
    reason: null,
    block,
    checked: ['state_root', 'ownership'],
    notChecked: ['coins_may_be_withheld'],
    facts: {
      address: ADDRESS,
      total: 0n,
      coins: proof.slots.map(({ slotIndex, creationId, value }) => ({ slotIndex, creationId, value })),
    },
  });
  const chain: ChainResult = {
    verdict: { status: 'verified', reason: null, block, checked: ['header_links'], notChecked: ['trusts_checkpoint'], facts: block },
    chain: 3,
    trust: { kind: 'checkpoint', publisher: 'test', publishedAt: 1798761600n, height: 5000n },
  };
  const stand = {
    verifyHeaderChain: () => chain,
    verifySlots(at: { chain: number }, address: string, proof: SlotProof) {
      if (at.chain === 0) return { status: address === ADDRESS ? 'unverified' : 'rejected' };
      proofs.push(proof);
      return (slotsVerdict ?? verified)(proof);
    },
    forgetChain: (id: number) => forgotten.push(id),
  } as unknown as Core;
  return { stand, proofs, forgotten };
}

const engine = (fetch: (path: string) => Promise<Response>, stand = core().stand) =>
  createEngine(async () => new ArrayBuffer(8), fetch, async () => stand);

const answer = (status: number, headers?: Record<string, string>) => new Response('{}', { status, headers });

const consoleSpies = () =>
  (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((name) => vi.spyOn(console, name));
let spies: ReturnType<typeof consoleSpies>;
beforeEach(() => {
  spies = consoleSpies();
});
afterEach(() => {
  for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the coins of an address', () => {
  test('are verified against the headers from 35 blocks before the checkpoint entry', async () => {
    const server = relay();
    const stand = core();
    const result = await engine(server.fetch, stand.stand).checkAddress(ADDRESS);
    expect(result).toMatchObject({
      ok: true,
      value: {
        serverTip: 5010n,
        trust: { kind: 'checkpoint' },
        coins: {
          status: 'verified',
          checked: ['header_links', 'state_root', 'ownership'],
          notChecked: ['trusts_checkpoint', 'coins_may_be_withheld'],
          facts: { total: 9007199254740993n, coins: [{ slotIndex: 7, creationId: 9007199254740993n }] },
        },
      },
    });
    expect(server.requests).toContain('/v1/headers?from=4965&count=46');
    // The chain stays for the next address at this tip.
    expect(stand.forgotten).toEqual([]);
  });

  test('an address without slots is left to the core, with an empty proof at the tip', async () => {
    const server = relay({ slots: [] });
    const stand = core();
    const result = await engine(server.fetch, stand.stand).checkAddress(ADDRESS);
    expect(result).toMatchObject({ ok: true, value: { coins: { facts: { total: 0n, coins: [] } } } });
    expect(server.proofRequests()).toEqual([]);
    expect(stand.proofs).toEqual([{ height: 5010n, blockHash: hex('aa'), logSlots: 24, slots: [], siblings: [] }]);
  });

  test('are proven in batches of 128 slots and 8 segments, and summed once', async () => {
    const many = Array.from({ length: 130 }, (_, i) => i);
    const spread = Array.from({ length: 9 }, (_, i) => (i + 1) * 65_536);
    const server = relay({ slots: [...many, ...spread] });
    const result = await engine(server.fetch).checkAddress(ADDRESS);
    const sizes = server.proofRequests().map((path) => path.split(',').length);
    // 128 slots; then 2 of the same segment with 7 further segments; then the last 2 segments.
    expect(sizes).toEqual([128, 9, 2]);
    expect(result.ok && result.value.coins.facts?.total).toBe(139n * 9007199254740993n);
  });

  test('one batch the core rejects rejects the address', async () => {
    const rejected: Verdict<CoinsFacts> = { status: 'rejected', reason: 'state_root', block: null, checked: [], notChecked: [], facts: null };
    const stand = core((proof) => (proof.slots[0]?.slotIndex === 128 ? rejected : { ...rejected, status: 'verified' }));
    const server = relay({ slots: Array.from({ length: 129 }, (_, i) => i) });
    expect(await engine(server.fetch, stand.stand).checkAddress(ADDRESS)).toMatchObject({ value: { coins: rejected } });
  });

  test('a new block between two batches starts the check over', async () => {
    const server = relay({ slots: Array.from({ length: 129 }, (_, i) => i), blocks: [hex('aa'), hex('bb'), hex('aa')] });
    const result = await engine(server.fetch).checkAddress(ADDRESS);
    expect(result).toMatchObject({ ok: true, value: { coins: { status: 'verified' } } });
    expect(server.proofRequests()).toHaveLength(4);
  });

  test('a slot spent between the list and its proof starts the check over', async () => {
    const before = relay({ slots: [7], blocks: [hex('bb')] });
    const after = relay({ slots: [] });
    let spent = false;
    const stand = core();
    const result = await engine(async (path) => {
      const response = await (spent ? after : before).fetch(path);
      if (path.startsWith('/v1/slot-proofs')) spent = true;
      return response;
    }, stand.stand).checkAddress(ADDRESS);
    expect(result).toMatchObject({ ok: true, value: { coins: { status: 'verified', facts: { total: 0n, coins: [] } } } });
    expect(stand.proofs.map((proof) => proof.slots)).toEqual([[]]);
  });

  test('a new block while an address has no slots starts the check over', async () => {
    let tips = 0;
    const next = { height: '5010', hash: hex('bb'), logSlots: 24 };
    const server = relay({ slots: [], status: (path) => (path === '/v1/tip' && ++tips === 2 ? Response.json(next) : undefined) });
    expect(await engine(server.fetch).checkAddress(ADDRESS)).toMatchObject({ ok: true });
    expect(tips).toBe(4);
  });

  test('blocks that keep changing end as a busy server', async () => {
    const blocks = Array.from({ length: 8 }, (_, i) => hex(i % 2 ? 'bb' : 'aa'));
    const server = relay({ slots: Array.from({ length: 129 }, (_, i) => i), blocks });
    expect(await engine(server.fetch).checkAddress(ADDRESS)).toMatchObject({ ok: false, code: 'server_busy' });
  });
});

describe('a failing server is not a verdict', () => {
  test('a busy server is asked again after Retry-After, three times', async () => {
    vi.useFakeTimers();
    const server = relay({ status: (path) => (path === '/v1/tip' ? answer(503, { 'Retry-After': '5' }) : undefined) });
    const result = engine(server.fetch).checkAddress(ADDRESS);
    const tips = () => server.requests.filter((path) => path === '/v1/tip').length;
    await vi.advanceTimersByTimeAsync(4999);
    expect(tips()).toBe(1);
    await vi.advanceTimersByTimeAsync(10_001);
    expect(await result).toMatchObject({ ok: false, code: 'server_busy' });
    expect(tips()).toBe(4);
  });

  test('a server that becomes free is used', async () => {
    vi.useFakeTimers();
    let refusals = 2;
    const server = relay({ status: (path) => (path === '/v1/tip' && refusals-- > 0 ? answer(429) : undefined) });
    const result = engine(server.fetch).checkAddress(ADDRESS);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await result).toMatchObject({ ok: true });
  });

  test.each([
    [502, 'server_down'],
    [500, 'server_down'],
    [404, 'server_answer'],
  ])('HTTP %i is %s', async (status, code) => {
    const server = relay({ status: (path) => (path.startsWith('/v1/owners/') ? answer(status) : undefined) });
    expect(await engine(server.fetch).checkAddress(ADDRESS)).toMatchObject({ ok: false, code });
  });

  test('a server that cannot be reached is down, and the failure does not repeat the address', async () => {
    const result = await engine((path) => Promise.reject(new Error(`cannot reach ${path} for ${ADDRESS}`))).checkAddress(ADDRESS);
    expect(result).toMatchObject({ ok: false, code: 'server_down' });
    expect(JSON.stringify(result)).not.toContain(ADDRESS);
  });

  test('headers that are cut short', async () => {
    const server = relay({ headers: (bytes) => bytes - 1 });
    expect(await engine(server.fetch).checkAddress(ADDRESS)).toMatchObject({ ok: false, code: 'server_answer' });
  });

  test('a 64-bit number sent as a JSON number', async () => {
    const tip = { height: 5010, hash: hex('aa'), logSlots: 24 };
    const server = relay({ status: (path) => (path === '/v1/tip' ? Response.json(tip) : undefined) });
    expect(await engine(server.fetch).checkAddress(ADDRESS)).toMatchObject({ ok: false, code: 'server_answer' });
  });
});

describe('the module', () => {
  test('a mistyped address is not sent to the server', async () => {
    const server = relay();
    expect(await engine(server.fetch).checkAddress('o1wrong')).toMatchObject({ ok: false, code: 'bad_address' });
    expect(server.requests).toEqual([]);
  });

  test('is started again after it failed', async () => {
    const broken = core(() => {
      throw new WebAssembly.RuntimeError('unreachable');
    });
    const load = vi.fn<() => Promise<Core>>().mockResolvedValueOnce(broken.stand).mockResolvedValue(core().stand);
    const checked = createEngine(async () => new ArrayBuffer(8), relay().fetch, load);
    expect(await checked.checkAddress(ADDRESS)).toMatchObject({ ok: false, code: 'core_failed' });
    expect(await checked.checkAddress(ADDRESS)).toMatchObject({ ok: true });
    expect(load).toHaveBeenCalledTimes(2);
  });

  test('the real core takes what the engine sends', async () => {
    // Built by `npm run wasm:debug`.
    const wasm = readFileSync('target/wasm32-unknown-unknown/debug/origo_core.wasm');
    let real: Core | undefined;
    const server = relay();
    const checked = createEngine(
      async () => new Uint8Array(wasm).buffer,
      server.fetch,
      async (bytes) => (real = await loadCore(bytes)),
    );
    // The address of 32 bytes of 7.
    const address = 'o1qurswpc8qurswpc8qurswpc8qurswpc8qurswpc8qurswpc8qursnp6gz8';
    const result = await checked.checkAddress(address);
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.value.coins.status).not.toBe('verified');
    // The proof in the form the relay client builds it passes the reader of the module, too.
    const proof = { height: 2n ** 63n, blockHash: hex('aa'), logSlots: 24, siblings: [hex('bb')], slots: [] };
    expect(real!.verifySlots({ chain: 99, height: 0n }, address, proof).reason).toBe('no_verified_block');
    expect(await checked.checkAddress(`${address}x`)).toMatchObject({ ok: false, code: 'bad_address' });
  });
});

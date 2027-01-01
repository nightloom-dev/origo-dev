// The newest block and its chain, against a stand-in relay. No build trusts a test checkpoint, so a stand-in core plays the
// verified chain; the worker and its proxy are the real ones, joined by stand-in message ports.
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { BlockAt, ChainResult, Checkpoint, Core, Engine, SlotProof, TipStage } from '../../src/contracts';
import { createEngine } from '../../src/modules/engine/engine';
import { startEngine } from '../../src/modules/engine/index';

const HEADER_BYTES = 212;
const NOW = 1798761600n;
const ALL: TipStage[] = ['tip', 'checkpoint', 'headers', 'verified'];
/** The hash of a stand-in block names its height and its branch. */
const hashOf = (height: number | bigint, branch = 'a') => branch + height.toString(16).padStart(63, '0');

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** A server whose tip can move. A path in `down` answers 502, a path in `held` waits until it is released. */
function relay(height = 5010) {
  const state = { height, branch: 'a', down: '', bytes: 0 };
  const requests: string[] = [];
  const held = new Map<string, Promise<void>>();
  const answer = (path: string): BodyInit => {
    const url = new URL(path, 'http://relay');
    if (url.pathname === '/checkpoint.json') {
      const entries = [3000, 5000].map((entry) => ({ height: String(entry), hash: hashOf(entry) }));
      return JSON.stringify({ publisher: 'test', publishedAt: String(NOW), entries, signature: '00' });
    }
    if (url.pathname === '/v1/tip') {
      return JSON.stringify({ height: String(state.height), hash: hashOf(state.height, state.branch), logSlots: 24 });
    }
    if (url.pathname.startsWith('/v1/owners/')) return JSON.stringify({ slots: [] });
    const [from, count] = ['from', 'count'].map((name) => Number(url.searchParams.get(name)));
    const headers = new Uint8Array(count! * HEADER_BYTES);
    for (let i = 0; i < count!; i++) new DataView(headers.buffer).setBigUint64(i * HEADER_BYTES, BigInt(from! + i));
    return headers;
  };
  const fetch = async (path: string) => {
    requests.push(path);
    await held.get(path.split('?')[0]!);
    if (state.down && path.startsWith(state.down)) return new Response('{}', { status: 502 });
    const body = await new Response(answer(path)).arrayBuffer();
    state.bytes += body.byteLength;
    return new Response(body);
  };
  const hold = (path: string) => {
    const gate = Promise.withResolvers<void>();
    held.set(path, gate.promise);
    return () => {
      held.delete(path);
      gate.resolve();
    };
  };
  return { state, requests, fetch, hold };
}

/**
 * A module that can be started again. As in the real one, an instance that failed once fails on every later call, and a
 * new instance knows no chain of the old one. Every block is one minute older than the next one, and block 5010 is from `NOW`.
 */
function core() {
  const options = { rejected: false, otherBranch: false, slotsFail: false, chainFails: false, documentFails: false, addressFails: false };
  /** `kept` are the chains of the running instance, `unknown` the numbers it was asked about but does not keep. */
  const module = { kept: new Map<number, bigint>(), unknown: [] as number[], starts: 0 };
  let next = 1;
  const verifyHeaderChain = vi.fn((_: Checkpoint, headers: Uint8Array): ChainResult => {
    const height = new DataView(headers.buffer).getBigUint64(headers.length - HEADER_BYTES);
    const block = { height, hash: hashOf(height, options.otherBranch ? 'b' : 'a'), time: NOW - (5010n - height) * 60n };
    const common = { checked: [], notChecked: [] };
    if (options.rejected) {
      return { verdict: { ...common, status: 'rejected', reason: 'proof_of_work', block: null, facts: null }, chain: null, trust: null };
    }
    module.kept.set(next, height);
    return {
      verdict: { ...common, status: 'verified', reason: null, block, facts: block },
      chain: next++,
      trust: { kind: 'checkpoint', publisher: 'test', publishedAt: NOW, height: 5000n },
    };
  });
  const load = async () => {
    module.starts++;
    const kept = (module.kept = new Map());
    let dead = false;
    const enter = (failure?: keyof typeof options) => {
      if (dead) throw new WebAssembly.RuntimeError('called after a failure');
      if (!failure || !options[failure]) return;
      dead = true;
      throw new WebAssembly.RuntimeError(failure);
    };
    const find = (chain: number) => {
      if (!kept.has(chain)) module.unknown.push(chain);
      return kept.get(chain);
    };
    return {
      verifyHeaderChain(checkpoint: Checkpoint, headers: Uint8Array) {
        enter('chainFails');
        return verifyHeaderChain(checkpoint, headers);
      },
      forgetChain(chain: number) {
        enter();
        find(chain);
        kept.delete(chain);
      },
      detectDocument() {
        enter('documentFails');
        return 'unknown';
      },
      verifySlots(at: BlockAt, address: string, proof: SlotProof) {
        enter(at.chain === 0 ? 'addressFails' : 'slotsFail');
        if (at.chain === 0) return { status: 'unverified' };
        // A forgotten chain or a chain of another tip has no such block.
        const status = find(at.chain) === proof.height ? 'verified' : 'unverified';
        return { status, reason: null, block: null, checked: [], notChecked: [], facts: { address, total: 0n, coins: [] } };
      },
    } as unknown as Core;
  };
  return Object.assign(module, { load, options, verifyHeaderChain });
}

function setup(height?: number) {
  const server = relay(height);
  const module = core();
  const engine = createEngine(async () => new ArrayBuffer(8), server.fetch, module.load);
  return { server, module, engine };
}

const verifiedCoins = { ok: true, value: { coins: { status: 'verified' } } };

describe('the newest block', () => {
  test('comes with its trust, its time and the tip of the server', async () => {
    const { engine, server } = setup();
    const block = { height: 5010n, hash: hashOf(5010), time: NOW };
    expect(await engine.checkTip()).toMatchObject({
      ok: true,
      value: { block: { status: 'verified', block, facts: block }, trust: { kind: 'checkpoint', publisher: 'test' }, serverTip: 5010n },
    });
    expect(server.requests).toEqual(['/v1/tip', '/checkpoint.json', '/v1/headers?from=4965&count=46']);
  });

  test('of a server that is behind is verified, and its time shows the age', async () => {
    const { engine } = setup(4000);
    expect(await engine.checkTip()).toMatchObject({
      ok: true,
      value: { block: { status: 'verified', block: { height: 4000n, time: NOW - 1010n * 60n } }, serverTip: 4000n },
    });
  });

  test('that is rejected is a verdict, without the stage "verified" and without a kept chain', async () => {
    const { engine, module } = setup();
    module.options.rejected = true;
    const stages: TipStage[] = [];
    const result = await engine.checkTip((stage) => stages.push(stage));
    expect(result).toMatchObject({ ok: true, value: { block: { status: 'rejected', reason: 'proof_of_work' }, trust: null } });
    expect(stages).toEqual(['tip', 'checkpoint', 'headers']);
    module.options.rejected = false;
    expect(await engine.checkTip()).toMatchObject({ value: { block: { status: 'verified' } } });
  });
});

describe('stages', () => {
  test('come in order, each only when its step has finished', async () => {
    const { engine, server, module } = setup();
    const release = ['/v1/tip', '/checkpoint.json', '/v1/headers'].map((path) => server.hold(path));
    const stages: TipStage[] = [];
    const result = engine.checkTip((stage) => {
      // The chain is there before the last stage is told.
      expect(module.kept.size).toBe(stage === 'verified' ? 1 : 0);
      stages.push(stage);
    });
    for (const [done, next] of release.entries()) {
      await vi.waitFor(() => expect(server.requests).toHaveLength(done + 1));
      expect(stages).toEqual(ALL.slice(0, done));
      next();
    }
    expect(await result).toMatchObject({ ok: true });
    expect(stages).toEqual(ALL);
  });

  test('stop at the step that failed', async () => {
    const { engine, server } = setup();
    server.state.down = '/v1/headers';
    const stages: TipStage[] = [];
    expect(await engine.checkTip((stage) => stages.push(stage))).toMatchObject({ ok: false, code: 'server_down' });
    expect(stages).toEqual(['tip', 'checkpoint']);
  });

  test('of a chain that is ready are not repeated', async () => {
    const { engine } = setup();
    await engine.checkAddress('o1first');
    const stages: TipStage[] = [];
    await engine.checkTip((stage) => stages.push(stage));
    expect(stages).toEqual(['tip']);
  });

  test('reach a check that joins another one in the middle', async () => {
    const { engine, server } = setup();
    const release = server.hold('/v1/headers');
    const first = engine.checkTip();
    await vi.waitFor(() => expect(server.requests).toHaveLength(3));
    const stages: TipStage[] = [];
    const second = engine.checkTip((stage) => stages.push(stage));
    await vi.waitFor(() => expect(stages).toEqual(['tip', 'checkpoint']));
    release();
    await Promise.all([first, second]);
    expect(stages).toEqual(ALL);
  });
});

describe('the cost', () => {
  test('is the bytes that arrived and the time that passed', async () => {
    vi.useFakeTimers();
    const { server, module } = setup();
    const slow = async (path: string) => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      return server.fetch(path);
    };
    const engine = createEngine(async () => new ArrayBuffer(8), slow, module.load);
    module.verifyHeaderChain.mockImplementationOnce((...args) => {
      vi.advanceTimersByTime(184);
      return module.verifyHeaderChain(...args);
    });
    const checked = engine.checkTip();
    await vi.advanceTimersByTimeAsync(300);
    const result = await checked;
    expect(result).toMatchObject({ ok: true, value: { cost: { headers: 46, bytes: server.state.bytes, milliseconds: 484 } } });
    expect(server.state.bytes).toBeGreaterThan(46 * HEADER_BYTES);

    // The chain is ready: its cost stays as measured, and only the new request for the tip is added to it.
    const again = engine.checkTip();
    await vi.advanceTimersByTimeAsync(100);
    expect(await again).toMatchObject({ value: { cost: { headers: 46, milliseconds: 484 } } });
  });
});

describe('the chain of the last tip', () => {
  test('serves the newest block and every address at that tip', async () => {
    const { engine, module, server } = setup();
    await engine.checkTip();
    expect(await engine.checkAddress('o1first')).toMatchObject(verifiedCoins);
    expect(await engine.checkAddress('o1second')).toMatchObject(verifiedCoins);
    expect(module.verifyHeaderChain).toHaveBeenCalledTimes(1);
    expect(server.requests.filter((path) => path.startsWith('/v1/headers'))).toHaveLength(1);
  });

  test('is checked once for checks that run together', async () => {
    const { engine, module } = setup();
    const results = await Promise.all([engine.checkTip(), engine.checkAddress('o1first'), engine.checkAddress('o1second')]);
    expect(results).toMatchObject([{ ok: true }, verifiedCoins, verifiedCoins]);
    expect(module.verifyHeaderChain).toHaveBeenCalledTimes(1);
    expect(module.kept.size).toBe(1);
  });

  test('is replaced and forgotten when the tip moves', async () => {
    const { engine, module, server } = setup();
    await engine.checkAddress('o1first');
    expect([...module.kept]).toEqual([[1, 5010n]]);
    server.state.height = 5011;
    expect(await engine.checkAddress('o1first')).toMatchObject(verifiedCoins);
    expect([...module.kept]).toEqual([[2, 5011n]]);
  });

  test('stays until a check that began at the old tip is done', async () => {
    const { engine, module, server } = setup();
    const release = server.hold('/v1/headers');
    const old = engine.checkAddress('o1first');
    await vi.waitFor(() => expect(server.requests.at(-1)).toContain('/v1/headers'));
    server.state.height = 5011;
    const fresh = engine.checkTip();
    await vi.waitFor(() => expect(server.requests.at(-1)).toContain('count=47'));
    release();
    expect(await Promise.all([old, fresh])).toMatchObject([verifiedCoins, { value: { block: { block: { height: 5011n } } } }]);
    expect([...module.kept.values()]).toEqual([5011n]);
  });

  test('that ends at another block than the tip is not kept', async () => {
    const { engine, module } = setup();
    module.options.otherBranch = true;
    expect(await engine.checkTip()).toMatchObject({ ok: true, value: { block: { block: { hash: hashOf(5010, 'b') } } } });
    expect(module.kept.size).toBe(0);
    module.options.otherBranch = false;
    expect(await engine.checkAddress('o1first')).toMatchObject(verifiedCoins);
  });

  test('is not left behind by a server that fails', async () => {
    const { engine, module, server } = setup();
    await engine.checkTip();
    server.state.height = 5011;
    server.state.down = '/v1/headers';
    expect(await engine.checkTip()).toMatchObject({ ok: false, code: 'server_down' });
    expect(module.kept.size).toBe(0);
    server.state.down = '';
    expect(await engine.checkTip()).toMatchObject({ ok: true });
  });

  test.each(['slotsFail', 'chainFails'] as const)('is not given to the next core when its own fails: %s', async (failure) => {
    const { engine, module } = setup();
    module.options[failure] = true;
    // The first error is told, not one of the clean-up after it.
    const detail = expect.stringContaining(failure) as string;
    expect(await engine.checkAddress('o1first')).toEqual({ ok: false, code: 'core_failed', detail });
    module.options[failure] = false;
    expect(await engine.checkAddress('o1first')).toMatchObject(verifiedCoins);
    expect(module).toMatchObject({ starts: 2, unknown: [] });
  });

  test.each([
    ['documentFails', (engine: Engine) => engine.checkDocument(new Uint8Array(1))],
    ['addressFails', (engine: Engine) => engine.checkAddress('o1first')],
  ] as const)('goes with a core that fails while nobody uses the chain: %s', async (failure, check) => {
    const { engine, module } = setup();
    await engine.checkTip();
    module.options[failure] = true;
    const detail = expect.stringContaining(failure) as string;
    expect(await check(engine)).toEqual({ ok: false, code: 'core_failed', detail });
    module.options[failure] = false;
    expect(await engine.checkAddress('o1first')).toMatchObject(verifiedCoins);
    expect(module.verifyHeaderChain).toHaveBeenCalledTimes(2);
    expect(module).toMatchObject({ starts: 2, unknown: [] });
  });

  test('still gives the newest block when the core fails on an address that shares it', async () => {
    const { engine, module, server } = setup();
    module.options.slotsFail = true;
    const release = server.hold('/v1/headers');
    const address = engine.checkAddress('o1first');
    await vi.waitFor(() => expect(server.requests.at(-1)).toContain('/v1/headers'));
    const stages: TipStage[] = [];
    const tip = engine.checkTip((stage) => stages.push(stage));
    await vi.waitFor(() => expect(stages).toContain('checkpoint'));
    release();
    expect(await Promise.all([address, tip])).toMatchObject([
      { ok: false, code: 'core_failed' },
      { ok: true, value: { block: { status: 'verified' } } },
    ]);
  });
});

describe('the proxy of the worker', () => {
  test('passes every stage to its own caller before the outcome', async () => {
    const { engine } = setup();
    const messages: object[] = [];
    vi.doMock('../../src/modules/engine/engine', () => ({ createEngine: (): Engine => engine }));
    const page: { onmessage?: (event: { data: unknown }) => void } = {};
    const scope: { onmessage?: (event: { data: unknown }) => void; postMessage: (data: object) => void } = {
      postMessage(data) {
        messages.push(data);
        page.onmessage?.({ data: structuredClone(data) });
      },
    };
    vi.stubGlobal('self', scope);
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          return Object.assign(page, { postMessage: (data: unknown) => scope.onmessage?.({ data: structuredClone(data) }) });
        }
      },
    );
    await import('../../src/modules/engine/worker');
    const proxy = startEngine();
    const stages: TipStage[] = [];
    const [withStages, without] = await Promise.all([proxy.checkTip((stage) => stages.push(stage)), proxy.checkTip()]);
    expect([withStages, without]).toMatchObject([{ ok: true }, { ok: true }]);
    expect(stages).toEqual(ALL);
    expect(messages.filter((message) => 'stage' in message)).toHaveLength(8);
    vi.doUnmock('../../src/modules/engine/engine');
  });
});

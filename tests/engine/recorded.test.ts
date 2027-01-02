// The engine on recorded files instead of a relay. The files are made from the answers of the small network, and the same
// core judges them; the headers of the real network are read from a real recording.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { build } from 'vite';
import { createEngine } from '../../src/modules/engine/engine';
import { recordedFetch } from '../../src/modules/engine/recorded';
import { getHeaders } from '../../src/modules/engine/relay';
import { ADDRESS, ENTRY, SIZE, TIP, contract, network, real } from './network';

const [SECOND, EMPTY, STRANGER] = [900n, 901n, 902n].map((deadline) => real.decodeContract(contract(deadline)).facts!.address) as [string, string, string];
const ABOUT = '/recorded/about.json';
const HEADERS = '/recorded/headers.bin';
const fileOf = (address: string) => `/recorded/addresses/${address}.json`;
/** The height of the first recorded header. */
const FIRST = ENTRY - 35;
const receipt = new Uint8Array(readFileSync('tests/engine/payment-receipt.hex'));

type Slots = { slots: { slotIndex: number; value: string }[] };
type Files = Record<string, string | Uint8Array<ArrayBuffer>>;

/** Serves `files` under the address of the site. Everything that leaves the device is in `requests`. */
function serve(files: Files) {
  const requests: string[] = [];
  const fetch = async (path: string) => {
    requests.push(path);
    const body = files[path];
    return body === undefined ? new Response('no such file', { status: 404 }) : new Response(body);
  };
  return { fetch, requests };
}

/** Records the small network: two addresses with coins, one of them with more than one proof, and one without any. */
async function recorded({ first = FIRST } = {}) {
  const values = Array.from({ length: 130 }, (_, i) => BigInt(i + 1));
  const { fetch, core } = network({ values, others: { [SECOND]: [5n], [EMPTY]: [] } });
  const text = async (path: string) => (await fetch(path)).text();
  const files: Files = {
    '/checkpoint.json': await text('/checkpoint.json'),
    [HEADERS]: new Uint8Array(await (await fetch(`/v1/headers?from=${first}&count=${TIP - first + 1}`)).arrayBuffer()),
  };
  const addresses = [];
  for (const address of [ADDRESS, SECOND, EMPTY]) {
    const { slots } = JSON.parse(await text(`/v1/owners/${address}/slots`)) as Slots;
    const proofs = [];
    for (let i = 0; i < slots.length; i += 128) {
      const indices = slots.slice(i, i + 128).map(({ slotIndex }) => slotIndex);
      proofs.push(JSON.parse(await text(`/v1/slot-proofs?indices=${indices}`)) as Slots);
    }
    files[fileOf(address)] = JSON.stringify({ slots, proofs });
    addresses.push({ address, coins: slots.length });
  }
  files[ABOUT] = JSON.stringify({ recordedAt: '1798800000', tip: JSON.parse(await text('/v1/tip')), firstHeight: String(first), addresses });
  const site = serve(files);
  return { files, requests: site.requests, engine: createEngine(async () => new ArrayBuffer(8), recordedFetch(site.fetch), async () => core) };
}

const spoilHeader = (files: Files) => ((files[HEADERS] as Uint8Array)[40]! ^= 1);
const spoilProof = (files: Files, change: (proof: Slots) => void) => {
  const body = JSON.parse(files[fileOf(ADDRESS)] as string) as { proofs: Slots[] };
  change(body.proofs[1]!);
  files[fileOf(ADDRESS)] = JSON.stringify(body);
};
const refused = (reason: string) => ({ status: 'rejected', reason });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('on recorded files', () => {
  test('the newest block is verified', async () => {
    const { engine, requests } = await recorded();
    expect(await engine.checkTip()).toMatchObject({
      ok: true,
      value: { block: { status: 'verified', block: { height: BigInt(TIP) } }, trust: { kind: 'checkpoint' }, cost: { headers: TIP - FIRST + 1 } },
    });
    expect(requests).toEqual([ABOUT, '/checkpoint.json', HEADERS]);
  });

  test('the coins of an address with several proofs are verified, and each file is read once', async () => {
    const { engine, requests } = await recorded();
    for (const written of [ADDRESS, ADDRESS.toUpperCase()]) {
      const result = await engine.checkAddress(written);
      expect(result).toMatchObject({ ok: true, value: { coins: { status: 'verified', facts: { total: 8515n } }, serverTip: BigInt(TIP) } });
    }
    expect(requests.toSorted()).toEqual(['/checkpoint.json', ABOUT, fileOf(ADDRESS), HEADERS]);
  });

  test('an address recorded without coins is not called verified', async () => {
    const { engine } = await recorded();
    expect(await engine.checkAddress(EMPTY)).toMatchObject({ ok: true, value: { coins: { status: 'well_formed', reason: 'no_coins_named' } } });
  });

  test('a frozen proof is made and holds', async () => {
    const { engine } = await recorded();
    const places = [{ name: 'Mine', address: ADDRESS }, { name: 'Shop', address: SECOND }, { name: 'Old', address: EMPTY }];
    expect(await engine.freeze(places)).toMatchObject({
      ok: true,
      value: { file: expect.any(Uint8Array), result: { verdict: { status: 'verified', facts: { total: 8520n } } }, leftOut: [EMPTY] },
    });
  });

  test('lies are refused by the same checks', async () => {
    const { engine } = await recorded();
    expect(await engine.playLie({ kind: 'inflated_balance', address: ADDRESS })).toMatchObject({
      value: { honest: { status: 'verified' }, played: { verdict: refused('state_root') } },
    });
    expect(await engine.playLie({ kind: 'weaker_chain' })).toMatchObject({
      value: { honest: { status: 'verified' }, played: { verdict: refused('proof_of_work') } },
    });
    expect(await engine.playLie({ kind: 'changed_terms', file: contract(900n) })).toMatchObject({
      value: { honest: { status: 'verified' }, played: { verdict: refused('owner_mismatch') } },
    });
  });
});

describe('a spoiled file is a forgery', () => {
  test('of headers', async () => {
    const { engine, files } = await recorded();
    spoilHeader(files);
    expect(await engine.checkTip()).toMatchObject({ ok: true, value: { block: refused('broken_chain') } });
  });

  test.each<[string, (proof: Slots) => void]>([
    ['amount', ({ slots }) => (slots[0]!.value = '999')],
    ['place of a coin', ({ slots }) => (slots[0]!.slotIndex += 1000)],
  ])('of an address with another %s', async (_, change) => {
    const { engine, files } = await recorded();
    spoilProof(files, change);
    expect(await engine.checkAddress(ADDRESS)).toMatchObject({ ok: true, value: { coins: refused('state_root') } });
  });

  test('and the real core refuses a checkpoint that nobody it knows has signed', async () => {
    const { files } = await recorded();
    const engine = createEngine(async () => new ArrayBuffer(8), recordedFetch(serve(files).fetch), async () => real);
    expect(await engine.checkTip()).toMatchObject({ ok: true, value: { block: { status: 'rejected' }, trust: null } });
  });
});

describe('what is not recorded', () => {
  test('an address is a failure of its own and is not sent anywhere', async () => {
    const { engine, requests } = await recorded();
    const failure = { ok: false, code: 'not_recorded' };
    expect(await engine.checkAddress(STRANGER)).toMatchObject(failure);
    expect(requests).toEqual([ABOUT]);
    expect(await engine.playLie({ kind: 'inflated_balance', address: STRANGER })).toMatchObject(failure);
    const frozen = await engine.freeze([{ name: 'Mine', address: ADDRESS }, { name: 'New', address: STRANGER }]);
    expect(frozen).toMatchObject(failure);
    expect(JSON.stringify(frozen)).not.toContain(STRANGER);
    expect(requests.join()).not.toContain(STRANGER);
  });

  test('a contract at such an address is still read', async () => {
    const { engine, requests } = await recorded();
    expect(await engine.checkDocument(contract(902n))).toMatchObject({ ok: true, value: { verdict: { status: 'well_formed' }, coins: null } });
    expect(requests).toEqual([ABOUT]);
  });

  test('a receipt is confirmed only when its block is recorded', async () => {
    const from = async (first: number) => (await recorded({ first })).engine.checkDocument(receipt);
    expect(await from(0)).toMatchObject({ value: { verdict: { status: 'verified' }, trust: { kind: 'checkpoint' } } });
    const { claimedHeight } = real.verifyPaymentReceipt(receipt).facts!;
    expect(await from(Number(claimedHeight) + 1)).toMatchObject({ value: { verdict: { status: 'well_formed', reason: 'no_verified_block' }, trust: null } });
  });

  test('files that are missing are a failure of the server, and the next check reads them again', async () => {
    const { engine, files } = await recorded();
    const about = files[ABOUT]!;
    delete files[ABOUT];
    expect(await engine.checkAddress(ADDRESS)).toMatchObject({ ok: false, code: 'server_answer' });
    files[ABOUT] = about;
    expect(await engine.checkAddress(ADDRESS)).toMatchObject({ ok: true });
  });
});

test('headers of the real network are cut out of the file by their height', async () => {
  const all = new Uint8Array(readFileSync('crates/relay/fixtures/headers.bin'));
  const node = JSON.parse(readFileSync('crates/relay/fixtures/about.json', 'utf8'));
  const [first, last] = [BigInt(node.first_height), BigInt(node.last_height)];
  const about = { recordedAt: '1798888473', tip: { height: String(last), hash: '08'.repeat(32), logSlots: 24 }, firstHeight: String(first), addresses: [] };
  const fetch = recordedFetch(serve({ [ABOUT]: JSON.stringify(about), [HEADERS]: all }).fetch);
  const part = await getHeaders(fetch, first + 1815n, first + 1825n);
  expect(part).toEqual(all.slice(1815 * SIZE, 1826 * SIZE));
  expect(Buffer.from(part).readBigUInt64LE(104)).toBe(first + 1815n);
  expect(await getHeaders(fetch, first, last)).toEqual(all);
  await expect(getHeaders(fetch, first - 1n, first)).rejects.toMatchObject({ code: 'server_answer' });
  await expect(getHeaders(fetch, last, last + 1n)).rejects.toMatchObject({ code: 'server_answer' });
});

describe('the page', () => {
  const page = async () => (await import('../../src/modules/engine/index')).recording();

  test('learns what the site is recorded from', async () => {
    const { files } = await recorded();
    vi.stubEnv('MODE', 'recorded');
    vi.stubGlobal('fetch', serve(files).fetch);
    expect(await page()).toEqual({
      recordedAt: 1_798_800_000n,
      tip: { height: BigInt(TIP), hash: expect.stringMatching(/^[\da-f]{64}$/) },
      firstHeight: BigInt(FIRST),
      addresses: [{ address: ADDRESS, coins: 130 }, { address: SECOND, coins: 1 }, { address: EMPTY, coins: 0 }],
    });
  });

  test('of a usual site has no recording and asks for none', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect(await page()).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('the build', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };

  /** Runs the build of a script, with a small recording in the place of `public/`. */
  async function built(mode: string) {
    const temp = mkdtempSync(join(tmpdir(), 'origo-'));
    try {
      const [publicDir, outDir] = [join(temp, 'public'), join(temp, 'dist')];
      mkdirSync(join(publicDir, 'recorded/addresses'), { recursive: true });
      for (const name of ['mark-o.svg', 'recorded/about.json', `recorded/addresses/${ADDRESS}.json`]) writeFileSync(join(publicDir, name), '{}');
      await build({ mode, publicDir, logLevel: 'silent', build: { outDir } });
      const worker = readdirSync(join(outDir, 'assets')).find((name) => name.startsWith('worker'))!;
      const has = (name: string) => existsSync(join(outDir, name));
      return {
        mark: has('mark-o.svg'),
        recording: has('recorded') && has(`recorded/addresses/${ADDRESS}.json`),
        worker: readFileSync(join(outDir, 'assets', worker), 'utf8'),
      };
    } finally {
      rmSync(temp, { recursive: true });
    }
  }

  test('of a usual site has no recording and asks the relay', async () => {
    expect(scripts.site).toMatch(/vite build$/);
    const { mark, recording, worker } = await built('production');
    expect({ mark, recording }).toEqual({ mark: true, recording: false });
    expect(worker).toContain('/v1/tip');
    expect(worker).not.toContain('/recorded/');
  });

  test('of a recorded site has the files and reads them', async () => {
    expect(scripts['site:recorded']).toBe('npm run site -- --mode recorded');
    const { mark, recording, worker } = await built('recorded');
    expect({ mark, recording }).toEqual({ mark: true, recording: true });
    expect(worker).toContain('/recorded/');
  });
});

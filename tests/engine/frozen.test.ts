// Frozen proofs: made from a small network, then read by an engine whose server is switched off.
import { describe, expect, test } from 'vitest';
import type { FrozenResult, Outcome } from '../../src/contracts';
import { ADDRESS, ENTRY, SIZE, TIP, contract, network, real } from './network';

/** Valid addresses: those of two contracts. */
const [SECOND, EMPTY] = [900n, 901n].map((deadline) => real.decodeContract(contract(deadline)).facts!.address) as [string, string];
const MY = { name: 'Mine', address: ADDRESS };
const SHOP = { name: 'Shop', address: SECOND };
const MAX_BYTES = 8 * 1024 * 1024;

const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`${outcome.code}: ${outcome.detail}`);
  return outcome.value;
};
const bytes = (text: string) => new TextEncoder().encode(text);
const refused = (status: string, reason: string) => ({ verdict: { status, reason, facts: null } });

/** The parts of the file that the tests spoil. */
interface Saved {
  version: unknown;
  headers: string;
  checkpoint: { signature: unknown; publisher: unknown; entries: { hash: string }[] };
  places: { name: unknown; address: string; proofs: { height: unknown; slots: { value: unknown; slotIndex: number }[]; siblings: string[] }[] }[];
}

const world = () => network({ others: { [SECOND]: [5n], [EMPTY]: [] } });

async function saved(places = [MY, SHOP]) {
  const net = world();
  const { file } = value(await net.engine.freeze(places));
  net.requests.length = 0;
  net.state.onRequest = () => {
    throw new Error('the server is off');
  };
  const check = async (data: Uint8Array): Promise<FrozenResult> => value(await net.engine.checkFrozen(data));
  const spoiled = (change: (content: Saved) => void) => {
    const content = JSON.parse(new TextDecoder().decode(file!)) as Saved;
    change(content);
    return check(bytes(JSON.stringify(content)));
  };
  return { ...net, file: file!, check, spoiled };
}

describe('a frozen proof', () => {
  test('is saved and then verified without a single request', async () => {
    const { file, check, requests, chains } = await saved();
    const result = await check(file);
    const block = { height: BigInt(TIP), time: 1_798_018_000n };
    expect(result).toMatchObject({
      verdict: { status: 'verified', reason: null, block, facts: { total: 105n } },
      trust: { kind: 'checkpoint', publisher: 'test' },
      says: { ...block, total: 105n, stateRoot: result.verdict.facts!.stateRoot },
      places: [
        { ...MY, said: 100n, coins: { status: 'verified', facts: { total: 100n } } },
        { ...SHOP, said: 5n, coins: { status: 'verified', facts: { total: 5n } } },
      ],
    });
    expect(result.says!.stateRoot).toMatch(/^[\da-f]{64}$/);
    expect(requests).toEqual([]);
    // Only the chain of the newest block stays, for the next check.
    expect(chains.size).toBe(1);
  });

  test('carries the headers from 35 before the checkpoint block', async () => {
    const { file } = await saved();
    const { headers } = JSON.parse(new TextDecoder().decode(file)) as Saved;
    const raw = Buffer.from(headers, 'base64');
    expect(raw.length).toBe((TIP - ENTRY + 36) * SIZE);
    expect(raw.readBigUInt64LE(104)).toBe(BigInt(ENTRY - 35));
  });

  test('with a changed amount is refused, and its words are still shown', async () => {
    const { spoiled } = await saved();
    const result = await spoiled(({ places }) => (places[1]!.proofs[0]!.slots[0]!.value = '5000'));
    expect(result).toMatchObject({
      ...refused('rejected', 'state_root'),
      says: { total: 5100n },
      places: [{ coins: { status: 'verified' } }, { said: 5000n, coins: { status: 'rejected', reason: 'state_root' } }],
    });
  });

  test('with a changed header is refused by the chain', async () => {
    const { spoiled, chains } = await saved();
    const result = await spoiled((content) => {
      const raw = Buffer.from(content.headers, 'base64');
      raw[raw.length - SIZE + 40]! ^= 1;
      content.headers = raw.toString('base64');
    });
    expect(result).toMatchObject({ ...refused('rejected', 'proof_of_work'), trust: null, says: { height: BigInt(TIP) } });
    expect(result.places.every(({ coins }) => coins.status === 'rejected')).toBe(true);
    expect(chains.size).toBe(1);
  });

  test('whose coins belong to another address is refused', async () => {
    const { spoiled } = await saved([MY]);
    expect(await spoiled(({ places }) => (places[0]!.address = SECOND))).toMatchObject(refused('rejected', 'owner_mismatch'));
  });
});

describe('a file that names something twice is refused and adds nothing up', () => {
  const nothingSaid = { ...refused('rejected', 'malformed'), says: null, places: [] };

  test.each<[string, (content: Saved) => void]>([
    ['a coin in two proofs', ({ places: [first] }) => first!.proofs.push(first!.proofs[0]!)],
    ['a coin in two places', ({ places: [first, second] }) => second!.proofs.push(first!.proofs[0]!)],
    ['a coin in one proof', ({ places: [first] }) => first!.proofs[0]!.slots.push(first!.proofs[0]!.slots[0]!)],
    ['an address', ({ places: [first, second] }) => (second!.address = first!.address)],
    ['an address in capitals', ({ places: [first, second] }) => (second!.address = first!.address.toUpperCase())],
    ['an address with a space', ({ places: [first, second] }) => (second!.address = ` ${first!.address}`)],
  ])('%s', async (_, change) => {
    const { spoiled } = await saved();
    expect(await spoiled(change)).toMatchObject(nothingSaid);
  });
});

describe('a file that cannot be judged', () => {
  test.each<[string, (content: Saved) => void]>([
    ['a number instead of text', ({ places }) => (places[0]!.proofs[0]!.slots[0]!.value = 70)],
    ['a number above 64 bits', ({ places }) => (places[0]!.proofs[0]!.height = String(2n ** 64n))],
    ['a short hash', ({ places }) => places[0]!.proofs[0]!.siblings.push('00')],
    ['a place without proofs', ({ places }) => (places[0]!.proofs = [])],
    ['a name that is no text', ({ places }) => (places[0]!.name = null)],
    ['half of a letter', ({ checkpoint }) => (checkpoint.publisher = '\ud800')],
    ['a checkpoint without a signature', ({ checkpoint }) => (checkpoint.signature = undefined)],
    ['headers that are not base64', (content) => (content.headers = '?')],
    ['headers cut short', (content) => (content.headers = content.headers.slice(4))],
    ['no headers', (content) => (content.headers = '')],
    ['a version that is no number', (content) => (content.version = '1')],
  ])('is malformed: %s', async (_, change) => {
    const { spoiled } = await saved();
    expect(await spoiled(change)).toMatchObject({ ...refused('rejected', 'malformed'), says: null, places: [] });
  });

  test.each([
    ['another kind of file', contract(), 'not_supported_here'],
    ['other JSON', bytes('{"format":"parano1d-contract","version":1}'), 'not_supported_here'],
    ['JSON that is no object', bytes('null'), 'not_supported_here'],
    ['a newer version', bytes('{"format":"origo-frozen-proof","version":2}'), 'unsupported_version'],
    ['a file above 8 MiB', new Uint8Array(MAX_BYTES + 1), 'too_large'],
  ])('is not called a forgery: %s', async (_, file, reason) => {
    const { engine, requests } = world();
    expect(value(await engine.checkFrozen(file))).toMatchObject({ ...refused('unverified', reason), trust: null, says: null, places: [] });
    expect(requests).toEqual([]);
  });

  test('a file of 8 MiB is still read', async () => {
    const { file, check } = await saved();
    const padded = new Uint8Array(MAX_BYTES).fill(32);
    padded.set(file);
    expect(await check(padded)).toMatchObject({ verdict: { status: 'verified' } });
  });
});

describe('freezing', () => {
  test('leaves out addresses without coins and names them', async () => {
    const { file, result, leftOut } = value(await world().engine.freeze([{ name: 'Old', address: EMPTY }, MY]));
    expect(leftOut).toEqual([EMPTY]);
    expect(result).toMatchObject({ verdict: { status: 'verified', facts: { total: 100n } }, places: [MY] });
    expect(result.places).toHaveLength(1);
    expect(file).not.toBeNull();
  });

  test('gives no file when no address has coins', async () => {
    const frozen = value(await world().engine.freeze([{ name: 'Old', address: EMPTY }]));
    expect(frozen).toMatchObject({
      file: null,
      result: { verdict: { status: 'well_formed', reason: 'no_coins_named', facts: { total: 0n } }, places: [] },
      leftOut: [EMPTY],
    });
  });

  test('keeps an address asked for twice once, with its first name', async () => {
    const again = { name: 'Again', address: ADDRESS.toUpperCase() };
    const { result } = value(await world().engine.freeze([MY, SHOP, again]));
    expect(result.places.map(({ name }) => name)).toEqual(['Mine', 'Shop']);
    expect(result.verdict.facts!.total).toBe(105n);
  });

  test('joins the proofs of an address with more coins than one proof holds', async () => {
    const { engine, requests } = network({ values: Array.from({ length: 130 }, () => 2n) });
    const { file, result } = value(await engine.freeze([MY]));
    expect(requests.filter((path) => path.startsWith('/v1/slot-proofs'))).toHaveLength(2);
    expect(result.verdict).toMatchObject({ status: 'verified', facts: { total: 260n } });
    expect(file).not.toBeNull();
  });

  test('starts over when a block arrives between two addresses', async () => {
    const { engine, state } = network({ tip: TIP - 1, others: { [SECOND]: [5n] } });
    state.onRequest = (path) => {
      if (path.includes(SECOND)) state.tip = TIP;
    };
    const { result } = value(await engine.freeze([MY, SHOP]));
    expect(result).toMatchObject({ verdict: { status: 'verified', block: { height: BigInt(TIP) }, facts: { total: 105n } } });
  });

  test('gives no file when the server lies', async () => {
    const lying = network({ owner: '08'.repeat(32) });
    expect(value(await lying.engine.freeze([MY]))).toMatchObject({ file: null, result: refused('rejected', 'owner_mismatch') });
    const broken = network({ spoilHeaders: true });
    expect(value(await broken.engine.freeze([MY]))).toMatchObject({ file: null, result: refused('rejected', 'broken_chain') });
  });

  test('of a mistyped address asks the server nothing', async () => {
    const { engine, requests } = world();
    expect(await engine.freeze([MY, { name: 'Typo', address: `${SECOND}x` }])).toMatchObject({ ok: false, code: 'bad_address' });
    expect(requests).toEqual([]);
  });

  test('says when the server is down', async () => {
    const { engine, state } = world();
    state.onRequest = () => {
      throw new Error('no network');
    };
    expect(await engine.freeze([MY])).toMatchObject({ ok: false, code: 'server_down' });
  });
});

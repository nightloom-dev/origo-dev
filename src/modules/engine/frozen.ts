// A frozen proof: a file with everything the core needs to check what addresses held at one block, years later and without
// a server. The engine only reads and writes the file; the core judges what is in it.
import type { Checkpoint, Core, Frozen, FrozenResult, SlotProof, Verdict } from '../../contracts';
import { type Proofs, atOneTip, judgeCoins } from './address';
import { lastBlock } from './header';
import { type Fetch, HEADER_BYTES } from './relay';
import { type TipChains, forget } from './tip';
import { union, without } from './verdict';
import { list, object, readCheckpoint, readSlotProof, text } from './wire';

const FORMAT = 'origo-frozen-proof';
const VERSION = 1;
const MAX_BYTES = 8 * 1024 * 1024;
const CHECKSUM_LETTERS = 6;

interface Place {
  name: string;
  address: string;
  proofs: Proofs;
}

interface Contents {
  checkpoint: Checkpoint;
  headers: Uint8Array;
  places: Place[];
}

/** One address can be written in two cases, with spaces around it and with either of two checksums. */
export const sameAddress = (address: string) => address.trim().toLowerCase().slice(0, -CHECKSUM_LETTERS);

const sum = (amounts: bigint[]) => amounts.reduce((total, amount) => total + amount, 0n);
const slotsOf = (proofs: SlotProof[]) => proofs.flatMap(({ slots }) => slots);
const repeats = (values: unknown[]) => new Set(values).size < values.length;

function write({ checkpoint, headers, places }: Contents): Uint8Array {
  // One argument per byte would overflow the stack, so the letters are made one by one.
  const base64 = btoa(Array.from(headers, (byte) => String.fromCharCode(byte)).join(''));
  const file = { format: FORMAT, version: VERSION, checkpoint, headers: base64, places };
  return new TextEncoder().encode(JSON.stringify(file, (_, value: unknown) => (typeof value === 'bigint' ? String(value) : value)));
}

function readProofs(value: unknown): Proofs {
  const [first, ...rest] = list(value, readSlotProof);
  // Without a proof there is nothing to check, and nothing must not look like a check that passed.
  if (!first) throw new Error('a place has no proof');
  return [first, ...rest];
}

/** Throws when a field is broken or the file names an address or a coin twice. */
function readContents(body: Record<string, unknown>): Contents {
  const headers = Uint8Array.from(atob(text(body.headers)), (char) => char.charCodeAt(0));
  if (!headers.length || headers.length % HEADER_BYTES) throw new Error('the headers are cut short');
  const places = list(body.places, (value) => {
    const { name, address, proofs } = object(value);
    return { name: text(name), address: text(address), proofs: readProofs(proofs) };
  });
  // Each of the two proofs would hold, and the sum would count the coin twice.
  const coins = places.flatMap(({ proofs }) => slotsOf(proofs)).map(({ slotIndex }) => slotIndex);
  if (repeats(coins) || repeats(places.map(({ address }) => sameAddress(address)))) throw new Error('something is named twice');
  return { checkpoint: readCheckpoint(body.checkpoint), headers, places };
}

/** The file, or the verdict on a file that gives the core nothing to check. */
function read(file: Uint8Array): Contents | Verdict<never> {
  if (file.length > MAX_BYTES) return without('unverified', 'too_large');
  let body: Record<string, unknown>;
  try {
    body = object(JSON.parse(new TextDecoder().decode(file)));
  } catch {
    return without('unverified', 'not_supported_here');
  }
  if (body.format !== FORMAT) return without('unverified', 'not_supported_here');
  if (Number.isInteger(body.version) && Number(body.version) > VERSION) return without('unverified', 'unsupported_version');
  if (body.version !== VERSION) return without('rejected', 'malformed');
  try {
    return readContents(body);
  } catch {
    return without('rejected', 'malformed');
  }
}

/** Checks the file by itself. One bad place refuses all of it. */
export function checkFrozen(core: Core, file: Uint8Array): FrozenResult {
  const contents = read(file);
  if ('status' in contents) return { verdict: contents, trust: null, says: null, places: [] };
  const chain = core.verifyHeaderChain(contents.checkpoint, contents.headers);
  try {
    const places = contents.places.map(({ name, address, proofs }) => ({
      name,
      address,
      said: sum(slotsOf(proofs).map(({ value }) => value)),
      coins: judgeCoins({ core, chain, proofs }, address),
    }));
    const says = { ...lastBlock(contents.headers), total: sum(places.map(({ said }) => said)) };
    return { verdict: judgeFile(chain.verdict, places.map(({ coins }) => coins), says), trust: chain.trust, says, places };
  } finally {
    if (chain.chain !== null) forget(core, chain.chain);
  }
}

function judgeFile(
  chain: Verdict<unknown>,
  coins: FrozenResult['places'][number]['coins'][],
  { stateRoot, total }: { stateRoot: string; total: bigint },
): FrozenResult['verdict'] {
  const facts = { stateRoot, total };
  if (chain.status !== 'verified') return { ...chain, facts: null };
  const bad = coins.find(({ status }) => status === 'rejected') ?? coins.find(({ status }) => status !== 'verified');
  if (bad) return { ...bad, facts: bad.status === 'well_formed' ? facts : null };
  const checked = union([chain.checked, ...coins.map((verdict) => verdict.checked)]);
  const notChecked = union([chain.notChecked, ...coins.map((verdict) => verdict.notChecked)]);
  // The chain holds, but a file that names no coins proves nothing about anybody.
  if (!coins.length) return { status: 'well_formed', reason: 'no_coins_named', block: null, checked, notChecked, facts };
  return { status: 'verified', reason: null, block: chain.block, checked, notChecked, facts };
}

/** The proofs that name a coin no earlier one has named: a server may repeat itself. */
function withoutRepeats(proofs: Proofs): SlotProof[] {
  const seen = new Set<number>();
  return proofs.filter(({ slots }) => {
    const before = seen.size;
    for (const { slotIndex } of slots) seen.add(slotIndex);
    return seen.size > before;
  });
}

/** Makes the file at the newest block and checks the very bytes that will be saved. */
export function freeze(fetch: Fetch, chains: TipChains, asked: { name: string; address: string }[]): Promise<Frozen> {
  // An address asked for twice is kept once, in its first place and with its first name.
  const names = asked.map(({ address }) => sameAddress(address));
  const wanted = asked.filter((_, i) => names.indexOf(names[i]!) === i);
  return atOneTip(fetch, chains, wanted.map(({ address }) => address), ({ core, source }, proofs) => {
    const places: Place[] = [];
    const leftOut: string[] = [];
    wanted.forEach(({ name, address }, i) => {
      const [first, ...rest] = withoutRepeats(proofs[i]!);
      if (first) places.push({ name, address, proofs: [first, ...rest] });
      else leftOut.push(address);
    });
    const file = write({ ...source, places });
    const result = checkFrozen(core, file);
    return { file: result.verdict.status === 'verified' ? file : null, result, leftOut };
  });
}

// The forgeries of the Lie lab. Each one spoils real data that the core has just verified and goes through the same check,
// so the reason on the screen is the answer of the core and not a script.
import type { Core, Lie, LieChange, LieResult, Reason, Trust, Verdict } from '../../contracts';
import { type Proofs, judgeCoins, withCoins } from './address';
import { checkReceipt } from './document';
import { type Fetch, HEADER_BYTES, getCheckpoint, getHeaders, getTip } from './relay';
import { type TipChains, contextStart, forget, newestEntry } from './tip';

const MAX_U64 = (1n << 64n) - 1n;
/** What is claimed when the real amount is zero, in micro-NOID. */
const SOMETHING = 1_000_000n;
/** From the end of a payment receipt to the amount of its last output: amount, owner, fee, height and time. */
const LAST_AMOUNT = 8 + 32 + 8 + 8 + 8;
/** Where a contract keeps its deadline. */
const DEADLINE = 602;
/** About half a year of blocks. */
const DELAY = 525_600n;
/** Where a header keeps the state root: after the hash of the previous block. */
const STATE_ROOT = 32;
const HASH_BYTES = 32;

const hex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
const unhex = (digits: string) => Uint8Array.from(digits.match(/../g) ?? [], (pair) => parseInt(pair, 16));

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

/** The state root of the last header. */
function lastStateRoot(headers: Uint8Array): Uint8Array {
  const start = headers.length - HEADER_BYTES + STATE_ROOT;
  return headers.subarray(start, start + HASH_BYTES);
}

const larger = (real: bigint): bigint => {
  const said = real * 10n || SOMETHING;
  return said < MAX_U64 ? said : MAX_U64;
};

/** A copy of the document as bytes. The core reads the same document as hex text, too. */
function documentBytes(file: Uint8Array): Uint8Array {
  const text = new TextDecoder('latin1').decode(file);
  return /^[\da-f \t\n\f\r]*$/i.test(text) ? unhex(text.replace(/\s/g, '')) : file.slice();
}

/** A copy of the bytes of a contract the core has read: from the file itself or from the JSON a wallet shares. */
function contractBytes(file: Uint8Array): Uint8Array {
  const bytes = documentBytes(file);
  if (!/^\s*\{/.test(new TextDecoder().decode(bytes.subarray(0, 64)))) return bytes;
  return unhex((JSON.parse(new TextDecoder().decode(bytes)) as { opening_hex: string }).opening_hex);
}

/** The same proofs with amounts that add up to `said`. Equal amounts change nothing. */
function withTotal(proofs: Proofs, said: bigint): Proofs {
  const real = new Map(proofs.flatMap((proof) => proof.slots.map((slot) => [slot.slotIndex, slot.value])));
  const told = new Map<number, bigint>();
  let left = said;
  for (const [index, value] of real) {
    told.set(index, value < left ? value : left);
    left -= told.get(index)!;
  }
  const [first] = told;
  if (first) told.set(first[0], first[1] + left);
  return proofs.map((proof) => ({
    ...proof,
    slots: proof.slots.map((slot) => ({ ...slot, value: told.get(slot.slotIndex)! })),
  })) as Proofs;
}

/** Lets the core judge the spoiled data and measures how long it takes. */
function play(change: LieChange, judge: () => Verdict<unknown>): LieResult['played'] {
  const started = performance.now();
  const verdict = judge();
  return { change, verdict, milliseconds: performance.now() - started };
}

const notPlayed = (honest: Verdict<unknown>, trust: Trust | null = null): LieResult => ({ honest, trust, played: null });

/** An answer about a file that no check here judges. It is not a forgery. */
const unverified = (reason: Reason): Verdict<never> => ({
  status: 'unverified',
  reason,
  block: null,
  checked: [],
  notChecked: [],
  facts: null,
});

const inflatedBalance = (fetch: Fetch, chains: TipChains, address: string, claim?: bigint): Promise<LieResult> =>
  withCoins(fetch, chains, address, (evidence) => {
    const honest = judgeCoins(evidence, address);
    const { trust } = evidence.chain;
    if (honest.status !== 'verified' || !honest.facts) return notPlayed(honest, trust);
    const real = honest.facts.total;
    // An amount of the network has 64 bits. The result names the number that was really played.
    const said = claim === undefined ? larger(real) : claim < 0n ? 0n : claim > MAX_U64 ? MAX_U64 : claim;
    const proofs = withTotal(evidence.proofs, said);
    return { honest, trust, played: play({ what: 'balance', real, said }, () => judgeCoins({ ...evidence, proofs }, address)) };
  });

async function forgedReceipt(fetch: Fetch, core: () => Promise<Core>, file: Uint8Array): Promise<LieResult> {
  if ((await core()).detectDocument(file) !== 'payment_receipt') return notPlayed(unverified('not_supported_here'));
  const { verdict: honest, trust } = await checkReceipt(fetch, core, (module, at) => module.verifyPaymentReceipt(file, at));
  const real = honest.facts?.outputs.at(-1)?.value;
  if (honest.status !== 'verified' || real === undefined) return notPlayed(honest, trust);
  const said = larger(real);
  const forged = documentBytes(file);
  view(forged).setBigUint64(forged.length - LAST_AMOUNT, said, true);
  const loaded = await core();
  return { honest, trust, played: play({ what: 'payment', real, said }, () => loaded.verifyPaymentReceipt(forged)) };
}

async function changedTerms(fetch: Fetch, core: () => Promise<Core>, chains: TipChains, file: Uint8Array): Promise<LieResult> {
  const loaded = await core();
  if (loaded.detectDocument(file) !== 'contract') return notPlayed(unverified('not_supported_here'));
  const contract = loaded.decodeContract(file);
  if (contract.status !== 'well_formed' || !contract.facts) return notPlayed(contract);
  const { address } = contract.facts;

  const forged = contractBytes(file);
  const real = view(forged).getBigUint64(DEADLINE, true);
  const said = real > MAX_U64 - DELAY ? real - DELAY : real + DELAY;
  view(forged).setBigUint64(DEADLINE, said, true);

  return withCoins(fetch, chains, address, (evidence) => {
    const honest = judgeCoins(evidence, address);
    const { trust } = evidence.chain;
    if (honest.status !== 'verified') return notPlayed(honest, trust);
    // The address is made from the terms, so other terms give another address, and the coins are not there.
    const other = evidence.core.decodeContract(forged).facts?.address;
    if (other === undefined) throw new Error('the changed contract cannot be read');
    const change: LieChange = { what: 'terms', real: { deadline: real, address }, said: { deadline: said, address: other } };
    return { honest, trust, played: play(change, () => judgeCoins(evidence, other)) };
  });
}

async function weakerChain(fetch: Fetch, core: () => Promise<Core>): Promise<LieResult> {
  const tip = await getTip(fetch);
  const checkpoint = await getCheckpoint(fetch);
  // The block after the entry is the first one that needs work of its own.
  const entry = newestEntry(checkpoint, tip.height - 1n);
  const height = entry + 1n;
  const headers = await getHeaders(fetch, contextStart(entry), height);

  const loaded = await core();
  const judge = (bytes: Uint8Array) => {
    const result = loaded.verifyHeaderChain(checkpoint, bytes);
    if (result.chain !== null) forget(loaded, result.chain);
    return result;
  };
  const { verdict: honest, trust } = judge(headers);
  if (honest.status !== 'verified') return notPlayed(honest, trust);
  const forged = headers.slice();
  const root = lastStateRoot(forged);
  root.set(root.map((byte) => byte ^ 0xff));
  const change: LieChange = { what: 'state_root', height, real: hex(lastStateRoot(headers)), said: hex(root) };
  return { honest, trust, played: play(change, () => judge(forged).verdict) };
}

export async function playLie(fetch: Fetch, core: () => Promise<Core>, chains: TipChains, lie: Lie): Promise<LieResult> {
  switch (lie.kind) {
    case 'inflated_balance':
      return inflatedBalance(fetch, chains, lie.address, lie.said);
    case 'forged_receipt':
      return forgedReceipt(fetch, core, lie.file);
    case 'changed_terms':
      return changedTerms(fetch, core, chains, lie.file);
    case 'weaker_chain':
      return weakerChain(fetch, core);
  }
}

// One check of a dropped file. The core reads the file; the server is asked only for headers and for the coins of a
// contract, so it learns a height or an address and nothing else about the file.
import type { AddressResult, BlockAt, Checkpoint, Core, DocumentResult, Trust, Verdict } from '../../contracts';
import { checkCoins } from './address';
import { type Fetch, RelayFailure, getCheckpoint, getHeaders, getTip } from './relay';
import { type TipChains, contextStart, forget, newestEntry } from './tip';

/** With this many blocks after it a block is final. The core counts them up to the end of the range. */
const FINALITY_DEPTH = 18n;

const min = (a: bigint, b: bigint) => (a < b ? a : b);
const max = (a: bigint, b: bigint) => (a > b ? a : b);

/** The headers that tie the block at `height`, which is not above `tip`, to a block of the checkpoint. */
function headerRange(checkpoint: Checkpoint, height: bigint, tip: bigint): { from: bigint; to: bigint } {
  const above = checkpoint.entries.find((entry) => entry.height >= height);
  const entry = above && above.height <= tip ? above.height : newestEntry(checkpoint, tip);
  const to = max(entry, min(tip, height + FINALITY_DEPTH));
  // Hash links are enough below the entry. Blocks above it need the context of the network rules.
  return { from: to === entry ? height : min(height, contextStart(entry)), to };
}

/** Checks the receipt by itself when it gets no block. */
type Verify<T> = (core: Core, at?: BlockAt) => Verdict<T>;

/** Throws `RelayFailure` when the server fails before the block of the receipt is looked up. */
export async function checkReceipt<T extends { claimedHeight: bigint }>(
  fetch: Fetch,
  core: () => Promise<Core>,
  verify: Verify<T>,
): Promise<{ verdict: Verdict<T>; trust: Trust | null }> {
  const alone = { verdict: verify(await core()), trust: null };
  if (alone.verdict.status !== 'well_formed' || !alone.verdict.facts) return alone;
  const height = alone.verdict.facts.claimedHeight;
  const tip = await getTip(fetch);
  // Anyone can write a huge height into a file: it must not start a download.
  if (height > tip.height) return alone;
  const checkpoint = await getCheckpoint(fetch);
  const { from, to } = headerRange(checkpoint, height, tip.height);
  const headers = await getHeaders(fetch, from, to);

  // No pause from here on, so the chain number stays valid until it is forgotten.
  const loaded = await core();
  const { chain, trust } = loaded.verifyHeaderChain(checkpoint, headers);
  // Bad headers are the fault of the server and say nothing about the receipt.
  if (chain === null) return alone;
  try {
    return { verdict: verify(loaded, { chain, height }), trust };
  } finally {
    forget(loaded, chain);
  }
}

/** The same check for a reader: when the server failed, the receipt is still judged by itself. */
async function readReceipt<T extends { claimedHeight: bigint }>(
  fetch: Fetch,
  core: () => Promise<Core>,
  verify: Verify<T>,
): Promise<{ verdict: Verdict<T>; trust: Trust | null }> {
  try {
    return await checkReceipt(fetch, core, verify);
  } catch (error) {
    if (error instanceof RelayFailure) return { verdict: verify(await core()), trust: null };
    throw error;
  }
}

/** The coins of a contract that was read, or `null` when the server failed: the rules are readable without it. */
async function contractCoins(
  fetch: Fetch,
  chains: TipChains,
  address: string | undefined,
): Promise<{ coins: AddressResult | null; trust: Trust | null }> {
  if (address === undefined) return { coins: null, trust: null };
  try {
    const coins = await checkCoins(fetch, chains, address);
    return { coins, trust: coins.trust };
  } catch (error) {
    if (error instanceof RelayFailure) return { coins: null, trust: null };
    throw error;
  }
}

export async function checkDocument(
  fetch: Fetch,
  core: () => Promise<Core>,
  chains: TipChains,
  file: Uint8Array,
): Promise<DocumentResult> {
  const loaded = await core();
  const kind = loaded.detectDocument(file);
  switch (kind) {
    case 'payment_receipt':
      return { kind, ...(await readReceipt(fetch, core, (module, at) => module.verifyPaymentReceipt(file, at))) };
    case 'contract_receipt':
      return { kind, ...(await readReceipt(fetch, core, (module, at) => module.verifyContractReceipt(file, at))) };
    case 'contract': {
      const verdict = loaded.decodeContract(file);
      const address = verdict.status === 'well_formed' ? verdict.facts?.address : undefined;
      return { kind, verdict, ...(await contractCoins(fetch, chains, address)) };
    }
    case 'voting_recovery': {
      const verdict = loaded.decodeVotingRecovery(file);
      const address = verdict.status === 'well_formed' ? verdict.facts?.contract.address : undefined;
      return { kind, verdict, ...(await contractCoins(fetch, chains, address)) };
    }
    case 'unknown':
      return { kind, trust: null };
  }
}

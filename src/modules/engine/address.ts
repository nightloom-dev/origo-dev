// One check of the coins of an address: fetch what the core needs, call it and sum up its answers.
import type { AddressResult, ChainResult, Checkpoint, CoinsFacts, Core, SlotProof, Verdict } from '../../contracts';
import { type Fetch, RelayFailure, getCheckpoint, getHeaders, getSlotIndices, getSlotProof, getTip, type Tip } from './relay';

/** The relay proves at most this many slots, from at most this many segments, in one request. */
const BATCH_SLOTS = 128;
const BATCH_SEGMENTS = 8;
const SEGMENT_SLOTS = 65_536;
/** Headers before the checkpoint block that the network rules need to check the blocks after it. */
const CONTEXT_BEFORE_ENTRY = 35n;
/** How often a check starts over when new blocks arrive in the middle of it. */
const ATTEMPTS = 4;

/** The first header to ask for when blocks above the checkpoint block `entry` are checked. */
export const contextStart = (entry: bigint): bigint => (entry > CONTEXT_BEFORE_ENTRY ? entry - CONTEXT_BEFORE_ENTRY : 0n);

/**
 * The height of the newest checkpoint block a server with this tip has. A server behind the newest entry is checked from
 * an older one: its age is shown, not hidden by a failure.
 */
export function newestEntry(checkpoint: Checkpoint, tip: bigint): bigint {
  const entry = checkpoint.entries.findLast((candidate) => candidate.height <= tip);
  if (!entry) throw new RelayFailure('server_answer', 'the server is behind every block of the checkpoint');
  return entry.height;
}

function batches(indices: number[]): number[][] {
  const result: number[][] = [];
  let batch: number[] = [];
  const segments = new Set<number>();
  for (const index of indices) {
    const segment = Math.floor(index / SEGMENT_SLOTS);
    if (batch.length === BATCH_SLOTS || (segments.size === BATCH_SEGMENTS && !segments.has(segment))) {
      result.push(batch);
      batch = [];
      segments.clear();
    }
    batch.push(index);
    segments.add(segment);
  }
  if (batch.length) result.push(batch);
  return result;
}

/**
 * Proofs of all the slots against the block of the tip, or `null` when a newer block arrived since the tip was asked. The
 * list of slots was asked in between: against another block it could name a spent slot and look like a lie.
 */
async function proofs(fetch: Fetch, indices: number[], tip: Tip): Promise<[SlotProof, ...SlotProof[]] | null> {
  const parts = batches(indices);
  // The relay proves no empty list. The core decides what an address without slots means at the tip. No proof names the
  // block of that list, so the tip is asked again.
  if (!parts.length) {
    if ((await getTip(fetch)).hash !== tip.hash) return null;
    return [{ height: tip.height, blockHash: tip.hash, logSlots: tip.logSlots, slots: [], siblings: [] }];
  }
  const result: SlotProof[] = [];
  for (const batch of parts) {
    const proof = await getSlotProof(fetch, batch);
    if (proof.blockHash !== tip.hash || proof.height !== tip.height) return null;
    result.push(proof);
  }
  return result as [SlotProof, ...SlotProof[]];
}

const union = <T>(lists: T[][]): T[] => [...new Set(lists.flat())];

/** One verdict for several proofs against the same block. Any batch that failed fails the whole address. */
function summary(address: string, chain: ChainResult, verdicts: Verdict<CoinsFacts>[]): Verdict<CoinsFacts> {
  const failed =
    verdicts.find((verdict) => verdict.status === 'rejected') ?? verdicts.find((verdict) => verdict.status !== 'verified');
  if (failed) return failed;
  // A server may repeat a slot in two proofs. Both are true, and the coin still counts once.
  const coins = [...new Map(verdicts.flatMap((v) => v.facts?.coins ?? []).map((coin) => [coin.slotIndex, coin])).values()];
  return {
    status: 'verified',
    reason: null,
    block: verdicts[0]?.block ?? null,
    checked: union([chain.verdict.checked, ...verdicts.map((v) => v.checked)]),
    notChecked: union([chain.verdict.notChecked, ...verdicts.map((v) => v.notChecked)]),
    facts: { address, total: coins.reduce((sum, coin) => sum + coin.value, 0n), coins },
  };
}

/** `core` is used without a pause, so a chain number stays valid until it is forgotten. */
export async function checkCoins(fetch: Fetch, core: () => Promise<Core>, address: string): Promise<AddressResult> {
  const checkpoint = await getCheckpoint(fetch);
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const tip = await getTip(fetch);
    const batchProofs = await proofs(fetch, await getSlotIndices(fetch, address), tip);
    if (!batchProofs) continue;
    const [{ height, blockHash }] = batchProofs;
    const headers = await getHeaders(fetch, contextStart(newestEntry(checkpoint, height)), height);

    const loaded = await core();
    const chain = loaded.verifyHeaderChain(checkpoint, headers);
    if (chain.chain === null) {
      return { coins: { ...chain.verdict, block: null, facts: null }, trust: null, serverTip: tip.height };
    }
    try {
      // Another block at this height means the network replaced it between the two requests. Ask again, and let the
      // core call it a mismatch only when it stays.
      if (chain.verdict.block?.hash !== blockHash && attempt < ATTEMPTS) continue;
      const at = { chain: chain.chain, height };
      const verdicts = batchProofs.map((proof) => loaded.verifySlots(at, address, proof));
      return { coins: summary(address, chain, verdicts), trust: chain.trust, serverTip: tip.height };
    } finally {
      loaded.forgetChain(chain.chain);
    }
  }
  throw new RelayFailure('server_busy', 'the blocks kept changing during the check');
}

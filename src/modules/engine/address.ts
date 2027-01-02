// One check of the coins of an address: fetch what the core needs, call it and sum up its answers.
import type { AddressResult, ChainResult, CoinsFacts, Core, SlotProof, Verdict } from '../../contracts';
import { type Fetch, RelayFailure, getSlotIndices, getSlotProof, getTip, type Tip } from './relay';
import type { TipChain, TipChains } from './tip';
import { union } from './verdict';

/** The relay proves at most this many slots, from at most this many segments, in one request. */
const BATCH_SLOTS = 128;
const BATCH_SEGMENTS = 8;
const SEGMENT_SLOTS = 65_536;
/** How often a check starts over when new blocks arrive in the middle of it. */
const ATTEMPTS = 4;

export type Proofs = [SlotProof, ...SlotProof[]];

/** The parts of a list of slots that are proven one by one. */
export function batches(indices: number[]): number[][] {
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
async function proofsAt(fetch: Fetch, indices: number[], tip: Tip): Promise<Proofs | null> {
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
  return result as Proofs;
}

/** Coins with their proofs and the chain that judges them. The chain is valid only until the next pause. */
interface Evidence {
  core: Core;
  chain: ChainResult;
  proofs: Proofs;
}

/** One verdict for several proofs against the last block of the chain. Any batch that failed fails the whole address. */
export function judgeCoins({ core, chain, proofs }: Evidence, address: string): Verdict<CoinsFacts> {
  const { block } = chain.verdict;
  if (chain.chain === null || !block) return { ...chain.verdict, block: null, facts: null };
  const at = { chain: chain.chain, height: block.height };
  const verdicts = proofs.map((proof) => core.verifySlots(at, address, proof));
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

/**
 * Runs `task` with the coins the server names for each address, all proven at one tip, in the order of the addresses.
 * `task` must not keep the chain.
 */
export async function atOneTip<T extends object>(
  fetch: Fetch,
  chains: TipChains,
  addresses: string[],
  task: (chain: TipChain, proofs: Proofs[], tip: Tip) => T,
): Promise<T> {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const tip = await getTip(fetch);
    const proofs: Proofs[] = [];
    for (const address of addresses) {
      const proven = await proofsAt(fetch, await getSlotIndices(fetch, address), tip);
      if (!proven) break;
      proofs.push(proven);
    }
    if (proofs.length < addresses.length) continue;
    const result = await chains.use(tip, (held) => {
      const { chain, verdict } = held.result;
      // Another block at this height means the network replaced it between the two requests. Ask again, and let the
      // core call it a mismatch only when it stays.
      if (chain !== null && verdict.block?.hash !== tip.hash && attempt < ATTEMPTS) return null;
      return task(held, proofs, tip);
    });
    if (result) return result;
  }
  throw new RelayFailure('server_busy', 'the blocks kept changing during the check');
}

/** The same for one address. */
export const withCoins = <T extends object>(
  fetch: Fetch,
  chains: TipChains,
  address: string,
  task: (evidence: Evidence, tip: Tip) => T,
): Promise<T> =>
  atOneTip(fetch, chains, [address], ({ core, result }, [proofs], tip) => task({ core, chain: result, proofs: proofs! }, tip));

export const checkCoins = (fetch: Fetch, chains: TipChains, address: string): Promise<AddressResult> =>
  withCoins(fetch, chains, address, (evidence, tip) => ({
    coins: judgeCoins(evidence, address),
    trust: evidence.chain.trust,
    serverTip: tip.height,
  }));

// The verified chain of the newest block. Checking headers is the slow part of every check, so the chain of the last tip
// stays in the core and serves everything that is asked at the same tip.
import type { ChainResult, Checkpoint, Core, TipResult, TipStage } from '../../contracts';
import { type Fetch, HEADER_BYTES, RelayFailure, type Tip, getCheckpoint, getHeaders, getTip, metered } from './relay';

/** Headers before the checkpoint block that the network rules need to check the blocks after it. */
const CONTEXT_BEFORE_ENTRY = 35n;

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

/**
 * Lets a chain go. A module that failed fails on every later call, this one too: its chains go away together with it, and
 * the failure must hide neither the first error nor a result that is ready.
 */
export function forget(core: Core, chain: number): void {
  try {
    core.forgetChain(chain);
  } catch {
    // Nothing is left to free.
  }
}

type OnStage = (stage: TipStage) => void;

export interface TipChain {
  /** The instance of the module that keeps the chain: its number means nothing to another one. */
  core: Core;
  result: ChainResult;
  /** What the chain was made from: a frozen proof carries it. */
  source: { checkpoint: Checkpoint; headers: Uint8Array };
  cost: TipResult['cost'];
}

interface Held {
  tip: Tip;
  /** Checks that wait for the chain or use it. It is forgotten only when there are none. */
  users: number;
  loading: Promise<TipChain>;
  loaded?: TipChain;
  finished: TipStage[];
  listeners: OnStage[];
}

/** Keeps at most one chain between checks: the chain of the last tip. */
export class TipChains {
  private last: Held | undefined;

  constructor(
    private readonly fetch: Fetch,
    private readonly core: () => Promise<Core>,
  ) {}

  /**
   * Runs `task` with the chain that ends at `tip`. Checks that ask at the same time share one chain. `task` must not keep
   * the chain: it may be forgotten right after.
   */
  async use<T>(tip: Tip, task: (chain: TipChain) => T, onStage?: OnStage): Promise<T> {
    const same = this.last?.tip.hash === tip.hash && this.last.tip.height === tip.height;
    const held = same && this.last ? this.last : this.start(tip);
    held.users++;
    try {
      // The steps of a chain that is ready did not run for this caller, so it does not hear about them.
      if (onStage && !held.loaded) {
        held.finished.forEach(onStage);
        held.listeners.push(onStage);
      }
      const chain = await held.loading;
      // Headers that failed, or that end at another block than the server named, are asked for again next time.
      if (chain.result.chain === null || chain.result.verdict.block?.hash !== tip.hash) this.leave(held);
      return task(chain);
    } catch (error) {
      this.leave(held);
      throw error;
    } finally {
      held.users--;
      this.forgetUnused(held);
    }
  }

  /** Stops keeping the chain of a module that failed. The module is not called: its memory goes away as a whole. */
  drop(): void {
    this.last = undefined;
  }

  private start(tip: Tip): Held {
    const old = this.last;
    const held: Omit<Held, 'loading'> = { tip, users: 0, finished: [], listeners: [] };
    this.last = Object.assign(held, { loading: this.load(held) });
    if (old) this.forgetUnused(old);
    return this.last;
  }

  private async load(held: Omit<Held, 'loading'>): Promise<TipChain> {
    const finish = (stage: TipStage) => {
      held.finished.push(stage);
      for (const listener of held.listeners) listener(stage);
    };
    const started = performance.now();
    const { fetch, received } = metered(this.fetch);
    const checkpoint = await getCheckpoint(fetch);
    finish('checkpoint');
    const { height } = held.tip;
    const headers = await getHeaders(fetch, contextStart(newestEntry(checkpoint, height)), height);
    finish('headers');
    const core = await this.core();
    const result = core.verifyHeaderChain(checkpoint, headers);
    const cost = { headers: headers.length / HEADER_BYTES, bytes: received(), milliseconds: performance.now() - started };
    held.loaded = { core, result, source: { checkpoint, headers }, cost };
    if (result.chain !== null) finish('verified');
    return held.loaded;
  }

  private leave(held: Held): void {
    if (this.last === held) this.last = undefined;
  }

  private forgetUnused(held: Held): void {
    if (!held.loaded || held.users > 0 || held === this.last) return;
    const { core, result } = held.loaded;
    if (result.chain !== null) forget(core, result.chain);
  }
}

/**
 * One check of the newest block. The cost is that of asking for the tip plus that of its chain, as measured when the chain
 * was checked, also when an earlier check did it.
 */
export async function checkTip(fetch: Fetch, chains: TipChains, onStage?: OnStage): Promise<TipResult> {
  const started = performance.now();
  const meter = metered(fetch);
  const tip = await getTip(meter.fetch);
  const milliseconds = performance.now() - started;
  onStage?.('tip');
  return chains.use(
    tip,
    ({ result, cost }) => ({
      block: result.verdict,
      trust: result.trust,
      serverTip: tip.height,
      cost: { headers: cost.headers, bytes: meter.received() + cost.bytes, milliseconds: milliseconds + cost.milliseconds },
    }),
    onStage,
  );
}

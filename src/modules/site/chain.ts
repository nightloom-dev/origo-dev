// The chain as this device knows it: the last block a server spoke of, and the last one that is checked here.
import type { Engine, Outcome, TipResult } from '../../contracts';

/** A repeated check waits this long, and also this many times its own duration: a slow device must not work all the time. */
const LEAST_WAIT = 30_000;
const DURATIONS = 10;
/** The server's word is seen before the device agrees. */
const AGREE_MS = 580;

export interface Live {
  /** The newest block the server has named. */
  said: bigint | null;
  /** The newest block that is verified here. It stays when the server or the network is gone. */
  tip: TipResult | null;
  /** What the last finished check ended with. `null` until the first one ends. */
  last: Outcome<TipResult> | null;
  /** How many stages of the check that runs now, or ran last, are finished. */
  stage: number;
  online: boolean;
}

/**
 * Checks the tip again and again while somebody listens. Fits `useSyncExternalStore`.
 * `recorded`: the data never changes, so one answer is enough, and no clock ever starts a check.
 */
export function createChain(engine: Pick<Engine, 'checkTip'>, recorded = false) {
  let live: Live = { said: null, tip: null, last: null, stage: 0, online: navigator.onLine };
  let running = false;
  let next = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  const change = (more: Partial<Live>) => {
    live = { ...live, ...more };
    for (const listener of listeners) listener();
  };

  // Starts the check when its time has come, and otherwise sets the clock. Safe to call at any moment.
  const proceed = () => {
    clearTimeout(timer);
    if (running || listeners.size === 0 || (recorded && live.last?.ok)) return;
    const wait = next - performance.now();
    if (wait > 0) timer = setTimeout(proceed, wait);
    // Without a network nobody can say anything new, and nobody looks at a hidden page. Their events come back here.
    else if (live.online && document.visibilityState === 'visible') void check();
  };

  const check = async () => {
    running = true;
    if (live.stage > 0) change({ stage: 0 });
    const start = performance.now();
    const outcome = await engine.checkTip(() => change({ stage: live.stage + 1 }));
    const end = performance.now();
    if (!recorded) next = end + Math.max(LEAST_WAIT, DURATIONS * (end - start));
    if (outcome.ok) {
      const { block, serverTip } = outcome.value;
      const known = live.tip?.block.block?.height ?? -1n;
      change({ said: serverTip, last: outcome });
      // A server that has fallen behind does not take away what is already checked.
      if (block.status === 'verified' && block.block && block.block.height >= known) {
        if (live.tip && block.block.height > known) await new Promise((done) => setTimeout(done, AGREE_MS));
        change({ tip: outcome.value });
      }
    } else change({ last: outcome });
    running = false;
    if (!recorded) proceed();
  };

  const network = () => {
    change({ online: navigator.onLine });
    proceed();
  };

  return {
    live: () => live,
    subscribe(listener: () => void) {
      if (listeners.size === 0) {
        window.addEventListener('online', network);
        window.addEventListener('offline', network);
        document.addEventListener('visibilitychange', proceed);
      }
      listeners.add(listener);
      proceed();
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        clearTimeout(timer);
        window.removeEventListener('online', network);
        window.removeEventListener('offline', network);
        document.removeEventListener('visibilitychange', proceed);
      };
    },
  };
}

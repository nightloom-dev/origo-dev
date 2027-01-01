// What the watched addresses hold: one check after another, until all of them are seen at the same block.
import type { AddressResult, Engine, FailureCode, Outcome, TipResult } from '../../contracts';

/** A repeated check waits this long, and also this many times its own duration: a slow device must not work all the time. */
const LEAST_WAIT = 30_000;
const DURATIONS = 10;
/** How often one address is asked for in a run while new blocks keep coming in the middle of it. */
const ATTEMPTS = 3;

/** `took`: the milliseconds of the check, the network included. */
export type Answer = Outcome<AddressResult> & { took: number };
export type Answers = ReadonlyMap<string, Answer>;

export interface Seen {
  /** An address without an entry has not been checked yet. */
  answers: Answers;
  checking: boolean;
  /** Why the last check brought nothing new about something known before. Then some or all `answers` are from before it. */
  lost: FailureCode | null;
  /** How many blocks the server is behind the last block that is verified on this device. */
  behind: bigint;
}

export const isVerified = (answer?: Answer) => answer?.ok === true && answer.value.coins.status === 'verified';
const blockOf = (answer?: Answer) => (answer?.ok ? answer.value.coins.block : null);

/** The newest block among the answers. */
export function newest(answers: Answers) {
  return [...answers.values()].map(blockOf).reduce((last, block) => (block && (!last || block.height > last.height) ? block : last), null);
}

/** Only amounts of one block may be added up: between two blocks a coin can move from one address to the other. */
export function atOneBlock(answers: Answers, addresses: readonly string[]) {
  const hash = blockOf(answers.get(addresses[0] ?? ''))?.hash;
  return hash !== undefined && addresses.every((address) => isVerified(answers.get(address)) && blockOf(answers.get(address))?.hash === hash);
}

/** Only addresses go to the engine: a note has no way in. `subscribe` and `seen` fit `useSyncExternalStore`. */
export function createPlaces(engine: Pick<Engine, 'checkAddress'>) {
  let seen: Seen = { answers: new Map(), checking: false, lost: null, behind: 0n };
  let addresses: readonly string[] = [];
  let known = -1n;
  let running = false;
  let next = 0;
  /** A tip came too early for a check. */
  let due = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  const change = (more: Partial<Seen>) => {
    seen = { ...seen, ...more };
    for (const listener of listeners) listener();
  };

  const keepsSum = (answers: Answers) =>
    atOneBlock(seen.answers, addresses) && ![...answers.values()].some((answer) => answer.ok && !isVerified(answer));

  /** `all`: also what is known already. */
  const run = async (all: boolean) => {
    if (running) return;
    const answers = new Map(seen.answers);
    const asked = new Map<string, number>();
    let lost: FailureCode | null = null;
    const pick = () => {
      const fresh = addresses.find((address) => !asked.has(address) && (all || !answers.get(address)?.ok));
      if (fresh !== undefined) return fresh;
      const last = newest(answers);
      return addresses.find((address) => {
        const block = blockOf(answers.get(address));
        return block && (asked.get(address) ?? 0) < ATTEMPTS && (block.hash !== last?.hash || block.height < known);
      });
    };
    let address = listeners.size > 0 ? pick() : undefined;
    if (address === undefined) return;

    running = true;
    due = false;
    clearTimeout(timer);
    const start = performance.now();
    change({ checking: true });
    while (address !== undefined) {
      const from = performance.now();
      const outcome = await engine.checkAddress(address);
      const before = answers.get(address);
      if (outcome.ok || !before?.ok) answers.set(address, { ...outcome, took: performance.now() - from });
      else lost = outcome.code;
      // What failed is not asked for again in this run.
      asked.set(address, outcome.ok ? (asked.get(address) ?? 0) + 1 : ATTEMPTS);
      for (const gone of answers.keys()) if (!addresses.includes(gone)) answers.delete(gone);
      // A sum that is proven stays on the page until the next one is, but it never covers up an answer that proves nothing.
      if (!keepsSum(answers)) change({ answers: new Map(answers) });
      address = listeners.size > 0 ? pick() : undefined;
    }
    running = false;
    const end = performance.now();
    next = end + Math.max(LEAST_WAIT, DURATIONS * (end - start));
    const height = newest(answers)?.height;
    change({
      answers: lost && keepsSum(answers) ? seen.answers : answers,
      checking: false,
      lost,
      behind: height !== undefined && known > height ? known - height : 0n,
    });
  };

  // Checks again after a tip when the time has come, and otherwise sets the clock: the next tip may never come.
  const proceed = () => {
    clearTimeout(timer);
    if (!due || listeners.size === 0) return;
    const wait = next - performance.now();
    if (wait > 0) timer = setTimeout(proceed, wait);
    else void run(true);
  };

  return {
    seen: () => seen,
    subscribe(listener: () => void) {
      listeners.add(listener);
      void run(false);
      proceed();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) clearTimeout(timer);
      };
    },
    watch(list: readonly string[]) {
      addresses = list;
      if ([...seen.answers.keys()].some((address) => !list.includes(address))) {
        change({ answers: new Map([...seen.answers].filter(([address]) => list.includes(address))) });
      }
      void run(false);
    },
    /** A block that is verified here. It is also the sign that the server answers. */
    tip({ block }: TipResult) {
      known = block.block?.height ?? known;
      // A check that is under way looks at `known` by itself.
      if (running) return;
      due = true;
      proceed();
    },
    again: () => run(true),
  };
}

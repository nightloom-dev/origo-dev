import type { Engine, Outcome } from '../../contracts';

/** Messages between the page and the worker. */
export interface Call {
  id: number;
  method: keyof Engine;
  args: unknown[];
}
export interface Reply {
  id: number;
  outcome: unknown;
}

/** Starts the worker and returns an engine that talks to it. */
export function startEngine(): Engine {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, (outcome: unknown) => void>();
  let next = 0;
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    waiting.get(data.id)?.(data.outcome);
    waiting.delete(data.id);
  };
  // A worker that did not start answers nothing: fail every call instead of waiting forever.
  worker.onerror = (event) => {
    const outcome: Outcome<never> = { ok: false, code: 'core_failed', detail: event.message };
    for (const resolve of waiting.values()) resolve(outcome);
    waiting.clear();
  };
  const call = <T>(method: keyof Engine, ...args: unknown[]): Promise<T> =>
    new Promise((resolve) => {
      const id = next++;
      waiting.set(id, resolve as (outcome: unknown) => void);
      worker.postMessage({ id, method, args } satisfies Call);
    });
  return {
    ready: () => call('ready'),
    checkTip: () => call('checkTip'), // a function cannot be sent to a worker: the stages are not reported yet
    checkAddress: (address) => call('checkAddress', address),
    checkDocument: (file) => call('checkDocument', file),
  };
}

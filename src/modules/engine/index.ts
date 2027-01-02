import type { Engine, Outcome, TipStage } from '../../contracts';
import { RECORDED, type Recording, readRecording } from './recorded';

export type { Recording };

/** Messages between the page and the worker. */
export interface Call {
  id: number;
  method: keyof Engine;
  args: unknown[];
}
/** A call is answered by its outcome. Stages of `checkTip` come before it, each in its own message. */
export type Reply = { id: number; stage: TipStage } | { id: number; outcome: unknown };

/** Starts the worker and returns an engine that talks to it. */
export function startEngine(): Engine {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, { resolve: (outcome: unknown) => void; onStage?: (stage: TipStage) => void }>();
  let next = 0;
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    const caller = waiting.get(data.id);
    if ('stage' in data) return caller?.onStage?.(data.stage);
    caller?.resolve(data.outcome);
    waiting.delete(data.id);
  };
  // A worker that did not start answers nothing: fail every call instead of waiting forever.
  worker.onerror = (event) => {
    const outcome: Outcome<never> = { ok: false, code: 'core_failed', detail: event.message };
    for (const { resolve } of waiting.values()) resolve(outcome);
    waiting.clear();
  };
  const call = <T>(method: keyof Engine, args: unknown[] = [], onStage?: (stage: TipStage) => void): Promise<T> =>
    new Promise((resolve) => {
      const id = next++;
      waiting.set(id, { resolve: resolve as (outcome: unknown) => void, onStage });
      worker.postMessage({ id, method, args } satisfies Call);
    });
  return {
    ready: () => call('ready'),
    // A function cannot be sent to a worker: it stays here and the worker sends the stages.
    checkTip: (onStage) => call('checkTip', [], onStage),
    checkAddress: (address) => call('checkAddress', [address]),
    checkDocument: (file) => call('checkDocument', [file]),
    playLie: (lie) => call('playLie', [lie]),
    freeze: (places) => call('freeze', [places]),
    checkFrozen: (file) => call('checkFrozen', [file]),
  };
}

/**
 * What the site is recorded from, or `null` when it asks a live relay. The promise is rejected when the file cannot be
 * read.
 */
export const recording = (): Promise<Recording> | null => (RECORDED ? readRecording((path) => fetch(path)) : null);

import type { Reason, Verdict } from '../../contracts';

/** An answer of the engine itself about data that did not reach a check of the core. */
export const without = (status: 'unverified' | 'rejected', reason: Reason): Verdict<never> => ({
  status,
  reason,
  block: null,
  checked: [],
  notChecked: [],
  facts: null,
});

export const union = <T>(lists: T[][]): T[] => [...new Set(lists.flat())];

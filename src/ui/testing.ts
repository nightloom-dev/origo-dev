// For tests only: what jsdom does not have.
import { cleanup } from '@testing-library/react';
import { vi } from 'vitest';
import { Big } from './num';

/** Who watches the size of an element right now. Each entry tells its watcher that the size has changed. */
export const watching = new Set<() => void>();

export function stubResizeObserver() {
  watching.clear();
  vi.stubGlobal('ResizeObserver', class {
    constructor(private changed: () => void) {}
    observe() { watching.add(this.changed); }
    disconnect() { watching.delete(this.changed); }
  });
}

/** Every change of the big number from now on: the side it comes from, or 0 when it is there at once. */
export function watchSides() {
  const sides: (1 | -1 | 0)[] = [];
  const { show } = Big.prototype;
  vi.spyOn(Big.prototype, 'show').mockImplementation(function (this: Big, cells, how) {
    sides.push(how?.ms === 0 ? 0 : this.side);
    return show.call(this, cells, how);
  });
  return sides;
}

/** After a test of a whole page: nothing of it is left for the next one. */
export function tidy() {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('style');
}

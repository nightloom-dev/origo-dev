// For tests only: what jsdom does not have.
import { cleanup } from '@testing-library/react';
import { vi } from 'vitest';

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

/** After a test of a whole page: nothing of it is left for the next one. */
export function tidy() {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('style');
}

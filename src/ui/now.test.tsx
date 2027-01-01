// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { VerdictCard, useNow } from '.';

const OPENED = 1_798_761_600;

beforeEach(() => {
  vi.useFakeTimers({ now: OPENED * 1000 });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Card() {
  const block = { height: 300000n, hash: 'ab'.repeat(32), time: BigInt(OPENED - 120) };
  return <VerdictCard status="verified" block={block} now={useNow()} />;
}

test('the age of a block grows while the page stays open, up to the warning', () => {
  render(<Card />);
  screen.getByText('Block 300,000, 2 minutes ago');
  act(() => vi.advanceTimersByTime(60_000));
  screen.getByText('Block 300,000, 3 minutes ago');
  expect(screen.queryByText(/more than an hour old/)).toBeNull();
  act(() => vi.advanceTimersByTime(3_600_000));
  screen.getByText('Block 300,000, 1 hour ago');
  screen.getByText(/more than an hour old/);
});

test('the clock stops with the screen that uses it', () => {
  const { unmount } = render(<Card />);
  expect(vi.getTimerCount()).toBe(1);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});

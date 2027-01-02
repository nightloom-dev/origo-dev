// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DROP, LEAVE, MERGE, QUICK, STAGE, SWELL, calm, clamp, curve, due, mix, move, part, pause, play, stop } from './motion';

let reduced = false;

beforeEach(() => {
  reduced = false;
  vi.useFakeTimers();
  // jsdom has no media queries.
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query === '(prefers-reduced-motion: reduce)' }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('curves', () => {
  // At t = 0.5 a point of the curve follows from its four numbers alone.
  test.each([
    ['STAGE', STAGE, [0.35, 0, 0.1, 1]],
    ['LEAVE', LEAVE, [0.65, 0, 0.25, 1]],
    ['MERGE', MERGE, [0.6, 0, 0.25, 1]],
    ['QUICK', QUICK, [0.2, 0, 0, 1]],
    ['SWELL', SWELL, [0.45, 0, 0.2, 1]],
    ['DROP', DROP, [0.333, 0, 0.667, 0.333]],
  ] as const)('%s goes through the middle of its cubic-bezier()', (_, ease, [x1, y1, x2, y2]) => {
    const middle = (a: number, b: number) => 0.375 * a + 0.375 * b + 0.125;
    expect(ease(middle(x1, x2))).toBeCloseTo(middle(y1, y2), 5);
  });

  test('are the same as in CSS', () => {
    const ease = curve(0.25, 0.1, 0.25, 1);
    expect([ease(0.25), ease(0.5), ease(0.75)].map((y) => y.toFixed(3))).toEqual(['0.409', '0.802', '0.960']);
  });

  test('stay at their ends outside of 0…1', () => {
    expect([STAGE(-1), STAGE(0), STAGE(1), STAGE(2)]).toEqual([0, 0, 1, 1]);
  });
});

test('a value does not leave its limits', () => {
  expect([clamp(-1), clamp(0.5), clamp(2), clamp(5, 6, 8)]).toEqual([0, 0.5, 1, 6]);
});

test('a moment inside a longer motion', () => {
  expect([part(0.2, 0.35, 1), part(0.5, 0.25, 0.75), part(1, 0, 0.5)]).toEqual([0, 0.5, 1]);
  expect(mix(10, 20, 0.25)).toBe(12.5);
});

describe('play', () => {
  test('stops where it is when it is told to', async () => {
    const key = {};
    const drawn: number[] = [];
    const ended = play(key, 160, (t) => drawn.push(t));
    await vi.advanceTimersByTimeAsync(80);
    const frames = drawn.length;
    stop(key);
    expect(await ended).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(drawn).toHaveLength(frames);
    expect(drawn.at(-1)).toBeLessThan(1);
    expect(vi.getTimerCount()).toBe(0);
    stop(key);
  });

  test('draws every frame up to the last one and answers true', async () => {
    const drawn: number[] = [];
    const ended = play({}, 160, (t) => drawn.push(t));
    expect(drawn).toEqual([]);
    await vi.advanceTimersByTimeAsync(80);
    expect(drawn.at(-1)).toBeGreaterThan(0);
    expect(drawn.at(-1)).toBeLessThan(1);
    await vi.advanceTimersByTimeAsync(200);
    await expect(ended).resolves.toBe(true);
    expect(drawn).toEqual([...drawn].sort((a, b) => a - b));
    expect(drawn.filter((t) => t === 1)).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a new motion with the same key takes the place of the old one', async () => {
    const key = {};
    const old = vi.fn();
    const first = play(key, 160, old);
    await vi.advanceTimersByTimeAsync(50);
    const calls = old.mock.calls.length;
    const second = play(key, 160, () => {});
    await expect(first).resolves.toBe(false);
    await vi.advanceTimersByTimeAsync(300);
    await expect(second).resolves.toBe(true);
    expect(old).toHaveBeenCalledTimes(calls);
  });

  test('a motion can be replaced from its own drawing', async () => {
    const key = {};
    let next: Promise<boolean> | undefined;
    const first = play(key, 160, () => {
      next ??= play(key, 160, () => {});
    });
    await vi.advanceTimersByTimeAsync(400);
    await expect(first).resolves.toBe(false);
    await expect(next).resolves.toBe(true);
  });

  test('with reduced motion shows only the last frame, at once', async () => {
    reduced = true;
    const draw = vi.fn();
    const ended = play({}, 560, draw);
    expect(calm()).toBe(true);
    expect(draw.mock.calls).toEqual([[1]]);
    expect(vi.getTimerCount()).toBe(0);
    await expect(ended).resolves.toBe(true);
  });

  test('a change of the setting counts for the next motion', () => {
    const draw = vi.fn();
    const key = {};
    void play(key, 560, draw);
    expect(draw).not.toHaveBeenCalled();
    reduced = true;
    void play({}, 560, draw);
    expect(draw.mock.calls).toEqual([[1]]);
    stop(key);                                             // the common frame must not wait for it in the next test
  });
});

describe('the common frame', () => {
  test('moves everything in one frame until each has come to its end', async () => {
    const ends = [vi.fn(), vi.fn()] as const;
    let left = 3;
    move({}, () => --left > 0, ends[0]);
    move({}, () => false, ends[1]);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(16);
    expect(ends[1].mock.calls).toEqual([[true]]);
    expect(ends[0]).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(ends[0].mock.calls).toEqual([[true]]);
    expect(left).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('prints once what several motions have changed, and at once outside of a frame', async () => {
    const it = { print: vi.fn() };
    due(it);
    expect(it.print).toHaveBeenCalledTimes(1);
    const seen: number[] = [];
    for (const key of [{}, {}]) {
      move(key, () => {
        due(it);
        seen.push(it.print.mock.calls.length);
        return false;
      });
    }
    await vi.advanceTimersByTimeAsync(16);
    expect(seen).toEqual([1, 1]);
    expect(it.print).toHaveBeenCalledTimes(2);
  });

  test('an error in one motion is reported and does not stop the others', async () => {
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    const error = new Error('broken');
    const broken = play({}, 160, () => { throw error; });
    const print = vi.fn();
    const whole = play({}, 160, () => due({ print: () => { throw error; } }));
    const other = play({}, 160, () => due({ print }));
    await vi.advanceTimersByTimeAsync(300);
    await expect(broken).resolves.toBe(false);
    await expect(whole).resolves.toBe(true);
    await expect(other).resolves.toBe(true);
    expect(report).toHaveBeenCalledWith(error);
    expect(print.mock.calls.length).toBeGreaterThan(5);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a motion stopped by another one in the same frame does not move any more', async () => {
    const key = {};
    const step = vi.fn(() => true);
    move({}, () => { stop(key); return false; });
    move(key, step);
    await vi.advanceTimersByTimeAsync(50);
    expect(step).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

test('a pause lasts as long as it was asked to', async () => {
  const done = vi.fn();
  void pause(580).then(done);
  await vi.advanceTimersByTimeAsync(579);
  expect(done).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(done).toHaveBeenCalledOnce();
});

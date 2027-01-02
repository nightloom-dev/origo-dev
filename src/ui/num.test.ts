// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cut } from './cut';
import { Big, type Show } from './num';

let reduced = false;
let all: Big[] = [];

beforeEach(() => {
  reduced = false;
  all = [];
  vi.useFakeTimers();
  // jsdom has no media queries.
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
});

afterEach(() => {
  for (const one of all) one.leave();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const big = () => {
  const one = new Big();
  all.push(one);
  one.fit(32, 1376, 252);
  return one;
};
/** A number that has come to its end. */
const stand = async (text: string, how: Show = {}) => {
  const one = big();
  void one.show(cut(text), { ...how, ms: 0 });
  await wait(1000);
  return one;
};
const drawn = (one: Big, selector: string) => one.el.querySelector(selector)?.getAttribute('d') ?? '';
/** [what the server said, what this device found, what fell in front of the captions] */
const plates = (one: Big) => [drawn(one, 'g .olive'), drawn(one, '.blue'), drawn(one, 'svg > .olive')] as const;
/** The left and the right end of a plate. */
const ends = (d: string) => {
  const xs = [...d.matchAll(/[ML]([-\d.]+) /g)].map((m) => Number(m[1]));
  return [Math.min(...xs), Math.max(...xs)] as const;
};
/** The path of the first digit, which two numbers of the same length share: digits are drawn from the right. */
const shared = (a: string, b: string) => {
  let n = 0;
  while (n < a.length && a.at(-1 - n) === b.at(-1 - n)) n++;
  const tail = a.slice(a.length - n);
  return tail.slice(tail.indexOf('M'));
};

describe('another number', () => {
  test('a digit that both numbers have does not move', async () => {
    const one = await stand('12');
    const first = shared(plates(one)[0], plates(await stand('19'))[0]);
    expect(ends(first)[0]).toBeCloseTo(32, 0);
    void one.show(cut('19'));
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      await wait(16);
      expect(plates(one)[0].endsWith(first)).toBe(true);
      seen.add(plates(one)[0]);
    }
    expect(seen.size).toBeGreaterThan(5);                  // the other one did
  });

  // The old digit is only in the ink of the device and the new one only in the ink of the server, so each has its plate.
  test.each([['right', 1], ['left', -1]] as const)('a new digit comes from the %s', async (_, side) => {
    const one = await stand('7', { mine: true });
    const [left, right] = ends(plates(one)[1]);
    one.side = side;
    void one.show(cut('5'));
    await wait(100);
    const [fresh, old] = [ends(plates(one)[0]), ends(plates(one)[1])];
    if (side > 0) {
      expect(fresh[0]).toBeGreaterThan(old[1]);
      expect(fresh[1]).toBeCloseTo(right, 0);
    } else {
      expect(fresh[1]).toBeLessThan(old[0]);
      expect(fresh[0]).toBeCloseTo(left, 0);
    }
    expect(one.side).toBe(1);                              // the side is said for one number only
  });

  test.each([['12', '19'], ['12', '123 456'], ['123 456', '12']])('%s, then %s: one digit in its full cell is left', async (from, to) => {
    const one = await stand(from);
    const done = one.show(cut(to));
    await wait(1000);
    await expect(done).resolves.toBe(true);
    expect(plates(one)).toEqual(plates(await stand(to)));
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a number that was interrupted leaves no digit behind', async () => {
    const one = await stand('12');
    const first = one.show(cut('345'));
    await wait(90);
    one.side = -1;
    const second = one.show(cut('67'));
    await wait(90);
    const third = one.show(cut('19'));
    await wait(1000);
    expect(await Promise.all([first, second, third])).toEqual([false, false, true]);
    expect(plates(one)).toEqual(plates(await stand('19')));
  });

  test('no cells: the number goes, nothing comes, and the next one finds an empty place', async () => {
    const one = await stand('12');
    const [left, right] = ends(plates(one)[0]);
    void one.show([]);
    await wait(100);
    const between = ends(plates(one)[0]);
    expect(between[0]).toBeCloseTo(left, 0);               // the cells stay, the digits in them get narrower
    expect(between[1]).toBeLessThan(right - 20);
    await wait(1000);
    expect(plates(one)).toEqual(['', '', '']);
    void one.show(cut('19'));
    await wait(1000);
    expect(plates(one)).toEqual(plates(await stand('19')));
  });

  test('does not take over the black of the old one', async () => {
    const one = await stand('12', { proven: true });
    void one.show(cut('89'));
    await wait(1000);
    expect(plates(one)[1]).toBe('');
  });

  test('with reduced motion it is there at once', async () => {
    const whole = plates(await stand('19', { proven: true }));
    const one = await stand('12', { proven: true });
    reduced = true;
    void one.show(cut('19'), { proven: true });
    expect(plates(one)).toEqual(whole);
  });

  test('takes the place of a false one: what fell fades where it lies, and the found digit is pressed out', async () => {
    const one = await stand('1');
    void one.lie('17', '12');
    await wait(3000);
    void one.show(cut('15'), { proven: true });
    await wait(1000);
    expect(plates(one)).toEqual(plates(await stand('15', { proven: true })));
  });
});

describe('the number of the screen before', () => {
  test('goes on in the same cells from where it stood', async () => {
    const old = await stand('12');
    void old.show(cut('19'));
    await wait(90);
    const between = plates(old);
    const next = new Big();
    all.push(next);
    next.take(old);
    next.fit(32, 1376, 252);
    expect(plates(next)).toEqual(between);

    const first = shared(plates(await stand('12'))[0], plates(await stand('19'))[0]);
    void next.show(cut('15'));
    await wait(60);
    expect(plates(next)[0].endsWith(first)).toBe(true);
    await wait(1000);
    expect(plates(next)).toEqual(plates(await stand('15')));
  });

  test('stops in the old place and leaves nothing there', async () => {
    const old = await stand('12');
    const done = old.show(cut('19'), { proven: true });
    await wait(90);
    big().take(old);
    await expect(done).resolves.toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    old.fit(32, 1376, 252);
    expect(plates(old)).toEqual(['', '', '']);
  });

  test('brings its plates together and leaves what fell behind', async () => {
    const old = await stand('1');
    void old.lie('17', '12');
    await wait(3000);
    void old.rest(true);
    await wait(1000);
    const next = big();
    next.take(old);
    void next.show(cut('12'), { mine: true });
    await wait(1000);
    expect(plates(next)).toEqual(plates(await stand('12', { mine: true })));
  });
});

test('a number that changes, soaks and comes apart is printed once in a frame', async () => {
  const one = await stand('12');
  const print = vi.spyOn(one, 'print');
  void one.show(cut('19'), { proven: true });
  void one.rest(true);
  for (let i = 0; i < 70; i++) {
    print.mockClear();
    vi.advanceTimersToNextFrame();
    await wait(0);
    if (i < 15) expect(print).toHaveBeenCalledTimes(1);    // all three are still on their way
    else expect(print.mock.calls.length).toBeLessThanOrEqual(1);
  }
  expect(vi.getTimerCount()).toBe(0);
});

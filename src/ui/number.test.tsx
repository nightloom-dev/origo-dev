// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { StrictMode, createRef } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { BigNumber, type NumberHandle, SmallNumber, shares } from '.';
import { stubResizeObserver, watching } from './testing';

let reduced = false;
let size = { w: 1440, h: 252 };

beforeEach(() => {
  reduced = false;
  size = { w: 1440, h: 252 };
  vi.useFakeTimers();
  // jsdom has no media queries, no layout and nothing that watches it.
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  stubResizeObserver();
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => size.w);
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(() => size.h);
  document.documentElement.style.setProperty('--m', '32px');
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const drawn = (selector: string) => document.querySelector(selector)?.getAttribute('d') ?? '';
/** [what the server said, what this device found, what fell in front of the captions] */
const plates = () => [drawn('g .olive'), drawn('.blue'), drawn('svg > .olive')] as const;
/** The left and the right end of a plate. */
const ends = (d: string) => {
  const xs = [...d.matchAll(/[ML]([-\d.]+) /g)].map((m) => Number(m[1]));
  return [Math.min(...xs), Math.max(...xs)] as const;
};
const digits = (d: string) => d.split('Z').length;

describe('whose word a number is', () => {
  test('only the word of a server: olive and nothing else', async () => {
    render(<BigNumber number="126 750" />);
    await wait(2000);
    const [olive, blue] = plates();
    expect(olive).not.toBe('');
    expect(blue).toBe('');
  });

  test('proven: both plates are the same, so together they are black', async () => {
    render(<BigNumber number="126 750" proven />);
    await wait(2000);
    const [olive, blue] = plates();
    expect(olive).not.toBe('');
    expect(blue).toBe(olive);
  });

  test.each([0.3, 0.95, 1, 7])('a checked share of %d without proven never covers the olive', async (share) => {
    render(<BigNumber number="126 750" share={share} />);
    for (let i = 0; i < 40; i++) {
      await wait(50);
      expect(plates()[1]).not.toBe(plates()[0]);
    }
    expect(plates()[1]).not.toBe('');
  });

  test('a share that cannot be counted is no share', async () => {
    render(<BigNumber number="126 750" share={NaN} />);
    await wait(2000);
    expect(plates()[1]).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  test('turns black when it is proven and loses the black when it is not any more', async () => {
    const { rerender } = render(<BigNumber number="126 750" />);
    await wait(1000);
    rerender(<BigNumber number="126 750" proven />);
    await wait(50);
    expect(plates()[1]).not.toBe('');
    expect(plates()[1]).not.toBe(plates()[0]);
    await wait(2000);
    expect(plates()[1]).toBe(plates()[0]);
    rerender(<BigNumber number="126 750" />);
    await wait(2000);
    expect(plates()[1]).toBe('');
  });

  test('another number does not inherit the black, unless it is told to keep it', async () => {
    const { rerender } = render(<BigNumber number="126 750" proven />);
    await wait(1000);
    rerender(<BigNumber number="126 751" keep />);
    await wait(2000);
    expect(plates()[1]).not.toBe('');
    expect(plates()[0].endsWith(plates()[1])).toBe(true);  // all but the last digit
    rerender(<BigNumber number="126 752" />);
    await wait(2000);
    expect(plates()[1]).toBe('');
  });

  test('a number that no server has said is only ultramarine', async () => {
    const { rerender } = render(<BigNumber number="42" mine />);
    await wait(1000);
    expect(plates()[0]).toBe('');
    expect(plates()[1]).not.toBe('');
    rerender(<BigNumber number="42" />);
    await wait(2000);
    expect(plates()[0]).not.toBe('');
    expect(plates()[1]).toBe('');
  });
});

describe('a false number', () => {
  test('the false digit falls, the true one stands there in the ink of the device', async () => {
    const onFall = vi.fn();
    render(<BigNumber number="17" truth="12" onFall={onFall} />);
    await wait(100);
    expect(onFall).not.toHaveBeenCalled();
    expect(plates()[1]).toBe('');
    await wait(3000);
    expect(onFall).toHaveBeenCalledTimes(1);
    const [olive, blue] = plates();
    expect(blue).not.toBe(olive);
    const low = (d: string) => Math.max(...[...d.matchAll(/[ML][-\d.]+ ([-\d.]+)/g)].map((m) => Number(m[1])));
    expect(low(olive)).toBeGreaterThan(size.h);
    expect(low(blue)).toBeLessThanOrEqual(size.h);
  });

  test('the first digit falls in front of the captions only where there is room', async () => {
    const { rerender } = render(<BigNumber number="71" truth="" free />);
    await wait(3000);
    expect(digits(plates()[2])).toBeGreaterThan(1);
    rerender(<BigNumber number="71" truth="" />);
    expect(plates()[2]).toBe('');
  });

  test('another number in the middle of a lie takes its place and can be proven', async () => {
    const onFall = vi.fn();
    const { rerender } = render(<BigNumber number="17" truth="12" onFall={onFall} />);
    await wait(330);
    rerender(<BigNumber number="17" proven />);
    await wait(3000);
    expect(onFall).not.toHaveBeenCalled();
    expect(plates()[1]).toBe(plates()[0]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('life on the page', () => {
  test('a new value moves inside the same node', async () => {
    const { container, rerender } = render(<BigNumber number="126 750" />);
    await wait(1000);
    const svg = container.querySelector('svg');
    const before = plates()[0];
    rerender(<BigNumber number="88 000" />);
    await wait(140);
    const between = plates()[0];
    await wait(1000);
    expect(new Set([before, between, plates()[0]]).size).toBe(3);
    expect(container.querySelector('svg')).toBe(svg);
    expect(container.querySelectorAll('svg')).toHaveLength(1);
  });

  test.each([
    ['soaking', <BigNumber key="" number="126 750" share={0.5} />],
    ['coming apart', <BigNumber key="" number="126 750" proven apart />],
    ['falling', <BigNumber key="" number="17" truth="12" />],
  ])('nothing runs on after it left while %s', async (_, element) => {
    const { rerender, unmount } = render(<StrictMode>{element}</StrictMode>);
    await wait(40);
    rerender(<StrictMode><BigNumber number="99" truth="98" apart /></StrictMode>);
    await wait(330);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    expect(watching.size).toBe(1);
    unmount();
    await wait(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(watching.size).toBe(0);
    expect(document.querySelector('svg')).toBeNull();
  });

  test('strict mode mounts twice and still shows one number that comes to its end', async () => {
    const onFall = vi.fn();
    render(<StrictMode><BigNumber number="17" truth="12" onFall={onFall} /></StrictMode>);
    await wait(3000);
    expect(document.querySelectorAll('svg')).toHaveLength(1);
    expect(onFall).toHaveBeenCalledTimes(1);
  });

  test('goes from margin to margin and follows its box', async () => {
    render(<BigNumber number="126 750" />);
    const close = (d: string, [from, to]: [number, number]) => {
      expect(ends(d)[0]).toBeCloseTo(from, 0);
      expect(ends(d)[1]).toBeCloseTo(to, 0);
    };
    close(plates()[0], [32, 1408]);
    size = { w: 1000, h: 180 };
    for (const changed of watching) changed();
    close(plates()[0], [32, 968]);
  });

  test('with reduced motion the last frame is there at once', async () => {
    reduced = true;
    const { rerender } = render(<BigNumber number="126 750" />);
    await wait(20);
    rerender(<BigNumber number="88 000" proven />);
    await wait(20);
    const now = plates();
    expect(now[1]).toBe(now[0]);
    await wait(2000);
    expect(plates()).toEqual(now);
  });
});

// The first number is there at once, but its promise is answered only after the second one has come.
describe.each([['', false], [' with reduced motion', true]])('a second number in the same tick%s', (_, calm) => {
  test.each([['12', '123 456'], ['123 456', '12']])('%s, then %s: only the second one stays, with all its digits', async (first, second) => {
    reduced = calm;
    const alone = render(<BigNumber number={second} proven />);
    await wait(1000);
    const whole = plates();
    alone.unmount();

    const { rerender } = render(<BigNumber number={first} />);
    rerender(<BigNumber number={second} proven />);
    await wait(1000);
    expect(plates()).toEqual(whole);
    expect(vi.getTimerCount()).toBe(0);
  });
});

test('the plates come apart and follow a finger', async () => {
  const ref = createRef<NumberHandle>();
  const { rerender } = render(<BigNumber number="126 750" proven ref={ref} />);
  await wait(1000);
  const gap = () => ends(plates()[1])[1] - ends(plates()[0])[1];
  expect(gap()).toBe(0);
  rerender(<BigNumber number="126 750" proven apart ref={ref} />);
  await wait(1000);
  expect(gap()).toBeCloseTo(ref.current!.most, 0);
  act(() => ref.current!.pull(-5));
  expect(gap()).toBeCloseTo(-ref.current!.most, 0);
  rerender(<BigNumber number="126 750" proven ref={ref} />);
  await wait(1000);
  expect(gap()).toBe(0);
});

describe('a screen reader', () => {
  const spoken = (root: HTMLElement) => {
    const copy = root.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('[aria-hidden=true]').forEach((el) => el.remove());
    return copy.textContent;
  };

  test('reads a number once', async () => {
    const { container, rerender } = render(<BigNumber number="126 750" />);
    expect(spoken(container)).toBe('126 750');
    rerender(<BigNumber number="88 000" />);
    await wait(100);
    expect(spoken(container)).toBe('88 000');
    rerender(<SmallNumber number="812 000" />);
    expect(spoken(container)).toBe('812 000');
  });

  test('reads the words for several numbers in one line', () => {
    const { container } = render(<BigNumber number={shares([{ text: '15', share: 1 }, { text: '42', share: 1 }], .06)} label="15 or 42" />);
    expect(spoken(container)).toBe('15 or 42');
    expect(plates()[0]).not.toBe('');
  });
});

test.each(['1.5', '1,5', '-3', '15 NOID'])('%s is not a whole number and is never drawn as one', (number) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(() => render(<BigNumber number={number} />)).toThrow(RangeError);
  expect(() => render(<BigNumber number="1" truth={number} />)).toThrow(RangeError);
  expect(() => render(<SmallNumber number={number} />)).toThrow(RangeError);
  expect(() => shares([{ text: number, share: 1 }], .06)).toThrow(RangeError);
});

describe('a small number', () => {
  test('says whose word it is and takes new digits into the same node', () => {
    const { container, rerender } = render(<SmallNumber number="812 000" />);
    const svg = container.querySelector('svg');
    expect(screen.getByText('812 000').parentElement?.dataset.ink).toBe('server');
    expect(svg?.getAttribute('height')).toBe('20');
    const before = drawn('.small path');
    rerender(<SmallNumber number="99" ink="proven" height={30} />);
    expect(screen.getByText('99').parentElement?.dataset.ink).toBe('proven');
    expect(container.querySelector('svg')).toBe(svg);
    expect(svg?.getAttribute('height')).toBe('30');
    expect(drawn('.small path')).not.toBe(before);
  });

  test('leaves its outline behind when it goes up, and takes its ink back', async () => {
    const { rerender, unmount } = render(<SmallNumber number="812 000" />);
    const full = drawn('.small path');
    rerender(<SmallNumber number="812 000" up />);
    rerender(<SmallNumber number="812 000" />);            // before the first frame
    await wait(500);
    expect(drawn('.small path')).toBe(full);
    rerender(<SmallNumber number="812 000" up />);
    await wait(500);
    const outline = drawn('.small path');
    expect(outline).not.toBe(full);
    rerender(<SmallNumber number="812 000" />);
    await wait(50);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    render(<SmallNumber number="812 000" up />);
    expect(drawn('.small path')).toBe(outline);
  });
});

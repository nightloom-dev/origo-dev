// @vitest-environment jsdom
import { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Passage, Sheet, type SheetProps } from '.';
import { stubResizeObserver, tidy, watching } from './testing';

const root = document.documentElement;
let reduced = false;
/** Where the place of the number is on the page, on each screen. */
let places: Record<string, number> = {};

// jsdom has no layout. This much of one is enough: a place for the number, its height from the style, and what is under it.
function boxOf(this: Element): DOMRect {
  const up = this.closest<HTMLElement>('.hold, .leaving');
  const shift = parseFloat(up?.style.translate.split(' ')[1] ?? '') || 0;
  const height = parseFloat(this.closest<HTMLElement>('.face, .leaving')?.style.height ?? '') || 0;
  const top = this.matches('.facts') ? 1000 : this.closest('.leaving') ? parseFloat(up!.style.top) : places[this.closest('.sheet')?.querySelector('.said')?.textContent?.[0] ?? '']! + shift;
  return { top, height, bottom: this.matches('.facts') ? 1060 : top + height } as DOMRect;
}

beforeEach(() => {
  reduced = false;
  places = { A: 300, B: 500, C: 300, N: 300 };
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  vi.stubGlobal('innerHeight', 1000);
  vi.stubGlobal('innerWidth', 1440);
  stubResizeObserver();
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1440);
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) { return Math.round(boxOf.call(this).height); });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(boxOf);
  root.style.setProperty('--m', '32px');
});

afterEach(tidy);

const wait = (ms = 3000) => act(() => vi.advanceTimersByTimeAsync(ms));
const drawn = (selector: string) => document.querySelector(`.sheet ${selector}`)?.getAttribute('d') ?? '';
const plates = () => [drawn('g .olive'), drawn('.blue')];
const black = () => drawn('g .olive') !== '' && drawn('g .olive') === drawn('.blue');
const numbers = () => document.querySelectorAll('.face svg, .leaving svg').length;
const number = () => document.querySelector('.face svg, .leaving svg')!.getBoundingClientRect();
const shift = () => document.querySelector<HTMLElement>('.hold')!.style.translate;

type Screen = Partial<SheetProps> & { at: string; side?: 1 | -1 };
let turn = 0;
const page = ({ at, side, ...more }: Screen) => (
  <StrictMode>
    <Passage turn={turn} side={side}>
      <Sheet key={turn} said={`${at} said.`} found={`${at} found.`} facts={[{ name: 'A', text: at, ink: 'server' }]} {...more} />
    </Passage>
  </StrictMode>
);
function open(first: Screen) {
  const { rerender, unmount } = render(page(first));
  return { unmount, go: (next: Screen) => { turn++; rerender(page(next)); }, same: (next: Screen) => rerender(page(next)) };
}
/** What a screen looks like when it is there from the beginning. */
async function alone(one: Screen) {
  const { unmount } = open(one);
  await wait();
  const is = plates();
  unmount();
  return is;
}

const A = { at: 'A', big: { number: '126 750' } };
const B = { at: 'B', big: { number: '98 304' }, tall: .36 };
const NONE = { at: 'None', big: undefined };

describe('the number goes on', () => {
  test('it starts with the place, the height and the digits of the old screen and ends with its own', async () => {
    const end = await alone(B);
    const { go } = open(A);
    await wait();
    const before = plates(), from = number();
    expect(from).toMatchObject({ top: 300, height: 280 });
    go({ ...B, side: 1 });
    expect(plates()).toEqual(before);
    expect(number()).toMatchObject({ top: 300, height: 280 });
    await wait(140);
    expect(number().top).toBeGreaterThan(300);
    expect(number().top).toBeLessThan(500);
    expect(plates()).not.toEqual(before);
    await wait();
    expect(number()).toMatchObject({ top: 500, height: 360 });
    expect(shift()).toBe('');
    expect(plates()).toEqual(end);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('it finds its place also when the page is scrolled on the way', async () => {
    const { go } = open(A);
    await wait();
    go({ ...B, side: 1 });
    places.B = 700;                                           // the shell has scrolled to the top
    fireEvent.scroll(window);
    expect(number().top).toBe(300);
    await wait();
    expect(number().top).toBe(700);
  });

  test('the new digits come from the side where the new screen lies', async () => {
    const left = (d: string) => Math.min(...[...d.matchAll(/[ML]([-\d.]+) /g)].map((m) => Number(m[1])));
    const device = { at: 'C', big: { number: '8', proven: true } };
    const seen = [];
    for (const side of [1, -1] as const) {
      const { go, unmount } = open({ at: 'A', big: { number: '3' } });
      await wait();
      go({ ...device, side });
      await wait(100);
      seen.push(left(drawn('.blue')));
      unmount();
    }
    expect(seen[0]).toBeGreaterThan(seen[1]! + 100);
  });

  test('after a screen without a number the new one comes with a movement', async () => {
    const end = await alone(B);
    const { go } = open(NONE);
    await wait();
    go({ ...B, side: 1 });
    await wait(140);
    expect(plates()).not.toEqual(end);
    expect(number().top).toBe(500);
    await wait();
    expect(plates()).toEqual(end);
  });

  test('a new turn without a side, and the first screen of all, are there at once', async () => {
    const end = await alone(B);
    const { go } = open({ ...A, side: 1 });
    const first = plates();
    await wait();
    expect(plates()).toEqual(first);
    go(B);
    expect(plates()).toEqual(end);
    expect(document.querySelector('.fresh')).toBeNull();
  });

  test('a number that went away on its own does not come back on the next screen', async () => {
    const { go, same } = open(A);
    await wait();
    same(NONE);
    await wait();
    go({ ...NONE, side: 1 });
    expect(numbers()).toBe(0);
  });
});

test('a screen without a number lets the old one go, then its line appears and the layer is gone', async () => {
  const { go } = open(A);
  await wait();
  const before = plates();
  go({ ...NONE, side: 1 });
  expect(plates()).toEqual(before);
  expect(number()).toMatchObject({ top: 300, height: 280 });
  expect(document.querySelector('.facts')!.className).toBe('facts fresh late');
  await wait(120);
  expect(numbers()).toBe(1);
  await wait(100);
  expect(document.querySelector('.leaving')).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});

test('the sentences of the new screen get heavier', async () => {
  const { go } = open(A);
  await wait();
  go({ ...B, side: 1 });
  const words = [...document.querySelectorAll('.statement')];
  expect(words.map((p) => p.classList.contains('fresh'))).toEqual([true, true]);
  // jsdom has no AnimationEvent, and then React listens to the old name.
  for (const p of words) fireEvent(p, new Event('webkitAnimationEnd', { bubbles: true }));
  expect(document.querySelector('.fresh')).toBeNull();
});

test.each([B, NONE])('with reduced motion everything is there at once: $at', async (next) => {
  const end = await alone(next);
  const { go } = open(A);
  await wait();
  reduced = true;
  go({ ...next, side: 1 });
  expect(plates()).toEqual(end);
  expect(document.querySelector('.leaving, .fresh, .late')).toBeNull();
  if (next.big) expect([number().top, shift()]).toEqual([500, '']);
  await wait(20);
  expect(vi.getTimerCount()).toBe(0);
});

describe('one way after another', () => {
  test.each([[B, A], [NONE, A], [B, NONE], [NONE, NONE]])('there is one number, and it goes on from where it is: %#', async (second, third) => {
    const end = await alone(third);
    const { go, unmount } = open(A);
    await wait();
    const listening = watching.size;
    go({ ...second, side: 1 });
    await wait(80);
    const before = plates(), { top, height } = number();
    go({ ...third, side: -1 });
    expect(numbers()).toBe(1);
    expect(plates()).toEqual(before);
    expect(number().top).toBeCloseTo(top, 0);
    expect(number().height).toBeCloseTo(height, 0);
    await wait();
    expect(numbers()).toBe(third.big ? 1 : 0);
    expect(document.querySelector('.leaving')).toBeNull();
    expect(plates()).toEqual(end);
    expect(watching.size).toBe(third.big ? listening : 0);
    go({ ...second, side: 1 });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(document.body.textContent).toBe('');
  });

  test('no listener stays', async () => {
    let open_ = 0;
    const { addEventListener: add, removeEventListener: remove } = window;
    vi.spyOn(window, 'addEventListener').mockImplementation((...a: Parameters<typeof add>) => { open_++; add.apply(window, a); });
    vi.spyOn(window, 'removeEventListener').mockImplementation((...a: Parameters<typeof remove>) => { open_--; remove.apply(window, a); });
    const { go } = open(A);
    await wait();
    const before = open_;
    for (const next of [B, NONE, B, A]) { go({ ...next, side: 1 }); await wait(40); }
    await wait();
    expect(open_).toBe(before);
  });
});

test.each([false, true])('a proven number gives no black to one that is not proven (keep: %s)', async (keep) => {
  const { go } = open({ ...A, big: { number: '126 750', proven: true } });
  await wait();
  expect(black()).toBe(true);
  go({ ...A, at: 'B', side: 1, big: { number: '126 750', keep } });
  await wait(60);
  for (let i = 0; i < 20; i++) {
    expect(black()).toBe(false);
    await wait(50);
  }
  expect(drawn('.blue')).toBe('');
});

test('a proven number is black after one that was not', async () => {
  const { go } = open(A);
  await wait();
  go({ ...B, side: 1, big: { number: '98 304', proven: true } });
  await wait();
  expect(black()).toBe(true);
});

describe('a row is chosen', () => {
  const left = (d: string) => Math.min(...[...d.matchAll(/[ML]([-\d.]+) /g)].map((m) => Number(m[1])));
  /** Where the new digit begins, a moment after the choice. */
  async function choose(from: string, to: string, order?: string[]) {
    const rows = ['one', 'two', 'three'].map((id) => ({ id, name: id }));
    const at = (chosen: string) => <Sheet said="A." found="B." big={{ number: chosen === from ? '3' : '8', mine: chosen !== from }} chosen={chosen} order={order} groups={[{ rows }]} choose={(id) => rerender(at(id))} />;
    const { rerender, unmount } = render(at(from));
    await wait();
    fireEvent.click(screen.getByRole('button', { name: to }));
    await wait(100);
    const x = left(drawn('.blue'));
    unmount();
    return x;
  }

  test('a lower one comes from the right, a higher one from the left', async () => {
    const [lower, higher] = [await choose('one', 'two'), await choose('two', 'one')];
    expect(lower).toBeGreaterThan(higher + 100);
    expect(await choose('one', 'three')).toBeGreaterThan(higher + 100);
  });

  test('the screen can name another order', async () => {
    const order = ['two', 'one'];
    expect(await choose('two', 'one', order)).toBeGreaterThan(await choose('one', 'two', order) + 100);
  });
});

// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { startLanding } from '../../src/modules/landing';
import { LENGTH } from '../../src/modules/landing/film';
import { Take } from '../../src/modules/landing/take';
import { browser, scroller } from './stage';

const html = readFileSync('index.html', 'utf8');
const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const wait = (ms: number) => vi.advanceTimersByTime(ms);
/** The screen that stands there, or nothing while a scene is running. */
const scene = () => [...$('.stage').classList].find((name) => /^at-\d$/.test(name)) ?? 'on its way';
const dry = (selector: string) => $(selector).classList.contains('dry');
const SCENE = Math.max(...LENGTH) + 200, READ = 2000;      // enough for any scene to end, and for its screen to be read
const SCREEN = 500, END = 7.5 * SCREEN;                    // where the last screen waits

let stop = () => {};
let page: ReturnType<typeof scroller>;
function start({ at = 0, ...options }: Parameters<typeof browser>[0] & { at?: number } = {}) {
  browser(options);
  page = scroller(at);
  stop = startLanding(document);
  wait(3000);
}
/** One notch of a wheel: the browser tells about it and scrolls. */
function wheel(dy: number) {
  const event = new WheelEvent('wheel', { deltaY: dy });
  Object.defineProperty(event, 'timeStamp', { value: performance.now() });
  dispatchEvent(event);
  page.by(dy);
}
function touch(type: string, y?: number) {
  const event = new Event(type);
  Object.assign(event, { touches: y === undefined ? [] : [{ clientX: 100, clientY: y }] });
  dispatchEvent(event);
}
function swipe(dy: number) {
  touch('touchstart', 300);
  for (let i = 1; i <= 5; i++) { touch('touchmove', 300 - dy * i / 5); page.by(dy / 5); }
  touch('touchend');
}
function key(name: string, dy = 0) {
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  if (dy) page.by(dy);
}
function tab(to: HTMLElement) {
  key('Tab');
  to.focus({ preventScroll: true });
}

beforeEach(() => {
  history.replaceState(null, '', '/');
  document.documentElement.innerHTML = new DOMParser().parseFromString(html, 'text/html').documentElement.innerHTML;
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('one gesture is one scene', () => {
  const hands: [string, (way: number) => void][] = [
    ['a wheel', (way) => wheel(120 * way)],
    ['a finger', (way) => swipe(200 * way)],
    ['the keys', (way) => key(way > 0 ? 'PageDown' : 'PageUp', 450 * way)],
  ];
  test.each(hands)('%s leads down and up through the same screens', (_, push) => {
    start();
    const down = [scene()], up: string[] = [], places = [page.y()];
    for (let i = 0; i < 6; i++) { push(1); wait(SCENE + READ); down.push(scene()); places.push(page.y()); }
    expect(down).toEqual(['at-0', 'at-1', 'at-2', 'at-3', 'at-4', 'at-5', 'at-6']);
    expect(places).toEqual([0, 500, 1000, 1500, 2000, 2500, END]);
    up.push(scene());
    for (let i = 0; i < 6; i++) { push(-1); wait(SCENE + READ); up.push(scene()); expect(page.y()).toBe(places[5 - i]); }
    expect(up).toEqual(down.toReversed());
  });

  test('the words on a screen are the same from both sides', () => {
    start();
    const words = () => [...document.querySelectorAll('.stage .words')].map((el) => el.classList.contains('dry'));
    wheel(120);
    wait(SCENE + READ);
    const before = words();
    expect(dry('.hero .words')).toBe(true);
    expect(dry('.five h2')).toBe(false);
    wheel(120);
    wait(SCENE + READ);
    expect(words()).not.toEqual(before);
    wheel(-120);
    wait(SCENE + READ);
    expect(words()).toEqual(before);
  });

  test('a push in the middle of a scene does not take its screen away: it stands until a new one', () => {
    start();
    wheel(120);
    wait(400);
    expect(scene()).toBe('on its way');
    for (let i = 0; i < 3; i++) { wheel(120); wait(300); }
    wait(SCENE);
    expect(scene()).toBe('at-1');
    wait(60_000);
    expect(scene()).toBe('at-1');
    expect(page.y()).toBe(SCREEN);
    wheel(120);
    wait(SCENE);
    expect(scene()).toBe('at-2');
  });

  test('a push in the middle of a scene brings its end sooner', () => {
    const lasts = (pushes: number) => {
      start();
      const from = performance.now();
      wheel(120);
      for (let i = 0; i < pushes; i++) { wait(300); wheel(120); }
      while (scene() !== 'at-1') wait(20);
      stop();
      vi.restoreAllMocks();
      return performance.now() - from;
    };
    expect(lasts(3)).toBeLessThan(lasts(0) - 200);
  });

  test('a screen that has only just come is not taken away by a busy hand', () => {
    start();
    wheel(120);
    while (scene() !== 'at-1') wait(20);
    wheel(120);
    wait(SCENE);
    expect(scene()).toBe('at-1');
  });

  test('whoever turns back in the middle of a scene need not wait', () => {
    start();
    wheel(120);
    wait(500);
    expect(scene()).toBe('on its way');
    wheel(-120);
    wait(900);
    expect(scene()).toBe('at-0');
    expect(dry('.hero .words')).toBe(false);
  });

  test('whoever turns back at the end of a scene need not wait either', () => {
    start();
    wheel(120);
    wait(SCENE + READ);
    wheel(120);
    while (scene() !== 'at-2') wait(20);
    wait(300);                                             // the screen has not been read: a push down would do nothing
    wheel(-120);
    wait(50);
    expect(scene()).toBe('on its way');
    wait(SCENE);
    expect(scene()).toBe('at-1');
  });

  test('a zoom is no push', () => {
    start();
    dispatchEvent(new WheelEvent('wheel', { deltaY: 120, ctrlKey: true }));
    wait(SCENE);
    expect(scene()).toBe('at-0');
  });
});

describe('the sheet below', () => {
  test('a strong push does not fly past the last screen, the next one opens the sheet', () => {
    start();
    key('End');
    wait(SCENE + READ);
    expect([scene(), page.y()]).toEqual(['at-6', END]);
    wheel(120);
    wait(SCENE);
    expect(page.y()).toBe(END + 120);
    expect(scene()).toBe('at-6');
  });

  test('the links go to the sheet and back to the first screen', () => {
    start({ reduced: true });
    $('.down').click();
    wait(SCENE);
    expect(document.activeElement).toBe($('#sheet'));
    $('.up').click();
    wait(SCENE);
    expect([scene(), page.y()]).toEqual(['at-0', 0]);
  });
});

describe('the size of the screen', () => {
  test.each([1, 3, 6])('screen %i stays when the window changes', (n) => {
    start({ at: n < 6 ? n * SCREEN : END });
    expect(scene()).toBe(`at-${n}`);
    page.tall(800);
    wait(SCENE);
    expect([scene(), page.y()]).toEqual([`at-${n}`, n < 6 ? n * 800 : 7.5 * 800]);
    page.tall(300);
    wait(SCENE);
    expect([scene(), page.y()]).toEqual([`at-${n}`, n < 6 ? n * 300 : 7.5 * 300]);
  });

  test('a scene that is running comes to its own end', () => {
    start();
    wheel(120);
    wait(500);
    page.tall(800);
    wait(SCENE);
    expect([scene(), page.y()]).toEqual(['at-1', 800]);
  });

  test('whoever reads the sheet stays at the same line', () => {
    start({ at: END + 700 });
    page.tall(800);
    wait(SCENE);
    expect(page.y() - 8.5 * 800).toBe(END + 700 - 8.5 * SCREEN);
  });
});

describe('the keyboard', () => {
  test('Tab brings the screen of what has the focus, in order, down and up', () => {
    start();
    const links = [...document.querySelectorAll<HTMLElement>('.stage section:not(.hero) :is(a[href], button, input)')].filter((el) => !el.closest('[hidden]'));
    const sections = [...document.querySelectorAll('.stage section')], own = (el: Element) => `at-${sections.indexOf(el.closest('section')!)}`;
    expect(new Set(links.map(own)).size).toBeGreaterThan(3);
    for (const el of [...links, ...links.toReversed()]) {
      tab(el);
      wait(1200);
      expect(document.activeElement).toBe(el);
      expect(scene()).toBe(own(el));
    }
  });

  test('a fast Tab does not get stuck behind the scenes', () => {
    start();
    for (const s of ['.five a', '.forget a', '.one a', '.none a']) { tab($(s)); wait(60); }
    wait(1500);
    expect(scene()).toBe('at-6');
    expect(document.activeElement).toBe($('.none a'));
  });

  test('Tab pressed while a new screen takes its ink jumps again instead of playing the scenes', () => {
    start();
    for (const s of ['.five a', '.forget a', '.one a', '.none a']) { tab($(s)); wait(250); }
    wait(750);
    expect(scene()).toBe('at-6');
    expect(document.activeElement).toBe($('.none a'));
  });

  test('a jump that begins during another one does not flash: the ink only fades from where it was', () => {
    browser();
    const take = new Take(() => {});
    take.go(4);
    while (take.leap !== 'in') take.move(20, true);
    for (let i = 0; i < 10; i++) take.move(20, true);
    const ink = take.dye;
    expect(ink).toBeGreaterThan(0.1);
    expect(ink).toBeLessThan(0.9);
    take.go(5, true);
    take.move(20, true);
    expect(take.leap).toBe('out');
    expect(take.dye).toBeLessThanOrEqual(ink);
    expect(take.dye).toBeGreaterThan(ink * 0.8);
    while (take.moving) take.move(20, true);
    expect([take.here, take.dye]).toEqual([5, 1]);
  });

  test('End and Home jump over all screens', () => {
    start();
    key('End');
    wait(1200);
    expect(scene()).toBe('at-6');
    key('Home');
    wait(1200);
    expect([scene(), page.y()]).toEqual(['at-0', 0]);
  });
});

test('the browser comes back to an old place, and that screen just stands there', () => {
  browser();
  page = scroller();
  stop = startLanding(document);
  wait(100);
  page.to(3 * SCREEN);
  expect(scene()).toBe('at-3');
  expect(dry('.nodes')).toBe(false);
  expect(dry('.hero .words')).toBe(true);
});

test('the scrollbar leads to the screen where it was left', () => {
  start();
  page.to(4 * SCREEN);
  wait(1500);
  expect(scene()).toBe('at-4');
});

test('with reduced motion a scene is at its end at once', () => {
  start({ reduced: true });
  wheel(120);
  wait(40);
  expect(scene()).toBe('at-1');
});

test('a scene can be stopped: no frame and no timer is left', () => {
  start();
  key('End');
  wait(1000);
  expect(scene()).toBe('at-6');
  expect(vi.getTimerCount()).toBeGreaterThan(0);           // it waits to let the sheet in
  stop();
  expect(vi.getTimerCount()).toBe(0);
  const before = document.body.innerHTML;
  wheel(-120);
  key('Home');
  wait(SCENE);
  expect(document.body.innerHTML).toBe(before);
});

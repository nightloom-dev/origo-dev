// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { startLanding } from '../../src/modules/landing';
import { Slow } from '../../src/modules/landing/time';
import { browser, scroller } from './stage';

const html = readFileSync('index.html', 'utf8');
const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const cell = (i: number) => document.querySelectorAll<HTMLElement>('.hero [role=spinbutton]')[i]!;
const said = () => $('.said').textContent;
const field = () => document.querySelector<HTMLInputElement>('#number')!;
const is = (name: string) => $('.hero').classList.contains(name);
const wait = (ms: number) => vi.advanceTimersByTime(ms);

let stop = () => {};
let log: string[] = [];
function start(options?: Parameters<typeof browser>[0]) {
  log = browser(options);
  stop = startLanding(document);
}
/** Everything that stands on the canvas now. */
const shown = () => log.slice(log.lastIndexOf('fillStyle = #ffffff'));

const pointer = (type: string, target: EventTarget, x: number, y = 400, pointerType = 'mouse') =>
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType }));
const key = (name: string, target: EventTarget = document.body) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
function write(value: string) {
  field().value = value;
  field().dispatchEvent(new Event('input', { bubbles: true }));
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

describe('the opening', () => {
  test('first only the server speaks, then the device prints over it', () => {
    start();
    wait(800);
    expect(said()).toBe('700 215');
    expect($('.hero .device').classList.contains('blank')).toBe(true);
    expect(shown()).toContain('fillStyle = #7a7a00');
    expect(shown()).not.toContain('fillStyle = #2b2be0');
    wait(600);
    expect(shown()).toContain('fillStyle = #2b2be0');
    expect(is('landed')).toBe(false);
    wait(1000);
    expect(is('landed')).toBe(true);
    expect($('.hero .device').style.getPropertyValue('--ink')).toBe('1.000');
    expect($('.prompt').textContent).toBe('We faked the first digit. Your turn.');
    expect(vi.getTimerCount()).toBe(0);
  });

  test('with reduced motion it goes straight to the last frame', () => {
    start();
    wait(3000);
    const last = shown();
    stop();
    start({ reduced: true });
    wait(1000);
    expect(shown()).toEqual(last);
    expect(is('landed')).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a link brings the lie of somebody else', () => {
    history.replaceState(null, '', '/#123456');
    start();
    wait(3000);
    expect(said()).toBe('123 456');
    expect($('.prompt').textContent).toBe('Someone faked this number. Your turn.');
    history.replaceState(null, '', '/#654321');
    dispatchEvent(new Event('hashchange'));
    wait(3000);
    expect(said()).toBe('654 321');
  });
});

describe('changing digits', () => {
  test('a click makes the next digit, and the page says that it was caught', () => {
    start();
    wait(3000);
    cell(1).click();
    wait(1000);
    expect(said()).toBe('710 215');
    expect(cell(1).getAttribute('aria-valuenow')).toBe('1');
    expect($('.prompt').textContent).toBe('Nice try.');
    expect($('.news').textContent).toBe('The server says 710 215 NOID. Your device says 500 215 NOID.');
    expect(location.hash).toBe('#710215');
    expect(decodeURIComponent(document.querySelector<HTMLAnchorElement>('.share')!.href)).toContain('I faked 2 digits. All 2 show.');
  });

  test('a touch during the opening need not wait for its end', () => {
    start();
    wait(200);
    pointer('pointerdown', cell(0), 45, 400, 'touch');
    expect(is('landed')).toBe(true);
  });

  test('with reduced motion the new digit stands there on the next frame', () => {
    start({ reduced: true });
    wait(1000);
    cell(5).click();
    wait(20);
    expect(said()).toBe('700 216');
  });

  test('a finger pulls a digit sideways, and the end of the pull is no tap', () => {
    start({ coarse: true });
    wait(3000);
    pointer('pointerdown', cell(1), 145, 400, 'touch');
    pointer('pointermove', cell(1), 139, 400, 'touch');
    expect(is('pulling')).toBe(true);
    pointer('pointermove', cell(1), 139 - 3 * 78, 420, 'touch');
    pointer('pointerup', cell(1), 139 - 3 * 78, 420, 'touch');
    cell(1).click();
    wait(2000);
    expect(is('pulling')).toBe(false);
    expect(said()).toBe('730 215');
  });

  test('a mouse pulls up and down too, and a short pull counts', () => {
    start();
    wait(3000);
    pointer('pointerdown', cell(0), 45, 400);
    pointer('pointermove', cell(0), 45, 406);
    pointer('pointermove', cell(0), 45, 426);
    pointer('pointerup', cell(0), 45, 426);
    wait(2000);
    expect(said()).toBe('600 215');
  });

  test('the digit under the mouse grows and the others give way', () => {
    start();
    wait(3000);
    const before = shown();
    pointer('pointermove', cell(5), 545);
    wait(2000);
    expect(shown()).not.toEqual(before);
    pointer('pointerleave', $('.number'), 0);
    $('.number').dispatchEvent(new PointerEvent('pointerleave'));
    wait(3000);
    expect(shown()).toEqual(before);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('Tell the truth drops the lies', () => {
    start();
    wait(3000);
    $('.undo').click();
    wait(300);
    expect(said()).toBe('700 215');
    wait(1000);
    expect(said()).toBe('500 215');
    expect(is('lying')).toBe(false);
    expect($('.news').textContent).toBe('It has 500 215 NOID. Now both say the same.');
    expect(location.hash).toBe('');
  });
});

describe('the keyboard', () => {
  test('a number is written from its first digit, and the rest stays', () => {
    start();
    wait(3000);
    key('1');
    expect(document.activeElement).toBe(field());
    write('12');
    wait(300);
    expect(said()).toBe('120 215');
    expect($('.prompt').textContent).toBe('12');
    expect(is('busy')).toBe(true);
    write('123456');
    expect(field().value).toBe('123 456');
    wait(1000);
    expect(said()).toBe('123 456');
    expect(field().value).toBe('');
    expect($('.prompt').textContent).toBe('Nice try.');
  });

  test('a digit after a complete number begins a new one', () => {
    start();
    wait(3000);
    write('123456');
    wait(100);
    write('123 4569');
    wait(1000);
    expect(said()).toBe('923 456');
    expect(field().value).toBe('9');
  });

  test('arrows change a digit and walk between digits, a figure replaces it', () => {
    start();
    wait(3000);
    cell(0).focus();
    key('ArrowDown', cell(0));
    wait(1000);
    expect(said()).toBe('600 215');
    key('ArrowRight', cell(0));
    expect(document.activeElement).toBe(cell(1));
    key('9', cell(1));
    expect(document.activeElement).toBe(cell(2));
    wait(1000);
    expect(said()).toBe('690 215');
  });

  test('Escape tells the truth, but not from further down the page', () => {
    start();
    const page = scroller();
    wait(3000);
    page.to(500);
    wait(5000);
    expect($('.stage').classList.contains('at-1')).toBe(true);
    key('Escape');
    key('1');
    wait(2000);
    expect(said()).toBe('700 215');
    expect(document.activeElement).not.toBe(field());
    page.to(0);
    wait(5000);
    key('Escape');
    wait(2000);
    expect(said()).toBe('500 215');
  });
});

describe('stop', () => {
  test('every listener is removed', () => {
    const added = vi.spyOn(EventTarget.prototype, 'addEventListener'), own = vi.spyOn(window, 'addEventListener');
    start();
    const signals = [...added.mock.calls, ...own.mock.calls].map(([type, , options]) => ({ type, signal: (options as AddEventListenerOptions | undefined)?.signal }))
      .filter(({ type }) => type !== 'abort');
    expect(new Set(signals.map(({ type }) => type))).toEqual(new Set(['click', 'pointermove', 'pointerleave', 'pointerdown', 'mousedown',
      'pointerup', 'pointercancel', 'input', 'blur', 'keydown', 'resize', 'hashchange', 'focus', 'submit', 'offline', 'online',
      'scroll', 'wheel', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'focusin']));
    stop();
    for (const { type, signal } of signals) expect(signal?.aborted, type).toBe(true);
  });

  test('nothing moves and nothing answers any more', () => {
    start();
    wait(3000);
    write('123456');
    wait(20);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    stop();
    expect(vi.getTimerCount()).toBe(0);
    const before = document.body.innerHTML, printed = log.length;
    cell(2).click();
    $('.undo').click();
    key('5', cell(2));
    pointer('pointermove', cell(3), 345);
    dispatchEvent(new Event('resize'));
    write('9');
    wait(2000);
    expect(document.body.innerHTML).toBe(before);
    expect(log).toHaveLength(printed);
  });

  test('the opening can be stopped too', () => {
    start();
    wait(1200);
    stop();
    wait(3000);
    expect(is('landed')).toBe(false);
  });
});

test('a weight comes to its goal without going past it', () => {
  browser();
  const weight = new Slow(1, 170), way: number[] = [];
  weight.goal = 2;
  while (weight.move(16) && way.length < 200) way.push(weight.v);
  expect(weight.v).toBe(2);
  expect(way.length).toBeLessThan(200);
  expect(Math.max(...way)).toBeLessThanOrEqual(2);
  expect(way).toEqual([...way].sort((a, b) => a - b));
});

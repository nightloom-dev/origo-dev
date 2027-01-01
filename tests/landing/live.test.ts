// @vitest-environment jsdom
import { readFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { startLive } from '../../src/modules/landing/live';

const html = await readFile('index.html', 'utf8');
const ADDRESS = `o1${'q'.repeat(58)}`;
const KEY = 'c0'.repeat(32);
const PHRASE = 'abandon ability able about above absent absorb abstract absurd abuse access accident';

let stop: () => void;
const open = vi.fn<(url: string) => void>();
const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const text = (selector: string) => $(selector).textContent?.replace(/\s+/g, ' ').trim();
const type = (field: HTMLInputElement, value: string) => {
  field.focus();
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
};
const submit = (field: HTMLInputElement) => field.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  open.mockClear();
  stop = startLive(document, open);
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each([
  ['the field of the header', '#find', '.find [role=status]'],
  ['the big field', '#address', '.address [role=status]'],
])('%s', (_, selector, status) => {
  test.each([KEY, `0x${KEY}`, PHRASE])('erases a secret at once, and it goes nowhere: %s', (secret) => {
    const request = vi.fn();
    vi.stubGlobal('fetch', request);
    vi.stubGlobal('XMLHttpRequest', request);
    Object.defineProperty(navigator, 'sendBeacon', { value: request, configurable: true });
    const before = location.href;
    const field = $<HTMLInputElement>(selector);
    type(field, secret);
    expect(field.value).toBe('');
    expect(text(status)).toContain('That looks like a secret key. Origo never needs one, so it is cleared.');
    submit(field);
    expect(open).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    expect(location.href).toBe(before);
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state, document.cookie])).not.toContain(secret);
    expect(document.documentElement.outerHTML).not.toContain(secret);
  });

  test('erases a secret that was put there without typing when it is sent', () => {
    const field = $<HTMLInputElement>(selector);
    field.value = KEY;
    submit(field);
    expect(field.value).toBe('');
    expect(text(status)).toContain('That looks like a secret key.');
    expect(open).not.toHaveBeenCalled();
  });

  test('opens an address in the app', () => {
    const field = $<HTMLInputElement>(selector);
    type(field, ` ${ADDRESS}\n`);
    submit(field);
    expect(open.mock.calls).toEqual([[`/app/#find-${ADDRESS}`]]);
  });

  test('keeps any other text on the page and says why', () => {
    const field = $<HTMLInputElement>(selector);
    type(field, 'abandon ability able');
    submit(field);
    expect(open).not.toHaveBeenCalled();
    expect(text(status)).toContain('This is not an address.');
    type(field, ADDRESS);
    expect(text(status)).toBe('');
  });
});

test('the white copy of the header follows the field, and its question comes back after the answer', () => {
  const field = $<HTMLInputElement>('#find');
  type(field, ADDRESS);
  expect(text('.typed')).toBe(ADDRESS);
  expect($('.stage').classList.contains('writing')).toBe(true);
  type(field, KEY);
  expect(text('.typed')).toBe('');
  expect(text('.on-ink .asks')).toContain('secret key');
  field.blur();
  vi.advanceTimersByTime(4000);
  expect(text('.on-ink .asks')).toBe('Paste an address or receipt');
});

test.each(['not an address', KEY])('the question of the header comes back after an answer to a click on the button: %s', (value) => {
  const field = $<HTMLInputElement>('#find');
  field.focus();
  field.value = value;
  field.blur();
  vi.advanceTimersByTime(100);
  submit(field);
  vi.advanceTimersByTime(3999);
  expect($('form.find').classList.contains('answered')).toBe(true);
  vi.advanceTimersByTime(1);
  expect($('form.find').classList.contains('answered')).toBe(false);
  expect(text('.on-ink .asks')).toBe('Paste an address or receipt');
  expect(text('.find [role=status]')).toBe('');
});

test('without a network the example receipt is not called proven', () => {
  const before = text('.do');
  window.dispatchEvent(new Event('offline'));
  expect(text('.do')).toBe('No network. A receipt still holds.');
  expect(text('.try')).toContain('An example:');
  expect(text('.try')).not.toMatch(/proven|\d\s?ms/i);
  window.dispatchEvent(new Event('online'));
  expect(text('.do')).toBe(before);
});

test('the amount of a lock keeps its thousands apart and is never empty', () => {
  const field = $<HTMLInputElement>('#amount');
  type(field, '0012a345');
  expect(field.value).toBe('12\u00a0345');
  expect(field.nextElementSibling?.textContent).toBe('12\u00a0345');
  type(field, '');
  field.blur();
  expect(field.value).toBe('1');
});

test('the line of code is copied, and a click too many does not change the button', async () => {
  const writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  const button = $('[data-copy]');
  button.click();
  await vi.advanceTimersByTimeAsync(100);
  expect(button.textContent).toBe('Copied');
  button.click();
  await vi.advanceTimersByTimeAsync(2000);
  expect(writeText).toHaveBeenCalledWith('new VerifyingJsonRpcTransport(url)');
  expect(button.textContent).toBe('Copy the line');
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  button.click();
  await vi.advanceTimersByTimeAsync(100);
  expect(button.textContent).toBe('Select it and copy it by hand');
});

test('after the stop nothing answers', () => {
  stop();
  const field = $<HTMLInputElement>('#amount');
  type(field, '12345');
  expect(field.value).toBe('12345');
});

test('the stop leaves no timer behind', async () => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.resolve() }, configurable: true });
  const field = $<HTMLInputElement>('#find');
  type(field, KEY);
  field.blur();
  $('[data-copy]').click();
  await vi.advanceTimersByTimeAsync(100);
  expect(vi.getTimerCount()).toBe(2);
  stop();
  expect(vi.getTimerCount()).toBe(0);
});

// Every number a reader sees comes from somewhere, or stands in a scene that calls itself an example.
const SOURCES: Record<string, string> = {
  'in 21 minutes': 'the network keeps the bodies of 42 blocks, one in 30 seconds',
  'after 21 minutes': 'the same',
  '2 answers': 'a receipt has two verdicts: its form and its block',
  '1 address': 'a lock names one address that can take the coins back',
  '0 keys': 'no field of the site takes a key',
  'Lock 100': 'the reader types it',
  'SHA-256': 'the name of a hash',
  'v3 of': 'the next version of the network',
  'Apache-2.0': 'the license',
};

test('every number has a source or is called an example', () => {
  const without: string[] = [];
  for (const part of document.querySelectorAll('.stage > header, .stage section, .on-ink, .sheet > *')) {
    let words = part.textContent?.replace(/\s+/g, ' ') ?? '';
    if (/\bexample\b/i.test(words)) continue;
    for (const known of Object.keys(SOURCES)) words = words.replaceAll(known, '');
    words = words.replaceAll(/Parano1d|@parano1d/gi, '');
    if (/\d/.test(words)) without.push(words.trim());
  }
  expect(without).toEqual([]);
});

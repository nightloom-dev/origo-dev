// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { useSyncExternalStore } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { HIDDEN, createStore, type ScreenProps } from '.';
import type { Engine } from '../contracts';

const ADDRESS = `o1${'q'.repeat(58)}`;
const OTHER = `o1${'p'.repeat(58)}`;
const KEY = 'c0'.repeat(32);
const PHRASE = 'abandon ability able about above absent absorb abstract absurd abuse access accident';
const NUMBERED = PHRASE.split(' ').map((word, at) => `${at + 1}. ${word}`).join(' ');
const EMPTY = { watch: [], contracts: [], receipts: [] };
const FILE = Uint8Array.from({ length: 300 }, (_, at) => at % 256);

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** The only record this page keeps, by whatever name. */
const record = () => localStorage.key(0) ?? '';

test('starts with nothing of its own', () => {
  expect(createStore().lists()).toEqual(EMPTY);
  expect(localStorage).toHaveLength(0);
});

test('every list survives a reload, and one call erases them all', () => {
  const lists = {
    watch: [{ address: ADDRESS, note: 'Rent' }, { address: OTHER, note: '' }],
    contracts: [{ file: FILE, note: 'Ada' }],
    receipts: [{ file: FILE.slice(1), note: '' }],
  };
  const store = createStore();
  store.keep({ watch: lists.watch });
  store.keep({ contracts: lists.contracts, receipts: lists.receipts });
  expect(createStore().lists()).toEqual(lists);

  store.clear();
  expect(store.lists()).toEqual(EMPTY);
  expect(createStore().lists()).toEqual(EMPTY);
  expect(localStorage).toHaveLength(0);
});

test.each(['{"watch":[', 'null', '7', '[]', '{"watch":{},"contracts":"x","receipts":null}'])('a damaged record %s is empty lists', (damaged) => {
  createStore().keep({ watch: [{ address: ADDRESS, note: '' }] });
  localStorage.setItem(record(), damaged);
  expect(createStore().lists()).toEqual(EMPTY);
});

test('a damaged entry does not take the good ones with it', () => {
  createStore().keep({ watch: [{ address: ADDRESS, note: '' }] });
  const watch = [null, { address: 5 }, { address: 'o1short' }, { address: ADDRESS, note: 5 }];
  localStorage.setItem(record(), JSON.stringify({ watch, contracts: [{ file: '%' }, { file: 'AAEC', note: 'Ada' }] }));
  expect(createStore().lists()).toEqual({
    watch: [{ address: ADDRESS, note: '' }],
    contracts: [{ file: Uint8Array.of(0, 1, 2), note: 'Ada' }],
    receipts: [],
  });
});

test.each([KEY, PHRASE, `seed: ${PHRASE}`, NUMBERED])('a secret never gets into the store: %s', (secret) => {
  const store = createStore();
  // The encoder of jsdom answers with an array of another realm, which the store drops whatever is in it.
  const file = new Uint8Array(new TextEncoder().encode(secret));
  store.keep({
    watch: [{ address: secret, note: '' }, { address: ADDRESS, note: secret }],
    contracts: [{ file, note: '' }, { file: FILE, note: secret }],
    receipts: [{ file, note: '' }],
  });
  expect(store.lists()).toEqual({
    watch: [{ address: ADDRESS, note: '' }],
    contracts: [{ file: FILE, note: '' }],
    receipts: [],
  });
  const kept = localStorage.getItem(record());
  expect(kept).not.toContain(secret);
  expect(kept).not.toContain(btoa(secret));
});

test('the same address or file is kept once', () => {
  const store = createStore();
  store.keep({
    watch: [{ address: ADDRESS, note: 'first' }, { address: ADDRESS.toUpperCase(), note: 'second' }],
    receipts: [{ file: FILE, note: '' }, { file: FILE.slice(), note: '' }],
  });
  expect(store.lists().watch).toEqual([{ address: ADDRESS, note: 'first' }]);
  expect(store.lists().receipts).toHaveLength(1);
});

test('a full browser refuses the change and every list stays as it was', () => {
  const store = createStore();
  expect(store.keep({ watch: [{ address: ADDRESS, note: 'Rent' }] })).toBe('kept');
  const before = store.lists();
  const heard = vi.fn();
  store.subscribe(heard);
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });
  expect(store.keep({ contracts: [{ file: FILE, note: 'Ada' }] })).toBe('full');
  expect(store.lists()).toBe(before);
  expect(heard).not.toHaveBeenCalled();
  expect(createStore().lists()).toEqual(before);

  full.mockRestore();
  expect(store.keep({ contracts: [{ file: FILE, note: 'Ada' }] })).toBe('kept');
});

test.each(['contracts', 'receipts'] as const)('a file over 128 KiB is refused: %s', (list) => {
  const store = createStore();
  const largest = { file: new Uint8Array(128 * 1024).fill(200), note: '' };
  expect(store.keep({ [list]: [largest] })).toBe('kept');
  expect(createStore().lists()[list]).toEqual([largest]);

  const before = store.lists();
  expect(store.keep({ [list]: [{ file: new Uint8Array(128 * 1024 + 1), note: '' }], watch: [{ address: ADDRESS, note: '' }] })).toBe('too_large');
  expect(store.lists()).toBe(before);
  expect(createStore().lists()).toEqual(before);
});

test('the page works where the browser keeps nothing', () => {
  for (const call of ['getItem', 'setItem', 'removeItem'] as const) {
    vi.spyOn(Storage.prototype, call).mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
  }
  const store = createStore();
  expect(store.keep({ watch: [{ address: ADDRESS, note: '' }] })).toBe('until_closed');
  expect(store.lists().watch).toHaveLength(1);
  expect(store.keep({ receipts: [{ file: FILE, note: '' }] })).toBe('until_closed');
  expect(store.lists().watch).toHaveLength(1);
  store.clear();
  expect(store.lists()).toEqual(EMPTY);
});

test('a screen follows the store it is given, also when another tab changes it', () => {
  function Screen({ store, arg }: ScreenProps) {
    const { watch } = useSyncExternalStore(store.subscribe, store.lists);
    return <p>{`${arg}: ${watch.map(({ note }) => note).join()}`}</p>;
  }
  const store = createStore();
  render(<Screen engine={{} as Engine} tip={null} arg="mine" store={store} />);
  act(() => store.keep({ watch: [{ address: ADDRESS, note: 'Rent' }] }));
  screen.getByText('mine: Rent');

  createStore().keep({ watch: [{ address: OTHER, note: 'Ada' }] });
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: record() })));
  screen.getByText('mine: Ada');
});

test('what another tab erased or added is not undone by a store nobody followed', () => {
  const store = createStore();
  store.keep({ watch: [{ address: ADDRESS, note: 'Rent' }] });

  createStore().clear();
  store.subscribe(() => {});
  store.keep({ receipts: [] });
  expect(createStore().lists()).toEqual(EMPTY);

  createStore().keep({ watch: [{ address: OTHER, note: 'Ada' }] });
  store.keep({ receipts: [{ file: FILE, note: '' }] });
  expect(createStore().lists()).toEqual({ ...EMPTY, watch: [{ address: OTHER, note: 'Ada' }], receipts: [{ file: FILE, note: '' }] });

  createStore().clear();
  window.dispatchEvent(new StorageEvent('storage', { key: null }));
  expect(store.lists()).toEqual(EMPTY);
});

test('the hidden places are named once each', () => {
  expect(HIDDEN).toContain('vaults');
  expect(HIDDEN).toContain('name');
  expect(new Set(HIDDEN).size).toBe(HIDDEN.length);
});

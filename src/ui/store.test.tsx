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

test.each([KEY, PHRASE])('a secret never gets into the store: %s', (secret) => {
  const store = createStore();
  const file = new TextEncoder().encode(secret);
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

test('the page works where the browser keeps nothing', () => {
  for (const call of ['getItem', 'setItem', 'removeItem'] as const) {
    vi.spyOn(Storage.prototype, call).mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
  }
  const store = createStore();
  store.keep({ watch: [{ address: ADDRESS, note: '' }] });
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
  const { unmount } = render(<Screen engine={{} as Engine} tip={null} arg="mine" store={store} />);
  act(() => store.keep({ watch: [{ address: ADDRESS, note: 'Rent' }] }));
  screen.getByText('mine: Rent');

  createStore().keep({ watch: [{ address: OTHER, note: 'Ada' }] });
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: record() })));
  screen.getByText('mine: Ada');

  unmount();
  createStore().clear();
  window.dispatchEvent(new StorageEvent('storage', { key: null }));
  expect(store.lists().watch).toHaveLength(1);
});

test('the hidden places are named once each', () => {
  expect(HIDDEN).toContain('vaults');
  expect(HIDDEN).toContain('name');
  expect(new Set(HIDDEN).size).toBe(HIDDEN.length);
});

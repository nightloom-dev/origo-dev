// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { AddressResult, CoinsFacts, Engine, Outcome, TipResult, Trust, Verdict } from '../../src/contracts';
import { AddressScreen } from '../../src/modules/site/address';
import { createStore } from '../../src/ui';
import { stubResizeObserver } from '../../src/ui/testing';

const ADDRESS = `o1${'q'.repeat(58)}`;
const NOW = 1_798_761_600;
const HEIGHT = 300_000n;
const CHECKPOINT: Trust = { kind: 'checkpoint', height: 299_000n, hash: 'cd'.repeat(32), publisher: 'a publisher', publishedAt: BigInt(NOW) } as Trust;
const block = { height: HEIGHT, hash: 'ab'.repeat(32), time: BigInt(NOW - 120) };

const coins = (...values: bigint[]): CoinsFacts => ({
  address: ADDRESS,
  total: values.reduce((sum, value) => sum + value, 0n),
  coins: values.map((value, i) => ({ slotIndex: 7 + i, creationId: BigInt(i), value })),
});
const answer = (verdict: Partial<Verdict<CoinsFacts>> = {}, more: Partial<AddressResult> = {}): AddressResult => ({
  coins: {
    status: 'verified', reason: null, block, checked: ['state_root'], notChecked: ['coins_may_be_withheld'],
    facts: coins(44_750_000_000n, 1_500_000n), ...verdict,
  } as Verdict<CoinsFacts>,
  trust: CHECKPOINT,
  serverTip: HEIGHT,
  ...more,
});
const EMPTY = answer({ status: 'well_formed', reason: 'no_coins_named', facts: coins() });
const FORGED = answer({ status: 'rejected', reason: 'state_root', block: null, facts: null });
const tipAt = (height: bigint) => ({ block: { block: { ...block, height } } }) as unknown as TipResult;

async function show(result: AddressResult | Outcome<AddressResult>, tip: TipResult | null = null) {
  const outcome: Outcome<AddressResult> = 'ok' in result ? result : { ok: true, value: result };
  const engine = { checkAddress: async () => outcome } as unknown as Engine;
  const store = createStore();
  const page = (now: TipResult | null) => <AddressScreen engine={engine} tip={now} arg={ADDRESS} store={store} />;
  const { rerender } = render(page(tip));
  await act(async () => {});
  return { store, user: userEvent.setup(), tipIs: (height: bigint) => rerender(page(tipAt(height))) };
}

const text = (selector: string) => document.querySelector(selector)?.textContent?.replaceAll('\u00a0', ' ');
const ink = (selector: string) => document.querySelector(selector)?.getAttribute('data-ink');
const fact = (name: string) => {
  const place = screen.getByText(name, { selector: '.facts span' }).nextElementSibling;
  return { text: place?.textContent?.replaceAll('\u00a0', ' '), ink: place?.getAttribute('data-ink') };
};
const black = () => document.querySelectorAll('.sheet p[data-ink=proven], .sheet tr[data-ink=proven]').length;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW * 1000 });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  stubResizeObserver();
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('a slot takes the big place, and everything comes back', async () => {
  const { user } = await show(answer());
  expect(text('.said')).toBe('This address holds this much NOID and a fraction.');
  expect(text('.found')).toBe('Your device checked both slots. One could still be hidden.');
  expect(fact('Amount')).toEqual({ text: '44 751.5 NOID', ink: 'proven' });
  expect(fact('Slots')).toEqual({ text: '2, all proven', ink: 'proven' });
  await user.click(screen.getByRole('button', { name: /^Slot 7/ }));
  expect(text('.said')).toBe('This slot holds this much NOID.');
  expect(text('.found')).toBe('Your device checked its path to the state root.');
  expect(fact('Amount').text).toBe('44 750 NOID');
  await user.click(screen.getByRole('button', { name: 'Everything' }));
  expect(fact('Amount').text).toBe('44 751.5 NOID');
});

test.each([[17n, true], [18n, false]])('a block with %s newer ones is at the tip: %s', async (newer, at) => {
  const { tipIs } = await show(answer());
  tipIs(HEIGHT + newer);
  expect(fact('Block')).toEqual({ text: `300 000, 2 minutes ago${at ? ', at tip' : ''}`, ink: 'proven' });
  cleanup();
  await show(answer({}, { serverTip: HEIGHT + newer }));
  expect(fact('Block').text?.endsWith('at tip')).toBe(at);
});

test('a block of several hours ago warns and is not at the tip, even if the server says so', async () => {
  await show(answer({ block: { ...block, time: BigInt(NOW - 5 * 3600) } }));
  expect(fact('Block').text).toBe('300 000, 5 hours ago');
  expect(text('.note')).toMatch(/more than an hour old/);
});

test('an empty address is the word of the server, not a fact', async () => {
  await show(EMPTY);
  expect(text('.said')).toBe('The server says this address is empty.');
  screen.getByText('The server named no coins at this address.');
  expect(screen.queryByText(/^No coins at this address/)).toBeNull();
  expect(screen.queryByRole('table', { name: 'What lies here' })).toBeNull();
  expect(fact('Nothing hidden').text).toBe('The server may have left coins out.');
  expect(black()).toBe(0);
});

test('a forgery has a reason and no number', async () => {
  await show(FORGED);
  expect(text('.note')).toBe('The coin data does not match the state of the block.');
  expect(ink('.said')).toBe('server');
  expect(document.querySelector('.face')).toBeNull();
  expect(screen.queryByText(/NOID|all proven|Your device checked/)).toBeNull();
});

test('a server that is behind what was known before gets no black', async () => {
  const { user } = await show(answer(), tipAt(HEIGHT + 12n));
  expect(text('.found')).toBe('Your device knows a later block. The server is 12 blocks behind.');
  expect(fact('Block')).toEqual({ text: '300 000, 2 minutes ago', ink: 'server' });
  expect(black()).toBe(0);
  await user.click(screen.getByRole('button', { name: 'Show the proof' }));
  expect(document.querySelectorAll('.proof [data-ink=proven]')).toHaveLength(0);
});

test('only a proven history is said to need no server', async () => {
  await show(answer());
  expect(fact('Chain')).toEqual({ text: 'Checkpoint 299 000, signed by a publisher', ink: 'server' });
  expect(screen.queryByText(/block 0|No server was trusted/)).toBeNull();
  cleanup();
  await show(answer({}, { trust: { kind: 'history_step', height: HEIGHT } as Trust }));
  expect(fact('Chain')).toEqual({ text: 'From block 0. No server was trusted.', ink: 'proven' });
});

test('the proof opens from the keyboard and lists what is not proven', async () => {
  const { user } = await show(answer());
  screen.getByRole('button', { name: 'Show the proof' }).focus();
  await user.keyboard('{Enter}');
  screen.getByRole('heading', { name: 'The server sent' });
  const checked = within(screen.getByRole('heading', { name: 'Your device checked' }).parentElement!);
  checked.getByText('Coin data against the state of the block');
  checked.getByText('The server may have left coins out.');
});

test('is watched with a note, and no longer', async () => {
  const { store, user } = await show(answer());
  await user.click(screen.getByRole('button', { name: 'Watch it' }));
  await user.keyboard('my savings{Enter}');
  expect(store.lists().watch).toEqual([{ address: ADDRESS, note: 'my savings' }]);
  within(screen.getByRole('table', { name: 'About the address' })).getByText('my savings');
  await user.click(screen.getByRole('button', { name: 'Stop watching it' }));
  expect(store.lists().watch).toEqual([]);
  expect(screen.queryByRole('table', { name: 'About the address' })).toBeNull();
});

test('a secret in the note is cleared and not kept', async () => {
  const { store, user } = await show(answer());
  await user.click(screen.getByRole('button', { name: 'Watch it' }));
  await user.paste(`the key of my savings at home, do not lose it: ${'c0'.repeat(32)}`); // longer than a note can be
  expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('');
  screen.getByText('That looks like a secret key. It is cleared.');
  expect(store.lists().watch).toEqual([]);
});

test('says when the browser has no room for the note', async () => {
  const { user } = await show(answer());
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('', 'QuotaExceededError');
  });
  await user.click(screen.getByRole('button', { name: 'Watch it' }));
  await user.keyboard('{Enter}');
  screen.getByText('This browser has no room left.');
});

test('the address never gets into the console', async () => {
  const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) => vi.spyOn(console, name));
  for (const result of [answer(), EMPTY, FORGED, { ok: false, code: 'server_down', detail: ADDRESS } as const]) {
    await show(result);
    cleanup();
  }
  for (const spy of spies) expect(JSON.stringify(spy.mock.calls)).not.toContain(ADDRESS);
});

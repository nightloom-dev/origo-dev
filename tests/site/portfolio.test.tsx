// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { AddressResult, Engine, FailureCode, Outcome, TipResult, Trust } from '../../src/contracts';
import { PortfolioScreen } from '../../src/modules/site/portfolio';
import { createStore } from '../../src/ui';
import { stubResizeObserver } from '../../src/ui/testing';

const [A, B, C] = ['q', 'p', 'z'].map((letter) => `o1${letter.repeat(58)}`) as [string, string, string];
const HISTORY: Trust = { kind: 'history_step', height: 100n };
const SECRET = 'c0'.repeat(32);

type Check = Engine['checkAddress'];
const fail = (code: FailureCode): Outcome<never> => ({ ok: false, code, detail: 'detail' });
const blockAt = (height: bigint) => ({ height, hash: height.toString(16).padStart(64, '0'), time: BigInt(Math.floor(Date.now() / 1000)) - 120n });

/** An address with one coin, proven at a block. */
function holds(address: string, noid: number, height = 100n, trust: Trust | null = HISTORY): Outcome<AddressResult> {
  const value = BigInt(noid * 1_000_000);
  return {
    ok: true,
    value: {
      coins: {
        status: 'verified', reason: null, block: blockAt(height), checked: ['state_root'], notChecked: [],
        facts: { address, total: value, coins: [{ slotIndex: 1, creationId: 1n, value }] },
      },
      trust,
      serverTip: height,
    },
  };
}
function notProven(status: 'rejected' | 'unverified', reason: 'state_root' | 'no_coins_named' | 'not_supported_here'): Outcome<AddressResult> {
  return { ok: true, value: { coins: { status, reason, block: blockAt(100n), checked: [], notChecked: [], facts: null }, trust: null, serverTip: 100n } };
}
const tipAt = (height: bigint): TipResult => ({
  block: { status: 'verified', reason: null, block: blockAt(height), checked: [], notChecked: [], facts: blockAt(height) },
  trust: HISTORY, serverTip: height, cost: { headers: 1, bytes: 1, milliseconds: 1 },
});

function keep(...watch: [address: string, note: string][]) {
  createStore().keep({ watch: watch.map(([address, note]) => ({ address, note })) });
}

function open(check: Check, tip: TipResult | null = null) {
  const checkAddress = vi.fn<Check>(check);
  // Anything but `checkAddress` throws, so nothing else can go out unnoticed.
  const engine = { checkAddress } as Partial<Engine> as Engine;
  const store = createStore();
  const page = (now: TipResult | null) => <PortfolioScreen engine={engine} tip={now} arg="" store={store} />;
  const { rerender } = render(page(tip));
  return { checkAddress, store, user: userEvent.setup(), tip: (now: TipResult) => rerender(page(now)) };
}

const row = (name: string) => within(screen.getByRole('rowheader', { name })).getByRole('button').closest('tr')!;
const said = (text: string) => screen.findByText((_, el) => el?.classList.contains('statement') === true && el.textContent?.replace(/\s+/g, ' ') === text);
/** The ink of a fact. The drawn number repeats its text for a screen reader only. */
const inkOf = (text: string) => screen.getByText(text, { selector: '[data-ink]' }).getAttribute('data-ink');
const field = () => screen.getByRole('textbox', { name: /Add an address/ });
const button = (name: string) => screen.getByRole('button', { name });
/** The ink of the sum in its row. */
const sumInk = () => row('All together').getAttribute('data-ink');

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  stubResizeObserver();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the list', () => {
  test('is empty at first and asks for nothing', async () => {
    const { checkAddress } = open(async () => fail('server_down'));
    await said('You watch no address yet.');
    await said('Add one below. It stays in this browser, and nobody learns about it.');
    expect(screen.queryByRole('table', { name: 'Places' })).toBeNull();
    // All there is to take is a vault file to bring back.
    expect(within(screen.getByRole('table', { name: 'Bring it all back' })).getAllByRole('row')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Erase everything' })).toBeNull();
    expect(checkAddress).not.toHaveBeenCalled();
  });

  test('survives a reload, and only bare addresses go out', async () => {
    const first = open(async (address) => holds(address, 5));
    await first.user.type(field(), `${A.toUpperCase()} Cold savings{Enter}`);
    await first.user.type(field(), `${B}{Enter}`);
    await said('Your 2 places hold this much NOID.');
    cleanup();

    const again = open(async (address) => holds(address, 5));
    await said('Your 2 places hold this much NOID.');
    row('Cold savings');
    row('o1pppppp…pppppp');
    for (const { checkAddress } of [first, again]) {
      expect(new Set(checkAddress.mock.calls.map((call) => JSON.stringify(call)))).toEqual(new Set([JSON.stringify([A]), JSON.stringify([B])]));
    }
  });

  test.each([
    ['o1abc', 'An address begins with o1 and has 60 letters.'],
    [A, 'You already watch this one.'],
  ])('does not take %s', async (text, why) => {
    keep([A, 'Savings']);
    const { user, store } = open(async (address) => holds(address, 5));
    await user.type(field(), `${text}{Enter}`);
    screen.getByText(why);
    expect(store.lists().watch).toHaveLength(1);
  });

  test('clears a secret at once, in both fields', async () => {
    keep([A, 'Savings']);
    const { user } = open(async (address) => holds(address, 5));
    await user.click(field());
    await user.paste(`${B} ${SECRET}`);
    expect(field()).toHaveProperty('value', '');
    screen.getByText('That looks like a secret key. It is cleared.');

    await user.click(button('Savings'));
    await user.click(button('Rename'));
    await user.paste(SECRET);
    expect(screen.getByRole('textbox', { name: 'A name for this address' })).toHaveProperty('value', '');
    await user.paste(`${'abandon\n'.repeat(11)}about`);
    expect(screen.getByRole('textbox', { name: 'A name for this address' })).toHaveProperty('value', '');
    expect(JSON.stringify(localStorage)).not.toContain(SECRET);
  });

  test('renames from the keyboard and removes without another check', async () => {
    keep([A, 'Savings'], [B, 'Shop']);
    const { user, store, checkAddress } = open(async (address) => holds(address, 5));
    await said('Your 2 places hold this much NOID.');
    await user.click(button('Savings'));
    await said('“Savings” holds this much NOID.');
    expect(screen.getByRole('link', { name: 'Open' }).getAttribute('href')).toBe(`#address-${A}`);
    await user.click(button('Rename'));
    await user.keyboard('Cold{Enter}');
    await said('“Cold” holds this much NOID.');
    await user.click(button('Remove'));
    await said('Your only place holds this much NOID.');
    expect(store.lists().watch).toEqual([{ address: B, note: 'Shop' }]);
    expect(document.activeElement).toBe(button('All together'));
    expect(checkAddress).toHaveBeenCalledTimes(2);
  });

  test('is erased with one button, which asks first', async () => {
    keep([A, 'Savings'], [B, 'Shop']);
    createStore().keep({ receipts: [{ file: new Uint8Array([1, 2, 3]), note: '' }] });
    const { user, store } = open(async (address) => holds(address, 5));
    await user.click(button('Erase everything'));
    screen.getByText(/^Erase 2\saddresses, 1\sreceipt\? Nobody can bring it back\.$/);
    await user.click(button('Keep it'));
    expect(store.lists().watch).toHaveLength(2);

    await user.click(button('Erase everything'));
    await user.click(button('Yes, erase it'));
    await said('You watch no address yet.');
    expect(store.lists()).toEqual({ watch: [], contracts: [], receipts: [] });
    expect(localStorage).toHaveLength(0);
    expect(document.activeElement).toBe(field());
  });
});

describe('the sum', () => {
  test('is black only when the last address is proven, one check after another', async () => {
    keep([A, 'Savings'], [B, 'Shop']);
    const answers: ((outcome: Outcome<AddressResult>) => void)[] = [];
    const { checkAddress } = open(() => new Promise((resolve) => void answers.push(resolve)));
    await said('The server is asked what your 2 places hold.');
    expect(checkAddress).toHaveBeenCalledTimes(1);
    await act(async () => answers[0]!(holds(A, 1.5)));
    await said('Your 2 places hold at least this much NOID.');
    await said('Your device is checking every slot of it.');
    expect([row('Savings').getAttribute('data-ink'), sumInk()]).toEqual(['proven', 'server']);
    within(row('Savings')).getByText('exactly 1.5');
    await act(async () => answers[1]!(holds(B, 2.25)));
    await said('Your 2 places hold this much NOID.');
    await said('Your device checked every slot. One could still be hidden.');
    expect(sumInk()).toBe('proven');
    expect(inkOf('3.75 NOID')).toBe('proven');
    screen.getByRole('button', { name: /^3\.75\sNOID\. Show the proof$/ });
  });

  test.each<[string, Outcome<AddressResult>, string, string]>([
    ['a silent server', fail('server_down'), 'The server does not answer.', 'It does not answer.'],
    ['a forgery', notProven('rejected', 'state_root'), 'The coin data does not match the state of the block.', 'Its proof is false.'],
    ['no named coins', notProven('unverified', 'no_coins_named'), 'The server named no coins here, so there was nothing to check.', 'Nothing proves it is empty.'],
    ['a device that cannot', notProven('unverified', 'not_supported_here'), 'This device or browser cannot run this check.', 'Not checked.'],
  ])('is not black with %s, and the others stay', async (_, bad, why, aside) => {
    keep([A, 'Savings'], [B, 'Shop'], [C, 'Rent']);
    open(async (address) => (address === B ? bad : holds(address, 5)));
    await said('Your 3 places hold at least this much NOID.');
    await said(`“Shop” is not in it. ${why}`);
    expect(['Savings', 'Shop', 'Rent'].map((name) => row(name).getAttribute('data-ink'))).toEqual(['proven', 'server', 'proven']);
    expect(sumInk()).toBe('server');
    expect(inkOf('10 NOID')).toBe('server');
    within(row('Shop')).getByText(aside);
  });

  test('tells of a forgery before a silent server', async () => {
    keep([A, 'Savings'], [B, 'Shop'], [C, 'Rent']);
    open(async (address) => (address === A ? fail('server_down') : address === B ? notProven('rejected', 'state_root') : holds(address, 5)));
    await said('“Shop” and 1 more are not in it. The coin data does not match the state of the block.');
    cleanup();

    keep([A, 'Savings'], [B, 'Shop']);
    open(async (address) => (address === A ? fail('server_down') : notProven('rejected', 'state_root')));
    await said('The server sent a false proof of what “Shop” holds.');
  });

  test.each([[A, B], [B, A]])('does not hide a forgery behind a failure in the same check: %s', async (forged) => {
    vi.useFakeTimers({ toFake: ['performance'] });
    keep([A, 'Savings'], [B, 'Shop']);
    let later = false;
    const { tip } = open(async (address) => (!later ? holds(address, 5) : address === forged ? notProven('rejected', 'state_root') : fail('server_down')));
    await said('Your 2 places hold this much NOID.');
    later = true;
    vi.advanceTimersByTime(31_000);
    await act(async () => tip(tipAt(101n)));
    const name = forged === A ? 'Savings' : 'Shop';
    await said('The server said your 2 places hold at least this much NOID.');
    await said(`“${name}” is not in it. The coin data does not match the state of the block.`);
    within(row(name)).getByText('Its proof is false.');
    expect([sumInk(), inkOf('5 NOID')]).toEqual(['server', 'server']);
  });

  test('is never made of two blocks', async () => {
    // The page reads the clock before the blocks are made. A second that ends in between would make them a minute younger.
    vi.useFakeTimers({ toFake: ['Date'] });
    keep([A, 'Savings'], [B, 'Shop']);
    let height = 100n;
    const { checkAddress } = open(async (address) => holds(address, 5, address === A && height === 100n ? height++ : height));
    await said('Your 2 places hold this much NOID.');
    expect(checkAddress.mock.calls.flat()).toEqual([A, B, A]);
    screen.getByText('block 101, 2 minutes ago');
  });

  test('says so when the blocks keep changing, and stops asking', async () => {
    keep([A, 'Savings'], [B, 'Shop']);
    let height = 100n;
    const { checkAddress } = open(async (address) => holds(address, 5, height++));
    await said('The blocks kept changing, so this is not the sum of one block.');
    expect(sumInk()).toBe('server');
    expect(checkAddress).toHaveBeenCalledTimes(6);
  });

  test('of a server that is behind is not black', async () => {
    keep([A, 'Savings']);
    open(async (address) => holds(address, 5, 100n), tipAt(112n));
    await said('Your device knows a later block. The server is 12 blocks behind.');
    expect([sumInk(), inkOf('5 NOID')]).toEqual(['server', 'server']);
  });

  test('is checked again after a tip that came too early, even if no other tip comes', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
    const settled = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    keep([A, 'Savings']);
    const { checkAddress, tip } = open(async (address) => holds(address, 5, 100n));
    await settled(1_000);
    tip(tipAt(112n));
    await settled(28_000);
    expect(checkAddress).toHaveBeenCalledTimes(1);
    expect([sumInk(), inkOf('5 NOID')]).toEqual(['proven', 'proven']);

    await settled(2_000);
    expect(checkAddress.mock.calls.length).toBeGreaterThan(1);
    expect([sumInk(), inkOf('5 NOID')]).toEqual(['server', 'server']);
    const calls = checkAddress.mock.calls.length;
    tip(tipAt(113n));
    cleanup();
    await settled(60_000);
    expect(checkAddress).toHaveBeenCalledTimes(calls);
  });

  test('keeps the focus while it is asked for again, and hands it on', async () => {
    keep([A, 'Savings']);
    let answer: (outcome: Outcome<AddressResult>) => void = () => {};
    const { user } = open(() => new Promise((resolve) => void (answer = resolve)));
    await act(async () => answer(fail('server_down')));
    await user.click(button('Ask again'));
    expect(document.activeElement).toBe(button('Ask again'));
    await act(async () => answer(holds(A, 5)));
    await said('Your only place holds this much NOID.');
    expect(screen.queryByRole('button', { name: 'Ask again' })).toBeNull();
    expect(document.activeElement).toBe(button('All together'));
  });

  test('is not asked for again once the last address is removed after a failure', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    keep([A, 'Savings']);
    let answer: Outcome<AddressResult> = holds(A, 5);
    const { user, tip } = open(async () => answer);
    await said('Your only place holds this much NOID.');
    answer = fail('server_down');
    vi.advanceTimersByTime(31_000);
    await act(async () => tip(tipAt(101n)));
    await screen.findByRole('button', { name: 'Ask again' });
    await user.click(button('Savings'));
    await user.click(button('Remove'));
    await said('You watch no address yet.');
    expect(screen.queryByRole('button', { name: 'Ask again' })).toBeNull();
  });

  test('follows new blocks, but not more often than every 30 seconds', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    keep([A, 'Savings']);
    let answer = holds(A, 5);
    const { checkAddress, tip } = open(async () => answer, tipAt(100n));
    await said('Your only place holds this much NOID.');
    vi.advanceTimersByTime(29_000);
    await act(async () => tip(tipAt(101n)));
    expect(checkAddress).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(2_000);
    answer = fail('server_down');
    await act(async () => tip(tipAt(102n)));
    await said('It does not answer now, so your device cannot check it.');
    expect([sumInk(), inkOf('5 NOID')]).toEqual(['server', 'server']);

    answer = holds(A, 7, 102n);
    await userEvent.click(button('Ask again'));
    await said('Your only place holds this much NOID.');
    expect(inkOf('7 NOID')).toBe('proven');
  });
});

test.each<[string, Trust | null, string]>([
  ['the history', HISTORY, 'belongs to block 100, checked from block 0'],
  ['a checkpoint', { kind: 'checkpoint', publisher: 'Somebody', publishedAt: 1_798_761_600n, height: 90n }, 'belongs to block 100, checked from block 90: a checkpoint signed by Somebody on 1 January 2027'],
  ['nothing', null, 'belongs to block 100'],
])('the proof names what it rests on: %s', async (_, trust, text) => {
  keep([A, 'Savings']);
  const { user } = open(async (address) => holds(address, 5, 100n, trust));
  await said('Your only place holds this much NOID.');
  await user.click(button('Show the proof'));
  screen.getByText(text);
});

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { BlockRef, Engine, FailureCode, Lie, LieChange, LieResult, Outcome, Reason, TipResult, Trust, Verdict } from '../../src/contracts';
import { Site } from '../../src/modules/site';
import { createStore } from '../../src/ui';
import { stubResizeObserver, watchSides } from '../../src/ui/testing';

const NOW = 1_798_761_600;
const ADDRESS = `o1${'q'.repeat(58)}`;
const OTHER = `o1${'p'.repeat(58)}`;
const CHECKPOINT: Trust = { kind: 'checkpoint', publisher: 'somebody', publishedAt: BigInt(NOW - 86_400), height: 5000n };
const HISTORY: Trust = { kind: 'history_step', height: 5010n };
const ONLY_FROM_ZERO = /from block 0|no server was trusted/i;

const at = (height: bigint): BlockRef => ({ height, hash: 'ab'.repeat(32), time: BigInt(NOW - 120) });
const verdict = (status: Verdict<unknown>['status'], reason: Reason | null = null, block: BlockRef | null = at(5010n)): Verdict<unknown> =>
  ({ status, reason, block, checked: ['state_root'], notChecked: [], facts: null });
const ok = <T,>(value: T): Outcome<T> => ({ ok: true, value });
const fail = (code: FailureCode): Outcome<never> => ({ ok: false, code, detail: 'detail' });

const played = (change: LieChange, judged: Verdict<unknown>, more: Partial<LieResult> = {}): Outcome<LieResult> =>
  ok({ honest: verdict('verified'), trust: CHECKPOINT, played: { change, verdict: judged, milliseconds: 3.4 }, ...more });
const balance = (said: bigint, real: bigint): LieChange => ({ what: 'balance', said: said * 1_000_000n, real: real * 1_000_000n });
const LIE = played(balance(12_500n, 1250n), verdict('rejected', 'state_root'));

const tip = (height: bigint, serverTip = height, status: Verdict<unknown>['status'] = 'verified'): Outcome<TipResult> => ok({
  block: { ...verdict(status, null, at(height)), facts: null }, trust: CHECKPOINT, serverTip, cost: { headers: 46, bytes: 2048, milliseconds: 1900 },
} as TipResult);

const pass = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const sheet = () => document.querySelector<HTMLElement>('main .sheet') as HTMLElement;
const words = (name: string) => sheet().querySelector<HTMLElement>(name);
const plain = (node: Element | null) => node?.textContent?.replace(/\s/g, ' ') ?? '';
const text = () => plain(sheet());
const found = () => plain(words('.found'));
const number = () => plain(sheet().querySelector('.hold .sr'));
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));
/** What is black about the lie. The list of servers has an ink of its own. */
const inks = () => [...sheet().querySelectorAll('[data-ink=proven]')].filter((node) => !node.closest('table')).map((node) => node.textContent);
const say = async (value: string) => {
  fireEvent.change(screen.getByLabelText('Or say a number of your own'), { target: { value } });
  await pass(500);
  await pass(1000);
};

/** A receipt and a contract of the reader, so that every lie has something to change. */
const keepFiles = () => void createStore().keep({ receipts: [{ file: new Uint8Array([1]), note: '' }], contracts: [{ file: new Uint8Array([2]), note: '' }] });

/** The lab over an engine that answers what the test says. `watch` is the address the reader keeps. */
async function open(answer: Outcome<LieResult> | ((lie: Lie) => Outcome<LieResult>), { hash = '#lab', watch = ADDRESS, last = tip(5010n) as Outcome<TipResult> } = {}) {
  if (watch) createStore().keep({ watch: [{ address: watch, note: '' }] });
  window.history.replaceState(null, '', hash);
  const never = () => new Promise<never>(() => {});
  const playLie = vi.fn<Engine['playLie']>(async (lie) => (typeof answer === 'function' ? answer(lie) : answer));
  const engine: Engine = {
    ready: async () => ok({ wasmBytes: 2048 }), checkTip: async () => last,
    checkAddress: never, checkDocument: never, playLie, freeze: never, checkFrozen: never,
  };
  render(<Site engine={engine} receipts={() => null} documents={() => null} />);
  await pass();
  await pass(1000);
  return playLie;
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW * 1000 });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('scrollTo', vi.fn());
  stubResizeObserver();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('the verdict of the engine', () => {
  test.each<[string, LieChange, Reason, string, string, string, RegExp]>([
    ['inflated-balance', balance(12_500n, 1250n), 'state_root', 'holds 12 500 NOID', 'only 1 250', '12 500', /state root/],
    ['forged-receipt', { what: 'payment', said: 70_000_000n, real: 7_000_000n }, 'summary_mismatch', '70 NOID were paid', 'no such payment', '70', /does not match the payment/],
    ['changed-terms', { what: 'terms', said: { deadline: 925_600n, address: OTHER }, real: { deadline: 400_000n, address: ADDRESS } }, 'owner_mismatch', 'runs to block 925 600', 'says block 400 000', '925 600', /give another address/],
    ['weaker-chain', { what: 'state_root', height: 5001n, said: 'ff'.repeat(32), real: '00'.repeat(32) }, 'proof_of_work', 'shows block 5 001', 'no work behind this block', '5 001', /no work behind this block/],
  ])('%s: gives the sentence and the reason', async (id, change, reason, said, seen, big, why) => {
    keepFiles();
    await open(played(change, verdict('rejected', reason)), { hash: `#lab-${id}` });
    expect(plain(words('.said')).replace(/\n/g, ' ')).toContain(said);
    expect(words('.said')?.dataset.ink).toBe('server');
    expect(found()).toContain(seen);
    expect(words('.found')?.dataset.ink).toBe('proven');
    expect(number()).toContain(big);
    expect(text()).toMatch(why);
    expect(text()).not.toMatch(/longer chain|two chains/i);
  });

  test('with another reason is told as it is, and not with the sentence that was expected', async () => {
    await open(played(balance(12_500n, 1250n), verdict('rejected', 'owner_mismatch')));
    expect(found()).toBe('Your device found it false.');
    expect(text()).not.toMatch(/could verify|state root/);
  });

  test.each<[Verdict<unknown>['status'], Reason | null, RegExp]>([
    ['verified', null, /let it through/],
    ['unverified', 'not_supported_here', /could not tell/],
    ['well_formed', null, /could not tell/],
  ])('%s about a false number is never shown as a lie that was caught', async (status, reason, seen) => {
    await open(played(balance(12_500n, 1250n), verdict(status, reason)));
    expect(found()).toMatch(seen);
    expect(inks()).toEqual([]);
  });

  test('comes before the sentence: until then the screen only says what the device does', async () => {
    let answer: (outcome: Outcome<LieResult>) => void = () => {};
    const playLie = await open(LIE);
    playLie.mockReturnValue(new Promise((done) => (answer = done)));
    await press('Play it again');
    expect(playLie).toHaveBeenCalledTimes(2);
    expect(found()).toMatch(/Your device checks it first/);
    expect(number()).not.toMatch(/\d/);
    await act(async () => answer(LIE));
    await pass(1000);
    expect(found()).toMatch(/only 1 250/);
  });
});

describe('the number comes from the side where the lie stands', () => {
  test('also when the answer takes its time', async () => {
    keepFiles();
    await open((lie) => (lie.kind === 'inflated_balance' ? LIE : played({ what: 'payment', said: 70_000_000n, real: 7_000_000n }, verdict('rejected', 'summary_mismatch'))));
    const sides = watchSides();
    const after = async (act: () => Promise<void>) => {
      sides.length = 0;
      await act();
      await pass(1000);
      return [...new Set(sides)];
    };
    expect(await after(() => press('Forged receipt'))).toEqual([1]);
    expect(await after(() => press('Inflated balance'))).toEqual([-1]);
    expect(await after(() => say('99'))).toEqual([1]);
    expect(await after(() => press('Forged receipt'))).toEqual([-1]);
    expect(await after(() => press('Play it again'))).toEqual([1]);
  });
});

describe('a number of the reader', () => {
  test('goes through the engine once the typing stops, and is refused by it', async () => {
    const playLie = await open((lie) => (lie.kind === 'inflated_balance' && lie.said !== undefined
      ? played({ what: 'balance', said: lie.said, real: 1_250_000_000n }, verdict('rejected', 'state_root')) : LIE));
    await say('99');
    expect(playLie).toHaveBeenLastCalledWith({ kind: 'inflated_balance', address: ADDRESS, said: 99_000_000n });
    expect(playLie).toHaveBeenCalledTimes(2);
    expect(plain(words('.said'))).toMatch(/You say this address\s+holds 99 NOID/);
    expect(found()).toMatch(/only 1 250/);
    await press('Inflated balance');
    expect(playLie).toHaveBeenLastCalledWith({ kind: 'inflated_balance', address: ADDRESS });
  });

  test('is always about the balance, and a reload opens the lie that is on the screen', async () => {
    const playLie = await open(LIE, { hash: '#lab-weaker-chain' });
    await say('99');
    expect(playLie).toHaveBeenLastCalledWith({ kind: 'inflated_balance', address: ADDRESS, said: 99_000_000n });
    expect(screen.getByRole('button', { name: 'Inflated balance' }).getAttribute('aria-pressed')).toBe('true');
    expect(window.location.hash).toBe('#lab-inflated-balance');
  });

  test('that is a secret is cleared in so many words, until something else is written', async () => {
    const playLie = await open(LIE);
    const field = screen.getByLabelText<HTMLInputElement>('Or say a number of your own');
    await say('1'.repeat(64));
    expect(field.value).toBe('');
    screen.getByText('That looks like a secret key. It is cleared.');
    expect(playLie).toHaveBeenCalledOnce();
    await say('9');
    expect(field.value).toBe('9');
    expect(screen.queryByText('That looks like a secret key. It is cleared.')).toBeNull();
  });

  test('that is the truth is called the truth, in black', async () => {
    const playLie = await open(played(balance(1250n, 1250n), verdict('verified')));
    await say('1250.5');
    expect(playLie).toHaveBeenLastCalledWith({ kind: 'inflated_balance', address: ADDRESS, said: 1_250_500_000n });
    expect(found()).toMatch(/That is the truth/);
    expect(inks().length).toBeGreaterThan(0);
  });

  test('that is the truth of an older block is not black', async () => {
    await open(played(balance(1250n, 1250n), verdict('verified'), { honest: verdict('verified', null, at(5007n)) }));
    await press('Play it again'); // the block 5010 is known by now
    await pass(1000);
    expect(found()).toMatch(/at an older block/);
    expect(text()).toContain('The server is 3 blocks behind.');
    expect(inks()).not.toContain('1\u00a0250');
  });

  test('that differs only after the point leaves no digit standing as true', async () => {
    await open(played({ what: 'balance', said: 1_250_500_000n, real: 1_250_000_000n }, verdict('rejected', 'state_root')));
    expect(plain(words('.said'))).toContain('1 250.5');
    expect(found()).toMatch(/only 1 250/);
    expect(inks()).not.toContain('1\u00a0250');
  });
});

describe('nothing to compare a lie with', () => {
  test.each<[string, Verdict<unknown>, RegExp]>([
    ['no coins', verdict('unverified', 'no_coins_named'), /named no coins/],
    ['the real answer is false', verdict('rejected', 'checkpoint_signature'), /The real answer about this address did not pass the check/],
    ['the real answer is not proven', verdict('unverified', 'not_supported_here'), /could not be confirmed/],
  ])('%s: says why in words, and asks for another address', async (_, honest, why) => {
    await open(ok({ honest, trust: null, played: null }));
    expect(text()).toMatch(why);
    expect(text()).toContain('There is nothing to compare');
    expect(screen.getByLabelText('The address to lie about')).toBeTruthy();
    expect(inks()).not.toContain(found());
  });

  test('a file of another kind is named, and another one can be pasted', async () => {
    keepFiles();
    const playLie = await open(ok({ honest: { ...verdict('unverified', 'not_supported_here', null), checked: [] }, trust: null, played: null }), { hash: '#lab-forged-receipt' });
    expect(text()).toMatch(/This is not a receipt of a payment/);
    fireEvent.change(screen.getByLabelText('Paste a receipt of a payment'), { target: { value: 'beef' } });
    await press('Lie about it');
    expect(playLie).toHaveBeenLastCalledWith({ kind: 'forged_receipt', file: new TextEncoder().encode('beef') });
  });

  test('without an address nothing is asked until the reader gives one', async () => {
    const playLie = await open(LIE, { watch: '' });
    expect(playLie).not.toHaveBeenCalled();
    const field = screen.getByLabelText('The address to lie about');
    fireEvent.change(field, { target: { value: 'hello' } });
    await press('Lie about it');
    screen.getByText('This is not an address.');
    expect(playLie).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: ADDRESS } });
    await press('Lie about it');
    await pass(1000);
    expect(playLie).toHaveBeenCalledExactlyOnceWith({ kind: 'inflated_balance', address: ADDRESS });
    expect(found()).toMatch(/only 1 250/);
  });

  test('a secret is cleared and goes nowhere', async () => {
    const playLie = await open(LIE, { watch: '' });
    const field = screen.getByLabelText<HTMLInputElement>('The address to lie about');
    fireEvent.change(field, { target: { value: 'c0'.repeat(32) } });
    expect(field.value).toBe('');
    screen.getByText('That looks like a secret key. It is cleared.');
    await press('Lie about it');
    expect(playLie).not.toHaveBeenCalled();
    expect(localStorage).toHaveLength(0);
    // A phrase in lines: the browser must not put it into the field as one word.
    const phrase = `${'abandon\n'.repeat(11)}about`;
    expect(fireEvent.paste(field, { clipboardData: { getData: () => phrase } })).toBe(false);
    expect(fireEvent.paste(field, { clipboardData: { getData: () => ADDRESS } })).toBe(true);
  });
});

test.each<FailureCode>(['server_down', 'server_answer'])('%s is not called a forgery', async (code) => {
  await open(fail(code), { last: fail(code) });
  expect(words('.said')?.dataset.ink).toBe('grey');
  expect(text()).toContain('Nothing was checked. Play it again to retry.');
  expect(plain(words('.said')) + found()).not.toMatch(/false|forg|lie\b/i);
  expect(inks()).toEqual([]);
});

test('the lies are picked from the page address and change it, without a new screen', async () => {
  const playLie = await open(LIE, { hash: '#lab-weaker-chain' });
  expect(playLie).toHaveBeenCalledExactlyOnceWith({ kind: 'weaker_chain' });
  await press('Inflated balance');
  expect(window.location.hash).toBe('#lab-inflated-balance');
  expect(playLie).toHaveBeenLastCalledWith({ kind: 'inflated_balance', address: ADDRESS });
  expect(screen.queryByText(/hidden coin/i)).toBeNull();
});

test('the proof has the measured time, and names whom the reader trusts', async () => {
  await open(LIE);
  await press('Show the proof');
  expect(text()).toContain('block 5 000, signed by somebody');
  expect(text()).toContain('The server did not really say this.');
  expect(text()).toMatch(/3(\.4)? ms|0\.00\d s|3\.4/);
  expect(text()).not.toMatch(ONLY_FROM_ZERO);
  cleanup();
  await open(played(balance(12_500n, 1250n), verdict('rejected', 'state_root'), { trust: HISTORY }));
  await press('Show the proof');
  expect(text()).toMatch(ONLY_FROM_ZERO);
});

test.each<[string, Outcome<TipResult>, RegExp]>([
  ['verified', tip(5010n), /It tells the truth/],
  ['rejected', tip(5010n, 5010n, 'rejected'), /Its answer is false/],
  ['unverified', tip(5010n, 5010n, 'unverified'), /It could not be checked/],
  ['ahead of its proof', tip(5010n, 5012n), /It has not shown this block/],
  ['down', fail('server_down'), /It does not answer/],
])('the list has the one real server: %s', async (_, last, says) => {
  await open(LIE, { last });
  const rows = screen.getByRole('table', { name: 'Who tells the truth right now?' }).querySelectorAll('tbody tr');
  expect(rows).toHaveLength(1);
  expect(plain(rows[0]!)).toContain(window.location.host);
  expect(plain(rows[0]!)).toMatch(says);
});

// @vitest-environment jsdom
// The site built on recorded data: it says so everywhere, asks nobody twice and never speaks of this moment.
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { AddressResult, Engine, FailureCode, Outcome, TipResult } from '../../src/contracts';
import { Site } from '../../src/modules/site';
import type { Recording } from '../../src/modules/site/recording';
import { createStore } from '../../src/ui';
import { stubResizeObserver } from '../../src/ui/testing';

const DAY = 86_400;
const RECORDED_AT = 1_798_848_000; // 2 January 2027, 00:00 UTC
const HEIGHT = 450_100n;
const [FIRST, SECOND, STRANGER] = ['q', 'p', 'z'].map((letter) => `o1${letter.repeat(58)}`) as [string, string, string];
const RECORDING: Recording = {
  recordedAt: BigInt(RECORDED_AT), tip: { height: HEIGHT }, addresses: [{ address: FIRST, coins: 2 }, { address: SECOND, coins: 1 }],
};
const NOTICE = 'Recorded data. Block 450 100, 2 January 2027. It does not update yet. The check is real and runs on your device.';
const SCREENS = ['#check', `#address-${FIRST}`, `#address-${STRANGER}`, '#portfolio', '#receipts', '#contract', '#developers', '#lab', '#proof'];
/** Words about this moment. None of them is true of a recording. */
const OF_NOW = /\blive\b|\bnow\b|latest block|\bago\b|at tip|newer tip|more than an hour old|later block may|behind|does not answer/i;

const block = { height: HEIGHT, hash: 'ab'.repeat(32), time: BigInt(RECORDED_AT - 60) };
const ok = <T,>(value: T): Outcome<T> => ({ ok: true, value });
const fail = (code: FailureCode | 'not_recorded') => ({ ok: false, code, detail: 'detail' }) as Outcome<never>;
const trust = { kind: 'checkpoint', publisher: 'somebody', publishedAt: BigInt(RECORDED_AT - DAY), height: 450_000n } as const;
const TIP: TipResult = {
  block: { status: 'verified', reason: null, block, checked: ['header_links'], notChecked: ['newer_blocks_may_be_withheld'], facts: block },
  trust, serverTip: HEIGHT, cost: { headers: 100, bytes: 2048, milliseconds: 1900 },
};
const holds = (address: string): AddressResult => ({
  coins: {
    status: 'verified', reason: null, block, checked: ['state_root'], notChecked: ['coins_may_be_withheld'],
    facts: { address, total: 1_500_000n, coins: [{ slotIndex: 7, creationId: 1n, value: 1_500_000n }] },
  },
  trust, serverTip: HEIGHT,
});

function open(hash: string, { recording = Promise.resolve(RECORDING), tip = ok(TIP) }: { recording?: Promise<Recording> | null; tip?: Outcome<TipResult> } = {}) {
  window.history.replaceState(null, '', hash);
  const engine = {
    ready: vi.fn<Engine['ready']>(async () => ok({ wasmBytes: 2048 })),
    checkTip: vi.fn<Engine['checkTip']>(async () => tip),
    checkAddress: vi.fn<Engine['checkAddress']>(async (address) => (address === STRANGER ? fail('not_recorded') : ok(holds(address)))),
    checkDocument: vi.fn<Engine['checkDocument']>(async () => fail('core_failed')),
    playLie: vi.fn<Engine['playLie']>(async () => fail('not_recorded')),
    freeze: vi.fn<Engine['freeze']>(async () => fail('core_failed')),
    checkFrozen: vi.fn<Engine['checkFrozen']>(async () => fail('core_failed')),
  };
  render(<Site engine={engine} receipts={() => null} documents={() => null} recording={recording} />);
  return engine;
}

const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const text = (el: Element | null = document.querySelector('main')) => el?.textContent?.replaceAll('\u00a0', ' ') ?? '';
const notice = () => document.querySelector('main .recorded');
const offered = () => [...document.querySelectorAll('main .rows a')].map((link) => link.getAttribute('href')).filter((href) => href?.startsWith('#address-'));

beforeEach(() => {
  vi.useFakeTimers({ now: (RECORDED_AT + 40 * DAY) * 1000, shouldAdvanceTime: true });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('scrollTo', vi.fn());
  stubResizeObserver();
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('the notice', () => {
  test.each(SCREENS)('stands on %s with the block and the date, and nothing there speaks of this moment', async (hash) => {
    createStore().keep({ watch: [{ address: FIRST, note: 'Savings' }, { address: STRANGER, note: 'Friend' }] });
    open(hash);
    expect(text()).not.toMatch(OF_NOW); // while it is being checked too
    await settle(1000);
    expect(text(notice())).toBe(NOTICE);
    expect(text()).not.toMatch(OF_NOW);
  });

  test.each(SCREENS)('is not on %s of a usual site', async (hash) => {
    open(hash, { recording: null });
    await settle(1000);
    expect(notice()).toBeNull();
    expect(text()).not.toMatch(/recorded data\. |recording/i);
  });

  test('names no block when the recording cannot be read, and the check does not blame a server', async () => {
    open('#check', { recording: Promise.reject(new Error('404')), tip: fail('server_down') });
    await settle();
    expect(text(notice())).toBe('Recorded data. It does not update yet. The check is real and runs on your device.');
    expect(text()).toContain('The recorded data cannot be read.');
    expect(text()).not.toMatch(/server/i);
  });
});

describe('the addresses of the recording', () => {
  test('are offered on Check without names, and one opens from the keyboard', async () => {
    const engine = open('#check');
    await settle();
    expect(offered()).toEqual([`#address-${FIRST}`, `#address-${SECOND}`]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const link = document.querySelector<HTMLAnchorElement>(`main .rows a[href="#address-${SECOND}"]`)!;
    for (let i = 0; i < 40 && document.activeElement !== link; i++) await user.tab();
    expect(document.activeElement).toBe(link);
    await user.keyboard('{Enter}');
    await settle(1000);
    expect(engine.checkAddress).toHaveBeenCalledExactlyOnceWith(SECOND);
    expect(text()).toContain('450 100, 1 January 2027');
    expect(text()).toContain('The recording may have left coins out.');
    expect(text()).not.toMatch(/the server/i);
  });

  test('are offered on Address without the one that is open', async () => {
    open(`#address-${FIRST}`);
    await settle();
    expect(offered()).toEqual([`#address-${SECOND}`]);
  });

  test('stand under an address that is not among them, which is neither empty nor false', async () => {
    open(`#address-${STRANGER}`);
    await settle();
    const main = within(document.querySelector('main')!);
    main.getByText(/This address is not/);
    main.getByText(/It cannot be checked yet/);
    expect(offered()).toEqual([`#address-${FIRST}`, `#address-${SECOND}`]);
    expect(text()).not.toMatch(/empty|forged|false|did not pass|NOID|retry/i);
    expect(document.querySelector('.face')).toBeNull();
    expect(screen.queryByText('0')).toBeNull();
  });
});

describe('nothing is checked again by a clock', () => {
  test.each(['#check', '#portfolio', '#lab'])('on %s', async (hash) => {
    createStore().keep({ watch: [{ address: FIRST, note: 'Savings' }] });
    const engine = open(hash);
    await settle(1000);
    const asked = engine.checkAddress.mock.calls.length;
    await settle(3_600_000);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await settle(1000);
    expect(engine.checkTip).toHaveBeenCalledTimes(1);
    expect(engine.checkAddress).toHaveBeenCalledTimes(asked);
  });

  test('and after a failure only the reader or the network starts it', async () => {
    const engine = open('#check', { tip: fail('server_down') });
    await settle(3_600_000);
    expect(engine.checkTip).toHaveBeenCalledTimes(1);
    act(() => void window.dispatchEvent(new Event('online')));
    await settle();
    expect(engine.checkTip).toHaveBeenCalledTimes(2);
  });
});

test('the lab lies about a recorded address and asks for another one when it is not recorded', async () => {
  const engine = open('#lab');
  await settle();
  expect(engine.playLie).toHaveBeenLastCalledWith({ kind: 'inflated_balance', address: FIRST });
  expect(text()).toContain('It cannot be checked yet.');
  expect(document.querySelector('#real')).not.toBeNull();
  expect(text()).not.toContain('Who tells the truth');
});

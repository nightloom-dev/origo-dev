// @vitest-environment jsdom
// The site built on recorded data: it says so everywhere, asks nobody twice and never speaks of this moment.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { AddressResult, Engine, FailureCode, Frozen, LieResult, Outcome, TipResult } from '../../src/contracts';
import { Site } from '../../src/modules/site';
import type { Recording } from '../../src/modules/site/recording';
import { createStore } from '../../src/ui';
import { snapshot } from '../../src/ui/frozen.example';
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

interface Answers { recording?: Promise<Recording> | null; tip?: Outcome<TipResult>; lie?: Outcome<LieResult>; frozen?: Outcome<Frozen> }

function open(hash: string, { recording = Promise.resolve(RECORDING), tip = ok(TIP), lie = fail('not_recorded'), frozen = fail('core_failed') }: Answers = {}) {
  window.history.replaceState(null, '', hash);
  const engine = {
    ready: vi.fn<Engine['ready']>(async () => ok({ wasmBytes: 2048 })),
    checkTip: vi.fn<Engine['checkTip']>(async () => tip),
    checkAddress: vi.fn<Engine['checkAddress']>(async (address) => (address === STRANGER ? fail('not_recorded') : ok(holds(address)))),
    checkDocument: vi.fn<Engine['checkDocument']>(async () => fail('core_failed')),
    playLie: vi.fn<Engine['playLie']>(async () => lie),
    freeze: vi.fn<Engine['freeze']>(async () => frozen),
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

describe('the source is the recording, not a server,', () => {
  const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));
  const watch = () => createStore().keep({ watch: [{ address: FIRST, note: 'Savings' }] });

  test('on the card for X, which also names the day', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    open('#check');
    await settle(1000);
    await press('Make a card for X');
    await settle(1000);
    const card = screen.getByRole('img', { name: /Parano1d is verified/ }).getAttribute('aria-label')!.replaceAll('\u00a0', ' ');
    expect(card).toContain('The recording holds 2 KB of proof from 1 January 2027');
    expect(card).not.toMatch(/the server/i);
  });

  test('in the open proof of the portfolio', async () => {
    watch();
    open('#portfolio');
    await settle(1000);
    await press('Show the proof');
    await settle(1000);
    expect(text()).toContain('In the recording');
    expect(text()).not.toMatch(/the server/i);
  });

  test('in the lab, when the address has no coins to lie about', async () => {
    const none: LieResult['honest'] = { status: 'unverified', reason: 'no_coins_named', block, checked: [], notChecked: [], facts: null };
    open('#lab', { lie: ok({ honest: none, trust, played: null }) });
    await settle(1000);
    expect(text()).toContain('The recording named no coins');
    expect(text()).not.toMatch(/the server/i);
  });

  test.each(['Certificate', 'Saved page'])('in what is taken away: %s', async (name) => {
    const files: Blob[] = [];
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array(4))));
    // jsdom makes no addresses for files and saves nothing.
    URL.createObjectURL = (data) => `blob:${files.push(data as Blob)}`;
    URL.revokeObjectURL = () => {};
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    watch();
    open('#portfolio', { frozen: ok({ file: new Uint8Array([1]), result: snapshot(), leftOut: [] }) });
    await settle(1000);
    await press(name);
    await vi.waitFor(() => expect(files).toHaveLength(1), { timeout: 4_000 });
    const file = await files[0]!.text();
    expect(file).toContain('The recording may have left coins out.');
    expect(file).not.toMatch(/the server/i);
  });
});

// @vitest-environment jsdom
import { readFileSync, readdirSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { AddressResult, DocumentResult, Engine, FailureCode, Outcome, Status, TipResult } from '../../src/contracts';
import { ReceiptsScreen } from '../../src/modules/docscreens';
import { Site } from '../../src/modules/site';
import { sideOf, type Word } from '../../src/modules/site/route';
import { stubResizeObserver } from '../../src/ui/testing';

const ADDRESS = `o1${'q'.repeat(58)}`;
/** The screen Check is known by what stands above its rows. */
const CHECK = 'No address at hand? Start with one of these.';
const NOW = 1_798_761_600;
const SECRET = /looks like a secret/;
const RECEIPT: DocumentResult = {
  kind: 'payment_receipt',
  trust: null,
  verdict: {
    status: 'well_formed', reason: 'no_verified_block', block: null, checked: ['document_form'], notChecked: [],
    facts: {
      txId: 'cd'.repeat(32), from: [ADDRESS], outputs: [{ slotIndex: 1, to: `o1${'p'.repeat(58)}`, value: 7_000_000n }],
      fee: 1_000n, claimedHeight: 300_000n, claimedTime: BigInt(NOW),
    },
  },
};

function result(status: Status = 'verified', age = 120, serverTip = 300_000n): AddressResult {
  const coins = [
    { slotIndex: 7, creationId: 1n, value: 1_000_000n },
    { slotIndex: 9, creationId: 2n, value: 500_000n },
  ];
  return {
    coins: {
      status,
      reason: status === 'rejected' ? 'state_root' : null,
      block: { height: 300_000n, hash: 'ab'.repeat(32), time: BigInt(NOW - age) },
      checked: ['state_root'],
      notChecked: ['coins_may_be_withheld'],
      facts: status === 'verified' ? { address: ADDRESS, total: 1_500_000n, coins } : null,
    },
    trust: null,
    serverTip,
  };
}

const ok = <T,>(value: T): Outcome<T> => ({ ok: true, value });
const fail = (code: FailureCode | 'not_recorded') => ({ ok: false, code, detail: 'detail' }) as Outcome<never>;

function open(answer: Outcome<AddressResult> | Promise<Outcome<AddressResult>> = ok(result()), file: Outcome<DocumentResult> = ok(RECEIPT), checkTip: Engine['checkTip'] = async () => fail('server_down')) {
  const engine = {
    ready: vi.fn<Engine['ready']>(async () => ok({ wasmBytes: 2048 })),
    checkTip: vi.fn<Engine['checkTip']>(checkTip),
    checkAddress: vi.fn<Engine['checkAddress']>(async () => answer),
    checkDocument: vi.fn<Engine['checkDocument']>(async () => file),
    playLie: vi.fn<Engine['playLie']>(async () => fail('server_down')),
    freeze: vi.fn<Engine['freeze']>(async () => fail('server_down')),
    checkFrozen: vi.fn<Engine['checkFrozen']>(async () => fail('server_down')),
  };
  render(<Site engine={engine} receipts={ReceiptsScreen} documents={({ result }) => <p>Document: {result.kind}</p>} />);
  return { engine, user: userEvent.setup() };
}

const field = () => screen.getByRole<HTMLInputElement>('textbox');
const picker = () => screen.getByLabelText('Open a file');
const go = (hash: string) => act(async () => {
  window.location.hash = hash;
  await new Promise((done) => window.addEventListener('hashchange', done, { once: true }));
});
const fact = (name: string) => screen.getByText(name, { selector: '.facts span' }).nextElementSibling;
/** The sentence that says the device has checked it. Only a verified answer has it. */
const verified = () => screen.findByText(/Your device checked/, { selector: '.found' });
const heading = (name: string) => screen.findByRole('heading', { name });

beforeEach(() => {
  // jsdom has no media queries and does not scroll.
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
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
  document.documentElement.className = '';
  window.history.replaceState(null, '', '/');
});

describe('address', () => {
  test('is checked from the keyboard and shows the total, the coins, the block and the tip', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW * 1000 });
    const { engine, user } = open();
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(field());
    await user.keyboard(`${ADDRESS}{Enter}`);

    await verified();
    expect(engine.checkAddress).toHaveBeenCalledExactlyOnceWith(ADDRESS);
    expect(window.location.hash).toBe(`#address-${ADDRESS}`);
    expect(fact('Amount')?.textContent).toBe('1.5\u00a0NOID');
    expect(fact('Amount')?.getAttribute('data-ink')).toBe('proven');
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(fact('Block')?.textContent).toBe('300\u00a0000, 2\u00a0minutes ago, at tip');
    screen.getByText('The server may have left coins out.');
  });

  test('after another is checked once each', async () => {
    const other = `o1${'p'.repeat(58)}`;
    const { engine, user } = open();
    await user.type(field(), `${ADDRESS}{Enter}`);
    await verified();
    await user.clear(field());
    await user.type(field(), `${other}{Enter}`);
    await screen.findByText(other);
    await verified();
    expect(engine.checkAddress.mock.calls).toEqual([[ADDRESS], [other]]);
  });

  test('says when the server reports a newer tip and the block is old', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW * 1000 });
    window.history.replaceState(null, '', `#address-${ADDRESS}`);
    open(ok(result('verified', 7200, 300_005n)));
    await screen.findByText(/The server reports a newer tip: block 300.005\./);
    screen.getByText(/more than an hour old/);
    screen.getByText(ADDRESS);
  });

  test('says it is checking until the engine answers', async () => {
    let answer: (outcome: Outcome<AddressResult>) => void = () => {};
    const { user } = open(new Promise((resolve) => (answer = resolve)));
    await user.type(field(), `${ADDRESS.toUpperCase()}{Enter}`);
    await screen.findByText(/Your device is checking/);
    await act(async () => answer(ok(result())));
    expect(screen.queryByText(/is checking/)).toBeNull();
    await verified();
  });

  test.each<[Status, string]>([
    ['rejected', 'It did not pass the check of your device.'],
    ['unverified', 'Your device could not check it.'],
  ])('shows no amount for a %s result', async (status, title) => {
    const { user } = open(ok(result(status)));
    await user.type(field(), `${ADDRESS}{Enter}`);
    await screen.findByText(title);
    expect(screen.queryByText(/[\d.] NOID/)).toBeNull();
    expect(screen.queryByText(/Your device checked/)).toBeNull();
    expect(document.querySelector('.face')).toBeNull();
  });

  test.each<[FailureCode | 'not_recorded', string]>([
    ['not_recorded', 'This address is not in the recorded data.'],
    ['server_down', 'The server cannot be reached.'],
    ['server_busy', 'The server is busy.'],
    ['server_answer', 'The server sent an answer that cannot be read.'],
    ['bad_address', 'This is not a valid address.'],
    ['core_failed', 'The check could not run on this device.'],
  ])('reports %s as a failure, not a verdict, and can retry', async (code, title) => {
    const { engine, user } = open(fail(code));
    await user.type(field(), `${ADDRESS}{Enter}`);
    await screen.findByText(title);
    expect(screen.queryByText(/did not pass|Your device checked/)).toBeNull();
    await user.type(field(), `${ADDRESS}{Enter}`);
    await vi.waitFor(() => expect(engine.checkAddress).toHaveBeenCalledTimes(2));
    await screen.findByText(title);
  });

  test('is not sent when it is not one', async () => {
    const { engine, user } = open();
    await user.type(field(), 'o1abc{Enter}');
    screen.getByText(/This is not an address/);
    expect(engine.checkAddress).not.toHaveBeenCalled();
  });
});

describe('secrets', () => {
  test.each([
    ['64 hex digits', 'c0'.repeat(32)],
    ['a key with a label', `secret: 0x${'C0'.repeat(32)}`],
    ['a phrase of words', 'abandon ability able about above absent absorb abstract absurd abuse access accident'],
  ])('%s is removed from the field and not sent or stored', async (_, secret) => {
    const { engine, user } = open();
    await user.click(field());
    await user.paste(secret);
    await user.keyboard('{Enter}');
    expect(field().value).toBe('');
    screen.getByText(SECRET);
    expect(window.location.hash).toBe('');
    expect(engine.checkAddress).not.toHaveBeenCalled();
    expect(engine.checkDocument).not.toHaveBeenCalled();
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
  });

  test.each([
    ['64 hex digits', 'c0'.repeat(32)],
    ['a phrase of words', 'abandon ability able about above absent absorb abstract absurd abuse access accident'],
  ])('%s in the page address are removed from it', async (_, secret) => {
    // The URL of the page encodes the spaces of a phrase.
    window.history.replaceState(null, '', `#address-${secret}`);
    const { engine } = open();
    await screen.findByText(SECRET);
    expect(window.location.hash).toBe('#check');
    expect(document.documentElement.outerHTML).not.toContain(secret);
    expect(engine.checkAddress).not.toHaveBeenCalled();
  });

  test('in a file are not given to the engine', async () => {
    const { engine, user } = open();
    await user.upload(picker(), new File([`${'c0'.repeat(32)}\n`], 'key.txt'));
    await screen.findByText(SECRET);
    expect(engine.checkDocument).not.toHaveBeenCalled();
  });
});

describe('file', () => {
  const contents = JSON.stringify({ tx: 'ab'.repeat(32) });
  const file = () => new File([contents], 'a.receipt');
  const drop = () => fireEvent.drop(window, { dataTransfer: { files: [file()], types: ['Files'] } });

  test.each(['chosen', 'dropped'])('%s goes to the engine and nowhere else, and opens its screen', async (way) => {
    const fetched = vi.fn();
    vi.stubGlobal('fetch', fetched);
    const { engine, user } = open();
    if (way === 'chosen') await user.upload(picker(), file());
    else drop();
    await screen.findByRole('button', { name: 'Keep it here' });
    // Once to learn what it is, and once by the screen that shows it.
    await vi.waitFor(() => expect(engine.checkDocument).toHaveBeenCalledTimes(2));
    for (const [bytes] of engine.checkDocument.mock.calls) expect(new TextDecoder().decode(bytes)).toBe(contents);
    expect(window.location.hash).toBe('#receipts');
    for (const call of [fetched, engine.checkAddress, engine.freeze, engine.checkFrozen, engine.playLie]) expect(call).not.toHaveBeenCalled();
    expect(localStorage).toHaveLength(0);
  });

  test.each<[DocumentResult['kind'], string]>([
    ['contract_receipt', '#contract'],
    ['contract', '#contract'],
    ['voting_recovery', '#contract'],
  ])('with a %s opens %s and is still there after another screen', async (kind, hash) => {
    open(undefined, ok({ kind, trust: null } as DocumentResult));
    drop();
    await screen.findByText(`Document: ${kind}`);
    expect(window.location.hash).toBe(hash);
    await go('#lab');
    expect(screen.queryByText(`Document: ${kind}`)).toBeNull();
    await go(hash);
    screen.getByText(`Document: ${kind}`);
  });

  test('with a payment is on the Receipts screen after another screen, and is kept only when the reader says so', async () => {
    const { user } = open();
    drop();
    await screen.findByRole('button', { name: 'Keep it here' });
    await go('#lab');
    await go('#receipts');
    expect(localStorage).toHaveLength(0);
    await user.click(await screen.findByRole('button', { name: 'Keep it here' }));
    expect(screen.queryByRole('button', { name: 'Keep it here' })).toBeNull();
    expect(localStorage).toHaveLength(1);
  });

  test('with a payment that was kept and then removed does not come back', async () => {
    const { user } = open();
    drop();
    await user.click(await screen.findByRole('button', { name: 'Keep it here' }));
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await go('#lab');
    await go('#receipts');
    await screen.findByText(/You keep no receipts here/);
    expect(screen.queryByRole('button', { name: 'Keep it here' })).toBeNull();
    // The same file given again is a new wish to see it.
    drop();
    await screen.findByRole('button', { name: 'Keep it here' });
    await go('#lab');
    await go('#receipts');
    await screen.findByRole('button', { name: 'Keep it here' });
  });

  test('dropped on the Receipts screen takes the place of the one before', async () => {
    window.history.replaceState(null, '', '#receipts');
    const { engine } = open();
    await screen.findByText(/You keep no receipts here/);
    expect(document.querySelectorAll('.sheet')).toHaveLength(1); // a sheet in a sheet has double margins
    drop();
    await vi.waitFor(() => expect(engine.checkDocument).toHaveBeenCalledTimes(2));
    fireEvent.drop(window, { dataTransfer: { files: [new File(['{"tx":"other"}'], 'b.receipt')], types: ['Files'] } });
    await vi.waitFor(() => expect(engine.checkDocument).toHaveBeenCalledTimes(4));
    expect(new TextDecoder().decode(engine.checkDocument.mock.lastCall?.[0])).toBe('{"tx":"other"}');
    expect(screen.getByRole('table', { name: 'Your receipts' }).querySelectorAll('tbody tr')).toHaveLength(1);
  });

  test('that is not a document leaves the reader where they are and says so', async () => {
    window.history.replaceState(null, '', '#lab');
    const { engine } = open(undefined, ok({ kind: 'unknown', trust: null }));
    engine.checkFrozen.mockResolvedValue(ok({
      verdict: { status: 'unverified', reason: 'not_supported_here', block: null, checked: [], notChecked: [], facts: null }, trust: null, says: null, places: [],
    }));
    drop();
    vi.mocked(window.scrollTo).mockClear();
    await screen.findByText(/This is not a receipt or a contract/);
    expect(window.location.hash).toBe('#lab');
    // The answer stands in the header, which may be far above the place where the file was dropped.
    expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0 });
  });

  const INVITE = 'Drop it anywhere. Your device reads it here.';
  const finder = () => document.getElementById('finder')!;
  const held = { dataTransfer: { types: ['Files'] } };

  test('held over the page is invited until it leaves the page or is dropped', async () => {
    open();
    const [first, second] = [document.querySelector('header')!, document.querySelector('main')!];
    fireEvent.dragEnter(first, { dataTransfer: { types: ['text/plain'] } });
    expect(finder().classList.contains('open')).toBe(false);

    fireEvent.dragEnter(first, held);
    fireEvent.dragEnter(second, held);
    fireEvent.dragLeave(first, held);
    screen.getByText(INVITE);
    expect(finder().classList.contains('open')).toBe(true);
    fireEvent.dragLeave(second, held);
    expect(finder().classList.contains('open')).toBe(false);

    fireEvent.dragEnter(first, held);
    drop();
    expect(finder().classList.contains('open')).toBe(false);
    await screen.findByRole('button', { name: 'Keep it here' });
  });

  test('held over the page and taken away leaves the answer that was there', async () => {
    const { user } = open();
    await user.type(field(), 'o1abc');
    fireEvent.dragEnter(window, held);
    screen.getByText(INVITE);
    expect(screen.queryByText(/This is not an address/)).toBeNull();
    fireEvent.dragLeave(window, held);
    screen.getByText(/This is not an address/);
    expect(screen.queryByText(INVITE)).toBeNull();
  });

  test('that the receipts screen holds and does not keep comes back after another screen, until it lets it go', async () => {
    window.history.replaceState(null, '', '#receipts');
    const pasted = new Uint8Array([1, 2, 3]);
    const engine = { checkTip: async () => fail('server_down') } as Partial<Engine> as Engine;
    render(
      <Site
        engine={engine} documents={() => null}
        receipts={({ file, hold }) => (
          <>
            <p>Held: {file?.length ?? 'nothing'}</p>
            <button type="button" onClick={() => hold(pasted)}>Hold</button>
            <button type="button" onClick={() => hold(null)}>Let go</button>
          </>
        )}
      />,
    );
    for (const [name, text] of [['Hold', 'Held: 3'], ['Let go', 'Held: nothing']] as const) {
      fireEvent.click(screen.getByRole('button', { name }));
      await go('#lab');
      await go('#receipts');
      screen.getByText(text);
    }
  });

  test('that could not be checked shows why', async () => {
    const { user } = open(undefined, fail('server_down'));
    await user.upload(picker(), file());
    await screen.findByText('The server cannot be reached. Nothing was checked.');
  });

  test('does not call the reader back from the screen they went to meanwhile', async () => {
    const { engine } = open();
    let answer: (outcome: Outcome<DocumentResult>) => void = () => {};
    engine.checkDocument.mockReturnValue(new Promise((done) => (answer = done)));
    drop();
    await screen.findByText('Checking…');
    await go('#lab');
    expect(screen.queryByText('Checking…')).toBeNull();
    await act(async () => answer(ok(RECEIPT)));
    expect(window.location.hash).toBe('#lab');
    await heading('Lie lab');
  });
});

describe('routes', () => {
  test.each([
    ['', CHECK, 'Origo app'],
    ['#check', CHECK, 'Origo app'],
    ['#portfolio', 'Portfolio', 'Portfolio – Origo'],
    ['#receipts', 'Your receipts', 'Receipts – Origo'],
    ['#contract', 'Contract', 'Contract – Origo'],
    ['#developers', 'Developers', 'Developers – Origo'],
    ['#lab', 'Lie lab', 'Lie lab – Origo'],
    ['#proof', 'Frozen proof', 'Frozen proof – Origo'],
  ])('"%s" opens %s', async (hash, name, title) => {
    window.history.replaceState(null, '', `/app/${hash}`);
    open();
    await heading(name);
    expect(document.title).toBe(title);
    expect(window.location.hash).toBe(hash);
  });

  test.each(['#vaults', '#vaults-funds', '#vaults-exchange', '#vaults-pools', '#vaults-votes', '#name', '#name-mira', '#nothing', '#constructor', '#/address/'])('%s leads to Check', async (hash) => {
    open();
    await go('#lab');
    await go(hash);
    await heading(CHECK);
    expect(window.location.hash).toBe('#check');
  });

  test('#find- opens an address, and the search explains any other text', async () => {
    window.history.replaceState(null, '', `#find-${ADDRESS.toUpperCase()}`);
    const { engine } = open();
    await verified();
    expect(window.location.hash).toBe(`#address-${ADDRESS}`);
    expect(engine.checkAddress).toHaveBeenCalledExactlyOnceWith(ADDRESS);
    await go('#find-100%25%20mine');
    screen.getByText('This is not an address or a receipt.');
    expect(field().value).toBe('100% mine');
    expect(window.location.hash).toBe('#check');
  });

  test('the way back returns to the screen before', async () => {
    const { user } = open();
    await user.click(screen.getByRole('link', { name: 'Receipts' }));
    await heading('Your receipts');
    expect(screen.getByRole('link', { name: 'Receipts' }).getAttribute('aria-current')).toBe('page');
    await user.click(screen.getByRole('link', { name: 'Lie lab' }));
    await heading('Lie lab');
    act(() => window.history.back());
    await heading('Your receipts');
    expect(screen.getByRole('link', { name: 'Lie lab' }).getAttribute('aria-current')).toBeNull();
  });

  test.each<[Word, Word, 1 | -1]>([
    ['check', 'portfolio', 1], ['portfolio', 'check', -1],
    ['portfolio', 'receipts', 1], ['receipts', 'lab', 1], ['developers', 'lab', -1],
    ['developers', 'address', 1], ['address', 'developers', -1], ['proof', 'check', -1],
    ['lab', 'vaults', 1], ['developers', 'vaults', 1],
  ])('the way from %s to %s has the side %i', (from, to, side) => {
    expect(sideOf(from, to)).toBe(side);
  });

  test('no screen is changed by a transition of the browser', () => {
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((name) => /\.(tsx?|css|html)$/.test(name));
    expect(files.length).toBeGreaterThan(50);
    expect(files.filter((name) => /startViewTransition|view-transition/.test(readFileSync(`src/${name}`, 'utf8')))).toEqual([]);
  });
});

describe('the last block', () => {
  const tipAt = (height: bigint, status: Status = 'verified', serverTip = height): Outcome<TipResult> =>
    ok({
      block: { status, reason: null, block: { height, hash: 'ab'.repeat(32), time: BigInt(NOW) }, checked: [], notChecked: [], facts: null },
      trust: null,
      serverTip,
      cost: { headers: 1, bytes: 1, milliseconds: 1 },
    } as unknown as TipResult);
  const mark = () => screen.getByRole('link', { name: /^Origo\. / });
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  /** Every check takes `ms` of the fake time. */
  async function follow(ms: number, answers: Outcome<TipResult>[] = []) {
    vi.useFakeTimers();
    let running = 0;
    let most = 0;
    const checkTip = vi.fn<Engine['checkTip']>(async () => {
      most = Math.max(most, ++running);
      await new Promise((done) => setTimeout(done, ms));
      running--;
      return answers.shift() ?? tipAt(100n);
    });
    const { engine } = open(undefined, undefined, checkTip);
    await pass(0);
    return { checkTip: engine.checkTip, most: () => most };
  }
  const network = (on: boolean) => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(on);
    return act(async () => void window.dispatchEvent(new Event(on ? 'online' : 'offline')));
  };
  const show = (state: DocumentVisibilityState) => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
    return act(async () => void document.dispatchEvent(new Event('visibilitychange')));
  };

  test('is checked again 30 seconds after a short check', async () => {
    const { checkTip } = await follow(100);
    await pass(100);
    expect(mark().getAttribute('aria-label')).toBe('Origo. Block 100 is checked on this device');
    await pass(29_999);
    expect(checkTip).toHaveBeenCalledTimes(1);
    await pass(1);
    expect(checkTip).toHaveBeenCalledTimes(2);
  });

  test('is checked again after ten durations of a long check, never twice at once', async () => {
    const { checkTip, most } = await follow(8000);
    await network(true);
    await show('visible');
    await pass(8000 + 79_999);
    expect(checkTip).toHaveBeenCalledTimes(1);
    await pass(1);
    expect(checkTip).toHaveBeenCalledTimes(2);
    await pass(500_000);
    expect(most()).toBe(1);
  });

  test('is the word of the server first, and then of this device', async () => {
    await follow(0, [tipAt(100n), tipAt(101n)]);
    await pass(30_001);
    expect(mark().querySelector('[data-ink=server]')?.textContent).toBe('1');
    expect(mark().getAttribute('aria-label')).toContain('Block 100 ');
    await pass(580);
    expect(mark().getAttribute('aria-label')).toContain('Block 101 ');
  });

  test.each<[string, Outcome<TipResult>]>([
    ['is down', fail('server_down')],
    ['is behind', tipAt(90n)],
    ['lies', tipAt(200n, 'rejected')],
  ])('stays when the server %s', async (_, answer) => {
    const { checkTip } = await follow(0, [tipAt(100n), answer]);
    await pass(31_000);
    expect(checkTip).toHaveBeenCalledTimes(2);
    expect(mark().getAttribute('aria-label')).toContain('Block 100 ');
  });

  test('is not shown before it is verified', async () => {
    await follow(0, [tipAt(100n, 'unverified')]);
    expect(mark().getAttribute('aria-label')).toBe('Origo. Your device is checking the chain');
  });

  test('stays without a network, and nobody is asked until it is back', async () => {
    const { checkTip } = await follow(0);
    await network(false);
    expect(document.documentElement.classList.contains('alone')).toBe(true);
    screen.getByText('There is no network. A receipt still works.');
    await pass(100_000);
    expect(checkTip).toHaveBeenCalledTimes(1);
    expect(mark().getAttribute('aria-label')).toContain('Block 100 ');
    await network(true);
    expect(document.documentElement.classList.contains('alone')).toBe(false);
    expect(checkTip).toHaveBeenCalledTimes(2);
  });

  test('is not asked for while the page is hidden', async () => {
    const { checkTip } = await follow(0);
    await show('hidden');
    await pass(100_000);
    expect(checkTip).toHaveBeenCalledTimes(1);
    await show('visible');
    expect(checkTip).toHaveBeenCalledTimes(2);
  });

  test('is not asked for once the page is gone', async () => {
    const { checkTip } = await follow(0);
    cleanup();
    await pass(100_000);
    expect(checkTip).toHaveBeenCalledTimes(1);
  });
});

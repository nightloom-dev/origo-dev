// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { AddressResult, DocumentResult, Engine, FailureCode, Outcome, Status } from '../../src/contracts';
import { Site } from '../../src/modules/site';

const ADDRESS = `o1${'q'.repeat(58)}`;
const NOW = 1_798_761_600;
const SECRET = /looks like a secret/;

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
const fail = (code: FailureCode): Outcome<never> => ({ ok: false, code, detail: 'detail' });

function open(answer: Outcome<AddressResult> | Promise<Outcome<AddressResult>> = ok(result()), file = ok<DocumentResult>({ kind: 'unknown', trust: null })) {
  const engine = {
    ready: vi.fn<Engine['ready']>(async () => ok({ wasmBytes: 2048 })),
    checkTip: vi.fn<Engine['checkTip']>(async () => fail('server_down')),
    checkAddress: vi.fn<Engine['checkAddress']>(async () => answer),
    checkDocument: vi.fn<Engine['checkDocument']>(async () => file),
    playLie: vi.fn<Engine['playLie']>(async () => fail('server_down')),
    freeze: vi.fn<Engine['freeze']>(async () => fail('server_down')),
    checkFrozen: vi.fn<Engine['checkFrozen']>(async () => fail('server_down')),
  };
  render(<Site engine={engine} documents={({ result }) => <p>Document: {result.kind}</p>} />);
  return { engine, user: userEvent.setup() };
}

const field = () => screen.getByRole<HTMLInputElement>('textbox');
const heading = (name: string) => screen.findByRole('heading', { name });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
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

    await heading('Verified on this device');
    expect(engine.checkAddress).toHaveBeenCalledExactlyOnceWith(ADDRESS);
    expect(window.location.hash).toBe(`#/address/${ADDRESS}`);
    screen.getByText('1.5 NOID');
    expect(screen.getAllByRole('row')).toHaveLength(3);
    screen.getByText('Block 300 000, 2 minutes ago');
    screen.getByText('At the tip the server reports.');
    screen.getByText('The server may have left coins out.');
  });

  test('after another is checked once each', async () => {
    const other = `o1${'p'.repeat(58)}`;
    const { engine, user } = open();
    await user.type(field(), `${ADDRESS}{Enter}`);
    await heading('Verified on this device');
    await user.clear(field());
    await user.type(field(), `${other}{Enter}`);
    await screen.findByText(other);
    await heading('Verified on this device');
    expect(engine.checkAddress.mock.calls).toEqual([[ADDRESS], [other]]);
  });

  test('says when the server reports a newer tip and the block is old', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW * 1000 });
    window.history.replaceState(null, '', `#/address/${ADDRESS}`);
    open(ok(result('verified', 7200, 300_005n)));
    await screen.findByText('The server reports a newer tip: block 300 005.');
    screen.getByText(/more than an hour old/);
    expect(field().value).toBe(ADDRESS);
  });

  test('says it is checking until the engine answers', async () => {
    let answer: (outcome: Outcome<AddressResult>) => void = () => {};
    const { user } = open(new Promise((resolve) => (answer = resolve)));
    await user.type(field(), `${ADDRESS.toUpperCase()}{Enter}`);
    await screen.findByText('Checking…');
    await act(async () => answer(ok(result())));
    expect(screen.queryByText('Checking…')).toBeNull();
    await heading('Verified on this device');
  });

  test.each<[Status, string]>([
    ['rejected', 'Forged or damaged'],
    ['unverified', 'Not checked'],
  ])('shows no amount for a %s result', async (status, title) => {
    const { user } = open(ok(result(status)));
    await user.type(field(), `${ADDRESS}{Enter}`);
    await heading(title);
    expect(screen.queryByText(/[\d.] NOID/)).toBeNull();
    expect(screen.queryByText(/Verified on this device/)).toBeNull();
  });

  test.each<[FailureCode, string]>([
    ['server_down', 'The server cannot be reached.'],
    ['server_busy', 'The server is busy.'],
    ['server_answer', 'The server sent an answer that cannot be read.'],
    ['bad_address', 'This is not a valid address.'],
    ['core_failed', 'The check could not run on this device.'],
  ])('reports %s as a failure, not a verdict, and can retry', async (code, title) => {
    const { engine, user } = open(fail(code));
    await user.type(field(), `${ADDRESS}{Enter}`);
    await heading(title);
    expect(screen.queryByText(/Forged|Verified on/)).toBeNull();
    await user.type(field(), '{Enter}');
    await heading(title);
    expect(engine.checkAddress).toHaveBeenCalledTimes(2);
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
    window.history.replaceState(null, '', `#/address/${secret}`);
    const { engine } = open();
    await screen.findByText(SECRET);
    expect(window.location.hash).toBe('#/');
    expect(engine.checkAddress).not.toHaveBeenCalled();
  });

  test('in a file are not given to the engine', async () => {
    const { engine, user } = open();
    await user.upload(screen.getByLabelText(/choose a file/), new File([`${'c0'.repeat(32)}\n`], 'key.txt'));
    await screen.findByText(SECRET);
    expect(engine.checkDocument).not.toHaveBeenCalled();
  });
});

describe('file', () => {
  const contents = JSON.stringify({ tx: 'ab'.repeat(32) });

  test.each(['chosen', 'dropped'])('%s goes to the engine and to the screen for documents', async (way) => {
    const { engine, user } = open();
    const file = new File([contents], 'a.receipt');
    if (way === 'chosen') await user.upload(screen.getByLabelText(/choose a file/), file);
    else fireEvent.drop(window, { dataTransfer: { files: [file], types: ['Files'] } });
    await screen.findByText('Document: unknown');
    expect(new TextDecoder().decode(engine.checkDocument.mock.calls[0]?.[0])).toBe(contents);
    expect(window.location.hash).toBe('#/document');
  });

  test('that could not be checked shows why', async () => {
    const { user } = open(undefined, fail('server_down') as never);
    await user.upload(screen.getByLabelText(/choose a file/), new File([contents], 'a.receipt'));
    await heading('The server cannot be reached.');
  });
});

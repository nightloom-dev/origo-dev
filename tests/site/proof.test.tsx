// @vitest-environment jsdom
// The screen with the real engine and the real core: the file is made from a small network, whose server is then off.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Engine, FrozenResult, Outcome } from '../../src/contracts';
import { Site } from '../../src/modules/site';
import { ProofScreen } from '../../src/modules/site/proof';
import { snapshot } from '../../src/ui/frozen.example';
import { stubResizeObserver } from '../../src/ui/testing';
import { ADDRESS, TIP, contract, network, real } from '../engine/network';

const SHOP = real.decodeContract(contract(900n)).facts!.address;
const PLACES = [{ name: 'Savings', address: ADDRESS }, { name: 'Shop', address: SHOP }];

const text = (selector: string) => document.querySelector(selector)?.textContent?.replace(/\s+/g, ' ');
const said = (words: string) => vi.waitFor(() => expect(text('.said')).toBe(words), 15_000);
const found = (words: RegExp) => vi.waitFor(() => expect(text('.found')).toMatch(words), 15_000);
const ink = (selector: string) => document.querySelector(selector)?.closest('[data-ink]')?.getAttribute('data-ink');
const row = (name: string) => screen.getByRole('rowheader', { name }).closest('tr')!;
const fact = (name: string) => screen.getByText(name, { selector: '.facts span' }).nextElementSibling?.textContent?.replace(/\s/g, ' ');
const drop = (bytes: Uint8Array) =>
  fireEvent.drop(document.body, { dataTransfer: { files: [new File([new Uint8Array(bytes)], 'proof.json')], types: ['Files'] } });

/** The site after its server has gone, and a file that was made before that. */
async function offline() {
  const net = network({ others: { [SHOP]: [5n] } });
  const outcome = await net.engine.freeze(PLACES);
  if (!outcome.ok || !outcome.value.file) throw new Error('no file');
  const { file } = outcome.value;
  net.requests.length = 0;
  const fail = async () => ({ ok: false, code: 'server_down', detail: '' }) as const;
  const engine: Engine = { ...net.engine, checkTip: fail };
  render(<Site engine={engine} receipts={() => null} documents={() => null} />);
  const spoiled = (from: string, to: string) => {
    const before = new TextDecoder().decode(file);
    expect(before).toContain(from);
    return new TextEncoder().encode(before.replace(from, to));
  };
  return { file, spoiled, requests: net.requests, user: userEvent.setup() };
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('scrollTo', vi.fn());
  stubResizeObserver();
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a frozen proof that is dropped on the page', () => {
  test('is black without a single request, and names who was trusted', async () => {
    const { file, requests, user } = await offline();
    drop(file);
    await said('2 places held this much NOID.');
    expect(window.location.hash).toBe('#proof');
    expect(text('.found')).toMatch(new RegExp(`^Your device checked it at block ${TIP}\\.`));
    expect(ink('.said')).toBe('proven');
    for (const name of ['All together', 'Savings', 'Shop']) expect(row(name).getAttribute('data-ink')).toBe('proven');
    expect(requests).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Show the proof' }));
    expect(text('.track.proof')).toMatch(/a checkpoint signed by test on/);
    within(document.querySelector<HTMLElement>('.track.proof')!).getByRole('heading', { name: 'The file says' });
    expect(document.body.textContent).not.toContain('The server sent');
    expect(document.body.textContent).not.toContain('from block 0');
    expect(text('body')).toMatch(/names are the words of whoever made the file/);
  });

  test('with a changed amount is refused with the reason, and what is right in it stays', async () => {
    const { file, spoiled, user } = await offline();
    drop(file);
    await said('2 places held this much NOID.');
    drop(spoiled('"value":"5"', '"value":"5000000"'));
    await said('The file says this much NOID was there.');
    await found(/could verify only 0\.0001\. The coin data does not match the state of the block\./);
    expect(ink('.said')).toBe('server');
    expect(row('All together').getAttribute('data-ink')).toBe('server');
    expect(row('Savings').getAttribute('data-ink')).toBe('proven');
    within(row('Shop')).getByText('This one does not hold');
    expect(document.body.textContent).not.toMatch(/Your device checked it/);

    await user.click(within(row('Savings')).getByRole('button', { name: /Savings/ }));
    await said('“Savings” held this much NOID.');
  });

  test('that is cut short is called a part', async () => {
    const { file } = await offline();
    drop(file.subarray(0, file.length - 9));
    await said('This is not a frozen proof, or only a part of one.');
    expect(ink('.found')).toBe('device');
  });

  test('that is damaged says that it cannot be read', async () => {
    const { spoiled } = await offline();
    drop(spoiled('"value":"5"', '"value":"five"'));
    await said('The file holds no proof that can be read.');
    expect(ink('.said')).toBe('server');
    expect(screen.queryByRole('table')).toBeNull();
  });

  test('of a later version says so and accuses nobody', async () => {
    const { spoiled } = await offline();
    drop(spoiled('"version":1', '"version":2'));
    await said('This file is newer than this page.');
    expect(ink('.found')).toBe('device');
  });

  test('that is something else leaves the reader where they are', async () => {
    await offline();
    drop(new TextEncoder().encode('{"hello":"world"}'));
    await screen.findByText(/This is not a receipt or a contract, a frozen proof or a vault file/, undefined, { timeout: 15_000 });
    expect(window.location.hash).not.toBe('#proof');
  });
});

describe('the screen', () => {
  const show = (outcome?: Outcome<FrozenResult>) => render(<ProofScreen opened={{ file: new Uint8Array(1), outcome }} />);

  test('without a file says where to drop one', () => {
    render(<ProofScreen />);
    expect(text('.said')).toBe('There is no frozen proof here yet.');
    expect(screen.queryByRole('table')).toBeNull();
  });

  test('says nothing about the amount while the file is being checked', () => {
    show();
    expect(text('.found')).toBe('Your device is checking every path in it.');
    screen.getByRole('button', { name: /The amount is not known/ });
    expect(ink('.said')).toBe('server');
  });

  test('of a check that did not run claims nothing', () => {
    show({ ok: false, code: 'core_failed', detail: '' });
    expect(text('.said')).toBe('Nobody has checked this file yet.');
    expect(text('.found')).toBe('The check could not run on this device.');
  });

  test('writes out an amount that the drawn number cuts off', () => {
    show({ ok: true, value: snapshot() });
    expect(fact('Exactly')).toBe('1 284 500.25 NOID');
  });

  test('says "from block 0" only when the whole history is proven', () => {
    show({ ok: true, value: { ...snapshot(), trust: { kind: 'history_step', height: 486325n } } });
    expect(text('.track.proof')).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Show the proof' }));
    expect(text('.track.proof')).toMatch(/holds from block 0/);
  });

  test('is not black when nothing confirms the block', () => {
    const value = snapshot(undefined, 'well_formed');
    show({ ok: true, value });
    expect(text('.said')).toBe('The file says this much NOID was there.');
    expect(ink('.said')).toBe('server');
    expect(ink('.found')).toBe('device');
  });
});

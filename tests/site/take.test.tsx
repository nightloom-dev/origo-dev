// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Engine, Frozen, FrozenResult, Outcome } from '../../src/contracts';
import { Site } from '../../src/modules/site';
import { createStore } from '../../src/ui';
import { place, snapshot } from '../../src/ui/frozen.example';
import { stubResizeObserver } from '../../src/ui/testing';

const [A, B] = ['q', 'p'].map((letter) => `o1${letter.repeat(58)}`) as [string, string];
// Copied: the arrays of the encoder are of another realm than those of the page here.
const bytes = (text: string) => new Uint8Array(new TextEncoder().encode(text));
const FILE = bytes('{"format":"origo-frozen-proof"}');
const RECEIPT = bytes('{"receipt":1}');
const PASSWORD = 'correct horse';
const SLOW = { timeout: 4_000 };

let saved: { name: string; data: Blob }[];
const last = () => vi.waitFor(() => expect(saved).toHaveLength(1), SLOW).then(() => saved[0]!);

const made = (result: FrozenResult = snapshot(), leftOut: string[] = []): Outcome<Frozen> =>
  ({ ok: true, value: { file: result.verdict.status === 'verified' ? FILE : null, result, leftOut } });

function open(answer: Outcome<Frozen> = made()) {
  const down = async () => ({ ok: false, code: 'server_down', detail: '' }) as const;
  const freeze = vi.fn<Engine['freeze']>(async () => answer);
  const engine: Engine = { ready: down, checkTip: down, checkAddress: down, checkDocument: down, playLie: down, checkFrozen: down, freeze };
  window.history.replaceState(null, '', '#portfolio');
  render(<Site engine={engine} receipts={() => null} documents={() => null} />);
  return { freeze, user: userEvent.setup() };
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const status = (words: RegExp) => vi.waitFor(() => expect(screen.getAllByRole('status').map((el) => el.textContent?.replace(/\s/g, ' ')).join('|')).toMatch(words), SLOW);
const keep = () => createStore().keep({ watch: [{ address: A, note: 'Savings' }, { address: B, note: 'Café' }], receipts: [{ file: RECEIPT, note: 'Rent' }] });
const write = (label: string | RegExp, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } });

beforeEach(() => {
  saved = [];
  const blobs = new Map<string, Blob>();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array(4))));
  stubResizeObserver();
  Element.prototype.scrollIntoView = vi.fn();
  // jsdom makes no addresses for files and saves nothing.
  URL.createObjectURL = (data) => {
    blobs.set(`blob:${blobs.size}`, data as Blob);
    return `blob:${blobs.size - 1}`;
  };
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, data: blobs.get(this.href)! });
  });
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('a file to take away', () => {
  test('is the very proof that the engine made, of every place', async () => {
    keep();
    const { freeze } = open();
    press('Frozen proof');
    const { name, data } = await last();
    expect(name).toBe('origo-block-486325.json');
    expect(new Uint8Array(await data.arrayBuffer())).toEqual(FILE);
    expect(freeze).toHaveBeenCalledExactlyOnceWith([{ name: 'Savings', address: A }, { name: 'Café', address: B }]);
  });

  test('as a table has exact amounts and no price', async () => {
    keep();
    open(made(snapshot([place('Savings', 'q', 1_284_000_000_001n), place('=HYPERLINK("x"), or so', 'p', 500_250_000n)])));
    press('Table for taxes');
    const { name, data } = await last();
    expect(name).toBe('origo-block-486325.csv');
    expect(await data.text()).toBe([
      'address,note,amount_noid,slot,creation_id,proven_at_block,proven_at_date',
      `${A},Savings,1284000.000001,7,1,486325,2027-01-15`,
      `${B},"'=HYPERLINK(""x""), or so",500.25,7,1,486325,2027-01-15`,
      '',
    ].join('\n'));
  });

  test.each([
    ['Certificate', 'pdf', /^%PDF-/],
    ['Saved page', 'html', /^<!DOCTYPE html>[^]*Savings[^]*Save the frozen proof/],
  ])('as a %s is made from the same proof', async (row, kind, begins) => {
    keep();
    open();
    press(row);
    const { name, data } = await last();
    expect(name).toBe(`origo-block-486325.${kind}`);
    expect(await data.text()).toMatch(begins);
  });

  test('names the places that are not in it', async () => {
    keep();
    open(made(snapshot([place('Savings', 'q', 5_000_000n)]), [B]));
    press('Frozen proof');
    await status(/Not in it: “Café”\. The server named no coins there\./);
  });

  test.each<[string, Outcome<Frozen>, RegExp]>([
    ['the server is down', { ok: false, code: 'server_down', detail: '' }, /The server cannot be reached\. Nothing was saved\./],
    ['the server lies', made(snapshot(undefined, 'rejected')), /false proof\. The coin data does not match the state of the block\. Nothing was saved\./],
    ['the block is not confirmed', made(snapshot(undefined, 'well_formed')), /Nothing was saved\./],
  ])('is not made when %s', async (_, answer, words) => {
    keep();
    open(answer);
    for (const row of ['Frozen proof', 'Certificate', 'Table for taxes']) {
      press(row);
      await status(words);
      await act(async () => {});
    }
    expect(saved).toEqual([]);
  });
});

describe('a vault file', () => {
  async function pack() {
    keep();
    open();
    press('Pack a vault file');
    write('A password, 10 letters or more', PASSWORD);
    write('The same once more', PASSWORD);
    press('Lock it and save');
    const { name, data } = await last();
    expect(name).toBe('my.noidvault');
    await status(/2 addresses, 0 contracts and 1 receipt are in the file/);
    cleanup();
    localStorage.clear();
    return new File([data], name);
  }

  test('asks for a long password, twice the same', async () => {
    keep();
    open();
    press('Pack a vault file');
    expect(document.activeElement?.id).toBe('vault-password');
    write('A password, 10 letters or more', 'short');
    press('Lock it and save');
    await status(/Make it 10 letters or longer/);
    write('A password, 10 letters or more', PASSWORD);
    press('Lock it and save');
    await status(/The two are not the same/);
    expect(saved).toEqual([]);
  });

  test('brings back the same list in another browser, and only with its password', async () => {
    const file = await pack();
    const { user } = open();
    await user.upload(screen.getByLabelText('Open a vault file', { selector: 'input' }), file);
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('open-password'));
    write('The password of my.noidvault', 'wrong password');
    press('Open it');
    await status(/This password does not open it/);
    expect(createStore().lists().watch).toEqual([]);
    write('The password of my.noidvault', PASSWORD);
    press('Open it');
    await status(/2 addresses and 1 receipt are back/);
    expect(createStore().lists()).toEqual({
      watch: [{ address: A, note: 'Savings' }, { address: B, note: 'Café' }], contracts: [], receipts: [{ file: RECEIPT, note: 'Rent' }],
    });
  }, 20_000);

  test('that is dropped on another screen opens in the portfolio, and what is here keeps its name', async () => {
    const file = await pack();
    createStore().keep({ watch: [{ address: B, note: 'My café' }] });
    open();
    await act(async () => {
      window.location.hash = '#lab';
      await new Promise((done) => window.addEventListener('hashchange', done, { once: true }));
    });
    fireEvent.drop(document.body, { dataTransfer: { files: [file], types: ['Files'] } });
    await screen.findByLabelText('The password of this vault file');
    expect(window.location.hash).toBe('#portfolio');
    write('The password of this vault file', PASSWORD);
    press('Open it');
    await status(/1 address and 1 receipt are back/);
    expect(createStore().lists().watch).toEqual([{ address: B, note: 'My café' }, { address: A, note: 'Savings' }]);
  }, 20_000);

  test('that is no vault file is not asked for a password', async () => {
    const { user } = open();
    await user.upload(screen.getByLabelText('Open a vault file', { selector: 'input' }), new File(['{}'], 'my.noidvault'));
    await status(/This is not a vault file/);
    expect(screen.queryByLabelText(/The password of/)).toBeNull();
  });
});

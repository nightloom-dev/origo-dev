// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { AddressResult, Caveat, ContractFacts, DocumentResult, Engine, Outcome, Reason, Status, TipResult, Trust } from '../../src/contracts';
import { ContractScreen, DocumentScreen } from '../../src/modules/docscreens';
import { createStore } from '../../src/ui';
import { stubResizeObserver } from '../../src/ui/testing';

/** The second of January in UTC, so the year is the same in every time zone. */
const NOW = 1_798_848_000;
const ADDRESS = `o1${'c'.repeat(58)}`;
const A = `o1${'a'.repeat(58)}`;
const B = `o1${'e'.repeat(58)}`;
const C = `o1${'d'.repeat(58)}`;
const OPENS = 508_000n;
const CHECKPOINT: Trust = { kind: 'checkpoint', publisher: 'nightloom', publishedAt: BigInt(NOW), height: 486_000n };
const block = (height: bigint) => ({ height, hash: 'ab'.repeat(32), time: BigInt(NOW - 60) });
const CLOSED = 486_325n;

type Rules = ContractFacts['rules'];
/** The rules in the order the core gives them. `steps`: the program, each step with the number it carries. */
function terms(template: string | null, [claim, payee, recovery]: [string, string, string], modes: string[], numbers: Partial<Record<'fee' | 'least' | 'most' | 'state0' | 'state1', number>>, steps: number[] = []): ContractFacts {
  const rule = (op: string, ...args: (string | number | bigint)[]) => ({ op, args: args.map(String) });
  const rules: Rules = [
    rule('claim_authority', claim), rule('claim_recipient', payee), rule('deadline', OPENS),
    rule('recovery_authority', recovery), rule('recovery_recipient', recovery), ...modes.map((mode) => rule(mode)),
    rule('max_fee', numbers.fee ?? 5), rule('min_retained', numbers.least ?? 0), rule('max_payout', numbers.most ?? 0),
    rule('state0', numbers.state0 ?? 0), rule('state1', numbers.state1 ?? 0),
    ...steps.map((carried, step) => rule('add', step, 'state0', 'state0', 'one', 'always', carried)),
  ];
  return { address: ADDRESS, template, parties: [...new Set([claim, payee, recovery])], unlockHeight: template && template !== 'refundable_payment' ? OPENS : null, rules };
}
const PAYS = ['claim_continue', 'recovery_close'];
const VAULT = terms('timelocked_vault', [A, A, A], ['recovery_close'], {});
const REFUND = terms('refundable_payment', [B, B, A], ['claim_close', 'recovery_close'], {});
const SCHEDULE = { least: 5, most: 2_000_000, state1: 490_000 };
const RECURRING = terms('recurring_payment', [B, B, A], PAYS, SCHEDULE, [0, 2_000_000, 0, 2880]);
const TRANCHES = terms('tranche_vesting', [A, A, A], PAYS, SCHEDULE, [0, 2_000_000, 0, 2880]);

const budget = (template: string | null) => terms(template, [B, C, A], PAYS, { least: 5, most: 2_000_000, state0: 10_000_000, state1: 489_000 }, [486_120, 0, 0, 10_000_000, 2880]);

function coins(status: Status, reason: Reason | null = null, height = CLOSED, trust: Trust | null = CHECKPOINT): AddressResult {
  const facts = status === 'verified' ? { address: ADDRESS, total: 138_000_500_000n, coins: [{ slotIndex: 7, creationId: 1n, value: 138_000_500_000n }] }
    : reason === 'no_coins_named' ? { address: ADDRESS, total: 0n, coins: [] } : null;
  const notChecked: Caveat[] = ['coins_may_be_withheld'];
  return { trust, serverTip: height, coins: { status, reason, block: status === 'verified' ? block(height) : null, checked: ['state_root'], notChecked, facts } };
}
const contract = (facts: ContractFacts, at: AddressResult | null): DocumentResult => ({
  kind: 'contract', trust: at?.trust ?? null, coins: at,
  verdict: { status: 'well_formed', reason: 'no_verified_block', block: null, checked: ['document_form', 'contract_address'], notChecked: ['main_chain_not_checked'], facts },
});
const unread = (status: Status, reason: Reason): DocumentResult => ({
  kind: 'contract', trust: null, coins: null, verdict: { status, reason, block: null, checked: [], notChecked: [], facts: null },
});
/** A file of a vote: the vault in it, whatever else the file says. */
const vote = (at: AddressResult | null): DocumentResult => ({
  kind: 'voting_recovery', trust: at?.trust ?? null, coins: at,
  verdict: {
    status: 'well_formed', reason: 'no_verified_block', block: null, checked: ['document_form', 'contract_address'], notChecked: ['main_chain_not_checked'],
    facts: { contract: VAULT, unlockHeight: OPENS, returnAddress: A },
  },
});
const tipAt = (height: bigint): TipResult => ({
  block: { status: 'verified', reason: null, block: block(height), checked: [], notChecked: [], facts: null },
  trust: CHECKPOINT, serverTip: height, cost: { headers: 1, bytes: 1, milliseconds: 1 },
});

const flat = (text: string) => text.replace(/\s+/g, ' ');
const words = (selector: string) => flat((document.querySelector(selector) ?? expect.fail(`no ${selector}`)).textContent);
const page = () => flat(document.body.textContent);
const fact = (name: string) => screen.getByText(name, { selector: '.facts span' }).nextElementSibling ?? expect.fail(name);
const told = (name: string) => [flat(fact(name).textContent), fact(name).getAttribute('data-ink')];
/** What the table says to a question, and where in the file that stands. */
const row = (name: string) => [...(screen.getByText(name, { selector: 'tr.still th span' }).closest('tr')?.querySelectorAll('td') ?? [])].map((cell) => flat(cell.textContent));
const black = () => [...document.querySelectorAll('[data-ink=proven]')].filter((el) => el.textContent);
const settle = () => act(() => vi.advanceTimersByTimeAsync(2000));
const press = async (name: string) => { fireEvent.click(screen.getByRole('button', { name })); await settle(); };
const show = (facts: ContractFacts, at: AddressResult | null) => render(<DocumentScreen result={contract(facts, at)} />);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW * 1000 });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  stubResizeObserver();
  vi.stubGlobal('innerWidth', 1440);
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('when it opens', () => {
  test('coins proven at its address: how many blocks are left, all of it black', async () => {
    show(VAULT, coins('verified'));
    expect(words('.said')).toBe('This lock opens in this many blocks.');
    expect(words('.found')).toBe('Your device read the terms. Nobody can change them.');
    expect(words('.big .sr')).toBe('21 675 blocks');
    expect(told('Inside')).toEqual(['138 000.5 NOID', 'proven']);
    // 21 675 blocks of 30 seconds after the block of 23:59 UTC.
    expect(row('When does it open?')).toEqual([expect.stringMatching(/^At block 508 000\. At a block every 30 seconds that is about 9 January, \d\d:\d\d, in 7 days 12 hours\.$/), 'bytes 602 to 609']);
    expect(row('What is inside?')).toEqual(['138 000.5 NOID, proven at block 486 325, 1 minute ago.', '1 slot']);
    expect(words('.note')).toBe('Your device checked it, trusting nightloom for block 486 000. The server may have left coins out.');
    await press('Show the proof');
    expect(words('.proof')).toContain('Contract address against its rulesmade here out of the terms: o1cccccc…cccccc');
    expect(words('.proof')).toContain('Checkpointblock 486 000, signed by nightloom');
    expect(words('.proof h3')).toBe('The file and the server say');
  });

  test('the block is already there: the other sentence and a zero', () => {
    show(VAULT, coins('verified', null, OPENS));
    expect(words('.said')).toBe('This lock is open. The NOID can go home.');
    expect(words('.big .sr')).toBe('0 blocks');
    expect(row('When does it open?')[0]).toBe('At block 508 000. Block 508 000 is already there.');
  });

  test('a day of another year is said with its year', () => {
    show(VAULT, coins('verified', null, OPENS - 800n * 2880n));
    expect(told('Opens')[0]).toMatch(/^about 1[12] March 2029, \d\d:\d\d$/);
    expect(row('When does it open?')[0]).toMatch(/that is about 1[12] March 2029, \d\d:\d\d, in 800 days\.$/);
  });

  test('one block before it is still closed', () => {
    show(REFUND, coins('verified', null, OPENS - 1n));
    expect(words('.big .sr')).toBe('1 block');
    expect(told('Can anyone else take it?')).toEqual(['Yes, the payee', 'proven']);
  });

  test('only a proof from block 0 lets it say that no server was trusted', () => {
    show(VAULT, coins('verified', null, CLOSED, { kind: 'history_step', height: CLOSED }));
    expect(words('.note')).toContain('Your device checked it from block 0. No server was trusted.');
    cleanup();
    show(VAULT, coins('verified'));
    expect(page()).not.toMatch(/block 0\b|no server/i);
  });

  test('a block over an hour old is said to be old', () => {
    vi.setSystemTime((NOW + 7200) * 1000);
    show(VAULT, coins('verified'));
    expect(words('.note')).toContain('This block is more than an hour old.');
  });
});

describe('what is not proven is not black, and the sentence says what is missing', () => {
  test('no answer about the coins: not checked, neither zero nor empty, and no block to count from', () => {
    show(VAULT, null);
    expect(words('.said')).toBe('The file says when this lock opens.');
    expect(words('.found')).toBe('Your device read the terms. The coins are not checked.');
    expect(words('.big .sr')).toBe('Not known yet');
    expect(told('Inside')).toEqual(['Not checked', 'grey']);
    expect(told('Opens')).toEqual(['at block 508 000', 'server']);
    expect(row('When does it open?')[0]).toBe('At block 508 000. No block is checked yet, so there is no date.');
    expect(black()).toEqual([]);
    expect(page()).not.toMatch(/no coins|empty|\b0 NOID|verified/i);
  });

  test('the server named no coins: its word, and the count from its own tip without a date', () => {
    show(VAULT, coins('well_formed', 'no_coins_named'));
    expect(words('.said')).toBe('This lock opens in this many blocks, says the server.');
    expect(words('.found')).toBe('Your device read the terms. The server named no coins.');
    expect(words('.big .sr')).toBe('21 675 blocks');
    expect(told('Inside')).toEqual(['no coins, says the server', 'server']);
    expect(row('When does it open?')[0]).toBe('At block 508 000. The last block is 486 325, says the server.');
    expect(black()).toEqual([]);
    expect(page()).not.toMatch(/not checked|empty|\b0 NOID|January/i);
  });

  test('open by the word of the server: nobody is told that the NOID can go home', () => {
    show(VAULT, coins('well_formed', 'no_coins_named', OPENS));
    expect(words('.said')).toBe('This lock is open, says the server.');
    expect(black()).toEqual([]);
  });

  test.each<[Status, Reason, string, string]>([
    ['rejected', 'state_root', 'The coins did not pass its check.', 'did not pass the check'],
    ['unverified', 'not_supported_here', 'The coins are not checked.', 'Not checked'],
  ])('coins that are %s (%s): the terms stay readable', (status, reason, missing, inside) => {
    show(VAULT, coins(status, reason));
    expect(words('.found')).toBe(`Your device read the terms. ${missing}`);
    expect(told('Inside')[0]).toBe(inside);
    expect(row('Who gets it then?')[0]).toBe('The owner, o1aaaaaa…aaaaaa, and nobody else.');
    expect(black()).toEqual([]);
  });

  test.each<[Status, Reason, string, string]>([
    ['rejected', 'malformed', 'Your device found no such terms in it.', 'The data does not have the expected form.'],
    ['unverified', 'unsupported_version', 'Your device cannot read its terms.', 'This version of the format is not supported.'],
  ])('a file that is %s has no terms to show', (status, reason, found, note) => {
    render(<DocumentScreen result={unread(status, reason)} />);
    expect([words('.found'), words('.note')]).toEqual([found, note]);
    expect(document.querySelector('.big, tr')).toBeNull();
    expect(black()).toEqual([]);
  });
});

describe('a file of a vote is the same page with the way back', () => {
  const steps = ['Keep the file', 'Wait for block 508 000', 'Open the desktop wallet', 'Press Withdraw / Return'];

  test('coins proven at its address: how many blocks are left, where it goes and how much is locked', () => {
    render(<DocumentScreen result={vote(coins('verified'))} />);
    expect(words('.said')).toBe('This lock opens in this many blocks.');
    expect(words('.big .sr')).toBe('21 675 blocks');
    expect(told('Inside')).toEqual(['138 000.5 NOID', 'proven']);
    expect(told('Opens')[0]).toMatch(/^about 9 January/);
    expect(told('Comes back to')).toEqual(['o1aaaaaa…aaaaaa', 'proven']);
    expect(words('.note')).toContain('trusting nightloom for block 486 000');
    expect(page()).not.toMatch(/block 0\b|no server/i);
    expect(screen.queryByText('Belongs to')).toBeNull();
  });

  test('nobody is told that it is a vote or whose vote it is', () => {
    render(<DocumentScreen result={vote(coins('verified'))} />);
    expect(row('Is it a vote?')[0]).toBe('The chain cannot tell. Your device read only the lock in this file. A name in the file proves nothing, so it is not shown.');
    cleanup();
    show(VAULT, coins('verified'));
    expect(screen.queryByText('Is it a vote?')).toBeNull();
    expect(page()).not.toContain('How to get it back');
  });

  test('the way back: the block, the contract and the address are copied whole', async () => {
    const clipboard = { writeText: vi.fn(() => Promise.resolve()) };
    vi.stubGlobal('navigator', { ...navigator, clipboard });
    render(<DocumentScreen result={vote(coins('verified'))} />);
    const table = screen.getByRole('table', { name: 'How to get it back without any site' });
    expect([...table.querySelectorAll('th')].map((name) => flat(name.textContent))).toEqual(steps);
    expect(row('Wait for block 508 000')[0]).toMatch(/^At a block every 30 seconds that is about 9 January/);
    expect(row('Press Withdraw / Return')[0]).toContain('What is inside goes to o1aaaaaa…aaaaaa, less the fee.');
    for (const name of ['Copy the block', 'Copy the contract', 'Copy the return address']) await press(name);
    expect(clipboard.writeText.mock.calls).toEqual([['508000'], [ADDRESS], [A]]);
  });

  test.each<[string, AddressResult | null, string, string, string]>([
    ['no answer', null, 'The coins are not checked.', 'Not checked', 'grey'],
    ['no coins named', coins('well_formed', 'no_coins_named'), 'The server named no coins.', 'no coins, says the server', 'server'],
    ['a false answer', coins('rejected', 'state_root'), 'The coins did not pass its check.', 'did not pass the check', 'device'],
    ['an answer nobody could check', coins('unverified', 'not_supported_here'), 'The coins are not checked.', 'Not checked', 'grey'],
  ])('%s about the coins: the block and the address still stand, and nothing is black', (_, at, missing, inside, ink) => {
    render(<DocumentScreen result={vote(at)} />);
    expect(words('.found')).toBe(`Your device read the terms. ${missing}`);
    expect(told('Inside')).toEqual([inside, ink]);
    expect(told('Comes back to')).toEqual(['o1aaaaaa…aaaaaa', 'server']);
    expect(row('When does it open?')[0]).toContain('At block 508 000.');
    expect(black()).toEqual([]);
    if (!at) expect(page()).not.toMatch(/no coins|empty|\b0 NOID/i);
  });

  test.each<[Status, Reason, string, string]>([
    ['unverified', 'unsupported_version', 'Your device cannot read its terms.', 'This version of the format is not supported.'],
    ['rejected', 'malformed', 'Your device found no such terms in it.', 'The data does not have the expected form.'],
  ])('a file that is %s has no lock to show', (status, reason, found, note) => {
    render(<DocumentScreen result={{ kind: 'voting_recovery', trust: null, coins: null, verdict: { status, reason, block: null, checked: [], notChecked: [], facts: null } }} />);
    expect([words('.said'), words('.found'), words('.note')]).toEqual(['The file says it holds a contract.', found, note]);
    expect(document.querySelector('.big, tr')).toBeNull();
    expect(page()).not.toMatch(/forged|false/i);
  });
});

describe('the terms in plain words come from the rules', () => {
  const KEY = 'Only before block 508 000: the spending key, o1eeeeee…eeeeee, can pay up to 2 NOID at a time';
  const allowance = (modes: string[], least = 1_000_000) => terms('allowance_wallet', [B, C, A], modes, { least, most: 2_000_000 });
  test.each<[string, ContractFacts, string, string, string, string, string]>([
    ['timelocked_vault', VAULT, 'This lock opens', 'Belongs to', 'The owner', 'No',
      'No. The terms know one way out. There is no second key.'],
    ['refundable_payment', REFUND, 'The way back opens', 'Who gets it then?', 'The payer', 'Yes, the payee',
      'Only before block 508 000: the payee, o1eeeeee…eeeeee, can take all of it.'],
    ['allowance_wallet', allowance(PAYS), 'What is left opens', 'Who gets it then?', 'The recovery key', 'Yes, the spending key',
      `${KEY}, as often as it wants, only to o1dddddd…dddddd. At least 1 NOID stays inside each time.`],
    ['allowance_wallet to anyone', allowance([...PAYS, 'any_payout_recipient'], 0), 'What is left opens', 'Who gets it then?', 'The recovery key', 'Yes, the spending key',
      `${KEY}, as often as it wants, to anyone.`],
    ['period_budget', budget('period_budget'),
      'What is left opens', 'Who gets it then?', 'The recovery key', 'Yes, the spending key',
      `${KEY}, only to o1dddddd…dddddd, and no more than 10 NOID in one window of 2 880 blocks (about 1 day), fees included. The first window starts at block 486 120. The first payment after a window has ended starts a new one, with the whole sum again. At least 0.000005 NOID stays inside each time.`],
    ['recurring_payment', RECURRING, 'What is left opens', 'Who gets it then?', 'The payer', 'Yes, the payee',
      'Only before block 508 000: the payee, o1eeeeee…eeeeee, can take 2 NOID once in 2 880 blocks (about 1 day), next from block 490 000. At least 0.000005 NOID stays inside each time.'],
    ['tranche_vesting', TRANCHES, 'What is left opens', 'Belongs to', 'The owner', 'No',
      'No. But before block 508 000 the same key can take 2 NOID for each 2 880 blocks (about 1 day) that pass, next from block 490 000. At least 0.000005 NOID stays inside each time.'],
  ])('%s', (_, facts, said, whose, owner, short, text) => {
    show(facts, coins('verified'));
    expect(words('.said')).toBe(`${said} in this many blocks.`);
    expect(told(whose)).toEqual(['o1aaaaaa…aaaaaa', 'proven']);
    expect(row('Who gets it then?')).toEqual([`${owner}, o1aaaaaa…aaaaaa, and nobody else.`, 'bytes 642 to 673']);
    expect(told('Can anyone else take it?')[0]).toBe(short);
    expect(row('Can anyone else take it?')[0]).toBe(text);
    expect(row('Is there a fee?')).toEqual(['At most 0.000005 NOID for each call. It is paid out of what is inside.', 'bytes 674 to 681']);
    // A payment of these three changes the counters and with them the address.
    const counts = ['period_budget', 'recurring_payment', 'tranche_vesting'].includes(facts.template ?? '');
    expect(row('Can the terms change?')[0]).toMatch(counts ? /^The rules cannot\. Every payment moves the counters/ : /^No\. The address is made of them/);
  });

  test('from its block on nobody else can take it', () => {
    for (const facts of [REFUND, RECURRING, allowance(PAYS)]) {
      show(facts, coins('verified', null, OPENS));
      expect(told('Can anyone else take it?')[0]).toBe('No');
      cleanup();
    }
  });

  test('a schedule whose next payment would come too late has none left', () => {
    show(terms('recurring_payment', [B, B, A], PAYS, { ...SCHEDULE, state0: 3, state1: Number(OPENS) }, [0, 2_000_000, 0, 2880]), coins('verified'));
    expect(told('Can anyone else take it?')[0]).toBe('No');
    expect(row('Can anyone else take it?')[0]).toContain('but nothing more is due before block 508 000');
  });

  test('one person on both sides is not somebody else, and a contract without a fee says so', () => {
    show(terms('refundable_payment', [A, A, A], ['claim_close', 'recovery_close'], { fee: 0 }), coins('verified'));
    expect(told('Can anyone else take it?')[0]).toBe('No');
    expect(row('Can anyone else take it?')[0]).toBe('No. But before block 508 000 the same key can take all of it.');
    expect(row('Is there a fee?')[0]).toBe('No. The terms allow none.');
  });

  test('an unknown contract is its rules, without a guess', () => {
    show(terms(null, [B, C, A], PAYS, { most: 1 }, [0, 9]), coins('verified'));
    expect(`${words('.said')} ${words('.found')}`).toBe('Origo does not know this contract. Your device read the rules. They stand below as they are.');
    expect(document.querySelector('.big')).toBeNull();
    expect(told('Inside')).toEqual(['138 000.5 NOID', 'proven']);
    expect(page()).not.toMatch(/opens|owner|payee|belongs/i);
    expect(row('deadline')).toEqual(['508000', 'bytes 602 to 609']);
    expect(row('claim_continue')).toEqual(['allowed', 'byte 698']);
    expect(screen.getAllByText('add').map((el) => flat(el.closest('tr')?.textContent ?? ''))).toEqual([
      'add0, state0, state0, one, always, 0bytes 10 to 41', 'add1, state0, state0, one, always, 9bytes 42 to 73',
    ]);
  });

  test('an unknown contract whose program moves the counters is not said to stay as it is', () => {
    show(budget(null), coins('verified'));
    expect(page()).toContain('add0, state0, state0, one, always, 486120bytes 10 to 41');
    expect(screen.queryByText('Can the terms change?')).toBeNull();
    expect(page()).not.toMatch(/cannot|nobody can|another address/i);
  });

  test('the rules of a known contract are on the page too', async () => {
    show(VAULT, null);
    expect(row('recovery_authority')).toEqual([A, 'bytes 570 to 601']);
    await press('Show the proof');
    expect(words('.proof h3')).toBe('The file says');
  });

  test('the bytes it names are where the number stands in a real file', () => {
    const file = Buffer.from(readFileSync('crates/documents/tests/fixtures/contract.hex', 'utf8').trim(), 'hex');
    expect(file.length).toBe(699);
    show(VAULT, null);
    const read = (name: string) => file.readBigUInt64LE(Number(/bytes (\d+)/.exec(row(name)[1] ?? '')?.[1]));
    expect([read('deadline'), read('max_fee'), read('min_retained'), read('max_payout')]).toEqual([900n, 5n, 0n, 0n]);
    expect(Buffer.from(file.subarray(570, 602)).equals(file.subarray(642, 674))).toBe(true);
  });
});

describe('the screen', () => {
  const FILE = new Uint8Array([1, 2, 3]);
  const clipboard = { writeText: vi.fn(() => Promise.resolve()) };
  async function open(answer: Outcome<DocumentResult>, { tip = null, file = FILE }: { tip?: TipResult | null; file?: Uint8Array | null } = {}) {
    const checkDocument = vi.fn(() => Promise.resolve(answer)), store = createStore();
    const props = { engine: { checkDocument } as unknown as Engine, arg: '', store };
    const view = render(<ContractScreen {...props} tip={tip} file={file} />);
    const loading = page();
    await settle();
    return { checkDocument, store, loading, retip: (next: TipResult | null, other = file) => view.rerender(<ContractScreen {...props} tip={next} file={other} />) };
  }

  test('until the device has answered nothing is said about the terms', async () => {
    const { loading } = await open({ ok: true, value: contract(VAULT, coins('verified')) });
    expect(loading).toContain('Your device is making its address out of the terms.');
    expect(loading).not.toMatch(/No\b|NOID|o1/);
  });

  test('a new block makes the number smaller', async () => {
    const { retip } = await open({ ok: true, value: contract(VAULT, coins('verified')) }, { tip: tipAt(CLOSED) });
    retip(tipAt(CLOSED + 5n));
    expect(words('.big .sr')).toBe('21 670 blocks');
    expect(told('Inside')[1]).toBe('proven');
  });

  test('a server behind a block this device has proven: nothing is black', async () => {
    await open({ ok: true, value: contract(VAULT, coins('verified')) }, { tip: tipAt(CLOSED + 30n) });
    expect(words('.found')).toBe('Your device knows a later block. The server is 30 blocks behind.');
    expect(black()).toEqual([]);
  });

  const at = (height: bigint): Outcome<DocumentResult> => ({ ok: true, value: contract(VAULT, coins('verified', null, height)) });
  const behind = (blocks: number) => {
    expect(words('.found')).toBe(`Your device knows a later block. The server is ${blocks} blocks behind.`);
    expect(black()).toEqual([]);
  };

  test('a server behind is said of an unknown contract too', async () => {
    await open({ ok: true, value: contract(budget(null), coins('verified')) }, { tip: tipAt(CLOSED + 30n) });
    expect(words('.said')).toBe('Origo does not know this contract.');
    behind(30);
    expect(screen.getByRole('button', { name: 'Check it again' })).toBeTruthy();
  });

  test('asked again, the server is measured by what is proven by then, and can be asked until it has caught up', async () => {
    const { checkDocument, retip } = await open({ ok: true, value: contract(VAULT, null) }, { tip: tipAt(CLOSED) });
    retip(tipAt(CLOSED + 100n));
    checkDocument.mockResolvedValueOnce(at(CLOSED + 50n)).mockResolvedValueOnce(at(CLOSED + 100n));
    await press('Check it again');
    behind(50);
    await press('Check it again');
    expect(words('.found')).toBe('Your device read the terms. Nobody can change them.');
    expect(told('Inside')[1]).toBe('proven');
    expect(screen.queryByRole('button', { name: 'Check it again' })).toBeNull();
  });

  test('a second file on the same screen is measured by what is proven by then', async () => {
    const { checkDocument, retip } = await open(at(CLOSED), { tip: tipAt(CLOSED) });
    retip(tipAt(CLOSED + 100n));
    checkDocument.mockResolvedValueOnce(at(CLOSED + 50n));
    retip(tipAt(CLOSED + 100n), new Uint8Array([4, 5]));
    await settle();
    behind(50);
  });

  test('a block proven by the answer before counts too', async () => {
    const { checkDocument, retip } = await open(at(CLOSED + 30n));
    checkDocument.mockResolvedValueOnce(at(CLOSED));
    retip(null, new Uint8Array([4, 5]));
    await settle();
    behind(30);
    expect(words('.big .sr')).toBe('21 645 blocks');
  });

  test('without coins a proven tip still gives the count and the date, in olive', async () => {
    const { checkDocument } = await open({ ok: true, value: contract(VAULT, null) }, { tip: tipAt(CLOSED) });
    expect(words('.said')).toBe('This lock opens in this many blocks.');
    expect(told('Opens')[0]).toMatch(/^about 9 January/);
    expect(black()).toEqual([]);
    await press('Check it again');
    expect(checkDocument).toHaveBeenCalledTimes(2);
  });

  test('the whole address is on the page and is copied whole', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard });
    await open({ ok: true, value: contract(VAULT, coins('verified')) });
    expect(words('h2.whole')).toBe(ADDRESS);
    await press('Copy the address');
    await press('o1cccccc…cccccc');
    expect(clipboard.writeText.mock.calls).toEqual([[ADDRESS], [ADDRESS]]);
  });

  test('it goes into the portfolio and out of it only when the reader says so', async () => {
    const { store } = await open({ ok: true, value: contract(VAULT, coins('verified')) });
    expect(store.lists().contracts).toEqual([]);
    await press('Add it to my portfolio');
    expect(createStore().lists().contracts.map((one) => [...one.file])).toEqual([[1, 2, 3]]);
    await press('Take it out of my portfolio');
    expect(store.lists().contracts).toEqual([]);
    expect(words('.said')).toBe('This lock opens in this many blocks.');
  });

  test('a file of a vote may hold a secret, so nothing offers to keep it', async () => {
    const { checkDocument, retip } = await open({ ok: true, value: vote(coins('verified', null, CLOSED + 30n)) });
    expect(screen.queryByRole('button', { name: /portfolio/ })).toBeNull();
    // The block proven by it measures the next answer too.
    checkDocument.mockResolvedValueOnce({ ok: true, value: vote(coins('verified')) });
    retip(null, new Uint8Array([4, 5]));
    await settle();
    behind(30);
    expect(screen.getByRole('button', { name: 'Check it again' })).toBeTruthy();
  });

  test('without a file it shows what was kept, or asks for one', async () => {
    createStore().keep({ contracts: [{ file: FILE, note: '' }] });
    await open({ ok: true, value: contract(VAULT, coins('verified')) }, { file: null });
    expect(screen.getByRole('button', { name: 'Take it out of my portfolio' })).toBeTruthy();
    cleanup();
    localStorage.clear();
    const { checkDocument } = await open({ ok: true, value: contract(VAULT, null) }, { file: null });
    expect(page()).toContain('Drop its file on the page');
    expect(checkDocument).not.toHaveBeenCalled();
  });

  test('a check that did not run says nothing about the contract', async () => {
    await open({ ok: false, code: 'core_failed', detail: '' });
    expect(page()).toMatch(/^This contract is not checked\. ?The check did not start on your device\./);
    expect(screen.getByRole('button', { name: 'Check it again' })).toBeTruthy();
    expect(page()).not.toMatch(/portfolio/);
  });
});

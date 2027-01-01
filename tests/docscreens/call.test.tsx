// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Caveat, ContractFacts, ContractReceiptFacts, DocumentResult, Engine, Reason, Status, Trust } from '../../src/contracts';
import { loadCore } from '../../src/core';
import { ContractScreen, DocumentScreen } from '../../src/modules/docscreens';
import { createStore } from '../../src/ui';
import { stubResizeObserver } from '../../src/ui/testing';

type Call = Extract<DocumentResult, { kind: 'contract_receipt' }>;
const NOW = 1_798_761_600;
const TX = `b369d7${'0'.repeat(52)}a7bf25`;
const OLD = `o1${'c'.repeat(58)}`, NEW = `o1${'n'.repeat(58)}`;
const PAYEE = `o1${'e'.repeat(58)}`, PAYER = `o1${'a'.repeat(58)}`;
const RECURSIVE = 'The recursive proof inside the file was not checked.';
const CHECKPOINT: Trust = { kind: 'checkpoint', publisher: 'nightloom', publishedAt: BigInt(NOW), height: 486_000n };

/** The same rules with other counters are another address. */
function terms(template: string | null, state0: number, state1: number, address = OLD): ContractFacts {
  const rules = Object.entries({ claim_recipient: PAYEE, deadline: 508_000, recovery_recipient: PAYER, state0, state1 }).map(([op, value]) => ({ op, args: [String(value)] }));
  return { address, template, parties: [PAYEE, PAYER], unlockHeight: 508_000n, rules };
}
const PAID: ContractReceiptFacts = { txId: TX, claimedHeight: 486_325n, before: terms('recurring_payment', 2, 486_300), after: terms('recurring_payment', 3, 489_180, NEW) };

function call(status: Status, reason: Reason | null = null, facts: Partial<ContractReceiptFacts> = {}, trust: Trust = CHECKPOINT): Call {
  const proven = status === 'verified', read = proven || status === 'well_formed';
  const notChecked: Caveat[] = ['may_be_spent', 'recursive_proof_not_checked', proven ? 'trusts_checkpoint' : 'main_chain_not_checked'];
  return {
    kind: 'contract_receipt', trust,
    verdict: {
      status, reason, block: proven ? { height: 486_325n, hash: 'ab'.repeat(32), time: BigInt(NOW - 3600) } : null,
      checked: read ? ['document_form', 'contract_address', 'contract_call', 'inclusion', ...(proven ? ['main_chain' as const] : [])] : [],
      notChecked: read ? notChecked : [], facts: read ? { ...PAID, ...facts } : null,
    },
  };
}

const flat = (text?: string | null) => (text ?? '').replace(/\s+/g, ' ');
const words = (selector: string) => flat((document.querySelector(selector) ?? expect.fail(`no ${selector}`)).textContent);
const page = () => flat(document.body.textContent);
const told = (name: string) => {
  const at = screen.getByText(name, { selector: '.facts span' }).nextElementSibling;
  return [flat(at?.textContent), at?.querySelector('[data-ink]')?.getAttribute('data-ink') ?? at?.getAttribute('data-ink')];
};
const table = () => [...document.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((cell) => flat(cell.textContent)));
const black = () => [...document.querySelectorAll('[data-ink=proven]')].filter((el) => el.textContent);
const settle = () => act(() => vi.advanceTimersByTimeAsync(2000));
const press = async (name: string) => { fireEvent.click(screen.getByRole('button', { name })); await settle(); };
const show = (result: DocumentResult) => render(<DocumentScreen result={result} />);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW * 1000 });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  stubResizeObserver();
  vi.stubGlobal('innerWidth', 1440);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the verdict about the call and its block', () => {
  test('verified: the block is black, and the signer of the checkpoint is named', async () => {
    show(call('verified'));
    expect(words('.said')).toBe('A contract was called in this block.');
    expect(words('.found')).toBe('Your device checked it, trusting nightloom for block 486 000.');
    expect(words('.big .sr')).toBe('block 486 325');
    expect(told('Its block')).toEqual(['in the main chain', 'proven']);
    expect(told('Called on')).toEqual([expect.stringMatching(/2026|2027/), 'proven']);
    expect(told('Transaction')).toEqual(['b369d7…a7bf25', 'proven']);
    expect(page()).not.toMatch(/block 0\b|no server/i);
    await press('Show the proof');
    expect(words('.proof h3')).toBe('The receipt says');
    expect(words('.proof')).toContain(`Contract${OLD}After the call${NEW}`);
    expect(words('.proof')).toContain('Contract call against its rulesholds');
  });

  test('only a proof from block 0 lets it say that no server was trusted', () => {
    show(call('verified', null, {}, { kind: 'history_step', height: 486_325n }));
    expect(words('.found')).toBe('Your device checked it from block 0. No server was trusted.');
  });

  test.each<[Reason, string, string]>([
    ['no_verified_block', 'its block is not checked.', 'not checked'],
    ['block_mismatch', 'the chain has another block.', 'not in the main chain'],
  ])('well formed (%s): the sentence says what is missing, and nothing is black', async (reason, missing, place) => {
    show(call('well_formed', reason));
    expect(words('.said')).toBe('The receipt says a contract was called in this block.');
    expect(words('.found')).toBe(`The receipt holds together, but ${missing}`);
    expect(told('Its block')).toEqual([place, 'server']);
    expect(told('Called on')).toEqual(['Not checked', 'grey']);
    await press('Show the proof');
    expect(black()).toEqual([]);
    expect(page()).not.toMatch(/verified|confirmed|forged/i);
  });

  test.each<[Status, Reason, string, string]>([
    ['rejected', 'contract_call', 'Your device found no such call.', 'The call does not follow the rules of the contract.'],
    ['rejected', 'merkle_path', 'Your device found no such call.', 'The transaction is not in the block the receipt names.'],
    ['unverified', 'unsupported_version', 'Your device cannot check it.', 'This version of the format is not supported.'],
  ])('%s (%s): no block and no contract to show', (status, reason, found, note) => {
    show(call(status, reason));
    expect([words('.said'), words('.found'), words('.note')]).toEqual(['The receipt says that a contract was called.', found, note]);
    expect(document.querySelector('.big, .facts p, tr')).toBeNull();
    expect(black()).toEqual([]);
  });
});

describe('the recursive proof inside the file', () => {
  test.each([call('verified'), call('well_formed', 'no_verified_block'), call('well_formed', 'block_mismatch')])('is said to be not checked before anything is opened (%#)', (result) => {
    show(result);
    expect(words('.note')).toContain(RECURSIVE);
    expect(told('Proof inside the file')).toEqual(['Not checked', 'grey']);
  });

  test('is never said to hold without its check', () => {
    const { verdict, ...rest } = call('verified');
    show({ ...rest, verdict: { ...verdict, checked: [...verdict.checked, 'recursive_proof'], notChecked: ['may_be_spent'] } });
    expect(told('Proof inside the file')).toEqual(['holds', 'proven']);
    expect(page()).not.toContain(RECURSIVE);
  });
});

describe('the contract before and after', () => {
  const ADDRESS = ['Address', 'o1cccccc…cccccc', 'o1nnnnnn…nnnnnn'], REST = ['All other rules', 'The same before and after.'];
  test.each<[string | null, [number, number], [number, number], string[], string[]]>([
    ['recurring_payment', [2, 486_300], [3, 489_180], ['Payments made', '2', '3'], ['The next one is due at', 'block 486 300', 'block 489 180']],
    ['period_budget', [10_000_000, 486_300], [7_500_000, 489_180], ['Left to pay in this window', '10 NOID', '7.5 NOID'], ['The window ends at', 'block 486 300', 'block 489 180']],
    ['tranche_vesting', [0, 486_300], [2_000_000, 489_180], ['Paid out so far', '0 NOID', '2 NOID'], ['The next part is due at', 'block 486 300', 'block 489 180']],
    [null, [1, 5], [2, 6], ['state0', '1', '2'], ['state1', '5', '6']],
  ])('%s: what its counters count', (template, before, after, first, second) => {
    show(call('verified', null, { before: terms(template, ...before), after: terms(template, ...after, NEW) }));
    expect(told('What changed?')).toEqual(['Its counters', 'proven']);
    expect(table()).toEqual([ADDRESS, first, second, REST]);
  });

  test('on a phone each value says whether it is from before or after', () => {
    show(call('verified'));
    expect([...document.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((cell) => cell.dataset.head))).toEqual([
      ['before', 'after'], ['before', 'after'], ['before', 'after'], [undefined],
    ]);
  });

  test('a counter that did not move is not a change', () => {
    show(call('verified', null, { before: terms('period_budget', 9, 486_300), after: terms('period_budget', 4, 486_300, NEW) }));
    expect(table().map(([name]) => name)).toEqual(['Address', 'Left to pay in this window', 'All other rules']);
  });

  test('a call that moved nothing leaves the address as it was', () => {
    const same = terms('allowance_wallet', 0, 0);
    show(call('verified', null, { before: same, after: same }));
    expect(told('What changed?')[0]).toBe('None of its rules');
    expect(table()).toEqual([['Address', 'o1cccccc…cccccc', 'the same'], ['The rules', 'The same before and after.']]);
  });

  test.each([[507_999n, 'o1eeeeee…eeeeee'], [508_000n, 'o1aaaaaa…aaaaaa']])('closed at block %i: who got the rest is what the rules name for that block', (claimedHeight, to) => {
    show(call('well_formed', 'no_verified_block', { claimedHeight, after: null }));
    expect(told('What changed?')).toEqual(['It is closed', 'server']);
    expect(table()).toEqual([['Address', 'o1cccccc…cccccc', 'closed by this call'], ['Who got what was left?', `${to}, all of it but the fee.`]]);
  });

  test('the transaction and both addresses are copied whole', async () => {
    const clipboard = { writeText: vi.fn(() => Promise.resolve()) };
    vi.stubGlobal('navigator', { ...navigator, clipboard });
    show(call('verified'));
    for (const name of ['b369d7…a7bf25', 'o1cccccc…cccccc', 'o1nnnnnn…nnnnnn']) await press(name);
    expect(clipboard.writeText.mock.calls).toEqual([[TX], [OLD], [NEW]]);
  });
});

test('on the Contract screen it can be asked again until its block is checked, and is not kept', async () => {
  const checkDocument = vi.fn<Engine['checkDocument']>().mockResolvedValueOnce({ ok: true, value: call('well_formed', 'no_verified_block') }).mockResolvedValueOnce({ ok: true, value: call('verified') });
  render(<ContractScreen engine={{ checkDocument } as unknown as Engine} arg="" tip={null} store={createStore()} file={new Uint8Array([1])} />);
  await settle();
  expect(words('.found')).toContain('its block is not checked.');
  await press('Check it again');
  expect(words('.said')).toBe('A contract was called in this block.');
  expect(screen.queryByRole('button', { name: /again|portfolio/ })).toBeNull();
});

test('real files as the built module reads them', async () => {
  vi.useRealTimers();
  // Built by `npm run wasm:debug`.
  const core = await loadCore(readFileSync('target/wasm32-unknown-unknown/debug/origo_core.wasm'));
  const fixture = (name: string) => Buffer.from(readFileSync(`crates/documents/tests/fixtures/${name}.hex`, 'utf8').trim(), 'hex');
  show({ kind: 'contract_receipt', trust: null, verdict: core.verifyContractReceipt(new Uint8Array(fixture('contract_receipt'))) });
  expect(words('.found')).toBe('The receipt holds together, but its block is not checked.');
  expect(words('.big .sr')).toBe('block 210 637');
  expect(words('.note')).toContain(RECURSIVE);
  expect(table()).toEqual([['Address', 'o1v0jfgk…fctls0', 'closed by this call'], ['Who got what was left?', 'o1qgpqyq…2f2t92, all of it but the fee.']]);
  cleanup();

  const verdict = core.decodeVotingRecovery(new Uint8Array([...Buffer.from('{"project":"Example"}'), ...fixture('vault')]));
  show({ kind: 'voting_recovery', trust: null, coins: null, verdict });
  expect(words('.found')).toBe('Your device read the terms. The coins are not checked.');
  expect(table().some(([name]) => /^Wait for block \d/.test(name ?? ''))).toBe(true);
  expect(page()).not.toContain('Example');
}, 60_000);

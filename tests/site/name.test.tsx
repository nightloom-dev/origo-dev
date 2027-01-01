// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { FailureCode, Outcome } from '../../src/contracts';
import { NameScreen, type NameAnswer } from '../../src/modules/site/name';
import type { Checked, Seen } from '../../src/modules/site/seen';
import { stubResizeObserver } from '../../src/ui/testing';

const [A, B] = ['q', 'p'].map((letter) => `o1${letter.repeat(58)}`) as [string, string];
const NOID = 1_000_000n;
const VERIFIED: Checked = { status: 'verified', reason: null };
const FORGED: Checked = { status: 'rejected', reason: 'state_root' };

const answer = (service: string, address: string, noid: bigint, check: Checked = VERIFIED): NameAnswer => ({ service, address, holds: noid * NOID, slots: 1, check });
const SEEN: Seen = { block: { height: 100n, hash: 'ab'.repeat(32), time: 1_000n }, trust: { kind: 'history_step', height: 100n }, lost: null, behind: 0n, took: null };

const open = (answers: readonly NameAnswer[] | FailureCode | null, seen: Partial<Seen> = {}) => {
  const given: Outcome<readonly NameAnswer[]> | null = answers === null ? null : typeof answers === 'string' ? { ok: false, code: answers, detail: '' } : { ok: true, value: answers };
  return render(<NameScreen name="ann" answers={given} seen={{ ...SEEN, ...seen }} />);
};
const statements = () => [...document.querySelectorAll('.statement')].map((el) => el.textContent?.replace(/\s+/g, ' '));
const row = (name: string) => screen.getByRole('rowheader', { name }).closest('tr')!;
const ink = (name: string) => row(name).getAttribute('data-ink');

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  stubResizeObserver();
  window.history.replaceState(null, '', '/app/#name-ann');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('services that disagree', () => {
  test('stand side by side, and the device settles nothing', () => {
    open([answer('First', A, 700n), answer('Second', B, 42n)]);
    expect(statements()).toEqual(['Two services disagree about who @ann is.', 'Your device cannot settle it. Ask @ann for the address.']);
    expect([...document.querySelectorAll('.statement')].map((el) => el.getAttribute('data-ink'))).toEqual(['server', 'device']);
    screen.getByText('The same name, two different owners');
    expect(within(row('First')).getByRole('link').getAttribute('href')).toBe(`#address-${A}`);
    expect(within(row('Second')).getByRole('link').getAttribute('href')).toBe(`#address-${B}`);
    expect([ink('First'), ink('Second')]).toEqual(['proven', 'proven']);
    expect(window.location.hash).toBe('#name-ann');
  });

  test('count owners and not services', () => {
    open([answer('First', A, 7n), answer('Second', B, 4n), answer('Third', A, 7n)]);
    expect(statements()[0]).toBe('Three services disagree about who @ann is.');
    screen.getByText('The same name, two different owners');
  });

  test.each<[string, Checked, Partial<Seen>, string]>([
    ['still computing', null, {}, ''],
    ['not verified', { status: 'unverified', reason: 'not_supported_here' }, {}, 'Your device could not prove it. This device or browser cannot run this check.'],
    ['a server that is down', VERIFIED, { lost: 'server_down' }, 'It does not answer now, so your device cannot check it.'],
    ['a server that is behind', VERIFIED, { behind: 3n }, 'Your device knows a later block. The server is 3 blocks behind.'],
  ])('%s: no balance is black, and the note says why', (_, check, seen, note) => {
    open([answer('First', A, 700n, check), answer('Second', B, 42n, check)], seen);
    expect([ink('First'), ink('Second')]).toEqual(['server', 'server']);
    if (note) screen.getByText((__, el) => el?.tagName === 'P' && el.textContent?.replace(/\s+/g, ' ') === note);
  });

  test('a false proof leaves no number', () => {
    open([answer('First', A, 700n), answer('Second', B, 42n, FORGED)]);
    screen.getByText('Second names an address with a false proof.');
    expect(row('Second').textContent).not.toContain('42');
    expect(ink('First')).toBe('proven');
  });
});

test('services that agree open the address', () => {
  const { container } = open([answer('First', A, 7n), answer('Second', A, 7n)]);
  expect(container.textContent).toBe('');
  expect(window.location.hash).toBe(`#address-${A}`);
});

test.each<[string, readonly NameAnswer[] | FailureCode | null, string[]]>([
  ['one service', [answer('First', A, 7n)], ['Only one service knows the name @ann.', 'Your device can prove the balance, but never a name.']],
  ['no service', [], ['No service knows the name @ann.', 'Ask for the address itself. It needs no service.']],
  ['a question on its way', null, ['The services are asked who @ann is.', 'Your device can prove a balance, but never a name.']],
  ['no answer', 'server_down', ['The server cannot be reached.', 'Ask for the address itself. It needs no service.']],
])('%s', (_, answers, sentences) => {
  open(answers);
  expect(statements()).toEqual(sentences);
  expect(window.location.hash).toBe('#name-ann');
});

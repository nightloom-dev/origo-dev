// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { DocumentResult, Engine, FailureCode, Outcome, PaymentFacts, Reason, Status, TipResult, Trust, Verdict } from '../../src/contracts';
import { DocumentScreen, ReceiptsScreen } from '../../src/modules/docscreens';
import { createStore } from '../../src/ui';
import { stubResizeObserver } from '../../src/ui/testing';

const NOW = 1_798_761_600;
const SENDER = `o1${'q'.repeat(58)}`;
const PAYEE = `o1${'p'.repeat(58)}`;
const CHECKPOINT: Trust = { kind: 'checkpoint', publisher: 'nightloom', publishedAt: BigInt(NOW), height: 299_000n };
const BLOCK = { height: 300_000n, hash: 'ab'.repeat(32), time: BigInt(NOW - 7200) };
const TIP: TipResult = {
  block: { status: 'verified', reason: null, block: { ...BLOCK, height: 300_240n }, checked: [], notChecked: [], facts: null },
  trust: CHECKPOINT, serverTip: 300_240n, cost: { headers: 1, bytes: 1, milliseconds: 1 },
};
const FACTS: PaymentFacts = {
  txId: 'cd'.repeat(32),
  from: [SENDER],
  outputs: [
    { slotIndex: 1, to: PAYEE, value: (2n ** 53n + 1n) * 1_000_000n },
    { slotIndex: 2, to: SENDER, value: 250_000n },
  ],
  fee: 1_000n,
  claimedHeight: BLOCK.height,
  claimedTime: BLOCK.time,
};

function receipt(status: Status, reason: Reason | null = null, over: Partial<Verdict<PaymentFacts>> = {}, trust: Trust | null = null): DocumentResult {
  const facts = status === 'verified' || status === 'well_formed' ? FACTS : null;
  return { kind: 'payment_receipt', trust, verdict: { status, reason, block: null, checked: facts ? ['document_form', 'inclusion'] : [], notChecked: facts ? ['may_be_spent'] : [], facts, ...over } };
}
const pays = (noid: bigint, more = 0n): PaymentFacts => ({ ...FACTS, outputs: [{ slotIndex: 1, to: PAYEE, value: noid * 1_000_000n + more }] });
const good = receipt('verified', null, { block: BLOCK }, CHECKPOINT);

const find = (selector: string) => document.querySelector<HTMLElement>(selector) ?? expect.fail(`no ${selector}`);
const words = (selector: string) => find(selector).textContent.replace(/\s+/g, ' ');
const page = () => document.body.textContent.replace(/\s+/g, ' ');
const fact = (name: string) => screen.getByText(name, { selector: '.facts span' }).nextElementSibling ?? expect.fail(name);
/** Every ink on the page that stands by a text or a number. */
const black = () => [...document.querySelectorAll('[data-ink=proven]')].filter((el) => el.textContent);
const settle = () => act(() => vi.advanceTimersByTimeAsync(2000));
const press = async (name: string) => { fireEvent.click(screen.getByRole('button', { name })); await settle(); };

beforeEach(() => {
  vi.useFakeTimers({ now: NOW * 1000 });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  stubResizeObserver();
  vi.stubGlobal('innerWidth', 1440);
  // The encoder of jsdom answers with bytes of another realm, which the store does not take for bytes. In a browser there is one realm.
  const encoder = new TextEncoder();
  vi.stubGlobal('TextEncoder', class { encode = (value: string) => new Uint8Array(encoder.encode(value)); });
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('what one receipt says', () => {
  const show = (result: DocumentResult) => render(<DocumentScreen result={result} />);

  test('verified: who paid whom, exact to the last digit, with the change apart', async () => {
    show(good);
    expect(words('.said')).toBe('This much NOID was paid.');
    expect(words('.found')).toBe('Your device checked it, trusting nightloom for block 299 000.');
    expect(words('.big .sr')).toBe('9 007 199 254 740 993 NOID');
    expect([fact('Paid to'), fact('Paid from'), fact('Block')].map((el) => [el.textContent.replace(/\s+/g, ' '), el.getAttribute('data-ink')])).toEqual([
      ['o1pppppp…pppppp', 'proven'], ['o1qqqqqq…qqqqqq', 'proven'], ['300 000, in the main chain', 'proven'],
    ]);
    await press('Show the proof');
    expect(words('.proof h3')).toBe('The receipt says');
    expect(words('.proof')).toContain(`Paid to${PAYEE}, 9 007 199 254 740 993 NOID`);
    expect(words('.proof')).toContain('Change0.25 NOID, back to the senderFee0.001 NOIDBlock300 000, 2026-12-31 22:00 UTC');
    expect(words('.note')).toContain('The money may have been spent since.');
  });

  test('only a proof from block 0 lets it say that no server was trusted', () => {
    show(receipt('verified', null, { block: BLOCK }, { kind: 'history_step', height: 300_100n }));
    expect(words('.found')).toBe('Your device checked it from block 0. No server was trusted.');
    cleanup();
    show(good);
    expect(page()).not.toMatch(/block 0|no server/i);
  });

  test.each<[Reason, Trust | null, string, string, string]>([
    ['block_mismatch', CHECKPOINT, 'but the chain has another block.', '300 000, not in the main chain',
      'The chain has a different block at this height. Your device checked it, trusting nightloom for block 299 000. The receipt may come from a branch that lost.'],
    ['no_verified_block', null, 'but its block is not checked.', '300 000, not checked', 'There is no checked block to compare with.'],
  ])('well_formed with %s: holds by itself, its block is another matter, and all of it is a claim', async (reason, trust, but, block, why) => {
    show(receipt('well_formed', reason, {}, trust));
    expect(words('.said')).toBe('The receipt says this much NOID was paid.');
    expect(words('.found')).toBe(`The receipt holds together, ${but}`);
    expect(fact('Block').textContent.replace(/\s+/g, ' ')).toBe(block);
    expect(fact('Paid to').getAttribute('data-ink')).toBe('server');
    await press('Show the proof');
    expect(words('.proof')).toContain(`Place of that block in the chain${why}`);
    expect(black()).toEqual([]);
    expect(page()).not.toMatch(/verified|confirmed|forg/i);
  });

  test('rejected: no such payment, the reason, and no amount', () => {
    show(receipt('rejected', 'summary_mismatch'));
    expect(words('.found')).toBe('Your device found no such payment.');
    expect(words('.note')).toBe('The summary does not match the details.');
    expect(document.querySelector('.big')).toBeNull();
    expect(black()).toEqual([]);
  });

  test.each<[Reason, string]>([
    ['not_supported_here', 'This is a receipt of a token, not of NOID. Origo does not check token receipts.'],
    ['unsupported_version', 'The receipt says that NOID was paid. Your device cannot check it. This version of the format is not supported.'],
  ])('unverified with %s: not checked and not called a forgery', (reason, text) => {
    show(receipt('unverified', reason));
    expect(['.said', '.found', '.note'].map(words).join(' ').trim()).toBe(text);
    expect(black()).toEqual([]);
    expect(page()).not.toMatch(/forg|fake|damaged|verified|confirmed|no such/i);
  });

  test.each<[string, PaymentFacts, string, string]>([
    ['a fraction is in the sentence', pays(12n, 500_000n), 'This much NOID was paid, and 0.5 more.', '12.5 NOID'],
    ['less than one NOID is not called zero', pays(0n, 1n), 'This much NOID was paid, and 0.000001 more.', '0.000001 NOID'],
    ['all of it came back to the sender', { ...FACTS, outputs: FACTS.outputs.slice(1) }, 'No NOID was paid to another address.', '0 NOID'],
  ])('%s', (_, facts, said, label) => {
    show(receipt('verified', null, { block: BLOCK, facts }, CHECKPOINT));
    expect(words('.said')).toBe(said);
    expect(words('.big .sr')).toBe(label);
  });
});

describe('the list of the reader', () => {
  const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
  const file = (name: string) => new TextEncoder().encode(name);
  const down = (code: FailureCode): Outcome<DocumentResult> => ({ ok: false, code, detail: '' });
  let answers: Record<string, Outcome<DocumentResult>>;
  const checkDocument = vi.fn(async (bytes: Uint8Array) => answers[text(bytes)] ?? { ok: true as const, value: { kind: 'unknown' as const, trust: null } });
  const engine = { checkDocument } as Partial<Engine> as Engine;

  beforeEach(() => {
    checkDocument.mockClear();
    answers = {
      aa: { ok: true, value: receipt('verified', null, { block: BLOCK, facts: pays(800n) }, CHECKPOINT) },
      bb: { ok: true, value: receipt('well_formed', 'block_mismatch', { facts: pays(3n, 500_000n) }) },
    };
  });
  const open = async (kept: string[] = [], dropped?: Uint8Array) => {
    const store = createStore();
    if (kept.length) store.keep({ receipts: kept.map((name) => ({ file: file(name), note: '' })) });
    const at = (given?: Uint8Array) => <ReceiptsScreen engine={engine} tip={TIP} arg="" store={store} file={given} />;
    const { rerender } = render(at(dropped));
    await settle();
    return { names: () => createStore().lists().receipts.map((one) => text(one.file)), drop: async (given: Uint8Array) => { rerender(at(given)); await settle(); } };
  };
  const field = () => screen.getByRole('textbox', { name: /^Paste a receipt/ });
  const paste = async (value: string) => {
    fireEvent.change(field(), { target: { value } });
    await press('Check it');
  };
  const rows = () => [...document.querySelectorAll('tbody tr')].map((row) => [...row.children].map((cell) => cell.textContent.replace(/\s+/g, ' ')));

  test('starts empty, and a pasted receipt is checked, kept in this browser and can be removed', async () => {
    const { names } = await open();
    expect(words('.said')).toBe('You keep no receipts here.');
    expect(checkDocument).not.toHaveBeenCalled();
    await paste(' aa ');
    expect(words('.said')).toBe('This much NOID was paid.');
    expect(names()).toEqual(['aa']);
    expect(rows()).toEqual([['o1pppppp…pppppp', expect.stringMatching(/^\d+ (December|January), /), '300 000', 'No, for 1 hour', '800']]);
    expect(field()).toHaveProperty('value', '');
    await paste('aa');
    expect(words('[role=status]')).toBe('You already keep this one.');
    await press('Remove');
    expect(names()).toEqual([]);
    expect(words('.said')).toBe('You keep no receipts here.');
  });

  test('every kept receipt is checked once, and a pressed row takes the big place', async () => {
    await open(['aa', 'bb']);
    expect(checkDocument).toHaveBeenCalledTimes(2);
    expect(rows()[1]?.slice(2)).toEqual(['300 000', 'No, another block', '3.5']);
    fireEvent.click(find('#row-1'));
    expect(words('.said')).toBe('The receipt says this much NOID was paid, and 0.5 more.');
    await settle();
    fireEvent.keyDown(find('#row-1'), { key: 'ArrowUp' });
    expect(words('.said')).toBe('This much NOID was paid.');
  });

  test('a dropped file is shown at once and kept only when the reader says so', async () => {
    const { names, drop } = await open(['bb'], file('aa'));
    expect(words('.said')).toBe('This much NOID was paid.');
    expect(names()).toEqual(['bb']);
    await press('Keep it here');
    expect(names()).toEqual(['aa', 'bb']);
    expect(screen.queryByRole('button', { name: 'Keep it here' })).toBeNull();
    await drop(file('bb'));
    expect(words('.said')).toContain('The receipt says');
    expect(rows()).toHaveLength(2);
  });

  test('a server that does not answer gives no verdict, and the check can be repeated', async () => {
    const { names } = await open();
    const checked = answers.aa;
    answers.aa = down('server_down');
    await paste('aa');
    expect(words('.said')).toBe('This receipt is not checked.');
    expect(words('.found')).toBe('The server does not answer, so your device cannot check it.');
    expect(page()).not.toMatch(/verified|confirmed|forg|no such/i);
    expect(names()).toEqual([]);
    answers.aa = checked ?? expect.fail();
    await press('Check it again');
    expect(words('.said')).toBe('This much NOID was paid.');
  });

  test('another text is refused, and a secret is cleared before anything reads it', async () => {
    const { names } = await open();
    await paste('hello');
    expect(words('[role=status]')).toContain('This is not a receipt of a payment.');
    checkDocument.mockClear();
    await paste('ab'.repeat(32));
    expect(field()).toHaveProperty('value', '');
    expect(words('[role=status]')).toContain('That looks like a secret key. It is cleared.');
    const phrase = { getData: () => Array(12).fill('abandon').join('\n') };
    for (const give of [() => fireEvent.paste(field(), { clipboardData: phrase }), () => fireEvent.drop(field(), { dataTransfer: phrase })]) {
      fireEvent.change(field(), { target: { value: 'aa' } });
      expect(give()).toBe(false);   // the browser does not write it into the field
      expect(field()).toHaveProperty('value', '');
    }
    expect(checkDocument).not.toHaveBeenCalled();
    expect(names()).toEqual([]);
  });

  test('a receipt the browser has no room for stays in sight and says so', async () => {
    const { names } = await open();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('', 'QuotaExceededError'); });
    await paste('aa');
    vi.restoreAllMocks();
    expect(words('.said')).toBe('This much NOID was paid.');
    expect(words('[role=status]')).toContain('This browser has no room left.');
    expect(names()).toEqual([]);
  });
});

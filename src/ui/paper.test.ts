// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { certificate } from '.';
import { place, snapshot } from './frozen.example';

/** The lines of the page, in the order they were written. */
const lines = (pdf: string | null) => [...pdf!.matchAll(/Td \((.*)\) Tj/g)].map(([, text]) =>
  text!.replace(/\\(\d{3})/g, (_, octal: string) => ({ '205': '…' })[octal] ?? String.fromCharCode(parseInt(octal, 8))).replace(/\\(.)/g, '$1'));

test('names the day, the block, the root, the sums and who signed the checkpoint', () => {
  const text = lines(certificate(snapshot()));
  expect(text).toEqual(expect.arrayContaining([
    'On 15 January 2027 these places held',
    '1 284 500.25 NOID', '486 325, 2027-01-15 23:41 UTC', 'cd'.repeat(32), 'ab'.repeat(32),
    'Savings', '1 284 000', 'Café (till)', '500.25', 'o1qqqqqqqqqqqq…qqqqqqqqqq',
    'Checked on this device from the checkpoint at block 486 290,', 'signed by naezo on 14 January 2027.',
    'The server may have left coins out. This relies on whoever signed the checkpoint.',
    location.origin + location.pathname,
  ]));
  expect(text.join(' ')).not.toMatch(/block 0|No server/);
});

test('of recorded data it names the recording, not a server', () => {
  const text = lines(certificate(snapshot(), true)).join(' ');
  expect(text).toContain('The recording may have left coins out.');
  expect(text).not.toMatch(/the server/i);
});

test('is not made of anything short of verified', () => {
  for (const status of ['well_formed', 'unverified', 'rejected'] as const) {
    expect(certificate(snapshot(undefined, status))).toBeNull();
    expect(certificate(snapshot([place('Good', 'q', 1n), place('Bad', 'p', 1n, status)]))).toBeNull();
  }
  expect(certificate({ ...snapshot(), trust: null })).toBeNull();
});

test('prints the proven amounts, not what the file says', () => {
  const result = snapshot();
  result.says!.total = 9_000_000n;
  result.places[0]!.said = 9_000_000n;
  expect(certificate(result)).toBe(certificate(snapshot()));
});

test('a name that the font cannot print gives way to a number of the place', () => {
  expect(lines(certificate(snapshot([place('Копилка', 'q', 1n)])))).toContain('Place 1');
});

test('a place without a name is printed by its number', () => {
  const text = lines(certificate(snapshot([place('Savings', 'q', 1n), place('', 'p', 1n), place('  ', 'z', 1n)])));
  expect(text).toEqual(expect.arrayContaining(['Savings', 'Place 2', 'Place 3']));
});

test('a sum under one NOID stands in the headline, and no zero is drawn', () => {
  const small = certificate(snapshot([place('Till', 'q', 500_000n)])), one = certificate(snapshot([place('Till', 'q', 1_000_000n)]));
  expect(lines(small).slice(0, 2)).toEqual(['On 15 January 2027 this address held', '0.5 NOID.']);
  expect(small).not.toMatch(/ m\n/);                       // no outline on the page, only text and the squares of the code
  expect(lines(one)[1]).toBe('this much NOID.');
  expect(one).toMatch(/ m\n/);
});

test('says how many places did not fit', () => {
  const many = (count: number) => lines(certificate(snapshot(Array.from({ length: count }, (_, i) => place(`n${i}`, 'q', 1n)))));
  expect(many(17)).toContain('n16');
  expect(many(20)).not.toContain('n16');
  expect(many(20)).toContain('and 4 more places. They are in the sum and in the frozen proof.');
});

test('is a PDF whose table points at its objects', () => {
  const pdf = certificate(snapshot())!;
  expect(pdf).toMatch(/^%PDF-1\.4\n/);
  expect([...pdf].every((c) => c.charCodeAt(0) < 128)).toBe(true);
  const offsets = [...pdf.matchAll(/^(\d{10}) 00000 n /gm)].map(([, at]) => Number(at));
  expect(offsets).toHaveLength(7);
  offsets.forEach((at, i) => expect(pdf.slice(at)).toMatch(new RegExp(`^${i + 1} 0 obj\n`)));
  const [, length, stream] = pdf.match(/<< \/Length (\d+) >>\nstream\n([^]*?)endstream/)!;
  expect(stream).toHaveLength(Number(length));
});

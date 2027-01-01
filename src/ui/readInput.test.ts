import { expect, test } from 'vitest';
import { readInput } from '.';

const ADDRESS = `o1${'q'.repeat(58)}`;
const KEY = 'c0'.repeat(32);
const PHRASE = 'abandon ability able about above absent absorb abstract absurd abuse access accident';
const numbered = (mark: (at: number) => string) => PHRASE.split(' ').map((word, at) => mark(at + 1) + word).join(' ');
const bytes = (text: string) => new TextEncoder().encode(text);

test.each([ADDRESS, `  ${ADDRESS}\n`, ADDRESS.toUpperCase()])('an address: "%s"', (text) => {
  expect(readInput(text)).toEqual({ kind: 'address', address: ADDRESS });
});

test.each([
  ['a key', KEY],
  ['a key with a prefix', `0x${KEY.toUpperCase()}`],
  ['a key with a label', `secret: ${KEY}`],
  ['a phrase', PHRASE],
  ['a phrase on lines', PHRASE.replaceAll(' ', '\n')],
  ['a phrase with a label', `My seed: ${PHRASE}.`],
  ['a phrase with numbers', numbered((at) => `${at}. `)],
  ['a phrase with numbers in brackets', numbered((at) => `(${at}) `)],
  ['a phrase with a label and bare numbers', `seed: ${numbered((at) => `${at} `)}`],
])('a secret: %s', (_, text) => {
  expect(readInput(text)).toEqual({ kind: 'secret' });
});

test.each([
  ['nothing', ''],
  ['a short address', ADDRESS.slice(0, 56)],
  ['a long address', `${ADDRESS}q`],
  ['a mix of cases', ADDRESS.replace('qq', 'Qq')],
  ['a letter outside the alphabet', ADDRESS.replace('qq', 'bq')],
  ['a number', '300000'],
  ['a few words', 'where are my coins'],
  ['eleven words', PHRASE.slice(0, PHRASE.lastIndexOf(' '))],
  ['a long note', 'The rent for the flat in May, it is paid to Ada on the first day of a month'],
])('unknown: %s', (_, text) => {
  expect(readInput(text)).toEqual({ kind: 'unknown' });
});

test('a file is a secret only when it holds nothing but a key, or a phrase', () => {
  expect(readInput(bytes(`${KEY}\n`))).toEqual({ kind: 'secret' });
  expect(readInput(bytes(PHRASE))).toEqual({ kind: 'secret' });
  expect(readInput(bytes(`seed: ${PHRASE}`))).toEqual({ kind: 'secret' });
  expect(readInput(bytes(`{"root":"${KEY}"}`))).toEqual({ kind: 'file' });
  expect(readInput(new Uint8Array(4096))).toEqual({ kind: 'file' });
});

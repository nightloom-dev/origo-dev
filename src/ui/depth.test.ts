// @vitest-environment node
import { expect, test } from 'vitest';
import { DEPTH, share, sure, words, type Depth } from './depth';

const fast: Depth = { full: false, whole: 0, size: '4.5 MB' };
const reading: Depth = { full: true, whole: .5, size: '4.5 MB' };
const read: Depth = { ...reading, whole: 1 };

test('a balance is sure only when its slots are proven and nothing is left to read', () => {
  expect([fast, reading, read].map((depth) => sure(true, depth))).toEqual([true, false, true]);
  expect([fast, reading, read].some((depth) => sure(false, depth))).toBe(false);
});

test('the ink grows with the state that is read and is full only at its end', () => {
  expect(share(false, .25, read)).toBe(.25);
  expect(share(true, 1, reading)).toBeCloseTo(.65);
  expect(share(true, 1, read)).toBe(1);
});

test('the sentence promises that nothing is hidden only after the whole state', () => {
  expect(words(false, 'all 3 slots', read)).toBe('Your device is checking\nevery slot of it.');
  expect(words(true, 'all 3 slots', fast)).toBe('Your device checked all 3 slots.\nOne could still be hidden.');
  expect(words(true, 'all 3 slots', reading)).toBe('Your device is reading the whole state,\n4.5 MB.');
  expect(words(true, 'all 3 slots', read)).toBe('Your device read the whole state.\nNothing is hidden.');
});

test('the reader chooses between fast and full', () => {
  expect(DEPTH.options.map(({ full, label }) => [label, full])).toEqual([['Fast', false], ['Full', true]]);
});

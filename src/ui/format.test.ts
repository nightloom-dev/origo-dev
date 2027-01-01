import { expect, test } from 'vitest';
import {
  estimateTime,
  formatAmount,
  formatCount,
  formatDay,
  formatMany,
  formatMoment,
  formatSize,
  formatSpan,
  formatTook,
  shortAddress,
  shortRoot,
} from '.';

const MAX = 2n ** 64n - 1n;
const plain = (text: string) => text.replaceAll('\u00a0', ' ');
/** Seconds of a moment on the clock of the reader, whatever the zone of the machine. */
const local = (...parts: [number, number, number, number, number]) => BigInt(new Date(...parts).getTime() / 1000);

test.each([
  [formatCount(999n), '999'],
  [formatCount(126750), '126 750'],
  [formatCount(MAX), '18 446 744 073 709 551 615'],
  [formatAmount(MAX), '18 446 744 073 709.551615'],
  [formatMany(1n, 'slot'), '1 slot'],
  [formatMany(6, 'slot'), '6 slots'],
  [formatMany(0, 'entry', 'entries'), '0 entries'],
])('a number reads "%s"', (text, shown) => {
  expect(plain(text)).toBe(shown);
});

test('a number never breaks over two lines', () => {
  expect(formatMany(126750, 'block') + formatAmount(MAX) + formatSize(2048)).not.toContain(' ');
});

test('an address and a root keep both ends, and short text stays whole', () => {
  expect(shortAddress(`o1zdnc9e${'q'.repeat(46)}qhnp3t`)).toBe('o1zdnc9e…qhnp3t');
  expect(shortRoot(`b369d7${'0'.repeat(52)}a7bf25`)).toBe('b369d7…a7bf25');
  expect(shortRoot('b369d7a7bf25')).toBe('b369d7a7bf25');
});

test.each([
  [1, '1 byte'],
  [1023, '1 023 bytes'],
  [1536, '1.5 KB'],
  [421_888, '412 KB'],
  [1_048_575, '1.0 MB'],
  [5_662_310, '5.4 MB'],
])('a size of %i bytes', (bytes, shown) => {
  expect(plain(formatSize(bytes))).toBe(shown);
});

test.each([
  [4.2, '4 ms'],
  [999.7, '1.0 s'],
  [1900, '1.9 s'],
])('work of %d ms', (milliseconds, shown) => {
  expect(plain(formatTook(milliseconds))).toBe(shown);
});

test.each([
  [0n, '1 minute'],
  [62n, '31 minutes'],
  [120n, '1 hour'],
  [2879n, '1 day'],
  [9480n, '3 days 7 hours'],
  [8640n, '3 days'],
  [30_000n, '10 days'],
])('%s blocks take about that long', (blocks, shown) => {
  expect(plain(formatSpan(blocks))).toBe(shown);
});

test('the time of a height is worked out from a checked block', () => {
  const block = { height: 300_000n, hash: 'ab'.repeat(32), time: 1_798_761_600n };
  expect(estimateTime(300_120n, block)).toBe(block.time + 3600n);
  expect(estimateTime(299_998n, block)).toBe(block.time - 60n);
});

test('a day and a moment read as on the clock of the reader', () => {
  const moment = local(2026, 0, 15, 9, 41);
  expect(plain(formatDay(moment))).toBe('15 January');
  expect(plain(formatDay(local(2026, 8, 3, 0, 0), true))).toBe('3 September 2026');
  expect(plain(formatMoment(moment))).toBe('15 January, 09:41');
});

test('a time that no date can hold is printed instead of failing', () => {
  expect(formatDay(MAX)).toBe(`${MAX} seconds after 1970`);
  expect(formatMoment(MAX)).toBe(`${MAX} seconds after 1970`);
});

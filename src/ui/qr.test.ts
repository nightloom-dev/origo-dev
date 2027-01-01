import { expect, test } from 'vitest';
import { code } from './qr';

// A reader written from the standard, not from the writer. Data words of every block and correction words, by version, level M.
const BLOCKS: Record<number, [blocks: number[], correction: number]> = {
  1: [[16], 10], 2: [[28], 16], 3: [[44], 26], 4: [[32, 32], 18], 5: [[43, 43], 24], 6: [[27, 27, 27, 27], 16],
  7: [[31, 31, 31, 31], 18], 8: [[38, 38, 39, 39], 22], 9: [[36, 36, 36, 37, 37], 22],
};
const MIDDLES: Record<number, number[]> = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46] };
const MASKS: ((row: number, column: number) => boolean)[] = [
  (i, j) => (i + j) % 2 === 0, (i) => i % 2 === 0, (_, j) => j % 3 === 0, (i, j) => (i + j) % 3 === 0,
  (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0, (i, j) => (i * j) % 2 + (i * j) % 3 === 0,
  (i, j) => ((i * j) % 2 + (i * j) % 3) % 2 === 0, (i, j) => ((i + j) % 2 + (i * j) % 3) % 2 === 0,
];

const exp = [1];
while (exp.length < 255) { const next = exp.at(-1)! * 2; exp.push(next > 255 ? next ^ 0x11d : next); }
const times = (a: number, b: number) => (a && b ? exp[(exp.indexOf(a) + exp.indexOf(b)) % 255]! : 0);

function read(rows: boolean[][]): { text: string; version: number } {
  const n = rows.length, version = (n - 17) / 4, middles = MIDDLES[version]!;
  const format = [0, 1, 2, 3, 4, 5, 7, 8].map((x) => rows[8]![x]!).reduce((all, bit) => all * 2 + Number(bit), 0) >> 3;
  const head = format ^ 0b10101;
  expect(head >> 3, 'level M').toBe(0);
  const mask = MASKS[head & 7]!;
  const last = middles.at(-1);
  const reserved = (i: number, j: number) =>
    i === 6 || j === 6 || (i < 9 && (j < 9 || j >= n - 8)) || (i >= n - 8 && j < 9)
    || (version >= 7 && ((i < 6 && j >= n - 11) || (j < 6 && i >= n - 11)))
    || middles.some((a) => middles.some((b) =>
      !(a === 6 && b === 6) && !(a === 6 && b === last) && !(a === last && b === 6) && Math.abs(i - a) <= 2 && Math.abs(j - b) <= 2));
  const bits: number[] = [];
  let up = true;
  for (let right = n - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let k = 0; k < n; k++) for (const j of [right, right - 1]) {
      const i = up ? n - 1 - k : k;
      if (!reserved(i, j)) bits.push(Number(rows[i]![j] !== mask(i, j)));
    }
    up = !up;
  }
  const words = Array.from({ length: bits.length >> 3 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));
  const [sizes, correction] = BLOCKS[version]!, blocks = sizes.map((): number[] => []);
  let at = 0;
  for (let i = 0; i < Math.max(...sizes); i++) sizes.forEach((size, b) => { if (i < size) blocks[b]!.push(words[at++]!); });
  const data = blocks.flatMap((block) => [...block]);
  for (let i = 0; i < correction; i++) for (const block of blocks) block.push(words[at++]!);
  // A block without an error is divisible by every root of its correction.
  for (const block of blocks) for (let root = 0; root < correction; root++) expect(block.reduce((sum, word) => times(sum, exp[root]!) ^ word, 0)).toBe(0);
  const stream = data.map((word) => word.toString(2).padStart(8, '0')).join('');
  expect(stream.slice(0, 4), 'bytes').toBe('0100');
  const length = parseInt(stream.slice(4, 12), 2);
  return { version, text: new TextDecoder().decode(Uint8Array.from({ length }, (_, i) => parseInt(stream.slice(12 + i * 8, 20 + i * 8), 2))) };
}

// The longest text of every version, so each of its tables is used.
test.each([14, 26, 42, 62, 84, 106, 122, 152, 180].map((length, i) => [i + 1, length]))('version %i is read back, %i bytes', (version, length) => {
  const text = 'https://origo.example/app/?'.padEnd(length, 'aZ09-_~').slice(0, length);
  expect(read(code(text))).toEqual({ version, text });
});

test('letters of any language are read back', () => {
  expect(read(code('https://пример.рф/app/')).text).toBe('https://пример.рф/app/');
});

test('a text that does not fit is refused', () => {
  expect(() => code('a'.repeat(181))).toThrow(RangeError);
});

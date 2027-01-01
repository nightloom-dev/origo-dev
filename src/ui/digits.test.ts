// @vitest-environment node
// drawn.json holds what the approved JavaScript drawing answers to the same inputs: [inputs, answer].
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { cut, shares, stems, type Cell } from './cut';
import { digit, inked, moved, one, ring, unclosed } from './digits';

type Drawn<In extends unknown[], Out> = [In, Out][];
const drawn = JSON.parse(readFileSync(new URL('./drawn.json', import.meta.url), 'utf8')) as {
  digit: Drawn<Parameters<typeof digit>, string>;
  inked: Drawn<Parameters<typeof inked>, ReturnType<typeof inked>>;
  ring: Drawn<Parameters<typeof ring>, string>;
  one: Drawn<Parameters<typeof one>, string>;
  unclosed: Drawn<Parameters<typeof unclosed>, string>;
  shifted: [Parameters<typeof unclosed>, path: string, axis: string][];
  cut: Drawn<Parameters<typeof cut>, Cell[]>;
  shares: Drawn<Parameters<typeof shares>, Cell[]>;
  stems: Drawn<Parameters<typeof stems>, [number, number]>;
};

test('needs no page', () => {
  expect(typeof document).toBe('undefined');
});

test('every digit has the outline of the approved drawing, in big, small and flat cells', () => {
  expect(drawn.digit).toHaveLength(80);
  for (const [input, path] of drawn.digit) expect(digit(...input), input.join(' ')).toBe(path);
});

test('a digit with less ink keeps the middle of its strokes', () => {
  expect(drawn.inked).toHaveLength(10);
  for (const [input, answer] of drawn.inked) expect(inked(...input), input.join(' ')).toEqual(answer);
});

test('a ring and a one can be drawn anywhere on the page', () => {
  for (const [input, path] of drawn.ring) expect(ring(...input)).toBe(path);
  for (const [input, path] of drawn.one) expect(one(...input)).toBe(path);
});

test('the one closes into the zero as in the approved drawing', () => {
  expect(drawn.unclosed).toHaveLength(5);
  for (const [input, path] of drawn.unclosed) expect(unclosed(...input).path).toBe(path);
});

test('another line of the closing stroke can be made outside', () => {
  expect(drawn.shifted).toHaveLength(3);
  for (const [input, path, axis] of drawn.shifted) {
    const [from, zero, e] = input, stroke = unclosed(...input);
    expect(stroke.path).toBe(path);
    const { x, y, w, h, sv, sh } = zero, middle = from.x + from.w - from.stem / 2, drop = from.drop * Math.min(1, 6 * e) / 2;
    const ring = stroke.edge(x + sv / 2, y + sh / 2, x + w - sv / 2, y + h - sh / 2);
    const top = from.y + from.thick / 2;
    const line = stroke.cut(stroke.bend(ring, (p) => [middle, from.y + from.h - (y + h - sh / 2 - p[1])], [middle, top],
      [[middle, top], [from.x, top + from.drop]], drop));
    expect(line.map(([x, y], i) => `${i ? 'L' : 'M'}${+x.toFixed(2)} ${+y.toFixed(2)}`).join('')).toBe(axis);
  }
});

test('numbers are cut into the same widths and gaps', () => {
  for (const [input, cells] of drawn.cut) expect(cut(...input), input.join(' ')).toEqual(cells);
  for (const [input, cells] of drawn.shares) expect(shares(...input)).toEqual(cells);
  for (const [input, strokes] of drawn.stems) expect(stems(...input)).toEqual(strokes);
});

test.each(['7', '1234567', '123456789012'])('%s fills its room from edge to edge', (text) => {
  const cells = cut(text);
  expect(cells.map(({ c }) => c).reverse().join('')).toBe(text);
  expect(cells.reduce((sum, { w, g }) => sum + w + g, 0)).toBeCloseTo(1, 12);
});

test('a path moves as a whole, and the radii of its arcs stay', () => {
  expect(moved('M0 5A5 5 0 0 1 5 0L9 0Z', 10, -2)).toBe('M10 3A5 5 0 0 1 15 -2L19 -2Z');
});

test('what is not a digit is refused', () => {
  expect(() => digit('.', 10, 20, 3, 3)).toThrow('not a digit');
});

// How a number is cut for the room it has. The numerals themselves are in digits.ts.

const GAP = .06, THOUSAND = .25;                           // in widths of a digit

/** The place of a digit: c is the digit, w its width and g the gap behind it, both as shares of the whole room. */
export interface Cell { c: string; w: number; g: number }

// Narrow digits carry heavy stems, wide ones lighter. In a flat cell the stem stays in proportion to the bar.
export function stems(w: number, h: number): [sv: number, sh: number] {
  const sh = Math.min(.352 * w, .238 * h), flat = Math.max(0, Math.min(1, (w / h - .34) / .94));
  return [Math.min(w * (.3925 - .1055 * flat), 1.8 * sh), sh];
}

// The digits of a number from the right.
export function cut(text: string, gap = GAP, thousand = THOUSAND): Cell[] {
  const digits = [...text.replace(/\D/g, '')].reverse(), n = digits.length, groups = Math.floor((n - 1) / 3);
  const w = 1 / (n + gap * (n - 1 - groups) + thousand * groups);
  return digits.map((c, i) => ({ c, w, g: i ? (i % 3 ? gap : thousand) * w : 0 }));
}

// cut() drops what is not a digit, so 1.5 would stand there as 15. What goes to the page is checked here first.
export function whole(text: string): string {
  if (!/^\d*([\s,]\d{3})*$/.test(text)) throw new RangeError(`not a whole number: ${text}`);
  return text;
}

/** The width a number takes of its room. tall: the height it was cut for. */
export function across(cells: { w: number }[], room: number, tall: number): number {
  return Math.min(room, 1.4 * tall / Math.max(...cells.map(({ w }) => w)) ** 2);   // a lonely digit would turn into a racecourse
}

// Several numbers in one line, each as wide as its share of the whole.
export function shares(list: { text: string; share: number }[], gap: number): Cell[] {
  const all = list.reduce((sum, { share }) => sum + share, 0), room = 1 - gap * (list.length - 1);
  return [...list].reverse().flatMap(({ text, share }, k) => cut(whole(text)).map(({ c, w, g }, i) => {
    const part = room * share / all;
    return { c, w: w * part, g: i ? g * part : k ? gap : 0 };
  }));
}

// A QR code for a short link: bytes, error correction M, versions 1 to 9.

const WORDS = [0, 16, 28, 44, 64, 86, 108, 124, 154, 182], EC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22], BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5];
const ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];

const times = (a: number, b: number) => { let r = 0; for (let i = 7; i >= 0; i--) { r = r << 1 ^ (r >> 7) * 0x11d; r ^= (b >> i & 1) * a; } return r; };
function remainder(data: number[], n: number): number[] {
  const g = Array<number>(n).fill(0), out = Array<number>(n).fill(0);
  g[n - 1] = 1;
  for (let i = 0, root = 1; i < n; i++, root = times(root, 2)) for (let j = 0; j < n; j++) g[j] = times(g[j]!, root) ^ (g[j + 1] ?? 0);
  for (const b of data) { const k = b ^ out.shift()!; out.push(0); g.forEach((v, i) => { out[i]! ^= times(v, k); }); }
  return out;
}
const MASKS: ((x: number, y: number) => number)[] = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];

/** Rows of the code from the top, `true` is dark. A text over 180 bytes throws. */
export function code(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)], v = WORDS.findIndex((w) => bytes.length + 2 <= w), n = 17 + 4 * v;
  if (v < 0) throw new RangeError('too long for a QR code');
  const words = WORDS[v]!, ec = EC[v]!, count = BLOCKS[v]!, a = ALIGN[v]!;
  // the message
  const bits: number[] = [], put = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push(value >> i & 1); };
  put(4, 4); put(bytes.length, 8); bytes.forEach((b) => put(b, 8)); put(0, Math.min(4, words * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = Array.from({ length: bits.length / 8 }, (_, i) => parseInt(bits.slice(8 * i, 8 * i + 8).join(''), 2));
  for (let pad = 0xec; data.length < words; pad ^= 0xec ^ 0x11) data.push(pad);
  // blocks and their correction, mixed
  const less = Math.floor(words / count), long = words % count, blocks: { part: number[]; fix: number[] }[] = [];
  for (let i = 0, at = 0; i < count; i++) { const size = less + (i >= count - long ? 1 : 0), part = data.slice(at, at += size); blocks.push({ part, fix: remainder(part, ec) }); }
  const stream: number[] = [];
  for (let i = 0; i <= less; i++) for (const b of blocks) if (i < b.part.length) stream.push(b.part[i]!);
  for (let i = 0; i < ec; i++) for (const b of blocks) stream.push(b.fix[i]!);
  // the frame
  const on = Array.from({ length: n }, () => Array<boolean>(n).fill(false)), fixed = on.map((r) => r.slice());
  const set = (x: number, y: number, k: number | boolean) => { if (x >= 0 && y >= 0 && x < n && y < n) { on[y]![x] = Boolean(k); fixed[y]![x] = true; } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]] as const) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, d !== 2 && d !== 4); }
  a.forEach((cx, i) => a.forEach((cy, j) => { if (!(i === 0 && j === 0 || i === 0 && j === a.length - 1 || i === a.length - 1 && j === 0)) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1); }));
  const format = (mask: number) => {
    let r = mask;
    for (let i = 0; i < 10; i++) r = r << 1 ^ (r >> 9) * 0x537;
    const f = (mask << 10 | r) ^ 0x5412, bit = (i: number) => f >> i & 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
    set(8, n - 8, 1);
  };
  format(0);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = r << 1 ^ (r >> 11) * 0x1f25; const f = v << 12 | r; for (let i = 0; i < 18; i++) { const x = n - 11 + i % 3, y = Math.floor(i / 3); set(x, y, f >> i & 1); set(y, x, f >> i & 1); } }
  // the stream runs up and down in pairs of columns
  let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = (right + 1 & 2) === 0 ? n - 1 - k : k;
      if (!fixed[y]![x] && i < stream.length * 8) { on[y]![x] = Boolean(stream[i >> 3]! >> 7 - (i & 7) & 1); i++; }
    }
  }
  // the mask that disturbs the reader least
  const turn = (m: number) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y]![x] && MASKS[m]!(x, y) === 0) on[y]![x] = !on[y]![x]; };
  const bad = () => {
    let cost = 0, dark = 0;
    for (const get of [(a: number, b: number) => on[a]![b], (a: number, b: number) => on[b]![a]]) for (let y = 0; y < n; y++) {
      let run = 1;
      for (let x = 1; x <= n; x++) if (x < n && get(y, x) === get(y, x - 1)) run++; else { if (run >= 5) cost += run - 2; run = 1; }
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { dark += Number(on[y]![x]); if (x && y && on[y]![x] === on[y - 1]![x] && on[y]![x] === on[y]![x - 1] && on[y]![x] === on[y - 1]![x - 1]) cost += 3; }
    return cost + 10 * Math.floor(Math.abs(dark * 20 / n / n - 10));
  };
  let best = 0, least = Infinity;
  for (let m = 0; m < 8; m++) { turn(m); format(m); const c = bad(); if (c < least) [best, least] = [m, c]; turn(m); }
  turn(best);
  format(best);
  return on;
}

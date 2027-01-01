// Origo numerals, drawn for the exact cell they have to fill.
//
// Every digit is cut from one skeleton (the same bowl, the same stem), so two different digits printed
// on top of each other share most of their edges. Stretching a font to fit the screen would bend the curves
// and thin the strokes. Here the arcs stay round and the strokes stay even at any size.
//
// w, h: the cell. sv, sh: thickness of the vertical and the horizontal strokes.
// The result is an SVG path. Fill it with the nonzero rule: all shapes run clockwise, holes run back.

type Point = [x: number, y: number];

const n = (v: number) => +v.toFixed(2);
const M = (x: number, y: number) => `M${n(x)} ${n(y)}`;
const L = (x: number, y: number) => `L${n(x)} ${n(y)}`;
const A = (r: number, sweep: 0 | 1, x: number, y: number) => `A${n(r)} ${n(r)} 0 0 ${sweep} ${n(x)} ${n(y)}`;
const box = (x0: number, y0: number, x1: number, y1: number) => `${M(x0, y0)}${L(x1, y0)}${L(x1, y1)}${L(x0, y1)}Z`;

function poly(points: Point[]): string {
  const area = points.reduce((sum, [x, y], i) => {
    const [u, v] = points[(i + 1) % points.length]!;
    return sum + x * v - u * y;
  }, 0);
  const p = area < 0 ? [...points].reverse() : points;
  return p.map(([x, y], i) => (i ? L : M)(x, y)).join('') + 'Z';
}

// A stadium with a stadium-shaped hole: the zero, both halves of the eight, the bowl of the six.
export function ring(x0: number, y0: number, x1: number, y1: number, sv: number, sh: number): string {
  const R = Math.min(x1 - x0, y1 - y0) / 2;
  const u0 = x0 + sv, v0 = y0 + sh, u1 = x1 - sv, v1 = y1 - sh;
  const r = Math.max(0, Math.min(u1 - u0, v1 - v0) / 2);
  return M(x0, y0 + R) + A(R, 1, x0 + R, y0) + L(x1 - R, y0) + A(R, 1, x1, y0 + R)
    + L(x1, y1 - R) + A(R, 1, x1 - R, y1) + L(x0 + R, y1) + A(R, 1, x0, y1 - R) + 'Z'
    + M(u0, v0 + r) + L(u0, v1 - r) + A(r, 0, u0 + r, v1) + L(u1 - r, v1) + A(r, 0, u1, v1 - r)
    + L(u1, v0 + r) + A(r, 0, u1 - r, v0) + L(u0 + r, v0) + A(r, 0, u0, v0 + r) + 'Z';
}

// The one: a stem and a flag that reaches the left edge. drop: how far the flag falls, thick: its height.
// top: where the stem begins. x0, y0: the corner of the cell.
export function one(w: number, h: number, sv: number, drop = .15 * h, thick = 1.35 * sv, inset = 0, top = 0, x0 = 0, y0 = 0): string {
  const x = x0 + w - sv - inset, y = y0 + top;
  return box(x, y, x + sv, y0 + h) + poly([[x + 1, y], [x + 1, y + thick], [x0, y + drop + thick], [x0, y + drop]]);
}

// A line of points: how far each of them is from the beginning, and the point at any distance.
function along(line: Point[]) {
  const far = [0];
  for (let i = 1; i < line.length; i++) far.push(far[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
  const at = (s: number) => {
    let i = 1;
    while (i < line.length - 1 && far[i]! < s) i++;
    const k = far[i]! > far[i - 1]! ? Math.min(1, (s - far[i - 1]!) / (far[i]! - far[i - 1]!)) : 1;
    return between(line[i - 1]!, line[i]!, k);
  };
  return { far, at, all: far.at(-1)! };
}
const between = (a: Point, b: Point, k: number): Point => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

/** The cell of a one and its stem. drop, thick: as in `one`. */
export interface OneCell { x: number; y: number; w: number; h: number; stem: number; drop: number; thick: number }
/** The cell of a zero and the strokes of its ring. */
export interface ZeroCell { x: number; y: number; w: number; h: number; sv: number; sh: number }
type Edge = Record<'foot' | 'corner' | 'flag' | 'rest', Point[]>;

// Between the one and the zero. The stem of the one is the right side of the ring, and its flag is the beginning
// of the arc. e bends both into place, g carries the stroke on around the left side until it meets its own foot.
// path: the shape. edge, bend and cut made its two edges, and make any other line of the same stroke, such as its middle:
// edge is that line in the ring, bend pulls it back towards the one, cut ends it where the stroke has come.
export function unclosed({ x: x0, y: y0, w: w0, h: h0, stem, drop, thick }: OneCell, { x, y, w, h, sv, sh }: ZeroCell, e: number, g: number) {
  const steps = Array.from({ length: 41 }, (_, i) => i / 40), half = Math.PI / 2, W = x0 + w0, H = y0 + h0, s = W - stem;
  const seam = x + w - sv - Math.max(0, Math.min(w - 2 * sv, h - 2 * sh) / 2);               // here the ring closes
  const slope = (v: number, off: number) => v * Math.max(0, 1 - v / off) ** 2;                // sets off like v and is soon back at nothing
  // one edge of the ring: from the foot up the right side to the left end of the flag, and the rest of the way
  const edge = (x0: number, y0: number, x1: number, y1: number): Edge => {
    const r = Math.max(0, Math.min(x1 - x0, y1 - y0) / 2);
    const arc = (cx: number, cy: number, from: number) => steps.map((k): Point => [cx + r * Math.cos((from - k) * half), cy + r * Math.sin((from - k) * half)]);
    return {
      foot: [[seam, y1], ...arc(x1 - r, y1 - r, 1)], corner: arc(x1 - r, y0 + r, 0), flag: [[x1 - r, y0], ...arc(x0 + r, y0 + r, -1)],
      rest: [...steps.map((k): Point => [x0, y0 + r + (y1 - y0 - 2 * r) * k]), ...arc(x0 + r, y1 - r, 2), [seam, y1]],
    };
  };
  const bend = (ring: Edge, foot: (p: Point) => Point, corner: Point, flag: Point[], dip: number): Point[] => {        // the same edge of the one, bent towards the ring
    const now = along(flag), then = along(ring.flag), rest = along(ring.rest), p = flag.at(-2)!, q = flag.at(-1)!;
    const marks = [...now.far.map(v => v / now.all), ...then.far.map(v => v / then.all), ...steps].sort((a, b) => a - b);
    // the stroke leaves the flag in the direction in which the flag points, and only then follows the ring
    const run = (1 - e) * now.all / Math.hypot(q[0] - p[0], q[1] - p[1]) / then.all, off = Math.min(rest.all / 2, then.all);
    return [...ring.foot.map(p => between(foot(p), p, e)), ...ring.corner.map(p => between(corner, p, e)),
      ...marks.map(f => between(now.at(f * now.all), then.at(f * then.all), e)).map(([x, y], i): Point => [x, y - (1 - e) * dip * slope(marks[i]!, .5)]),
      ...ring.rest.map((b, i): Point => {
        const [x, y] = between(q, b, e), on = run * slope(rest.far[i]!, off);
        return [x + (q[0] - p[0]) * on, y + (q[1] - p[1]) * on];
      })];
  };
  const outer = edge(x, y, x + w, y + h), inner = edge(x + sv, y + sh, x + w - sv, y + h - sh), soft = Math.min(1, 6 * e), flat = s - x0;
  const round = .9 * Math.min(1, 1.6 * e) * Math.min(stem, Math.hypot(flat, drop)), far = round / Math.hypot(flat, drop);    // the shoulder of the one
  const out = bend(outer, () => [W, H], [W, y0], [[W, y0], ...steps.map(k => between(between([s + round, y0], [s, y0], k), between([s, y0], [s - flat * far, y0 + drop * far], k), k)), [x0, y0 + drop]], 0);
  const back = bend(inner, p => [s, H - (y + h - sh - p[1])], [s, y0 + thick],      // the inside of the foot leans over slowly
    [[s, y0 + thick], [x0, y0 + drop + thick]], drop * soft);
  const { far: way, all } = along(outer.rest), last = way.findLastIndex(v => v <= g * all), k = g < 1 ? (g * all - way[last]!) / (way[last + 1]! - way[last]!) : 0;
  const cut = (line: Point[]) => {                         // the stroke has come this far
    const n = line.length - way.length + last;
    return k > 0 ? [...line.slice(0, n + 1), between(line[n]!, line[n + 1]!, k)] : line.slice(0, n + 1);
  };
  return { path: poly([...cut(out), ...cut(back).reverse()]), edge, bend, cut };
}

// The leg of the two leaves the bowl vertically, eases into a straight line and keeps its thickness.
function leg(w: number, h: number, sv: number, sh: number, T: number): string {
  const ax = w - sv / 2, t = .2 * h, py = T + t, meet = h - sh - .03 * h * Math.min(1, sv / (.25 * w));      // a thin leg runs into the foot
  let lo = .02, hi = 1.57;                                 // angle at which the inner edge meets the left side
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2, x = ax - Math.sin(m) * sv / 2, y = py - Math.cos(m) * sv / 2;
    if (y + x * Math.tan(m) > meet) hi = m; else lo = m;
  }
  const dx = -Math.cos(lo), dy = Math.sin(lo);
  const p: [Point, Point, Point, Point] = [[ax, T - .5], [ax, py - .06 * t], [ax + dx * .62 * t, py + dy * .62 * t], [ax + dx * 1.7 * t, py + dy * 1.7 * t]];
  const inner: Point[] = [], outer: Point[] = [];
  for (let i = 0; i <= 96; i++) {
    const k = i / 96, q = 1 - k;
    const at = (j: 0 | 1) => q ** 3 * p[0][j] + 3 * q * q * k * p[1][j] + 3 * q * k * k * p[2][j] + k ** 3 * p[3][j];
    const to = (j: 0 | 1) => q * q * (p[1][j] - p[0][j]) + 2 * q * k * (p[2][j] - p[1][j]) + k * k * (p[3][j] - p[2][j]);
    const len = Math.hypot(to(0), to(1)), tx = to(0) / len, ty = to(1) / len;
    const a: Point = [at(0) - ty * sv / 2, at(1) + tx * sv / 2], b: Point = [at(0) + ty * sv / 2, at(1) - tx * sv / 2];
    const last = inner.at(-1);
    if (!last || (a[0] - last[0]) * tx + (a[1] - last[1]) * ty > 0) inner.push(a);   // no loops on a tight bend
    if (b[1] < h) outer.push(b);
  }
  const [ox, oy] = outer.at(-1)!, [ix, iy] = inner.at(-1)!;
  return poly([...inner, [0, iy + (0 - ix) * dy / dx], [0, h], [ox + dx * (h - oy) / dy, h], ...outer.reverse()]);
}

const each = (d: string, to: (x: number, y: number) => Point) => d.replace(/([MLA])([^MLAZ]*)/g, (_, op: string, args: string) => {
  const v = args.trim().split(' ').map(Number), y = v.pop()!, x = v.pop()!;
  return op + [...v, ...to(x, y).map(n)].join(' ');
});
const turn = (d: string, w: number, h: number) => each(d, (x, y) => [w - x, h - y]);                // the nine is the six turned over
export const moved = (d: string, dx: number, dy: number) => each(d, (x, y) => [x + dx, y + dy]);

export function digit(c: string, w: number, h: number, sv: number, sh: number, lost = 0): string {
  const B = (h + sh) / 2;                                  // height of a bowl: two of them overlap by one stroke
  const T = B / 2;                                         // where the open ends are cut
  const R = Math.min(w, B) / 2, r = Math.max(0, Math.min(w - 2 * sv, B - 2 * sh) / 2);
  const top = h - B;                                       // top of the lower bowl
  // from an open left end over the top and down the right side
  const over = (y: number) => M(0, y) + L(0, R) + A(R, 1, R, 0) + L(w - R, 0) + A(R, 1, w, R);
  const back = (y: number) => L(w - sv, sh + r) + A(r, 0, w - sv - r, sh) + L(sv + r, sh) + A(r, 0, sv, sh + r) + L(sv, y) + 'Z';
  // from the top of the lower bowl around to its open left end and back along the inside
  const under = L(w - R, top) + A(R, 1, w, top + R) + L(w, h - R) + A(R, 1, w - R, h) + L(R, h) + A(R, 1, 0, h - R)
    + L(0, h - T) + L(sv, h - T) + L(sv, h - sh - r) + A(r, 0, sv + r, h - sh) + L(w - sv - r, h - sh)
    + A(r, 0, w - sv, h - sh - r) + L(w - sv, top + sh + r) + A(r, 0, w - sv - r, top + sh);

  switch (c) {
    case '0': return ring(0, 0, w, h, sv, sh);
    case '1': return one(w, h, sv, .15 * h, 1.35 * sv, .06 * w);
    case '2': return over(T) + L(w, T) + L(w - sv, T) + back(T) + leg(w, h, sv, sh, T) + box(0, h - sh, w, h);
    case '3': return over(T) + L(w, B - R) + A(R, 1, w - R, B) + L(w / 2, B) + L(w / 2, B - sh)
      + L(w - sv - r, B - sh) + A(r, 0, w - sv, B - sh - r) + back(T)
      + M(w / 2, top) + under + L(w / 2, top + sh) + 'Z' + box(.37 * w, top, w / 2 + 1, B);
    case '4': {
      const x = w - sv - .115 * w, y = .615 * (h + lost), foot = Math.min(x, .9 * sv / Math.sin(Math.atan2(y, x)));
      const notch = y - (x - foot) * y / x;
      return box(x, 0, x + sv, h) + box(0, y, w, y + sh)
        + poly([[0, y + 1], [0, y], [x, 0], [x + 1, 0], [x + 1, notch], [x, notch], [foot, y], [foot, y + 1]]);
    }
    case '5': {
      const x = Math.max(0, sv - 1), y = x < R ? top + R - Math.sqrt(R * R - (R - x) ** 2) : top, dip = .4 * sh;
      let join = L(x, y) + (x < R ? A(R, 1, R, top) : '');
      if (y - top > dip) {                                 // a thin bowl is joined by a bar with a shallow dip
        join = '';
        for (let i = 0; i <= 12; i++) join += L(x + (R - x) * i / 12, top + dip * (1 - i / 12) ** 2);
      }
      return box(0, 0, w, sh) + box(0, 0, sv, top + sh) + M(x, top + sh) + join + under + 'Z';
    }
    case '6': return over(h - T) + L(w, T) + L(w - sv, T) + back(h - T) + ring(0, top, w, h, sv, sh);
    case '7': {
      let d = 1.1 * sv;                                    // measured along the bar: in a flat cell the leg has to be cut wider
      for (let i = 0; i < 4; i++) d = Math.min(.6 * w, Math.max(1.1 * sv, sh * Math.hypot(1, (.83 * w - d) / (h - sh))));
      return box(0, 0, w, sh) + poly([[w, 0], [w, sh], [.17 * w + d, h], [.17 * w, h], [w - d, sh], [w - d, 0]]);
    }
    case '8': return ring(0, 0, w, B, sv, sh) + ring(0, top, w, h, sv, sh);
    case '9': return turn(digit('6', w, h, sv, sh), w, h);
    default: throw new Error(`not a digit: ${c}`);
  }
}

// The same digit with less ink: the middle of every stroke stays where it is, only the thickness changes.
// k: from 0, no ink, to 1, the full stroke. Answers with the shift from the corner of the cell and the path.
export function inked(c: string, w: number, h: number, sv: number, sh: number, k: number): [dx: number, dy: number, path: string] {
  const a = (1 - k) * sv, b = (1 - k) * sh;
  return [a / 2, b / 2, digit(c, w - a, h - b, k * sv, k * sh, b)];
}

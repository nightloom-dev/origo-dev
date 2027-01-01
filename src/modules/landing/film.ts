// The page is one continuous take. This file knows how it looks at any moment.
//
// The screen is divided into tracks, like a table, and every numeral is cut again for the cell it stands in.
// Nothing travels across the screen: the tracks share the same room, so one can only grow while the others give way.
// Only what the eye should follow keeps its weight while the tracks run. All other numerals are hairlines then:
// they give their ink back first, and take it again when the table stands.
// at: which screen stands there. 0 the lie, 1 five questions, 2 the wallet, 3 the receipt, 4 two people, 5 one address,
// 6 no trusted server. A fraction is the way from one screen to the next.

import { stems as common } from '../../ui/cut';
import { digit, inked, one, ring, type OneCell, type ZeroCell } from '../../ui/digits';
import { calm, curve, mix, part, SWELL } from '../../ui/motion';
import { closing } from './closing';

export const OLIVE = '#7a7a00', ULTRAMARINE = '#2b2be0';
export const PAPER = '#ffffff';

/** A place on the sheet, in device pixels. */
export interface Box { x: number; y: number; w: number; h: number }
type Strokes = [sv: number, sh: number];
/** One digit of the big number: which one stands there and the share of its ink. */
interface Printed { c: number; k: number }
/** A digit that was caught as a lie. t: how long ago, in ms. i: the number of its cell. */
export interface Lie { was: number; t: number; i: number }
/** The big number of the first screen. falling: prints the lies that still fall, in the cells of their digits. */
export interface Hero { cells: Box[]; now: Printed[]; truth: string; proof: number; falling: (cells: Box[]) => void }
/** The boxes of the finished screens, in device pixels. */
export interface Places {
  /** The rows of the table, each with its number. */
  rows: (Box & { n: string })[];
  /** The cells of 1 284 500. */
  seven: Box[];
  /** Twenty-one. */
  two: Box;
  uno: Box;
  /** The big two and the big one. */
  second: Box;
  first: Box;
  /** The ring. */
  zero: Box;
}
const HEAVY = curve(.55, 0, .1, 1);                        // a big mass: it gives way at once, runs, and takes long to stand
const DRAIN = curve(.3, .05, .45, 1);                      // water leaving: fast while the tank is full

// ---------------------------------------------------------------- time

// Every scene has up to three beats: somebody says something, it stands there long enough to be read, your device answers.
// A beat is how long it lasts, in ms: [on the way there, for a hand that pushes on meanwhile, on the way back].
export const BEATS: [there: number, pushed: number, back: number][][] = [
  [[1350, 850, 800], [750, 40, 40], [1500, 950, 500]],     // the number becomes a table | a server says all of it | your device goes through it
  [[1300, 800, 800], [900, 40, 40], [1450, 900, 850]],     // the last zero takes the screen | so says the wallet | the other digits come back
  [[1600, 1000, 900], [950, 40, 40], [1350, 850, 650]],    // twenty-one minutes | the nodes know them | they forget, the receipt does not
  [[1300, 800, 850], [150, 40, 40], [1000, 600, 350]],     // two stay | that is the news | who they are
  [[1400, 900, 850], [150, 40, 40], [1000, 600, 350]],     // one | that is the news | how its lock works
  [[1950, 1200, 1050]],                                    // the one closes into a zero
];
export const LENGTH = BEATS.map(beats => beats.reduce((sum, [ms]) => sum + ms, 0));
export const ANSWER = BEATS.map(beats => beats.slice(0, -1).reduce((sum, [ms]) => sum + ms, 0));        // when the last beat begins
export const PASS = (r: number) => ANSWER[0]! + 120 * r, SOAK = 620;  // when the second ink reaches row r of the table, and how long it soaks in

// ---------------------------------------------------------------- printing

// A sheet is one canvas printed in two inks. It is measured in device pixels, so all edges stay sharp.
// Olive is laid down first and as one layer, ultramarine is printed over it: where both meet, they make black.
export class Sheet {
  readonly ink: CanvasRenderingContext2D;
  readonly cuts = new Map<string, [dx: number, dy: number, path: Path2D]>();
  dye = 1;                                                 // the share of ink in everything that is printed
  k = 1;                                                   // device pixels in one CSS pixel
  w = 0;
  h = 0;
  private size = '';
  constructor(readonly canvas: HTMLCanvasElement) {
    this.ink = canvas.getContext('2d', { alpha: false })!;
  }
  get stale() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    return this.size !== `${w} ${h} ${devicePixelRatio}`;
  }
  fit() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.size = `${w} ${h} ${devicePixelRatio}`;
    this.k = Math.min(devicePixelRatio, Math.sqrt(12e6 / (w * h)));      // enough for a sharp 4K screen, not more
    this.w = this.canvas.width = Math.round(w * this.k);
    this.h = this.canvas.height = Math.round(h * this.k);
  }
  box(el: Element): Box {
    const r = el.getBoundingClientRect(), o = this.canvas.getBoundingClientRect(), k = this.k;
    const w = Math.round(r.width * k), h = Math.round(r.height * k);
    return { x: Math.min(Math.round((r.left - o.left) * k), this.w - w), y: Math.min(Math.round((r.top - o.top) * k), this.h - h), w, h };
  }
  clear() {
    this.ink.setTransform(1, 0, 0, 1, 0, 0);
    this.ink.globalCompositeOperation = 'source-over';
    this.ink.fillStyle = PAPER;
    this.ink.fillRect(0, 0, this.w, this.h);
  }
  with(color: string) {
    this.ink.globalCompositeOperation = color === ULTRAMARINE ? 'multiply' : 'source-over';
    this.ink.fillStyle = color;
  }
  fill(path: Path2D, x = 0, y = 0) {
    this.ink.setTransform(1, 0, 0, 1, x, y);
    this.ink.fill(path);
  }
  // one numeral in its cell, with the share k of its ink
  cell(c: number | string, x: number, y: number, w: number, h: number, [sv, sh]: Strokes, k = 1) {
    k *= this.dye * (+c === 2 ? part(w / h, 22, 12) : 1);   // the leg of a two cannot get thin in a very flat cell: it leaves a little earlier
    if (w < .35 || h < .35 || k <= 0) return;
    const key = `${c} ${w.toFixed(2)} ${h.toFixed(2)} ${sv.toFixed(2)} ${sh.toFixed(2)} ${k.toFixed(3)}`;
    let cut = this.cuts.get(key);
    if (!cut) {
      if (this.cuts.size > 900) this.cuts.clear();
      const [dx, dy, d] = k === 1 ? [0, 0, digit(String(c), w, h, sv, sh)] as const : inked(String(c), w, h, sv, sh, k);
      this.cuts.set(key, cut = [dx, dy, new Path2D(d)]);
    }
    this.fill(cut[2], x + cut[0], y + cut[1]);
  }
  // A lie leans over its own foot, loses its hold and falls out of the page, as on the banner.
  // t: how long ago it was caught, in ms. i: the number of its cell, so that neighbours fall to different sides.
  topple({ was, t, i }: Lie, { x, y, w, h }: Box, [sv, sh]: Strokes) {
    if (t <= 0) return this.cell(was, x, y, w, h, [sv, sh]);
    const [foot, way] = FOOT[was] ?? [i % 2 ? .3 : .7, i % 2 ? -1 : 1], u = t / LEAN;
    const turn = way * (u < 1 ? 8 * u * u : 8 + 16 * (u - 1)) * Math.PI / 180, s = Math.max(0, t - .7 * LEAN), drop = s * s * h * 1.25e-5;
    if (y + drop > this.h * 1.15) return;
    this.ink.setTransform(1, 0, 0, 1, x + foot * w, y + h + drop);
    this.ink.rotate(turn);
    this.ink.translate(-foot * w, -h);
    this.ink.fill(new Path2D(digit(String(was), w, h, sv, sh)));
  }
}
export const FALL = 780, GONE = 430;                       // the whole fall, and when the lie is out of sight, in ms
const LEAN = 250, FOOT: Record<number, [foot: number, way: number]> = { 1: [.5, -1], 4: [.5, -1], 7: [.6, 1] };         // a one and a four tip over their stem, a seven to the front

// The cells of the film get flatter than any cell of the app. The stem gives way sooner there,
// or a squeezed digit would turn into a black beam.
export const stems = (w: number, h: number): Strokes => {
  const [sv, sh] = common(w, h);
  return [Math.min(sv, sh * mix(1.8, 1.25, part(w / h, 1.5, 3))), sh];
};

// A cell that is only opening, or nearly closed, holds a thin digit: nothing dense ever stands in a narrow gap.
const room = (w: number, h: number, W: number, H: number) => SWELL(part(Math.min(w / W, h / H), .1, .6));
const HAIR = 1.2;                                          // a hairline, in CSS pixels

// ---------------------------------------------------------------- tracks

// A track is [where it is now, where it will be]. Each of both is [its beginning, its size], or nothing: then it has no room.
// All tracks change together, so together they always fill the same room. a, b: where this room begins now and later.
type Span = [from: number, size: number];
type Track = Span | null | undefined;
function spread(tracks: [now: Track, later: Track][], e: number, a: number, b = a): Span[] {
  let at = mix(a, b, e);
  return tracks.map(([now, later]) => {
    const gap = mix(now ? now[0] - a : 0, later ? later[0] - b : 0, e), size = mix(now ? now[1] : 0, later ? later[1] : 0, e);
    if (now) a = now[0] + now[1];
    if (later) b = later[0] + later[1];
    at += gap + size;
    return [at - size, size];
  });
}

// ---------------------------------------------------------------- the take

const NAMES = 2;                                           // this row of the table stays as it is: nobody can prove a name

// One digit of the table. c: the digit of its row, or n: which digit of the big number it is. stays: it stood there before the table.
type Entry = Box & { r: number; cut: Strokes; k: number; c?: string; n?: number; stays?: boolean };
type Flag = Pick<OneCell, 'stem' | 'drop' | 'thick'>;

export class Film {
  cover: string | null = null;                             // the part of the screen that is too dark for dark words
  flooded = false;                                         // the server's ink has reached the top edge
  private places: Span[] = [];
  private rows: Places['rows'] = [];
  private seven: { cols: Span[]; lines: Span[]; top: number; h: number; cells: (Box & { col: number; line: number })[] } = { cols: [], lines: [], top: 0, h: 0, cells: [] };
  private two!: Box;
  private uno!: OneCell;
  private second!: Box;
  private first!: OneCell;
  private zero!: ZeroCell;
  constructor(private readonly sheet: Sheet) {}

  fit({ rows, seven, two, uno, second, first, zero }: Places) {
    const { x, w } = rows[0]!, g = w / 120, G = w / 34, cw = (w - 4 * g - 2 * G) / 7;
    this.places = [0, 1, 2, 3, 4, 5, 6].map((p): Span => [x + w - (p + 1) * cw - (p - Math.floor(p / 3)) * g - Math.floor(p / 3) * G, cw]);       // the same place of every number in the same column
    this.rows = rows;
    const line = (from: 'x' | 'y', size: 'w' | 'h') => [...new Map(seven.map((b): [number, Span] => [b[from], [b[from], b[size]]])).values()].sort((a, b) => a[0] - b[0]);
    const cols = line('x', 'w'), lines = line('y', 'h');
    this.seven = { cols, lines, top: lines[0]![0], h: lines.at(-1)![0] + lines.at(-1)![1] - lines[0]![0], cells: seven.map(b => ({ ...b, col: cols.findIndex(c => c[0] === b.x), line: lines.findIndex(l => l[0] === b.y) })) };
    const flat = uno.w / uno.h > 1.1, stem = uno.w * (flat ? .456 : .48);
    this.two = two;
    this.uno = { ...uno, stem, drop: .157 * uno.h, thick: Math.min(stem, .6 * uno.h) };
    this.second = second;
    const m = Math.min(first.w * .4, first.h * .4);
    this.first = { ...first, stem: m, drop: .148 * first.h, thick: .95 * m };
    const z = Math.min(zero.w, zero.h), tall = zero.w < zero.h;
    this.zero = { ...zero, sv: z * (tall ? .2154 : .2356), sh: z * (tall ? .2256 : .2089) };
  }

  private hair([sv, sh]: Strokes) { return Math.min(1, HAIR * this.sheet.k / Math.min(sv, sh)); }     // the share of ink that leaves a hairline of a numeral

  /** at: see the top of this file. Whoever asked for less motion gets every scene as the finished screen it leads to. */
  draw(at: number, hero: Hero) {
    if (calm()) at = Math.ceil(at);
    const scene = Math.min(BEATS.length - 1, Math.floor(at)), ms = (at - scene) * LENGTH[scene]!;
    this.sheet.clear();
    this.cover = null;
    this.flooded = false;
    [this.ask, this.late, this.forget, this.people, this.vote, this.close][scene]!.call(this, ms, hero);
  }

  // 0 → 1. The number steps back and becomes the last row of a table. Four other numbers open above it, and the room on
  // the left is for the questions. All of it is the server's word. Then your device goes through the answers from the top,
  // and the visitor's own lie falls once more.
  private ask(ms: number, { cells, now, truth, proof, falling }: Hero) {
    const { sheet, rows, places } = this, e = HEAVY(part(ms, 40, 1320)), last = rows.length - 1;
    const across = cells.filter(b => b.y === cells[0]!.y).length, up = cells.length / across - 1;      // up: lines of the number that give way above the table (a phone)
    const column = (p: number) => p < across ? cells[across - 1 - p]! : null, line = (i: number): Span => [cells[i * across]!.y, cells[i * across]!.h];
    const X = spread([6, 5, 4, 3, 2, 1, 0].map((p): [Track, Track] => { const b = column(p); return [b && [b.x, b.w], places[p]]; }), e, 0);
    const Y = spread([...Array(up).keys()].map((i): [Track, Track] => [line(i), null]).concat(rows.map((r, i) => [i === last ? line(up) : null, [r.y, r.h]])), e, cells[0]!.y, rows[0]!.y);
    const gone = SWELL(part(ms, 0, 320)), blue = proof * (1 - SWELL(part(ms, 0, 400))), table: Entry[] = [];
    Y.forEach(([y, h], i) => X.forEach(([x, w], j) => {
      const p = 6 - j, r = i - up, cut = stems(w, h), cell = { r, x, y, w, h, cut }, stood = column(p);
      if (r < 0) return stood && table.push({ ...cell, n: i * across + across - 1 - p, k: Math.min(room(w, h, stood.w, line(i)[1]), mix(1, this.hair(cut), gone)) });
      const k = room(w, h, places[p]![1], rows[r]!.h) * mix(this.hair(cut), 1, SWELL(part(ms, 760 + 70 * r, 1200 + 70 * r))), c = rows[r]!.n.at(-1 - p);
      if (r < last) return c && table.push({ ...cell, c, k });
      if (p < 6) table.push({ ...cell, n: 5 - p, k: p < across ? 1 : k, stays: p < across });
    }));
    const fallen = ms - PASS(last) - 300, pass = (r: number) => r === NAMES ? 0 : SWELL(part(ms, PASS(r), PASS(r) + SOAK));
    sheet.with(OLIVE);
    for (const { c, n, r, x, y, w, h, k, cut, stays } of table) {
      if (c) sheet.cell(c, x, y, w, h, cut, k);
      else if (r === last && now[n!]!.c !== +truth[n!]!) {     // the lie: your device prints another digit here
        if (fallen <= 0) sheet.cell(now[n!]!.c, x, y, w, h, cut, stays ? now[n!]!.k : k);
        else if (fallen < FALL) sheet.topple({ was: now[n!]!.c, t: fallen, i: n! }, { x, y, w, h }, cut);
        sheet.cell(truth[n!]!, x, y, w, h, cut, SWELL(part(fallen, 170, FALL)));
      } else sheet.cell(now[n!]!.c, x, y, w, h, cut, Math.min(k, r < 0 || stays ? now[n!]!.k : 1));
    }
    if (blue > 0) falling(Object.assign([] as Box[], Object.fromEntries(table.filter(t => t.n !== undefined && (t.r < 0 || t.stays)).map(t => [t.n!, t]))));
    sheet.with(ULTRAMARINE);
    for (const { c, n, r, x, y, w, h, k, cut, stays } of table) {
      const share = Math.max(pass(r), n !== undefined && (r < 0 || stays) ? Math.min(k, blue) : 0);
      if (share > 0) sheet.cell(c ?? truth[n!]!, x, y, w, h, cut, share);
    }
  }

  // 1 → 2. The last zero of what you have takes the whole screen and turns olive: that is all the wallet knows.
  // Then it goes back to its place, and your device prints all the digits in front of it.
  private late(ms: number) {
    const { sheet, rows, places, seven: { cols, lines, cells, top, h: tall } } = this, W = sheet.w, t = ms - ANSWER[1]!;
    if (t < 0) {
      const e = HEAVY(part(ms, 40, 1290)), gone = SWELL(part(ms, 0, 320)), blue = 1 - SWELL(part(ms, 0, 420));
      const X = spread([6, 5, 4, 3, 2, 1, 0].map((p): [Track, Track] => [places[p], p ? null : [0, W]]), e, 0);
      const Y = spread(rows.map((r, i): [Track, Track] => [[r.y, r.h], i ? null : [top, tall]]), e, rows[0]!.y, top);
      const each = (draw: (r: number, c: string, x: number, y: number, w: number, h: number, cut: Strokes, k: number) => void) => Y.forEach(([y, h], r) => X.forEach(([x, w], j) => {
        const p = 6 - j, c = rows[r]!.n.at(-1 - p), cut = stems(w, h);
        if (c) draw(r, c, x, y, w, h, cut, r + p ? Math.min(room(w, h, places[p]![1], rows[r]!.h), mix(1, this.hair(cut), gone)) : 1);
      }));
      sheet.with(OLIVE);
      each((r, c, x, y, w, h, cut, k) => sheet.cell(c, x, y, w, h, cut, k));
      sheet.with(ULTRAMARINE);
      if (blue > 0) each((r, c, x, y, w, h, cut, k) => { if (r !== NAMES) sheet.cell(c, x, y, w, h, cut, Math.min(k, blue)); });
      return;
    }
    const e = HEAVY(part(t, 0, 1180)), end = cells.length - 1, zero = cells[end]!;
    const X = spread(cols.map((c, j): [Track, Track] => [j === zero.col ? [0, W] : null, c]), e, 0);
    const Y = spread(lines.map((l, i): [Track, Track] => [i === zero.line ? [top, tall] : null, l]), e, top);
    const print = (i: number, k?: number) => {
      const cell = cells[i]!, [x, w] = X[cell.col]!, [y, h] = Y[cell.line]!, cut = stems(w, h);
      sheet.cell(rows[0]!.n[i]!, x, y, w, h, cut, k ?? room(w, h, cell.w, cell.h) * mix(this.hair(cut), 1, SWELL(part(t, 560 + 50 * (end - i), 980 + 50 * (end - i)))));
    };
    sheet.with(OLIVE);
    print(end, 1);
    sheet.with(ULTRAMARINE);
    for (let i = 0; i < end; i++) print(i);
    print(end, SWELL(part(t, 880, 1420)));
  }

  // 2 → 3. Of 1 284 500 the two stays and grows, and a one opens beside it. The ink of the nodes rises over them.
  // Then they forget: the olive runs out like water, the ultramarine stays.
  private forget(ms: number) {
    const { sheet, rows, seven: { cols, lines, cells, top }, two: a, uno: b } = this, { w: W, h: H } = sheet, me = cells[1]!;
    const e = HEAVY(part(ms, 40, 1400)), gone = SWELL(part(ms, 0, 340));
    const level = H * (1 - sheet.dye * (ms < ANSWER[2]! ? HEAVY(part(ms, 260, BEATS[2]![0]![0])) : 1 - DRAIN(part(ms, ANSWER[2]!, LENGTH[2]!))));
    const X = spread(cols.flatMap((c, j): [Track, Track][] => j === me.col ? [[c, [a.x, a.w]], [null, [b.x, b.w]]] : [[c, j < me.col ? null : [W, 0]]]), e, 0);
    const Y = spread(lines.map((l, i): [Track, Track] => [l, i === me.line ? [a.y, a.h] : i < me.line ? null : [H, 0]]), e, top, a.y);
    const at = ({ col, line }: { col: number; line: number }) => [X[col > me.col ? col + 1 : col]!, Y[line]!] as const;
    const print = (i: number) => {
      const cell = cells[i]!, [[x, w], [y, h]] = at(cell), cut = stems(w, h);
      sheet.cell(rows[0]!.n[i]!, x, y, w, h, cut, i === 1 ? 1 : Math.min(room(w, h, cell.w, cell.h), mix(1, this.hair(cut), gone)));
    };
    sheet.with(OLIVE);
    if (gone < 1) { const [[x, w], [y, h]] = at(cells.at(-1)!); sheet.cell(0, x, y, w, h, stems(w, h), 1 - gone); }
    sheet.ink.setTransform(1, 0, 0, 1, 0, 0);
    sheet.ink.fillRect(0, level, W, H - level);
    sheet.with(ULTRAMARINE);
    cells.forEach((_, i) => { if (e < 1 || i === 1) print(i); });
    const [x, w] = X[me.col + 1]!, [y, h] = Y[me.line]!, shape = this.uno, sw = w / b.w, sh = h / b.h;
    const now = { stem: shape.stem * sw, drop: shape.drop * sh, thick: shape.thick * Math.min(sw, sh) };
    this.one(x, y, w, h, now, room(w, h, b.w, b.h) * mix(this.hair([now.stem, now.thick]), 1, SWELL(part(ms, 620, 1180))));
    this.cover = level < H ? `M0 ${level}H${W}V${H}H0Z` : null;
    this.flooded = level < 1;
  }

  // 3 → 4. The one is squeezed out. The two stands up and becomes the first word of a sentence: only names, so it is olive.
  private people(ms: number) {
    const { sheet, two: a, uno: b, second: s } = this, W = sheet.w, e = HEAVY(part(ms, 40, 1290)), gone = SWELL(part(ms, 0, 340));
    const [[x, w], [u, v]] = spread([[[a.x, a.w], [s.x, s.w]], [[b.x, b.w], [W, 0]]], e, 0) as [Span, Span], y = mix(a.y, s.y, e), h = mix(a.h, s.h, e), cut = stems(w, h);
    sheet.with(OLIVE);
    sheet.cell(2, x, y, w, h, cut, SWELL(part(ms, 120, 760)));
    sheet.with(ULTRAMARINE);
    sheet.cell(2, x, y, w, h, cut, 1 - SWELL(part(ms, 560, 1180)));
    const q = v / b.w, now = { stem: b.stem * q, drop: b.drop * h / a.h, thick: b.thick * Math.min(1, 1.4 * q) };
    this.one(u, y, v, h, now, Math.min(room(v, h, b.w, b.h), mix(1, this.hair([now.stem, now.thick]), gone)));
  }

  // 4 → 5. Two give way to one, and the one is you.
  private vote(ms: number) {
    const { sheet, second: s, first: f } = this, W = sheet.w, e = HEAVY(part(ms, 40, 1390)), gone = SWELL(part(ms, 0, 340));
    const [[x, w], [u, v]] = spread([[[s.x, s.w], [0, 0]], [[W, 0], [f.x, f.w]]], e, 0) as [Span, Span], y = mix(s.y, f.y, e), h = mix(s.h, f.h, e), cut = stems(w, s.h);
    sheet.with(OLIVE);
    if (w > .5) sheet.cell(2, x, s.y, w, s.h, cut, Math.min(room(w, s.h, s.w, s.h), mix(1, this.hair(cut), gone)));
    const q = v / f.w, now = { stem: f.stem * q, drop: f.drop * h / f.h, thick: f.thick * Math.min(1, 1.4 * q) };
    const k = room(v, h, f.w, f.h) * mix(this.hair([now.stem, now.thick]), 1, SWELL(part(ms, 620, 1240)));
    sheet.with(ULTRAMARINE);
    this.one(u, y, v, h, now, k);
    this.cover = k > 0 && v > 1 ? this.oneAt(u, y, v, h, now, k * sheet.dye) : null;
  }

  // 5 → 6. The one was a zero that had not been closed yet. While the stroke goes on around the screen, olive soaks into it:
  // now both say the same.
  private close(ms: number) {
    const { sheet, first: f, zero: z } = this, k = sheet.dye, end = ms >= LENGTH[5]!;
    if (ms <= 0) {
      sheet.with(ULTRAMARINE);
      this.one(f.x, f.y, f.w, f.h, f);
      this.cover = this.oneAt(f.x, f.y, f.w, f.h, f, k);
      return;
    }
    if (k <= 0) return;
    const e = HEAVY(part(ms, 0, 1250)), soak = SWELL(part(ms, 420, 1500)), thick = mix(Math.max(f.stem, f.thick), Math.max(z.sv, z.sh), e);
    const a = (1 - k) * z.sv / 2, b = (1 - k) * z.sh / 2, whole = (): [path: string, axis: string] => [ring(z.x + a, z.y + b, z.x + z.w - a, z.y + z.h - b, k * z.sv, k * z.sh), ''];
    const [d, axis] = end ? whole() : closing(f, z, e, HEAVY(part(ms, 340, 1640))), path = new Path2D(d), { ink } = sheet;
    sheet.with(OLIVE);
    if (soak >= 1) sheet.fill(path);
    else if (soak > 0) {                                   // it comes from the middle of the stroke, as everywhere
      ink.save();
      ink.setTransform(1, 0, 0, 1, 0, 0);
      ink.clip(path);
      Object.assign(ink, { strokeStyle: OLIVE, lineWidth: 1.2 * soak * thick, lineJoin: 'round' });
      ink.stroke(new Path2D(axis));
      ink.restore();
    }
    sheet.with(ULTRAMARINE);
    sheet.fill(path);
    if (!end && k < 1) {                                   // a stroke of paper along every edge takes the ink away again
      Object.assign(ink, { globalCompositeOperation: 'source-over', strokeStyle: PAPER, lineWidth: (1 - k) * thick, lineJoin: 'round' });
      ink.stroke(path);
    }
    this.cover = d;
  }

  // a one with the share k of its ink: like every numeral it thins out around the middle of its strokes
  private oneAt(x: number, y: number, w: number, h: number, { stem, drop, thick }: Flag, k: number) {
    const s = (1 - k) * stem / 2, f = (1 - k) * thick / 2;
    return one(w, h, stem * k, drop, thick * k, s, f, x, y);
  }
  private one(x: number, y: number, w: number, h: number, shape: Flag, k = 1) {
    k *= this.sheet.dye;
    if (k > 0 && w > .35) this.sheet.fill(new Path2D(this.oneAt(x, y, w, h, shape, k)));
  }
}

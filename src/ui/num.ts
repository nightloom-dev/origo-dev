// The numbers of the app.
//
// The big one is cut for the room it has and printed in two inks. Olive is what the server said, ultramarine is what
// this device found itself. Where one lies on the other they make black: both say the same.
// The thickness of the ultramarine is the share of the number that is checked. At the edge of the stroke all of it is.
// The same numerals, small, stand in the rows of the tables.

import { across, type Cell, cut, GAP, stems, whole } from './cut';
import { digit, inked, moved } from './digits';
import { calm, clamp, DROP, due, mix, move, part, play, QUICK, STAGE, stop, SWELL } from './motion';

const svg = <K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number> = {}, ...children: Element[]) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
};

function printed(c: string, w: number, h: number, k: number, x: number, y: number) {
  const [sv, sh] = stems(w, h);
  const [dx, dy, d] = k > .995 ? [0, 0, digit(c, w, h, sv, sh)] as const : inked(c, w, h, sv, sh, k);
  return moved(d, x + dx, y + dy);
}

/** A share s of the width of a cell. x and w: where it is on the page. */
interface Lane { s: number; from: number; to: number; x: number; w: number }
const lane = (s: number): Lane => ({ s, from: s, to: s, x: 0, w: 0 });

/** One printed digit. size: how much of it is there, olive: 1 if the server said it, wet: its share of ultramarine. */
interface Ink {
  c: string; lane: Lane; size: number; from: number; to: number; olive: number; wet: number; goal: number; y: number;
  past?: boolean;                                          // it was falling in front of the captions when it was replaced
  lie?: boolean;
  met?: boolean;                                           // the device found the same digit in a false number
}
interface Place { w: number; g: number; from: [number, number]; to: [number, number]; lanes: Lane[]; ink: Ink[] }

// A cell belongs to one digit. While another one presses it out, each has a lane of its own there, and between two lanes
// is the same air as between two digits.
function divide(lanes: Lane[], x: number, w: number) {
  const air = lanes.map(({ s }, i) => (i ? GAP * w * Math.min(1, 8 * s, 8 * lanes[i - 1]!.s) : 0));
  const free = w - air.reduce((a, b) => a + b, 0);
  lanes.forEach((one, i) => {
    one.x = x + air[i]!;
    one.w = one.s * free;
    x = one.x + one.w;
  });
}

export interface Show {
  /** The device has checked it before. */
  proven?: boolean;
  /** What stays in its place stays as it is. */
  keep?: boolean;
  /** No server has said it. */
  mine?: boolean;
  ms?: number;
}

export class Big {
  readonly el: SVGSVGElement;
  private olive = svg('path', { class: 'olive' });
  private blue = svg('path', { class: 'blue' });
  private deep = svg('path', { class: 'olive' });          // digits that fell in front of the captions
  private edge = svg('rect', { x: 0, y: -400, width: 9999 });
  private cells: Place[] = [];                             // from the right
  /** The next number comes from the right, or from the left: -1. */
  side: 1 | -1 = 1;
  private apart = 0;                                       // how far the two plates are from each other
  private turn = 0;
  room: Readonly<Record<'x' | 'w' | 'h' | 'tall', number>> = { x: 0, w: 1, h: 1, tall: 1 };
  held = false;                                            // on its way from another screen, whose sheet fits it in every frame
  private past = false;
  private faded = false;
  private soaking = false;
  private wake?: () => void;

  constructor() {
    const id = 'floor' + Math.random().toString(36).slice(2);
    this.el = svg('svg', { 'aria-hidden': 'true' }, svg('clipPath', { id }, this.edge),
      svg('g', { 'clip-path': `url(#${id})` }, this.olive), this.blue, this.deep);
  }

  get empty() { return !this.cells.some(({ ink }) => ink.length); }

  // tall: the full height, when the number has already given some of it away
  fit(x: number, w: number, h: number, tall = h) {
    this.room = { x, w, h, tall };
    this.edge.setAttribute('height', String(h + 400 + 16));
    this.draw();
  }

  private draw() { due(this); }
  print() {
    const { x, w: room, h: H, tall } = this.room, W = across(this.cells, room, tall);
    let olive = '', blue = '', deep = '', left = x + W;
    this.cells.forEach((cell, i) => {
      const wide = cell.w * W;
      left -= cell.g * W + wide;
      if (wide < .6 || H < 1) return;
      divide(cell.lanes, left, wide);
      for (const l of cell.ink) {
        const [at, w] = l.y ? [left, wide] : [l.lane.x, l.lane.w];   // what has fallen is not pressed any more
        const o = l.size * l.olive, b = l.size * l.wet, y = l.y * H;
        if (w < .6) continue;
        const d = o > .012 ? printed(l.c, w, H, o, at - this.apart / 2, y) : '';
        if (l.y && (l.to ? this.past && i === this.cells.length - 1 : l.past)) deep += d; else olive += d;
        if (b > .012) blue += d && o === b && !this.apart ? d : printed(l.c, w, H, b, at + this.apart / 2, y);
      }
    });
    this.olive.setAttribute('d', olive);
    this.blue.setAttribute('d', blue);
    this.deep.setAttribute('d', deep);
  }

  // The number of the screen before goes on here, just as it stands at this moment. Only what fell out of it stays
  // behind. The new number comes with the next show().
  take(old: Big) {
    old.leave();                                           // whatever it was doing, it stops
    if (old !== this) {
      this.cells = old.cells;
      this.apart = old.apart;
      old.cells = [];
    }
    for (const cell of this.cells) cell.ink = cell.ink.filter((l) => !l.y);
    if (this.apart) void this.rest(false);
  }

  // Another number takes this place. A digit that both of them have stays where it is. Every other one is pressed out of
  // its cell: the new digit comes in from the side, and the old one gets narrower until nothing is left of it. No cells:
  // the number goes, and nothing comes.
  show(cells: Cell[], { proven = false, keep = false, mine = false, ms = 280 }: Show = {}): Promise<boolean> {
    const turn = ++this.turn, { side } = this;
    this.wake?.();
    this.side = 1;
    const goal = proven || mine ? 1 : 0, olive = mine ? 0 : 1, first = this.cells.length - 1;
    const none = !cells.length, bare = this.empty;
    for (let i = 0; i < Math.max(cells.length, this.cells.length); i++) {
      const to = cells[i];
      let cell = this.cells[i];
      if (!cell?.w) cell = this.cells[i] = { w: 0, g: 0, from: [0, 0], to: [0, 0], lanes: [lane(1)], ink: [] };
      if (bare && to) [cell.w, cell.g] = [to.w, to.g];     // nothing stood here, so nothing has to make room
      cell.from = [cell.w, cell.g];
      cell.to = to ? [to.w, to.g] : none ? cell.from : [0, 0];
      for (const l of cell.ink) {
        l.past = l.to ? this.past && i === first : l.past;
        l.from = l.size;
        l.to = 0;
        l.goal = l.wet;
        l.met = false;
      }
      const same = to?.c ? cell.ink.find((l) => l.c === to.c && !l.y && l.olive === olive) : undefined;
      let own = same?.lane ?? (cell.w ? undefined : cell.lanes[0]);   // a new cell grows together with its digit
      if (!own && (to || none)) {
        own = lane(0);
        if (side > 0) cell.lanes.push(own); else cell.lanes.unshift(own);
      }
      for (const other of cell.lanes) [other.from, other.to] = [other.s, own ? +(other === own) : other.s];
      if (same) {
        same.to = 1;
        same.lie = false;
        if (!keep) same.goal = goal;
      } else if (to?.c && own) cell.ink.push({ c: to.c, lane: own, size: 1, from: 1, to: 1, olive, wet: goal, goal, y: 0 });
    }
    const done = play(this, ms, (t) => {
      const e = STAGE(t), back = SWELL(t), out = 1 - SWELL(part(t, 0, .5));
      for (const cell of this.cells) {
        cell.w = mix(cell.from[0], cell.to[0], e);
        cell.g = mix(cell.from[1], cell.to[1], e);
        for (const one of cell.lanes) one.s = mix(one.from, one.to, e);
        // A fallen digit gives its ink back where it lies.
        for (const l of cell.ink) l.size = l.to ? mix(l.from, 1, back) : l.y ? l.from * out : l.from;
      }
      this.draw();
    }).then((whole) => {
      if (!whole || turn !== this.turn) return false;     // another number may come before this answer does
      // The last frame has already printed it so: what is dropped here has no width and no ink any more.
      this.cells.length = cells.length;
      for (const cell of this.cells) {
        cell.ink = cell.ink.filter((l) => l.to);
        cell.lanes = cell.lanes.filter(({ s }) => s);
      }
      return true;
    });
    this.soak();
    return done;
  }

  // The device has checked this share of the number.
  check(share: number) {
    for (const cell of this.cells) for (const l of cell.ink) if (l.to && !l.lie) l.goal = share;
    this.soak();
  }
  private soak() {
    if (this.soaking) return;
    let last: number | undefined;
    this.soaking = true;
    move(this.blue, (now) => {
      const dt = last ? Math.min(50, now - last) : 16;
      let busy = false;
      last = now;
      for (const cell of this.cells) for (const l of cell.ink) {
        if (l.wet === l.goal) continue;
        const next = calm() ? l.goal : mix(l.goal, l.wet, Math.exp(-dt / 85));
        l.wet = Math.abs(next - l.goal) < .004 ? l.goal : next;
        busy ||= l.wet !== l.goal;
      }
      this.draw();
      return busy;
    }, () => { this.soaking = false; });
  }

  // The server said one number, the device found another one. Ink comes from the right and stops at every false digit:
  // nothing is there to print. A false digit slips and falls. If the device knows the true one, it stands there in its
  // own ink alone, because no server has said it.
  // falls is called at the moment when the first digit gives way.
  lie(said: string, truth: string, { ms = 280, falls }: { ms?: number; falls?: () => void } = {}): Promise<void> {
    return this.fall(cut(whole(said)), cut(whole(truth)), ms, falls);
  }
  private async fall(a: Cell[], b: Cell[], ms: number, falls?: () => void) {
    const long = a.length >= b.length ? a : b;
    const shown = this.show(long.map((cell, i) => ({ ...cell, c: a[i]?.c ?? '' })), { ms }), turn = this.turn;
    const alive = () => turn === this.turn;
    if (!await shown || !alive()) return;
    await this.wait(260);
    for (let i = 0; i < long.length && alive(); i++) {
      const l = this.cells[i]?.ink.find((l) => l.to);
      if (!l) continue;
      l.lie = a[i]?.c !== b[i]?.c;
      if (!l.lie) { l.met = true; l.goal = this.faded ? 0 : 1; this.soak(); await this.wait(60); }
    }
    if (!alive()) return;
    await this.wait(120);
    if (!alive()) return;
    falls?.();
    const wrong = this.cells.flatMap((cell) => cell.ink.filter((l) => l.lie)), found: Ink[] = [];
    b.forEach(({ c }, i) => {
      if (a[i]?.c === c) return;
      const cell = this.cells[i], own = cell?.lanes[0];
      if (!own) return;
      const l: Ink = { c, lane: own, size: 0, from: 0, to: 1, olive: 0, wet: 1, goal: 1, y: 0 };
      cell.ink.push(l);
      found.push(l);
    });
    await play(this, 420, (t) => {
      const y = .0225 * QUICK(part(t, 0, .357)) + .3775 * DROP(part(t, .357, 1));
      for (const l of wrong) l.y = Math.max(y, 1e-6);
      for (const l of found) l.size = SWELL(part(t, .5, 1));
      this.draw();
    });
  }

  // The answer about a false number is old: the digits that were right give their black back, the false ones stay fallen.
  set old(on: boolean) {
    if (on === this.faded) return;
    this.faded = on;
    for (const cell of this.cells) for (const l of cell.ink) if (l.met) l.goal = on ? 0 : 1;
    this.soak();
  }

  // A pause that another number or the end of this one cuts short, so no timer is left behind.
  private wait(ms: number) {
    return new Promise<void>((done) => {
      const timer = setTimeout(() => this.wake?.(), calm() ? 0 : ms);
      this.wake = () => { clearTimeout(timer); this.wake = undefined; done(); };
    });
  }

  // The first digit may fall past the captions when nothing is written under it. A window can lose that room later.
  set free(on: boolean) { if (on === this.past) return; this.past = on; this.draw(); }

  // The same check once more: the ink goes back to an outline and comes again.
  again() {
    return play(this, 420, (t) => {
      const k = t < .4 ? 1 - .94 * SWELL(t / .4) : .06 + .94 * SWELL((t - .4) / .6);
      for (const cell of this.cells) for (const l of cell.ink) if (l.to) l.size = k;
      this.draw();
    });
  }

  // The two plates of a finished number can be pulled apart, a third of a digit at most, or it turns into a pattern.
  get most() { return Math.min(.24 * (this.cells[0]?.w ?? 0) * this.room.w, 2 * this.room.x - 4, .2 * this.room.h); }
  pull(by: number) { this.apart = clamp(by, -1, 1) * this.most; this.draw(); }
  rest(open: boolean, ms = open ? 240 : 140) {
    const from = this.apart, to = open ? this.most : 0;
    return play(this.olive, ms, (t) => { this.apart = mix(from, to, QUICK(t)); this.draw(); });
  }

  // The number leaves the page: nothing of it may run on.
  leave() {
    this.turn++;
    this.wake?.();
    stop(this);
    stop(this.olive);
    stop(this.blue);
  }
}

// A number in a row. When it goes up to the big place, only its outline stays behind.
export class Small {
  readonly el: SVGSVGElement;
  private path = svg('path');
  private k = 1;
  private w = 0;
  private h = 0;
  private text?: string;
  private cells: Cell[] = [];

  constructor() {
    this.el = svg('svg', { class: 'small', 'aria-hidden': 'true' }, this.path);
  }
  write(text: string, h: number) {
    if (text === this.text && h === this.h) return;
    this.cells = cut(whole(text), .17, .62);                      // small digits need more air
    this.text = text;
    this.h = h;
    this.w = this.cells[0] ? .49 * h / this.cells[0].w : 0;
    this.el.setAttribute('width', this.w.toFixed(2));
    this.el.setAttribute('height', String(h));
    this.draw();
  }
  private draw() {
    let d = '', at = this.w;
    for (const { c, w, g } of this.cells) {
      at -= (g + w) * this.w;
      const cell = w * this.w, own = c === '1' ? .74 * cell : cell, [dx, dy, path] = inked(c, own, this.h, .34 * cell, .3 * cell, this.k);
      d += moved(path, at + dx + .7 * (cell - own), dy);   // the one stands in the middle of its cell, or its flag would touch the neighbour
    }
    this.path.setAttribute('d', d);
  }
  thin(on: boolean, ms = 200) {
    stop(this);
    const from = this.k, to = on ? .3 : 1;
    if (from === to) return;
    void play(this, ms, (t) => { this.k = mix(from, to, SWELL(t)); this.draw(); });
  }
  leave() { stop(this); }
}

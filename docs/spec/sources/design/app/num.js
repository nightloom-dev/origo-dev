// The numbers of the app.
//
// The big one is cut for the room it has and printed in two inks. Olive is what the server said, ultramarine is what
// this device found itself. Where one lies on the other they make black: both say the same.
// The thickness of the ultramarine is the share of the number that is checked. At the edge of the stroke all of it is.
// The same numerals, small, stand in the rows of the tables.

import { cut, stems } from './cut.js';
import { digit, inked, moved } from './digits.js';
import { calm, clamp, DROP, LEAVE, mix, part, pause, play, QUICK, SWELL } from './motion.js';

const svg = (tag, attributes = {}, ...children) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v);
  el.append(...children);
  return el;
};

function printed(c, w, h, k, x, y) {
  const [sv, sh] = stems(w, h), [dx, dy, d] = k > .995 ? [0, 0, digit(c, w, h, sv, sh)] : inked(c, w, h, sv, sh, k);
  return moved(d, x + dx, y + dy);
}

export class Big {
  constructor() {
    this.olive = svg('path', { class: 'olive' });
    this.blue = svg('path', { class: 'blue' });
    this.deep = svg('path', { class: 'olive' });           // digits that fell in front of the captions
    this.edge = svg('rect', { x: 0, y: -400, width: 9999 });
    const id = 'floor' + Math.random().toString(36).slice(2);
    this.el = svg('svg', { 'aria-hidden': 'true' }, svg('clipPath', { id }, this.edge),
      svg('g', { 'clip-path': `url(#${id})` }, this.olive), this.blue, this.deep);
    this.cells = [];                                       // from the right: { w, g, ink: [{ c, size, olive, wet, goal, y }] }
    this.apart = 0;                                        // how far the two plates are from each other
    this.turn = 0;
    this.room = { x: 0, w: 1, h: 1, tall: 1 };
  }

  // tall: the full height, when the number has already given some of it away
  fit(x, w, h, tall = h) {
    this.room = { x, w, h, tall };
    this.edge.setAttribute('height', h + 400 + 16);
    this.draw();
  }

  draw() {
    const { x, w: room, h: H, tall } = this.room, widest = Math.max(...this.cells.map(({ w }) => w)) * room;
    const W = Math.min(room, 1.4 * tall * (room / widest) ** 2);                // a lonely digit would turn into a racecourse
    let olive = '', blue = '', deep = '', at = x + W;
    this.cells.forEach((cell, i) => {
      const w = cell.w * W;
      at -= cell.g * W + w;
      if (w < .6 || H < 1) return;
      for (const l of cell.ink) {
        const o = l.size * l.olive, b = l.size * l.wet, y = l.y * H;
        if (o > .012) {
          const d = printed(l.c, w, H, o, at - this.apart / 2, y);
          if (l.y && (l.to ? this.past && i === this.cells.length - 1 : l.past)) deep += d; else olive += d;
        }
        if (b > .012) blue += printed(l.c, w, H, b, at + this.apart / 2, y);
      }
    });
    this.olive.setAttribute('d', olive);
    this.blue.setAttribute('d', blue);
    this.deep.setAttribute('d', deep);
  }

  // Another number takes this place. Nothing travels: the digits share one room, so some can only grow while the others
  // give way. An old digit gives its ink back, the new one takes it.
  // proven: the device has checked it before. keep: what stays in its place stays as it is. mine: no server has said it.
  show(cells, { proven = false, keep = false, mine = false, ms = 280 } = {}) {
    this.turn++;
    const goal = proven || mine ? 1 : 0, first = this.cells.length - 1;
    for (let i = 0; i < Math.max(cells.length, this.cells.length); i++) {
      const to = cells[i], cell = this.cells[i] ??= { w: 0, g: 0, ink: [] };
      cell.from = [cell.w, cell.g];
      cell.to = to ? [to.w, to.g] : [0, 0];
      for (const l of cell.ink) { l.past = l.to ? this.past && i === first : l.past; l.from = l.size; l.to = 0; l.goal = l.wet; }
      if (!to?.c) continue;
      const olive = mine ? 0 : 1, same = cell.ink.find(l => l.c === to.c && !l.y && l.olive === olive);
      if (same) { same.to = 1; if (!keep) same.goal = goal; } else cell.ink.push({ c: to.c, size: 0, from: 0, to: 1, olive, wet: goal, goal, y: 0 });
    }
    const done = play(this, ms, t => {
      const e = LEAVE(t), out = 1 - SWELL(part(t, 0, .5)), back = SWELL(part(t, .35, 1));
      for (const cell of this.cells) {
        cell.w = mix(cell.from[0], cell.to[0], e);
        cell.g = mix(cell.from[1], cell.to[1], e);
        for (const l of cell.ink) l.size = l.to ? mix(l.from, 1, back) : l.from * out;
      }
      this.draw();
    }).then(whole => {
      if (!whole) return false;
      this.cells.length = cells.length;
      for (const cell of this.cells) cell.ink = cell.ink.filter(l => l.to);
      this.draw();
      return true;
    });
    this.soak();
    return done;
  }

  // The device has checked this share of the number.
  check(share) {
    for (const cell of this.cells) for (const l of cell.ink) if (l.to && !l.lie) l.goal = share;
    this.soak();
  }
  soak() {
    if (this.soaking) return;
    let last;
    const step = now => {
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
      this.soaking = busy && requestAnimationFrame(step);
    };
    this.soaking = requestAnimationFrame(step);
  }

  // The server said one number, the device found another one. Ink comes from the right and stops at every false digit:
  // nothing is there to print. A false digit slips and falls. If the device knows the true one, it stands there in its
  // own ink alone, because no server has said it.
  // falls is called at the moment when the first digit gives way.
  async lie(said, truth, { ms = 280, falls } = {}) {
    const a = cut(said), b = truth ? cut(truth) : [], long = a.length >= b.length ? a : b;
    const shown = this.show(long.map((cell, i) => ({ ...cell, c: a[i]?.c ?? '' })), { ms }), turn = this.turn;
    const alive = () => turn === this.turn;
    if (!await shown || !alive()) return;
    await pause(calm() ? 0 : 260);
    for (let i = 0; i < long.length && alive(); i++) {
      const l = this.cells[i].ink.find(l => l.to);
      if (!l) continue;
      l.lie = a[i]?.c !== b[i]?.c;
      if (!l.lie) { l.goal = 1; this.soak(); await pause(calm() ? 0 : 60); }
    }
    if (!alive()) return;
    await pause(calm() ? 0 : 120);
    if (!alive()) return;
    falls?.();
    const wrong = this.cells.flatMap(cell => cell.ink.filter(l => l.lie)), found = [];
    long.forEach((_, i) => {
      if (b[i] && a[i]?.c !== b[i].c) { const l = { c: b[i].c, size: 0, to: 1, olive: 0, wet: 1, goal: 1, y: 0 }; this.cells[i].ink.push(l); found.push(l); }
    });
    await play(this, 420, t => {
      const y = .0225 * QUICK(part(t, 0, .357)) + .3775 * DROP(part(t, .357, 1));
      for (const l of wrong) l.y = Math.max(y, 1e-6);
      for (const l of found) l.size = SWELL(part(t, .5, 1));
      this.draw();
    });
  }

  // The first digit may fall past the captions when nothing is written under it. A window can lose that room later.
  set free(on) { if (on === this.past) return; this.past = on; this.draw(); }

  // The same check once more: the ink goes back to an outline and comes again.
  again() {
    return play(this, 420, t => {
      const k = t < .4 ? 1 - .94 * SWELL(t / .4) : .06 + .94 * SWELL((t - .4) / .6);
      for (const cell of this.cells) for (const l of cell.ink) if (l.to) l.size = k;
      this.draw();
    });
  }

  // The two plates of a finished number can be pulled apart, a third of a digit at most, or it turns into a pattern.
  get most() { return Math.min(.24 * (this.cells[0]?.w ?? 0) * this.room.w, 2 * this.room.x - 4, .2 * this.room.h); }
  pull(by) { this.apart = clamp(by, -1, 1) * this.most; this.draw(); }
  rest(open, ms = open ? 240 : 140) {
    const from = this.apart, to = open ? this.most : 0;
    return play(this.olive, ms, t => { this.apart = mix(from, to, QUICK(t)); this.draw(); });
  }
}

// A number in a row. When it goes up to the big place, only its outline stays behind.
export class Small {
  constructor(text, h = 20) {
    this.path = svg('path');
    this.el = svg('svg', { class: 'small', height: h, 'aria-hidden': 'true' }, this.path);
    this.h = h;
    this.k = 1;
    this.write(text);
  }
  write(text) {
    if (text === this.text) return;
    this.text = text;
    this.cells = cut(text, .17, .62);                      // small digits need more air
    this.w = this.cells.length ? .49 * this.h / this.cells[0].w : 0;
    this.el.setAttribute('width', this.w.toFixed(2));
    this.draw();
  }
  draw() {
    let d = '', at = this.w;
    for (const { c, w, g } of this.cells) {
      at -= (g + w) * this.w;
      const cell = w * this.w, own = c === '1' ? .74 * cell : cell, [dx, dy, path] = inked(c, own, this.h, .34 * cell, .3 * cell, this.k);
      d += moved(path, at + dx + .7 * (cell - own), dy);   // the one stands in the middle of its cell, or its flag would touch the neighbour
    }
    this.path.setAttribute('d', d);
  }
  thin(on, ms = 200) {
    const from = this.k, to = on ? .3 : 1;
    if (from === to) return;
    play(this, ms, t => { this.k = mix(from, to, SWELL(t)); this.draw(); });
  }
}

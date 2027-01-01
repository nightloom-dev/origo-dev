import type { Box } from './film';
import { Slow } from './time';

/** The cells of the big number: the one under the hand grows, the others give way. */
export class Lens {
  x = 0;                                                   // where the mouse is, in CSS pixels
  on = false;                                              // the mouse is over the number
  held = -1;                                               // the digit that is being pulled
  private readonly cols: Slow[] = [];                      // the share of the room that every column and every row takes
  private readonly rows: Slow[] = [];

  /** Whether a cell is off its usual size. */
  get bent() { return [...this.cols, ...this.rows].some(s => s.v !== 1); }

  /** The cells as they stand now. boxes: the same cells at rest. */
  live(boxes: Box[]): Box[] {
    const { cols, rows } = this, { across, lines } = this.grid(boxes);
    if (![...cols.slice(0, across), ...rows.slice(0, lines)].some(s => s.v !== 1)) return boxes;
    const line = (list: Box[], shares: Slow[], from: 'x' | 'y', size: 'w' | 'h') => {
      const all = list.reduce((s, b) => s + b[size], 0), sum = list.reduce((s, _, i) => s + shares[i]!.v, 0);
      let at = 0, edge = 0;
      return list.map((b, i): [from: number, size: number] => {
        at += b[from] - edge;
        edge = b[from] + b[size];
        const start = at, room = all * shares[i]!.v / sum;
        at += room;
        return [start, room];
      });
    };
    const X = line(boxes.slice(0, across), cols, 'x', 'w'), Y = line(boxes.filter((_, i) => i % across === 0), rows, 'y', 'h');
    return boxes.map((_, i) => {
      const [x, w] = X[i % across]!, [y, h] = Y[Math.floor(i / across)]!;
      return { x, y, w, h };
    });
  }
  /** Sets the goals. k: device pixels in one CSS pixel. rest: nothing grows, wherever the hand is. */
  aim(boxes: Box[], k: number, rest: boolean) {
    const { across } = this.grid(boxes), cell = boxes[this.held], on = (this.on || !!cell) && !rest;
    const x = cell ? cell.x + cell.w / 2 : this.x * k, wide = boxes[1]!.x - boxes[0]!.x;
    this.cols.slice(0, across).forEach((s, i) => { s.goal = on ? 1 + .55 * Math.exp(-(((x - boxes[i]!.x - boxes[i]!.w / 2) / wide / .85) ** 2)) : 1; });
    this.rows.forEach((s, i) => { s.goal = on && cell && boxes.length > across && Math.floor(this.held / across) === i ? 1.3 : 1; });
  }
  move(dt: number) { return [...this.cols, ...this.rows].filter(s => s.move(dt)).length > 0; }

  private grid(boxes: Box[]) {
    const across = boxes.filter(b => b.y === boxes[0]!.y).length, lines = boxes.length / across;
    while (this.cols.length < across) this.cols.push(new Slow(1, 170));
    while (this.rows.length < lines) this.rows.push(new Slow(1, 170));
    return { across, lines };
  }
}

// Nothing on the page moves by itself: a step runs while it returns true, then the page is still again.
import { calm } from '../../ui/motion';

/** Draws one frame. dt: how long ago the last one was, in ms. Answers whether it needs another one. */
type Step = (dt: number) => boolean;

export class Frames {
  private readonly steps = new Map<Step, number>();
  private frame = 0;

  /** Runs the step from the next frame on. A step that runs already just goes on. */
  animate(step: Step) {
    if (!this.steps.has(step)) this.steps.set(step, 0);
    this.frame ||= requestAnimationFrame(this.tick);
  }
  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.steps.clear();
  }
  private readonly tick = (now: number) => {
    this.frame = 0;
    for (const [step, before] of [...this.steps]) {
      this.steps.set(step, now);
      if (!step(before ? Math.min(50, now - before) : 1000 / 60)) this.steps.delete(step);
    }
    if (this.steps.size) this.frame ||= requestAnimationFrame(this.tick);
  };
}

/** A weight that is pulled to its goal: it starts softly, never overshoots and stands still at the end. */
export class Slow {
  goal: number;
  private speed = 0;
  constructor(public v: number, private readonly time: number) { this.goal = v; }
  move(dt: number) {
    if (calm() || (Math.abs(this.goal - this.v) < .0004 && Math.abs(this.speed) < .000004)) { this.v = this.goal; this.speed = 0; return false; }
    const o = 2 / this.time, x = o * dt, e = 1 / (1 + x + .48 * x * x + .235 * x ** 3), d = this.v - this.goal, q = (this.speed + o * d) * dt;
    this.speed = (this.speed - o * q) * e;
    this.v = this.goal + (d + q) * e;
    return true;
  }
}

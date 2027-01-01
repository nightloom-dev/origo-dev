// The time of the film. A push calls a scene, and the scene keeps its own time: nobody can wind it with the scroll.
import { calm, clamp, mix, SWELL } from '../../ui/motion';
import { ANSWER, BEATS, LENGTH } from './film';

export const LAST = BEATS.length;
const MARKS = BEATS.map(beats => beats.reduce((at, [ms]) => [...at, at.at(-1)! + ms], [0]));       // where one beat ends and the next begins

// A finished screen belongs to the reader: only a push that is made while it stands there takes it away, and only when there
// was time to see it. A push into a running scene says "go on": the scene comes to its answer at once, and at its end it
// stops all the same. Nothing is remembered, so the page never leaves by itself. Whoever turns back need not wait.
// How long a screen has to stand before it can go, in ms. A hand that has rested means this screen: a glance is enough.
// A busy hand has to take a look, one that never stops a longer look.
const REST = 1000, GLANCE = 600;
export const LOOK = 1200, GAZE = 1600;

export class Take {
  here = 0;                                                // what the screen shows, see film.ts
  goal = 0;                                                // where it is going
  leap: '' | 'out' | 'in' = '';                            // a jump over many screens: out or in
  dye = 1;                                                 // the share of ink on the screen: a jump takes it away and gives it back
  idle = 0;                                                // how long the hand had rested before this push
  private gone = 0;                                        // how far the jump is
  private ink = 1;                                         // the share of ink when it began
  private pace = 0;
  private rush = 0;                                        // a hand that pushes on: up to where the scene hurries,
  private haste = 0;                                       // and how much it does so now
  private came = 0;                                        // from which side this screen was reached,
  private stands = -1e9;                                   // and since when it stands

  /** begin: the take is about to move. leaving: from the first screen. */
  constructor(private readonly begin: (leaving: boolean) => void) {}

  get moving() { return !!this.leap || this.here !== this.goal; }

  go(to: number, soon = false) {
    const { here, goal } = this;
    if (to === goal) return;
    [this.came, this.rush, this.goal] = [Math.sign(to - goal), here, to];
    // A screen that still takes its ink can be left at once too: it gives back what it has got so far.
    if (this.leap !== 'out' && !calm() && (soon || Math.abs(to - here) > 2.3)) [this.leap, this.gone, this.pace, this.ink] = ['out', 0, 0, this.dye];
    this.begin(!here && !goal);
  }
  /** One push of a hand. */
  step(way: number) {
    if (this.leap) return;
    const { here, goal } = this;
    if (here === goal || way !== this.came) {
      if (this.enough(way)) this.go(clamp(goal + way, 0, LAST));
      return;
    }
    const scene = Math.floor(here), answer = scene + ANSWER[scene]! / LENGTH[scene]!;
    this.rush = way < 0 ? goal : here < answer - 1e-6 ? answer : scene + 1;
  }
  /** Whether this screen has been seen for long enough to go that way. */
  enough(way: number, time = this.idle > REST ? GLANCE : LOOK) {
    return way !== this.came || performance.now() - this.stands > time * (way < 0 ? .4 : 1);
  }
  /** The scroll position is put in line when a scene is well on its way, or a jump is over. */
  ready() {
    const { here, goal, leap } = this;
    if (leap || here === goal) return !leap;
    const way = Math.sign(goal - here), scene = way > 0 ? goal - 1 : goal, t = (here - scene) * LENGTH[scene]!, first = BEATS[scene]![0]![0];
    return way > 0 ? t > .7 * first : t < .4 * first;
  }
  /** sure: nobody can change the goal of a jump any more. */
  move(dt: number, sure: boolean) {
    if (this.leap) this.jump(dt, sure); else this.run(dt);
  }
  arrive() { [this.pace, this.haste, this.stands] = [0, 0, performance.now()]; }
  /** The page is at this screen without any motion. */
  put(at: number) {
    this.here = this.goal = at;
    this.came = 0;
  }
  /** Back from the sheet: the last screen stands there again. */
  back() { [this.came, this.stands] = [-1, performance.now()]; }

  private run(dt: number) {
    const { here, goal } = this, left = goal - here, way = Math.sign(left), far = Math.abs(left), pushed = (this.rush - here) * way > 1e-6;
    const want = way * (far > 1 ? far ** .75 : pushed && way < 0 ? 1.5 : 1);
    this.pace = this.pace * way <= 0 && Math.abs(this.pace) < .3 ? want : this.pace + (want - this.pace) * (1 - Math.exp(-dt / 60));
    this.haste += (+(far > 1 || pushed) - this.haste) * (1 - Math.exp(-dt / 90));
    const then = calm() ? goal : this.walk(here, this.pace * dt);
    this.here = (goal - then) * way <= 1e-6 ? goal : clamp(then, 0, LAST);
  }
  private walk(from: number, ms: number) {                 // goes along the beats. Nobody waits for a beat on the way back, or with a hand that pushes on
    const way = Math.sign(ms);
    for (let left = Math.abs(ms), n = 0; left > 1e-4 && n < 9; n++) {
      const scene = clamp(Math.floor(way > 0 ? from + 1e-7 : from - 1e-7), 0, LAST - 1), marks = MARKS[scene]!, length = LENGTH[scene]!, t = (from - scene) * length;
      const i = Math.max(0, way > 0 ? marks.findLastIndex((m, i) => i < marks.length - 1 && m <= t + .01) : marks.findLastIndex(m => m < t - .01));
      const [there, fast, back] = BEATS[scene]![i]!, rate = way < 0 ? there / back : mix(1, there / fast, this.haste), room = (way > 0 ? marks[i + 1]! - t : t - marks[i]!) / rate;
      const time = Math.min(left, room);
      from += way * time * rate / length;
      left -= time;
      if (from <= 0 || from >= LAST) break;
    }
    return from;
  }
  private jump(dt: number, sure: boolean) {                // a long way is not played: this screen gives its ink back, the other takes it
    this.gone += dt / (this.leap === 'out' ? 240 : 680);
    if (this.leap === 'out' && this.gone >= 1 && sure) [this.leap, this.gone, this.here] = ['in', 0, this.goal];
    this.dye = this.leap === 'out' ? this.ink * (1 - SWELL(this.gone)) : SWELL(this.gone);
    if (this.leap === 'in' && this.gone >= 1) this.leap = '';
  }
}

// Motion of the site. Things move only when something really happened, and an answer to a press takes 0.3 s at most.

export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
/** To a tenth of a px: a box and what is drawn in it get the same height. */
export const tenth = (px: number) => Math.round(10 * px) / 10;
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** How far t is on its way between two moments. */
export const part = (t: number, from: number, to: number) => clamp((t - from) / (to - from));

/** The same as cubic-bezier() in CSS. */
export function curve(x1: number, y1: number, x2: number, y2: number) {
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x: number) => {
    if (x <= 0 || x >= 1) return clamp(x);
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const t = (lo + hi) / 2;
      if (at(x1, x2, t) < x) lo = t;
      else hi = t;
    }
    return at(y1, y2, lo);
  };
}
/** A stage of the check is done, one digit presses another out. */
export const STAGE = curve(0.35, 0, 0.1, 1);
/** The whole plate goes. */
export const LEAVE = curve(0.65, 0, 0.25, 1);
/** Two letters become one. */
export const MERGE = curve(0.6, 0, 0.25, 1);
/** An answer to a finger. */
export const QUICK = curve(0.2, 0, 0, 1);
/** Ink soaking into a stroke. */
export const SWELL = curve(0.45, 0, 0.2, 1);
/** A false digit falls. */
export const DROP = curve(0.333, 0, 0.667, 0.333);

/** The reader asked for less motion. */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

interface Motion {
  /** Called on every frame until it answers false. */
  step: (now: number) => boolean;
  /** true: it came to its end, false: it was stopped, replaced or failed. */
  end: (whole: boolean) => void;
}
interface Printed {
  print: () => void;
}

// Everything moves in one common frame. What several motions change in it is printed once, when all of them are done.
const moving = new Map<object, Motion>();
const stale = new Set<Printed>();
let beat = 0;
let inside = false;

// One motion that fails does not stop the others.
function safely<T>(run: () => T): T | undefined {
  try {
    return run();
  } catch (error) {
    reportError(error);
    return undefined;
  }
}

function wake() {
  if (moving.size) beat ||= requestAnimationFrame(frame);
}

function frame(now: number) {
  beat = 0;
  inside = true;
  for (const [key, it] of [...moving]) {
    if (moving.get(key) !== it) continue;                  // something else took its place a moment ago
    const more = safely(() => it.step(now));
    if (more || moving.get(key) !== it) continue;
    moving.delete(key);
    safely(() => it.end(more === false));
  }
  inside = false;
  for (const it of stale) safely(() => it.print());
  stale.clear();
  wake();
}

/** Prints it at the end of this frame, once for all motions that change it. Outside of a frame: at once. */
export function due(it: Printed) {
  if (inside) stale.add(it);
  else it.print();
}

/** Calls step on every frame until it answers false. A new call with the same key takes the place of the old one. */
export function move(key: object, step: Motion['step'], end: Motion['end'] = () => {}) {
  const old = moving.get(key);
  moving.set(key, { step, end });
  wake();
  old?.end(false);
}

/** Ends the motion of this key where it is. Its play() answers false. */
export function stop(key: object) {
  const old = moving.get(key);
  if (!old) return;
  moving.delete(key);
  if (!moving.size) {
    cancelAnimationFrame(beat);
    beat = 0;
  }
  old.end(false);
}

/**
 * Calls draw with 0…1 on every frame. A new call with the same key takes over where the old one stopped.
 * Answers true when it came to its end, false when something else took its place.
 */
export function play(key: object, ms: number, draw: (t: number) => void): Promise<boolean> {
  return new Promise((done) => {
    if (calm() || ms <= 0) {
      stop(key);
      draw(1);
      return done(true);
    }
    let start: number | undefined;
    move(key, (now) => {
      const t = clamp((now - (start ??= now)) / ms);
      draw(t);
      return t < 1;
    }, done);
  });
}

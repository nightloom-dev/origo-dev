// Motion of the site. Things move only when something really happened, and an answer to a press takes 0.3 s at most.

export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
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
/** A stage of the check is done. */
export const STAGE = curve(0.35, 0, 0.1, 1);
/** The whole plate goes, another screen comes. */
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

const running = new WeakMap<object, (whole: boolean) => void>();

/** Ends the motion of this key where it is. Its play() answers false. */
export const stop = (key: object) => running.get(key)?.(false);

/**
 * Calls draw with 0…1 on every frame. A new call with the same key takes over where the old one stopped.
 * Answers true when it came to its end, false when something else took its place.
 */
export function play(key: object, ms: number, draw: (t: number) => void): Promise<boolean> {
  stop(key);
  return new Promise((done) => {
    let id = 0;
    let start: number | undefined;
    const end = (whole: boolean) => {
      cancelAnimationFrame(id);
      running.delete(key);
      done(whole);
    };
    running.set(key, end);
    if (calm() || ms <= 0) {
      draw(1);
      return end(true);
    }
    const frame = (now: number) => {
      start ??= now;
      const t = clamp((now - start) / ms);
      draw(t);
      if (running.get(key) !== end) return;
      if (t < 1) id = requestAnimationFrame(frame);
      else end(true);
    };
    id = requestAnimationFrame(frame);
  });
}

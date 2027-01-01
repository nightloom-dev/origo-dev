// Motion of the app. Things move only when something really happened, and an answer to a press takes 0.3 s at most.

export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const part = (t, from, to) => clamp((t - from) / (to - from));      // how far t is on its way between two moments

export function curve(x1, y1, x2, y2) {                    // the same as cubic-bezier() in CSS
  const at = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return x => {
    if (x <= 0 || x >= 1) return clamp(x);
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) { const t = (lo + hi) / 2; if (at(x1, x2, t) < x) lo = t; else hi = t; }
    return at(y1, y2, lo);
  };
}
export const STAGE = curve(.35, 0, .1, 1);                 // a stage of the check is done
export const LEAVE = curve(.65, 0, .25, 1);                // the whole plate goes, another screen comes
export const MERGE = curve(.6, 0, .25, 1);                 // two letters become one
export const QUICK = curve(.2, 0, 0, 1);
export const SWELL = curve(.45, 0, .2, 1);                 // ink soaking into a stroke
export const DROP = curve(.333, 0, .667, .333);

const still = matchMedia('(prefers-reduced-motion: reduce)');
export const calm = () => still.matches;
export const pause = ms => new Promise(done => setTimeout(done, ms));

// Calls draw with 0…1 on every frame. A new call with the same key takes over where the old one stopped.
// Answers true when it came to its end, false when something else took its place.
const running = new WeakMap();
export function play(key, ms, draw) {
  running.get(key)?.(false);
  return new Promise(done => {
    let id, start;
    const end = whole => { cancelAnimationFrame(id); running.delete(key); done(whole); };
    running.set(key, end);
    if (calm() || ms <= 0) { draw(1); return end(true); }
    const frame = now => {
      start ??= now;
      const t = clamp((now - start) / ms);
      draw(t);
      if (running.get(key) !== end) return;
      if (t < 1) id = requestAnimationFrame(frame); else end(true);
    };
    id = requestAnimationFrame(frame);
  });
}

// The first screen: the visitor plays the dishonest server. They change a digit, and their device prints another one over it.
import { calm, clamp, part, SWELL } from '../../ui/motion';
import { FALL, GONE, OLIVE, stems, ULTRAMARINE, type Box, type Hero, type Lie, type Sheet } from './film';
import { Lens } from './lens';
import type { Frames } from './time';

const SAYS = {
  ours: 'We faked the first digit. Your turn.',
  theirs: 'Someone faked this number. Your turn.',
  caught: 'Nice try.',
  idle: 'Change any digit, or type your own number',
};
const STEP = 78;                                           // so many pixels of pulling make one digit
const READ = 900, OPENING = 1100;                          // time to read the server's word, then your device soaks into it, in ms

// at: which digit stands there; half way to the next one it has lost all its ink. goal: where it is going.
// ink: a new digit starts thin and swells. falls: the lie that is dropping out.
interface Reel { at: number; goal: number; ink: number; falls: Lie | null }
// A hand that holds digit i. from: the digit it began with. d: how far it has pulled.
interface Grab { i: number; x: number; y: number; axis: 'x' | 'y' | ''; pulling: boolean; from: number; d: number }

const mod = (v: number) => ((v % 10) + 10) % 10;
const group = (s: string) => s.length > 3 ? s.slice(0, 3) + ' ' + s.slice(3) : s;
const fromLink = () => location.hash.match(/^#(\d{6})$/)?.[1];
const fakeFirst = (s: string) => (+s[0]! + 1) % 9 + 1 + s.slice(1);      // never a zero, never the true digit
const shows = (r: Reel) => r.falls && r.falls.t < GONE ? r.falls.was : mod(Math.round(r.at));
const printed = (r: Reel) => {                             // the digit that stands there now and the share of its ink
  const low = Math.floor(r.at), f = r.at - low;
  return { c: mod(f < .5 ? low : low + 1), k: r.falls ? SWELL(part(r.falls.t, 170, FALL)) : r.ink * Math.abs(1 - 2 * f) };
};

/** What the first screen needs from the whole page. */
interface Around extends Pick<Frames, 'animate'> {
  sheet: Sheet;
  /** What the screen shows now: 0 is the first screen, see film.ts. */
  here: () => number;
  /** Brings the first screen back. */
  home: () => void;
  /** Measures the whole page again. */
  resize: () => void;
}

/** Prepares the first screen. Every listener ends with the signal; the sheet and the frames belong to the caller. */
export function startLie(page: Document, { sheet, animate, here, home, resize }: Around, signal: AbortSignal) {
  const $ = <T extends HTMLElement>(s: string) => page.querySelector<T>(s)!;
  const $$ = (s: string) => [...page.querySelectorAll<HTMLElement>(s)];
  const hero = $('.hero'), area = $('.number'), cells = $$('.hero [role=spinbutton]'), caret = $('.caret');
  const prompt = $('.prompt'), field = $<HTMLInputElement>('#number'), share = $<HTMLAnchorElement>('.share');
  const lens = new Lens(), finger = matchMedia('(pointer: coarse)');
  const N = cells.length;

  const truth = $('.truth').textContent.replace(/\D/g, '');              // the example is written in the page, and nowhere else
  let settled = true, landed = false, proof = 0;           // proof: how much ink your device has printed, 1 is the full weight
  let reason = fromLink() ? SAYS.theirs : SAYS.ours;
  const reels = [...fromLink() ?? fakeFirst(truth)].map((d): Reel => ({ at: +d, goal: +d, ink: 1, falls: null }));
  let boxes: Box[] = [];
  let typed: { before: string; wait: number } | null = null;             // before: the number it replaces. wait: the timer after the last digit

  const claim = () => reels.map(shows).join('');

  // ---- printing the number

  const live = () => lens.live(boxes);
  const tidy = (w: number, h: number): [number, number] => { const [sv, sh] = stems(w, h); return lens.bent ? [sv, sh] : [Math.round(sv), Math.round(sh)]; };
  const falling = (now: Box[]) => reels.forEach((r, i) => { if (r.falls) sheet.topple(r.falls, now[i]!, tidy(now[i]!.w, now[i]!.h)); });
  function paint() {
    const now = live();
    sheet.clear();
    sheet.with(OLIVE);
    reels.map(printed).forEach(({ c, k }, i) => { const { x, y, w, h } = now[i]!; sheet.cell(c, x, y, w, h, tidy(w, h), k); });
    falling(now);
    if (proof > 0) {
      sheet.with(ULTRAMARINE);
      now.forEach(({ x, y, w, h }, i) => sheet.cell(truth[i]!, x, y, w, h, tidy(w, h), proof));
    }
    place(now);
  }
  function aim() {
    lens.aim(boxes, sheet.k, !!typed || here() >= .01);
    animate(breathe);
  }
  function breathe(dt: number) {
    const moving = lens.move(dt);
    if (here() === 0) paint();
    return moving;
  }

  // ---- words

  let said = '', post = { text: '', url: '' };
  function speak() {                                       // every sentence follows the digits on the screen
    const now = claim();
    if (now === said) return;
    said = now;
    $('.said').textContent = group(now);
    hero.classList.toggle('lying', now !== truth);
    cells.forEach((el, i) => el.setAttribute('aria-valuenow', now[i]!));

    const fakes = [...now].filter((d, i) => d !== truth[i]).length;
    const text = (fakes === 1 ? 'I faked 1 digit. It shows.' : `I faked ${fakes} digits. All ${fakes} show.`) + '\n\nLie to Origo';
    const url = window.top === window ? location.origin + location.pathname + '#' + now : '';            // in a frame the address is not ours to share
    post = { text, url };
    share.href = `https://x.com/intent/post?text=${encodeURIComponent(text)}${url && `&url=${encodeURIComponent(url)}`}`;
  }
  share.addEventListener('click', e => {                   // a phone has its own share sheet
    if (!post.url || !finger.matches || !navigator.share) return;
    e.preventDefault();
    navigator.share(post).catch(() => {});
  }, { signal });
  function ask(text: string, typing = false) {
    prompt.textContent = text;
    prompt.classList.toggle('typing', typing);
  }
  const touched = (yes: boolean) => hero.classList.toggle('touched', yes);
  function settle() {                                      // the digits have stopped after something the visitor did
    const now = claim(), lying = now !== truth;
    settled = true;
    if (!typed) ask(lying ? SAYS.caught : SAYS.idle);
    touched(lying);
    $('.news').textContent = lying ? `The server says ${group(now)} NOID. Your device says ${group(truth)} NOID.` : `It has ${group(truth)} NOID. Now both say the same.`;
    try { history.replaceState(null, '', '#' + (lying ? now : '')); } catch { /* some frames forbid it */ }
  }
  let spot = 3;                                            // the giant caret stands in the gap before digit number `spot`
  function point(at: number) {
    spot = at;
    place(live());
    for (const a of caret.getAnimations()) { a.currentTime = 0; a.play(); }
  }
  function place(now: Box[]) {
    const k = sheet.k, wide = boxes[0]!.y === boxes[3]!.y, bar = Math.max(2, (boxes[1]!.x - boxes[0]!.x - boxes[0]!.w) / k), at = spot;
    const b = now[Math.min(at, N - 1)]!, left = b.x / k, row = b.y / k - area.offsetTop;
    const x = at === N ? (b.x + b.w) / k - bar : left < 1 ? 0 : wide && at === 3 ? (left + (now[2]!.x + now[2]!.w) / k - bar) / 2 : left - bar;
    caret.style.cssText = `left:${x}px;top:${row}px;width:${bar}px;height:${b.h / k}px`;
  }
  const rest = () => point(3);

  // ---- motion

  // A digit does not roll. It thins out on the spot and the next one swells in its place.
  function change(dt: number) {
    let moving = false;
    for (const r of reels) {
      if (r.falls) {
        r.falls.t = calm() ? FALL : r.falls.t + dt;
        if (r.falls.t >= FALL) r.falls = null; else moving = true;
        continue;
      }
      const left = r.goal - r.at, most = .0085 * dt;       // never faster than eight digits a second: no flicker
      if (r.ink < 1) { r.ink = calm() || r.ink > .995 ? 1 : r.ink + (1 - r.ink) * (1 - Math.exp(-dt / 75)); moving = true; }
      if (!left) continue;
      r.at = calm() || Math.abs(left) < .004 ? r.goal : r.at + clamp(left * (1 - Math.exp(-dt / 95)), -most, most);
      if (r.at === r.goal && Number.isInteger(r.at)) r.at = r.goal = mod(r.at);
      else moving = true;
    }
    if (here() === 0) paint();
    speak();
    if (claim() === truth && reels.some(r => r.falls)) ask(SAYS.idle);
    if (moving) return true;
    if (!grabs.size && !settled && !here()) settle();
    return false;
  }
  function next(i: number, by = 1) {
    const r = reels[i]!;
    touch();
    if (r.falls) return;
    r.goal = Math.round(r.goal) + by;
    animate(change);
  }
  function set(i: number, d: number) {                     // a typed digit stands there at once and takes its weight
    const r = reels[i]!;
    Object.assign(r, { at: d, goal: d, ink: shows(r) === d && !r.falls ? r.ink : .3, falls: null });
  }
  function touch() {                                       // any change by hand ends typing and the opening
    settled = false;
    land();
    if (typed) endTyping();
  }
  function tellTruth() {
    if (!landed || (claim() === truth && !typed)) return;
    touch();
    touched(false);
    let wait = 0;
    reels.forEach((r, i) => {
      const was = shows(r), d = +truth[i]!;
      r.goal = Math.round(r.goal);
      if (was === d) { r.at = r.goal = was; return; }
      Object.assign(r, { falls: { was, i, t: -70 * wait++ }, at: d, goal: d, ink: 1 });
    });
    if (wait) animate(change); else settle();
  }

  // ---- pulling a digit: a mouse in any direction, a finger sideways, because up and down scrolls the page

  const grabs = new Map<number, Grab>();
  let pulled = false;                                      // the click that ends a pull is not a tap

  area.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    lens.x = e.clientX - area.getBoundingClientRect().left;
    lens.on = true;
    aim();
  }, { signal });
  area.addEventListener('pointerleave', () => { lens.on = false; aim(); }, { signal });
  area.addEventListener('pointerdown', e => {
    const i = cells.indexOf(e.target as HTMLElement);
    pulled = false;
    if (i < 0 || e.button || here()) return;
    land();
    if (finger.matches) field.blur();
    if (reels[i]!.falls) return;
    lens.held = i;
    aim();
    grabs.set(e.pointerId, { i, x: e.clientX, y: e.clientY, axis: e.pointerType === 'mouse' ? '' : 'x', pulling: false, from: 0, d: 0 });
  }, { signal });
  area.addEventListener('mousedown', e => e.preventDefault(), { signal });               // typing always goes to the whole number
  area.addEventListener('pointermove', e => {
    const g = grabs.get(e.pointerId);
    if (!g) return;
    const r = reels[g.i]!, dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.pulling) {
      if (Math.hypot(dx, dy) < 5) return;
      g.pulling = pulled = true;
      g.axis ||= Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      [g.x, g.y, g.from] = [e.clientX, e.clientY, Math.round(r.goal)];
      cells[g.i]!.setPointerCapture(e.pointerId);
      hero.classList.add('pulling');
      touch();
      return;
    }
    g.d = g.axis === 'x' ? dx : dy;
    const v = -g.d / STEP, whole = Math.round(v), f = v - whole;
    r.goal = g.from + whole + Math.sign(f) * Math.max(0, Math.abs(f) - .2) / 3 * 5 * .5;            // it holds on to a digit, then lets go
    animate(change);
  }, { signal });
  function release(e: PointerEvent) {
    const g = grabs.get(e.pointerId);
    grabs.delete(e.pointerId);
    if (!grabs.size) { hero.classList.remove('pulling'); lens.held = -1; aim(); }
    if (!g?.pulling) return;
    const v = -g.d / STEP;
    reels[g.i]!.goal = g.from + (Math.abs(v) < .5 && Math.abs(v) > .12 ? Math.sign(v) : Math.round(v));  // a short pull still counts
    animate(change);
  }
  area.addEventListener('pointerup', release, { signal });
  area.addEventListener('pointercancel', release, { signal });
  area.addEventListener('click', e => {
    const i = cells.indexOf(e.target as HTMLElement);
    if (i >= 0 && !pulled && !here()) next(i);
    pulled = false;
  }, { signal });

  // ---- typing: the number is written from its first digit, whatever has the focus

  function endTyping() {
    clearTimeout(typed?.wait);
    typed = null;
    field.value = '';
    hero.classList.remove('busy');
    rest();
  }
  field.addEventListener('input', () => {
    let text = field.value.replace(/\D/g, '');
    if (typed?.wait) {
      clearTimeout(typed.wait);
      if (text.length > N) { text = text.slice(N); typed = null; }           // the number was complete: this digit begins a new one
      else typed.wait = 0;
    }
    text = text.slice(0, N);
    land();
    settled = false;
    const typing = typed ??= { before: claim(), wait: 0 };
    touched(true);
    hero.classList.add('busy');
    aim();
    [...text, ...typing.before.slice(text.length)].forEach((d, i) => { if (shows(reels[i]!) !== +d || reels[i]!.falls || i === text.length - 1) set(i, +d); });
    animate(change);
    speak();
    field.value = group(text);
    if (!text) { endTyping(); settle(); return; }
    ask(group(text), true);
    point(text.length);
    if (text.length === N) typing.wait = window.setTimeout(() => { endTyping(); settle(); if (finger.matches) field.blur(); }, 500);
  }, { signal });
  field.addEventListener('blur', () => { if (typed && !typed.wait) { endTyping(); settle(); } }, { signal });
  signal.addEventListener('abort', () => clearTimeout(typed?.wait), { once: true });

  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Tab') page.documentElement.classList.add('keys');
    const on = page.activeElement as HTMLElement | null, i = on ? cells.indexOf(on) : -1;
    if (e.key === 'Escape' && !here()) tellTruth();
    else if (e.key === 'Enter' && on === field) field.blur();
    else if (i >= 0 && !here()) {
      const by = { ArrowUp: 1, ArrowDown: -1 }[e.key], go = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (by) next(i, by);
      else if (go) cells[clamp(i + go, 0, N - 1)]!.focus();
      else if (/^\d$/.test(e.key)) {
        touch();
        set(i, +e.key);
        animate(change);
        cells[Math.min(i + 1, N - 1)]!.focus();
      } else return;
      e.preventDefault();
    } else if (/^\d$/.test(e.key) && on?.tagName !== 'INPUT' && !here()) field.focus({ preventScroll: true });
  }, { signal });
  addEventListener('pointerdown', () => page.documentElement.classList.remove('keys'), { signal });
  $('.undo').addEventListener('click', tellTruth, { signal });

  // ---- the size of the screen

  function fit() {
    boxes = cells.map(el => sheet.box(el));
    if (typed) point(field.value.replace(/\D/g, '').length); else rest();
  }
  // The keypad of a phone covers the lower half of the screen: the digits are cut again to fit above it.
  window.visualViewport?.addEventListener('resize', () => {
    const v = window.visualViewport!, open = page.activeElement === field && finger.matches && v.scale < 1.01;
    const hidden = hero.getBoundingClientRect().bottom - v.offsetTop - v.height;
    area.style.bottom = open && hidden > 80 ? `${hidden}px` : '';
    resize();
  }, { signal });

  // ---- the opening: first only the server's word, then your device soaks into it

  const greet = () => ask(claim() === truth ? SAYS.idle : reason);
  function land() {                                        // from now on the page speaks to the visitor. The first touch need not wait for it
    if (landed) return;
    landed = true;
    hero.classList.add('landed');
    greet();
    speak();
    rest();
  }
  const ink = () => $$('.hero .device').forEach(el => {    // what your device says takes its weight together with the digits
    el.style.setProperty('--ink', proof.toFixed(3));
    el.classList.toggle('blank', !proof);
  });
  let t = -READ;
  function open(dt: number) {
    const reading = t < 0;
    t += dt;
    if (t < 0) return true;
    if (calm() || (reading && here())) t = OPENING;
    proof = SWELL(t / OPENING);
    ink();
    if (!here()) paint();
    if (t < OPENING || (here() > 0 && here() < 1)) return true;            // no new words on a screen that is leaving
    land();
    return false;
  }
  addEventListener('hashchange', () => {                   // another lie pasted into the same tab
    const lie = fromLink();
    if (!lie || lie === claim()) return;
    touch();
    touched(false);
    [...lie].forEach((d, i) => set(i, +d));
    reason = SAYS.theirs;
    if (landed) greet();
    animate(change);
    home();
  }, { signal });

  return {
    paint, ink, fit,
    /** What the film needs to take the number over. */
    printed: (): Hero => ({ cells: live(), now: reels.map(printed), truth, proof, falling }),
    /** The number is about to become a row of the table. */
    leave() {
      if (typed) endTyping();
      if (page.activeElement === field) field.blur();
      lens.on = false;
      aim();
    },
    /** The number is back: what the visitor did to it comes to its end. */
    resume() { if (!settled) animate(change); },
    open() {
      speak();
      animate(open);
    },
  };
}

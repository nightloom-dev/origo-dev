import { vault } from './vault.js';
import { Sheet, Film, OLIVE, ULTRAMARINE, PAPER, BEATS, LENGTH, ANSWER, PASS, SOAK, FALL, GONE, SWELL, clamp, mix, part, stems } from './film.js';
import './live.js';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const mod = v => ((v % 10) + 10) % 10;
const group = s => s.length > 3 ? s.slice(0, 3) + ' ' + s.slice(3) : s;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const finger = matchMedia('(pointer: coarse)');

// ---------------------------------------------------------------- time

// Nothing here moves by itself: a step runs while it returns true, then the page is still again.
const steps = new Map();
let frame = 0;
function animate(step) {
  if (!steps.has(step)) steps.set(step, 0);
  frame ||= requestAnimationFrame(tick);
}
function tick(now) {
  frame = 0;
  for (const [step, before] of [...steps]) {
    steps.set(step, now);
    if (!step(before ? Math.min(50, now - before) : 1000 / 60)) steps.delete(step);
  }
  if (steps.size) frame ||= requestAnimationFrame(tick);
}

// A weight that is pulled to its goal: it starts softly, never overshoots and stands still at the end.
class Slow {
  constructor(v, time) { Object.assign(this, { v, goal: v, speed: 0, time }); }
  move(dt) {
    if (still.matches || (Math.abs(this.goal - this.v) < .0004 && Math.abs(this.speed) < .000004)) { this.v = this.goal; this.speed = 0; return false; }
    const o = 2 / this.time, x = o * dt, e = 1 / (1 + x + .48 * x * x + .235 * x ** 3), d = this.v - this.goal, q = (this.speed + o * d) * dt;
    this.speed = (this.speed - o * q) * e;
    this.v = this.goal + (d + q) * e;
    return true;
  }
}

// ---------------------------------------------------------------- the lie

const SAYS = {
  ours: 'We faked the first digit. Your turn.',
  theirs: 'Someone faked this number. Your turn.',
  caught: 'Nice try.',
  idle: 'Change any digit, or type your own number',
};
const stage = $('.stage'), hero = $('.hero'), area = $('.number'), cells = $$('[role=spinbutton]', hero), caret = $('.caret');
const prompt = $('.prompt'), field = $('#number'), share = $('.share');
const sheet = new Sheet($('canvas', stage)), film = new Film(sheet);
const N = cells.length;

const fromLink = () => location.hash.match(/^#(\d{6})$/)?.[1];
const fakeFirst = s => (+s[0] + 1) % 9 + 1 + s.slice(1);  // never a zero, never the true digit

let truth = vault.said, checked = false, played = false, settled = true;
let landed = false, proof = 0;                             // proof: how much ink your device has printed, 1 is the full weight
let reason = fromLink() ? SAYS.theirs : SAYS.ours;
// at: which digit stands there; half way to the next one it has lost all its ink. goal: where it is going.
// ink: a new digit starts thin and swells. falls: the lie that is dropping out.
const reels = [...fromLink() ?? fakeFirst(truth)].map(d => ({ at: +d, goal: +d, ink: 1, falls: null }));
let boxes = [], latest = 0;                                // latest: the digit the visitor touched last

const shows = r => r.falls && r.falls.t < GONE ? r.falls.was : mod(Math.round(r.at));
const claim = () => reels.map(shows).join('');

function fit() { boxes = cells.map(el => sheet.box(el)); }

// ---- the cells: the one under the hand grows, the others give way

const cols = [], rows = [];                                // the share of the room that every column and every row takes
const lens = { x: 0, y: 0, on: false, i: -1 };
function live() {
  const across = boxes.filter(b => b.y === boxes[0].y).length, lines = N / across;
  while (cols.length < across) cols.push(new Slow(1, 170));
  while (rows.length < lines) rows.push(new Slow(1, 170));
  const line = (list, shares, from, size) => {
    const all = list.reduce((s, b) => s + b[size], 0), sum = list.reduce((s, _, i) => s + shares[i].v, 0);
    let at = 0, edge = 0;
    return list.map((b, i) => {
      at += b[from] - edge;
      edge = b[from] + b[size];
      const now = [at, all * shares[i].v / sum];
      at += now[1];
      return now;
    });
  };
  if (![...cols.slice(0, across), ...rows.slice(0, lines)].some(s => s.v !== 1)) return boxes;
  const X = line(boxes.slice(0, across), cols, 'x', 'w'), Y = line(boxes.filter((_, i) => i % across === 0), rows, 'y', 'h');
  return boxes.map((_, i) => ({ x: X[i % across][0], w: X[i % across][1], y: Y[Math.floor(i / across)][0], h: Y[Math.floor(i / across)][1] }));
}
function aim() {
  const across = boxes.filter(b => b.y === boxes[0].y).length, held = lens.i >= 0, on = (lens.on || held) && !typed && here < .01;
  const x = held ? boxes[lens.i].x + boxes[lens.i].w / 2 : lens.x * sheet.k, wide = boxes[1].x - boxes[0].x;
  cols.slice(0, across).forEach((s, i) => { s.goal = on ? 1 + .55 * Math.exp(-(((x - boxes[i].x - boxes[i].w / 2) / wide / .85) ** 2)) : 1; });
  rows.forEach((s, i) => { s.goal = on && held && N > across && Math.floor(lens.i / across) === i ? 1.3 : 1; });
  animate(breathe);
}
function breathe(dt) {
  const moving = [...cols, ...rows].filter(s => s.move(dt)).length;
  if (here === 0) paint();
  if (!moving) return false;
  return true;
}

// ---- printing the number

const printed = r => {                                     // the digit that stands there now and the share of its ink
  const low = Math.floor(r.at), f = r.at - low;
  return { c: mod(f < .5 ? low : low + 1), k: r.falls ? SWELL(part(r.falls.t, 170, FALL)) : r.ink * Math.abs(1 - 2 * f) };
};
const falling = now => reels.forEach((r, i) => r.falls && sheet.topple(r.falls, now[i], tidy(now[i].w, now[i].h)));
function paint() {
  const now = live();
  sheet.clear();
  sheet.with(OLIVE);
  reels.map(printed).forEach(({ c, k }, i) => { const { x, y, w, h } = now[i]; sheet.cell(c, x, y, w, h, tidy(w, h), k); });
  falling(now);
  if (proof > 0) {
    sheet.with(ULTRAMARINE);
    now.forEach(({ x, y, w, h }, i) => sheet.cell(truth[i], x, y, w, h, tidy(w, h), proof));
  }
  place(now);
}
const tidy = (w, h) => { const s = stems(w, h); return cols.some(c => c.v !== 1) ? s : s.map(Math.round); };

// ---- words

let said = '';
function speak() {                                         // every sentence follows the digits on the screen
  const now = claim(), key = now + truth;
  if (key === said) return;
  said = key;
  $('.said').textContent = group(now);
  $$('.truth').forEach(el => { el.textContent = group(truth); });
  hero.classList.toggle('lying', now !== truth);
  cells.forEach((el, i) => el.setAttribute('aria-valuenow', now[i]));

  const fakes = [...now].filter((d, i) => d !== truth[i]).length;
  const text = (fakes === 1 ? 'I faked 1 digit. It shows.' : `I faked ${fakes} digits. All ${fakes} show.`) + '\n\nLie to Origo';
  const page = window.top === window ? location.origin + location.pathname + '#' + now : '';      // in a frame the address is not ours to share
  share.href = `https://x.com/intent/post?text=${encodeURIComponent(text)}${page && `&url=${encodeURIComponent(page)}`}`;
  share.onclick = e => {                                   // a phone has its own share sheet
    if (!page || !finger.matches || !navigator.share) return;
    e.preventDefault();
    navigator.share({ text, url: page }).catch(() => {});
  };
}
function ask(text, typing = false) {
  prompt.textContent = text;
  prompt.classList.toggle('typing', typing);
}
function settle() {                                        // the digits have stopped after something the visitor did
  const now = claim(), lying = now !== truth;
  settled = true;
  if (!typed) ask(lying ? SAYS.caught : SAYS.idle);
  touched(lying);
  $('.news').textContent = lying ? `The server says ${group(now)} NOID. Your device says ${group(truth)} NOID.` : `The fund has ${group(truth)} NOID.`;
  try { history.replaceState(null, '', '#' + (lying ? now : '')); } catch { /* some frames forbid it */ }
}
const touched = yes => hero.classList.toggle('touched', yes);
let spot = 3;                                              // the giant caret stands in the gap before digit number `spot`
function point(at) {
  spot = at;
  place(live());
  for (const a of caret.getAnimations()) { a.currentTime = 0; a.play(); }
}
function place(now) {
  const k = sheet.k, wide = boxes[0].y === boxes[3].y, bar = Math.max(2, (boxes[1].x - boxes[0].x - boxes[0].w) / k), at = spot;
  const b = now[Math.min(at, N - 1)], left = b.x / k, row = b.y / k - area.offsetTop;
  const x = at === N ? (b.x + b.w) / k - bar : left < 1 ? 0 : wide && at === 3 ? (left + (now[2].x + now[2].w) / k - bar) / 2 : left - bar;
  caret.style.cssText = `left:${x}px;top:${row}px;width:${bar}px;height:${b.h / k}px`;
}
const rest = () => point(3);

// ---- motion

// A digit does not roll. It thins out on the spot and the next one swells in its place.
function change(dt) {
  let moving = false;
  for (const r of reels) {
    if (r.falls) {
      r.falls.t = still.matches ? FALL : r.falls.t + dt;
      if (r.falls.t >= FALL) r.falls = null; else moving = true;
      continue;
    }
    const left = r.goal - r.at, most = .0085 * dt;         // never faster than eight digits a second: no flicker
    if (r.ink < 1) { r.ink = still.matches || r.ink > .995 ? 1 : r.ink + (1 - r.ink) * (1 - Math.exp(-dt / 75)); moving = true; }
    if (!left) continue;
    r.at = still.matches || Math.abs(left) < .004 ? r.goal : r.at + clamp(left * (1 - Math.exp(-dt / 95)), -most, most);
    if (r.at === r.goal && Number.isInteger(r.at)) r.at = r.goal = mod(r.at);
    else moving = true;
  }
  if (here === 0) paint();
  speak();
  if (claim() === truth && reels.some(r => r.falls)) ask(SAYS.idle);
  if (moving) return true;
  if (!grabs.size && !settled && !here) settle();
  return false;
}
function next(i, by = 1) {
  const r = reels[i];
  touch();
  if (r.falls) return;
  latest = i;
  r.goal = Math.round(r.goal) + by;
  animate(change);
}
function set(i, d) {                                       // a typed digit stands there at once and takes its weight
  Object.assign(reels[i], { at: d, goal: d, ink: shows(reels[i]) === d && !reels[i].falls ? reels[i].ink : .3, falls: null });
  latest = i;
}
function hurry() {                                         // the first touch need not wait for the end of the opening
  if (checked) land();
}
function touch() {                                         // any change by hand ends typing and the opening
  played = true;
  settled = false;
  hurry();
  if (typed) endTyping();
}
function tellTruth() {
  if (!landed || (claim() === truth && !typed)) return;
  touch();
  touched(false);
  let wait = 0;
  reels.forEach((r, i) => {
    const was = shows(r);
    r.goal = Math.round(r.goal);
    if (was === +truth[i]) { r.at = r.goal = was; return; }
    Object.assign(r, { falls: { was, i, t: -70 * wait++ }, at: +truth[i], goal: +truth[i], ink: 1 });
  });
  if (wait) animate(change); else settle();
}

// ---- pulling a digit: a mouse in any direction, a finger sideways, because up and down scrolls the page

const grabs = new Map(), STEP = 78;                        // so many pixels of pulling make one digit
let pulled = false;                                        // the click that ends a pull is not a tap

area.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  const r = area.getBoundingClientRect();
  Object.assign(lens, { x: e.clientX - r.left, on: true });
  aim();
});
area.addEventListener('pointerleave', () => { lens.on = false; aim(); });
area.addEventListener('pointerdown', e => {
  const i = cells.indexOf(e.target);
  pulled = false;
  if (i < 0 || e.button || here) return;
  hurry();
  if (finger.matches) field.blur();
  if (reels[i].falls) return;
  lens.i = i;
  aim();
  grabs.set(e.pointerId, { i, x: e.clientX, y: e.clientY, axis: e.pointerType === 'mouse' ? '' : 'x' });
});
area.addEventListener('mousedown', e => e.preventDefault());               // typing always goes to the whole number
area.addEventListener('pointermove', e => {
  const g = grabs.get(e.pointerId), r = reels[g?.i];
  if (!g) return;
  const dx = e.clientX - g.x, dy = e.clientY - g.y;
  if (!g.pulling) {
    if (Math.hypot(dx, dy) < 5) return;
    g.pulling = pulled = true;
    g.axis ||= Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    [g.x, g.y, g.from] = [e.clientX, e.clientY, Math.round(r.goal)];
    cells[g.i].setPointerCapture(e.pointerId);
    hero.classList.add('pulling');
    latest = g.i;
    touch();
    return;
  }
  g.d = g.axis === 'x' ? dx : dy;
  const v = -g.d / STEP, whole = Math.round(v), f = v - whole;
  r.goal = g.from + whole + Math.sign(f) * Math.max(0, Math.abs(f) - .2) / 3 * 5 * .5;            // it holds on to a digit, then lets go
  animate(change);
});
function release(e) {
  const g = grabs.get(e.pointerId);
  grabs.delete(e.pointerId);
  if (!grabs.size) { hero.classList.remove('pulling'); lens.i = -1; aim(); }
  if (!g?.pulling) return;
  const r = reels[g.i], v = -(g.d ?? 0) / STEP;
  r.goal = g.from + (Math.abs(v) < .5 && Math.abs(v) > .12 ? Math.sign(v) : Math.round(v));                // a short pull still counts
  animate(change);
}
area.addEventListener('pointerup', release);
area.addEventListener('pointercancel', release);
area.addEventListener('click', e => {
  const i = cells.indexOf(e.target);
  if (i >= 0 && !pulled && !here) next(i);
  pulled = false;
});

// ---- typing: the number is written from its first digit, whatever has the focus

let typed = null;                                          // { before: the number it replaces, wait: the timer after the last digit }

function endTyping() {
  clearTimeout(typed.wait);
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
  hurry();
  played = true;
  settled = false;
  typed ??= { before: claim(), wait: 0 };
  touched(true);
  hero.classList.add('busy');
  aim();
  [...text, ...typed.before.slice(text.length)].forEach((d, i) => { if (shows(reels[i]) !== +d || reels[i].falls || i === text.length - 1) set(i, +d); });
  if (text) latest = text.length - 1;
  animate(change);
  speak();
  field.value = group(text);
  if (!text) { endTyping(); settle(); return; }
  ask(group(text), true);
  point(text.length);
  if (text.length === N) typed.wait = setTimeout(() => { endTyping(); settle(); if (finger.matches) field.blur(); }, 500);
});
field.addEventListener('blur', () => { if (typed && !typed.wait) { endTyping(); settle(); } });

addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Tab') document.documentElement.classList.add('keys');
  const on = document.activeElement, i = cells.indexOf(on);
  if (e.key === 'Escape' && !here) tellTruth();
  else if (e.key === 'Enter' && on === field) field.blur();
  else if (i >= 0 && !here) {
    const by = { ArrowUp: 1, ArrowDown: -1 }[e.key], go = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (by) next(i, by);
    else if (go) cells[clamp(i + go, 0, N - 1)].focus();
    else if (/^\d$/.test(e.key)) {
      touch();
      set(i, +e.key);
      animate(change);
      cells[Math.min(i + 1, N - 1)].focus();
    } else return;
    e.preventDefault();
  } else if (/^\d$/.test(e.key) && on !== field && on?.tagName !== 'INPUT' && !here) field.focus({ preventScroll: true });
});
addEventListener('pointerdown', () => document.documentElement.classList.remove('keys'));
$('.undo').addEventListener('click', tellTruth);

// The keypad of a phone covers the lower half of the screen: the digits are cut again to fit above it.
window.visualViewport?.addEventListener('resize', () => {
  const v = visualViewport, open = document.activeElement === field && finger.matches && v.scale < 1.01;
  const hidden = hero.getBoundingClientRect().bottom - v.offsetTop - v.height;
  area.style.bottom = open && hidden > 80 ? `${hidden}px` : '';
  resize();
});

// ---- the opening: first only the server's word, then your device soaks into it

const OPENING = 1100;
const greet = () => ask(claim() === truth ? SAYS.idle : reason);
function land() {                                          // from now on the page speaks to the visitor
  if (landed) return;
  landed = true;
  hero.classList.add('landed');
  greet();
  speak();
  rest();
}
const ink = () => $$('.device', hero).forEach(el => {      // what your device says takes its weight together with the digits
  el.style.setProperty('--ink', proof.toFixed(3));
  el.classList.toggle('blank', !proof);
});
async function open() {
  const read = new Promise(done => requestAnimationFrame(() => setTimeout(done, 900)));        // time to read the server's word
  truth = await vault.check();
  checked = true;
  if (!fromLink() && !played) [...fakeFirst(truth)].forEach((d, i) => { reels[i].at = reels[i].goal = +d; });
  await read;
  let t = still.matches || here ? OPENING : 0;
  animate(dt => {
    t += dt;
    proof = SWELL(t / OPENING);
    ink();
    if (!here) paint();
    if (t < OPENING || (here > 0 && here < 1)) return true;                 // no new words on a screen that is leaving
    land();
    return false;
  });
}
addEventListener('hashchange', () => {                     // another lie pasted into the same tab
  const lie = fromLink();
  if (!lie || lie === claim()) return;
  touch();
  touched(false);
  [...lie].forEach((d, i) => set(i, +d));
  reason = SAYS.theirs;
  if (landed) greet();
  animate(change);
  gesture('far');
  go(0);
});

// ---------------------------------------------------------------- the take: the scroll calls a scene, the scene keeps its own time

const LAST = BEATS.length;
const MARKS = BEATS.map(beats => beats.reduce((at, [ms]) => [...at, at.at(-1) + ms], [0]));        // where one beat ends and the next begins
let here = 0, goal = 0, pace = 0;                          // here: what the screen shows, see film.js. goal: where it is going
let rush = 0, haste = 0;                                   // a hand that pushes on: up to where the scene hurries, and how much it does so now
let leap = '', gone = 0;                                   // a jump over many screens: out or in, and how far it is
let came = 0, stands = -1e9;                               // from which side this screen was reached, and since when it stands

// When every sentence takes its ink and when it gives it back: [who, comes from, stands at, leaves at, is gone at]
const at = (scene, ms) => scene + ms / LENGTH[scene], away = (scene, ms = 170) => [scene, at(scene, ms)], stays = [LAST + 2, LAST + 2];
const table = $$('.rows li').map((li, r) => ({ n: li.dataset.n, box: $('i', li), ask: $('b', li), says: $('span.words', li), r }));
const WORDS = [
  [$$('.hero .words'), -2, -1, ...away(0)],
  [$$('.five h2'), at(0, 880), at(0, 1320), ...away(1)],
  [$$('.five .line.server'), at(0, 960), at(0, 1380), at(0, ANSWER[0] - 40), at(0, ANSWER[0] + 160)],
  [$$('.proved'), at(0, ANSWER[0] + 240), at(0, ANSWER[0] + 760), ...away(1)],
  ...table.map(({ ask, r }) => [[ask], at(0, 860 + 70 * r), at(0, 1260 + 70 * r), ...away(1)]),
  ...table.map(({ says, r }) => [[says], at(0, 960 + 70 * r), at(0, 1360 + 70 * r), ...away(1)]),
  [$$('.late h2'), at(1, 760), at(1, 1200), ...away(2)],
  [$$('.late .line.server'), at(1, 920), at(1, 1340), ...away(2)],
  [$$('.late .device'), at(1, ANSWER[1] + 720), at(1, ANSWER[1] + 1200), ...away(2)],
  [$$('.nodes'), at(2, 1040), at(2, 1480), ...away(3)],
  [$$('.receipt'), at(2, ANSWER[2] + 560), at(2, ANSWER[2] + 1040), ...away(3)],
  [$$('.try .words'), at(2, ANSWER[2] + 820), at(2, LENGTH[2]), ...away(3)],
  [$$('.two h2'), at(3, 820), at(3, 1260), ...away(4)],
  [$$('.who:not(.other, .both)'), at(3, 1340), at(3, 1740), ...away(4)],
  [$$('.other'), at(3, 1540), at(3, 1940), ...away(4)],
  [$$('.both'), at(3, 1860), at(3, 2260), ...away(4)],
  [$$('.two .more'), at(3, 1980), at(3, LENGTH[3]), ...away(4)],
  [$$('.one h2'), at(4, 860), at(4, 1300), ...away(5)],
  [$$('.yours'), at(4, 1480), at(4, 1900), ...away(5)],
  [$$('.lock'), at(4, 1660), at(4, 2100), ...away(5)],
  [$$('.one .more'), at(4, 1900), at(4, LENGTH[4]), ...away(5)],
  [$$('header :is(.find, .vote)'), -2, -1, ...away(5)],         // the last screen has both of them in its middle
  [$$('.none h2'), at(5, 1160), at(5, 1600), ...stays],
  [$$('.address'), at(5, 1300), at(5, 1720), ...stays],
  [$$('.cast'), at(5, 1380), at(5, 1800), ...stays],
  [$$('.facts'), at(5, 1460), at(5, 1880), ...stays],
  [$$('.down'), at(5, 1520), at(5, LENGTH[5]), ...stays],
];
const lead = $('.stage > header'), white = $('.on-ink'), dark = $('.forget .nodes').parentElement, bar = $('meta[name=theme-color]');

function show() {                                          // everything on the screen follows from `here`
  const stands = leap || Math.abs(here - Math.round(here)) > .01 ? -1 : Math.round(here);
  for (let i = 0; i <= LAST; i++) stage.classList.toggle('at-' + i, i === stands);
  hero.classList.toggle('leaving', here > 0 || !!leap);
  for (const line of WORDS) {
    const [list, a, b, c, d] = line, w = here <= a || here >= d ? 0 : sheet.dye * Math.min(SWELL(part(here, a, b)), 1 - part(here, c, d));
    if (w === line.w) continue;
    line.w = w;
    for (const el of list) { el.style.setProperty('--here', w.toFixed(3)); el.classList.toggle('dry', !w); }
  }
  for (const row of table) {                                // an answer turns black together with its number
    const soak = SWELL(part(here, at(0, PASS(row.r)), at(0, PASS(row.r) + SOAK)));
    if (soak !== row.soak) row.says.style.setProperty('--soak', (row.soak = soak).toFixed(3));
  }
  ink();
  if (here === 0) paint(); else film.draw(here, { cells: live(), now: reels.map(printed), truth, proof, falling });
  shade(here === 0 ? null : film.cover);
  const top = here && film.flooded ? OLIVE : PAPER;        // the flood goes on into the bar of the browser
  if (bar.content !== top) bar.content = top;
}
function shade(d) {                                        // dark words above, white words where the ink runs under them
  white.style.visibility = d ? 'visible' : '';
  if (!d) { if (lead.style.clipPath) lead.style.clipPath = dark.style.clipPath = ''; return; }
  const k = sheet.k, p = d.replace(/([MLHVA])([^MLHVAZ]*)/g, (_, op, args) => op + args.trim().split(/[ ,]+/).map((v, i) => op === 'A' && i > 1 && i < 5 ? v : +(v / k).toFixed(2)).join(' '));
  white.style.clipPath = `path("${p}")`;
  lead.style.clipPath = `path(evenodd, "M0 0H${innerWidth + 9}V${lead.offsetHeight}H0Z${p}")`;
  dark.style.clipPath = here > 2 && here < 3 ? `path(evenodd, "M0 0H${innerWidth + 9}V${stage.offsetHeight}H0Z${p}")` : '';
}

function leave() {                                         // the number is about to become a row of the table
  if (typed) endTyping();
  if (document.activeElement === field) field.blur();
  lens.on = false;
  aim();
}

function play(dt) {
  if (leap) jump(dt); else run(dt);
  show();
  if (here === goal && !leap) arrive();
  if (quiet && ready()) align();
  if (!here && !goal && !settled) animate(change);
  return leap || here !== goal;
}
function run(dt) {
  const left = goal - here, way = Math.sign(left), far = Math.abs(left), pushed = (rush - here) * way > 1e-6;
  const want = way * (far > 1 ? far ** .75 : pushed && way < 0 ? 1.5 : 1);
  pace = pace * way <= 0 && Math.abs(pace) < .3 ? want : pace + (want - pace) * (1 - Math.exp(-dt / 60));
  haste += ((far > 1 || pushed) - haste) * (1 - Math.exp(-dt / 90));
  const then = still.matches ? goal : walk(here, pace * dt);
  here = (goal - then) * way <= 1e-6 ? goal : clamp(then, 0, LAST);
}
function walk(from, ms) {                                  // goes along the beats. Nobody waits for a beat on the way back, or with a hand that pushes on
  const way = Math.sign(ms);
  for (let left = Math.abs(ms), n = 0; left > 1e-4 && n < 9; n++) {
    const scene = clamp(Math.floor(way > 0 ? from + 1e-7 : from - 1e-7), 0, LAST - 1), marks = MARKS[scene], t = (from - scene) * LENGTH[scene];
    const i = way > 0 ? marks.findLastIndex((m, i) => i < marks.length - 1 && m <= t + .01) : marks.findLastIndex(m => m < t - .01);
    const [there, fast, back] = BEATS[scene][Math.max(0, i)], rate = way < 0 ? there / back : mix(1, there / fast, haste), room = (way > 0 ? marks[i + 1] - t : t - marks[Math.max(0, i)]) / rate;
    const time = Math.min(left, room);
    from += way * time * rate / LENGTH[scene];
    left -= time;
    if (from <= 0 || from >= LAST) break;
  }
  return from;
}
function jump(dt) {                                        // a long way is not played: this screen gives its ink back, the other takes it
  gone += dt / (leap === 'out' ? 240 : 680);
  if (leap === 'out' && gone >= 1 && (hand || quiet)) [leap, gone, here] = ['in', 0, goal];     // the scrollbar may still be on its way
  sheet.dye = leap === 'out' ? 1 - SWELL(gone) : SWELL(gone);
  if (leap === 'in' && gone >= 1) leap = '';
}
function go(to, soon) {
  if (to === goal) return;
  if (!here && !goal) leave();
  [came, rush, goal] = [Math.sign(to - goal), here, to];
  if (!leap && !still.matches && (soon || Math.abs(to - here) > 2.3)) [leap, gone, pace] = ['out', 0, 0];
  animate(play);
}
function arrive() {
  [pace, haste, stands] = [0, 0, performance.now()];
  if (goal === LAST) setTimeout(() => { if (quiet && ready()) align(); }, LOOK + 20);
}

// A finished screen belongs to the reader: only a push that is made while it stands there takes it away, and only when there
// was time to see it. A push into a running scene says "go on": the scene comes to its answer at once, and at its end it
// stops all the same. Nothing is remembered, so the page never leaves by itself. Whoever turns back need not wait.
// How long a screen has to stand before it can go, in ms. A hand that has rested means this screen: a glance is enough.
// A busy hand has to take a look, one that never stops a longer look.
const REST = 1000, GLANCE = 600, LOOK = 1200, GAZE = 1600;
const stood = () => performance.now() - stands;
const enough = (way, time = idle > REST ? GLANCE : LOOK) => way !== came || stood() > time * (way < 0 ? .4 : 1);
function step(way) {
  if (leap) return;
  if (here === goal || way !== came) {
    if (enough(way)) go(clamp(goal + way, 0, LAST));
    return;
  }
  const scene = Math.floor(here), answer = scene + ANSWER[scene] / LENGTH[scene];
  rush = way < 0 ? goal : here < answer - 1e-6 ? answer : scene + 1;
}
function ready() {                                         // the scroll position is put in line when a scene is well on its way, or a jump is over
  if (leap || here === goal) return !leap;
  const way = Math.sign(goal - here), scene = way > 0 ? goal - 1 : goal, t = (here - scene) * LENGTH[scene], first = BEATS[scene][0][0];
  return way > 0 ? t > .7 * first : t < .4 * first;
}

// ---- gestures

// One gesture is one scene: its first pixels start the scene, the rest of it changes nothing, see step(). Nothing is blocked.
// The page scrolls as usual under a picture that stands still, and when the hand is quiet, the scroll position is put
// in line with the screen that is shown. Nobody can see that. Under the last screen the page is an ordinary sheet.
// hand: what moves the page. wheel, touch, keys, far (a jump), or nothing: the scrollbar or the browser itself.
let hand = '', called = false, free = false, from = 0, seen = 0, quiet = true, hush = 0, fingers = 0, moved = false;       // from: where the gesture began
let idle = 0, active = -1e9;                               // how long the hand had rested before this push, and when it pushed last
const stride = () => stage.getBoundingClientRect().height;
const park = i => Math.round(i < LAST ? i * stride() : main.offsetHeight - stride());       // the last screen waits at the end of its room: the sheet begins right there
const main = $('main'), below = (y = scrollY) => y > park(LAST) + 2;
const zoomed = () => window.visualViewport?.scale > 1.01;

function gesture(by) {                                     // seen, not scrollY: the page may have moved before anybody tells us about the wheel
  const end = park(LAST);
  free = here === LAST && goal === LAST && !leap && enough(1);
  if (free && by !== 'far' && seen < end - 1) scrollTo({ top: seen = end, behavior: 'instant' });       // whoever goes on pushing at the last screen comes to the sheet
  [hand, called, from, moved] = [by, below(seen), seen, true];
  listen();
}
function call(way) {
  if (called || zoomed()) return;
  called = true;
  step(way);
}
function listen() {
  quiet = false;
  clearTimeout(hush);
  hush = setTimeout(() => { if (fingers) return; quiet = true; if (ready()) align(); }, hand === 'keys' ? 300 : 130);
}
function align(anew) {                                     // while somebody writes, a phone keeps the field above its keypad
  const early = goal === LAST && (here !== goal || !enough(1));             // the last screen keeps the sheet away until it has been seen
  const y = park(goal) - (early ? stride() : 0), writing = !anew && finger.matches && document.activeElement?.tagName === 'INPUT';
  hand = '';
  if (Math.abs(scrollY - y) > 1 && !writing && !zoomed() && (anew || goal !== LAST || !below())) scrollTo({ top: y, behavior: 'instant' });
}
const nearest = () => clamp(Math.round(scrollY / stride()), 0, LAST);
function restore() { here = goal = nearest(); seen = scrollY; came = 0; }            // the browser came back to an old place: that screen just stands there

// The sheet opens only from the last screen. Whoever flies there with strong pushes, or comes up from the sheet with one,
// runs on the spot until the hand is quiet: nobody is thrown past the zero.
function hold() {
  const end = park(LAST), low = end - stride();
  if (!hand || hand === 'far') return;
  if (!free && scrollY > end - stride() / 2) scrollTo({ top: low, behavior: 'instant' });
  else if (goal === LAST && from > end + 2 && scrollY < low) scrollTo({ top: end - 2, behavior: 'instant' });
}
addEventListener('scroll', () => {
  const y = scrollY / stride();
  hold();
  if (!moved && performance.now() < 2500) { restore(); leave(); show(); }
  else if (hand === 'keys' && Math.abs(scrollY - from) > 8) call(Math.sign(scrollY - from));
  else if (!hand && nearest() !== goal && Math.abs(y - goal) > .5) go(nearest());
  if (below(seen) && !below()) [came, stands] = [-1, performance.now()];        // back from the sheet: the last screen stands there again
  seen = scrollY;
  listen();
}, { passive: true });

// A wheel tells nothing about fingers. A new push shows as a pause, a turn, or a stream that swells again after it had
// run dry. Whoever does not stop pushing makes a new push every 700 ms, and on a finished screen as soon as it has been seen.
// What goes on by itself is no push: a stream that has lost half of its speed, a free wheel whose notches come later and
// later, fingers that rest on the trackpad, tremble and creep.
const push = { at: -1e9, last: -1e9, gap: 0, n: 0, way: 0, sum: 0, peak: 0, top: 0, low: 1e9, slow: 1e9 };
addEventListener('wheel', e => {
  if (e.ctrlKey) return;                                   // that is a zoom
  const p = Math.abs(e.deltaY) * (e.deltaMode ? 30 : 1), way = Math.sign(e.deltaY), t = e.timeStamp, gap = t - push.last;
  if (below(seen)) push.at = t;                            // in the sheet nobody waits for a scene: the time counts from the last screen on
  const age = t - push.at;
  const speed = p * 16 / clamp(gap, 16, 200);              // a busy page gets several events as one: the step is long, the speed is not
  const later = push.n > 3 && gap > 1.05 * push.gap && gap < 2.5 * push.gap, pause = gap > (later ? 1000 : 200);
  const turn = way && way !== push.way && (p > 3 || push.sum < -12);
  const again = age > 250 && p > 2 * push.low + 12 && speed > 2 * push.slow + 12, fresh = pause || turn || again;
  idle = t - active;
  const on = age > 700 && speed > .5 * push.top && (here !== goal || enough(way, GAZE));
  Object.assign(push, { last: t, gap });
  if (!p) return;
  if (fresh) Object.assign(push, { n: 0, top: 0 });
  if (fresh || on) { gesture('wheel'); Object.assign(push, { at: t, way, sum: 0, peak: 0, low: 1e9, slow: 1e9 }); }
  push.n++;
  push.sum = push.sum * Math.exp(-gap / 300) + p * way * push.way;
  push.peak = Math.max(push.peak, p);
  push.top = Math.max(push.top, speed);
  if (p < .6 * push.peak) Object.assign(push, { low: Math.min(push.low, p), slow: Math.min(push.slow, speed) });
  if (push.sum > 16) {
    call(push.way);
    if (speed > .5 * push.top) active = t;                 // the hand itself, not the run-out of a flick
  }
  hand = 'wheel';
  listen();
}, { passive: true });

const swipe = { x: 0, y: 0, way: 0 };
addEventListener('touchstart', e => {
  fingers = e.touches.length;
  idle = performance.now() - active;
  gesture('touch');
  Object.assign(swipe, { x: e.touches[0].clientX, y: e.touches[0].clientY, way: 0 });
}, { passive: true });
addEventListener('touchmove', e => {
  if (fingers > 1 || hero.classList.contains('pulling')) return;
  const { clientX: x, clientY: y } = e.touches[0], d = swipe.y - y, way = Math.sign(d);
  if (way === swipe.way) { Object.assign(swipe, { x, y }); return; }        // it goes on in the same direction
  if (Math.abs(d) < 12 || Math.abs(d) < Math.abs(swipe.x - x)) return;
  if (swipe.way) gesture('touch');                         // the finger turned back
  Object.assign(swipe, { x, y, way });
  call(way);
}, { passive: true });
for (const end of ['touchend', 'touchcancel']) addEventListener(end, e => { fingers = e.touches.length; if (swipe.way) active = performance.now(); listen(); }, { passive: true });

addEventListener('keydown', e => {
  if (e.defaultPrevented || e.ctrlKey || e.altKey || document.activeElement?.tagName === 'INPUT') return;
  const end = { End: LAST, Home: 0 }[e.key] ?? (e.metaKey ? { ArrowDown: LAST, ArrowUp: 0 }[e.key] : undefined);
  if (end !== undefined) { gesture('far'); go(end); }
  else if (/^(Page|Arrow| )/.test(e.key)) {
    idle = performance.now() - active;
    active = performance.now();
    gesture('keys');
  }
});

let tall = 0, room = 0;                                    // the height of one screen and of all of them
function resize() {
  if (sheet.stale) { sheet.fit(); sheet.cuts.clear(); }
  fit();
  const box = s => sheet.box($(s)), [two, uno] = $$('.pair .box').map(el => sheet.box(el));
  film.fit({ rows: table.map(({ n, box }) => ({ n, ...sheet.box(box) })), seven: $$('.seven i').map(el => sheet.box(el)), two, uno, second: box('.two .box'), first: box('.one .box'), zero: box('.none .box') });
  if (typed) point(field.value.replace(/\D/g, '').length); else rest();
  show();
  const deep = tall && seen > room - tall + 2 ? seen - room : null, anew = tall && (tall !== stride() || room !== main.offsetHeight);
  [tall, room] = [stride(), main.offsetHeight];
  if (anew && deep !== null) scrollTo({ top: Math.max(park(LAST), room + deep), behavior: 'instant' });        // somebody is reading the sheet
  else if (quiet && ready()) align(anew);
}
addEventListener('resize', resize);

// ---- whoever comes to a screen with the keyboard or by a link gets that screen

const screens = $$('section', stage);
const far = (to, soon) => { gesture('far'); go(to, soon); };
let tab = false;
addEventListener('keydown', e => { tab = e.key === 'Tab'; }, true);
addEventListener('pointerdown', () => { tab = false; }, true);
stage.addEventListener('focusin', e => {
  const to = screens.indexOf(e.target.closest('section'));
  if (to < 0) return;
  if (to !== goal) far(to, tab);                           // nobody sits through a scene to see where the focus went
  else if (tab && to === LAST && below()) scrollTo({ top: park(LAST), behavior: 'instant' });
});
addEventListener('origo:ask', () => {                      // there is no app yet: the big field answers
  far(LAST);
  if (!finger.matches) $('#address').focus({ preventScroll: true });        // a phone would open its keypad over the zero
});
$('.up').addEventListener('click', e => { e.preventDefault(); far(0); scrollTo({ top: 0, behavior: 'instant' }); });
$('.down').addEventListener('click', e => { e.preventDefault(); gesture('far'); scrollTo({ top: main.offsetHeight, behavior: still.matches ? 'instant' : 'smooth' }); $('#sheet').focus({ preventScroll: true }); });

restore();
resize();
stage.classList.add('on');
speak();
open();

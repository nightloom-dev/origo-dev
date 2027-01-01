// The parts of the dashboard as the design system shows them.
//
// Nothing is drawn here for a second time. Every part comes out of app/, this file only gives it a place and something
// to say. build.mjs turns it into components/bundle.js, and there every part is window.Origo.<Part>(place, options).

import page from '../app/index.html';
import { Sheet } from '../app/sheet.js';
import { Big, Small } from '../app/num.js';
import { cut, shares, stems } from '../app/cut.js';
import { digit } from '../app/digits.js';
import { act, choice, copy, field, h, link, Track as Opening } from '../app/dom.js';
import { openCard } from '../app/card.js';
import { certificate } from '../app/paper.js';
import { live } from '../app/chain.js';
import * as format from '../app/format.js';
import { addressOf, hashOf } from '../app/server.js';
import * as motion from '../app/motion.js';
import { life } from './hear.js';
import { forms } from './forms.js';

const parsed = new DOMParser().parseFromString(page, 'text/html'), own = what => document.importNode(parsed.querySelector(what), true);
const find = place => typeof place === 'string' ? document.querySelector(place) : place ?? document.body;
const put = (place, el) => { find(place).append(el); return el; };

forms(addEventListener);

// ---------------------------------------------------------------- the number

// number: text, or cells made by Origo.shares. share: how much of it is checked, from 0 to 1. truth: what the device has
// found instead, '' when it only knows that the number is false. mine: no server has said it. apart: the plates are pulled
// from each other. set() takes the same words again and moves to them.
export function BigNumber(place, { height = 140, margin = 32, apart = false, ...first } = {}) {
  const big = new Big(), box = put(place, h('div', { style: `height: ${height}px` }, h('div.face', big.el)));
  const fit = () => big.fit(margin, box.clientWidth - 2 * margin, height);
  big.set = ({ number, truth, share = 0, proven = false, mine = false, keep = false, free = false, falls }, ms = 280) => {
    big.free = free;
    if (big.apart) big.rest(false);
    if (truth !== undefined) return big.lie(String(number), truth, { ms, falls });
    const done = big.show(typeof number === 'object' ? number : cut(number), { proven, mine, keep, ms });
    if (!keep) big.check(proven || mine ? 1 : share);
    return done;
  };
  addEventListener('resize', fit);
  fit();
  big.set(first, 0);
  if (apart) big.rest(true, 0);
  return big;
}

// ink: whose word it is. up: it stands in the big place now, and only its outline is left here.
export function SmallNumber(place, { number, ink = 'server', up = false, height = 20 } = {}) {
  const small = new Small(String(number), height);
  small.root = put(place, h('span', { 'data-ink': ink }, small.el, h('span.sr', String(number))));
  small.thin(up, 0);
  return small;
}

// ---------------------------------------------------------------- the frame around the screens

// at: the screen that is open. said, proven: the last block of the server, and the last one that is checked here.
// Answers { el, search, live, height, join }: search.ask(text) writes into the field, join() puts the two letters together.
// In a window the header is there already, then place is not needed.
export async function Header(place, { at = '', said = live.said, proven = 0 } = {}) {
  const el = document.querySelector('header') ?? put(place, own('header'));
  Object.assign(live, { said, proven });
  const { height, join } = await import('../app/mark.js'), { search } = await import('../app/search.js');
  height();
  if (proven) await join(0);
  for (const a of el.querySelectorAll('nav a')) if (a.hash === '#' + at) a.setAttribute('aria-current', 'page');
  return { el, search, live, height, join };
}

// A window of its own: it scrolls inside, so a screen has the height it was made for, and the page around does not grow.
// under: what stands below the window and does not belong to it.
export function Window(...under) {
  const box = h('div.window', own('header'), h('main'), h('p.sr', { id: 'news', role: 'status' })), line = under.length > 0 && h('div.under', under);
  canonical();
  document.documentElement.classList.add('windowed');
  document.body.append(...[box, line].filter(Boolean));
  Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => box.clientHeight });
  document.documentElement.style.setProperty('--under', document.documentElement.clientHeight - box.clientHeight + 'px');
  box.addEventListener('scroll', () => dispatchEvent(new Event('scroll')), { passive: true });
  window.scrollTo = (x, y) => box.scrollTo(typeof x === 'object' ? x : { left: x, top: y });
  return box;
}
const canonical = () => document.querySelector('link[rel=canonical]') ?? document.head.appendChild(own('link[rel=canonical]'));

// The whole dashboard, at one of its screens.
export async function Dashboard(hash = '#check', ...under) {
  const box = Window(...under);
  history.replaceState(null, '', hash);
  await import('../app/main.js');
  return box;
}
export const Check = (...under) => Dashboard('#check', ...under);
export const Lie = (id = 'inflated-balance') => Dashboard('#lab-' + id);
export const Phone = (hash = '#portfolio') => Dashboard(hash);

// ---------------------------------------------------------------- the parts of a screen

// view: what one screen says at this moment { said, found, note, number, facts, proof, … }, as in app/sheet.js.
function part(place, view, what) {
  const sheet = new Sheet({ number: false });
  sheet.view = typeof view === 'function' ? view : () => view;
  put(place, h('section.sheet.piece', what(sheet)));
  sheet.paint();
  return sheet;
}
export const Words = (place, view) => part(place, view, sheet => innerWidth < 1400 ? [sheet.words, sheet.note] : sheet.words);      // beside the sentences the note needs room
export const Facts = (place, view) => part(place, view, sheet => sheet.facts);
export const Rows = (place, groups) => { const sheet = part(place, {}, sheet => sheet.body); sheet.list(groups); return sheet; };
export const Proof = (place, { sent, checked }) => { const sheet = part(place, { proof: () => ({ sent, checked }) }, sheet => sheet.proof.el); sheet.prove(true); return sheet; };

// A whole screen: words, number, facts, proof and rows. tall: the height of the number as a share of the window.
// look: how the device checks one row, it answers { ok }. check: the rows it goes through.
export async function Screen(place, { tall = .28, chosen, view, groups = [], check = [], look } = {}) {
  const sheet = new Sheet({ tall });
  sheet.chosen = chosen;
  sheet.view = id => view(id, sheet);
  put(place, sheet.el);
  sheet.list(typeof groups === 'function' ? groups(sheet) : groups);
  sheet.open();
  sheet.start = () => sheet.go(check, look ?? (async () => { await motion.pause(420); return { ok: true }; }));
  return sheet;
}

// ---------------------------------------------------------------- controls

// run may throw { said: 'why' }: the button says it itself. text: it is copied instead. href: a link.
export const Action = (place, { label, run = () => {}, href, text, disabled } = {}) => put(place, href ? link(label, href) : text !== undefined ? copy(label, text, { disabled }) : act(label, run, { disabled }));
export const Choice = (place, { name = '', options, value, pick = () => {} } = {}) => put(place, choice(name, options, value, pick));
export const Field = (place, { id, hint, thin, ...more } = {}) => put(place, field(id, hint, more, thin));
export function Track(place, ...nodes) { const track = new Opening(); put(place, track.el); if (nodes.length) track.open(...nodes); return track; }

// ---------------------------------------------------------------- what leaves the app

// The picture for X, 1200 by 675 at a scale of two. card: { number, title, left, right, foot }
export async function ShareCard(place, card) {
  await Promise.all([42, 27].map(size => document.fonts.load(`600 ${size}px Archivo`))).catch(() => {});
  const track = new Opening();
  openCard(track, { post: '', ...card });
  return put(place, track.in.querySelector('canvas'));
}

// The certificate is a PDF. Here its one page is read back and drawn, command by command, so what stands here is the file.
export function Certificate(place, about) {
  canonical();
  const [, page] = certificate(about).match(/stream\n([^]*?)endstream/), W = 595, H = 842, ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  const add = (tag, all, text) => { const el = document.createElementNS(ns, tag); for (const k in all) el.setAttribute(k, all[k]); if (text) el.textContent = text; svg.append(el); };
  const signs = { '\\205': '…', '\\223': '“', '\\224': '”', '\\222': '’', '\\(': '(', '\\)': ')', '\\\\': '\\' }, rgb = list => `rgb(${list.map(x => Math.round(255 * x))})`;
  let ink = '#000', d = '';
  for (const line of page.trim().split('\n')) {
    const text = line.match(/^(.*) rg BT \/(R|B) (\S+) Tf (\S+) (\S+) Td \((.*)\) Tj ET$/);
    if (text) {
      const [, colour, face, size, x, y, words] = text;
      add('text', { x, y: H - y, fill: rgb(colour.split(' ').map(Number)), style: `font: ${face === 'B' ? 700 : 400} ${size}px Helvetica, Arial, sans-serif; letter-spacing: 0` }, words.replace(/\\(\d{3}|.)/g, x => signs[x] ?? x));
      continue;
    }
    const words = line.split(' '), op = words.pop(), v = words.map(Number), at = i => `${v[i]} ${(H - v[i + 1]).toFixed(2)}`;
    if (op === 'rg') ink = rgb(v);
    if (op === 'm') d += `M${at(0)}`;
    if (op === 'l') d += `L${at(0)}`;
    if (op === 'c') d += `C${at(0)} ${at(2)} ${at(4)}`;
    if (op === 'h') d += 'Z';
    if (op === 're') d += `M${at(0)}h${v[2]}v${-v[3]}h${-v[2]}Z`;
    if (op === 'f') { add('path', { d, fill: ink }); d = ''; }
  }
  for (const [k, v] of Object.entries({ viewBox: `0 0 ${W} ${H}`, role: 'img', class: 'paper', 'aria-label': 'The certificate, one page of paper' })) svg.setAttribute(k, v);
  return put(place, svg);
}

// The line for somebody else's site, as the page for developers makes it.
export async function Badge(place, text) {
  const { developers } = await import('../app/screens/developers.js'), el = (await developers()).el.querySelector('.widget');
  if (text) el.lastChild.textContent = text;
  return put(place, el);
}

// ---------------------------------------------------------------- the logo

let copies = 0;
// Two inks while the device is checking, one black letter when it is done. join() brings the last letter onto the first one.
export function Wordmark(place, { proven = false, white = false, height = 50 } = {}) {
  const el = own('header .mark svg'), last = el.querySelector('.blue'), word = el.querySelector('rect'), id = 'word-' + ++copies;
  const at = x => { last.setAttribute('transform', `translate(${x.toFixed(1)} 0)`); word.setAttribute('width', Math.max(0, x - 640).toFixed(1)); };
  el.querySelector('clipPath').id = id;
  el.querySelector('[clip-path]').setAttribute('clip-path', `url(#${id})`);
  el.setAttribute('class', white ? 'wordmark white' : 'wordmark');
  el.style.height = height + 'px';
  put(place, el);
  at(proven ? 0 : 2066.8);
  return { el, join: (ms = 420) => motion.play(last, ms, t => at(motion.mix(2066.8, 0, motion.MERGE(t)))), part: () => { motion.play(last, 0, () => {}); at(2066.8); } };
}

// ---------------------------------------------------------------- films

const Reel = (place, { src, width, height, about }) => put(place, h('video.reel', { src, width, height, controls: true, muted: true, playsinline: true, preload: 'auto', 'aria-label': about }));
export const MotionReel = Reel, LandingReel = Reel;

// ---------------------------------------------------------------- for previews and for other tools

// Resolves when the reader can see that much of it, so that a movement is not over before anybody looks.
export const seen = (share = .35) => new Promise(done => {
  const all = put(null, h('div', { style: 'position: fixed; inset: 0; visibility: hidden; pointer-events: none' }));
  new IntersectionObserver((list, watch) => { if (list.at(-1).intersectionRatio >= share) { watch.disconnect(); all.remove(); done(); } }, { threshold: [share, 1] }).observe(all);
});

// The dashboard lives once in a page, and a preview cannot be loaded again. So everything here runs for a second time,
// with a fresh memory, and window.Origo is a new one. runOrigo is the function around the bundle, build.mjs writes it.
export async function afresh() {
  life.abort();
  document.body.replaceChildren();
  document.documentElement.classList.remove('windowed', 'keys', 'alone');
  runOrigo();
}

export { act, addressOf, choice, copy, cut, digit, field, format, h, hashOf, link, motion, shares, stems };

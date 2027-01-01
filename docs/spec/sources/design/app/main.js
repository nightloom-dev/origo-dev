// The frame around the screens: the menu, the search, the logo and the way from one screen to another.

import { live, ready, start, watch } from './chain.js';
import { height, join } from './mark.js';
import { calm } from './motion.js';
import { prepare } from './offline.js';
import { recognize, search } from './search.js';
import { address } from './screens/address.js';
import { check } from './screens/check.js';
import { contract } from './screens/contract.js';
import { developers } from './screens/developers.js';
import { lab } from './screens/lab.js';
import { name } from './screens/name.js';
import { portfolio } from './screens/portfolio.js';
import { proof } from './screens/proof.js';
import { receipts } from './screens/receipts.js';
import { vaults } from './screens/vaults.js';

const screens = { check, portfolio, receipts, vaults, lab, developers, address, name, contract, proof };
const titles = { check: 'Origo app', portfolio: 'Portfolio', receipts: 'Receipts', vaults: 'Vaults', lab: 'Lie lab', developers: 'Developers', address: 'Address', name: 'Name', contract: 'Contract', proof: 'Frozen proof' };
const main = document.querySelector('main'), menu = [...document.querySelectorAll('nav a')];
let now, asked = 0;

const plain = text => { try { return decodeURIComponent(text); } catch { return text; } };

// The address of a screen is a plain word: #vaults-votes is the screen "vaults" with the word "votes".
// #find- is followed by whatever somebody has pasted on another page.
async function go(quiet) {
  const [, word = 'check', rest = ''] = location.hash.match(/^#([a-z]+)-?(.*)$/) ?? [], ask = ++asked, arg = plain(rest);
  if (word === 'find' || word === 'address') {
    const [, where] = recognize(arg);
    if (where && where !== location.hash) return location.replace(where);
    if (!where) return puzzled(arg);
  }
  const at = screens[word] ? word : 'check';
  if (now?.at === at && now.sheet.turn?.(arg)) return;
  const sheet = await screens[at](arg, quiet === true);
  if (ask !== asked) return;                               // the reader has gone on in the meantime
  if (!sheet) return puzzled('');
  const change = () => {
    now?.sheet.close();
    now = { at, sheet };
    main.replaceChildren(sheet.el);
    for (const a of menu) if (a.hash === '#' + at) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    document.title = at === 'check' ? titles.check : `${titles[at]} – Origo`;
    scrollTo(0, 0);
    sheet.open();
    sheet.opened?.();
  };
  if (now && document.startViewTransition && !calm()) document.startViewTransition(change).finished.catch(() => {});
  else change();
}

// Nobody can open that. The first screen comes, and the search says what is wrong. It does not stay in the history.
async function puzzled(text) {
  history.replaceState(null, '', '#check');
  await go(Boolean(text));
  if (text) search.ask(text);
}

const hints = [...document.querySelectorAll('.search .hint span')], usual = hints.map(el => el.textContent), alone = ['There is no network. A receipt still works.', 'No network. Try a receipt'];
watch(what => {
  height();
  if (what === 'network') hints.forEach((el, i) => { el.textContent = (live.on ? usual : alone)[i]; });
  if (what === 'checked' && !document.querySelector('.plate')) join();
});

document.addEventListener('keydown', e => {
  document.documentElement.classList.toggle('keys', e.key === 'Tab' || document.documentElement.classList.contains('keys'));
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); search.focus(); }
  if (e.key === 'Escape') { search.close(); now?.sheet.prove?.(false); }
});
document.addEventListener('pointerdown', () => document.documentElement.classList.remove('keys'));

addEventListener('hashchange', go);
await document.fonts.ready;
height();
await go();
start();
ready.then(prepare).catch(() => {});                       // so that a receipt can be saved as a page after the network is gone

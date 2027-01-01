// One field for everything the reader may hold in hand: an address, a @name, a receipt, a contract, a file.
// It opens in the page and pushes the rest down.

import { act, h, Track } from './dom.js';
import { short } from './format.js';
import { contractAt, examples, receipts } from './server.js';
import { keep, store } from './store.js';

const form = document.querySelector('.search'), input = form.querySelector('input'), box = document.querySelector('#finder');
const track = Object.assign(Object.create(Track.prototype), { el: box, in: box.firstElementChild });
const picker = h('input', { type: 'file', id: 'any-file', hidden: true, onchange: () => { read(picker.files[0]); picker.value = ''; } });
document.body.append(picker);

const to = hash => { close(); input.value = ''; input.blur(); if (location.hash === hash) dispatchEvent(new Event('hashchange')); else location.hash = hash; };
export function close() { track.close(); }

// What is it? Answers [what the page says about it, where to go].
export function recognize(text) {
  const t = text.trim();
  if (!t) return [];
  if (/^@[\w.-]{1,40}$/.test(t)) return ['A name. Your device asks two services who that is.', '#name-' + t.slice(1).toLowerCase()];
  if (/^o1[a-z0-9]{8,90}$/i.test(t)) return contractAt(t) ? ['A contract.', '#contract-' + contractAt(t)] : t.length === 56 ? ['An address.', '#address-' + t] : [`This address has ${t.length} letters, it should have 56. A piece of it is missing.`];
  if (/^([a-z]{3,8}\s+){11,}[a-z]{3,8}$/i.test(t) || /^(0x)?[0-9a-f]{64}$/i.test(t) && !receipts.some(r => r.hash === t)) return ['secret'];
  const receipt = receipts.find(r => t.includes(r.hash));
  if (receipt) return ['A receipt.', '#receipts-' + receipt.id];
  return ['This is not an address, a @name or a receipt.'];
}

function suggest() {
  const [what, where] = recognize(input.value);
  if (what === 'secret') {                                 // it is gone before anybody can press Enter
    input.value = '';
    track.open(h('div.found-it', h('p.statement', { 'data-ink': 'device' }, 'That looks like a secret key. It is cleared.'), h('p', 'Origo never needs one. Whoever asks you for it wants your NOID.')));
    return;
  }
  if (what) { track.open(h('div.found-it', h('p', what, ' ', where && act('Check it', () => to(where), { id: 'check-it' })))); return; }
  const row = (id, name, about, where) => h('tr.way', h('th', { scope: 'row' }, typeof where === 'string' ? h('a', { id, href: where, onclick: e => { e.preventDefault(); to(where); } }, name) : h('button.act', { id, type: 'button', onclick: where }, name)), h('td', { colspan: 4, style: 'grid-column: span 4', 'data-ink': 'grey' }, about));
  track.open(h('table.rows', { 'aria-label': 'What you can check' }, h('tbody',
    store.recent.slice(0, 3).map((r, i) => row('recent-' + i, r.name, 'You looked at it before.', r.where)),
    row('try-name', '@mira', 'A name that two services give to two different people.', '#name-mira'),
    row('try-deposit', short(examples.deposit), 'An address the exchange SafeTrade takes deposits on.', '#address-' + examples.deposit),
    row('try-someone', short(examples.someone), 'Somebody’s savings.', '#address-' + examples.someone),
    row('try-file', 'Open a file', 'A receipt, a contract of 699 bytes, recovery details or a vault file. It is read here and sent nowhere.', () => picker.click()),
    row('try-wallet', 'Ask my wallet', 'Only for the public address. No key, no signature.', wallet))));
}

async function wallet() {
  const address = await Promise.resolve(window.parano1d?.getAddress?.()).catch(() => null);
  if (address) return to('#address-' + address);
  track.open(h('div.found-it', h('p', 'There is no wallet extension in this browser. Paste your address instead: it is enough to see everything.')));
  input.focus();
}

// A file dropped anywhere on the page, or chosen in the list.
export async function read(file) {
  if (!file) return;
  const { opened } = await import('./files.js'), where = await opened(file);
  if (where.hash) return to(where.hash);
  track.open(h('div.found-it', h('p', where.why)));
  scrollTo({ top: 0 });
}

// Arrows go from the field into the list and back.
document.querySelector('header').addEventListener('keydown', e => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], stops = [input, ...box.querySelectorAll('a, button')], at = stops.indexOf(document.activeElement);
  if (!step || !track.on || at < 0) return;
  e.preventDefault();
  stops[at + step]?.focus();
});
input.addEventListener('focus', suggest);
input.addEventListener('input', suggest);
form.addEventListener('submit', e => { e.preventDefault(); const [, where] = recognize(input.value); if (where) to(where); });
document.addEventListener('pointerdown', e => { if (track.on && !e.target.closest('header')) close(); });
document.addEventListener('focusin', e => { if (track.on && !e.target.closest('header')) close(); });

let over = 0;
addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files') && !over++) track.open(h('div.found-it', h('p.statement', { 'data-ink': 'device' }, 'Drop it anywhere. Your device reads it here.'))); });
addEventListener('dragleave', () => { if (over && !--over) close(); });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); over = 0; close(); read(e.dataTransfer.files[0]); });

export const remember = (name, where) => keep({ recent: [{ name, where }, ...store.recent.filter(r => r.where !== where)].slice(0, 5) });
export const search = { focus: () => input.focus(), close: () => { input.blur(); close(); }, ask: text => { input.value = text; suggest(); } };

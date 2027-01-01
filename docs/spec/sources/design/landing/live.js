// The small live parts between the words: the field for an address, the receipt that holds without a network,
// the lock of a vote, and the days on which one can vote.

import { receipt } from './vault.js';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const group = n => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0');

// ---------------------------------------------------------------- your own address

// Twelve words or 64 hex digits are not an address. Such a text leaves the field at once, before anybody can press Enter.
const secret = text => /^([a-z]{3,8}\s+){11,}[a-z]{3,8}$/i.test(text) || /^(0x)?[0-9a-f]{64}$/i.test(text);
const SECRET = ['That looks like a secret key. Origo never needs one, so it is cleared.', 'Origo never needs your secret key.'];
const CLOSED = ['Origo cannot check it yet. Your address stayed on this device.', 'Origo cannot check it yet.'];

const stage = $('.stage'), typed = $('.typed'), find = $('.find');
for (const form of [find, $('.address')]) {
  const input = $('input', form), app = form.getAttribute('action'), line = $('p', form), ask = $$(form === find ? '.find .asks' : '.address .asks').map(el => [el, el.innerHTML]);
  const answer = ([text, short] = []) => {                 // the big field has a line for it, the small one says it in its own place
    form.classList.toggle('answered', !!text);
    const says = text && `<span class="d">${text}</span><span class="p">${short}</span>`;
    if (line) line.innerHTML = says ?? ''; else for (const [el, was] of ask) el.innerHTML = says ?? was;
  };
  const mirror = () => {                                   // the same letters in white, for the moment when ink runs under them
    if (form !== find) return;
    typed.textContent = input.value;
    stage.classList.toggle('writing', !!input.value);
    stage.classList.toggle('typing-there', !!input.value && document.activeElement === input);
  };
  input.addEventListener('input', () => {
    answer();
    if (secret(input.value.trim())) { input.value = ''; answer(SECRET); }
    mirror();
  });
  input.addEventListener('focus', mirror);
  input.addEventListener('blur', () => { mirror(); if (form === find) setTimeout(answer, 4000); });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    if (app) { location.href = app + '#find-' + encodeURIComponent(text); return; }
    input.value = form === find ? '' : input.value;
    mirror();
    answer(CLOSED);
  });
}
$('.on-ink .find').addEventListener('click', () => $('#find').focus({ preventScroll: true }));
if (!find.getAttribute('action')) {                        // no app yet: nothing leads into it, and the big field answers in its place
  for (const a of $$('a.open[href="../app/"]')) a.addEventListener('click', e => { e.preventDefault(); dispatchEvent(new Event('origo:ask')); });
  for (const a of $$('a[href^="../app/#"]')) a.removeAttribute('href');
}

// ---------------------------------------------------------------- a receipt holds without a network

const box = $('.try'), does = $('.do', box), again = $('.again', box), small = $('.small', box), before = does.innerHTML, about = small.textContent;
async function check() {
  const ms = await receipt.check(), alone = !navigator.onLine;
  does.textContent = alone ? 'No network. Still proven.' : `Proven in ${ms}\u00a0ms.`;
  does.classList.add('found');
  again.textContent = 'Check it again';
  small.textContent = `${about.split(',')[0]}. ${alone ? 'Nobody to ask.' : 'Nobody was asked.'}`;
  $('[role=status]', box).textContent = `${does.textContent} ${small.textContent}`;
}
again.addEventListener('click', check);
addEventListener('offline', check);
addEventListener('online', () => { does.innerHTML = before; does.classList.remove('found'); small.textContent = about; });

// ---------------------------------------------------------------- the lock of a vote

const amount = $('#amount'), wide = amount.nextElementSibling;
function sum(text) {
  amount.value = text;
  wide.textContent = text || '0';                          // gives the field its width
}
amount.addEventListener('input', () => {
  const end = amount.value.length - amount.selectionEnd;
  sum(group(amount.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 8)));
  const at = Math.max(0, amount.value.length - end);
  amount.setSelectionRange(at, at);
});
amount.addEventListener('blur', () => { if (!amount.value) sum('1'); });               // one NOID is the least
amount.addEventListener('keydown', e => { if (e.key === 'Enter') amount.blur(); });

// ---------------------------------------------------------------- when one can vote

const from = Date.UTC(2027, 0, 15), until = Date.UTC(2027, 0, 22), now = Date.now();
$('.when').textContent = now < from ? 'Voting opens on 15\u00a0January.' : now < until ? 'Voting is open until 21\u00a0January.' : 'Voting is over. Thank you.';

// ---------------------------------------------------------------- the sheet

for (const b of $$('[data-copy]')) b.addEventListener('click', async () => {
  const was = b.textContent;
  b.textContent = await navigator.clipboard?.writeText(b.dataset.copy).then(() => 'Copied', () => '') || 'Select it and copy it by hand';
  setTimeout(() => { b.textContent = was; }, 1600);
});

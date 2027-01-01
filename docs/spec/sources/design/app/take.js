// What the reader can take away: a proof that stays true, a page to print, a table for taxes, and everything at once
// in a file that only the password opens. Answers with a function that makes this part of the table.

import { live } from './chain.js';
import { field, h, Track } from './dom.js';
import { full, num } from './format.js';
import { certificate } from './paper.js';
import { save } from './save.js';
import { moment, pathOf, rates } from './server.js';
import { keep, store } from './store.js';
import { lockUp, unlock, waiting } from './vaultfile.js';

const day = height => moment(height).toISOString().slice(0, 10);
const cell = v => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;

export function take({ all, sum, chain, reload }) {
  const track = new Track('vault'), at = () => live.proven || live.said;

  const frozen = () => save(`origo-block-${at()}.json`, JSON.stringify({
    what: 'frozen proof', block: at(), date: day(at()), state_root: chain().root, header: chain().header, history_proof: `${chain().bytes} bytes`, genesis: chain().genesis, total: sum(all()),
    places: all().map(a => ({ name: a.note, address: a.address, amount: a.holds, slots: (a.contract ? [{ number: 0, amount: a.holds, since: a.since }] : a.slots).map(s => ({ number: s.number, amount: s.amount, since: s.since, path: pathOf(a.address, s) })) })),
  }, null, 2), 'application/json');
  const table = () => save(`origo-block-${at()}.csv`, [['address', 'note', 'amount_noid', 'since_block', 'since_date', 'price_usd', 'value_usd'], ...all().flatMap(a => (a.contract ? [{ amount: a.holds, since: a.since }] : a.slots).map(s => [a.address, a.note, s.amount, s.since, day(s.since), rates.USD, (s.amount * rates.USD).toFixed(2)]))].map(r => r.map(cell).join(',')).join('\n') + '\n', 'text/csv');
  const paper = () => save(`origo-block-${at()}.pdf`, certificate({ total: sum(all()), block: at(), date: full(at()), root: chain().root, header: chain().header, places: all() }), 'application/pdf');

  const password = (id, hint, more) => field(id, hint, { type: 'password', autocomplete: 'new-password', ...more });
  const say = (el, text) => { el.textContent = text; };

  const pack = () => {
    if (track.on && track.what === 'pack') return track.close();
    track.what = 'pack';
    const one = password('vault-password', 'A password, 10 letters or more'), two = password('vault-again', 'The same once more'), said = h('p', { role: 'status' });
    track.open(h('form.ask', { onsubmit: async e => {
      e.preventDefault();
      if (one.input.value.length < 10) return say(said, 'Make it 10 letters or longer.');
      if (one.input.value !== two.input.value) return say(said, 'The two are not the same.');
      say(said, 'Your device is locking it.');
      const { watch, contracts, receipts } = store;
      const kept = await save('my.noidvault', await lockUp({ watch, contracts, receipts }, one.input.value), 'application/octet-stream').catch(() => false);
      if (!kept) return say(said, 'It was not saved.');
      one.input.value = two.input.value = '';
      say(said, `${num(watch.length)} addresses, ${num(contracts.length)} contracts and ${num(receipts.length)} receipts are in the file. Nobody can open it without the password, and we cannot bring it back.`);
    } }, one, two, h('button.act', { type: 'submit', id: 'lock' }, 'Lock it and save'), said));
    one.input.focus();
  };

  const picker = h('input', { type: 'file', id: 'vault-file', hidden: true, onchange: () => { if (picker.files[0]) open(picker.files[0]); picker.value = ''; } });
  const open = file => {
    track.what = 'open';
    const one = password('open-password', `The password of ${file.name}`, { autocomplete: 'off' }), said = h('p', { role: 'status' });
    track.open(h('form.ask', { onsubmit: async e => {
      e.preventDefault();
      say(said, 'Your device is opening it.');
      const found = await unlock(await file.arrayBuffer(), one.input.value).catch(() => null);
      if (!found) return say(said, 'This password does not open it.');
      const more = found.watch.filter(w => !store.watch.some(x => x.address === w.address)), join = (a, b) => [...new Set([...a, ...b])];
      keep({ watch: [...store.watch, ...more], contracts: join(store.contracts, found.contracts), receipts: join(store.receipts, found.receipts) });
      await reload();
      say(said, more.length ? `${num(more.length)} addresses are back.` : 'Everything in it was here already.');
    } }, one, h('button.act', { type: 'submit', id: 'unlock' }, 'Open it'), said));
    one.input.focus();
  };
  if (waiting.file) { const f = waiting.file; waiting.file = null; queueMicrotask(() => { open(f); track.el.scrollIntoView({ block: 'center' }); }); }

  const row = (id, name, about, kind, run) => ({ id, name, run, cells: [[about, 'grey', 3], [kind, 'grey']] });
  return () => {
    const some = all().length > 0;
    return {
      before: h('div.tools', h('h2', some ? 'Take it with you' : 'Or bring it all back'), picker),
      rows: [
        some && row('frozen', 'Frozen proof', 'It stays provable after the nodes have thrown these blocks away. Any copy of Origo can check it.', '.json', frozen),
        some && row('paper', 'Certificate', 'One page to print: the number, where it lies, the roots and the block.', '.pdf', paper),
        some && row('table', 'Table for taxes', 'Every slot with its block, its day and the price of today.', '.csv', table),
        some && row('pack', 'Pack a vault file', 'Your addresses, notes, contracts and receipts under a password. There is no key in it.', '.noidvault', pack),
        row('open', 'Open a vault file', 'It brings all of that back on another computer or phone.', '.noidvault', () => picker.click()),
      ].filter(Boolean),
      after: track.el,
    };
  };
}

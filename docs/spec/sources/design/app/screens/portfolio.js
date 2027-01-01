// How much do I have? Every address the reader watches, and every contract that keeps something for them.

import { deep, live, ready } from '../chain.js';
import { depth, share, sure, words } from '../depth.js';
import { slot } from '../device.js';
import { act, choice, copy, field, h } from '../dom.js';
import { date, many, money, num, root, short, size, span, UNITS } from '../format.js';
import { contract, holdings, rates, state, tip } from '../server.js';
import { Sheet } from '../sheet.js';
import { keep, store } from '../store.js';
import { take } from '../take.js';

export async function portfolio() {
  const sheet = new Sheet({ tall: .28 });
  let own = [], locks = [], chain = await tip(live.said);

  const load = async () => {
    own = await Promise.all(store.watch.map(async w => ({ ...await holdings(w.address), note: w.note, id: 'a-' + w.address.slice(2, 12) })));
    locks = (await Promise.all(store.contracts.map(contract))).filter(Boolean).map(c => ({ ...c, note: c.title, id: 'c-' + c.id, contract: c.id }));
  };
  await load();
  const all = () => [...own, ...locks], sum = list => list.reduce((n, { holds }) => n + holds, 0), slots = list => list.reduce((n, a) => n + (a.contract ? 1 : a.slots.length), 0);
  const checked = () => all().filter(a => sheet.done.has(a.id));
  const inNoid = () => store.unit === 'NOID';
  const show = n => inNoid() ? num(n) : money(n, store.unit, rates);

  // ---------------------------------------------------------------- what the number says

  const units = choice('Show the amounts in', ['NOID', ...Object.keys(UNITS)], store.unit, unit => { keep({ unit }); sheet.paint(); });
  const how = depth();
  sheet.chosen = 'all';
  sheet.view = id => {
    if (!all().length) return { number: '0', mine: true, said: 'You watch\nno address yet.', saidInk: '', found: 'Add one below. It stays in this browser,\nand nobody learns about it.', foundInk: 'device' };
    const one = all().find(a => a.id === id), list = one ? [one] : all(), n = sum(list), ok = list.every(a => sheet.done.has(a.id));
    const who = one ? (one.contract ? `“${one.note}” keeps` : `“${one.note}” holds`) : `Your ${many(all().length, 'place')} hold`;
    const base = {
      label: `${show(n)} ${store.unit}`, number: show(n), proven: sure(ok), share: share(ok, one ? 0 : checked().reduce((s, a) => s + a.holds, 0) / (n || 1)),
      facts: [
        inNoid() ? ['Worth now', `${money(n, 'USD', rates)}\u00a0USD`, 'server'] : ['Of that is proven', `${num(n)}\u00a0NOID`],
        ['Show in', units], ['Check', how],
        one?.contract ? ['Opens', `block ${num(one.opens)}, ${date(one.opens)}`] : ['Slots', `${num(slots(list))}, ${ok ? 'all proven' : `${num(slots(list.filter(a => sheet.done.has(a.id))))} proven`}`, ok ? 'proven' : 'server'],
        ['Seen at', `block ${num(live.proven || live.said)}`, live.proven ? 'proven' : 'server'],
      ],
      proof: () => proof(list, ok),
    };
    if (!inNoid()) return { ...base, proven: false, share: 0, said: `The market says that is worth\nthis many ${UNITS[store.unit]}.`, saidInk: 'server', found: 'Your device proves amounts.\nNobody can prove a price.', foundInk: 'device' };
    return { ...base,
      said: ok ? `${who}\nthis much NOID.` : `The server says ${who.replace(/^Your/, 'your')}\nthis much NOID.`,
      found: words(ok, one?.contract ? 'the slot' : 'every slot'), foundInk: sure(ok) ? 'proven' : 'device' };
  };
  const proof = (list, ok) => ({
    sent: [
      ['Slots', `${num(slots(list))} with their paths, ${size(slots(list) * 560)}`, ok ? 'proven' : 'server'], ['State root', root(chain.root), ok ? 'proven' : 'server'],
      ...(store.full ? [['The whole state', `${num(state.slots)} slots, ${size(state.bytes)}`, live.whole === 1 ? 'proven' : 'server']] : []), ['Prices', `1 NOID is ${rates.USD}\u00a0USD, says SafeTrade`, 'server'],
    ],
    checked: [
      ['Paths', ok ? `all ${num(slots(list))} end at the root ${root(chain.root)}` : 'not all of them yet', ok ? 'proven' : 'device'], ['State root', `belongs to block ${num(live.proven || live.said)}, checked from block 0`, live.proven ? 'proven' : 'device'],
      ['Nothing hidden', !store.full ? 'turn on the full check to know' : deep() ? 'reading' : 'the state holds no other slot of yours', store.full && !deep() ? 'proven' : 'device'], ['Time', `${num(slots(list) * 3.6)}\u00a0ms`, 'device'],
    ],
  });

  // ---------------------------------------------------------------- the rows

  const row = a => ({
    id: a.id, name: () => a.note, number: () => show(a.holds), price: () => !inNoid(),
    cells: () => [
      a.link ??= copy(short(a.address), a.address, { class: 'act address', title: 'Copy the address' }),
      a.contract ? `opens in ${many(a.opens - live.said, 'block')}` : many(a.slots.length, 'slot') + extras(a),
      [more(a), ''],
    ],
  });
  const extras = a => { const t = a.tokens.length + a.things.length; return t ? `, ${many(t, 'other\u00a0thing')}` : ''; };
  const more = a => {
    const chosen = sheet.chosen === a.id;
    a.closed ??= a.contract ? `about ${span(a.opens - live.said)}` : `last moved ${date(Math.max(...a.slots.map(s => s.since), 0))}`;
    if (!chosen) return a.closed;
    return a.tools ??= h('span.tools-in', h('a.act', { href: a.contract ? '#contract-' + a.contract : '#address-' + a.address, id: 'open-' + a.id }, 'Open'), !a.contract && act('Rename', () => rename(a), { id: 'name-' + a.id }), act('Remove', () => remove(a), { id: 'drop-' + a.id }));
  };

  const rename = a => {
    const f = field('new-name', 'A name for this address', { value: a.note, maxlength: 24 }), done = () => { const note = f.input.value.trim(); sheet.extra.close(); if (!note) return; keep({ watch: store.watch.map(w => w.address === a.address ? { ...w, note } : w) }); refresh(); };
    sheet.extra.open(h('form.ask', { onsubmit: e => { e.preventDefault(); done(); } }, f, h('button.act', { type: 'submit', id: 'name-done' }, 'Keep the name')));
    f.input.focus();
    f.input.select();
  };
  const remove = a => { keep(a.contract ? { contracts: store.contracts.filter(c => c !== a.contract) } : { watch: store.watch.filter(w => w.address !== a.address) }); sheet.chosen = 'all'; refresh(); };
  const add = async e => {
    e.preventDefault();
    const [address, ...words] = fresh.input.value.trim().split(/[\s,]+/);
    const wrong = !/^o1[a-z0-9]{54}$/.test(address) ? 'An address begins with o1 and has 56 letters.' : store.watch.some(w => w.address === address) ? 'You already watch this one.' : '';
    said.textContent = wrong;
    if (wrong) return;
    keep({ watch: [...store.watch, { note: words.join(' ') || short(address, 6, 4), address }] });
    fresh.input.value = '';
    await refresh();
  };
  const fresh = field('new-address', 'Add an address, and a name for it if you like', {}, 'Another address and a name'), said = h('p', { role: 'status' });

  const away = take({ all, sum, chain: () => chain, reload: () => refresh() });
  const draw = () => sheet.list([
    { before: h('div.tools', h('h2', 'Places'), sheet.shows ??= act('Show the proof', () => sheet.prove(!sheet.proof.on), { id: 'show' })),
      rows: all().length > 0 && [{ id: 'all', name: 'All together', number: () => show(sum(all())), price: () => !inNoid(), ink: () => all().every(a => sheet.done.has(a.id)) ? 'proven' : 'server', cells: () => [[many(own.length, 'address', 'addresses') + ', ' + many(locks.length, 'contract'), ''], many(slots(all()), 'slot'), ['', '']] }, ...own.map(row), ...locks.map(row)],
      after: h('form.add', { onsubmit: add }, fresh, h('button.act', { type: 'submit', id: 'add' }, 'Watch it'), said) },
    away(),
  ]);

  // ---------------------------------------------------------------- the check

  const check = () => sheet.go(all().map(a => a.id), slot);
  const refresh = async () => { await load(); draw(); await ready; await check(); };
  sheet.check = check;
  sheet.on = async what => { if (what === 'said') { chain = await tip(live.said); sheet.paint(); } };
  draw();
  return sheet;
}

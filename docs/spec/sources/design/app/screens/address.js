// Before you send: whose address is it, what lies there, and is there a trap?

import { live } from '../chain.js';
import { depth, share, sure, words } from '../depth.js';
import { slot } from '../device.js';
import { act, copy, h } from '../dom.js';
import { date, full, many, money, num, root, short, size, span } from '../format.js';
import { offline } from '../offline.js';
import { save } from '../save.js';
import { remember } from '../search.js';
import { addressOf, deposits, hashOf, holdings, rates, resolve, tip, TIP } from '../server.js';
import { Sheet } from '../sheet.js';
import { keep, store } from '../store.js';

const issuer = t => addressOf('issuer ' + (t.issuer ?? t.name));

export async function address(where) {
  const sheet = new Sheet({ tall: .28 }), a = await holdings(where), n = a.slots.length, names = [...new Set(a.names.map(x => x.name))];
  let chain = await tip(live.said);
  const watched = () => store.watch.find(w => w.address === where), deposit = a.exchange === 'deposit';
  remember(watched()?.note ?? names[0] ?? short(where), '#address-' + where);

  // ---------------------------------------------------------------- what the number says

  const slots = a.slots.map((s, i) => ({ ...s, id: 's' + i })), since = slots.map(s => s.since), all = () => n ? slots.every(s => sheet.done.has(s.id)) : store.full && live.whole === 1;
  const how = depth(), ink = () => all() ? 'proven' : 'server';
  sheet.chosen = 'all';
  sheet.view = id => {
    const one = slots.find(s => s.id === id), ok = one ? sheet.done.has(id) : all(), amount = one?.amount ?? a.holds, part = one ? 0 : slots.filter(s => sheet.done.has(s.id)).reduce((sum, s) => sum + s.amount, 0) / (a.holds || 1);
    return {
      label: `${num(amount)} NOID`, number: num(amount), proven: one ? ok : sure(ok), share: one ? 0 : share(ok, part),
      said: one ? (ok ? 'This slot holds\nthis much NOID.' : 'The server says this slot\nholds this much NOID.') : deposit ? 'SafeTrade takes deposits here.\nSend nothing but NOID.'
        : ok ? n ? 'This address holds\nthis much NOID.' : 'This address is empty.\nRead it twice before you send.' : n ? 'The server says this address\nholds this much NOID.' : 'The server says\nthis address is empty.',
      saidInk: deposit && !one || !ok ? 'server' : 'proven',
      found: one ? (ok ? 'Your device followed its path\nto the state root, 17 steps.' : 'Your device is following\nits path to the state root.') : !n && !store.full ? 'Your device cannot prove it\nwithout the whole state.' : !n ? words(true, '') : words(ok, n === 1 ? 'the slot' : n === 2 ? 'both slots' : `all ${num(n)} slots`),
      foundInk: (one ? ok : ok && sure(ok)) ? 'proven' : 'device',
      facts: [
        ['Worth now', `${money(amount, 'USD', rates)}\u00a0USD`, 'server'], ['First seen', n ? `${date(Math.min(...since))}, block ${num(Math.min(...since))}` : 'never', ink()],
        ['Last moved', n ? `${date(Math.max(...since))}, block ${num(Math.max(...since))}` : 'never', ink()], ['Slots', n ? `${num(n)}, ${all() ? 'all proven' : 'not proven yet'}` : 'none', ink()], ['Check', how],
      ],
      proof: () => ({
        sent: [['Slots', one ? `number ${num(one.number)}` : num(n), ok ? 'proven' : 'server'], ['Their paths', size((one ? 1 : n) * 560), ok ? 'proven' : 'server'], ['State root', root(chain.root), ok ? 'proven' : 'server'], ['Name', a.names.map(x => `${x.name}, says ${x.service}`).join('; ') || 'none', 'server']],
        checked: [
          ['Paths', ok ? `17 steps each, all end at ${root(chain.root)}` : 'not all of them yet', ok ? 'proven' : 'device'], ['State root', `belongs to block ${num(live.proven || live.said)}, checked from block 0`, live.proven ? 'proven' : 'device'],
          ['Nothing hidden', !store.full ? 'turn on the full check to know' : live.whole < 1 ? 'reading' : 'no other slot belongs here', store.full && live.whole === 1 ? 'proven' : 'device'], ['Time', `${num((one ? 1 : n) * 3.6)}\u00a0ms`, 'device'],
        ],
      }),
    };
  };

  // ---------------------------------------------------------------- what to do with it

  const watch = act('', () => {
    keep({ watch: watched() ? store.watch.filter(w => w.address !== where) : [...store.watch, { note: names[0] ?? short(where, 6, 4), address: where }] });
    label();
  }, { id: 'watch' });
  const label = () => { watch.textContent = watched() ? 'Stop watching it' : 'Watch it'; };
  label();
  const page = act('Save as a page', async () => save(`address-${where.slice(2, 10)}.html`, await offline({
    kind: 'balance', amount: a.holds, hash: hashOf(`balance ${where} ${live.proven}`), facts: [['Address', where], ['Slots', num(n)], ['Block', `${num(live.proven)}, ${full(live.proven)}`], ['State root', short(chain.root, 14, 10)]],
  }), 'text/html'), { id: 'page' });
  sheet.shows = act('Show the proof', () => sheet.prove(!sheet.proof.on), { id: 'show' });

  // The three questions before a transfer. Who it is, nobody can prove. What it is, the state says.
  const rival = (await Promise.all(names.filter(x => x[0] === '@').map(async x => (await resolve(x)).find(f => f.address !== where) && x))).find(Boolean);
  const ask = (id, name, text, source, whose) => ({ id, still: true, name, voice: 'grey', ink: whose, cells: [[text, 'may', 3], [source, 'grey']] });
  const questions = [
    rival ? ask('who', 'Who is it?', `${a.names[0].service} calls it ${rival}. Another service gives this name to somebody else.`, h('a.act', { href: '#name-' + rival.slice(1), id: 'rival' }, 'Compare them'), 'server')
      : ask('who', 'Who is it?', names.length ? `${a.names.map(x => x.service).join(' and ')} ${a.names.length > 1 ? 'both call' : 'calls'} it ${names[0]}. Nothing can prove a name.` : 'No service has a name for it.', names.length ? 'says a service' : '', names.length ? 'server' : 'grey'),
    ask('exchange', 'Is it an exchange?', deposit ? 'Yes, SafeTrade takes deposits here. Tokens and NFTs would be lost, and a vote would count for nobody.' : a.exchange ? 'Yes, the hot wallet of SafeTrade. It pays out from here and takes no deposits.' : `It is not among the ${num(deposits.length + 1)} addresses of SafeTrade that we know.`, 'our own list', 'server'),
    ask('contract', 'Is it a contract?', 'No. Whoever has its key can spend at any time.', 'the state', () => ink()),
  ];

  sheet.list([
    { before: h('div.tools', h('h2.whole', { 'data-ink': 'proven' }, where), copy('Copy it', where, { id: 'copy' }), watch, n > 0 && page, sheet.shows), rows: questions },
    n && { before: h('div.tools', h('h2', 'What lies here')),
      rows: [
        { id: 'all', name: 'Everything', number: num(a.holds), ink, cells: [[many(n, 'slot'), ''], ['', ''], ['', '']] },
        ...slots.map(s => ({ id: s.id, name: `Slot ${num(s.number)}`, number: num(s.amount), cells: [`since block ${num(s.since)}`, date(s.since), [`${span(TIP - s.since)} ago`, '']] })),
      ] },
    (a.tokens.length || a.things.length) && { before: h('div.tools', h('h2', 'Tokens and objects')), head: ['', 'Issued by', 'Good to know', '', ''],
      rows: [
        ...a.tokens.map((t, i) => ({ id: 't' + i, still: true, name: t.name, number: num(t.amount), ink, cells: [copy(short(issuer(t)), issuer(t), { class: 'act address' }), [t.clone ? 'Another token had this name before. Look who issued it.' : 'The first token with this name.', t.clone ? 'server' : 'grey', 2]] })),
        ...a.things.map((t, i) => ({ id: 'o' + i, still: true, name: t.name, ink, cells: [copy(short(issuer(t)), issuer(t), { class: 'act address' }), ['One of a kind. Its picture comes from a server.', 'grey', 2], `number ${num(t.number)}`] })),
      ] },
  ].filter(Boolean));
  sheet.check = () => sheet.go(slots.map(s => s.id), slot);
  sheet.on = async what => { if (what === 'said') { chain = await tip(live.said); sheet.paint(); } };
  return sheet;
}

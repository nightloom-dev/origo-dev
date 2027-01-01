// Public money: what the funds keep locked, what lies on the exchange, who finds the blocks, and whether the votes are real.

import { live, ready } from '../chain.js';
import { lock, slot, vote } from '../device.js';
import { act, choice, copy, h } from '../dom.js';
import { date, many, noid, num, root, short, span } from '../format.js';
import { shares } from '../cut.js';
import { Small } from '../num.js';
import { exchange, funds, pools, SUPPLY, tip, VOTE_ENDS, votes } from '../server.js';
import { Sheet } from '../sheet.js';

const TABS = [{ value: 'funds', label: 'Funds' }, { value: 'exchange', label: 'Exchange' }, { value: 'pools', label: 'Pools' }, { value: 'votes', label: 'Votes' }];
const sum = (list, key = 'holds') => list.reduce((n, x) => n + x[key], 0);
const percent = (part, all, digits = 1) => `${(100 * part / all).toFixed(digits)}%`;

export async function vaults(arg) {
  const sheet = new Sheet({ tall: .28 }), tabs = choice('What to look at', TABS, 'funds', tab => { location.hash = tab === 'funds' ? '#vaults' : '#vaults-' + tab; });
  const [money, shop, miners, board] = await Promise.all([funds(), exchange(), pools(), votes()]);
  let chain = await tip(live.said);
  const wallets = new Map(), addr = a => { if (!wallets.has(a)) wallets.set(a, copy(short(a), a, { class: 'act address', title: 'Copy the address' })); return wallets.get(a); };
  const done = id => sheet.done.has(id), ink = ok => ok ? 'proven' : 'server', seen = () => ['Seen at', `block ${num(live.proven || live.said)}`, ink(live.proven)];
  const paths = (n, ok) => ({
    sent: [['Slots', `${num(n)} with their paths`, ink(ok)], ['State root', root(chain.root), ink(ok)], ['Whose they are', 'names from Noidium and from our list', 'server']],
    checked: [['Paths', ok ? `all end at the root ${root(chain.root)}` : 'not all of them yet', ok ? 'proven' : 'device'], ['State root', `belongs to block ${num(live.proven || live.said)}, checked from block 0`, ok ? 'proven' : 'device'], ['Whose they are', 'nothing in the chain proves a name', 'device'], ['Time', `${num(n * 3.6)}\u00a0ms`, 'device']],
  });
  sheet.shows = act('Show the proof', () => sheet.prove(!sheet.proof.on), { id: 'show' });
  const line = () => h('div.tools', h('h2', tabs), sheet.shows);

  // ---------------------------------------------------------------- funds

  const kept = [...money.locks.map(l => ({ ...l, key: l.id, locked: true })), ...money.wallets.map((w, i) => ({ ...w, key: 'w' + i }))];
  const open = {
    funds: {
      ids: () => kept.map(k => k.key), first: 'both',
      view(id) {
        const one = kept.find(k => k.key === id), list = one ? [one] : money.locks.map(l => kept.find(k => k.key === l.id)), ok = list.every(k => done(k.key)), n = sum(list), opens = list[0].opens;
        return {
          label: noid(n), number: num(n), proven: ok, share: one ? 0 : sum(list.filter(k => done(k.key))) / n,
          said: one && !one.locked ? (ok ? `${one.title}\nholds this much NOID.` : `The server says ${one.title}\nholds this much NOID.`) : ok ? `${one ? one.title : 'Two funds'}\n${one ? 'keeps' : 'keep'} this much NOID locked.` : `The server says ${one ? 'this lock keeps' : 'two funds keep'}\nthis much NOID locked.`,
          found: !ok ? 'Your device is looking\nfor it in the chain.' : one && !one.locked ? 'Your device checked every slot.\nThe fund can spend it.' : `Your device found ${one ? 'it' : 'both locks'}.\nNobody can take ${one ? 'it' : 'them'} yet.`,
          facts: one && !one.locked ? [['Belongs to', one.title.replace(' wallet', '') + ', says Noidium', 'server'], ['Slots', num(one.slots), ink(ok)], ['Free to move', 'at any time', ink(ok)], ['Of all NOID', percent(n, SUPPLY, 2), 'device'], seen()]
            : [['Opens at', `block ${num(opens)}`, ink(ok)], ['That is about', date(opens), ink(ok)], ['Still to go', many(opens - live.said, 'block') + ', ' + span(opens - live.said), ink(ok)], ['Moved since the lock', ok ? 'Never' : '', ink(ok)], seen()],
          proof: () => paths(one?.slots ?? list.length, ok),
        };
      },
      rows: () => [{ before: line(), head: ['Kept by', 'Address', '', '', 'NOID'], rows: [
        { id: 'both', name: 'Both locks', number: num(sum(money.locks)), ink: () => ink(money.locks.every(l => done(l.id))), cells: () => [['', ''], `opens in ${many(490000 - live.said, 'block')}`, ['', '']] },
        ...kept.map(k => ({ id: k.key, name: k.title, number: num(k.holds), cells: () => [addr(k.address), k.locked ? `opens in ${many(k.opens - live.said, 'block')}` : 'free to move', [k.locked ? k.way ??= h('a.act', { href: '#contract-' + k.id, id: 'terms-' + k.id }, 'Read its terms') : k.way ??= h('a.act', { href: '#address-' + k.address, id: 'look-' + k.key }, 'Look inside'), '']] })),
      ] }],
    },

    // ---------------------------------------------------------------- the exchange: every deposit address, one by one

    exchange: {
      ids: () => ['hot', ...shop.deposits.map((_, i) => 'd' + i)], first: 'all',
      view(id) {
        const cash = sum(shop.deposits), total = shop.hot.holds + cash, one = id === 'hot' ? shop.hot : id?.[0] === 'd' && shop.deposits[+id.slice(1)], n = one ? one.holds : total;
        const ok = one ? done(id) : this.ids().every(done), found = this.ids().filter(done).length;
        return {
          label: noid(n), number: num(n), proven: ok, share: one ? 0 : ((done('hot') ? shop.hot.holds : 0) + sum(shop.deposits.filter((_, i) => done('d' + i)))) / total,
          said: one ? (id === 'hot' ? 'The hot wallet of SafeTrade\nholds this much NOID.' : `Deposit address ${+id.slice(1) + 1}\nholds this much NOID.`) : 'SafeTrade keeps\nthis much NOID for its customers.', saidInk: ink(ok),
          found: ok ? `Your device checked ${one ? 'it' : `all ${num(found)}`}.\nThat is ${percent(n, SUPPLY, one ? 2 : 1)} of all NOID.` : `Your device is checking\n${one ? 'this address' : `all ${num(this.ids().length)} addresses`}.`,
          facts: [['Hot wallet', noid(shop.hot.holds), ink(done('hot'))], ['On deposit addresses', noid(cash), ink(shop.deposits.every((_, i) => done('d' + i)))], ['Addresses checked', `${num(found)} of ${num(this.ids().length)}`, 'device'], ['Whose they are', 'our list says so', 'server'], seen()],
          proof: () => paths(one ? 1 : 38 + shop.deposits.length, ok),
        };
      },
      rows: () => [
        { before: line(), rows: [
          { id: 'all', name: 'The whole exchange', number: num(shop.hot.holds + sum(shop.deposits)), ink: () => ink(this_.ids().every(done)), cells: [[`${num(shop.deposits.length + 1)} addresses`, ''], ['', ''], ['', '']] },
          { id: 'hot', name: 'Hot wallet', number: num(shop.hot.holds), cells: [addr(shop.hot.address), many(shop.hot.slots, 'slot'), ['It pays out from here.', '']] },
        ] },
        { before: h('div.tools', h('h2', `${num(shop.deposits.length)} addresses it takes deposits on`), !every && act(`Show all ${num(shop.deposits.length)}`, () => { every = true; sheet.list(this_.rows()); }, { id: 'every' })), head: ['Deposit', 'Address', ['Since', 'since'], ['Of all deposits', 'share'], 'NOID'],
          rows: shop.deposits.slice(0, every ? undefined : 20).map((d, i) => ({ id: 'd' + i, name: String(i + 1), number: num(d.holds), cells: [addr(d.address), `block ${num(d.since)}`, percent(d.holds, sum(shop.deposits))] })) },
      ],
    },

    // ---------------------------------------------------------------- pools: every number is as wide as its share

    pools: {
      ids: () => miners.map(m => m.name), first: 'all',
      view(id) {
        const one = miners.find(m => m.name === id), ok = this.ids().every(done), top = miners.slice(0, 3), gap = .018, room = 1 - gap * (miners.length - 1);
        return {
          label: one ? `${one.blocks} blocks` : miners.map(m => `${m.name} ${percent(m.blocks, 1000, 0)}`).join(', '), number: one ? num(one.blocks) : shares(miners.map(m => ({ text: String(Math.round(m.blocks / 10)), share: m.blocks })), gap), proven: ok, share: this.ids().filter(done).length / miners.length,
          said: one ? `${one.name} found this many\nof the last 1 000 blocks.` : `Three pools found ${Math.round(sum(top, 'blocks') / 10)}%\nof the last 1 000 blocks.`,
          found: ok ? 'Your device counted\nthe headers itself.' : 'Your device is counting\nthe headers.',
          widths: one ? null : miners.map((m, i) => room * m.blocks / 1000 + (i < miners.length - 1 ? gap : 0)),
          facts: one ? [['Share', percent(one.blocks, 1000), ink(ok)], ['Counted', '1 000 headers', 'device'], ['The name', 'says Noidium', 'server'], ['Holds', one.holds ? noid(one.holds) : 'not one owner', one.holds ? ink(ok) : ''], seen()] : miners.map(m => [m.name, percent(m.blocks, 1000), ink(ok)]),
          proof: () => ({ sent: [['Headers', '1 000, 96 KB', ink(ok)], ['Names of the pools', 'from Noidium', 'server']], checked: [['Headers', 'each one names the one before it', ok ? 'proven' : 'device'], ['Finders', ok ? 'counted by the address in every header' : 'counting', ok ? 'proven' : 'device'], ['Names', 'nothing in the chain proves a name', 'device'], ['Time', '18\u00a0ms', 'device']] }),
        };
      },
      rows: () => [{ before: line(), head: ['Pool', 'Address', ['Share', 'share'], ['Holds', 'holds'], 'Blocks of 1 000'], rows: [
        { id: 'all', name: 'Everybody', number: '1 000', ink: () => ink(this_.ids().every(done)), stays: true, cells: [['', ''], '100%', ['', '']] },
        ...miners.map(m => ({ id: m.name, name: m.name, number: num(m.blocks), cells: [m.address ? addr(m.address) : [`${m.miners} miners`, ''], percent(m.blocks, 1000), m.holds ? noid(m.holds) : ['', '']] })),
      ] }],
    },

    // ---------------------------------------------------------------- votes: what the site claims, and what is really locked

    votes: {
      ids: () => board.map(v => v.name), first: 'all',
      view(id) {
        const one = board.find(v => v.name === id), list = one ? [one] : board, over = list.every(v => done(v.name)), claimed = sum(list, 'claimed'), proven = sum(list, 'proven'), same = claimed === proven, ok = over && same;
        return {
          label: noid(claimed), number: num(claimed), truth: over && !same ? num(proven) : undefined, proven: ok, share: one ? 0 : sum(list.filter(v => done(v.name)), 'proven') / claimed,
          said: ok ? `${one ? one.name : 'All projects'} got\nthis many votes, one per NOID.` : one ? `The site says ${one.name} got\n${num(claimed)} votes.` : `The hackathon site counts\n${num(claimed)} votes.`, saidInk: ink(ok),
          found: !over ? `Your device is looking up\nevery single lock.` : same ? `Your device found every lock.\nThe NOID are really there.` : `Your device could prove\nonly ${num(proven)}.`, foundInk: over ? 'proven' : 'device',
          note: over && !same ? `One lock of ${num(claimed - proven)} NOID is not in the chain. It may still be on its way.` : '\u00a0', noteInk: '',
          facts: [['The site says', num(claimed), ok ? 'proven' : 'server'], ['Your device proved', num(sum(list.filter(v => done(v.name)), 'proven')), 'proven'], ['Locks looked up', `${num(sum(list.filter(v => done(v.name)), 'locks'))} of ${num(sum(list, 'locks'))}`, 'device'], ['The vote ends', `block ${num(VOTE_ENDS)}, ${date(VOTE_ENDS)}`, ink(live.proven)], seen()],
          proof: () => ({
            sent: [['Votes', `${num(claimed)}, says the site`, ink(ok)], ['Locks', num(sum(list, 'locks')), ink(ok)]],
            checked: [['Address of a lock', 'made here out of owner, project and block', over ? 'proven' : 'device'], ['Found in the chain', `${num(sum(list, 'locks') - sum(list, 'missing'))} of ${num(sum(list, 'locks'))} locks`, over ? 'proven' : 'device'], ['Missing', over ? (same ? 'none' : `one of ${num(claimed - proven)} NOID`) : '', 'device'], ['Asked the site', 'only for the list', 'device']],
          }),
        };
      },
      rows: () => [{ before: line(), head: ['Project', 'Locks', 'Checked', ['The site says', 'the site says'], 'Your device proved'], rows: [
        { id: 'all', name: 'All projects', number: () => num(sum(board.filter(v => done(v.name)), 'proven')), ink: 'proven', stays: true, cells: () => [many(sum(board, 'locks'), 'lock'), [`${board.filter(v => done(v.name)).length} of ${board.length} projects`, 'grey'], [claim('all', sum(board, 'claimed')), 'server']] },
        ...board.map(v => ({ id: v.name, name: v.name, stays: v.claimed !== v.proven, number: () => done(v.name) ? num(v.proven) : '', ink: () => done(v.name) ? 'proven' : 'server',
          cells: () => [many(v.locks, 'lock'), [done(v.name) ? v.claimed === v.proven ? 'every lock is there' : 'one lock is missing' : '', 'grey'], [claim(v.name, v.claimed), done(v.name) && v.claimed === v.proven ? 'proven' : 'server']] })),
      ] }, { before: h('div.tools', h('h2', 'Did you vote yourself?')), rows: [
        { id: 'mine', name: 'Open your recovery file', run: () => document.querySelector('#any-file').click(), cells: [['This page finds your lock, counts the blocks with you, and says how to get the NOID back if the hackathon site is gone.', 'grey', 4]] },
        { id: 'example', name: 'See an example', href: '#contract-voting', cells: [['A lock of 138 000 NOID for Paper Boat.', 'grey', 4]] },
      ] }],
    },
  };
  const claims = new Map(), claim = (id, n) => { if (!claims.has(id)) claims.set(id, h('span.claim', new Small(num(n)).el, h('span.sr', num(n)))); return claims.get(id); };
  let this_ = open.funds, every = false;                   // every: all the addresses of the exchange are in the table

  // Another tab is not another screen: the same number goes on, only the table is another one.
  const turn = tab => {
    const next = open[tab] ?? open.funds;
    if (next === this_ && sheet.rows.size) return true;
    this_ = next;
    tabs.set(Object.keys(open).find(k => open[k] === next));
    sheet.chosen = next.first;
    sheet.view = id => next.view(id);
    sheet.extra.close();
    sheet.list(next.rows());
    ready.then(check);
    return true;
  };
  const check = async () => {
    const now = this_, how = { funds: lock, exchange: null, pools: slot, votes: id => vote(board.find(v => v.name === id)) }[Object.keys(open).find(k => open[k] === now)];
    if (now === open.exchange) return rush(now);
    for (const id of now.ids()) { if (now !== this_ || sheet.gone) return; if (done(id)) continue; await how(id); if (sheet.gone) return; sheet.done.add(id); if (now === this_) sheet.paint(); }
  };
  const rush = async now => {                              // 141 addresses: several of them at a time
    const left = now.ids().filter(id => !done(id));
    for (let i = 0; i < left.length; i += 6) { await slot(); if (now !== this_ || sheet.gone) return; left.slice(i, i + 6).forEach(id => sheet.done.add(id)); sheet.paint(); }
  };
  sheet.turn = turn;
  sheet.on = async what => { if (what === 'said') { chain = await tip(live.said); sheet.paint(); } };
  turn(arg);
  return sheet;
}

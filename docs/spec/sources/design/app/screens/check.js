// Is this the real chain, and is this its last block? The first screen answers before anybody asks.

import { live, ready, watch } from '../chain.js';
import { device, lock, STAGES } from '../device.js';
import { act, h } from '../dom.js';
import { num, root, size, took } from '../format.js';
import { join } from '../mark.js';
import { calm, LEAVE, mix, pause, play, STAGE } from '../motion.js';
import { exchange, funds, lies, receipts, tip } from '../server.js';
import { Sheet } from '../sheet.js';
import { openCard } from '../card.js';

let first = true;                                          // the plate crosses the whole screen once in a visit

export async function check(_, quiet) {
  const sheet = new Sheet({ tall: .33 }), [chain, { locks }, { hot, deposits }] = await Promise.all([tip(live.said), funds(), exchange()]);
  let plate = first && !quiet && !live.proven && !calm(), known = chain;
  first = false;

  sheet.view = () => {
    const done = !plate && live.proven > 0, proven = done && live.proven === live.said, c = known;
    const values = [root(c.root), root(c.header), `${c.work} in total`, `${size(c.bytes)}, ${took(live.took[3] ?? 0)}`, root(c.genesis)];
    return {
      label: num(live.said), number: num(live.said), proven, keep: true,
      said: done ? 'This is the latest block.\nNo server was trusted for it.' : 'The server says\nthis is the latest block.', saidInk: done ? 'proven' : 'server',
      found: done ? `Your device checked it in ${took(live.ms)},\nstarting from block 0.` : 'Your device is checking it,\nstarting from block 0.', foundInk: done ? 'proven' : 'device',
      facts: STAGES.map((name, i) => [name, done ? values[i] : '', 'proven', !done && i === live.stage - 1 ? 'device' : '']),
      proof: done && (() => ({
        sent: [['Proof of the history', size(c.bytes)], ['Last headers', '42, from block ' + num(live.said - 41)], ['State root', root(c.root)], ['Block 0', 'not asked, it is built in', 'grey']],
        checked: [
          ['History proof', `holds from block 0 to ${num(live.said - 41)}`], ['Headers', 'each one names the one before it'], ['Work', `${c.work}, the heaviest chain of those offered`],
          ['State root', `${root(c.root)}, the root of block ${num(live.proven)}`], ['Time', `${took(live.ms)} on this ${device()}`, 'device'], ['Trusted servers', '0', 'device'],
        ],
      })),
    };
  };
  sheet.on = async what => { if (what === 'said') { known = await tip(live.said); sheet.paint(); } };

  // ---------------------------------------------------------------- four quick starts

  sheet.shows = act('Show the proof', () => sheet.prove(!sheet.proof.on), { id: 'show' });
  const card = act('Make a card for X', () => openCard(sheet.extra, {
    number: num(live.proven), title: 'Parano1d is verified\nfrom block 0 to block', left: `The server sent\n${size(chain.bytes)} of proof`, right: `My ${device()}\nchecked it in ${took(live.ms)}`, foot: '0 trusted servers',
    post: `My ${device()} checked Parano1d from block 0 to block ${num(live.proven)} in ${(live.ms / 1000).toFixed(1)} seconds. 0 trusted servers. $NOID #beyondquantum`,
  }), { id: 'card' });
  const sum = list => list.reduce((all, { holds }) => all + holds, 0);
  sheet.list([{
    before: h('div.tools', h('h2', 'No address at hand? Start with one of these.'), card, sheet.shows),
    rows: [
      { id: 'funds', href: '#vaults', name: 'Two fund locks', cells: [['Nobody can take them before block 490 000, which is due on 16 January.', '', 3]], number: num(sum(locks)) },
      { id: 'exchange', href: '#vaults-exchange', name: 'The coins of SafeTrade', cells: [['Its hot wallet and the 140 addresses it takes deposits on.', '', 3]], number: num(hot.holds + sum(deposits)) },
      { id: 'receipt', href: '#receipts-ada', name: 'An old receipt', cells: [['The nodes threw its block away in September. The receipt still holds.', '', 3]], number: num(receipts[0].amount) },
      { id: 'lie', href: '#lab', name: 'Lie to your device', cells: [['Five ways to cheat an ordinary client, and what happens here.', '', 3]], number: num(lies[0].said) },
    ],
  }]);
  sheet.check = () => sheet.go(['funds', 'exchange', 'receipt'], lock);

  if (plate) sheet.opened = () => cross(sheet, () => { plate = false; sheet.paint(); });
  return sheet;
}

// The plate comes from the right, one column for every finished stage. On it the same page is printed for the second
// time: white words, and the number black, because there both inks have met. When the check is over the plate leaves.
async function cross(sheet, finish) {
  sheet.poster = 1;
  sheet.fit();
  const W = document.documentElement.clientWidth, plate = h('div.plate', { 'aria-hidden': 'true' }, document.querySelector('header').cloneNode(true), sheet.el.cloneNode(true));
  let x = W, gone = false;
  const at = to => { x = to; plate.style.clipPath = `inset(0 0 0 ${x.toFixed(1)}px)`; };
  const slide = () => { const from = x, to = W * live.stage / 5; return play(plate, 280, t => at(mix(from, to, STAGE(t)))); };
  plate.inert = true;
  at(W);
  document.body.append(plate);

  const away = () => {                                     // the reader does not want to wait: everything is there at once
    if (gone) return;
    gone = true;
    off();
    removeEventListener('wheel', away);
    removeEventListener('keydown', away);
    play(plate, 0, () => {});
    plate.remove();
    sheet.poster = 0;
    finish();
    sheet.fit();
    ready.then(() => join());
  };
  const off = watch(what => { if (what === 'stage' && live.stage) slide(); });
  sheet.left = away;
  addEventListener('wheel', away, { passive: true });
  addEventListener('keydown', away);

  await ready;
  if (gone) return;
  await slide();
  if (gone) return;
  finish();                                                // under the plate the page is already black
  await pause(90);
  await play(plate, 560, t => { plate.style.clipPath = `inset(0 ${(W * LEAVE(t)).toFixed(1)}px 0 0)`; });
  if (gone) return;
  gone = true;
  off();
  removeEventListener('wheel', away);
  removeEventListener('keydown', away);
  plate.remove();
  sheet.left = null;
  join();
  await play(sheet, 480, t => { sheet.poster = 1 - STAGE(t); sheet.fit(); });
  sheet.poster = 0;
  sheet.fit();
}

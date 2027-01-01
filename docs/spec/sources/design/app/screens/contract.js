// When does it open, who gets it, and can anybody else take it? The 699 bytes of a contract in plain words.

import { live } from '../chain.js';
import { lock } from '../device.js';
import { act, copy, h } from '../dom.js';
import { date, noid, num, root, short, span, when } from '../format.js';
import { save } from '../save.js';
import { contract as load, tip } from '../server.js';
import { remember } from '../search.js';
import { Sheet } from '../sheet.js';
import { keep, store } from '../store.js';

export async function contract(id) {
  const c = await load(id), sheet = new Sheet({ tall: .28 });
  if (!c) return null;
  let chain = await tip(live.said);
  remember(c.title, '#contract-' + c.id);
  const left = () => Math.max(0, c.opens - live.said), ok = () => sheet.done.has('terms'), ink = () => ok() ? 'proven' : 'server', mine = () => store.contracts.includes(c.id);

  const link = copy(short(c.address), c.address, { class: 'act address', id: 'copy-address' }), whole = () => { link.dataset.ink = ink(); return link; };
  sheet.view = () => ({
    label: `${num(left())} blocks`, number: num(left()), proven: ok(), keep: true,
    said: left() ? (ok() ? `“${c.title}” opens\nin this many blocks.` : `This lock opens in this many\nblocks, says the server.`) : `“${c.title}” is open.\nThe NOID can go home.`,
    found: ok() ? 'Your device read the terms.\nNobody can change them.' : 'Your device is making\nits address out of the terms.',
    facts: [
      ['Inside', noid(c.holds), ink()], ['Opens', `about ${when(c.opens)}`, ink()], ['Belongs to', c.who === 'you' ? 'you' : `${c.who}, says Noidium`, c.who === 'you' ? 'device' : 'server'],
      ['Can anyone else take it?', 'No', ink()], ['Address', whole(), ''],
    ],
    proof: () => ({
      sent: [['The terms', '699 bytes', ink()], ['Bytes 0 to 31', `the owner, ${short(c.owner)}`, ink()], ['Bytes 32 to 63', `who gets it, ${short(c.owner)}`, ink()], ['Bytes 64 to 71', `the block, ${num(c.opens)}`, ink()], ['The slot', `${noid(c.holds)}, with its path`, ink()]],
      checked: [['Address', ok() ? `made here out of the terms: ${short(c.address)}` : 'working on it', ok() ? 'proven' : 'device'], ['The slot', `17 steps to the root ${root(chain.root)}`, ok() ? 'proven' : 'device'], ['Ways out', 'one: the owner, after the block', ok() ? 'proven' : 'device'], ['Time', '6\u00a0ms', 'device']],
    }),
  });

  sheet.shows = act('Show the proof', () => sheet.prove(!sheet.proof.on), { id: 'show' });
  const mineToo = act('', () => { keep({ contracts: mine() ? store.contracts.filter(x => x !== c.id) : [...store.contracts, c.id] }); label(); }, { id: 'mine' });
  const label = () => { mineToo.textContent = mine() ? 'Take it out of my portfolio' : 'Add it to my portfolio'; };
  label();
  const file = () => save(`${c.id}-lock.json`, JSON.stringify({ what: 'recovery details', contract: c.id, title: c.title, address: c.address, owner: c.owner, opens: c.opens, amount: c.holds }, null, 2), 'application/json');

  const term = (key, name, text, proof = '') => ({ id: key, still: true, name, voice: 'grey', cells: [[text, 'may', 3], [proof, 'grey']], ink });
  const step = (key, name, text, tool = '') => ({ id: key, still: true, name, cells: [[text, 'grey', 3], [tool, 'grey']], ink });
  sheet.list([
    { before: h('div.tools', h('h2', 'The terms in plain words'), act('Save the terms', file, { id: 'terms' }), mineToo, sheet.shows),
      rows: [
        term('inside', 'What is inside?', `${noid(c.holds)}. They lie in one slot since block ${num(c.since)}, and nobody has moved them.`, 'one slot'),
        term('opens', 'When does it open?', () => `At block ${num(c.opens)}. At a block every 30 seconds that is ${when(c.opens)}, in ${span(left())}.`, 'bytes 64 to 71'),
        term('gets', 'Who gets it then?', `The owner, ${short(c.owner)}, and nobody else.`, 'bytes 32 to 63'),
        term('else', 'Can anyone else take it?', 'No. The terms know one way out. There is no second key, no deadline and no fee.', 'all 699 bytes'),
        term('change', 'Can the terms change?', 'No. The address is made of them, so other terms would be another address.', 'the address'),
        c.votes && term('vote', 'Is it a vote?', `Yes, for ${c.votes}. When the vote is over, all of it comes back to you.`, 'bytes 72 to 103'),
      ].filter(Boolean) },
    c.mine && { before: h('div.tools', h('h2', c.votes ? 'How to get it back without the hackathon site' : 'How to get it back without any site')),
      rows: [
        step('one', 'Keep the file', 'It holds the terms. Without them nobody finds the contract again, not even with your key.', act('Save it once more', file, { id: 'terms-2' })),
        step('two', `Wait for block ${num(c.opens)}`, `This page counts with you. It should be there on ${date(c.opens)}.`, copy('Copy the block', String(c.opens), { id: 'copy-block' })),
        step('three', 'Open the desktop wallet', 'The official one, on the computer that has your key. Choose Contracts, then Open a file, and give it this file.', copy('Copy the contract', c.address, { id: 'copy-contract' })),
        step('four', 'Press Return', `${noid(c.holds)} go to ${short(c.owner)}, your own address. No website takes part in it.`, copy('Copy your address', c.owner, { id: 'copy-owner' })),
      ] },
  ].filter(Boolean));
  sheet.check = () => sheet.go(['terms'], lock);
  sheet.on = async what => { if (what === 'said') { chain = await tip(live.said); sheet.paint(); } };
  return sheet;
}

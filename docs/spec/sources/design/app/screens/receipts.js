// Was it paid? A receipt answers without anybody's help: no server, no network, and long after the nodes forgot the block.

import { live, cut as cutNetwork } from '../chain.js';
import { device, receipt as look } from '../device.js';
import { act, copy, field, h } from '../dom.js';
import { full, home, noid, num, root, short, span, took, when } from '../format.js';
import { offline } from '../offline.js';
import { openCard } from '../card.js';
import { calm, pause } from '../motion.js';
import { save } from '../save.js';
import { PRUNED, receipts as all } from '../server.js';
import { Sheet } from '../sheet.js';
import { keep, store } from '../store.js';

export async function receipts(arg) {
  const sheet = new Sheet({ tall: .28 });
  sheet.el.classList.add('own');
  const list = () => store.receipts.map(id => all.find(r => r.id === id)).filter(Boolean), one = () => all.find(r => r.id === sheet.chosen) ?? list()[0];
  const failed = new Set(), alone = new Set(), forgotten = r => live.said - r.block > PRUNED;
  if (arg && all.some(r => r.id === arg) && !store.receipts.includes(arg)) keep({ receipts: [arg, ...store.receipts] });
  sheet.chosen = store.receipts.includes(arg) ? arg : list()[0]?.id;
  sheet.turn = id => { if (store.receipts.includes(id)) sheet.choose(id); return true; };

  sheet.view = () => {
    const r = one();
    if (!r) return { number: '0', mine: true, said: 'You keep no receipts here.', saidInk: '', found: 'Paste one below,\nor drop its file on the page.', foundInk: 'device' };
    const ok = sheet.done.has(r.id), bad = failed.has(r.id), ink = ok ? 'proven' : 'server';
    return {
      label: noid(r.amount), number: num(r.amount), proven: ok, truth: bad ? '' : undefined,
      said: ok ? `“${r.title}”\nThis much NOID was paid.` : 'The receipt says\nthis much NOID was paid.',
      found: bad ? 'Your device found\nno such payment.' : !ok ? 'Your device is checking it.\nIt asks nobody.' : alone.has(r.id) ? 'There is no network.\nYour device checked it anyway.' : 'Your device checked it\nwithout asking anybody.', foundInk: ok || bad ? 'proven' : 'device',
      note: bad ? 'Somebody has changed the amount. An ordinary client would still say it is paid.' : '', noteInk: '',
      facts: [
        ['Paid to', r.name && live.on ? `${r.name}, says Noidium` : short(r.to), r.name && live.on ? 'server' : ink], ['Paid on', full(r.block), ink], ['Block', num(r.block), ink],
        ['Do nodes still have it?', forgotten(r) ? `No, for ${span(live.said - r.block - PRUNED)}` : `Yes, for ${span(PRUNED - live.said + r.block)} more`, ''], ['Checked in', ok || bad ? `${took(12)}${alone.has(r.id) ? ', without a network' : ''}` : '', 'device'],
      ],
      proof: () => ({
        sent: [['The receipt', `${num(r.bytes)} bytes`, ink], ['From', short(r.from), ink], ['To', short(r.to), ink], ['Amount', noid(r.amount), ink], ['Block header', root(r.hash), ink]],
        checked: bad ? [['Signature', 'made for another amount', 'device'], ['Path to the block', 'ends at another root', 'device'], ['Verdict', 'this payment never happened', 'proven']]
          : [['Signature', ok ? 'made by the sender for this amount' : 'working on it', ok ? 'proven' : 'device'], ['Path to the block', ok ? `21 steps to the header of block ${num(r.block)}` : '', ok ? 'proven' : 'device'], ['The block', ok ? 'part of the chain from block 0' : '', ok ? 'proven' : 'device'], ['Asked', 'nobody', 'device']],
      }),
    };
  };

  // ---------------------------------------------------------------- what to do with a receipt

  sheet.shows = act('Show the proof', () => sheet.prove(!sheet.proof.on), { id: 'show' });
  const wire = act('', () => { cutNetwork(!live.cut); }, { id: 'wire' }), label = () => { wire.textContent = live.on ? 'Cut the network' : live.cut ? 'Connect again' : 'There is no network'; wire.disabled = !live.on && !live.cut; };
  label();
  const link = () => `${home()}#receipts-${one().id}`;
  const card = act('Card for X', () => { const r = one(); openCard(sheet.extra, { number: num(r.amount), title: 'This much NOID was paid,\nand I can prove it', left: `The receipt\nhas ${num(r.bytes)} bytes`, right: `My ${device()}\nchecked it alone`, foot: `Block ${num(r.block)}`, about: 'No address and no name are on it. Only the amount and the block.', post: `${num(r.amount)} NOID were paid in block ${num(r.block)}, and my ${device()} can prove it without a server. $NOID` }); }, { id: 'card' });
  const page = act('Save as a page', async () => {
    const r = one();
    await save(`receipt-${r.id}.html`, await offline({ kind: 'receipt', amount: r.amount, hash: r.hash, facts: [['Paid to', short(r.to, 14, 10)], ['Paid from', short(r.from, 14, 10)], ['Block', `${num(r.block)}, ${full(r.block)}`], ['Header of the block', short(r.hash, 14, 10)]] }), 'text/html');
  }, { id: 'page' });
  const drop = act('Remove', () => { keep({ receipts: store.receipts.filter(id => id !== one().id) }); sheet.chosen = store.receipts[0]; draw(); }, { id: 'drop' });

  const paste = field('new-receipt', 'Paste a receipt, or drop its file anywhere on the page', {}, 'Paste a receipt'), answer = h('p', { role: 'status' });
  const add = e => {
    e.preventDefault();
    const text = paste.input.value.trim(), r = all.find(r => text.includes(r.hash) || text === r.id);
    answer.textContent = r ? store.receipts.includes(r.id) ? 'You already keep this one.' : '' : text ? 'This is not a receipt. It should have 1 184 bytes.' : '';
    if (!r) return;
    keep({ receipts: [r.id, ...store.receipts.filter(id => id !== r.id)] });
    paste.input.value = '';
    sheet.chosen = r.id;
    draw();
    check();
  };

  const draw = () => sheet.list([{
    before: h('div.tools', h('h2', 'Your receipts'), wire, copy('Copy a link', link, { id: 'link' }), page, card, drop, sheet.shows),
    head: ['What for', 'Paid to', 'Paid on', ['Do nodes still have it?', 'Do nodes still have it?'], 'NOID'],
    rows: list().map(r => ({ id: r.id, name: r.title, number: num(r.amount), cells: () => [short(r.to), when(r.block), [failed.has(r.id) ? 'There never was such a block' : forgotten(r) ? `No, for ${span(live.said - r.block - PRUNED)}` : 'Yes, a few minutes more', '']] })),
    after: h('form.add', { onsubmit: add }, paste, h('button.act', { type: 'submit', id: 'add' }, 'Check it'), answer),
  }]);
  draw();

  const check = () => sheet.go(list().filter(r => !failed.has(r.id)).map(r => r.id), async id => look(all.find(r => r.id === id)), (id, ok) => { if (!ok) failed.add(id); });
  sheet.check = check;
  sheet.chose = id => { if (location.hash !== '#receipts-' + id) history.replaceState(null, '', '#receipts-' + id); };

  // The network is gone: the device does the same work again, to show that nothing was missing.
  sheet.on = async what => {
    if (what !== 'network') return;
    label();
    const r = one();
    if (!r || !sheet.done.has(r.id)) return;
    if (live.on) { alone.clear(); return; }
    sheet.big.again();
    await pause(calm() ? 0 : 200);
    await look(r);
    for (const id of sheet.done) alone.add(id);
    sheet.paint();
  };
  sheet.left = () => { if (live.cut) cutNetwork(false); };
  return sheet;
}

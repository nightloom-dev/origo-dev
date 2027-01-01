// A frozen proof: what some places held at an old block. No node remembers that block any more, the file does.

import { live } from '../chain.js';
import { slot } from '../device.js';
import { act, copy, h } from '../dom.js';
import { full, many, num, root, short } from '../format.js';
import { pathOf, PRUNED } from '../server.js';
import { Sheet } from '../sheet.js';

export const given = { proof: null };                      // the file the reader has dropped on the page

export async function proof() {
  const sheet = new Sheet({ tall: .28 }), file = given.proof, places = (Array.isArray(file?.places) ? file.places : []).map((p, i) => ({ ...p, id: 'p' + i, slots: p.slots ?? [] }));
  const sum = list => list.reduce((n, { amount }) => n + (Number(amount) || 0), 0), broken = new Set();
  sheet.el.classList.add('own');                           // it is in the reader's hands, no server takes part
  if (!places.length) {
    sheet.view = () => ({ number: '0', mine: true, said: 'There is no frozen proof\nhere yet.', saidInk: '', found: 'Drop its file anywhere on the page.\nIt is read here and sent nowhere.', foundInk: 'device' });
    sheet.list([]);
    return sheet;
  }

  const good = p => sum(p.slots.filter(s => s.path === pathOf(p.address, s))), day = `block ${num(file.block)}, ${full(file.block)}`;
  sheet.chosen = 'all';
  sheet.view = id => {
    const one = places.find(p => p.id === id), list = one ? [one] : places, seen = list.every(p => sheet.done.has(p.id) || broken.has(p.id)), said = sum(list), true_ = list.reduce((n, p) => n + good(p), 0), ok = seen && said === true_;
    return {
      label: `${num(said)} NOID`, number: num(said), truth: seen && !ok ? num(true_) : undefined, proven: ok, share: one ? 0 : sum(list.filter(p => sheet.done.has(p.id))) / said,
      said: ok ? `${one ? `“${one.name}”` : many(list.length, 'place')} held\nthis much NOID.` : 'The file says\nthis much NOID was there.', found: !seen ? 'Your device is checking\nevery path in it.' : ok ? `Your device checked it at block ${num(file.block)}.\n${live.said - file.block > PRUNED ? 'No node remembers that block.' : 'It holds when nobody remembers that block.'}` : `Your device could verify\nonly ${num(true_)}.`, foundInk: seen ? 'proven' : 'device',
      facts: [['Taken on', full(file.block), ok ? 'proven' : 'server'], ['Block', num(file.block), ok ? 'proven' : 'server'], ['Slots', num(list.reduce((n, p) => n + p.slots.length, 0)), ok ? 'proven' : 'server'], ['State root', root(String(file.state_root)), ok ? 'proven' : 'server'], ['Asked', 'nobody', 'device']],
      proof: () => ({ sent: [['The file', `${many(places.length, 'place')} at ${day}`, ok ? 'proven' : 'server'], ['State root', root(String(file.state_root)), ok ? 'proven' : 'server'], ['History proof', String(file.history_proof), ok ? 'proven' : 'server']],
        checked: [['History proof', `holds from block 0 to ${num(file.block)}`, 'proven'], ['Paths', seen ? ok ? `all end at ${root(String(file.state_root))}` : 'not all of them end at that root' : 'working on it', ok ? 'proven' : 'device'], ['Asked', 'nobody', 'device']] }),
    };
  };
  sheet.shows = act('Show the proof', () => sheet.prove(!sheet.proof.on), { id: 'show' });
  sheet.list([{ before: h('div.tools', h('h2', `Places at ${day}`), sheet.shows), rows: [
    { id: 'all', name: 'All together', number: num(sum(places)), ink: () => places.every(p => sheet.done.has(p.id)) ? 'proven' : 'server', cells: [[many(places.length, 'place'), ''], ['', ''], ['', '']] },
    ...places.map(p => ({ id: p.id, name: String(p.name), number: num(sum([p])), cells: () => [copyOf(p), many(p.slots.length, 'slot'), [broken.has(p.id) ? 'One path ends at another root' : '', 'grey']] })),
  ] }]);
  sheet.check = () => sheet.go(places.map(p => p.id), async id => { const { ms } = await slot(), p = places.find(p => p.id === id); return { ok: good(p) === Number(p.amount) && sum(p.slots) === Number(p.amount), ms }; }, (id, ok) => { if (!ok) broken.add(id); });
  return sheet;
}
const copyOf = p => p.link ??= copy(short(String(p.address)), String(p.address), { class: 'act address' });

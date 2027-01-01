// Lie to your device: five ways to cheat an ordinary client, and below, who tells the truth at this moment.

import { live } from '../chain.js';
import { slot } from '../device.js';
import { act, choice, field, h } from '../dom.js';
import { num, root, span } from '../format.js';
import { hashOf, lies, nodes } from '../server.js';
import { Sheet } from '../sheet.js';
import { keep, store } from '../store.js';

export async function lab(arg) {
  const sheet = new Sheet({ tall: .36 }), own = { id: 'own', truth: 215000, said: 9215000, server: 'You say this address\nholds {said} NOID.', device: 'Your device could verify\nonly {truth}.', note: 'You are the lying server now. Try to find a number that gets through.', where: 'No path in the state ends at such a slot.', step: 'Step 1 of 17', sent: hashOf('your root'), right: 'root' };
  const caught = new Set(), lie = id => id === 'own' ? own : lies.find(l => l.id === id);
  let list = await nodes(live.said, store.servers);
  const tell = (text, l) => text.replace('{said}', num(l.said)).replace('{truth}', num(l.truth)).replace('{more}', num(l.truth - l.said));

  const attacks = choice('How to lie', lies.map(l => ({ value: l.id, label: l.title })), '', id => { if (sheet.chosen === id) again(); else location.replace('#lab-' + id); });
  sheet.caption(h('i'), attacks);
  sheet.chosen = lie(arg)?.id ?? lies[0].id;
  attacks.set(sheet.chosen);

  const behind = n => live.said - n.height, honest = n => !n.off && n.height === live.said && n.funds === 1000215;
  const verdict = n => n.lies ? 'It shows another chain' : behind(n) > 1 ? `It is ${span(behind(n))} behind` : behind(n) === 1 ? 'It is one block behind' : 'It tells the truth';
  sheet.view = id => {
    const l = lie(id);
    if (l) {
      const over = caught.has(id), honestly = l.said === l.truth;
      return {
        label: num(l.said), number: num(l.said), truth: honestly ? undefined : l.truth ? num(l.truth) : '', free: innerWidth >= 960 && (l.free || l.id === 'own' && String(l.said).length > 6), proven: honestly && over, share: 0,
        said: honestly ? `You say this address\nholds ${num(l.said)} NOID.` : tell(l.server, l), saidInk: honestly && over ? 'proven' : 'server',
        found: honestly && over ? 'That is the truth.\nYour device says so too.' : over ? tell(l.device, l) : 'Your device\nis checking it.', foundInk: over ? 'proven' : 'device', note: honestly ? '' : l.note, noteInk: over ? '' : 'later',
        proof: () => {
          const right = l.right === 'root' ? hashOf(`root ${live.said}`) : l.right, hex = t => t.length > 30 ? root(t) : t;
          return honestly ? { sent: [['Your number', num(l.said), 'proven']], checked: [['The slot', `17 steps to ${root(hashOf(`root ${live.said}`))}`, 'proven']] }
            : { sent: [['The answer', l.truth || l.id !== 'forged-receipt' ? num(l.said) : `${num(l.said)} NOID, paid`, 'server'], [l.step, hex(l.sent), 'server']], checked: [[l.step, hex(right), 'proven'], ['Why it fell', l.where, 'device'], ['Time', '4\u00a0ms', 'device']] };
        },
      };
    }
    const n = list.find(n => n.name === id), same = n.height === live.said, late = behind(n);
    return {
      label: num(n.height), number: num(n.height), truth: same ? undefined : num(live.said), proven: same && caught.has(id), share: 0, saidInk: same && caught.has(id) ? 'proven' : 'server',
      said: `${n.name} says\nthis is the latest block.`, found: !caught.has(id) ? 'Your device\nis comparing it.' : same ? 'Your device agrees.\nThis server tells the truth.' : n.lies ? 'Your device weighed the work.\nThat chain is not real.' : `Your device knows a later one.\nIt is ${span(late)} behind.`, foundInk: caught.has(id) ? 'proven' : 'device', note: '',
      proof: () => ({ sent: [['Latest block', num(n.height), honest(n) ? 'proven' : 'server'], ['State root', root(hashOf(n.lies ? 'evil root' : `root ${n.height}`)), honest(n) ? 'proven' : 'server'], ['Fund locks', `${num(n.funds)} NOID`, n.funds === 1000215 ? 'proven' : 'server']], checked: [['Latest block', num(live.said), 'proven'], ['State root', root(hashOf(`root ${live.said}`)), 'proven'], ['Fund locks', `${num(1000215)} NOID`, 'proven']] }),
    };
  };
  const again = () => { caught.delete(sheet.chosen); sheet.shown = ''; sheet.paint(); if (sheet.now.truth === undefined) meet(); };
  const meet = () => setTimeout(() => { if (!sheet.gone && sheet.now.truth === undefined) { caught.add(sheet.chosen); sheet.paint(); } }, 520);
  sheet.fell = () => { caught.add(sheet.chosen); sheet.paint(); };
  sheet.same = again;
  sheet.chose = id => { caught.delete(id); attacks.set(id); if (list.some(n => n.name === id) || lie(id)?.said === lie(id)?.truth) meet(); };
  sheet.turn = id => { sheet.choose(lie(id)?.id ?? lies[0].id); return true; };

  // ---------------------------------------------------------------- the reader's own lie

  const mine = field('own-lie', 'Or say a number of your own', { inputmode: 'numeric', maxlength: 9 });
  let late;
  mine.input.addEventListener('input', () => {
    const n = mine.input.value.replace(/\D/g, '').slice(0, 7);
    mine.input.value = n;
    clearTimeout(late);
    if (!n) return;
    late = setTimeout(() => { own.said = +n; if (sheet.chosen === 'own') again(); else sheet.choose('own'); }, 420);
  });

  // ---------------------------------------------------------------- the servers

  // Whoever is asked, the answer is checked. So the reader may take any server, best of all an own one.
  sheet.shows = act('Show the proof', () => sheet.prove(!sheet.proof.on), { id: 'show' });
  const at = name => list.find(n => n.name === name), tools = new Map();
  const use = n => {
    if (!tools.has(n.name)) tools.set(n.name, h('span.tools-in', act('Ask this one', () => { keep({ server: n.name }); sheet.paint(); }, { id: 'use-' + n.name.replace(/\W+/g, '-') }), n.own && act('Remove', () => { keep({ servers: store.servers.filter(url => url !== n.url) }); draw(); }, { id: 'drop-' + n.name.replace(/\W+/g, '-') })));
    return tools.get(n.name);
  };
  const row = n => n.off ? { id: n.name, still: true, bare: true, name: n.name, ink: 'grey', cells: [['', ''], ['It does not answer. Start origo-rpc on your computer, and it will.', 'grey', 2], h('span.tools-in', h('a.act', { href: '#developers' }, 'How'), act('Remove', () => { keep({ servers: store.servers.filter(url => url !== n.url) }); draw(); }, { id: 'drop-' + n.name.replace(/\W+/g, '-') }))] }
    : { id: n.name, name: n.name, number: () => num(at(n.name)?.height ?? 0), ink: () => sheet.done.has(n.name) && honest(at(n.name) ?? n) ? 'proven' : 'server',
      cells: () => {
        const now = at(n.name) ?? n, checked = sheet.done.has(n.name), asked = store.server === n.name;
        return [[`${now.ms}\u00a0ms`, ''], num(now.funds), !checked ? '' : sheet.chosen === n.name && !asked && !now.lies ? [use(n), ''] : [asked ? 'You are asking this one' : verdict(now), asked ? 'device' : honest(now) ? 'proven' : 'server']];
      } };
  const other = field('new-server', 'Or the address of another server', { inputmode: 'url' }, 'Another server'), answer = h('p', { role: 'status' });
  const add = async e => {
    e.preventDefault();
    let url;
    try { url = new URL(/^https?:/.test(other.input.value.trim()) ? other.input.value.trim() : 'https://' + other.input.value.trim()).origin; } catch { answer.textContent = 'This is not an address of a server.'; return; }
    answer.textContent = store.servers.includes(url) ? 'It is in the list already.' : '';
    if (answer.textContent) return;
    keep({ servers: [...store.servers, url] });
    other.input.value = '';
    await draw();
    check();
  };
  const draw = async () => {
    list = await nodes(live.said, store.servers);
    sheet.list([
      { before: h('div.tools.second', h('form.inline', { onsubmit: e => e.preventDefault() }, mine), act('Play it again', again, { id: 'again' }), sheet.shows) },
      { before: h('div.tools', h('h2', 'Who tells the truth right now?')), head: ['Server', 'Answers in', ['Fund locks', 'fund locks'], 'Your device says', 'Latest block'], rows: list.map(row),
        after: h('form.add', { onsubmit: add }, other, h('button.act', { type: 'submit', id: 'add' }, 'Add it'), answer) },
    ]);
  };
  await draw();
  const check = () => sheet.go(list.filter(n => !n.off).map(n => n.name), slot);
  sheet.check = check;
  sheet.on = async what => { if (what === 'said') { list = await nodes(live.said, store.servers); if (at(sheet.chosen)) sheet.shown = undefined; sheet.paint(); } };
  return sheet;
}

// Who is @mira? Two services keep names, and nothing makes them agree.

import { live } from '../chain.js';
import { slot } from '../device.js';
import { h } from '../dom.js';
import { num, short } from '../format.js';
import { shares } from '../cut.js';
import { resolve } from '../server.js';
import { Sheet } from '../sheet.js';

export async function name(word) {
  const at = '@' + word, found = await resolve(at), sheet = new Sheet({ tall: .3 });
  const agree = new Set(found.map(f => f.address)).size === 1, two = found.length > 1 && !agree;
  const ok = () => found.every(f => sheet.done.has(f.service));
  if (found.length > 1 && agree) { location.replace('#address-' + found[0].address); }

  const open = f => [`${f.service} says ${at} is`, h('a.act', { href: '#address-' + f.address }, h('span.wide', short(f.address, 12, 8)), h('span.thin', short(f.address)))];
  sheet.view = () => ({
    label: found.map(f => num(f.holds)).join(' or ') || '0', number: two ? shares(found.map(f => ({ text: num(f.holds), share: 1 })), .06) : num(found[0]?.holds ?? 0), proven: ok() && live.proven > 0,
    said: two ? `Two services disagree\nabout who ${at} is.` : found.length ? `Only one service knows\nthe name ${at}.` : `No service knows\nthe name ${at}.`, saidInk: 'server',
    found: two ? `Your device cannot settle it.\nAsk ${at} for the address.` : found.length ? 'Your device can prove the balance,\nbut never a name.' : 'Ask for the address itself.\nIt needs no service.', foundInk: 'device',
    widths: two ? [.53, .47] : null,
    facts: (two ? found : found.slice(0, 1)).map(open),
  });
  sheet.list([found.length && { before: h('div.tools', h('h2', two ? 'The same name, two different owners' : 'The owner')),
    rows: found.map(f => ({ id: f.service, href: '#address-' + f.address, name: f.service, number: num(f.holds), cells: [short(f.address), ['Open it before you send anything there.', '', 2]] })) }].filter(Boolean));
  sheet.check = () => sheet.go(found.map(f => f.service), slot);
  return sheet;
}

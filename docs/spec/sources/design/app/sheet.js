// Every screen of the app is one sheet: two sentences, one big number, five facts and a table.
//
// The number answers the question of the screen. The table says what it is made of, and every row of it is a number too:
// choose a row, and it takes the big place, while the old one goes back to its row. Nothing opens on top of anything.
// The number itself opens as well: its two plates come apart, and under each stands what it was made from.

import { act, h, say, Track, wrap } from './dom.js';
import { cut } from './cut.js';
import { Big, Small } from './num.js';
import { clamp, mix } from './motion.js';
import { ready, watch } from './chain.js';

const value = v => typeof v === 'function' ? v() : v;

export class Sheet {
  // tall: the height of the number as a share of the window. The more there is to read, the lower it is.
  constructor({ tall = .28, number = true } = {}) {
    this.tall = tall;
    this.rows = new Map();
    this.done = new Set();
    this.big = new Big();
    this.said = h('p.statement.said');
    this.found = h('p.statement.found');
    this.note = h('p.note');
    this.facts = h('div.facts');
    this.cells = Array.from({ length: 5 }, () => h('div', h('span'), h('p')));
    this.facts.append(...this.cells);
    this.proof = new Track('proof');
    this.extra = new Track('extra');
    this.body = h('div.body');
    this.face = h('button.face', { type: 'button', 'aria-expanded': 'false' }, this.big.el);
    this.hold = h('div.hold', this.face);
    this.words = h('div.words', this.said, this.found, this.note);
    this.el = h('section.sheet', this.words, number && this.hold, this.facts, this.proof.el, this.extra.el, this.body);
    this.pulling();
  }

  // ---------------------------------------------------------------- the place of the number

  open() {
    const fit = () => this.fit(), off = watch(what => { this.on?.(what); this.paint(); });
    addEventListener('resize', fit);
    addEventListener('scroll', fit, { passive: true });
    this.away = () => { removeEventListener('resize', fit); removeEventListener('scroll', fit); off(); this.gone = true; };
    this.fit();
    this.paint();
    if (this.check) ready.then(() => !this.gone && this.check());
  }
  close() { this.away?.(); this.left?.(); }

  // Scrolling is ordinary here. Only the number gives its height to the table and stays on top as long as it is needed.
  // poster: how much of the first screen is left, where the number stands on the lower edge and takes all it can.
  fit() {
    const style = getComputedStyle(this.el), px = name => parseFloat(style.getPropertyValue(name).replace(/^\D+/, ''));
    this.narrow(innerWidth < 1400);
    if (this.wide !== this.el.clientWidth) {                 // the real width: 100vw does not know about a scrollbar
      this.wide = this.el.clientWidth;
      document.documentElement.style.setProperty('--w', this.wide + 'px');
      wrap(this.said);
      wrap(this.found);
      if (this.now) this.paint();
    }
    const W = this.el.clientWidth, m = px('--m'), room = W - 2 * m, least = px('--least'), stuck = px('--stuck');
    let H = Math.min(this.tall * innerHeight, room / 7.74 / .36, 460), air = px('--air');
    if (this.poster) {
      const free = innerHeight - document.querySelector('header').offsetHeight - this.words.offsetHeight - 30 - px('--below');
      const most = Math.min(free - 16, room / 6.49 / (W < 1080 ? .36 : .484));
      [H, air] = [mix(H, most, this.poster), mix(air, free - most, this.poster)];
    }
    H = Math.round(H);
    this.words.style.marginTop = air.toFixed(1) + 'px';
    this.el.style.setProperty('--h', H + 'px');
    const passed = stuck + H - this.facts.getBoundingClientRect().top, now = clamp(H - passed, Math.min(least, H), H);
    this.face.style.height = now + 'px';
    if (this.size === `${W} ${H} ${now}`) return;
    this.size = `${W} ${H} ${now}`;
    this.big.fit(m, room, now, H);
  }

  // The note stands beside the sentences where it has room. Else it is under the number, or that would jump when it comes.
  narrow(on) {
    if (on === this.small) return;
    this.small = on;
    if (on) this.facts.before(this.note); else this.words.append(this.note);
  }

  // The finished number can be pulled apart with a finger. A tap leaves it open.
  pulling() {
    let from = null, moved = false;
    const { face, big } = this;
    face.addEventListener('pointerdown', e => { if (e.button) return; from = e.clientX; moved = false; });
    face.addEventListener('pointermove', e => {
      if (from === null || !e.buttons) return;
      const by = e.clientX - from;
      if (!moved && Math.abs(by) < 4) return;
      if (!moved) face.setPointerCapture(e.pointerId);
      moved = true;
      big.pull((by + (this.proof.on ? big.most : 0)) / big.most);
    });
    const end = () => { if (from !== null && moved) big.rest(this.proof.on); from = null; };
    face.addEventListener('pointerup', end);
    face.addEventListener('pointercancel', end);
    face.addEventListener('click', () => { if (!moved) this.prove(!this.proof.on); moved = false; });
  }
  prove(on) {
    const proof = this.now?.proof;
    if (on && !proof) return;
    if (on) this.proof.open(...sides(proof())); else this.proof.close();
    this.face.setAttribute('aria-expanded', String(on));
    this.shows?.replaceChildren(on ? 'Hide the proof' : 'Show the proof');
    this.big.rest(on);
  }

  // ---------------------------------------------------------------- what stands there now

  // view(id) belongs to the screen: it says what to write about the chosen row at this moment. The sheet writes only
  // what has changed.
  paint() {
    if (this.gone || !this.view) return;
    const v = this.now = this.view(this.chosen), proven = v.proven ?? false;
    say(this.said, v.said, v.saidInk ?? (proven ? 'proven' : 'server'));
    say(this.found, v.found, v.foundInk ?? (proven ? 'proven' : 'device'));
    say(this.note, v.note, v.noteInk);
    this.write(v, proven);
    if (!this.captions) this.tell(v.facts ?? []);
    for (const row of this.rows.values()) row.paint();
    if (this.proof.on) { if (v.proof) this.proof.in.replaceChildren(...sides(v.proof())); else this.prove(false); }
  }
  write(v, proven) {
    const { big } = this, key = typeof v.number === 'object' ? JSON.stringify(v.number) : `${v.number} ${v.truth ?? ''}`;
    if (key !== this.shown) {
      const again = this.shown !== undefined;
      this.shown = key;
      if (v.truth !== undefined) big.lie(v.number, v.truth, { ms: again ? 280 : 0, falls: () => this.fell?.() });
      else big.show(typeof v.number === 'object' ? v.number : cut(v.number), { proven, keep: v.keep, mine: v.mine, ms: again ? 280 : 0 });
    }
    big.free = Boolean(v.free);                              // after the number: what is leaving still falls where it could
    if (v.truth === undefined && (proven || !v.keep)) big.check(proven || v.mine ? 1 : v.share ?? 0);        // keep: what was checked before stays black
    this.face.setAttribute('aria-label', `${v.label ?? v.number}. ${this.proof.on ? 'Hide' : 'Show'} the proof`);
    this.face.disabled = !v.proof;
    if (this.shows) this.shows.style.visibility = v.proof ? '' : 'hidden';
  }
  // Five facts under the number. widths: when each of them belongs to a part of the number, the columns follow it.
  tell(facts) {
    this.facts.classList.toggle('parts', Boolean(this.now.widths));
    this.facts.style.gridTemplateColumns = this.now.widths?.map(w => `${(100 * w).toFixed(3)}%`).join(' ') ?? '';
    this.cells.forEach((cell, i) => {
      const [label = '', text = '', ink = 'proven', whose = ''] = facts[i] ?? [], [a, b] = cell.children;
      cell.hidden = !facts[i];
      if (a.textContent !== label) a.textContent = label;
      a.dataset.ink = whose;
      if (cell.text !== text) { cell.text = text; b.replaceChildren(text); }
      b.dataset.ink = text instanceof Node ? '' : ink;
    });
  }

  // ---------------------------------------------------------------- the table

  // groups: [{ head, rows, before, after }]. A phone has no room for the heads, so a head may be [head, what stands before
  // the word there].
  // row: { id, name, wide, cells, number, ink, href, run, still, bare, voice, price }. cells and number may be functions, then they are
  // read again every time something changes. A cell is a word that can be checked, or [word, whose, columns]. voice: whose
  // word the name of the row is, if it is not the word of the row itself. price: the number is only what a market says.
  list(groups) {
    const focus = this.body.contains(document.activeElement) && document.activeElement.id;
    this.rows.clear();
    this.body.replaceChildren(...groups.flatMap(g => [g.before, g.rows && this.table(g), g.after]).filter(Boolean));
    if (focus) document.getElementById(focus)?.focus();
    this.paint();
  }
  table({ head, rows, name }) {
    return h('table.rows', { 'aria-label': name }, head && h('thead', h('tr', head.map(t => h('th', { scope: 'col' }, [t].flat()[0])))), h('tbody', rows.map(r => this.row(r, head ?? []))));
  }
  row(r, head = []) {
    const id = `row-${r.id}`;
    const name = r.href ? h('a', { id, href: r.href }, value(r.name)) : r.run ? act(value(r.name), () => r.run(), { id })
      : r.still ? h('span', value(r.name)) : h('button', { id, type: 'button', onclick: () => this.choose(r.id) }, value(r.name));
    const small = new Small(value(r.number) ?? ''), read = h('span.sr');
    let column = r.wide ?? 1;
    const tds = (value(r.cells) ?? []).map(c => { const n = Array.isArray(c) && c[2] || 1, at = column; column += n; return h('td', n > 1 && { colspan: n, style: `grid-column: span ${n}` }, { 'data-head': !r.bare && Array.isArray(head[at]) && head[at][1] }); });
    const amount = r.number !== undefined && h('td.amount', small.el, read);
    const el = h('tr', { class: r.still ? 'still' : r.href || r.run ? 'way' : 'pick' }, h('th', { scope: 'row', 'data-ink': r.voice, ...(r.wide ? { colspan: r.wide, style: `grid-column: span ${r.wide}` } : {}) }, name), tds, amount);
    name.addEventListener('keydown', e => {
      const to = { ArrowDown: 'nextElementSibling', ArrowUp: 'previousElementSibling' }[e.key];
      if (!to) return;
      const next = el[to]?.querySelector('th :is(a, button)');
      e.preventDefault();
      next?.focus();
      if (next && el[to].classList.contains('pick')) next.click();
    });
    const paint = () => {
      const chosen = this.chosen === r.id && el.classList.contains('pick');
      el.classList.toggle('chosen', chosen);
      if (name.tagName === 'BUTTON' && !r.run) name.setAttribute('aria-pressed', String(chosen));
      el.dataset.ink = value(r.ink) ?? (this.done.has(r.id) ? 'proven' : 'server');
      (value(r.cells) ?? []).forEach((c, i) => {
        const [what, ink] = Array.isArray(c) ? c : [c, 'may'], text = value(what);
        if (tds[i].text !== text) { tds[i].text = text; tds[i].replaceChildren(text ?? ''); }
        tds[i].dataset.ink = ink;
      });
      if (!amount) return;
      if (r.price) amount.dataset.ink = value(r.price) ? 'server' : el.dataset.ink;
      const n = value(r.number) ?? '';
      small.write(n);
      small.thin(chosen && !r.stays);
      if (read.textContent !== n) read.textContent = n;
    };
    this.rows.set(r.id, { ...r, el, paint });
    return el;
  }
  // A screen may write something else there.
  caption(...nodes) { this.captions = true; this.facts.className = 'captions'; this.facts.replaceChildren(...nodes); }

  choose(id) {
    if (this.chosen === id) { this.same?.(id); return; }
    this.chosen = id;
    this.chose?.(id);
    this.paint();
  }

  // The device goes through the rows one after another. Each turns black when its proof holds.
  async go(ids, how, each) {
    for (const id of ids) {
      if (this.gone) return false;
      if (this.done.has(id)) continue;
      const { ok } = await how(id);
      if (this.gone) return false;
      if (ok) this.done.add(id);
      each?.(id, ok);
      this.paint();
    }
    return true;
  }
}

// Left what came from the server, right what the device made of it.
function sides({ sent, checked, after }) {
  const side = (title, ink, list) => h('div', h('h3', { 'data-ink': ink }, title), h('dl', list.map(([k, v, whose = 'proven']) => [h('dt', k), h('dd', { 'data-ink': whose }, v)])), ink === 'device' && after);
  return [side('The server sent', 'server', sent), side('Your device checked', 'device', checked)];
}

// Small tools to build a page: elements, sentences, and the few controls the app has.

import { calm } from './motion.js';

export function h(what, ...parts) {
  const [tag, ...classes] = what.split('.'), el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const part of parts.flat(9)) {
    if (part == null || part === false) continue;
    if (part instanceof Node || typeof part !== 'object') { el.append(part); continue; }
    for (const [k, v] of Object.entries(part)) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
    }
  }
  return el;
}

const lines = text => text.split('\n').flatMap((line, i, all) => [i ? h('br') : null, line + (i < all.length - 1 ? ' ' : '')]);

// A sentence changes at once and then takes its ink. ink: whose words these are.
export function say(el, text = '', ink = '') {
  el.dataset.ink = ink;
  if (el.said === text) return;
  const first = el.said === undefined;
  el.said = text;
  el.replaceChildren(...lines(text).filter(Boolean));
  el.classList.remove('fresh');
  wrap(el);                                                // it measures, and so the same movement can start again
  if (!first) el.classList.add('fresh');
}

// A sentence is broken where its writer broke it, as long as every line has room. If not, a phone breaks it itself.
export function wrap(el) {
  el.classList.remove('long');
  el.classList.toggle('long', el.offsetHeight > ((el.said ?? '').split('\n').length + .5) * parseFloat(getComputedStyle(el).lineHeight));
}

// For a moment the button says what came of it.
function tell(button, word) {
  if (button.told) return;
  const was = button.textContent;
  button.textContent = word;
  button.told = setTimeout(() => { button.told = 0; button.textContent = was; }, 1400);
}

// An action. What cannot be done is said in the same place, there is no other window for it: throw { said: 'why' }.
export const act = (label, run, more = {}) => {
  const button = h('button.act', { type: 'button', ...more, onclick: async e => { try { await run(e); } catch (why) { tell(button, why?.said ?? 'That did not work'); if (!why?.said) throw why; } } }, label);
  return button;
};
export const link = (label, href, more = {}) => h('a.act', { href, ...(/^https?:/.test(href) ? { target: '_blank', rel: 'noopener' } : {}), ...more }, label);

export const copy = (label, text, more = {}) => {
  const button = act(label, async () => {
    const words = typeof text === 'function' ? text() : text;
    try { await navigator.clipboard.writeText(words); } catch { throw { said: 'Copying is off' }; }
    tell(button, 'Copied');
  }, more);
  return button;
};

// One of a few words is on, the others wait.
export function choice(name, options, value, pick) {
  const el = h('span.choice', { role: 'group', 'aria-label': name }, options.map(o => h('button', { type: 'button', 'data-value': o.value ?? o, onclick: () => { el.set(o.value ?? o); pick(o.value ?? o); } }, o.label ?? o)));
  el.set = v => { for (const b of el.children) b.setAttribute('aria-pressed', String(b.dataset.value === String(v))); };
  el.set(value);
  return el;
}

// A field is a caret and a grey line that says what to write there. thin: the same in fewer words, for a phone.
export function field(id, hint, more = {}, thin = '') {
  const input = h('input', { id, type: 'text', placeholder: ' ', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': hint, ...more });
  const el = h('label.field', input, h('span.hint', { 'aria-hidden': 'true' }, h('i.bar'), h(thin ? 'span.wide' : 'span', hint), thin && h('span.thin', thin)));
  el.input = input;
  return el;
}

// A track opens between two others, and what stands below gives way.
export class Track {
  constructor(name = '') {
    this.el = h('div.track' + (name && '.' + name), this.in = h('div'));
    this.el.inert = true;
  }
  open(...nodes) {
    this.in.replaceChildren(...nodes.filter(Boolean));
    this.el.inert = false;
    this.el.classList.add('open');
    this.on = true;
    setTimeout(() => { if (this.on && this.el.getBoundingClientRect().bottom > innerHeight) this.el.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); }, 250);
  }
  close() { this.el.inert = true; this.el.classList.remove('open'); this.on = false; }
}

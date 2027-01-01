// The logo tells how far the check is. Two inks: the server has spoken, this device is not done.
// Then the last letter moves onto the first one, and they are one black letter. The number of the block stands beside it.

import { live } from './chain.js';
import { num } from './format.js';
import { MERGE, mix, play } from './motion.js';

const header = document.querySelector('header'), last = header.querySelector('.mark .blue'), word = header.querySelector('#word rect'), tip = header.querySelector('.tip');

export async function join(ms = 420) {
  if (header.classList.contains('joined')) return;
  await play(last, ms, t => {
    const x = mix(2066.8, 0, MERGE(t));
    last.setAttribute('transform', `translate(${x.toFixed(1)} 0)`);
    word.setAttribute('width', Math.max(0, x - 640).toFixed(1));
  });
  header.classList.add('joined');
}

// The part of the height that is not checked yet is olive.
export function height() {
  const said = num(live.said), proven = num(live.proven);
  let same = 0;
  while (same < said.length && said[same] === proven[same]) same++;
  const rest = document.createElement('span');
  rest.dataset.ink = 'server';
  rest.textContent = said.slice(same);
  tip.replaceChildren(said.slice(0, same), rest);
  tip.parentElement.setAttribute('aria-label', live.proven ? `Origo. Block ${proven} is checked on this device` : 'Origo. Your device is checking the chain');
}

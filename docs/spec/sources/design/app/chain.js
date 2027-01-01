// The chain as this device knows it: the last block a server spoke of, and the last one that is checked here.

import { chain, wholeState } from './device.js';
import { BLOCK, TIP } from './server.js';
import { pause } from './motion.js';
import { keep, store } from './store.js';

// whole: how much of the whole state is read here, from 0 to 1
export const live = { said: TIP, proven: 0, stage: 5, ms: 0, took: [], whole: 0, on: navigator.onLine, cut: false };

const watchers = new Set();
export const watch = fn => (watchers.add(fn), () => watchers.delete(fn));
const tell = what => [...watchers].forEach(fn => fn(what));

let open;
export const ready = new Promise(done => { open = done; });

// The check from block 0 runs once. After it every new block only has to follow the last one.
export async function start() {
  const { ms, took } = await chain(i => { live.stage = i; tell('stage'); });
  Object.assign(live, { proven: live.said, ms, took });
  tell('checked');
  open();
  whole();
  setTimeout(block, 14000);
}
async function block() {
  if (live.on && document.visibilityState === 'visible') {
    live.said++;
    tell('said');
    await pause(580);
    live.proven = live.said;
    tell('checked');
  }
  setTimeout(block, BLOCK * 1000);
}

// Fast: the device proves every slot the server has named. Full: it reads the whole state as well, 4.5 MB, and sees for
// itself that no slot was kept back. It is read once, after that the blocks bring only the changes.
let reading;
export async function whole(on = store.full) {
  if (on !== store.full) keep({ full: on });
  tell('whole');
  if (!on || reading || live.whole === 1) return;
  reading = true;
  await ready;
  while (store.full && live.whole < 1) { await wholeState(1 / 12); live.whole = Math.min(1, live.whole + 1 / 12 + 1e-9); tell('whole'); }
  reading = false;
}
export const deep = () => store.full && live.whole < 1;    // the reader wants to know it all, and the device is not there yet

// Without a network nobody can say anything new. What is checked stays checked.
export function network(on = navigator.onLine && !live.cut) {
  if (on === live.on) return;
  live.on = on;
  document.documentElement.classList.toggle('alone', !on);
  tell('network');
}
export function cut(off) { live.cut = off; network(); }
addEventListener('online', () => network());
addEventListener('offline', () => network());
document.documentElement.classList.toggle('alone', !live.on);

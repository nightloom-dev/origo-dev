// Fast or full: how much the reader wants to know. The same choice stands on every screen that shows a balance.

import { deep, live, whole } from './chain.js';
import { choice } from './dom.js';
import { size } from './format.js';
import { state } from './server.js';
import { store } from './store.js';

export const depth = () => choice('How much to check', [{ value: 'false', label: 'Fast' }, { value: 'true', label: 'Full' }], String(store.full), full => whole(full === 'true'));

// What a balance may say about itself. ok: every slot the server has named is proven.
export const sure = ok => ok && !deep();
export const share = (ok, part) => ok ? .3 + .7 * live.whole : part;       // until the whole state is read, the ink stays thinner than the stroke
export const words = (ok, slots) => !ok ? 'Your device is checking\nevery slot of it.'
  : !store.full ? `Your device checked ${slots}.\nOne could still be hidden.`
  : live.whole < 1 ? `Your device is reading the whole state,\n${size(state.bytes)}.` : 'Your device read the whole state.\nNothing is hidden.';

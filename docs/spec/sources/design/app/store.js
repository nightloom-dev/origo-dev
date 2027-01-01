// What the reader keeps here: addresses, notes, contracts, receipts. It stays in this browser and is sent nowhere.
// There is no key among it, and nothing here ever asks for one.

import { addressOf } from './server.js';

const empty = {
  watch: [
    { note: 'Savings', address: addressOf('savings') },
    { note: 'Mining', address: addressOf('mining') },
    { note: 'Voting', address: addressOf('voting') },
    { note: 'Everyday', address: addressOf('everyday') },
  ],
  contracts: ['voting', 'rent'],
  receipts: ['ada', 'rent', 'refund', 'invoice'],
  recent: [],
  servers: ['http://127.0.0.1:9601'],                      // the reader's own ones
  server: 'Origo relay in Frankfurt',                      // the one that is asked
  unit: 'NOID',
  full: false,
};
const load = () => { try { return JSON.parse(localStorage.getItem('origo-1')) ?? {}; } catch { return {}; } };

export const store = { ...empty, ...load() };
export const keep = more => {
  Object.assign(store, more);
  try { localStorage.setItem('origo-1', JSON.stringify(store)); } catch { /* the page works without it */ }
};

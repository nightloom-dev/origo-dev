// What the servers say. Nothing here is checked: that is the work of device.js.
//
// The answers are invented, but they have the shape of the real ones, so the relay can take their place function by
// function. Amounts are whole NOID, blocks are heights.

export const BLOCK = 30;                                   // seconds between two blocks
export const TIP = 486325;
const CAME = Date.UTC(2027, 0, 15, 9, 41);                 // when that block came
export const moment = height => new Date(CAME + (height - TIP) * BLOCK * 1000);

// ---------------------------------------------------------------- the same word always gives the same address or hash

function dice(word) {
  let a = 0x811c9dc5;
  for (const c of word) a = Math.imul(a ^ c.charCodeAt(0), 0x01000193);
  return () => {
    a = a + 0x6d2b79f5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const spell = (word, letters, n) => { const roll = dice(word); return Array.from({ length: n }, () => letters[Math.floor(roll() * letters.length)]).join(''); };
export const addressOf = word => 'o1' + spell(word, 'acdefghjklmnpqrstuvwxyz023456789', 54);
export const hashOf = word => spell(word, '0123456789abcdef', 64);

// The way from a slot to the state root. It fits only this slot with this amount.
export const pathOf = (address, { number, amount }) => hashOf(`path ${address} ${number} ${amount}`);

// an amount in n parts, the largest first
function parts(total, n, roll) {
  const weights = Array.from({ length: n }, () => .15 + roll() ** 2).sort((a, b) => b - a), all = weights.reduce((a, b) => a + b);
  const step = total > 20000 ? 500 : total > 2000 ? 50 : 1, list = weights.map(w => Math.max(1, Math.round(total * w / all / step) * step));
  list[0] += total - list.reduce((a, b) => a + b);
  return list;
}

// ---------------------------------------------------------------- the chain

// The proof of the whole history, from block 0 to the tip.
export const tip = async height => ({
  height, bytes: 421888,                                   // 412 KB
  root: hashOf(`root ${height}`), header: hashOf(`header ${height}`), genesis: hashOf('genesis'), work: '2^74.3',
});

// The whole living state: every slot of every address.
export const state = { slots: 87214, bytes: 4718592 };

export const rates = { USD: .0421, EUR: .0387, JPY: 6.61, CNY: .302 };
export const SUPPLY = 139100000;

// ---------------------------------------------------------------- addresses

const SHOPS = 140;                                         // deposit addresses of the exchange
const cash = parts(2394276, SHOPS, dice('deposits'));
export const deposits = cash.map((holds, i) => ({ address: addressOf(`safetrade deposit ${i}`), holds, since: TIP - 60 - Math.floor(dice(`since ${i}`)() * 300000) }));

const known = {
  savings: { holds: 812000, slots: 6, names: [{ service: 'Noidium', name: '@longterm' }],
    tokens: [{ name: 'ONE', amount: 2400, issuer: 'one' }, { name: 'ONE', amount: 1000000, issuer: 'one clone', clone: true }],
    things: [{ name: 'First Crew', number: 118 }, { name: 'ONE staking', number: 42 }] },
  mining: { holds: 214300, slots: 11, names: [], tokens: [{ name: 'ONE', amount: 310, issuer: 'one' }], things: [] },
  voting: { holds: 50000, slots: 1, names: [], tokens: [], things: [] },
  everyday: { holds: 10200, slots: 5, names: [{ service: 'Noidium', name: '@tuesday' }, { service: 'Parano1d World', name: '@tuesday' }], tokens: [], things: [{ name: 'First Crew', number: 902 }] },
  mira: { holds: 48200, slots: 4, names: [{ service: 'Noidium', name: '@mira' }], tokens: [], things: [{ name: 'First Crew', number: 77 }] },
  'another mira': { holds: 315, slots: 1, names: [{ service: 'Parano1d World', name: '@mira' }], tokens: [], things: [] },
  kenji: { holds: 126750, slots: 3, names: [{ service: 'Noidium', name: '@kenji' }, { service: 'Parano1d World', name: '@kenji' }], tokens: [{ name: 'ONE', amount: 85, issuer: 'one' }], things: [] },
  'hot wallet': { holds: 1918204, slots: 38, names: [{ service: 'Noidium', name: 'SafeTrade' }], tokens: [], things: [], exchange: 'hot' },
  'lab wallet': { holds: 1204310, slots: 9, names: [{ service: 'Noidium', name: 'Parano1d Lab' }], tokens: [], things: [] },
  'o1 wallet': { holds: 386900, slots: 7, names: [{ service: 'Noidium', name: 'O(1) Network Fund' }], tokens: [], things: [] },
  empty: { holds: 0, slots: 0, names: [], tokens: [], things: [] },
};
const book = new Map(Object.entries(known).map(([word, about]) => [addressOf(word), { word, ...about }]));
deposits.forEach(({ address, holds, since }) => book.set(address, { word: address, holds, slots: 1 + holds % 3, names: [], tokens: [], things: [], exchange: 'deposit', since }));

export async function holdings(address) {
  const roll = dice(address), digits = 2 + Math.floor(roll() * 4.6);
  const a = book.get(address) ?? { word: address, holds: Math.floor(10 ** digits * (.1 + .9 * roll())) * 10, slots: 1 + Math.floor(roll() * 6), names: [], tokens: [], things: [] };
  const slots = a.holds ? parts(a.holds, a.slots, dice('slots ' + a.word)).map(amount => ({ amount, number: 1000 + Math.floor(roll() * 86000), since: a.since ?? TIP - 40 - Math.floor(roll() ** 2 * 400000) })) : [];
  return { address, ...a, slots };
}

// Two services keep names. They do not have to agree.
export async function resolve(name) {
  const word = name.replace(/^@/, '').toLowerCase();
  const found = [...book].flatMap(([address, a]) => a.names.filter(n => n.name === '@' + word).map(n => ({ service: n.service, address, holds: a.holds })));
  return found.sort((a, b) => a.service < b.service ? -1 : 1);
}

export const examples = { mira: '@mira', kenji: '@kenji', deposit: deposits[3].address, someone: addressOf('kenji'), empty: addressOf('empty') };

// ---------------------------------------------------------------- contracts

const locks = {
  lab: { title: 'Parano1d Lab lock', who: 'Parano1d Lab', holds: 500215, opens: 490000, since: 61200, owner: addressOf('lab wallet') },
  o1: { title: 'O(1) Network Fund lock', who: 'O(1) Network Fund', holds: 500000, opens: 490000, since: 61204, owner: addressOf('o1 wallet') },
  voting: { title: 'Voting lock', who: 'you', holds: 138000, opens: 508000, since: 485990, owner: addressOf('voting'), votes: 'Paper Boat', mine: true },
  rent: { title: 'Rent for a year', who: 'you', holds: 60000, opens: 1215600, since: 164400, owner: addressOf('savings'), mine: true },
};
export const contract = async id => locks[id] && { id, ...locks[id], address: addressOf('contract ' + id), bytes: 699 };
export const contractAt = address => Object.keys(locks).find(id => addressOf('contract ' + id) === address);

export const funds = async () => ({ locks: [await contract('lab'), await contract('o1')], wallets: [
  { title: 'Parano1d Lab wallet', address: addressOf('lab wallet'), holds: 1204310, slots: 9 },
  { title: 'O(1) Network Fund wallet', address: addressOf('o1 wallet'), holds: 386900, slots: 7 },
] });

export const exchange = async () => ({ hot: { address: addressOf('hot wallet'), holds: 1918204, slots: 38 }, deposits });

// Who found the last 1 000 blocks.
export const pools = async () => [
  { name: 'Granite', address: addressOf('granite'), blocks: 412, holds: 640118 },
  { name: 'North', address: addressOf('north'), blocks: 231, holds: 402765 },
  { name: 'Halfmoon', address: addressOf('halfmoon'), blocks: 138, holds: 91240 },
  { name: 'Tidewater', address: addressOf('tidewater'), blocks: 87, holds: 18377 },
  { name: 'Everybody else', blocks: 132, holds: null, miners: 61 },
];

// The leaderboard as the hackathon site shows it. proven is what the chain answers when every lock is looked up.
export const VOTE_ENDS = 505600;
export const votes = async () => [
  { name: 'Quiet Ledger', locks: 212, claimed: 1148000 },
  { name: 'Northlight', locks: 187, claimed: 902350 },
  { name: 'Paper Boat', locks: 96, claimed: 412000, proven: 395500, missing: 1 },
  { name: 'Pebble', locks: 88, claimed: 366120 },
  { name: 'Slow Money', locks: 41, claimed: 214800 },
  { name: 'Longhand', locks: 33, claimed: 98400 },
  { name: 'Second Wind', locks: 19, claimed: 41275 },
  { name: 'Tin Can', locks: 6, claimed: 9600 },
].map(v => ({ proven: v.claimed, missing: 0, ...v, address: addressOf('vote ' + v.name) }));

// ---------------------------------------------------------------- receipts

export const PRUNED = 42;                                  // after so many blocks a node throws the block away
export const receipts = [
  { id: 'ada', title: 'Ada, for the drawings', amount: 12500, to: addressOf('ada'), from: addressOf('savings'), block: 100405, name: '@ada' },
  { id: 'rent', title: 'Rent for December', amount: 4800, to: addressOf('landlord'), from: addressOf('everyday'), block: 356725 },
  { id: 'refund', title: 'Refund from the shop', amount: 640, to: addressOf('everyday'), from: addressOf('shop'), block: TIP - 24, name: '@teashop' },
  { id: 'invoice', title: 'Invoice 118', amount: 8000, to: addressOf('mining'), from: addressOf('stranger'), block: 471902, broken: true },
].map(r => ({ bytes: 1184, hash: hashOf('receipt ' + r.id), ...r }));

// ---------------------------------------------------------------- servers and lies

// own: addresses the reader has added
export const nodes = async (height, own = []) => [
  { name: 'Origo relay in Frankfurt', url: 'relay-1.origo', height, ms: 31, funds: 1000215, ours: true },
  { name: 'Origo relay in Singapore', url: 'relay-2.origo', height, ms: 212, funds: 1000215, ours: true },
  { name: 'rpc1.no1dwallet.tech', height, ms: 84, funds: 1000215 },
  { name: 'rpc2.no1dwallet.tech', height: height - 600, ms: 97, funds: 1000215 },
  { name: 'Noidium', height, ms: 140, funds: 1000215 },
  { name: 'noidexplorer.org', height: height - 1, ms: 176, funds: 1000215 },
  { name: 'The lying server', url: 'built into this page', height: height + 187, ms: 4, funds: 2000215, lies: true },
  ...own.map(url => ({ name: url.replace(/^https?:\/\//, ''), url, own: true, height, ms: 40 + Math.floor(dice(url)() * 160), funds: 1000215, off: /localhost|127\.0\.0\.1/.test(url) })),
];

export const lies = [
  { id: 'inflated-balance', title: 'Inflated balance', said: 1215000, truth: 215000, free: true,
    server: 'The server says this address\nholds {said} NOID.', device: 'Your device could verify\nonly {truth}.', note: 'An ordinary client shows the whole number as confirmed.',
    where: 'The path of the seventh slot ends at another state root.', step: 'Step 9 of 17', sent: hashOf('evil root'), right: 'root' },
  { id: 'hidden-coin', title: 'Hidden coin', said: 215000, truth: 263000,
    server: 'The server says this address\nholds {said} NOID.', device: 'Your device read the whole state\nand found {more} more.', note: 'An ordinary client never hears about the hidden coin.',
    where: 'The server listed 6 slots. The state holds 7.', step: 'Slot 61 048', sent: '6 slots', right: '7 slots' },
  { id: 'forged-receipt', title: 'Forged receipt', said: 40000, truth: 0,
    server: 'The server says {said} NOID\nwere paid to you.', device: 'Your device found\nno such payment.', note: 'An ordinary client says the payment is confirmed.',
    where: 'The receipt names a block header that was never mined.', step: 'Header of block 486 290', sent: hashOf('evil header'), right: hashOf('header 486290') },
  { id: 'changed-terms', title: 'Changed terms', said: 490000, truth: 508000,
    server: 'The server says your lock\nopens at block {said}.', device: 'The address of the lock\nsays block {truth}.', note: 'An ordinary client shows the wrong date and never asks why.',
    where: 'These terms give another address than the one that holds your NOID.', step: 'Bytes 64 to 71', sent: addressOf('evil terms'), right: addressOf('contract voting') },
  { id: 'weaker-chain', title: 'Weaker chain', said: 486512, truth: 486325,
    server: 'The server says\nthe latest block is {said}.', device: 'Your device weighed the work.\nThe real one is {truth}.', note: 'An ordinary client follows whoever shows the longer chain.',
    where: 'The other chain is longer, but less work went into it.', step: 'Total work', sent: '2^71.8', right: '2^74.3' },
];

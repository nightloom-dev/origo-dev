// For people who write programs: one word that makes any client check its server, and everything around it.

import { act, choice, copy, field, h } from '../dom.js';
import { num } from '../format.js';
import { calm, pause } from '../motion.js';
import { offline } from '../offline.js';
import { save } from '../save.js';
import { examples, hashOf, holdings, receipts } from '../server.js';
import { Sheet } from '../sheet.js';

// the letter of the logo signs the button on somebody else's site
function letter() {
  const box = h('span');
  box.innerHTML = '<svg viewBox="0 0 600 713" aria-hidden="true"><path fill-rule="evenodd" d="M0 300V413A300 300 0 0 0 300 713A300 300 0 0 0 600 413V300A300 300 0 0 0 300 0A300 300 0 0 0 0 300ZM384 270V443A84 84 0 0 1 300 527A84 84 0 0 1 216 443V270A84 84 0 0 1 300 186A84 84 0 0 1 384 270Z"/></svg>';
  return box.firstChild;
}

const LINE = ['new ', 'Verifying', 'JsonRpcTransport(url)'];

const PACKAGES = [
  ['@origo/light-client', 'Checks the chain from block 0, balances and receipts. It takes the place of JsonRpcTransport in @parano1d/sdk.', '214 KB', 'npm install @origo/light-client'],
  ['@origo/contracts', 'Reads the 699 bytes of a contract, works out its address and says its terms in plain words.', '19 KB', 'npm install @origo/contracts'],
  ['origo-rpc', 'A small server on your own machine that answers like a full node and checks every answer it passes on.', '11 MB', 'cargo install origo-rpc'],
];
const FORGERIES = [
  ['A balance that is too high', 'the path of the slot', 3.1], ['A balance that is too low', 'the path of the slot', 3.1], ['A slot of somebody else', 'the owner in the slot', .4], ['A slot that was spent', 'the state root', 3.2],
  ['A hidden slot', 'the whole state', 740], ['One bit of a path turned over', 'step 9 of 17', 1.7], ['A path that is too short', 'its length', .1], ['A state root from yesterday', 'the tip header', .3],
  ['A history proof for another block', 'its public input', 2], ['A history proof with one byte changed', 'the STARK check', 1100], ['A chain with another block 0', 'the hash of block 0', .1], ['A header without enough work', 'proof of work', .2],
  ['A longer chain with less work', 'the total work', 6], ['A header from the future', 'its time', .1], ['A receipt with another amount', 'the signature', 12], ['A receipt for another person', 'the signature', 12],
  ['A receipt from a block nobody mined', 'the path to the header', 5], ['A receipt for another object', 'the number of the object', .3], ['A contract with another owner', 'the address of the contract', 6], ['A contract that opens earlier', 'the address of the contract', 6],
  ['A vote for another project', 'the address of the lock', 6], ['An answer nobody asked for', 'the number of the question', .1],
];
const CHECKED = [
  ['The chain', 'from block 0, which is built into the code, to the latest header and its state root'], ['Balances', 'every slot by its path to the state root'], ['Nothing hidden', 'in the full check, by reading the whole state'],
  ['Receipts', 'also without a network and after the nodes forgot the block'], ['Contracts and votes', 'by making the address out of the terms'],
];
const TRUSTED = [
  ['This page', 'that you got the code we wrote. The page as one file, or your own build, takes that away'], ['Prices, names, old history', 'they come from services and stay olive'], ['An answer', 'a server cannot lie, but it can be silent. Then ask another one, or your own node'],
  ['Your device', 'and its browser'], ['Mathematics', 'the hash functions and the STARK of Parano1d'],
];

export async function developers() {
  const sheet = new Sheet({ number: false });
  const part = (id, title, ...content) => h('section.part', { id: 'part-' + id }, h('h2.statement', { 'data-ink': '' }, title), h('div', content));
  const line = h('p.code', h('span', LINE[0]), h('b', ''), h('span', LINE[2]));

  sheet.view = () => ({
    said: 'One word makes any client\ncheck its server.', saidInk: 'device', found: 'The same calls and answers.\nA false answer is an error.', foundInk: '',
    facts: [['Works with', '@parano1d/sdk 0.9', ''], ['It adds', '214\u00a0KB', ''], ['One answer takes', '4\u00a0ms', ''], ['Licence', 'MIT', ''], ['Keys it asks for', 'none', '']],
  });
  sheet.words.after(line);

  // ---------------------------------------------------------------- a button for somebody's site

  const made = { kind: 'balance', address: examples.someone }, code = h('p.snippet'), shown = h('p.widget');
  const where = field('widget-address', 'An address', { value: made.address });
  const build = async () => {
    const balance = made.kind === 'balance', { holds } = await holdings(made.address);
    code.textContent = `<script src="https://origo.example/widget.js" ${balance ? `data-address="${made.address}"` : `data-receipt="${receipts[0].hash.slice(0, 16)}"`}></script>`;
    shown.replaceChildren(letter(), balance ? `${num(holds)} NOID, checked on your device` : `${num(receipts[0].amount)} NOID were paid, checked on your device`);
  };
  where.input.addEventListener('input', () => { const a = where.input.value.trim(); if (/^o1[a-z0-9]{54}$/.test(a)) { made.address = a; build(); } });
  await build();

  const table = (head, rows) => sheet.table({ head, rows: rows.map(r => ({ ink: 'proven', still: true, ...r })) });
  const commit = hashOf('commit').slice(0, 40), wasm = hashOf('wasm'), page = hashOf('page');
  const parts = [
    part('packages', 'Three packages', table(null, PACKAGES.map(([name, about, weight, command], i) => ({ id: 'p' + i, name, cells: [[about, 'grey', 2], [weight, 'grey'], copy('Copy the command', command, { id: 'command-' + i, title: command })] })))),
    part('widget', 'A button for your site', h('div.maker', h('div', h('p', choice('What it shows', [{ value: 'balance', label: 'A balance' }, { value: 'receipt', label: 'A receipt' }], 'balance', kind => { made.kind = kind; where.hidden = kind !== 'balance'; build(); })), where),
      h('div', h('p', 'Your visitors see this, and their own device does the work:'), shown, h('p', 'It takes one line:'), code, h('p', copy('Copy the line', () => code.textContent, { id: 'copy-widget' }))))),
    part('rpc', 'A node of 80 megabytes', table(['', ['origo-rpc', 'origo-rpc'], ['A full node', 'a full node'], '', ''], [
      { id: 'r1', name: 'Memory', cells: [['80\u00a0MB', 'proven'], ['8\u00a0GB', 'grey'], ['', ''], ['', '']] },
      { id: 'r2', name: 'Ready after', cells: [['2\u00a0seconds', 'proven'], ['9\u00a0hours', 'grey'], ['', ''], ['', '']] },
      { id: 'r3', name: 'Trusts', cells: [['nobody', 'proven'], ['nobody', 'grey'], ['', ''], ['', '']] },
      { id: 'r4', name: 'Runs on', cells: [['a Raspberry Pi or a server with 1 GB', 'proven'], ['4 cores and 8 GB', 'grey'], ['', ''], ['', '']] },
      { id: 'r5', name: 'Listens at', cells: [['127.0.0.1:9601', 'proven'], ['127.0.0.1:9601', 'grey'], ['', ''], copy('Copy the address', 'http://127.0.0.1:9601', { id: 'copy-rpc' })] },
    ])),
    part('build', 'Build it yourself', table(null, [
      { id: 'b1', name: 'Parano1d source', cells: [[commit, 'grey', 3], copy('Copy', commit, { id: 'copy-commit' })] },
      { id: 'b2', name: 'SHA-256 of the checker', cells: [[wasm, 'grey', 3], copy('Copy', wasm, { id: 'copy-wasm' })] },
      { id: 'b3', name: 'SHA-256 of the offline page', cells: [[page, 'grey', 3], copy('Copy', page, { id: 'copy-page' })] },
      { id: 'b4', name: 'How', cells: [['Take the source at this commit, run make verify, and compare the two numbers. They have to be the same on every machine.', 'grey', 3], copy('Copy the command', 'make verify', { id: 'copy-make' })] },
      { id: 'b5', name: 'One file for a memory stick', cells: [['The checker, the letters and block 0 in one page. It opens without a network and without this site, and checks every receipt you drop on it.', 'grey', 3], act('Save the page', async () => save('origo-offline.html', await offline(), 'text/html'), { id: 'save-page' })] },
    ])),
    part('forgeries', `${FORGERIES.length} forgeries, none gets through`, table(['What was forged', '', ['Where it breaks', 'breaks at'], '', 'Found in'], FORGERIES.map(([what, broke, ms], i) => ({ id: 'f' + i, name: what, wide: 2, cells: [[broke, 'grey', 2], [`${num(ms) === '0' || ms % 1 ? ms : num(ms)}\u00a0ms`, 'device']] })))),
    part('trust', 'What is checked, and what you still trust', h('div.trust', h('div', h('h3', { 'data-ink': 'proven' }, 'Your device checks'), h('dl', CHECKED.map(([k, v]) => [h('dt', { 'data-ink': 'proven' }, k), h('dd', v)]))), h('div', h('h3', { 'data-ink': 'server' }, 'You still trust'), h('dl', TRUSTED.map(([k, v]) => [h('dt', { 'data-ink': 'server' }, k), h('dd', v)]))))),
  ];
  const jump = (id, label) => act(label, () => { document.getElementById('part-' + id).scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' }); }, { id: 'to-' + id });
  sheet.body.append(h('div.tools', h('span.tools-in', copy('Copy the line', LINE.join(''), { id: 'copy-line' }), copy('Copy the install command', PACKAGES[0][3], { id: 'copy-install' })), jump('packages', 'Packages'), jump('widget', 'Button'), jump('rpc', 'origo-rpc'), jump('build', 'Build'), jump('forgeries', 'Forgeries'), jump('trust', 'Trust')), ...parts);

  // One word is written into the line, and from then on the whole line is checked.
  sheet.opened = async () => {
    const word = line.children[1];
    if (calm()) word.textContent = LINE[1];
    else { await pause(420); for (const c of LINE[1]) { word.textContent += c; await pause(26); } }
    line.classList.add('done');
  };
  return sheet;
}

// A whole screen as an example: one address in each of the six states. Only data, the sheet does the rest. All values are made up.
import { useState } from 'react';
import { Choice, CopyAction, ProofAction, Sheet, type SheetFact, type SheetGroup, type SheetLine, type SheetProps, type SheetRow } from '.';

export const STATES = ['counting', 'verified', 'not verified', 'forged', 'server unavailable', 'server behind'] as const;
export type State = (typeof STATES)[number];

const ADDRESS = 'o173qlpwwnmmahsnw8xtuwwwmcs0amx7qhk3s638ycwe6dzzhl4625xv';
const SLOTS = [
  { id: '43522', name: 'Slot 43 522', block: '416 015', day: '21 December', number: '44 750' },
  { id: '56003', name: 'Slot 56 003', block: '365 672', day: '4 December', number: '43 000' },
];

/** What changes from state to state: the sentences and how much of the number is checked. */
const WORDS: Record<State, Pick<SheetProps, 'said' | 'found' | 'foundInk' | 'note' | 'stale'>> = {
  counting: { said: 'The server says this address\nholds this much NOID.', found: 'Your device is checking\nevery slot of it.' },
  verified: { said: 'This address holds\nthis much NOID.', found: 'Your device checked all 2 slots.\nOne could still be hidden.' },
  'not verified': { said: 'The server says this address\nholds this much NOID.', found: 'Your device cannot prove it\nwithout the whole state.' },
  forged: {
    said: 'The server says this address\nholds 97 750 NOID.', found: 'Your device could verify\nonly 87 750.', foundInk: 'proven',
    note: 'The path of the second slot ends at another state root.',
  },
  'server unavailable': { said: 'The server said this address\nholds this much NOID.', found: 'It does not answer now,\nso your device cannot check it.', stale: true },
  'server behind': { said: 'The server says this address\nholds this much NOID.', found: 'Your device knows a later block.\nThe server is 12 blocks behind.', stale: true },
};

function view(state: State, chosen: string): SheetProps {
  const proven = state === 'verified', ink = proven ? 'proven' : 'server';
  const slot = SLOTS.find((s) => s.id === chosen);
  const number = slot?.number ?? (state === 'forged' ? '97 750' : '87 750');
  const facts: SheetFact[] = [
    { name: 'First seen', text: '4 December, block 365 672', ink },
    { name: 'Slots', text: proven ? '2, all proven' : '2', ink },
    ...(state === 'not verified' ? [{ name: 'Whole state', text: null }] : []),
    { name: 'Check', text: <Choice name="check" options={['Fast', 'Full']} value="Fast" pick={() => {}} /> },
  ];
  const sent: SheetLine[] = [{ name: 'Slots', text: '2 with their paths, 2 KB', ink }];
  const checked: SheetLine[] = [{ name: 'Paths', text: proven ? 'both end at the root b369d7…a7bf25' : 'working on it', ink: proven ? 'proven' : 'device' }];
  const slots = SLOTS.map((s): SheetRow => ({ id: s.id, name: s.name, number: s.number, ink, cells: [`block ${s.block}`, s.day, ''] }));
  const groups: SheetGroup[] = [
    {
      before: <div className="tools"><h2 className="whole" data-ink="proven">{ADDRESS}</h2><CopyAction label="Copy it" text={ADDRESS} /><ProofAction /></div>,
      name: 'About the address',
      rows: [{ id: 'contract', still: true, name: 'Is it a contract?', nameInk: 'grey', ink, cells: [{ text: 'No. Whoever has its key can spend at any time.', span: 3 }, { text: 'the state', ink: 'grey' }] }],
    },
    {
      before: <div className="tools"><h2>What lies here</h2></div>,
      name: 'What lies here',
      head: ['Slot', ['Since', 'since'], 'Day', ''],
      rows: [
        { id: 'all', name: 'Everything', number: '87 750', ink, bare: true, cells: [{ text: '2 slots', ink: 'grey' }, '', ''] },
        ...slots,
      ],
    },
  ];
  return {
    ...WORDS[state],
    ...(slot && { said: proven ? 'This slot holds\nthis much NOID.' : 'The server says this slot\nholds this much NOID.' }),
    ...(slot && proven && { found: 'Your device checked its path\nto the state root.' }),
    big: state === 'forged' && !slot ? { number, truth: '87 750' } : { number, proven, share: state === 'counting' ? .5 : 0 },
    facts,
    proof: { sent, checked },
    groups,
  };
}

/** A screen keeps what is chosen and turns what it knows into the props of the sheet. */
export function ExamplePage({ state }: { state: State }) {
  const [chosen, choose] = useState('all');
  return <Sheet {...view(state, chosen)} chosen={chosen} choose={choose} />;
}

// A frozen proof: what some places held at an old block. No node remembers that block any more, the file does.
import { useState } from 'react';
import type { FrozenResult, Outcome } from '../../contracts';
import {
  CopyAction, ProofAction, Sheet, formatAmount, formatCount, formatDay, formatMany, formatNoid, shortAddress, shortRoot,
  type SheetFact, type SheetProps, type SheetRow,
} from '../../ui';
import { REASON_TEXT } from '../../ui/text';
import { FAILURE_TEXT } from './failure';
import { MICRO, since, wholeNoid } from './seen';

/** The file the reader has dropped on the page. Without an outcome it is still being checked. */
export type Opened = { file: Uint8Array; outcome?: Outcome<FrozenResult> };

type Place = FrozenResult['places'][number];
type Says = NonNullable<FrozenResult['says']>;

const ALL = 'all';
const AUTHOR = 'The names are the words of whoever made the file. Nobody checks them.';

const isGood = ({ coins }: Place) => coins.status === 'verified' && coins.facts !== null;
const provenOf = (places: readonly Place[]) => places.reduce((sum, { coins }) => sum + (coins.status === 'verified' && coins.facts ? coins.facts.total : 0n), 0n);
const nameOf = ({ name, address }: Place) => name || shortAddress(address);

const NONE: SheetProps = {
  said: 'There is no frozen proof\nhere yet.',
  saidInk: 'grey',
  found: 'Drop its file anywhere on the page.\nIt is read here and sent nowhere.',
  foundInk: 'device',
  big: { number: '0', mine: true },
};
const UNKNOWN = { number: '', label: 'The amount is not known' };
const CHECKING: SheetProps = {
  said: 'The file says\nwhat some places held.',
  found: 'Your device is checking\nevery path in it.',
  big: UNKNOWN,
  facts: [...['Taken on', 'Block', 'Slots', 'State root'].map((name): SheetFact => ({ name, text: '', ink: 'grey' })), { name: 'Asked', text: 'nobody', ink: 'device' }],
};

/** Nothing in the file could be read as a proof, or nothing was checked. */
function unread({ status, reason }: FrozenResult['verdict']): SheetProps {
  const found = reason ? REASON_TEXT[reason] : 'Your device could not check it.';
  if (reason === 'not_supported_here') return { said: 'This is not a frozen proof,\nor only a part of one.', found: 'Nothing was sent anywhere.', big: UNKNOWN };
  if (reason === 'unsupported_version') return { said: 'This file is newer\nthan this page.', found, big: UNKNOWN };
  return { said: 'The file holds no proof\nthat can be read.', found, foundInk: status === 'rejected' ? 'proven' : 'device', big: UNKNOWN };
}

/** The number and its words, for everything or for the chosen place. */
function view({ verdict, trust, places }: FrozenResult, says: Says, one?: Place): SheetProps {
  const list = one ? [one] : places;
  const ok = one ? isGood(one) : verdict.status === 'verified' && places.every(isGood);
  const lie = one ? one.coins.status === 'rejected' : verdict.status === 'rejected';
  const reason = (one ? one.coins.reason : null) ?? verdict.reason;
  const said = one ? one.said : says.total, held = provenOf(list);
  const ink = ok ? 'proven' : 'server';
  const block = formatCount(says.height), root = shortRoot(says.stateRoot);
  const who = one ? `“${nameOf(one)}”` : formatMany(places.length, 'place');
  const slots = list.reduce((sum, { coins }) => sum + (coins.facts?.coins.length ?? 0), 0);
  const counted = list.every(({ coins }) => coins.facts !== null);
  const why = reason ? REASON_TEXT[reason] : 'Your device could not check it.';
  const number = { number: wholeNoid(said), label: formatNoid(said) };
  // Two amounts can differ in their fraction only. Then no digit is the false one, and all of them give way.
  const truth = wholeNoid(held) === number.number ? '' : wholeNoid(held);
  const facts: SheetFact[] = [
    { name: 'Taken on', text: formatDay(says.time, true), ink },
    { name: 'Block', text: block, ink },
    { name: 'Slots', ...(counted ? { text: formatCount(slots), ink } : { text: null }) },
    { name: 'State root', text: root, ink },
    // The drawn number has no fraction, so an amount that has one is written out.
    said % MICRO ? { name: 'Exactly', text: formatNoid(said), ink } : { name: 'Asked', text: 'nobody', ink: 'device' },
  ];
  return {
    said: ok ? `${who} held\nthis much NOID.` : 'The file says\nthis much NOID was there.',
    found: ok ? `Your device checked it at block ${block}.\nIt holds when nobody remembers that block.` : lie ? `Your device could verify only ${formatAmount(held)}.\n${why}` : why,
    foundInk: ok || lie ? 'proven' : 'device',
    big: lie ? { ...number, truth } : { ...number, proven: ok },
    facts,
    proof: {
      sent: [
        { name: 'The file', text: `${formatMany(places.length, 'place')} at block ${block}, ${formatDay(says.time, true)}`, ink },
        { name: 'State root', text: root, ink },
      ],
      checked: [
        { name: 'History', text: trust ? `holds ${since(trust)}` : 'not proven', ink: trust ? 'proven' : 'device' },
        { name: 'Paths', text: ok ? `all end at ${root}` : 'not all of them end at that root', ink: ok ? 'proven' : 'device' },
        { name: 'Nothing left out', text: 'the file cannot tell', ink: 'device' },
        { name: 'Asked', text: 'nobody', ink: 'device' },
      ],
    },
  };
}

function Snapshot({ result, says }: { result: FrozenResult; says: Says }) {
  const { verdict, places } = result;
  const [chosen, choose] = useState(ALL);
  // The same address may stand in the file twice.
  const rows = places.map((place, i) => ({ id: `p${i}`, place }));
  const exact = (micro: bigint) => (micro % MICRO ? `exactly ${formatAmount(micro)}` : '');
  const row = ({ id, place }: (typeof rows)[number]): SheetRow => ({
    id,
    name: nameOf(place),
    nameInk: 'server',
    number: wholeNoid(place.said),
    ink: isGood(place) ? 'proven' : 'server',
    cells: [
      { text: <CopyAction className="act address" title="Copy the address" label={shortAddress(place.address)} text={place.address} /> },
      place.coins.facts ? formatMany(place.coins.facts.coins.length, 'slot') : '',
      { text: isGood(place) ? exact(place.said) : place.coins.status === 'rejected' ? 'This one does not hold' : 'Not checked', ink: 'grey' },
    ],
  });
  const all: SheetRow = {
    id: ALL,
    name: 'All together',
    number: wholeNoid(says.total),
    ink: verdict.status === 'verified' && places.every(isGood) ? 'proven' : 'server',
    cells: [{ text: formatMany(places.length, 'place'), ink: 'grey' }, '', { text: exact(says.total), ink: 'grey' }],
  };
  return (
    <Sheet
      own
      {...view(result, says, rows.find(({ id }) => id === chosen)?.place)}
      chosen={chosen}
      choose={choose}
      groups={[{
        before: (
          <div className="tools">
            <h2>{`Places at block ${formatCount(says.height)}, ${formatDay(says.time, true)}`}</h2>
            <ProofAction />
          </div>
        ),
        name: 'Places',
        rows: [all, ...rows.map(row)],
        after: <p data-ink="device" style={{ padding: '12px var(--m) 0' }}>{AUTHOR}</p>,
      }]}
    />
  );
}

export function ProofScreen({ opened }: { opened?: Opened }) {
  const outcome = opened?.outcome;
  const file = useFileNumber(opened?.file);
  return (
    <>
      <h1 className="sr">Frozen proof</h1>
      {!opened ? <Sheet own {...NONE} />
        : !outcome ? <Sheet own {...CHECKING} />
        : !outcome.ok ? <Sheet own said={'Nobody has checked\nthis file yet.'} saidInk="grey" found={FAILURE_TEXT[outcome.code]} big={UNKNOWN} />
        : outcome.value.says ? <Snapshot key={file} result={outcome.value} says={outcome.value.says} />
        : <Sheet own {...unread(outcome.value.verdict)} />}
    </>
  );
}

/** Another file starts anew, with nothing chosen. */
function useFileNumber(file?: Uint8Array) {
  const [[last, number], set] = useState<readonly [Uint8Array | undefined, number]>([file, 0]);
  if (file !== last) set([file, number + 1]);
  return number;
}

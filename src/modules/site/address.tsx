// What lies at an address, and how much of that this device has proven. Black is only what the core has verified.
import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import type { AddressResult, Outcome, Trust } from '../../contracts';
import {
  Action, CAVEAT_TEXT, CHECK_TEXT, CopyAction, Field, OLD_BLOCK_SECONDS, OLD_BLOCK_TEXT, ProofAction, REASON_TEXT, SECRET_TEXT, Sheet,
  formatAge, formatCount, formatDate, formatMany, formatNoid, formatTime, share, sourced, words,
  type ScreenProps, type SheetFact, type SheetGroup, type SheetLine, type SheetProps, type SheetRow,
} from '../../ui';
import { IN_RECORDING, failureOf, isNotRecorded } from './failure';
import { addressRows, useClock, type Recorded } from './recording';
import { MICRO, wholeNoid } from './seen';

/** The network can still replace this many of its newest blocks. */
const TIP_BLOCKS = 18n;
const NOTE_LENGTH = 80;
/** Nobody has read the whole state here, so a hidden slot stays possible. */
const DEPTH = { full: false, whole: 0, size: '' };
const ALL = 'all';

type View = Pick<SheetProps, 'said' | 'saidInk' | 'found' | 'foundInk' | 'note' | 'big' | 'stale' | 'facts' | 'proof'> & { rows?: SheetRow[] };

/** Checks an address once. Mount it again to check again. */
export function AddressScreen({ engine, tip, arg: address, store, recorded = null }: ScreenProps & { recorded?: Recorded | null }) {
  const [outcome, setOutcome] = useState<Outcome<AddressResult> | null>(null);
  const [chosen, choose] = useState(ALL);
  const [noting, setNoting] = useState(false);
  const newest = tip?.block.block?.height ?? 0n;
  // What was known before the server was asked. A block that comes later does not make its answer a late one.
  const [known] = useState(newest);
  const now = useClock(recorded);
  const watched = useSyncExternalStore(store.subscribe, store.lists).watch.find((one) => one.address === address);

  useEffect(() => {
    let current = true;
    void engine.checkAddress(address).then((answer) => {
      if (current) setOutcome(answer);
    });
    return () => {
      current = false;
    };
  }, [engine, address]);

  const { rows, ...view } = !outcome ? (recorded ? { ...COUNTING, said: 'The recording is read\nfor this address.' } : COUNTING) : outcome.ok ? judged(outcome.value, { chosen, known, newest, now })
    : recorded && isNotRecorded(outcome.code) ? NOT_RECORDED : failed(failureOf(outcome.code, recorded !== null));
  const others = addressRows(recorded, address);

  const watch = () => {
    if (!watched) return setNoting(!noting);
    setNoting(false);
    if (store.keep({ watch: store.lists().watch.filter((one) => one.address !== address) }) === 'full') throw { said: 'No room left' };
  };
  const groups: (SheetGroup | false)[] = [
    {
      before: (
        <div className="tools">
          <h2 className="whole" data-ink="proven">{address}</h2>
          <CopyAction id="copy" label="Copy it" text={address} />
          <Action id="watch" label={watched ? 'Stop watching it' : 'Watch it'} run={watch} />
          <ProofAction />
        </div>
      ),
      name: 'About the address',
      rows: watched && [{
        id: 'who', still: true, name: 'Who is it?', nameInk: 'grey', ink: 'device',
        cells: [{ text: watched.note || 'You watch it, without a note.', span: 3 }, { text: 'your own list', ink: 'grey' }],
      }],
    },
    rows !== undefined && {
      before: <div className="tools"><h2>What lies here</h2></div>,
      name: 'What lies here',
      rows,
    },
    others.length > 0 && {
      before: <div className="tools"><h2>Addresses in the recorded data</h2></div>,
      name: 'Addresses in the recorded data',
      rows: others,
    },
  ];
  const form = noting && <NoteForm key="note" address={address} store={store} close={() => setNoting(false)} />;
  return <Sheet {...view} extra={form} groups={groups} chosen={chosen} choose={choose} />;
}

// ---------------------------------------------------------------- what the sheet says

const COUNTING: View = {
  said: 'The server is asked\nwhat this address holds.', saidInk: 'grey',
  found: words(false, '', DEPTH),
  big: { number: '', label: 'Not known yet' },
};

/** Nothing was checked, so this says nothing about the address. */
const failed = (why: string): View => ({ said: why, saidInk: 'grey', found: 'Nothing was checked.\nSend it again to retry.' });

/** Nobody has looked at it: it may hold anything. */
const NOT_RECORDED: View = { said: 'This address is not\nin the recorded data.', saidInk: 'grey', found: 'It cannot be checked yet.\nThe addresses below can be.', foundInk: 'grey' };

interface Around {
  chosen: string;
  known: bigint;
  newest: bigint;
  /** `null` in recorded data. */
  now: bigint | null;
}

function judged({ coins: verdict, trust, serverTip }: AddressResult, { chosen, known, newest, now }: Around): View {
  const { status, reason, block, facts: held } = verdict;
  const verified = status === 'verified', forged = status === 'rejected';
  const server = now === null ? 'The recording' : 'The server';
  const late = now !== null && block !== null && block.height < known ? known - block.height : 0n;
  const proven = verified && late === 0n, ink = proven ? 'proven' : 'server';
  const age = block && now !== null ? now - block.time : null;
  const old = age !== null && age > OLD_BLOCK_SECONDS;
  const nothing = held?.coins.length === 0;

  const note = [
    reason === 'no_coins_named' ? `${server} named no coins at this address.` : reason && REASON_TEXT[reason],
    now !== null && block && serverTip > block.height && `The server reports a newer tip: block ${formatCount(serverTip)}.`,
    old && OLD_BLOCK_TEXT,
  ].filter(Boolean).join(' ');

  const last = serverTip > newest ? serverTip : newest;
  // An old block is not at the tip, whatever the server calls its tip: the network does not stand still for an hour.
  const atTip = now !== null && block && !old && late === 0n && last - block.height < TIP_BLOCKS;
  const facts: SheetFact[] = [
    { name: 'Block', ...(block ? { text: `${formatCount(block.height)}, ${age === null ? formatDate(block.time) : formatAge(age)}${atTip ? ', at tip' : ''}`, ink } : { text: null }) },
    ...(trust ? [{ name: 'Chain', ...chainFact(trust, proven) }] : []),
  ];
  const proof = proofOf(verdict, trust, ink, now === null);

  if (!held) {
    const answered = `${server} ${now === null ? 'has' : 'sent'} an answer\nabout this address.`;
    return forged
      ? { said: answered, found: 'It did not pass the check\nof your device.', foundInk: 'proven', note, facts, proof }
      : { said: answered, found: 'Your device could not\ncheck it.', note, facts: [{ name: 'Amount', text: null }, ...facts], proof };
  }

  const one = held.coins.find((coin) => String(coin.slotIndex) === chosen);
  const amount = one?.value ?? held.total, count = held.coins.length;
  const what = one ? 'slot' : 'address';
  const much = amount % MICRO ? 'this much NOID and a fraction.' : 'this much NOID.';
  return {
    said: nothing ? `${server} says\nthis address is empty.` : proven ? `This ${what} holds\n${much}` : `${server} says this ${what}\nholds ${much}`,
    found: late ? `Your device knows a later block.\nThe server is ${formatMany(late, 'block')} behind.`
      : nothing ? 'Your device cannot prove it\nwithout the whole state.'
      : !proven ? 'Your device could not\nprove it.'
      : one ? 'Your device checked its path\nto the state root.'
      : words(true, count === 1 ? 'the slot' : count === 2 ? 'both slots' : `all ${formatCount(count)} slots`, DEPTH),
    note,
    big: { number: wholeNoid(amount), label: formatNoid(amount), proven, share: one || !proven ? 0 : share(true, 0, DEPTH) },
    stale: late > 0n,
    facts: [
      { name: 'Amount', text: formatNoid(amount), ink },
      { name: 'Slots', text: nothing ? 'none' : `${formatCount(count)}, ${proven ? 'all proven' : late ? 'proven at an older block' : 'not proven'}`, ink },
      ...facts,
      { name: 'Nothing hidden', text: sourced(CAVEAT_TEXT.coins_may_be_withheld, now === null), ink: 'grey' },
    ],
    proof,
    rows: nothing ? undefined : [
      { id: ALL, name: 'Everything', number: wholeNoid(held.total), ink, bare: true, cells: [{ text: formatMany(count, 'slot'), ink: 'grey' }, '', ''] },
      ...held.coins.map((coin): SheetRow => ({
        id: String(coin.slotIndex), name: `Slot ${formatCount(coin.slotIndex)}`, number: wholeNoid(coin.value), ink, bare: true, cells: [formatNoid(coin.value), '', ''],
      })),
    ],
  };
}

/** What the blocks rest on. A checkpoint is the word of whoever signed it. */
const chainFact = (trust: Trust, proven: boolean): { text: string; ink: 'proven' | 'server' } =>
  trust.kind === 'history_step'
    ? { text: 'From block 0. No server was trusted.', ink: proven ? 'proven' : 'server' }
    : { text: `Checkpoint ${formatCount(trust.height)}, signed by ${trust.publisher}`, ink: 'server' };

function proofOf({ status, block, checked, notChecked, facts }: AddressResult['coins'], trust: Trust | null, ink: 'proven' | 'server', recorded: boolean): SheetProps['proof'] {
  const sent: SheetLine[] = [
    ...(facts ? [{ name: 'Slots', text: facts.coins.length ? `${formatCount(facts.coins.length)} with their paths` : 'none', ink }] : []),
    ...(block ? [{ name: 'Block', text: formatCount(block.height), ink }, { name: 'Its hash', text: block.hash, ink }] : []),
    ...(trust?.kind === 'checkpoint'
      ? [{ name: 'Checkpoint', text: `block ${formatCount(trust.height)}, signed by ${trust.publisher}, published ${formatTime(trust.publishedAt)}`, ink: 'server' as const }]
      : []),
  ];
  // The checks of a failed answer are listed too, and nobody says there which of them it passed.
  const passed = status === 'verified' || status === 'well_formed';
  const done: SheetLine[] = [
    ...checked.map((code): SheetLine => ({ name: CHECK_TEXT[code], text: passed ? 'holds' : 'looked at', ink: ink === 'proven' ? ink : 'device' })),
    ...notChecked.map((code): SheetLine => ({ name: 'Not proven', text: sourced(CAVEAT_TEXT[code], recorded), ink: 'grey' })),
  ];
  return sent.length + done.length ? { sent, checked: done, source: recorded ? IN_RECORDING : undefined } : undefined;
}

// ---------------------------------------------------------------- the watch list

function NoteForm({ address, store, close }: { address: string; close: () => void } & Pick<ScreenProps, 'store'>) {
  const [note, setNote] = useState('');
  const [answer, setAnswer] = useState('');
  const write = (text: string, said = '') => {
    setNote(text);
    setAnswer(said);
  };
  const add = (event: FormEvent) => {
    event.preventDefault();
    const others = store.lists().watch.filter((one) => one.address !== address);
    const kept = store.keep({ watch: [...others, { address, note: note.trim() }] });
    if (kept === 'kept') close();
    else setAnswer(kept === 'until_closed' ? 'It is watched until you close this page.' : 'This browser has no room left.');
  };
  return (
    <form className="add" onSubmit={add}>
      <Field
        hint="Whose address is it? A note only you can see" thin="A note only you can see" autoFocus
        value={note} onChange={(event) => write(event.target.value)} onSecret={() => write('', SECRET_TEXT)} maxLength={NOTE_LENGTH}
      />
      <Action id="add" type="submit" label="Add it" />
      <p role="status">{answer}</p>
    </form>
  );
}

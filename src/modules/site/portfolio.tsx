// How much do I have? Every address the reader watches.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import type { Trust } from '../../contracts';
import {
  Action, CopyAction, Field, ProofAction, Sheet, formatAge, formatAmount, formatCount, formatDay, formatMany, formatNoid, formatTook, readInput,
  shortAddress, shortRoot, useNow, type ScreenProps, type SheetFact, type SheetProps, type SheetRow,
} from '../../ui';
import { sure, words } from '../../ui/depth';
import { REASON_TEXT, STATUS_TEXT } from '../../ui/text';
import { FAILURE_TEXT } from './failure';
import { atOneBlock, createPlaces, isVerified, newest, type Answer, type Seen } from './places';

type Lists = ReturnType<ScreenProps['store']['lists']>;
type Place = Lists['watch'][number];

const ALL = 'all';
const LONGEST_NOTE = 24;
const MICRO = 1_000_000n;
// This device cannot read the whole state yet, so there is no choice of a full check and the sentence says what is open.
const FAST = { full: false, whole: 0, size: '' };
const CHECKING = words(false, '', FAST);
const CLEARED = 'That looks like a secret key. It is cleared.';
const FULL = 'This browser has no room left. Nothing was changed.';

const isSecret = (text: string) => readInput(text).kind === 'secret';
const nameOf = ({ address, note }: Place) => note || shortAddress(address);
/** The drawn number has no fraction. The exact amount stands among the facts. */
const wholeNoid = (micro: bigint) => formatCount(micro / MICRO);
const coinsOf = (answer?: Answer) => (answer?.ok && isVerified(answer) ? answer.value.coins.facts : null);
/** The server is behind a block that is known here, or the last check failed: what was proven may be over. */
const isStale = ({ lost, behind }: Seen) => lost !== null || behind > 0n;
/** The server named no coins. Only the whole state could prove that there are none. */
const isEmpty = (answer?: Answer) => answer?.ok === true && answer.value.coins.reason === 'no_coins_named';

/** Why an address that was asked for is not proven. */
function whyNot(answer: Answer): string {
  if (!answer.ok) return answer.code === 'server_down' ? 'The server does not answer.' : FAILURE_TEXT[answer.code];
  const { reason, status } = answer.value.coins;
  return reason ? REASON_TEXT[reason] : `${STATUS_TEXT[status]}.`;
}

function rooted(trust: Trust | null, height: bigint): string {
  const block = `belongs to block ${formatCount(height)}`;
  if (trust?.kind === 'history_step') return `${block}, checked from block 0`;
  if (trust) return `${block}, checked from block ${formatCount(trust.height)}: a checkpoint signed by ${trust.publisher} on ${formatDay(trust.publishedAt, true)}`;
  return block;
}

type Said = Pick<SheetProps, 'said' | 'saidInk' | 'found' | 'foundInk'>;

/** The two sentences. `places` is everything or the chosen one. */
function sentences(places: readonly Place[], one: boolean, seen: Seen, proven: boolean, total: bigint): Said {
  const { answers } = seen;
  const many = places.length > 1;
  const who = one && places[0] ? `“${nameOf(places[0])}”` : `your ${many ? formatMany(places.length, 'place') : 'only place'}`;
  const hold = many ? 'hold' : 'holds';
  const open = places.filter(({ address }) => !isVerified(answers.get(address)));

  if (open.length === 0) {
    const said = `The server said ${who} ${hold}\nthis much NOID.`;
    if (seen.lost === 'server_down') return { said, found: 'It does not answer now,\nso your device cannot check it.' };
    if (seen.lost) return { said, found: `${FAILURE_TEXT[seen.lost]}\nThis is from the last check.` };
    if (seen.behind) return { said: said.replace('said', 'says'), found: `Your device knows a later block.\nThe server is ${formatMany(seen.behind, 'block')} behind.` };
    if (proven) return { said: `${who.replace(/^your/, 'Your')} ${hold}\nthis much NOID.`, found: words(true, 'every slot', FAST) };
    return { said: said.replace('said', 'says'), found: seen.checking ? CHECKING : 'The blocks kept changing,\nso this is not the sum of one block.' };
  }

  const known = total > 0n;
  const atLeast = `${who.replace(/^your/, 'Your')} ${hold}\nat least this much NOID.`;
  if (open.some(({ address }) => !answers.has(address))) {
    return { said: known ? atLeast : `The server is asked\nwhat ${who} ${hold}.`, found: CHECKING };
  }
  if (open.every(({ address }) => isEmpty(answers.get(address))) && !known) {
    return { said: `The server says ${who}\n${hold} nothing.`, found: 'Your device cannot prove it\nwithout the whole state.' };
  }
  const isLie = ({ address }: Place) => {
    const answer = answers.get(address);
    return answer?.ok === true && answer.value.coins.status === 'rejected';
  };
  // A false proof is told before anything else that went wrong.
  const first = open.find(isLie) ?? open.find(({ address }) => !isEmpty(answers.get(address))) ?? open[0]!;
  const answer = answers.get(first.address)!;
  const lie = isLie(first);
  const why = whyNot(answer);
  if (known) {
    const rest = open.length - 1;
    const said = seen.lost ? `The server said ${who} ${hold}\nat least this much NOID.` : atLeast;
    return { said, found: `“${nameOf(first)}”${rest ? ` and ${formatCount(rest)} more are` : ' is'} not in it.\n${why}`, foundInk: lie ? 'proven' : 'device' };
  }
  if (lie) return { said: `The server sent a false proof\nof what “${nameOf(first)}” holds.`, found: why, foundInk: 'proven' };
  return { said: `Nobody has proven yet\nwhat ${who} ${hold}.`, saidInk: 'grey', found: why };
}

/** The number, its words and what it rests on, for everything or for the chosen address. */
function view(places: readonly Place[], one: boolean, seen: Seen, now: bigint): SheetProps {
  const list = places.map(({ address }) => seen.answers.get(address));
  const done = list.filter((answer) => isVerified(answer));
  const coins = done.flatMap((answer) => coinsOf(answer)?.coins ?? []);
  const total = done.reduce((sum, answer) => sum + (coinsOf(answer)?.total ?? 0n), 0n);
  const stale = isStale(seen);
  const proven = sure(atOneBlock(seen.answers, places.map(({ address }) => address)), FAST);
  const ink = proven && !stale ? 'proven' : 'server';
  const told = done.length > 0;
  const waits = list.includes(undefined);
  const unknown = waits ? ({ text: '', ink: 'grey' } as const) : { text: null };
  const number = told || list.every(isEmpty) ? wholeNoid(total) : '';

  const last = newest(new Map(places.flatMap(({ address }) => {
    const answer = seen.answers.get(address);
    return answer && isVerified(answer) ? [[address, answer]] : [];
  })));
  const trust = done.find((answer) => answer?.ok && answer.value.coins.block?.hash === last?.hash);
  const facts: SheetFact[] = [
    { name: 'Exactly', ...(told ? { text: formatNoid(total), ink } : unknown) },
    { name: 'Slots', ...(told ? { text: `${formatCount(coins.length)}, ${proven ? 'all proven' : `in ${formatCount(done.length)} of ${formatMany(list.length, 'place')}`}`, ink } : unknown) },
    { name: 'Seen at', ...(last ? { text: `block ${formatCount(last.height)}, ${formatAge(now - last.time)}`, ink } : unknown) },
  ];
  // The number fills with black while the addresses are checked. What is still open after that leaves all of it olive.
  return {
    ...sentences(places, one, seen, proven, total),
    big: { number, label: number ? formatNoid(total) : 'The amount is not known', proven, share: waits ? done.length / list.length : 0 },
    stale,
    facts,
    proof: last ? {
      sent: [
        { name: 'Slots', text: `${formatCount(coins.length)} with their paths`, ink },
        { name: 'Block', text: `${formatCount(last.height)}, ${shortRoot(last.hash)}`, ink },
      ],
      checked: [
        { name: 'Paths', text: proven ? `all ${formatCount(coins.length)} end at the state root of the block` : 'not all of them at one block', ink: proven ? ink : 'device' },
        { name: 'State root', text: rooted(trust?.ok ? trust.value.trust : null, last.height), ink },
        { name: 'Nothing hidden', text: 'only the whole state could tell', ink: 'device' },
        { name: 'Time', text: `${formatTook(done.reduce((sum, answer) => sum + (answer?.took ?? 0), 0))} with the network`, ink: 'device' },
      ],
    } : undefined,
  };
}

const NO_PLACE: SheetProps = {
  said: 'You watch\nno address yet.',
  saidInk: 'grey',
  found: 'Add one below. It stays in this browser,\nand nobody learns about it.',
  foundInk: 'device',
  big: { number: '0', mine: true },
};

/** What stands at the end of a row that is not chosen. */
function aside(answer?: Answer): string {
  const facts = coinsOf(answer);
  if (facts) return facts.total % MICRO ? `exactly ${formatAmount(facts.total)}` : '';
  if (!answer) return '';
  if (!answer.ok) return answer.code === 'server_down' ? 'It does not answer.' : FAILURE_TEXT[answer.code];
  if (isEmpty(answer)) return 'Nothing proves it is empty.';
  return answer.value.coins.status === 'rejected' ? 'Its proof is false.' : 'Not checked.';
}

export function PortfolioScreen({ engine, tip, store }: ScreenProps) {
  const lists = useSyncExternalStore(store.subscribe, store.lists);
  const { watch } = lists;
  const [places] = useState(() => createPlaces(engine));
  const seen = useSyncExternalStore(places.subscribe, places.seen);
  useEffect(() => places.watch(watch.map(({ address }) => address)), [places, watch]);
  useEffect(() => {
    if (tip) places.tip(tip);
  }, [places, tip]);

  const now = useNow();
  const [picked, choose] = useState(ALL);
  const [asks, setAsks] = useState<'erase' | Place | null>(null);
  const one = watch.find(({ address }) => address === picked);
  const chosen = one ? picked : ALL;

  // What was pressed is gone with its row, so the focus goes to what stands first.
  const settle = (act: () => void) => {
    flushSync(() => {
      act();
      setAsks(null);
      choose(ALL);
    });
    (document.getElementById(`row-${ALL}`) ?? document.getElementById('new-address'))?.focus();
  };
  const remove = (place: Place) => settle(() => void store.keep({ watch: store.lists().watch.filter(({ address }) => address !== place.address) }));
  const keepAll = () => {
    setAsks(null);
    document.getElementById('erase')?.focus();
  };
  const rename = (place: Place, note: string) => {
    if (!note || store.keep({ watch: store.lists().watch.map((w) => (w.address === place.address ? { ...w, note } : w)) }) !== 'full') return setAsks(null);
    return FULL;
  };

  const stale = isStale(seen);
  const row = (place: Place): SheetRow => {
    const { address } = place, answer = seen.answers.get(address), facts = coinsOf(answer);
    const tools = (
      <span className="tools-in">
        <Action label="Open" href={`#address-${address}`} />
        <Action label="Rename" run={() => setAsks(place)} />
        <Action label="Remove" run={() => remove(place)} />
      </span>
    );
    return {
      id: address,
      name: nameOf(place),
      number: facts ? wholeNoid(facts.total) : isEmpty(answer) ? '0' : '',
      ink: facts && !stale ? 'proven' : 'server',
      cells: [
        { text: <CopyAction className="act address" title="Copy the address" label={shortAddress(address)} text={address} /> },
        facts ? formatMany(facts.coins.length, 'slot') : '',
        { text: chosen === address ? tools : aside(answer), ink: 'grey' },
      ],
    };
  };
  const all = view(watch, false, seen, now);
  const slots = watch.reduce((sum, { address }) => sum + (coinsOf(seen.answers.get(address))?.coins.length ?? 0), 0);
  const together: SheetRow = {
    id: ALL,
    name: 'All together',
    number: String(all.big?.number ?? ''),
    ink: all.big?.proven && !stale ? 'proven' : 'server',
    cells: [{ text: formatMany(watch.length, 'address', 'addresses'), ink: 'grey' }, slots ? formatMany(slots, 'slot') : '', ''],
  };
  // It stays while the addresses are asked again, and the focus with it.
  const asked = watch.every(({ address }) => seen.answers.has(address));
  const missing = asked && (stale || watch.some(({ address }) => seen.answers.get(address)?.ok === false));
  const kept = [
    [watch.length, 'address', 'addresses'], [lists.contracts.length, 'contract', 'contracts'], [lists.receipts.length, 'receipt', 'receipts'],
  ] as const;
  const keeps = kept.filter(([count]) => count > 0).map(([count, word, more]) => formatMany(count, word, more)).join(', ');

  return (
    <>
      <h1 className="sr">Portfolio</h1>
      <Sheet
        {...(watch.length === 0 ? NO_PLACE : one ? view([one], true, seen, now) : all)}
        extra={asks && asks !== 'erase' && <Rename key={asks.address} note={asks.note} keep={(note) => rename(asks, note)} />}
        chosen={chosen}
        choose={(id) => {
          choose(id);
          setAsks(null);
        }}
        groups={[
          {
            before: (
              <div className="tools">
                <h2>Places</h2>
                {missing && <AskAgain run={places.again} busy={seen.checking} />}
                <ProofAction />
              </div>
            ),
            name: 'Places',
            rows: watch.length > 0 ? [together, ...watch.map(row)] : undefined,
            after: <Add store={store} />,
          },
          keeps !== '' && {
            before: (
              <div className="tools" style={{ marginTop: 40 }}>
                <h2>Only this browser keeps it</h2>
                <Action id="erase" label="Erase everything" run={() => setAsks('erase')} />
              </div>
            ),
            after: asks === 'erase' && <Erase what={keeps} erase={() => settle(store.clear)} keep={keepAll} />,
          },
        ]}
      />
    </>
  );
}

function AskAgain({ run, busy }: { run: () => unknown; busy: boolean }) {
  // It goes away once everything is answered. This runs while it is still on the page, so its focus can be handed on.
  useLayoutEffect(() => () => {
    if (document.activeElement?.id === 'ask-again') document.getElementById(`row-${ALL}`)?.focus({ preventScroll: true });
  }, []);
  return <Action id="ask-again" label="Ask again" run={run} aria-disabled={busy} />;
}

function Add({ store }: Pick<ScreenProps, 'store'>) {
  const [text, setText] = useState('');
  const [said, say] = useState('');
  const write = (value: string) => {
    const secret = isSecret(value);
    setText(secret ? '' : value);
    say(secret ? CLEARED : '');
  };
  const add = () => {
    const [first = '', ...name] = text.trim().split(/[\s,]+/);
    const input = readInput(first);
    if (input.kind !== 'address') return say('An address begins with o1 and has 60 letters.');
    const { address } = input, { watch } = store.lists();
    if (watch.some((place) => place.address === address)) return say('You already watch this one.');
    const kept = store.keep({ watch: [...watch, { address, note: name.join(' ').slice(0, LONGEST_NOTE) || shortAddress(address) }] });
    if (kept === 'full') return say(FULL);
    setText('');
    say(kept === 'until_closed' ? 'This browser keeps nothing for us. The list is here until you close the page.' : '');
  };
  return (
    <form className="add" onSubmit={(event) => { event.preventDefault(); add(); }}>
      <Field
        id="new-address" hint="Add an address, and a name for it if you like" thin="Another address and a name"
        value={text} onChange={(event) => write(event.target.value)}
      />
      <Action type="submit" id="add" label="Watch it" />
      <p role="status">{said}</p>
    </form>
  );
}

/** `keep` answers with what went wrong. */
function Rename({ note, keep }: { note: string; keep: (note: string) => string | void }) {
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(note);
  const [said, say] = useState('');
  useLayoutEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const write = (value: string) => {
    const secret = isSecret(value);
    setText(secret ? '' : value.slice(0, LONGEST_NOTE));
    say(secret ? CLEARED : '');
  };
  return (
    <form className="ask" onSubmit={(event) => { event.preventDefault(); say(keep(text.trim()) ?? ''); }}>
      <Field ref={input} hint="A name for this address" value={text} onChange={(event) => write(event.target.value)} />
      <Action type="submit" label="Keep the name" />
      <p role="status">{said}</p>
    </form>
  );
}

function Erase({ what, erase, keep }: { what: string; erase: () => void; keep: () => void }) {
  const form = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => form.current?.querySelector('button')?.focus(), []);
  return (
    <form className="ask" aria-label="Erase everything" ref={form} onSubmit={(event) => { event.preventDefault(); erase(); }}>
      <span data-ink="device">Erase {what}? Nobody can bring it back.</span>
      <Action label="Keep it" run={keep} />
      <Action type="submit" label="Yes, erase it" />
    </form>
  );
}

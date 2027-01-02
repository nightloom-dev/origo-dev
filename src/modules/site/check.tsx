// Is this the real chain, and is this its last block? The first screen answers before anybody asks.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { TIP_STAGES, type FailureCode, type TipResult, type TipStage, type Trust } from '../../contracts';
import {
  Action, CAVEAT_TEXT, CHECK_TEXT, OLD_BLOCK_SECONDS, ProofAction, REASON_TEXT, ShareCard, Sheet, cardOf, formatAge,
  formatCount, formatDate, formatDay, formatMany, formatSize, formatTook, shortRoot, sourced, type CardWords, type ScreenProps, type SheetFact, type SheetGroup, type SheetLine, type SheetProps,
} from '../../ui';
import { calm } from '../../ui/motion';
import type { Live } from './chain';
import { FAILURE_TEXT, IN_RECORDING, failureOf } from './failure';
import { crossPage, type Plate } from './plate';
import { addressRows, useClock, type Recorded } from './recording';

/** Only what this site can really do with no address. */
const startsWith = (card: ReactNode, recorded: Recorded | null): SheetGroup => ({
  before: (
    <div className="tools">
      <h2>No address at hand? Start with one of these.</h2>
      {card}
      <ProofAction />
    </div>
  ),
  name: 'Where to start',
  rows: [
    ...addressRows(recorded),
    { id: 'receipt', href: '#receipts', name: 'A receipt', cells: [{ text: 'Open its file. Your device reads it, and the file is sent nowhere.', ink: 'grey', span: 3 }] },
    { id: 'contract', href: '#contract', name: 'A contract', cells: [{ text: 'Open its file, and your device compares the rules with the address.', ink: 'grey', span: 3 }] },
  ],
});

/** The newest block, checked from the moment the page opens. `again`: the reader comes back to it. */
export function CheckScreen({ engine, live, again, recorded }: ScreenProps & { live: Live; again: boolean; recorded: Recorded | null }) {
  const now = useClock(recorded);
  // The plate crosses the page once: only when the reader is here from the start of the very first check. Without a network
  // no check starts, so there is nothing for it to show.
  const [covering, setCovering] = useState(() => !again && live.last === null && live.stage === 0 && live.online && !calm());
  const [poster, setPoster] = useState(covering ? 1 : 0);
  const plate = useRef<Plate>(null);
  const size = useVerifier(engine);

  const begin = useEffectEvent(() => {
    if (covering) plate.current = crossPage({ poster: setPoster, covered: () => setCovering(false) });
  });
  useLayoutEffect(() => {
    begin();
    return () => {
      plate.current?.drop();
      plate.current = null;
    };
  }, []);
  useEffect(() => {
    if (live.stage > 0) plate.current?.reach(live.stage);
  }, [live.stage]);
  useEffect(() => {
    if (!live.last) return;
    if (live.last.ok && live.last.value.block.status === 'verified') void plate.current?.finish();
    else plate.current?.away();
  }, [live.last]);
  useEffect(() => {
    if (!live.online) plate.current?.away();
  }, [live.online]);

  // The words are taken at the press: the next block does not change a picture that is already made.
  const [card, setCard] = useState<CardWords | null>(null);
  const sheet = view(live, covering, now, size);
  // Only for a block that stands in black, and for the moment when a newer one is about to take its place.
  const sure = !covering && !sheet.stale && live.last?.ok && live.last.value.block.status === 'verified';
  const words = sure && live.tip ? cardOf(live.tip, recorded !== null) : null;
  const make = words && <Action id="card" label="Make a card for X" run={() => setCard(card?.number === words.number ? null : words)} />;

  return (
    <Sheet
      tall={.33} poster={poster} {...sheet} groups={[startsWith(make, recorded)]}
      extra={card && <ShareCard key={card.number} card={card} close={() => setCard(null)} />}
    />
  );
}

/** The size of the verifier once it runs on this device. */
function useVerifier(engine: ScreenProps['engine']) {
  const [size, setSize] = useState<number>();
  useEffect(() => {
    let current = true;
    void engine.ready().then((outcome) => {
      if (current && outcome.ok) setSize(outcome.value.wasmBytes);
    });
    return () => {
      current = false;
    };
  }, [engine]);
  return size;
}

// ---------------------------------------------------------------- what is known, in words

const UNANSWERED = 'The server says\nthis is the latest block.';
const LAST_RECORDED = 'This is the last block\nof the recording.';
const heightOf = (tip: TipResult) => tip.block.block?.height ?? tip.serverTip;

/** `now` is `null` in recorded data. Nobody is behind there, and no later block will come. */
function view(live: Live, covering: boolean, now: bigint | null, size?: number): SheetProps {
  const { said, tip, last, online, stage } = live;
  const answer = last?.ok ? last.value : null;
  const verified = answer?.block.status === 'verified' ? answer : null;
  const fresh = verified && (!tip || heightOf(verified) > heightOf(tip));

  // The network comes first: without it nothing that follows can change.
  if (!online && !(now === null && tip)) {
    if (!tip) return empty(now, 'There is no network,\nso there is no block to check.', 'The verifier is on your device.\nA receipt still works.');
    return { ...sheetOf(tip, now, true), said: 'This was the latest block\nwhen the network went away.' };
  }
  if (covering || !last || fresh) return computing(verified, said, stage, now);
  if (!last.ok) return failed(last.code, tip, now, size);
  if (!verified) return refused(last.value, tip, now);
  if (!tip) return computing(verified, said, stage, now);
  if (now === null) return sheetOf(tip, now, true);

  if (verified.serverTip < heightOf(tip)) {
    return {
      ...sheetOf(tip, now, false),
      said: 'The server says an earlier block\nis the latest.',
      found: `Your device knows this later one.\nThe server is ${formatMany(heightOf(tip) - verified.serverTip, 'block')} behind.`,
      stale: true,
    };
  }
  const sheet = sheetOf(tip, now, true);
  if (verified.serverTip === heightOf(tip)) return sheet;
  return { ...sheet, said: 'The server speaks of a later block,\nbut it has shown only this one.', saidInk: 'server' };
}

/** Real progress only: the name of the stage that runs now is in the ink of the device. */
function computing(answer: TipResult | null, said: bigint | null, stage: number, now: bigint | null): SheetProps {
  return {
    said: now === null ? LAST_RECORDED : said === null ? 'The server is asked\nfor its latest block.' : UNANSWERED,
    found: 'Your device is checking\nevery header up to it.',
    big: { number: said === null ? '' : formatCount(said), label: said === null ? 'No block yet' : undefined, keep: true },
    facts: factsOf(answer, now, false, answer ? undefined : TIP_STAGES[stage]),
  };
}

/** A checked block with everything it rests on. `proven` is false when the server has given a reason to doubt its age. */
function sheetOf(tip: TipResult, now: bigint | null, proven: boolean): SheetProps {
  const { trust, cost } = tip;
  const age = now === null ? 0n : now - (tip.block.block?.time ?? now);
  const whole = trust?.kind === 'history_step';
  const from = whole ? ',\nstarting from block 0.' : trust ? '\nfrom a signed checkpoint.' : '.';
  return {
    said: now === null ? LAST_RECORDED : whole ? 'This is the latest block.\nNo server was trusted for it.' : 'This is the latest block\nthe server has shown.',
    found: `Your device checked it in ${formatTook(cost.milliseconds)}${from}`,
    note: age > OLD_BLOCK_SECONDS ? `This block is from ${formatAge(age)}. Anything that happened after it is not shown here.` : '',
    noteInk: 'server',
    big: { number: formatCount(heightOf(tip)), proven, keep: proven },
    facts: factsOf(tip, now, proven),
    proof: proofOf(tip, proven, now === null),
  };
}

/** The answer came, and this device does not agree with it or cannot tell. Only the first one is a forgery. */
function refused(answer: TipResult, tip: TipResult | null, now: bigint | null): SheetProps {
  const { status, reason } = answer.block;
  const number = formatCount(answer.serverTip);
  const forged = status === 'rejected';
  const only = tip ? `The last one it checked is ${formatCount(heightOf(tip))}.` : 'It is forged or damaged.';
  return {
    said: now === null ? `The recording says it ends\nwith block ${number}.` : forged ? `The server says the latest block\nis ${number}.` : UNANSWERED,
    found: forged ? `Your device found no such block.\n${only}` : 'Your device could not confirm it,\nso it stays the word of the ' + (now === null ? 'recording.' : 'server.'),
    foundInk: forged ? 'proven' : 'device',
    note: reason ? REASON_TEXT[reason] : '',
    noteInk: 'device',
    big: forged ? { number, truth: '' } : { number },
    facts: factsOf(answer, now, false),
    proof: proofOf(answer, false, now === null),
  };
}

/** Nothing was checked this time, and that says nothing about the chain. */
function failed(code: FailureCode, tip: TipResult | null, now: bigint | null, size?: number): SheetProps {
  const ours = code === 'core_failed';
  if (tip) {
    return {
      ...sheetOf(tip, now, false),
      said: 'This was the latest block\nwhen your device last checked.',
      found: ours ? FAILURE_TEXT[code] : `${FAILURE_TEXT[code]}\nA later block may exist.`,
      stale: true,
    };
  }
  const note = size === undefined ? '' : `The verifier runs on this device (${formatSize(size)}).`;
  const next = now === null ? 'Reload the page to try again.' : 'Your device will try again.';
  return { ...empty(now, failureOf(code, now === null), `Nothing was checked.\n${next}`, ours ? 'device' : 'server'), note, noteInk: 'device' };
}

const empty = (now: bigint | null, said: string, found: string, saidInk: SheetProps['saidInk'] = 'device'): SheetProps => ({
  said, saidInk, found, big: { number: '', label: 'No block' }, facts: factsOf(null, now, false),
});

// ---------------------------------------------------------------- under the number

/** The facts of a checkpoint are our own: the design has those of a proof from block 0. */
function factsOf(answer: TipResult | null, now: bigint | null, proven: boolean, active?: TipStage): SheetFact[] {
  const ink = proven ? 'proven' : 'server';
  const block = answer?.block.block;
  const done = answer?.block.status === 'verified';
  const fact = (stage: TipStage, name: string, text: string | null): SheetFact => {
    const nameInk = stage === active ? 'device' : undefined;
    return text === null ? { name, nameInk, text } : { name, nameInk, text, ink };
  };
  const cost = answer && `${formatSize(answer.cost.bytes)}, ${formatTook(answer.cost.milliseconds)}`;
  return [
    fact('tip', 'Block', !answer ? '' : block ? `${shortRoot(block.hash)}, ${now === null ? formatDate(block.time) : formatAge(now - block.time)}` : null),
    fact('checkpoint', answer?.trust?.kind === 'history_step' ? 'History' : 'Checkpoint', !answer ? '' : answer.trust && describe(answer.trust)),
    fact('headers', 'Headers', !answer ? '' : done ? `${formatCount(answer.cost.headers)} checked` : null),
    fact('verified', 'Received and checked', cost ?? ''),
    now === null ? { name: 'Source', text: 'recorded data', ink: 'grey' } : { name: 'Server', text: window.location.host, ink: 'grey' },
  ];
}

const describe = (trust: Trust) =>
  trust.kind === 'history_step'
    ? `proven from block 0 to ${formatCount(trust.height)}`
    : `block ${formatCount(trust.height)}, ${formatDay(trust.publishedAt)}, signed by ${trust.publisher}`;

function proofOf({ block: verdict, trust, serverTip, cost }: TipResult, proven: boolean, recorded: boolean): SheetProps['proof'] {
  const ink = proven ? 'proven' : 'server';
  const holds = verdict.status === 'verified';
  const sent: SheetLine[] = [
    { name: recorded ? 'Last block' : 'Latest block', text: formatCount(serverTip), ink },
    { name: 'Headers', text: `${formatCount(cost.headers)}, the whole answer is ${formatSize(cost.bytes)}`, ink },
  ];
  if (verdict.block) sent.push({ name: 'Hash', text: verdict.block.hash, ink });
  if (trust?.kind === 'checkpoint') sent.push({ name: 'Checkpoint', text: describe(trust), ink });
  const checked: SheetLine[] = verdict.checked.map((code) => ({
    name: CHECK_TEXT[code], text: holds ? 'holds' : 'computed', ink: holds && proven ? 'proven' : 'device',
  }));
  checked.push({ name: 'Time', text: `${formatTook(cost.milliseconds)} on this device`, ink: 'device' });
  if (trust?.kind === 'history_step') checked.push({ name: 'Trusted servers', text: '0', ink: 'device' });
  return {
    source: recorded ? IN_RECORDING : undefined,
    sent,
    checked,
    after: (
      <>
        {trust?.kind === 'checkpoint' && (
          <p>Blocks before {formatCount(trust.height)} were not checked here. For them you rely on {trust.publisher}, who signed the checkpoint.</p>
        )}
        {verdict.notChecked.filter((code) => code !== 'trusts_checkpoint' && !(recorded && code === 'newer_blocks_may_be_withheld')).map((code) => <p key={code}>{sourced(CAVEAT_TEXT[code], recorded)}</p>)}
        {recorded
          ? <p>The recording ends here, and later blocks are not in it. This site sees your IP address and which of its addresses you open.</p>
          : <p>The server sees your IP address and every address you ask about. It can also keep a fresh block from you.</p>}
      </>
    ),
  };
}

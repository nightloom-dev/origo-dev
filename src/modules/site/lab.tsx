// Lie to your device: four ways to cheat an ordinary client, and below, who tells the truth at this moment.
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Lie, LieResult, Outcome } from '../../contracts';
import {
  Action, Choice, Field, ProofAction, SECRET_TEXT, Sheet, formatCount, formatMany, formatTook, readInput, type NumberHandle, type ScreenProps, type SheetRow,
} from '../../ui';
import { calm } from '../../ui/motion';
import type { Live } from './chain';
import { FAILURE_TEXT, failureOf, isNotRecorded } from './failure';
import './lab.css';
import { COMPUTING, LIES, LIE_IDS, asking, failed, viewOf, type LieId, type Need } from './lies';
import { useClock, type Recorded } from './recording';

const MICRO = 1_000_000n;
/** A number is played when the reader has stopped typing. */
const TYPED_MS = 420;
/** An honest answer waits a moment too, so that the ink is seen to come. */
const AGREE_MS = 520;
/** A receipt of a payment and a contract are far smaller. */
const MAX_FILE = 1024 * 1024;

type Things = { address: string; receipt: Uint8Array | null; contract: Uint8Array | null };

/** The lies as they stand on the page. The number of the reader comes after them. */
const ORDER: readonly (LieId | 'own')[] = [...LIE_IDS, 'own'];

const isLie = (arg: string): arg is LieId => Object.hasOwn(LIES, arg);

function lieOf(id: LieId, { address, receipt, contract }: Things, claim: bigint | null): Lie | null {
  switch (id) {
    case 'inflated-balance':
      return address ? { kind: 'inflated_balance', address, ...(claim === null ? {} : { said: claim }) } : null;
    case 'forged-receipt':
      return receipt && { kind: 'forged_receipt', file: receipt };
    case 'changed-terms':
      return contract && { kind: 'changed_terms', file: contract };
    case 'weaker-chain':
      return { kind: 'weaker_chain' };
  }
}

export function LabScreen({ engine, tip, arg, store, live, recorded }: ScreenProps & { live: Live; recorded: Recorded | null }) {
  const [id, setId] = useState<LieId>(isLie(arg) ? arg : 'inflated-balance');
  /** The number of the reader, in micro-NOID. */
  const [claim, setClaim] = useState<bigint | null>(null);
  const [typed, setTyped] = useState('');
  const [cleared, setCleared] = useState(false);
  // What the reader keeps here comes first: nothing has to be typed then.
  const [kept, setThings] = useState<Things>(() => {
    const { watch, receipts, contracts } = store.lists();
    return { address: watch[0]?.address ?? '', receipt: receipts[0]?.file ?? null, contract: contracts[0]?.file ?? null };
  });
  // Recorded data can be tried at once, without an address of the reader.
  const sample = recorded?.about?.addresses.find(({ coins }) => coins > 0)?.address ?? '';
  const things = useMemo(() => (kept.address ? kept : { ...kept, address: sample }), [kept, sample]);
  const [giving, setGiving] = useState(false);
  const [turn, setTurn] = useState(0);
  const newest = tip?.block.block?.height ?? 0n;
  const latest = useRef(newest);
  const [answer, setAnswer] = useState<{ outcome: Outcome<LieResult>; known: bigint } | null>(null);
  const [told, setTold] = useState(false);
  const now = useClock(recorded);
  const number = useRef<NumberHandle>(null);
  /** The number goes away at once and the next one comes with the answer, both from this side. */
  const side = useRef<NumberHandle['side']>(1);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    latest.current = newest;
  }, [newest]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const { needs, note } = LIES[id];
  const lie = lieOf(id, things, claim);
  const own = claim !== null;

  const at = own ? 'own' : id;
  const start = (next: LieId | 'own' = at) => {
    side.current = ORDER.indexOf(next) < ORDER.indexOf(at) ? -1 : 1;
    if (number.current) number.current.side = side.current;
    setAnswer(null);
    setTold(false);
    setTurn((last) => last + 1);
  };
  useEffect(() => {
    const now = lieOf(id, things, claim);
    if (!now) return;
    let current = true;
    const known = latest.current;
    void engine.playLie(now).then((outcome) => {
      if (!current) return;
      if (number.current) number.current.side = side.current;
      setAnswer({ outcome, known });
    });
    return () => {
      current = false;
    };
  }, [engine, id, things, claim, turn]);

  const played = answer?.outcome.ok ? answer.outcome.value.played : null;
  const honestly = played?.change.what === 'balance' && played.change.said === played.change.real;
  // A false number says by itself when its digit falls.
  const falls = played?.verdict.status === 'rejected' && !honestly;
  useEffect(() => {
    if (!played || falls) return;
    const wait = setTimeout(() => setTold(true), calm() ? 0 : AGREE_MS);
    return () => clearTimeout(wait);
  }, [played, falls]);

  const turnTo = (next: LieId) => {
    setId(next);
    // Replaced and not followed: the screen stays, and so does what the reader has given it.
    window.history.replaceState(window.history.state, '', `#lab-${next}`);
  };
  const write = (number: string, secret = false) => {
    clearTimeout(timer.current);
    setTyped(number);
    setCleared(secret);
  };
  const pick = (next: LieId) => {
    write('');
    setClaim(null);
    turnTo(next);
    setGiving(false);
    start(next);
  };
  const type = (text: string) => {
    const number = /^\d{0,7}(\.\d{0,6})?/.exec(text.replace(/[^\d.]/g, ''))?.[0] ?? '';
    write(number);
    if (!/\d/.test(number)) return;
    timer.current = setTimeout(() => {
      const [noid = '', fraction = ''] = number.split('.');
      turnTo('inflated-balance');
      setClaim(BigInt(noid || '0') * MICRO + BigInt(fraction.padEnd(6, '0')));
      start('own');
    }, TYPED_MS);
  };
  const give = (more: Partial<Things>) => {
    setThings((last) => ({ ...last, ...more }));
    setGiving(false);
    start();
  };

  const unknown = answer?.outcome.ok === false && isNotRecorded(answer.outcome.code);
  const view = !lie ? asking(needs ?? 'address')
    : !answer ? (recorded ? { ...COMPUTING, said: 'The real data is read\nfrom the recording.' } : COMPUTING)
    : !answer.outcome.ok ? failed(failureOf(answer.outcome.code, recorded !== null), unknown ? 'It cannot be checked yet.\nTry another one.' : undefined)
    : viewOf(lie.kind, answer.outcome.value, {
      own, told, now, known: answer.known, address: things.address,
      note: own ? `You are the lying server${recorded ? '' : ' now'}. Try to find a number that gets through.` : note,
    });
  const big = view.big && view.big.truth !== undefined ? { ...view.big, onFall: () => setTold(true) } : view.big;
  const stuck = !lie || unknown || (answer?.outcome.ok === true && !played) || (answer?.outcome.ok === false && answer.outcome.code === 'bad_address');

  return (
    <>
      <h1 className="sr">Lie lab</h1>
      <Sheet
        tall={.36} {...view} big={big} numberRef={number}
        captions={<><i /><Choice name="How to lie" options={LIE_IDS.map((value) => ({ value, label: LIES[value].label }))} value={id} pick={pick} /></>}
        extra={needs && (giving || stuck) && <GiveForm key={needs} need={needs} give={give} focus={giving} />}
        groups={[
          {
            before: (
              <div className="tools second">
                <form className="inline" onSubmit={(e) => e.preventDefault()}>
                  <Field
                    id="own-lie" hint="Or say a number of your own" inputMode="decimal"
                    value={typed} onChange={(e) => type(e.target.value)} onSecret={() => write('', true)}
                  />
                  <p role="status" data-ink="device">{cleared && SECRET_TEXT}</p>
                </form>
                {needs && lie && !stuck && <Action id="another" label={`Take another ${needs}`} run={() => setGiving(!giving)} />}
                {lie && <Action id="again" label="Play it again" run={() => start()} />}
                <ProofAction />
              </div>
            ),
          },
          // Nobody is asked while recorded data is shown.
          !recorded && {
            before: <div className="tools"><h2>Who tells the truth right now?</h2></div>,
            name: 'Who tells the truth right now?',
            head: ['Server', ['Checked in', 'checked in'], '', 'Your device says', 'Latest block'],
            rows: [serverRow(live)],
          },
        ]}
      />
    </>
  );
}

// ---------------------------------------------------------------- what the lie is made from

const HINTS: Record<Need, [hint: string, thin: string]> = {
  address: ['The address to lie about', 'An address'],
  receipt: ['Paste a receipt of a payment', 'Paste a receipt'],
  contract: ['Paste a contract', 'Paste a contract'],
};

/** An address or a file of the reader. A file is read on this device and sent nowhere. */
function GiveForm({ need, give, focus }: { need: Need; give: (more: Partial<Things>) => void; focus: boolean }) {
  const [text, setText] = useState('');
  const [told, tell] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const [hint, thin] = HINTS[need];

  const write = (next: string, answer = '') => {
    setText(next);
    tell(answer);
  };
  const take = (bytes: Uint8Array) => {
    if (readInput(bytes).kind === 'secret') write('', SECRET_TEXT);
    else give(need === 'receipt' ? { receipt: bytes } : { contract: bytes });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    if (need !== 'address') return take(new TextEncoder().encode(text.trim()));
    const input = readInput(text);
    if (input.kind === 'address') give({ address: input.address });
    else tell('This is not an address.');
  };
  const open = async (file: File) => {
    if (file.size > MAX_FILE) return tell(`This file is too big for a ${need}.`);
    take(new Uint8Array(await file.arrayBuffer()));
  };
  return (
    <form className="add give" onSubmit={submit}>
      <Field
        id="real" hint={hint} thin={thin} autoFocus={focus} value={text}
        onChange={(e) => write(e.target.value)} onSecret={() => write('', SECRET_TEXT)}
      />
      <Action id="give" type="submit" label="Lie about it" />
      {need !== 'address' && <Action id="give-file" label="Open its file" run={() => picker.current?.click()} />}
      {need !== 'address' && (
        <input
          ref={picker} type="file" hidden aria-label={`The file of a ${need}`}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void open(file);
          }}
        />
      )}
      <p role="status">{told}</p>
    </form>
  );
}

// ---------------------------------------------------------------- the server

/** The one server this page can ask. What it says about the last block is checked all the time. */
function serverRow({ said, tip, last, online }: Live): SheetRow {
  const row = (says: string, ink: 'proven' | 'server' | 'device' | 'grey', number = '', took = ''): SheetRow => ({
    id: 'server', still: true, name: window.location.host, nameInk: 'grey', ink: ink === 'proven' ? 'proven' : 'server',
    cells: [{ text: took, ink: 'grey' }, '', { text: says, ink }], number,
  });
  if (!online) return row('There is no network', 'grey');
  if (!last) return row('Your device is checking it', 'device', said === null ? '' : formatCount(said));
  if (!last.ok) return row(last.code === 'server_down' ? 'It does not answer' : FAILURE_TEXT[last.code], 'grey');
  const { block, serverTip, cost } = last.value;
  const number = formatCount(serverTip), took = formatTook(cost.milliseconds);
  const known = tip?.block.block?.height ?? 0n;
  if (block.status === 'rejected') return row('Its answer is false', 'server', number, took);
  if (block.status !== 'verified' || !block.block) return row('It could not be checked', 'server', number, took);
  if (serverTip < known) return row(`It is ${formatMany(known - serverTip, 'block')} behind`, 'server', number, took);
  if (serverTip > block.block.height) return row('It has not shown this block', 'server', number, took);
  return row('It tells the truth', 'proven', number, took);
}

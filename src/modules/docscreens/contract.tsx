// One contract: when it opens, who gets it then, and who can take something before that.
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { BlockRef, DocumentResult } from '../../contracts';
import { Action, CopyAction, ProofAction, Sheet, shortAddress, useNow, type ScreenProps } from '../../ui';
import { CheckedCall } from './call';
import { type Answer, same } from './receipt';
import { contractView, newest, provenBlock, type ContractView } from './terms';

type ContractProps = ScreenProps & {
  /** A contract, a file of a vote or a receipt of a call that was dropped on the page or opened from the search. Without one the last contract of the portfolio is shown. */
  file?: Uint8Array | null;
};

/** One question to the engine, and the newest block this device had proven before it. A block that comes later does not make the answer a late one. */
interface Question {
  file: Uint8Array | null;
  known: BlockRef | null;
}

const REFUSED = { until_closed: 'Kept until you close this page', full: 'No room left', too_large: 'It is too large to keep' };

export function ContractScreen({ engine, tip, store, file = null }: ContractProps) {
  const { contracts } = useSyncExternalStore(store.subscribe, store.lists);
  // Taking it out of the portfolio does not take it off the page.
  const [last] = useState(() => contracts[0]?.file ?? null);
  const shown = file ?? last;
  const proven = provenBlock(tip?.block);
  const [asked, setAsked] = useState<Question>({ file: shown, known: proven });
  const [checked, setChecked] = useState<{ asked: Question; answer: Answer } | null>(null);
  const ask = () => {
    const before = checked?.answer?.ok && 'coins' in checked.answer.value ? checked.answer.value.coins?.coins : null;
    setAsked({ file: shown, known: newest(asked.known, proven, provenBlock(before)) });
  };
  if (asked.file !== shown) ask();
  const answer = checked?.asked === asked ? checked.answer : null;
  const now = useNow();

  useEffect(() => {
    if (!asked.file) return;
    let here = true;
    void engine.checkDocument(asked.file).then((answer) => {
      if (here) setChecked({ asked, answer });
    });
    return () => { here = false; };
  }, [engine, asked]);

  if (!shown) {
    return <Sheet said="No contract is open." saidInk="grey" found={'Drop its file on the page,\nand your device reads the terms.'} />;
  }

  const mine = contracts.some((one) => same(one.file, shown));
  const toggle = () => {
    const others = store.lists().contracts.filter((one) => !same(one.file, shown));
    const kept = store.keep({ contracts: mine ? others : [{ file: shown, note: '' }, ...others] });
    if (kept !== 'kept' && !(mine && kept === 'until_closed')) throw { said: REFUSED[kept] };
  };
  const again = <Action label="Check it again" run={ask} />;
  if (answer?.ok && answer.value.kind === 'contract_receipt') {
    return <CheckedCall result={answer.value}>{answer.value.verdict.status === 'well_formed' && again}</CheckedCall>;
  }
  const view = contractView(answer, { tip, known: asked.known, now });
  // Terms that could be read wait for proven coins from a server that is not behind.
  const settled = answer?.ok && (!view.read || view.read.ink === 'proven');
  return (
    <Contract view={view}>
      {answer && !settled && again}
      {/* A file of a vote may hold a secret, and the portfolio is not a place for one. */}
      {view.read && !view.read.back && <Action id="mine" label={mine ? 'Take it out of my portfolio' : 'Add it to my portfolio'} run={toggle} />}
    </Contract>
  );
}

/** A contract or a file of a vote that is already checked, without the file it came in. */
export function CheckedContract({ result }: { result: DocumentResult }) {
  return <Contract view={contractView({ ok: true, value: result }, { tip: null, known: null, now: useNow() })} />;
}

function Contract({ view: { read, ...sheet }, children }: { view: ContractView; children?: ReactNode }) {
  const tools = (name: string) => <div className="tools"><h2>{name}</h2>{children}<ProofAction /></div>;
  if (!read) return <Sheet {...sheet} own groups={[{ before: children && tools('The terms') }]} />;
  const { address, ink, rows, rules, back } = read;
  const copy = <CopyAction id="copy-address" className="act address" data-ink={ink} label={shortAddress(address)} text={address} />;
  return (
    <Sheet
      {...sheet} own facts={[...(sheet.facts ?? []), { name: 'Address', text: copy }]}
      groups={[
        { before: tools('The terms in plain words'), name: 'The terms in plain words', rows },
        back && {
          before: <div className="tools"><h2>How to get it back without any site</h2></div>, name: 'How to get it back without any site',
          rows: back.map(({ id, name, text, copy }) => ({
            id, name, ink, still: true,
            cells: [{ text, ink: 'grey', span: 3 }, { text: copy && <CopyAction id={`copy-${id}`} label={copy[0]} text={copy[1]} />, ink: 'grey' }],
          })),
        },
        { before: <div className="tools"><h2 className="whole" data-ink={ink}>{address}</h2><CopyAction id="copy" label="Copy the address" text={address} /></div> },
        { before: <div className="tools"><h2>The rules as they are</h2></div>, name: 'The rules as they are', rows: rules },
      ]}
    />
  );
}

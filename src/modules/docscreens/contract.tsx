// One contract: when it opens, who gets it then, and who can take something before that.
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { DocumentResult } from '../../contracts';
import { Action, CopyAction, ProofAction, Sheet, shortAddress, useNow, type ScreenProps } from '../../ui';
import { type Answer, same } from './receipt';
import { contractView, type ContractView } from './terms';

type ContractProps = ScreenProps & {
  /** A contract that was dropped on the page or opened from the search. Without one the last contract of the portfolio is shown. */
  file?: Uint8Array | null;
};

const REFUSED = { until_closed: 'Kept until you close this page', full: 'No room left', too_large: 'It is too large to keep' };

export function ContractScreen({ engine, tip, store, file = null }: ContractProps) {
  const { contracts } = useSyncExternalStore(store.subscribe, store.lists);
  // Taking it out of the portfolio does not take it off the page.
  const [last] = useState(() => contracts[0]?.file ?? null);
  const shown = file ?? last;
  // What was proven before the server was asked. A block that comes later does not make its answer a late one.
  const [known] = useState(tip?.block.status === 'verified' ? tip.block.block?.height ?? 0n : 0n);
  const [turn, setTurn] = useState(0);
  const [checked, setChecked] = useState<{ file: Uint8Array; turn: number; answer: Answer } | null>(null);
  const answer = checked?.file === shown && checked?.turn === turn ? checked.answer : null;
  const now = useNow();

  useEffect(() => {
    if (!shown) return;
    let here = true;
    void engine.checkDocument(shown).then((outcome) => {
      if (here) setChecked({ file: shown, turn, answer: outcome });
    });
    return () => { here = false; };
  }, [engine, shown, turn]);

  if (!shown) {
    return <Sheet said="No contract is open." saidInk="grey" found={'Drop its file on the page,\nand your device reads the terms.'} />;
  }

  const mine = contracts.some((one) => same(one.file, shown));
  const toggle = () => {
    const others = store.lists().contracts.filter((one) => !same(one.file, shown));
    const kept = store.keep({ contracts: mine ? others : [{ file: shown, note: '' }, ...others] });
    if (kept !== 'kept' && !(mine && kept === 'until_closed')) throw { said: REFUSED[kept] };
  };
  const view = contractView(answer, { tip, known, now });
  const settled = answer?.ok && (answer.value.kind !== 'contract' || !answer.value.verdict.facts || answer.value.coins?.coins.status === 'verified');
  return (
    <Contract view={view}>
      {answer && !settled && <Action label="Check it again" run={() => setTurn(turn + 1)} />}
      {view.read && <Action id="mine" label={mine ? 'Take it out of my portfolio' : 'Add it to my portfolio'} run={toggle} />}
    </Contract>
  );
}

/** A contract that is already checked, without the file it came in. */
export function CheckedContract({ result }: { result: DocumentResult }) {
  return <Contract view={contractView({ ok: true, value: result }, { tip: null, known: 0n, now: useNow() })} />;
}

function Contract({ view: { read, ...sheet }, children }: { view: ContractView; children?: ReactNode }) {
  const tools = (name: string) => <div className="tools"><h2>{name}</h2>{children}<ProofAction /></div>;
  if (!read) return <Sheet {...sheet} own groups={[{ before: children && tools('The terms') }]} />;
  const { address, ink, rows, rules } = read;
  const copy = <CopyAction id="copy-address" className="act address" data-ink={ink} label={shortAddress(address)} text={address} />;
  return (
    <Sheet
      {...sheet} own facts={[...(sheet.facts ?? []), { name: 'Address', text: copy }]}
      groups={[
        { before: tools('The terms in plain words'), name: 'The terms in plain words', rows },
        { before: <div className="tools"><h2 className="whole" data-ink={ink}>{address}</h2><CopyAction id="copy" label="Copy the address" text={address} /></div> },
        { before: <div className="tools"><h2>The rules as they are</h2></div>, name: 'The rules as they are', rows: rules },
      ]}
    />
  );
}

// The receipts of the reader. They are kept as files in this browser only and are checked anew each time the page opens.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type SyntheticEvent } from 'react';
import { Action, Field, ProofAction, readInput, Sheet, type ScreenProps, type SheetProps } from '../../ui';
import { type Answer, receiptRow, receiptView } from './receipt';

type ReceiptsProps = ScreenProps & {
  /** A receipt that was dropped on the page or opened from the search. It is shown, and kept only when the reader says so. */
  file?: Uint8Array | null;
};

const KEPT: Record<ReturnType<ScreenProps['store']['keep']>, string> = {
  kept: '',
  until_closed: 'This browser keeps nothing for Origo. The receipt stays until you close the page.',
  full: 'This browser has no room left. The receipt stays until you close the page.',
  too_large: 'This receipt is too large to keep. It stays until you close the page.',
};

const EMPTY: SheetProps = {
  said: 'You keep no receipts here.', saidInk: 'grey',
  found: 'Paste one below,\nor drop its file on the page.',
  big: { number: '0', mine: true },
};

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i]);

export function ReceiptsScreen({ engine, tip, store, file = null }: ReceiptsProps) {
  const { receipts } = useSyncExternalStore(store.subscribe, store.lists);
  const [given, setGiven] = useState(file);
  /** In sight, but not kept. */
  const [loose, setLoose] = useState(file);
  const [chosen, choose] = useState(file);
  const [answers, setAnswers] = useState<ReadonlyMap<Uint8Array, Answer>>(new Map());
  const [text, setText] = useState('');
  const [told, tell] = useState('');
  const asked = useRef(new Set<Uint8Array>());
  if (file !== given) {
    setGiven(file);
    setLoose(file);
    choose(file);
  }

  const files = useMemo(() => {
    const kept = receipts.map((receipt) => receipt.file);
    return loose && !kept.some((one) => same(one, loose)) ? [loose, ...kept] : kept;
  }, [receipts, loose]);
  const current = files.find((one) => chosen && same(one, chosen)) ?? files[0];
  const answer = (current && answers.get(current)) ?? null;
  const isKept = receipts.some((receipt) => receipt.file === current);

  const check = useCallback(async (one: Uint8Array) => {
    asked.current.add(one);
    setAnswers((old) => new Map(old).set(one, null));
    const outcome = await engine.checkDocument(one);
    setAnswers((old) => new Map(old).set(one, outcome));
    return outcome;
  }, [engine]);

  // One after another: every check asks the server for headers.
  useEffect(() => {
    let here = true;
    void (async () => {
      for (const one of files) {
        if (!here) return;
        if (!asked.current.has(one)) await check(one);
      }
    })();
    return () => { here = false; };
  }, [files, check]);

  const keep = (one: Uint8Array) => {
    const kept = store.keep({ receipts: [{ file: one, note: '' }, ...store.lists().receipts] });
    if (kept === 'full' || kept === 'too_large') setLoose(one);
    choose(one);
    tell(KEPT[kept]);
  };
  const remove = (one: Uint8Array) => {
    if (loose && same(loose, one)) setLoose(null);
    store.keep({ receipts: store.lists().receipts.filter((receipt) => !same(receipt.file, one)) });
    choose(null);
    tell('');
  };

  const write = (next: string) => {
    const secret = readInput(next).kind === 'secret';
    setText(secret ? '' : next);
    tell(secret ? 'That looks like a secret key. It is cleared. Origo never needs one.' : '');
  };
  // A field of one line joins the lines of a phrase into one word, so what is pasted or dropped is looked at before that.
  const guard = (e: SyntheticEvent, from: DataTransfer) => {
    if (readInput(from.getData('text')).kind !== 'secret') return;
    e.preventDefault();
    write(from.getData('text'));
  };
  const add = async (e: FormEvent) => {
    e.preventDefault();
    const bytes = new TextEncoder().encode(text.trim());
    if (!bytes.length) return;
    const known = receipts.find((receipt) => same(receipt.file, bytes));
    if (known) {
      choose(known.file);
      return tell('You already keep this one.');
    }
    tell('Your device is checking it.');
    const outcome = await check(bytes);
    if (outcome.ok && outcome.value.kind !== 'payment_receipt') return tell('This is not a receipt of a payment. Paste all of it, or drop its file.');
    setText((now) => (now === text ? '' : now));
    if (outcome.ok) return keep(bytes);
    // Nobody knows yet what it is, so it is not kept by itself.
    setLoose(bytes);
    choose(bytes);
    tell('');
  };

  const unsettled = answer && (!answer.ok || (answer.value.kind === 'payment_receipt' && answer.value.verdict.status === 'well_formed'));
  const id = (one: Uint8Array) => String(files.length - files.indexOf(one));   // from the end: a new one comes first
  return (
    <Sheet
      {...(current ? receiptView(answer, tip) : EMPTY)}
      own
      chosen={current && id(current)}
      choose={(row) => choose(files.find((one) => id(one) === row) ?? null)}
      groups={[{
        before: (
          <div className="tools">
            <h2>Your receipts</h2>
            {current && unsettled && <Action label="Check it again" run={() => check(current)} />}
            {current && !isKept && <Action label="Keep it here" run={() => keep(current)} />}
            {current && <Action label="Remove" run={() => remove(current)} />}
            <ProofAction />
          </div>
        ),
        name: 'Your receipts',
        head: files.length ? ['Paid to', 'Paid on', ['Block', 'block'], ['Do nodes still have it?', 'Do nodes still have it?'], 'NOID'] : [],
        rows: files.map((one) => ({ id: id(one), ...receiptRow(answers.get(one) ?? null, tip) })),
        after: (
          <form className="add" onSubmit={add}>
            <Field
              id="new-receipt" hint="Paste a receipt, or drop its file anywhere on the page" thin="Paste a receipt"
              value={text} onChange={(e) => write(e.target.value)}
              onPaste={(e) => guard(e, e.clipboardData)}
              onDrop={(e) => guard(e, e.dataTransfer)}
            />
            <button type="submit" className="act">Check it</button>
            <p role="status">{told}</p>
          </form>
        ),
      }]}
    />
  );
}

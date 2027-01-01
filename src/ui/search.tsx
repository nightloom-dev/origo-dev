// One field for everything the reader may hold in hand: an address, a receipt, a contract, a file.
// It opens in the page and pushes the rest down.
import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from 'react';
import type { ReactNode, Ref, SyntheticEvent } from 'react';
import { Action, Field, Track } from './controls';
import { readInput } from './readInput';

const ADDRESS_LENGTH = 60;
/** A frozen proof is the largest file there is: its headers alone can take megabytes. */
const MAX_FILE = 8 * 1024 * 1024;
/** The wallet gives a receipt as hex text. What is not longer than this could be a key and is not taken for one. */
const MAX_KEY_DIGITS = 256;

/** What the page says about a text. `to` is a place in the page, or the bytes of a file that was pasted as text. */
type Answer =
  | { kind: 'ways' }
  | { kind: 'drop' }
  | { kind: 'secret' }
  | { kind: 'found'; what: string; to: string | Uint8Array }
  | { kind: 'not'; why: string };

const WAYS: Answer = { kind: 'ways' };
const DROP: Answer = { kind: 'drop' };
const SECRET: Answer = { kind: 'secret' };

function recognize(text: string): Answer {
  const t = text.trim();
  if (!t) return WAYS;
  const input = readInput(t);
  if (input.kind === 'secret') return SECRET;
  if (input.kind === 'address') return { kind: 'found', what: 'An address.', to: `#address-${input.address}` };
  if (/^o1[a-z0-9]{8,90}$/i.test(t) && t.length !== ADDRESS_LENGTH) {
    const missing = t.length < ADDRESS_LENGTH ? ' A piece of it is missing.' : '';
    return { kind: 'not', why: `This address has ${t.length} letters, it should have ${ADDRESS_LENGTH}.${missing}` };
  }
  if (t.length > MAX_KEY_DIGITS && /^([0-9a-f]{2})+$/i.test(t)) {
    return { kind: 'found', what: 'A receipt or a contract.', to: new TextEncoder().encode(t) };
  }
  return { kind: 'not', why: 'This is not an address or a receipt.' };
}

export interface SearchHandle {
  /** Writes a text into the field and says what it is, for a text that came with the address of the page. */
  ask(text: string): void;
  /** Says that a file can be dropped, as long as one is held over the page. */
  invite(over: boolean): void;
  /** Reads a file that was dropped on the page. */
  read(file: File): Promise<void>;
}

interface SearchProps {
  ref?: Ref<SearchHandle>;
  offline?: boolean;
  /** Takes a file that holds no secret and opens its screen. Answers with a sentence when the page cannot use it. */
  open: (file: Uint8Array) => Promise<string | undefined>;
  /** What stands in the same line before the field and after it. The answers open under the whole line. */
  before?: ReactNode;
  children?: ReactNode;
}

export function Search({ ref, offline, open: openFile, before, children }: SearchProps) {
  const field = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const finder = useRef<HTMLDivElement>(null);
  // Where the reader was before the field.
  const origin = useRef<EventTarget>(null);
  // How often something was asked, and how often the answers were closed. An answer about a file that comes after either is
  // not shown.
  const turn = useRef(0);
  const closed = useRef(0);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState(WAYS);
  // A file held over the page covers the answer and does not replace it: the reader may take the file away again.
  const [over, setOver] = useState(false);
  const current = over ? DROP : open ? answer : null;
  // It stays while the track closes.
  const [shown, setShown] = useState(WAYS);
  if (current && current !== shown) setShown(current);

  const show = (next: Answer) => {
    turn.current++;
    setAnswer(next);
    setOpen(true);
  };
  const close = () => {
    closed.current++;
    setOpen(false);
  };
  const ask = (next: string) => {
    const found = recognize(next);
    setText(found.kind === 'secret' ? '' : next); // it is gone before anybody can press Enter
    show(found);
  };
  const leave = () => {
    close();
    setText('');
    field.current?.blur();
  };

  /** Answers whether the page said no. */
  const give = async (load: () => Promise<Uint8Array>) => {
    const asked = ++turn.current;
    const before = closed.current;
    let no: Answer | undefined;
    try {
      const file = await load();
      const why = readInput(file).kind === 'secret' ? SECRET : await openFile(file);
      no = typeof why === 'string' ? { kind: 'not', why } : why;
    } catch (error) {
      reportError(error);
      no = { kind: 'not', why: 'That did not work.' };
    }
    if (asked !== turn.current) return false;
    // The new screen closes the answers by itself, often before `openFile` is done. The field is emptied all the same.
    if (!no) leave();
    else if (before === closed.current) {
      show(no);
      return true;
    }
    return false;
  };
  // A field of one line joins the lines of a phrase into one word, so what is pasted or dropped is looked at before that.
  const guard = (e: SyntheticEvent, from: DataTransfer) => {
    if (recognize(from.getData('text')).kind !== 'secret') return;
    e.preventDefault();
    setText('');
    show(SECRET);
  };
  const read = async (file: File) => {
    let refused = true;
    if (file.size > MAX_FILE) show({ kind: 'not', why: 'This file is too big for a receipt or a contract. Nothing was sent anywhere.' });
    else refused = await give(async () => new Uint8Array(await file.arrayBuffer()));
    // A file can be dropped far below the header, and the header does not always follow.
    if (refused) window.scrollTo({ top: 0 });
  };
  const go = async (to: string | Uint8Array) => {
    if (typeof to !== 'string') return void (await give(async () => to));
    leave();
    if (location.hash === to) dispatchEvent(new Event('hashchange'));
    else location.hash = to;
  };
  const take = (file: File) => {
    close(); // what was said before is not about this file
    return read(file);
  };
  useImperativeHandle(ref, () => ({ ask, invite: setOver, read: take }));

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const active = document.activeElement;
    if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(active?.tagName ?? '')) {
      e.preventDefault();
      field.current?.focus();
    }
    if (!open) return;
    if (e.key === 'Escape') {
      close();
      // The reader may have left the field already, then the focus stays where it is.
      if (active !== field.current && !finder.current?.contains(active)) return;
      if (active instanceof HTMLElement) active.blur();
      if (origin.current instanceof HTMLElement) origin.current.focus();
    }
    // Arrows go from the field into the list and back.
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    const stops = [field.current, ...(finder.current?.querySelectorAll<HTMLElement>('a, button') ?? [])];
    const at = stops.findIndex((stop) => stop === active);
    if (!step || at < 0) return;
    e.preventDefault();
    stops[at + step]?.focus();
  });
  const onAway = useEffectEvent((e: Event) => {
    if (open && e.target instanceof Element && !e.target.closest('header')) close();
  });
  const onPlace = useEffectEvent(close);
  useEffect(() => {
    const key = (e: KeyboardEvent) => onKey(e);
    const away = (e: Event) => onAway(e);
    const place = () => onPlace();
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', away);
    document.addEventListener('focusin', away);
    window.addEventListener('hashchange', place);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('focusin', away);
      window.removeEventListener('hashchange', place);
    };
  }, []);

  const hint = offline
    ? { hint: 'There is no network. A receipt still works.', thin: 'No network. Try a receipt' }
    : { hint: 'Paste an address or receipt', thin: 'Address or receipt' };
  return (
    <>
      <div className="line">
        {before}
        <form
          className="search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            const found = recognize(text);
            if (found.kind === 'found') void go(found.to);
          }}
        >
          <Field
            {...hint}
            ref={field}
            id="search"
            name="search"
            enterKeyHint="go"
            aria-controls="finder"
            value={text}
            onChange={(e) => ask(e.target.value)}
            onPaste={(e) => guard(e, e.clipboardData)}
            onDrop={(e) => guard(e, e.dataTransfer)}
            onFocus={(e) => {
              // Coming back from the list is not coming from elsewhere.
              const from = e.relatedTarget;
              if (!open || (from && !finder.current?.contains(from))) origin.current = from;
              ask(text);
            }}
          />
        </form>
        {children}
      </div>
      <input
        ref={picker}
        type="file"
        id="any-file"
        aria-label="Open a file"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void read(file);
        }}
      />
      <div ref={finder}>
        <Track open={current !== null} id="finder" back={false} what={shown}>
          <Found answer={shown} go={go} pick={() => picker.current?.click()} />
        </Track>
      </div>
    </>
  );
}

function Found({ answer, go, pick }: { answer: Answer; go: (to: string | Uint8Array) => Promise<void>; pick: () => void }) {
  if (answer.kind === 'ways') {
    return (
      <table className="rows" aria-label="What you can check">
        <tbody>
          <tr className="way">
            <th scope="row">
              <Action label="Open a file" run={pick} />
            </th>
            <td colSpan={4} style={{ gridColumn: 'span 4' }} data-ink="grey">
              A receipt, a contract of 699 bytes or recovery details. It is read here and sent nowhere.
            </td>
          </tr>
        </tbody>
      </table>
    );
  }
  return (
    <div className="found-it" role="status">
      {answer.kind === 'drop' && (
        <p className="statement" data-ink="device">
          Drop it anywhere. Your device reads it here.
        </p>
      )}
      {answer.kind === 'secret' && (
        <>
          <p className="statement" data-ink="device">
            That looks like a secret key. It is cleared.
          </p>
          <p>Origo never needs one. Whoever asks you for it wants your NOID.</p>
        </>
      )}
      {answer.kind === 'not' && <p>{answer.why}</p>}
      {answer.kind === 'found' && (
        <p>
          {answer.what} <Action label="Check it" id="check-it" run={() => go(answer.to)} />
        </p>
      )}
    </div>
  );
}

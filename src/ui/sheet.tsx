// Every screen of the app is one sheet: two sentences, one big number, five facts and a table.
//
// The number answers the question of the screen. The table says what it is made of, and every row of it is a number too:
// choose a row, and it presses the old one out of the big place. Nothing opens on top of anything.
// The number itself opens as well: its two plates come apart, and under each stands what it was made from.
import { createContext, Fragment, isValidElement, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactElement, ReactNode, RefObject } from 'react';
import { Action, Track } from './controls';
import { clamp, mix, play, STAGE, stop, tenth } from './motion';
import { Big } from './num';
import { BigNumber, type NumberHandle, type NumberWords, SmallNumber } from './number';
import { arrival, depart, hand, Way } from './passage';
import { STATUS_TEXT } from './text';
import { type Ink, Say, Words, wrap } from './words';

/** A word and whose word it is. There is no default: black has to be said on purpose. */
type Told = { text: string; ink: Ink };

/**
 * A fact under the number. A control, such as a `Choice`, brings its own ink. `null`: nobody has checked it, and the sheet
 * says so in grey. It is neither zero nor '', which keeps the place of an answer that is still to come.
 */
export type SheetFact = { name: string; nameInk?: Ink } & (Told | { text: ReactElement | null; ink?: undefined });

/** A line of the proof. */
export type SheetLine = { name: string; text: ReactNode; ink: Ink };

type SheetProof = {
  /** The head over `sent`, when it was not a server that sent it. */
  source?: string;
  sent: SheetLine[];
  checked: SheetLine[];
  /** Under what the device checked. */
  after?: ReactNode;
};

/** Plain words have the ink of their row. `span`: how many columns it takes. */
type SheetCell = string | { text: ReactNode; ink?: Ink; span?: number };

export type SheetRow = {
  /** Unique on the sheet. The link or the button of the row gets the id `row-<id>`. */
  id: string;
  name: string;
  /** Whose word the name is, if it is not the word of the row itself. */
  nameInk?: Ink;
  /** How many columns the name takes. */
  wide?: number;
  cells?: SheetCell[];
  /** A whole number as text, '' while it is not known. Without it the row has no place for a number. */
  number?: string;
  /** Whose word the row is: `server` if not said. */
  ink?: 'server' | 'proven' | 'device' | 'grey';
  /** The number is only what a market says, so it is never black. */
  price?: boolean;
  /** The number stays drawn in full while the row is chosen: the big place says something else. */
  stays?: boolean;
  /** On a phone the words of the head do not stand before its cells. */
  bare?: boolean;
  // What a press on the row does. Without any of these it is chosen.
} & (
  | { href: string; run?: undefined; still?: undefined }
  | { run: () => unknown; href?: undefined; still?: undefined }
  | { /** Only to be read. */ still: true; href?: undefined; run?: undefined }
  | { href?: undefined; run?: undefined; still?: undefined }
);

export type SheetGroup = {
  /** Above the table: a `div.tools` with an `h2` and actions. */
  before?: ReactNode;
  /** The name of the table for a screen reader. */
  name?: string;
  /** A phone has no room for the heads, so a head may be [head, what stands before the word there]. */
  head?: (string | readonly [string, string])[];
  rows?: SheetRow[];
  after?: ReactNode;
};

export type SheetProps = {
  /** What was said. `\n` stands where the voice makes a pause. */
  said: string;
  /** Black if the number is proven, else the ink of the server. */
  saidInk?: Ink;
  /** What this device found. */
  found: string;
  /** Black if the number is proven, else the ink of the device. */
  foundInk?: Ink;
  note?: string;
  noteInk?: Ink;
  /** The answer of the screen. A sheet without it has no place for a number. */
  big?: NumberWords;
  /**
   * The server does not answer or is behind, so what was checked before is old. Then the number, the rows and the sentences
   * without an ink of their own are not black, even with `proven` and `keep`. A false number stays false: its digits stay
   * fallen, and those that were right lose their black.
   */
  stale?: boolean;
  /** For `again()`, when the same number is checked once more, and for `side`, when something else than a row is chosen. */
  numberRef?: RefObject<NumberHandle | null>;
  /** The height of the number as a share of the window. The more there is to read, the lower it is. */
  tall?: number;
  /** How much of the first screen is left, from 0 to 1: there the number stands on the lower edge and takes all it can. */
  poster?: number;
  /** At most five. */
  facts?: SheetFact[];
  /** When each fact belongs to a part of the number, the columns follow it: their shares of the width. */
  widths?: number[];
  /** Something else in the place of the facts. */
  captions?: ReactNode;
  /** What both plates are made from. Without it the number does not open. */
  proof?: SheetProof;
  /** A form or a card under the proof. The track is open while there is something in it. Two of one kind need a `key` each. */
  extra?: ReactNode;
  /** A group that is not there may be false: the others keep their place and what is typed in them. */
  groups?: (SheetGroup | false | null | undefined)[];
  /** The id of the row that stands in the big place. */
  chosen?: string;
  /** A row was pressed, the chosen one too. */
  choose?: (id: string) => void;
  /** The ids in the order they lie on the page, if it is not the order of the rows: the new number comes from that side. */
  order?: readonly string[];
  /** The reader has it all in hand, so it stays readable without a network. */
  own?: boolean;
};

const Proof = createContext<{ can: boolean; open: boolean; prove: (open: boolean) => void }>({ can: false, open: false, prove: () => {} });

/** The sheet of a screen. A screen hands over data: what stands there now, and which row is chosen. */
export function Sheet(props: SheetProps) {
  const { said, found, note = '', noteInk, stale = false, tall = .28, poster = 0, facts = [], widths, captions, proof, extra, groups = [], chosen, choose, order, own } = props;
  const big = stale ? aged(props.big) : props.big;
  const proven = big?.proven ?? false;
  const sheet = useRef<HTMLElement>(null);
  const mine = useRef<NumberHandle>(null);
  const number = props.numberRef ?? mine;
  const [open, setOpen] = useState(false);
  if (open && !proof) setOpen(false);
  const { full, narrow } = useFit(sheet, number, tall, poster, big !== undefined);
  const shownProof = useLast(proof);
  const shownExtra = useLast(extra);

  useEffect(() => {
    if (!open) return;
    const close = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);

  const pick = (id: string) => {
    const all = order ?? groups.flatMap((g) => (g && g.rows ? g.rows.map((r) => r.id) : []));
    if (number.current && chosen !== undefined && id !== chosen) number.current.side = all.indexOf(id) < all.indexOf(chosen) ? -1 : 1;
    choose?.(id);
  };

  return (
    <Proof value={{ can: proof !== undefined, open, prove: setOpen }}>
      <section className={own ? 'sheet own' : 'sheet'} ref={sheet}>
        <Words
          said={said} saidInk={props.saidInk ?? (proven ? 'proven' : 'server')}
          found={found} foundInk={props.foundInk ?? (proven ? 'proven' : 'device')}
          note={narrow ? null : note} noteInk={noteInk}
        />
        {big && (
          <div className="hold">
            <Face name={big.label ?? String(big.number)} number={number}>
              <BigNumber {...big} apart={open} tall={full} ref={number} />
            </Face>
          </div>
        )}
        {/* The note stands beside the sentences where it has room. Else it is under the number, or that would jump when it comes. */}
        {narrow && <Say className="note" text={note} ink={noteInk} />}
        {captions ? <div className="captions">{captions}</div> : <Facts facts={facts} widths={widths} />}
        <Track open={open} name="proof">{shownProof && <Sides {...shownProof} />}</Track>
        <Track open={Boolean(extra)} name="extra" what={isValidElement(shownExtra) ? shownExtra.key ?? shownExtra.type : undefined}>{shownExtra}</Track>
        <div className="body">
          {groups.map((g, i) => g && (
            <Fragment key={i}>
              {g.before}
              {g.rows && <Table {...g} rows={g.rows} stale={stale} chosen={chosen} choose={pick} />}
              {g.after}
            </Fragment>
          ))}
        </div>
      </section>
    </Proof>
  );
}

/** The same number without any black. */
function aged(big?: NumberWords): NumberWords | undefined {
  if (!big) return;
  return big.truth === undefined ? { ...big, proven: false, keep: false, share: 0 } : { ...big, old: true };
}

/** "Show the proof", for the tools of a sheet. It keeps its place while there is no proof. */
export function ProofAction() {
  const { can, open, prove } = useContext(Proof);
  return <Action id="show" label={open ? 'Hide the proof' : 'Show the proof'} run={() => prove(!open)} style={can ? undefined : { visibility: 'hidden' }} />;
}

/** What closes stays in sight until it has closed. */
function useLast<T>(now: T) {
  const last = useRef(now);
  useLayoutEffect(() => {
    if (now) last.current = now;
  });
  return now || last.current;
}

// ---------------------------------------------------------------- the place of the number

/** Where the number was on the screen before, and e: how far it has come from there. shift: how far it still is from its place. */
interface Start { big: Big; top: number; height: number; tall: number; shift: number; e: number }

// Scrolling is ordinary here. Only the number gives its height to the table and stays on top as long as it is needed.
// A number that comes from another screen starts where and as high as it was there.
function useFit(sheet: RefObject<HTMLElement | null>, number: RefObject<NumberHandle | null>, tall: number, poster: number, numbered: boolean) {
  const [full, setFull] = useState<number>();
  const [narrow, setNarrow] = useState(() => innerWidth < 1400);
  const way = useContext(Way);
  const start = useRef<Start>(undefined);
  const again = useRef(() => {});

  useLayoutEffect(() => {
    const el = sheet.current;
    const words = el?.querySelector<HTMLElement>('.words');
    if (!el || !words) return;
    let wide: number | undefined;
    const fit = () => {
      const style = getComputedStyle(el);
      const px = (name: string) => parseFloat(style.getPropertyValue(name).replace(/^\D+/, '')) || 0;
      setNarrow(innerWidth < 1400);
      if (wide !== el.clientWidth) {                       // the real width: 100vw does not know about a scrollbar
        wide = el.clientWidth;
        document.documentElement.style.setProperty('--w', `${wide}px`);
        words.querySelectorAll<HTMLElement>('.statement').forEach(wrap);
      }
      const W = el.clientWidth, room = W - 2 * px('--m'), least = px('--least'), stuck = px('--stuck');
      let H = Math.min(tall * innerHeight, room / 7.74 / .36, 460), air = px('--air');
      if (poster) {
        const heightOf = (part: string) => document.querySelector<HTMLElement>(part)?.offsetHeight ?? 0;
        const free = innerHeight - heightOf('header') - heightOf('main .recorded') - words.offsetHeight - 30 - px('--below');
        const most = Math.min(free - 16, room / 6.49 / (W < 1080 ? .36 : .484));
        [H, air] = [mix(H, most, poster), mix(air, free - most, poster)];
      }
      H = Math.max(0, Math.round(H));
      words.style.marginTop = `${air.toFixed(1)}px`;
      el.style.setProperty('--h', `${H}px`);
      setFull(H);
      const face = el.querySelector<HTMLElement>('.face'), under = el.querySelector('.facts, .captions');
      if (!face || !under) return;
      const passed = stuck + H - under.getBoundingClientRect().top;
      let now = clamp(H - passed, Math.min(least, H), H);
      const from = start.current, hold = face.parentElement;
      if (from && hold) {
        const { big, e } = from, home = hold.getBoundingClientRect().top - from.shift;      // it changes when the page is scrolled
        from.shift = tenth(mix(from.top - home, 0, e));
        hold.style.translate = `0 ${from.shift}px`;
        now = tenth(mix(from.height, now, e));
        big.fit(px('--m'), room, now, mix(from.tall, H, e));
      }
      face.style.height = `${now}px`;                      // else the number sees its new box by itself
    };
    again.current = fit;
    fit();
    addEventListener('resize', fit);
    addEventListener('scroll', fit, { passive: true });
    return () => {
      removeEventListener('resize', fit);
      removeEventListener('scroll', fit);
    };
  }, [sheet, tall, poster, numbered, narrow]);

  // After the first fit: everything has its place here and is measured.
  useLayoutEffect(() => {
    const el = sheet.current, words = el?.querySelector('.words'), big = number.current;
    const from = arrival(way, big ?? sheet);
    if (!el || !words || !from) return;
    const { side, left } = from;
    words.querySelectorAll('.statement').forEach((p) => p.classList.add('fresh'));
    if (!left) return;
    if (!(big instanceof Big)) {
      let line = words.nextElementSibling;
      if (line?.matches('.note:empty')) line = line.nextElementSibling;
      if (!(line instanceof HTMLElement)) return;
      const away = depart(el, line, left, side);
      return () => away(() => hand(way, sheet, left.big, side));
    }
    const hold = el.querySelector<HTMLElement>('.hold');
    if (!hold) return;
    const now: Start = { big, top: left.top, height: left.height, tall: left.room.tall, shift: start.current?.shift ?? 0, e: 0 };
    start.current = now;
    big.held = true;
    again.current();
    void play(hold, 280, (t) => {
      now.e = STAGE(t);
      again.current();
      if (t < 1) return;
      start.current = undefined;
      big.held = false;
      hold.style.translate = '';
    });
    return () => {
      stop(hold);
      big.held = false;
    };
  }, []);

  useLayoutEffect(() => () => void document.documentElement.style.removeProperty('--w'), []);
  return { full, narrow };
}

/** The finished number can be pulled apart with a finger. A tap leaves it open. */
function Face({ name, number, children }: { name: string; number: RefObject<NumberHandle | null>; children: ReactNode }) {
  const { can, open, prove } = useContext(Proof);
  const from = useRef<number>(null);
  const moved = useRef(false);

  const down = (e: PointerEvent) => {
    if (e.button || !can) return;
    from.current = e.clientX;
    moved.current = false;
  };
  const move = (e: PointerEvent) => {
    const big = number.current;
    if (from.current === null || !e.buttons || !big) return;
    const by = e.clientX - from.current;
    if (!moved.current && Math.abs(by) < 4) return;
    if (!moved.current) e.currentTarget.setPointerCapture(e.pointerId);
    moved.current = true;
    big.pull((by + (open ? big.most : 0)) / big.most);
  };
  const end = () => {
    if (from.current !== null && moved.current) void number.current?.rest(open);
    from.current = null;
  };
  const cancel = () => {
    end();
    moved.current = false;                                 // no click comes after this one
  };
  const click = () => {
    if (!moved.current) prove(!open);
    moved.current = false;
  };
  return (
    <button
      type="button" className="face" disabled={!can} aria-expanded={open} aria-label={`${name}. ${open ? 'Hide' : 'Show'} the proof`}
      onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onClick={click}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- under the number

function Facts({ facts, widths }: { facts: SheetFact[]; widths?: number[] }) {
  const columns = widths?.map((w) => `${(100 * w).toFixed(3)}%`).join(' ');
  return (
    <div className={widths ? 'facts parts' : 'facts'} style={{ gridTemplateColumns: columns }}>
      {facts.map(({ name, nameInk, text, ink }, i) => (
        <div key={i}>
          <span data-ink={nameInk}>{name}</span>
          <p data-ink={text === null ? 'grey' : ink}>{text ?? STATUS_TEXT.unverified}</p>
        </div>
      ))}
    </div>
  );
}

/** Left what was said, mostly by the server, right what the device made of it. */
function Sides({ source = 'The server sent', sent, checked, after }: SheetProof) {
  return (
    <>
      <div>
        <h3 data-ink="server">{source}</h3>
        <Lines lines={sent} />
      </div>
      <div>
        <h3 data-ink="device">Your device checked</h3>
        <Lines lines={checked} />
        {after}
      </div>
    </>
  );
}

const Lines = ({ lines }: { lines: SheetLine[] }) => (
  <dl>
    {lines.map(({ name, text, ink }, i) => (
      <Fragment key={i}>
        <dt>{name}</dt>
        <dd data-ink={ink}>{text}</dd>
      </Fragment>
    ))}
  </dl>
);

// ---------------------------------------------------------------- the table

type Around = Pick<SheetProps, 'stale' | 'chosen' | 'choose'>;

function Table({ name, head = [], rows, ...around }: SheetGroup & { rows: SheetRow[] } & Around) {
  return (
    <table className="rows" aria-label={name}>
      {head.length > 0 && (
        <thead>
          <tr>{head.map((t, i) => <th key={i} scope="col">{typeof t === 'string' ? t : t[0]}</th>)}</tr>
        </thead>
      )}
      <tbody>
        {rows.map((r) => <Row key={r.id} row={r} head={head} {...around} />)}
      </tbody>
    </table>
  );
}

const across = (n: number) => (n > 1 ? { colSpan: n, style: { gridColumn: `span ${n}` } } : {});

function Row({ row: r, head, stale, chosen, choose }: { row: SheetRow; head: NonNullable<SheetGroup['head']> } & Around) {
  const kind = r.still ? 'still' : r.href !== undefined || r.run ? 'way' : 'pick';
  const up = kind === 'pick' && chosen === r.id;
  const ink = stale && r.ink === 'proven' ? 'server' : r.ink ?? 'server';
  let column = r.wide ?? 1;
  return (
    <tr className={up ? `${kind} chosen` : kind} data-ink={ink}>
      <th scope="row" data-ink={r.nameInk} {...across(r.wide ?? 1)} onKeyDown={walk}>
        <Name row={r} up={up} choose={choose} />
      </th>
      {r.cells?.map((c, i) => {
        const cell = typeof c === 'string' ? { text: c } : c, title = head[column];
        column += cell.span ?? 1;
        return (
          <td key={i} data-ink={cell.ink ?? 'may'} data-head={!r.bare && typeof title === 'object' ? title[1] : undefined} {...across(cell.span ?? 1)}>
            {cell.text}
          </td>
        );
      })}
      {r.number !== undefined && (
        <td className="amount">
          <SmallNumber number={r.number} ink={r.price ? 'server' : ink} up={up && !r.stays} />
        </td>
      )}
    </tr>
  );
}

function Name({ row: r, up, choose }: { row: SheetRow; up: boolean } & Pick<Around, 'choose'>) {
  const id = `row-${r.id}`;
  if (r.still) return <span>{r.name}</span>;
  if (r.href !== undefined) return <a id={id} href={r.href}>{r.name}</a>;
  if (r.run) return <Action id={id} label={r.name} run={r.run} />;
  return <button id={id} type="button" aria-pressed={up} onClick={() => choose?.(r.id)}>{r.name}</button>;
}

/** An arrow goes to the next row, and chooses it if it can be chosen. */
function walk(e: KeyboardEvent<HTMLElement>) {
  const row = e.currentTarget.parentElement;
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const to = e.key === 'ArrowDown' ? row?.nextElementSibling : row?.previousElementSibling;
  const next = to?.querySelector<HTMLElement>('th :is(a, button)');
  next?.focus();
  if (to?.classList.contains('pick')) next?.click();
}

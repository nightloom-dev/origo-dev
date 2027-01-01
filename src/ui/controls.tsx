// The few controls the site has: an action, a choice, a field and a track that opens between two others.
import { Fragment, useEffect, useInsertionEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ComponentProps, KeyboardEvent, ReactNode, SyntheticEvent } from 'react';
import { calm } from './motion';
import { readInput } from './readInput';

const TOLD_MS = 1400;
const OPENED_MS = 250;

// A browser shows the focus of an input after a click too. The class `keys` tells the styles that the reader came with the
// keyboard. Once for the page: a field may appear after the key was pressed. Without a page there is nothing to listen to.
if (typeof document !== 'undefined') {
  const { classList } = document.documentElement;
  document.addEventListener('keydown', (e) => e.key === 'Tab' && classList.add('keys'));
  document.addEventListener('pointerdown', () => classList.remove('keys'));
}

type ActionProps = { /** A verb and its object: "Show the proof". */ label: string } & (
  | ({ href: string } & Omit<ComponentProps<'a'>, 'href' | 'children' | 'onClick'>)
  | ({
      href?: undefined;
      /** What cannot be done is said on the button itself: throw `{ said: 'That needs the network' }`. */
      run?: () => unknown;
      /** What the button says for a moment when it worked. */
      done?: string;
    } & Omit<ComponentProps<'button'>, 'children' | 'onClick'>)
);

/** A button or a link: only words. Without `run` and with `type="submit"` it sends its form. */
export function Action(props: ActionProps) {
  if (props.href === undefined) return <Button {...props} />;
  const { label, ...more } = props;
  const away = /^https?:/.test(more.href) ? { target: '_blank', rel: 'noopener' } : {};
  return (
    <a className="act" {...away} {...more}>
      {label}
    </a>
  );
}

function Button({ label, run, done, ...more }: Extract<ActionProps, { href?: undefined }>) {
  const [told, setTold] = useState<string>();
  useEffect(() => {
    if (told === undefined) return;
    const timer = setTimeout(() => setTold(undefined), TOLD_MS);
    return () => clearTimeout(timer);
  }, [told]);
  const tell = (word: string) => setTold((now) => now ?? word);

  const press = async () => {
    try {
      await run?.();
      if (done) tell(done);
    } catch (why) {
      const said = saidIn(why);
      tell(said ?? 'That did not work');
      if (said === undefined) reportError(why);
    }
  };
  return (
    <button type="button" className="act" {...more} onClick={press}>
      {told ?? label}
    </button>
  );
}

const saidIn = (why: unknown) =>
  typeof why === 'object' && why !== null && 'said' in why && typeof why.said === 'string' ? why.said : undefined;

type CopyActionProps = Omit<Extract<ActionProps, { href?: undefined }>, 'run' | 'done'> & {
  /** What is copied. A function is asked at the moment of the press. */
  text: string | (() => string);
};

export function CopyAction({ text, ...more }: CopyActionProps) {
  const copy = async () => {
    const words = typeof text === 'function' ? text() : text;
    try {
      await navigator.clipboard.writeText(words);
    } catch {
      throw { said: 'Copying is off' };
    }
  };
  return <Action {...more} run={copy} done="Copied" />;
}

type ChoiceProps<T extends string> = {
  /** What is chosen, for a screen reader. */
  name: string;
  options: readonly (T | { value: T; label: string })[];
  value: T;
  pick: (value: T) => void;
};

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** One of a few words is on, the others wait. An arrow goes to the next word and picks it. */
export function Choice<T extends string>({ name, options, value, pick }: ChoiceProps<T>) {
  const all = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  const walk = (e: KeyboardEvent<HTMLButtonElement>, at: number) => {
    const step = STEP[e.key];
    if (!step || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const to = (at + step + all.length) % all.length;
    const next = e.currentTarget.parentElement?.children[to];
    if (next instanceof HTMLElement) next.focus();
    if (all[to]) pick(all[to].value);
  };
  return (
    <span className="choice" role="group" aria-label={name}>
      {all.map((o, i) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => pick(o.value)} onKeyDown={(e) => walk(e, i)}>
          {o.label}
        </button>
      ))}
    </span>
  );
}

type FieldProps = Omit<ComponentProps<'input'>, 'placeholder'> & {
  /** What to write there. It is also the name of the field for a screen reader. */
  hint: string;
  /** The same in fewer words, for a phone. */
  thin?: string;
  /** Someone wrote, pasted or dropped a secret. It gets into no other handler: empty the field and say `SECRET_TEXT`. */
  onSecret?: () => void;
};

/** A field is a caret and a grey line that says what to write there. The rest of the props, `ref` too, goes to the input. */
export function Field({ hint, thin, onSecret, onChange, onPaste, onDrop, ...more }: FieldProps) {
  const refused = (e: SyntheticEvent, text: string) => {
    if (!onSecret || readInput(text).kind !== 'secret') return false;
    e.preventDefault();
    onSecret();
    return true;
  };
  return (
    <label className="field">
      <input
        type="text" placeholder=" " autoComplete="off" autoCapitalize="off" spellCheck={false} aria-label={hint} {...more}
        onChange={(e) => refused(e, e.target.value) || onChange?.(e)}
        // A field of one line joins the lines of a phrase into one word, and a short one cuts a key. So the text is looked at before.
        onPaste={(e) => refused(e, e.clipboardData.getData('text')) || onPaste?.(e)}
        onDrop={(e) => refused(e, e.dataTransfer.getData('text')) || onDrop?.(e)}
      />
      <span className="hint" aria-hidden="true">
        <i className="bar" />
        <span className={thin && 'wide'}>{hint}</span>
        {thin && <span className="thin">{thin}</span>}
      </span>
    </label>
  );
}

type TrackProps = {
  open: boolean;
  /** The class of its kind: `proof`, `extra`. */
  name?: string;
  /** For the `aria-controls` of what opens it. */
  id?: string;
  /** `false`: whoever closes it says where the focus goes. */
  back?: boolean;
  /** What stands in it. Another one in an open track counts as another opening: for the place on the page and for the focus. */
  what?: unknown;
  /** Pass it while the track is closed too: it stays in sight until the track has closed. Each opening starts it anew. */
  children: ReactNode;
};

/** A track opens between two others, and what stands below gives way. When it closes, the focus goes back to what opened it. */
export function Track({ open, name, id, back: returns = true, what, children }: TrackProps) {
  const place = useRef<HTMLDivElement>(null);
  const opener = useRef<Element>(null);
  const [was, setWas] = useState(false);
  const [turn, setTurn] = useState(0);
  if (open !== was) {
    setWas(open);
    if (open) setTurn(turn + 1);
  }

  // Before the layout effects: by then a field inside may have taken the focus.
  useInsertionEffect(() => {
    const active = document.activeElement;
    // What was replaced may have held the focus. Then the track was not opened from elsewhere.
    const within = active === document.body || place.current?.contains(active);
    if (open && !(opener.current && within)) opener.current = active;
  }, [open, what]);

  useLayoutEffect(() => {
    const el = place.current;
    if (!el) return;
    if (open) {
      const timer = setTimeout(() => {
        if (el.getBoundingClientRect().bottom > innerHeight) el.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
      }, OPENED_MS);
      return () => clearTimeout(timer);
    }
    const back = opener.current;
    opener.current = null;
    // The reader may have gone elsewhere, then the focus is not taken from there.
    const lost = document.activeElement === document.body || el.contains(document.activeElement);
    if (returns && lost && back instanceof HTMLElement) back.focus();
  }, [open, returns, what]);

  return (
    <div ref={place} id={id} className={['track', name, open && 'open'].filter(Boolean).join(' ')} inert={!open}>
      <div>{turn > 0 && <Fragment key={turn}>{children}</Fragment>}</div>
    </div>
  );
}

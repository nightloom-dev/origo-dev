// The sentences above the number: on the left what was said, on the right what this device found.
import { Fragment, useLayoutEffect, useRef } from 'react';

/** Whose words these are. `later` keeps the place of a text that is not there yet. */
export type Ink = 'server' | 'device' | 'proven' | 'grey' | 'later';

type WordsProps = {
  /** At most two lines. `\n` stands where the voice makes a pause. */
  said: string;
  saidInk: Ink;
  found: string;
  foundInk: Ink;
  /** null: the note has its place elsewhere. */
  note?: string | null;
  noteInk?: Ink;
};

export function Words({ said, saidInk, found, foundInk, note = '', noteInk }: WordsProps) {
  return (
    <div className="words" aria-live="polite">
      <Say className="statement said" text={said} ink={saidInk} />
      <Say className="statement found" text={found} ink={foundInk} />
      {note !== null && <Say className="note" text={note} ink={noteInk} />}
    </div>
  );
}

/** A sentence changes at once and then takes its ink. `className` stays the same: the classes of the movement are added to it here. */
export function Say({ className, text, ink }: { className: string; text: string; ink?: Ink }) {
  const place = useRef<HTMLParagraphElement>(null);
  const shown = useRef<string>(undefined);

  useLayoutEffect(() => {
    const el = place.current;
    if (!el || shown.current === text) return;
    const first = shown.current === undefined;
    shown.current = text;
    el.classList.remove('fresh', 'late');
    wrap(el); // it measures, and so the same movement can start again
    if (!first) el.classList.add('fresh');
  }, [text]);

  useLayoutEffect(() => {
    let frame = 0;
    const again = () => {
      cancelAnimationFrame(frame);
      // After everyone who listens to the window: the size of the letters may depend on them.
      frame = requestAnimationFrame(() => place.current && wrap(place.current));
    };
    addEventListener('resize', again);
    // Until the font is there, the lines are measured in another one. jsdom has no fonts.
    void document.fonts?.ready.then(() => place.current && wrap(place.current));
    return () => {
      removeEventListener('resize', again);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <p ref={place} className={className} data-ink={ink} onAnimationEnd={(e) => e.currentTarget.classList.remove('fresh', 'late')}>
      {text.split('\n').map((line, i, all) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {line + (i < all.length - 1 ? ' ' : '')}
        </Fragment>
      ))}
    </p>
  );
}

/** A sentence is broken where its writer broke it, as long as every line has room. If not, a phone breaks it itself. */
export function wrap(el: HTMLElement) {
  const fresh = el.classList.contains('fresh');
  el.classList.remove('long', 'fresh');                    // thin letters would be measured while it takes its ink
  const lines = el.querySelectorAll('br').length + 1;
  const long = el.classList.toggle('long', el.offsetHeight > (lines + 0.5) * parseFloat(getComputedStyle(el).lineHeight));
  if (fresh && !long) el.classList.add('fresh');
}

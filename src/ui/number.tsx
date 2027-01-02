// The drawn numbers as React components. React only hands over new values: it never redraws what is inside a number.
import { type Ref, useContext, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { type Cell, cut, whole } from './cut';
import { clamp } from './motion';
import { Big, Small } from './num';
import { arrival, hand, Way } from './passage';

/** What a finger or a second check does with a number that is already there. `side`: where the next one comes from, for one time. */
export type NumberHandle = Pick<Big, 'pull' | 'rest' | 'again' | 'most' | 'side'>;

/** A whole number as text. Several numbers in one line come from `shares` and need words for a screen reader. */
type Said = { number: string; label?: string } | { number: Cell[]; label: string };

/** What the big number says and how much of it is checked. */
export type NumberWords = {
  /** Nothing is written under the first digit, so a false one may fall all the way. */
  free?: boolean;
} & (
  | (Said & {
      truth?: undefined;
      onFall?: undefined;
      old?: undefined;
      /** All of it is checked on this device. Only this makes the number black. */
      proven?: boolean;
      /** How much of it is checked, from 0 to 1. */
      share?: number;
      /** No server has said it. */
      mine?: boolean;
      /** Digits that stay in their place stay as black as they were. */
      keep?: boolean;
    })
  | {
      number: string;
      label?: string;
      /** What the device has found instead, '' when it only knows that the number is false. */
      truth: string;
      /** The first false digit gives way. */
      onFall?: () => void;
      /** The answer is old: no digit is black, and the false ones stay fallen. */
      old?: boolean;
      proven?: undefined;
      share?: undefined;
      mine?: undefined;
      keep?: undefined;
    }
);

type BigNumberProps = NumberWords & {
  /** The two plates stand apart. */
  apart?: boolean;
  /** The full height, while scrolling makes the box lower. */
  tall?: number;
  ref?: Ref<NumberHandle>;
};

// As much ink as a number can take while the last word is not said. Above it the olive edge gets too thin to see on a phone.
const ALMOST = .85;

/** The number of a screen. It fills its box from margin to margin. */
export function BigNumber({ number, label, truth, onFall, old = false, proven = false, share = 0, mine = false, keep = false, free = false, apart = false, tall, ref }: BigNumberProps) {
  const [big] = useState(() => new Big());
  const holder = useRef<HTMLSpanElement>(null);
  const shown = useRef<string>(undefined);
  const opened = useRef(false);
  const fall = useRef(onFall);
  const way = useContext(Way);
  const came = useRef<Big['side']>(undefined);
  useImperativeHandle(ref, () => big, [big]);

  useLayoutEffect(() => {
    const from = arrival(way, big);
    came.current = from?.side;
    if (from) {
      big.side = from.side;
      if (from.left) big.take(from.left.big);
    }
    holder.current?.append(big.el);
    return () => {
      hand(way, big, big, came.current);
      big.leave();
      big.el.remove();
      shown.current = undefined;
      opened.current = false;
    };
  }, [big]);                                               // the way matters only when it comes and when it goes

  useLayoutEffect(() => {
    const box = holder.current;
    if (!box) return;
    const fit = () => {
      if (big.held) return;
      const margin = parseFloat(getComputedStyle(box).getPropertyValue('--m')) || 0;
      big.fit(margin, Math.max(0, box.clientWidth - 2 * margin), box.clientHeight, tall);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    return () => watch.disconnect();
  }, [big, tall]);

  const key = JSON.stringify([number, truth, mine]);
  useLayoutEffect(() => {
    fall.current = onFall;
  });
  useLayoutEffect(() => {
    const first = shown.current === undefined;
    if (key !== shown.current) {
      const ms = first && !came.current ? 0 : 280;
      if (truth !== undefined) void big.lie(number, truth, { ms, falls: () => fall.current?.() });
      else void big.show(typeof number === 'string' ? cut(whole(number)) : number, { proven, keep: keep && !first, mine, ms });      // black of another screen is not kept
      shown.current = key;
    }
    big.old = old;
    big.free = free;                                       // after the number: what is leaving still falls where it could
    if (truth === undefined && (proven || !keep)) big.check(proven || mine ? 1 : clamp(share || 0, 0, ALMOST));
    if (apart !== opened.current) void big.rest(apart, first ? 0 : undefined);
    opened.current = apart;
  }, [big, key, number, truth, proven, share, mine, keep, old, free, apart]);

  return (
    <span className="big" ref={holder}>
      <span className="sr">{label ?? (typeof number === 'string' ? number : '')}</span>
    </span>
  );
}

type SmallNumberProps = {
  /** A whole number as text. */
  number: string;
  /** Whose word it is. */
  ink?: 'server' | 'proven' | 'device' | 'grey';
  /** It stands in the big place now, and only its outline is left here. */
  up?: boolean;
  /** Of the digits, in px. */
  height?: number;
};

/** A number in a row of a table. */
export function SmallNumber({ number, ink = 'server', up = false, height = 20 }: SmallNumberProps) {
  const [small] = useState(() => new Small());
  const holder = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);

  useLayoutEffect(() => {
    holder.current?.prepend(small.el);
    return () => {
      small.leave();
      small.el.remove();
      placed.current = false;
    };
  }, [small]);
  useLayoutEffect(() => small.write(number, height), [small, number, height]);
  useLayoutEffect(() => {
    small.thin(up, placed.current ? undefined : 0);
    placed.current = true;
  }, [small, up]);

  return (
    <span data-ink={ink} ref={holder}>
      <span className="sr">{number}</span>
    </span>
  );
}

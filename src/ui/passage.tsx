// The way from one screen to another. React makes a new sheet for every screen, but the number goes on: the one that is
// taken off the page leaves itself here, and the new screen picks it up before anything is painted.
import { createContext, type ReactNode, useLayoutEffect, useMemo, useState } from 'react';
import { calm, mix, play, STAGE, stop, tenth } from './motion';
import type { Big } from './num';

/** Where the new screen lies, seen from the old one: 1 is right or below, -1 is left or above. */
export type Side = Big['side'];

/** A number without a screen, and where it stood in the window. */
interface Left {
  big: Big;
  top: number;
  height: number;
  room: Big['room'];
  by: object;
  /** It was still on its way there when it was taken off. */
  side?: Side;
}

interface Way {
  turn: unknown;
  side?: Side;
  /** Shared by all turns. `turn` is the last one that is over. */
  desk: { turn: unknown; left?: Left };
}
export const Way = createContext<Way | null>(null);

/**
 * Around the screens. A new `turn` with a `side` is a way to another screen: what comes onto the page together with it goes
 * on from the screen before. Without a `side` the new screen is there at once.
 */
export function Passage({ turn, side, children }: { turn: unknown; side?: Side; children: ReactNode }) {
  const [desk] = useState<Way['desk']>(() => ({ turn }));
  useLayoutEffect(() => {
    desk.turn = turn;                                      // the new screen has come: its own effects run before this one
  }, [desk, turn]);
  return <Way value={useMemo(() => ({ turn, side, desk }), [turn, side, desk])}>{children}</Way>;
}

/** The screen of this number goes. Nobody took it by the end of this update: then it is gone. */
export function hand(way: Way | null, by: object, big: Big, side?: Side) {
  if (!way || big.empty) return;
  const { top, height } = big.el.getBoundingClientRect(), { desk } = way;
  const left = desk.left = { big, top, height, room: big.room, by, side };
  queueMicrotask(() => { if (desk.left === left) desk.left = undefined; });
}

/** Does this come from another screen, from which side, and is there a number to go on from? */
export function arrival(way: Way | null, by: object): { side: Side; left?: Left } | undefined {
  if (!way || calm()) return;
  const { turn, side, desk } = way, { left } = desk;
  if (side && turn !== desk.turn) return { side, left };
  // StrictMode takes a new screen off and puts it back at once: it goes on from itself.
  if (left?.side && left.by === by) return { side: left.side, left };
}

/**
 * The new screen has no number: the old one goes in a layer over it, and then the line under the sentences appears.
 * Answers with what takes the layer away early, and gives the number back if it was still there.
 */
export function depart(sheet: HTMLElement, line: HTMLElement, { big, top, height, room: { x, w, tall } }: Left, side: Side): (hand: () => void) => void {
  const over = document.createElement('div');
  const at = (e: number) => {
    const box = line.getBoundingClientRect(), home = box.top + (parseFloat(getComputedStyle(line).paddingTop) || 0);
    const H = tenth(Math.max(0, mix(height, box.bottom - home, e)));
    over.style.top = `${tenth(mix(top, home, e))}px`;
    over.style.height = `${H}px`;
    big.fit(x, w, H, mix(tall, H, e));
  };
  over.className = 'leaving';
  over.setAttribute('aria-hidden', 'true');
  over.append(big.el);
  sheet.append(over);
  at(0);
  big.side = side;
  void big.show([], { ms: 170 });
  void play(over, 170, (t) => at(STAGE(t))).then(() => over.remove());
  line.classList.add('fresh', 'late');
  return (hand) => {
    if (over.isConnected) hand();
    big.leave();
    stop(over);
    over.remove();
  };
}

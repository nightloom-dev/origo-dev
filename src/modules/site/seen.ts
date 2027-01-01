// What a screen gets along with its data: how each check ended, at which block, and what that block rests on.
import type { BlockRef, FailureCode, Trust, Verdict } from '../../contracts';
import {
  REASON_TEXT, formatAge, formatCount, formatDay, formatMany, formatNoid, formatTook, type SheetFact, type SheetLine, type SheetProps,
} from '../../ui';
import { STATUS_TEXT } from '../../ui/text';
import { FAILURE_TEXT } from './failure';

/** How a check ended on this device. `null`: it is still running. */
export type Checked = Pick<Verdict<unknown>, 'status' | 'reason'> | null;

/** What lies at one address. Amounts are in micro-NOID. */
export interface Held {
  address: string;
  holds: bigint;
  slots: number;
  check: Checked;
}

export interface Seen {
  /** The block all the checks were made at. Without it nothing is proven. */
  block: BlockRef | null;
  trust: Trust | null;
  /** Why the last answer brought nothing new. Then everything here is from before it. */
  lost: FailureCode | null;
  /** How many blocks the server is behind the last block that is verified on this device. */
  behind: bigint;
  /** The milliseconds all the checks took together, measured here. `null`: not measured. */
  took: number | null;
}

export const MICRO = 1_000_000n;
/** A drawn number has no fraction. The exact amount stands beside it or among the facts. */
export const wholeNoid = (micro: bigint) => formatCount(micro / MICRO);
/** For the note beside the sentences: what the drawn number leaves out. */
export const exactly = (micro: bigint) => (micro % MICRO ? `Exactly ${formatNoid(micro)}.` : '');
export const sum = <T>(list: readonly T[], of: (one: T) => bigint) => list.reduce((all, one) => all + of(one), 0n);

export const isProven = (check: Checked) => check?.status === 'verified';
export const isFalse = (check: Checked) => check?.status === 'rejected';
/** The server is behind a block that is known here, or the last check failed: what was proven may be over. */
export const isStale = ({ lost, behind }: Pick<Seen, 'lost' | 'behind'>) => lost !== null || behind > 0n;
/** Only this is black: every check has passed, at a known block, and nothing newer is known. */
export const isBlack = (seen: Seen, checks: readonly Checked[]) => seen.block !== null && !isStale(seen) && checks.every(isProven);
export const inkIf = (black: boolean): 'proven' | 'server' => (black ? 'proven' : 'server');

const whyNot = (check: Checked) => (check?.reason ? REASON_TEXT[check.reason] : `${STATUS_TEXT[check?.status ?? 'unverified']}.`);

/** What the device says when something is in the way. `null`: all is proven, or it is still checking. */
export function trouble(seen: Seen, checks: readonly Checked[]): string | null {
  if (seen.lost === 'server_down') return 'It does not answer now,\nso your device cannot check it.';
  if (seen.lost) return `${FAILURE_TEXT[seen.lost]}\nThis is from the last check.`;
  if (seen.behind) return `Your device knows a later block.\nThe server is ${formatMany(seen.behind, 'block')} behind.`;
  const open = checks.find((check) => check !== null && !isProven(check));
  return open ? `Your device could not prove it.\n${whyNot(open)}` : null;
}

/** A false proof says nothing about the amount, so there is no number. `what` ends the sentence. */
export const forged = (what: string, check: Checked, seen: Seen): SheetProps => ({
  said: `The server sent a false proof\n${what}.`, saidInk: 'server',
  found: whyNot(check), foundInk: 'proven',
  big: { number: '', label: 'The amount is not known' },
  stale: isStale(seen),
});

/** What stands in a row whose check has ended badly. */
export const aside = (check: Checked) => (isFalse(check) ? 'Its proof is false.' : check && !isProven(check) ? 'Not checked.' : '');

export const seenAt = ({ block }: Seen, now: bigint, black: boolean): SheetFact => ({
  name: 'Seen at',
  text: block ? `block ${formatCount(block.height)}, ${formatAge(now - block.time)}` : '',
  ink: inkIf(black),
});

export const timeLine = ({ took }: Seen): SheetLine[] => (took === null ? [] : [{ name: 'Time', text: formatTook(took), ink: 'device' }]);

/** Where the check of a block began, and whose word that is. */
export const since = (trust: Trust) =>
  trust.kind === 'history_step'
    ? 'from block 0'
    : `from block ${formatCount(trust.height)}: a checkpoint signed by ${trust.publisher} on ${formatDay(trust.publishedAt, true)}`;

export const rooted = (trust: Trust | null, height: bigint) =>
  `belongs to block ${formatCount(height)}${trust ? `, checked ${since(trust)}` : ''}`;

const COUNTS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
/** A small number as a word, for the beginning of a sentence. */
export const countWord = (count: number) => COUNTS[count] ?? formatCount(count);

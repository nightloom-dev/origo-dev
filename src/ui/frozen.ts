// What a certificate and a saved page may say: only what this device has proven, and who it trusted for that.
import type { BlockRef, Caveat, FrozenResult, Trust } from '../contracts';
import { across, cut, stems, whole } from './cut';
import { digit, moved } from './digits';
import { formatCount, formatDate } from './format';

export interface Proven {
  block: BlockRef;
  stateRoot: string;
  total: bigint;
  trust: Trust;
  notChecked: Caveat[];
  places: { name: string; address: string; total: bigint; coins: number }[];
}

/** `null` unless the whole result is verified. What the file merely says is never looked at. */
export function provenOf({ verdict, trust, places }: FrozenResult): Proven | null {
  const { status, block, facts, notChecked } = verdict;
  if (status !== 'verified' || !block || !facts || !trust) return null;
  const proven = places.flatMap(({ name, coins: { status, facts } }) =>
    status === 'verified' && facts ? [{ name, address: facts.address, total: facts.total, coins: facts.coins.length }] : []);
  return proven.length === places.length ? { block, ...facts, trust, notChecked, places: proven } : null;
}

/** What the check began with, in two lines. Goes after "Checked on … device". */
export function trustWords(trust: Trust): [string, string] {
  const block = `at block ${formatCount(trust.height)}`;
  return trust.kind === 'history_step'
    ? ['with the proof of the chain history', `(HistoryStep) ${block}.`]
    : [`from the checkpoint ${block},`, `signed by ${trust.publisher} on ${formatDate(trust.publishedAt)}.`];
}

/** A number that stands still, as one outline. It fills the room from the left. */
export function plate(text: string, room: number, h: number): string {
  const cells = cut(whole(text)), W = across(cells, room, h);
  let at = W;
  return cells.map(({ c, w, g }) => {
    at -= (g + w) * W;
    return moved(digit(c, w * W, h, ...stems(w * W, h)), at, 0);
  }).join('');
}

/**
 * The whole NOID of an amount, for the big number. The exact sum stands below it. `null` under one NOID: a big zero would
 * say that nothing was there, so no number is drawn and the headline names the exact sum.
 */
export const wholeNoid = (micro: bigint) => micro < 1_000_000n ? null : formatCount(micro / 1_000_000n);

/** Where other people find this app. */
export const home = () => location.origin + location.pathname;

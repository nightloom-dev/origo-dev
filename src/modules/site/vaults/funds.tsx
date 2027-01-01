// What the funds keep locked, and what they can spend today.
import { Action, estimateTime, formatCount, formatDay, formatMany, formatNoid, formatSpan, type SheetFact, type SheetProps, type SheetRow } from '../../../ui';
import { aside, countWord, exactly, forged, inkIf, isBlack, isFalse, isProven, isStale, seenAt, sum, trouble, wholeNoid, type Held, type Seen } from '../seen';
import { address, grey, opensIn, paths, percent, type Part } from './part';

interface Purse extends Held {
  /** The name of the row, such as the fund and the word "wallet". */
  title: string;
  /** Whose it is. */
  fund: string;
}

export interface FundsData {
  /** Who says whose the addresses are. The chain proves no name. */
  namedBy: string;
  /** All the NOID there are, in micro-NOID. `null`: not known, and then no share of it is shown. */
  supply: bigint | null;
  locks: readonly (Purse & {
    /** From this block on the owner can take it. */
    opens: bigint;
    /** Where the terms can be read. */
    terms?: string;
  })[];
  wallets: readonly Purse[];
}
type Lock = FundsData['locks'][number];

const ALL = 'locks';

export function funds({ namedBy, supply, locks, wallets }: FundsData, seen: Seen, now: bigint): Part {
  const all = locks.length === 2 ? 'Both locks' : `All ${formatCount(locks.length)} locks`;
  const height = seen.block?.height;
  const first = locks.length > 1 ? ALL : locks.length ? 'lock-0' : 'wallet-0';

  const base = (list: readonly Purse[]) => {
    const checks = list.map(({ check }) => check), holds = sum(list, (one) => one.holds), black = isBlack(seen, checks);
    return {
      checks, holds, black, ink: inkIf(black),
      shown: {
        big: { number: wholeNoid(holds), label: formatNoid(holds), proven: black, share: Number(sum(list.filter(({ check }) => isProven(check)), (one) => one.holds)) / (Number(holds) || 1) },
        stale: isStale(seen), note: exactly(holds),
        proof: paths(list.reduce((n, { slots }) => n + slots, 0), checks, namedBy, seen),
      } satisfies Partial<SheetProps>,
    };
  };

  const locked = (list: readonly Lock[]): SheetProps => {
    const [one] = list, lie = list.find(({ check }) => isFalse(check));
    if (!one) return { said: 'No lock of a fund\nis known.', saidInk: 'grey', found: 'There is nothing\nto check.' };
    if (lie) return forged(`of what ${lie.title} holds`, lie.check, seen);
    const { checks, black, ink, shown } = base(list);
    const single = list.length === 1, owners = new Set(list.map(({ fund }) => fund)).size;
    const times = list.map(({ opens }) => opens), opens = times.reduce((a, b) => (b < a ? b : a)), same = times.every((time) => time === opens);
    const closed = height !== undefined && opens > height;
    const who = single ? one.title : owners === 1 ? one.fund : `${countWord(owners)} funds`, keep = single || owners === 1 ? 'keeps' : 'keep';
    const theirs = single ? 'this lock' : owners === 1 ? one.fund : who.toLowerCase();
    const taken = closed ? `Nobody can take ${single ? 'it' : 'them'} yet.` : single ? 'The owner can take it now.' : same ? 'The owners can take them now.' : 'Not all of them are closed now.';
    const facts: SheetFact[] = [
      { name: same ? 'Opens at' : 'The first opens at', text: `block ${formatCount(opens)}`, ink },
      { name: 'That is about', text: seen.block ? formatDay(estimateTime(opens, seen.block)) : '', ink },
      { name: 'Still to go', text: height === undefined ? '' : closed ? `${formatMany(opens - height, 'block')}, ${formatSpan(opens - height)}` : 'nothing, it is open', ink },
    ];
    if (closed) facts.push({ name: 'Moved since the lock', text: black ? 'Never' : '', ink });
    return {
      ...shown,
      said: black ? `${who}\n${keep} this much NOID locked.` : `The server says ${theirs} ${keep}\nthis much NOID locked.`,
      found: trouble(seen, checks) ?? (black ? `Your device found ${single ? 'it' : all.toLowerCase()}.\n${taken}` : 'Your device is looking\nfor it in the chain.'),
      facts: [...facts, seenAt(seen, now, black)],
    };
  };

  const free = (one: Purse): SheetProps => {
    if (isFalse(one.check)) return forged(`of what ${one.title} holds`, one.check, seen);
    const { checks, holds, black, ink, shown } = base([one]);
    const facts: SheetFact[] = [
      { name: 'Belongs to', text: `${one.fund}, says ${namedBy}`, ink: 'server' },
      { name: 'Slots', text: formatCount(one.slots), ink },
      { name: 'Free to move', text: 'at any time', ink },
    ];
    if (supply) facts.push({ name: 'Of all NOID', text: percent(holds, supply, 2), ink: 'device' });
    return {
      ...shown,
      said: black ? `${one.title}\nholds this much NOID.` : `The server says ${one.title}\nholds this much NOID.`,
      found: trouble(seen, checks) ?? (black ? 'Your device checked every slot.\nThe fund can spend it.' : 'Your device is looking\nfor it in the chain.'),
      facts: [...facts, seenAt(seen, now, black)],
    };
  };

  const row = (id: string, one: Purse, state: string, link: SheetRow['cells']): SheetRow => ({
    id, name: one.title, number: isFalse(one.check) ? '' : wholeNoid(one.holds), ink: inkIf(isBlack(seen, [one.check])),
    cells: [address(one.address), aside(one.check) ? grey(aside(one.check)) : state, ...(link ?? [])],
  });
  const soonest = locks.reduce<bigint | null>((least, { opens }) => (least === null || opens < least ? opens : least), null);
  const together: SheetRow[] = locks.length > 1 && soonest !== null ? [{
    id: ALL, name: all,
    number: locks.some(({ check }) => isFalse(check)) ? '' : wholeNoid(sum(locks, ({ holds }) => holds)),
    ink: inkIf(isBlack(seen, locks.map(({ check }) => check))),
    cells: ['', locks.every(({ opens }) => opens === soonest) ? opensIn(soonest, seen) : '', ''],
  }] : [];

  return {
    first,
    view: (id) => {
      const wallet = wallets.find((_, i) => id === `wallet-${i}`), lock = locks.find((_, i) => id === `lock-${i}`);
      return wallet ? free(wallet) : locked(lock ? [lock] : locks);
    },
    groups: (tools) => [{
      before: tools, name: 'Funds', head: ['Kept by', 'Address', '', '', 'NOID'],
      rows: [
        ...together,
        ...locks.map((one, i) => row(`lock-${i}`, one, opensIn(one.opens, seen), [one.terms ? { text: <Action id={`terms-${i}`} label="Read its terms" href={one.terms} /> } : ''])),
        ...wallets.map((one, i) => row(`wallet-${i}`, one, 'free to move', [{ text: <Action id={`look-${i}`} label="Look inside" href={`#address-${one.address}`} /> }])),
      ],
    }],
  };
}

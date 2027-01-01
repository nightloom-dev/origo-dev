// What lies on an exchange: its hot wallet and every address it takes deposits on, one by one.
import { Action, formatCount, formatMany, formatNoid, type SheetGroup, type SheetProps, type SheetRow } from '../../../ui';
import { aside, exactly, forged, inkIf, isBlack, isFalse, isProven, isStale, seenAt, sum, trouble, wholeNoid, type Held, type Seen } from '../seen';
import { address, grey, paths, percent, type Part } from './part';

export interface ExchangeData {
  /** The name of the exchange. */
  name: string;
  /** Who says that the addresses are its own. */
  namedBy: string;
  /** All the NOID there are, in micro-NOID. `null`: not known, and then no share of it is shown. */
  supply: bigint | null;
  hot: Held;
  deposits: readonly (Held & {
    /** The block of its first deposit. */
    since: bigint;
  })[];
}

const ALL = 'exchange';
/** So many deposit addresses are in the table until the reader asks for the rest. */
export const FIRST_DEPOSITS = 20;

/** `showAll` is not there once every address is in the table. */
export function exchange({ name, namedBy, supply, hot, deposits }: ExchangeData, seen: Seen, now: bigint, showAll?: () => void): Part {
  const everything = [hot, ...deposits], cash = sum(deposits, ({ holds }) => holds);
  const inkOf = (list: readonly Held[]) => inkIf(isBlack(seen, list.map(({ check }) => check)));
  const numberOf = (list: readonly Held[]) => (list.some(({ check }) => isFalse(check)) ? '' : wholeNoid(sum(list, ({ holds }) => holds)));

  const view = (id: string): SheetProps => {
    const at = deposits.findIndex((_, i) => id === `deposit-${i}`), one = id === 'hot' ? hot : deposits[at];
    const list = one ? [one] : everything, checks = list.map(({ check }) => check);
    const lie = list.find(({ check }) => isFalse(check));
    if (lie) return forged(`of what ${lie === hot ? 'the hot wallet' : `deposit address ${formatCount(deposits.findIndex((d) => d === lie) + 1)}`} holds`, lie.check, seen);
    const holds = sum(list, (part) => part.holds), black = isBlack(seen, checks), sure = list.filter(({ check }) => isProven(check));
    const what = one ? 'it' : `all ${formatCount(list.length)}`;
    return {
      said: one === hot ? `The hot wallet of ${name}\nholds this much NOID.` : one ? `Deposit address ${formatCount(at + 1)}\nholds this much NOID.` : `${name} keeps\nthis much NOID for its customers.`,
      found: trouble(seen, checks) ?? (black
        ? `Your device checked ${what}.\n${supply ? `That is ${percent(holds, supply, one ? 2 : 1)} of all NOID.` : 'Every slot is there.'}`
        : `Your device is checking\n${one ? 'this address' : `${what} addresses`}.`),
      big: { number: wholeNoid(holds), label: formatNoid(holds), proven: black, share: Number(sum(sure, (part) => part.holds)) / (Number(holds) || 1) },
      stale: isStale(seen), note: exactly(holds),
      facts: [
        { name: 'Hot wallet', ...(isFalse(hot.check) ? { text: null } : { text: formatNoid(hot.holds), ink: inkOf([hot]) }) },
        { name: 'On deposit addresses', ...(deposits.some(({ check }) => isFalse(check)) ? { text: null } : { text: formatNoid(cash), ink: inkOf(deposits) }) },
        { name: 'Addresses checked', text: `${formatCount(everything.filter(({ check }) => isProven(check)).length)} of ${formatCount(everything.length)}`, ink: 'device' },
        { name: 'Whose they are', text: `${namedBy} says so`, ink: 'server' },
        seenAt(seen, now, black),
      ],
      proof: paths(list.reduce((n, { slots }) => n + slots, 0), checks, namedBy, seen),
    };
  };

  const rows = deposits.slice(0, showAll ? FIRST_DEPOSITS : undefined).map((one, i): SheetRow => ({
    id: `deposit-${i}`, name: formatCount(i + 1), number: numberOf([one]), ink: inkOf([one]),
    cells: [address(one.address), `block ${formatCount(one.since)}`, aside(one.check) ? grey(aside(one.check)) : percent(one.holds, cash)],
  }));
  return {
    first: ALL,
    view,
    groups: (tools) => [
      {
        before: tools, name: 'The exchange',
        rows: [
          { id: ALL, name: 'The whole exchange', number: numberOf(everything), ink: inkOf(everything), cells: [grey(formatMany(everything.length, 'address', 'addresses')), '', ''] },
          { id: 'hot', name: 'Hot wallet', number: numberOf([hot]), ink: inkOf([hot]), cells: [address(hot.address), formatMany(hot.slots, 'slot'), grey(aside(hot.check) || 'It pays out from here.')] },
        ],
      },
      ...(rows.length ? [{
        before: (
          <div className="tools">
            <h2>{formatMany(deposits.length, 'address', 'addresses')} it takes deposits on</h2>
            {showAll && <Action id="every" label={`Show all ${formatCount(deposits.length)}`} run={showAll} />}
          </div>
        ),
        name: 'Deposit addresses', head: ['Deposit', 'Address', ['Since', 'since'], ['Of all deposits', 'share'], 'NOID'] satisfies SheetGroup['head'], rows,
      }] : []),
    ],
  };
}

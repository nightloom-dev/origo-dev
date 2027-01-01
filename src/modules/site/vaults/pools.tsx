// Who finds the blocks. Every number is as wide as its share.
import { formatCount, formatMany, formatNoid, formatSize, shares, type SheetProps, type SheetRow } from '../../../ui';
import { aside, countWord, forged, inkIf, isBlack, isFalse, isStale, seenAt, timeLine, trouble, type Checked, type Seen } from '../seen';
import { address, grey, percent, type Part } from './part';

export interface PoolsData {
  /** Who says which pool an address belongs to. */
  namedBy: string;
  /** The check of all the headers the blocks were counted in. */
  check: Checked;
  /** The size of those headers. `null`: not measured. */
  bytes: number | null;
  /** The largest first. At most five: the last one may be everybody else together. */
  pools: readonly {
    name: string;
    blocks: number;
    /** `null`: not one owner. */
    owner: { address: string; holds: bigint; check: Checked } | null;
    /** How many addresses are behind it, if it is not one owner. */
    miners?: number;
  }[];
}

const ALL = 'pools';
/** Between two numbers, as a share of the width. */
const GAP = .018;

export function pools({ namedBy, check, bytes, pools: given }: PoolsData, seen: Seen, now: bigint): Part {
  const list = given.filter(({ blocks }) => blocks > 0), total = list.reduce((n, { blocks }) => n + blocks, 0);
  const black = isBlack(seen, [check]), ink = inkIf(black), mine = black ? 'proven' : 'device';
  const last = `of the last ${formatMany(total, 'block')}`, lie = isFalse(check);

  const view = (id: string): SheetProps => {
    if (!total) return { said: 'No block\nis counted yet.', saidInk: 'grey', found: 'There is nothing\nto check.' };
    if (lie) return forged('about who finds the blocks', check, seen);
    const one = list.find((_, i) => id === `pool-${i}`), top = list.filter(({ owner }) => owner).slice(0, 3), room = 1 - GAP * (list.length - 1);
    const found = top.reduce((n, { blocks }) => n + blocks, 0), owner = one?.owner;
    return {
      said: one ? `${one.name} found this many\n${last}.`
        : top.length ? `${top.length === 1 ? 'One pool' : `${countWord(top.length)} pools`} found ${percent(found, total, 0)}\n${last}.` : `No known pool found any\n${last}.`,
      found: trouble(seen, [check]) ?? (black ? 'Your device counted\nthe headers itself.' : 'Your device is counting\nthe headers.'),
      big: one ? { number: formatCount(one.blocks), label: formatMany(one.blocks, 'block'), proven: black } : {
        number: shares(list.map(({ blocks }) => ({ text: (100 * blocks / total).toFixed(0), share: blocks })), GAP),
        label: list.map(({ name, blocks }) => `${name} ${percent(blocks, total, 0)}`).join(', '),
        proven: black,
      },
      stale: isStale(seen),
      widths: one ? undefined : list.map(({ blocks }, i) => room * blocks / total + (i < list.length - 1 ? GAP : 0)),
      facts: one ? [
        { name: 'Share', text: percent(one.blocks, total), ink },
        { name: 'Counted', text: formatMany(total, 'header'), ink: 'device' },
        { name: 'The name', text: `says ${namedBy}`, ink: 'server' },
        { name: 'Holds', ...(!owner ? { text: 'not one owner', ink: 'grey' } : isFalse(owner.check) ? { text: null } : { text: formatNoid(owner.holds), ink: inkIf(isBlack(seen, [owner.check])) }) },
        seenAt(seen, now, black),
      ] : list.map(({ name, blocks }) => ({ name, text: percent(blocks, total), ink })),
      proof: {
        sent: [
          { name: 'Headers', text: bytes === null ? formatCount(total) : `${formatCount(total)}, ${formatSize(bytes)}`, ink },
          { name: 'Names of the pools', text: `from ${namedBy}`, ink: 'server' },
        ],
        checked: [
          { name: 'Headers', text: black ? 'each one names the one before it' : 'checking', ink: mine },
          { name: 'Finders', text: black ? 'counted by the address in every header' : 'counting', ink: mine },
          { name: 'Names', text: 'nothing in the chain proves a name', ink: 'device' },
          ...timeLine(seen),
        ],
      },
    };
  };

  const number = (blocks: number) => (lie ? '' : formatCount(blocks)), share = (blocks: number) => (lie ? '' : percent(blocks, total));
  return {
    first: ALL,
    view,
    groups: (tools) => [{
      before: tools, name: 'Pools', head: ['Pool', 'Address', ['Share', 'share'], ['Holds', 'holds'], `Blocks of ${formatCount(total)}`],
      rows: total ? [
        { id: ALL, name: 'Everybody', number: number(total), ink, stays: true, cells: ['', lie ? '' : '100%', ''] },
        ...list.map(({ name, blocks, owner, miners }, i): SheetRow => ({
          id: `pool-${i}`, name, number: number(blocks), ink,
          cells: [
            owner ? address(owner.address) : grey(miners === undefined ? '' : formatMany(miners, 'miner')),
            share(blocks),
            !owner ? '' : aside(owner.check) ? grey(aside(owner.check)) : { text: formatNoid(owner.holds), ink: inkIf(isBlack(seen, [owner.check])) },
          ],
        })),
      ] : undefined,
    }],
  };
}

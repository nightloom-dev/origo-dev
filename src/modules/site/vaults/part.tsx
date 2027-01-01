// What the four parts of Vaults have in common. A part only turns data into words: the sheet and its state are in `vaults.tsx`.
import type { ReactNode } from 'react';
import { CopyAction, formatCount, formatMany, shortAddress, shortRoot, type SheetGroup, type SheetProps } from '../../../ui';
import { inkIf, isBlack, rooted, timeLine, type Checked, type Seen } from '../seen';

export interface Part {
  /** The row that is chosen when the part opens. */
  first: string;
  view: (id: string) => SheetProps;
  /** `tools` stands above the first table. */
  groups: (tools: ReactNode) => SheetGroup[];
}

export const percent = (part: bigint | number, all: bigint | number, digits = 1) => `${(Number(all) && (100 * Number(part)) / Number(all)).toFixed(digits)}%`;

export const address = (text: string) => ({ text: <CopyAction className="act address" title="Copy the address" label={shortAddress(text)} text={text} /> });
export const grey = (text: string, span = 1) => ({ text, ink: 'grey' as const, span });

/** Both plates of a number that is made of slots. */
export function paths(slots: number, checks: readonly Checked[], namedBy: string, seen: Seen): SheetProps['proof'] {
  const { block, trust } = seen;
  if (!block) return undefined;
  const black = isBlack(seen, checks), ink = inkIf(black), mine = black ? 'proven' : 'device';
  return {
    sent: [
      { name: 'Slots', text: `${formatCount(slots)} with their paths`, ink },
      { name: 'Block', text: `${formatCount(block.height)}, ${shortRoot(block.hash)}`, ink },
      { name: 'Whose they are', text: `names from ${namedBy}`, ink: 'server' },
    ],
    checked: [
      { name: 'Paths', text: black ? 'all end at the state root of the block' : 'not all of them yet', ink: mine },
      { name: 'State root', text: rooted(trust, block.height), ink: mine },
      { name: 'Whose they are', text: 'nothing in the chain proves a name', ink: 'device' },
      ...timeLine(seen),
    ],
  };
}

export const opensIn = (opens: bigint, { block }: Seen) =>
  (!block ? `opens at block ${formatCount(opens)}` : opens > block.height ? `opens in ${formatMany(opens - block.height, 'block')}` : 'open now');

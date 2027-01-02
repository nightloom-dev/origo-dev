// The head of every page: the logo, the one field and the menu. On a phone the menu stands at the bottom.
import type { Ref } from 'react';
import { HIDDEN } from './hidden';
import { Mark } from './mark';
import { Search, type SearchHandle } from './search';

/** The words of the menu from left to right, without the hidden ones. */
export const MENU = ([
  ['portfolio', 'Portfolio'],
  ['receipts', 'Receipts'],
  ['vaults', 'Vaults'],
  ['lab', 'Lie lab'],
  ['developers', 'Developers'],
] as const).filter(([word]) => !HIDDEN.includes(word));

interface HeaderProps {
  /** The screen that is open, by its word in the address of the page. */
  at: string;
  /** The newest block a server has named, and the newest one this device has checked. */
  said: bigint | null;
  proven: bigint | null;
  offline?: boolean;
  /** See `Search`. */
  open: (file: Uint8Array) => Promise<string | undefined>;
  search?: Ref<SearchHandle>;
}

export function Header({ at, said, proven, offline, open, search }: HeaderProps) {
  return (
    <header>
      <Search ref={search} offline={offline} open={open} before={<Mark said={said} proven={proven} />}>
        <nav aria-label="Screens">
          {MENU.map(([word, label]) => (
            <a key={word} href={`#${word}`} aria-current={word === at ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </nav>
      </Search>
    </header>
  );
}

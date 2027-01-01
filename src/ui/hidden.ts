/**
 * Places of the design that have no real source of data yet. The menu, the search, the router and the screens skip them.
 * A place leaves this list only when its source exists.
 */
export const HIDDEN: readonly string[] = [
  // Screens, by the word in the address of the page.
  'name',
  'vaults',
  'vaults-funds',
  'vaults-exchange',
  'vaults-pools',
  'vaults-votes',
  // Parts of the other screens.
  'worth-now',
  'currency',
  'tokens',
  'items',
  'is-it-an-exchange',
  'ask-my-wallet',
  'hidden-coin',
  'table-price',
  '@name',
];

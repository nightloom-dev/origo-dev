# Module site

- Owner: naezo (see OWNERS)
- Paths: `src/modules/site/`, `src/app/`, `tests/site/`
- Contracts: `Engine` in `src/contracts`
- Related ADRs: ADR-0006, ADR-0009, ADR-0010, ADR-0011

## Purpose

The app at `/app/`: the shell and the screens Check, Address, Portfolio, Lie lab and Frozen proof. Name and Vaults are carried
over but hidden: nothing tells us names, funds, exchanges, pools or votes yet.

## Public API

`Site`: takes an `Engine`, the document screens and, in a build on recorded data, the promise of what the recording says about itself. Routes: `#check` (the default), `#address-<address>`, `#portfolio`,
`#receipts`, `#contract`, `#developers`, `#lab`, `#proof`, `#find-<text>`. A hidden or unknown route opens Check.

## Depends on

src/contracts, src/ui.

## Notes for the worker

- The layout is `Sheet` of `src/ui`; a screen only fills it. The source of a screen is `docs/spec/sources/design/app/screens/`.
- Address is `address.tsx`. Black only for a verified answer of a server that is not behind. "From block 0" only for a proven history.
- States of every screen: computing, verified, not verified, forgery, server down, server behind.
- 375 px and the keyboard always work. Text that looks like a secret is neither sent nor stored. A field for free text gets `onSecret`.
- Check shows the real stages of `checkTip`. The stages carry no height, so the number is empty until the first answer comes.
  Its plate (`plate.ts`) crosses the page once, only during the first check, and a wheel, a key or another screen removes it for good.
- The way to another screen is the `Passage` of `src/ui`. Its side follows the logo and the menu (`sideOf` in `route.ts`); a screen
  without a word there lies behind the last one. The same screen with another address or file is no way: all is there at once.
- The card for X is offered only while the newest answer is verified. It is a snapshot: a later block does not change it.
- A build on recorded data (`recording.tsx`): `recorded` is `null` on a usual site. Else the notice stands over every screen, the
  clock is `null` and a date stands where the age was, a good answer is never asked for again, and the source is called the
  recording (`sourced` of `src/ui`), also in what is taken away: the card for X, the certificate and the saved page. An address that is not in it is neither empty nor false: the screen offers those that are.
- "From block 0" and "No server was trusted" appear only with `trust.kind = history_step`.
- A repeated check waits at least 30 s and at least ten times the duration of the last one.
- Portfolio checks its addresses one after another (`places.ts`). Amounts are added up in black only when all of them are
  proven at the same block: between two blocks a coin can move from one address to another. An address that fails is named,
  and the sum of the others stays, in olive. A false proof is told before any other failure. A tip that comes during the wait
  starts a check when the wait is over. Only `checkAddress` goes out, and a note has no way into it.
- "Take it with you" (`take.tsx`) is the last group of the portfolio. One answer of `Engine.freeze` makes the frozen proof, the
  certificate, the saved page and the table (`save.ts`), and it is used again until the block or the places change. Nothing is
  saved unless all of it is verified. Addresses without coins are named as left out. The table has exact amounts and no price.
- A vault file (`vaultfile.ts`) holds what the storage holds, under a password: PBKDF2 and AES-GCM of the browser. Opening one
  only adds to what is here. It goes through `store.keep`, so the same checks as for any other data apply.
- Frozen proof is `proof.tsx`. The names of places are the words of the author of the file, and the screen says so.
- Lie lab is `lab.tsx`, its words are `lies.ts`. Every lie goes through `Engine.playLie`, the number of the reader too. The sentence and
  the reason follow the verdict that comes back: an unexpected reason gets a sentence that claims less, and a false number that was
  let through is called a fault of Origo. `played = null` says why there is nothing to compare with. The list has the one server
  this page can ask.
- A new screen takes `ScreenProps` and goes into `SCREENS` in `index.tsx`, unless a dropped file opens it. `Plain` holds the screens that do not use `Sheet` yet.
- A file opens its own screen and lives in memory until the page is closed: the receipt of a payment on `#receipts`; a
  contract, its receipt and the recovery details of a vote on `#contract`; a frozen proof on `#proof`; a vault file on
  `#portfolio`, where it waits for its password. What is neither a receipt nor a contract is tried as a frozen proof. It never
  gets into the page address or the storage by itself. A receipt that was kept and then removed is forgotten on the way to
  another screen. The receipts screen can name the one it shows but does not keep with `hold`; the shell gives it back as
  `file`.
- The shell checks a file to learn its kind. `#receipts` gets the bytes and checks them again; `#contract` and `#proof` get the
  result.
- Only `src/app` may import the document screens and pass them in.
- Name (`name.tsx`) and Vaults (`vaults.tsx`, one file for each tab in `vaults/`) get all their data as props and ask nobody.
  They are not in `SCREENS`, so they are not in the build either, and their addresses open Check. To show one: find a source,
  record it in the assumptions, pass its answer and its checks in, take the word out of `HIDDEN` and add the screen to `SCREENS`.
  A part of Vaults without a source has no tab. A tab is a part of the page address, and changing it must not remount the screen.
- `seen.ts` holds what such a screen knows about its data: how each check ended, the block, what it rests on. Black is `isBlack`.

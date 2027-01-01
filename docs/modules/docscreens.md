# Module docscreens

- Owner: artem (see OWNERS)
- Paths: `src/modules/docscreens/`, `tests/docscreens/`
- Contracts: `DocumentResult` in `src/contracts`
- Related ADRs: ADR-0006, ADR-0009

## Purpose

The Receipts, Contract and Developers screens, built on the sheet of `src/ui`.

## Public API

- `ReceiptsScreen`: `ScreenProps` and `file`, a receipt dropped on the page or opened from the search. It is shown at once
  and kept only when the reader says so.
- `ContractScreen`: `ScreenProps` and `file`, a contract dropped on the page or opened from the search. Without a file it
  shows the first contract of the portfolio. The reader adds it to the portfolio or takes it out here.
- `DevelopersScreen`: `ScreenProps`. The line that brings our package into a program, how to build it, the forgeries the core
  refuses, and what is still trusted. It uses only `tip`: for its measured time and for the checkpoint, its signer and its
  date.
- `DocumentScreen`: one checked document. A payment receipt and a contract are drawn the same way as on their own screens.

## Depends on

src/contracts, src/ui.

## Notes for the worker

- `receipt.ts` turns an answer of the engine into the data of a sheet, `receipts.tsx` keeps the list. No amount is known
  before the verdict, and a rejected receipt has none.
- A receipt that holds by itself and its block in the main chain are two verdicts. Without the second one nothing is
  black and the words "verified" and "confirmed" are not on the page.
- The check asks the server for block headers, so the screen does not say that nobody is asked.
- An unknown contract is shown as its rules, without a guess about its purpose or about whether its terms can change.
- Nothing on the Developers screen is typed in by hand that can be read: the size and the SHA-256 are counted from the
  `.wasm` the page loads, the commit comes from `vendor/upstream.json`. Its commands and examples run in the tests.
- `forgeries.ts` lists forgeries of the Rust tests. A test compares both, so change them together.
- `terms.ts` turns a checked contract into the data of a sheet, `contract.tsx` asks the engine and keeps the portfolio.
  Every phrase is made from the rules, and the byte numbers are the real places in the 699 bytes.
- The terms alone are never `verified`: they have no block. The page of a contract is black only when the coins at the
  address made from the terms are `verified` and their block is not older than one this device knew before it asked.
  That block is kept with every question, so a second check and a second file are measured anew. A late answer can be
  asked for again.
- `coins: null` is "not checked". `no_coins_named` is "the server named no coins". Neither is zero or "empty".
- Blocks left are counted from the newest proven block. Without one the height is the server's, the sentence says so and
  there is no date.
- The terms cannot be saved as a file from this screen yet: `src/ui` has no helper for it.

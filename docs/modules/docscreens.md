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
- `DocumentScreen`: one checked document. A payment receipt is drawn the same way as on the Receipts screen.
- `DevelopersScreen`: `ScreenProps`. The line that brings our package into a program, how to build it, the forgeries the core
  refuses, and what is still trusted. It uses only `tip`: for its measured time and for the checkpoint, its signer and its
  date.

## Depends on

src/contracts, src/ui.

## Notes for the worker

- `receipt.ts` turns an answer of the engine into the data of a sheet, `receipts.tsx` keeps the list. No amount is known
  before the verdict, and a rejected receipt has none.
- A receipt that holds by itself and its block in the main chain are two verdicts. Without the second one nothing is
  black and the words "verified" and "confirmed" are not on the page.
- The check asks the server for block headers, so the screen does not say that nobody is asked.
- An unknown contract is shown as its rules, without a guess about its purpose.
- Nothing on the Developers screen is typed in by hand that can be read: the size and the SHA-256 are counted from the
  `.wasm` the page loads, the commit comes from `vendor/upstream.json`. Its commands and examples run in the tests.
- `forgeries.ts` lists forgeries of the Rust tests. A test compares both, so change them together.

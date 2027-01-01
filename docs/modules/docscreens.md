# Module docscreens

- Owner: artem (see OWNERS)
- Paths: `src/modules/docscreens/`, `tests/docscreens/`
- Contracts: `DocumentResult` in `src/contracts`
- Related ADRs: ADR-0006, ADR-0009

## Purpose

The Receipts, Contract and Developers screens, built on the sheet of `src/ui`.

## Public API

`DocumentScreen`.

## Depends on

src/contracts, src/ui.

## Notes for the worker

- An unknown contract is shown as its rules, without a guess about its purpose.

# Module ui

- Owner: naezo (see OWNERS)
- Paths: `src/ui/`
- Contracts: types in `src/contracts`
- Related ADRs: ADR-0006

## Purpose

Components shared by all screens: the verdict, the block with its age, caveats, reasons in plain words.

## Public API

`VerdictCard`, `formatNoid`, `useNow` (the current time for the age of a block; it moves on while the page is open).

## Depends on

src/contracts.

## Notes for the worker

- No requests and no checks. The word "verified" appears only for the status `verified`.

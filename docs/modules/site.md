# Module site

- Owner: naezo (see OWNERS)
- Paths: `src/modules/site/`, `src/app/`, `tests/site/`
- Contracts: `Engine` in `src/contracts`
- Related ADRs: ADR-0006

## Purpose

The page: shell, input line, Address, Watchlist and What is verified.

## Public API

`Site`: takes an `Engine` and the screen for documents. Routes: `#/address/<address>`, `#/document`.

## Depends on

src/contracts, src/ui.

## Notes for the worker

- 375 px first, everything works from the keyboard.
- Text that looks like a secret is neither sent nor stored.
- Only `src/app` may import the document screens and pass them in.

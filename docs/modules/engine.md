# Module engine

- Owner: naezo (see OWNERS)
- Paths: `src/modules/engine/`, `tests/engine/`
- Contracts: `contracts/relay-http.md`, `Engine` in `src/contracts`
- Related ADRs: ADR-0005, ADR-0007

## Purpose

Runs in a Web Worker: fetches the checkpoint, headers and proofs, calls the core, returns one result to a screen.

## Public API

`startEngine()` returns `Engine`.

## Depends on

src/contracts, src/core.

## Notes for the worker

- `createEngine` takes what it needs from outside (module bytes, `fetch`), so tests run without a worker.
- A failure of the server is `ok: false`, never a verdict. Addresses never go to the console.

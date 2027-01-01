# Module wasm

- Owner: naezo (see OWNERS)
- Paths: `crates/wasm/`, `src/core/`
- Contracts: `contracts/core.md`
- Related ADRs: ADR-0005

## Purpose

The one WebAssembly module and its TypeScript binding.

## Public API

`loadCore(bytes)` returns `Core`. In Rust: `Session::call`.

## Depends on

contracts, chain, history, documents; `serde_json`.

## Notes for the worker

- A new 64-bit field goes into `BIGINT_FIELDS` of `src/core/index.ts`.
- `npm run wasm:debug` builds the module for the tests, `npm run wasm` the one for the site.

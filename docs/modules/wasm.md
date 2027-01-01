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
- `.cargo/config.toml` runs `crates/wasm/remap-paths.sh` around the compiler, so the bytes of the module do not depend on the
  folders of the machine. Cargo does not rebuild when this script changes: rename the flag in the same file together with the script.

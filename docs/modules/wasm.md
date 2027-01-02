# Module wasm

- Owner: naezo (see OWNERS)
- Paths: `crates/wasm/`, `src/core/`
- Contracts: `contracts/core.md`
- Related ADRs: ADR-0005

## Purpose

The one WebAssembly module and its TypeScript binding.

## Public API

`loadCore(bytes)` returns `Core`. In Rust: `Session::call`.

## Checkpoint key

The module trusts one Ed25519 public key, `CHECKPOINT_KEYS` in `crates/wasm/src/api.rs`: the publisher's (`nightloom`). The
secret key stays with the publisher, never in the repository, CI or a server.

To update `checkpoint.json` (format: `contracts/checkpoint.md`), the publisher runs on their own machine:

```bash
cargo run -p chain --example sign_checkpoint -- KEY_FILE HEIGHT HASH [HEIGHT HASH]... > checkpoint.json
```

- Heights strictly increase, about one per 2 880 blocks, 1 to 4096 of them.
- The newest block is at least 18 blocks below the tip when signed.
- Take every hash from a node you trust: the signature vouches for it.

A new key means a new build of the module.

## Depends on

contracts, chain, history, documents; `serde_json`.

## Notes for the worker

- A new 64-bit field goes into `BIGINT_FIELDS` of `src/core/index.ts`.
- `npm run wasm:debug` builds the module for the tests, `npm run wasm` the one for the site.
- `.cargo/config.toml` runs `crates/wasm/remap-paths.sh` around the compiler, so the bytes of the module do not depend on the
  folders of the machine. Cargo does not rebuild when this script changes: rename the flag in the same file together with the script.

# ADR-0004: Network rules are vendored files of Parano1d

- Status: accepted
- Date: 2027-01-01
- Decided by: naezo

## Context

A network rule written again is a rule written wrong. The crates of Parano1d cannot be used as they are: `noid_chain` pulls in
libmdbx and zstd, which do not build for `wasm32-unknown-unknown`, and they are not on crates.io.

## Options

1. Git dependency: brings the whole node, does not build for the browser.
2. Rewrite the needed parts: small, but every difference is a silent bug.
3. Copy the needed files, keep them unchanged, record their origin.

## Decision

Option 3. `vendor/` holds `noid_core`, `noid_poseidon2b`, `noid_tx` and a trimmed `noid_chain` from commit
`6a483f5d9510a7cceec9dbc9df73793f5eda38d2` (2.1.1). `vendor/upstream.json` lists every file with its SHA-256 upstream; a changed
file also says what was changed and why. Only manifests, module lists and one cut file differ; no rule does.

External crates the vendored code needs, and the two that our contracts use for JSON:
`serde`, `serde_json`, `zeroize`, `rayon`, `bech32`, `hex`.

`rayon` runs on one thread in the browser. Protocol versions, activation heights and hash domains stay in the vendored files,
so a network upgrade is a new copy and not an edit.

## Consequences

- Invariants: INV-13, every vendored file matches its record.
- Dependencies: the six crates above.
- Affected modules: chain, history, documents use the vendored crates; nobody edits them.
- The size of a branch does not count `vendor/`.

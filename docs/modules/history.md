# Module history

- Owner: naezo (see OWNERS)
- Paths: `crates/history/`
- Contracts: `contracts/core.md`
- Related ADRs: ADR-0004, ADR-0007

## Purpose

Checks the recursive proof of the whole history, so that no publisher has to be trusted.

## Public API

`verify_history_step`.

## Depends on

contracts; later more vendored crates.

## Notes for the worker

- Until the probe shows that it works, the result is `unverified` with `not_supported_here`.
- The matrices are about 1 GB unpacked: measure time and peak memory natively first.

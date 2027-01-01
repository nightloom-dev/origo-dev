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

- The result stays `unverified` with `not_supported_here` until an ADR says otherwise.

## What the probe measured

- The retirement certificate of the network proves the history from block 0 to block 279,369 without any matrix. In
  Chromium on a computer it is accepted in about 20 s on one thread with 224 MiB of memory; natively in 0.8 s on
  four threads. Three damaged copies were rejected.
- The download is about 24 MB: the certificate (12.9 MB) and a memory snapshot (10.5 MB compressed) that replaces a
  minute of setup.
- It proves a fixed past boundary, never the current tip.
- Terminals from block 279,370 on need matrices of 161, 377 and 488 MB. Scanning them natively took up to 1.6 GB of
  memory, so the browser does not check them. No such mainnet terminal was available to test.
- Not measured: a real phone, Firefox, Safari.
- The upstream code needs patches for wasm32: no mdbx storage, no threads or clock, a 64 MB stack, and an integer
  carry-less multiplication instead of the bit loops.

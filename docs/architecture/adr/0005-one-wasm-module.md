# ADR-0005: One WebAssembly module with a framed JSON interface

- Status: accepted
- Date: 2027-01-01
- Decided by: naezo

## Context

The site and the npm package must run the same checks. Two builds must give the same bytes. A 64-bit number must not become a
JavaScript `number`. JavaScript must not be able to present its own data as a verified block.

## Options

1. wasm-bindgen: generated glue, another tool whose version changes the output, objects with 64-bit fields by hand anyway.
2. Plain exports with a framed request and a JSON answer.

## Decision

Option 2. `crates/wasm` exports `origo_alloc`, `origo_free` and `origo_call`. A request is the length of the JSON, the JSON and
a binary part; an answer is a length and JSON. The module imports nothing, so it has no network, files or clock.

Verified chains stay inside the module. JavaScript gets the number of a chain and names a height in it.

`crates/wasm` joins the module crates, as `src/app` joins the modules of the site. It is the only crate that may depend on
several of them, and no crate depends on it. It is the only crate with `unsafe` code.

`src/core` is the binding: it turns decimal strings into `bigint` by field name. A new 64-bit field is added to that list.

## Consequences

- Invariants: INV-14 (only header checks create a verified block), INV-15 (shared code depends only on contracts), INV-16
  (only the app joins modules), INV-17 (the codes are the same in Rust and TypeScript). INV-10 gets one exception: `wasm`.
- Dependencies: none.
- A panic in the module aborts the instance. The engine restarts it and reports `core_failed`; a check must return a verdict
  for any bytes.

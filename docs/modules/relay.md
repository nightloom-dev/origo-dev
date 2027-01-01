# Module relay

- Owner: artem (see OWNERS)
- Paths: `crates/relay/`, `deploy/`
- Contracts: `contracts/relay-http.md`
- Related ADRs: none yet: HTTP crates need one

## Purpose

Lets a browser read a node that listens on `127.0.0.1` only.

## Public API

HTTP paths of the contract.

## Depends on

contracts for the JSON of a slot proof.

## Notes for the worker

- Addresses and IP addresses are not logged.
- The node refuses requests with `Origin`.
- `getSlotProof` needs a node built from the pinned commit: the last release does not have it.

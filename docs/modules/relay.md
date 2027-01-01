# Module relay

- Owner: artem (see OWNERS)
- Paths: `crates/relay/`, `deploy/`
- Contracts: `contracts/relay-http.md`
- Related ADRs: ADR-0008

## Purpose

Lets a browser read a node that listens on `127.0.0.1` only.

## Public API

HTTP paths of the contract.

Settings from the environment: `RELAY_LISTEN` (`127.0.0.1:8787`), `RELAY_NODE` (`http://127.0.0.1:9601`).

## Depends on

contracts for the JSON of a slot proof.

## Notes for the worker

- Addresses and IP addresses are not logged.
- The node refuses requests with `Origin`.
- `getSlotProof` needs a node built from the pinned commit: the last release does not have it.
- `deploy/` starts a node and the relay with Docker Compose. A restarted container gets a new network namespace and would leave the
  relay in the old one, so `run-node.sh` restarts the node inside its container.
- The commit in `deploy/node.Dockerfile` follows `vendor/upstream.json`; a test compares them.

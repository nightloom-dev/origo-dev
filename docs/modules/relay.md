# Module relay

- Owner: artem (see OWNERS)
- Paths: `crates/relay/`, `deploy/`
- Contracts: `contracts/relay-http.md`
- Related ADRs: ADR-0008

## Purpose

Lets a browser read a node that listens on `127.0.0.1` only.

## Public API

HTTP paths of the contract.

Settings from the environment: `RELAY_LISTEN` (`127.0.0.1:8787`), `RELAY_NODE` (`http://127.0.0.1:9601`),
`RELAY_TRUST_PROXY` (`1` takes the client address from `X-Forwarded-For`).

Limits: 600 requests a minute from one address; 16 slot proofs at the node and waiting for it, also those of `/rpc`;
30 seconds to send the headers of a request, after which the connection is closed, an idle one too;
10 seconds for the body of `/rpc`, then 400; a node that is busy with a proof is asked again for 30 seconds, then 503.

`deploy/record.py` records the answers of a running relay at one block, as files for a site without a server.

## Depends on

contracts for the JSON of a slot proof; the vendored `noid_poseidon2b` to read an address.

## Notes for the worker

- Addresses and IP addresses are not logged.
- The node refuses requests with `Origin`.
- `getSlotProof` needs a node built from the pinned commit: the last release does not have it.
- `deploy/compose.yml` starts a node, the relay and the site; `deploy/own-node.yml` the relay and the site next to a node that
  already runs. Caddy serves both under one address and does not log requests.
- A restarted container gets a new network namespace and would leave the relay
  in the old one, so `run-node.sh` restarts the node inside its container.
- The commit in `deploy/node.Dockerfile` follows `vendor/upstream.json`; a test compares them.

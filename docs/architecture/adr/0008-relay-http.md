# ADR-0008: The relay is axum on tokio, with a plain HTTP client to the node

- Status: accepted
- Date: 2027-01-01
- Decided by: artem

## Context

The relay answers the paths of `contracts/relay-http.md` and asks a node that listens on `127.0.0.1` only. It needs an HTTP
server, an HTTP client and a timer. The node is always on the same host, so the client needs no TLS, no proxy and no redirects.
TLS for browsers is the job of the reverse proxy in front of the relay.

## Options

1. `axum` with `reqwest`: one call for a request, but `reqwest` brings a URL parser with Unicode tables even without TLS.
2. `axum` with the client of `hyper-util`: both are already built for `axum`, so the client adds one direct crate and no new code.
3. A hand-written HTTP/1.1 client: no crate, but chunked bodies and keep-alive are easy to get wrong.

## Decision

Option 2. `axum` with the features `http1`, `json`, `query` and `tokio` only; `tokio` with `rt-multi-thread`, `net`, `time`, `sync`,
`macros` and `signal`; `hyper-util` with `client-legacy`, `http1`, `server`,
`service` and `tokio`.

- Tests start the relay and a fake node on port 0 in the same process, so they need no extra test crate.
- The limit of requests per address, the cache of headers and the queue for proofs are a few lines on the standard library and
  `tokio::sync`. No crate for them.
- The server loop is ours, on `server` and `service` of `hyper-util`: `axum::serve` gives hyper no timer, so a connection that never
  finished its headers stayed open for ever.
- There is no logging crate. The relay prints its start, its stop and the failures of the node, never an address, a path or a body.
- In Docker the relay shares the network namespace of the node, so the node keeps listening on `127.0.0.1` and needs no bearer key.

## Consequences

- Dependencies: `axum`, `tokio`, `hyper-util`. `serde`, `serde_json` and `hex` come from ADR-0004.
- Affected modules: relay only. These crates never reach the WebAssembly module.

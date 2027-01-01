# Module sdk

- Owner: artem (see OWNERS)
- Paths: `src/modules/sdk/`, `tests/sdk/`
- Contracts: types in `src/contracts`, `contracts/relay-http.md`
- Related ADRs: ADR-0005

## Purpose

The npm package: the same checks as the site and an `RpcTransport` without loss of 64-bit numbers.

## Public API

`loadCore`, all types of the contracts, `JsonRpcTransport` with its `RpcTransport` interface and the errors `RpcError`,
`StateChangedError` and `ProtocolError`.

## Depends on

src/contracts, src/core.

## Notes for the worker

- Compatible with `@parano1d/sdk` 0.1.1 from npm.

# Origo

Check Parano1d coins, receipts and contracts on your own device, without trusting a server.

> Work in progress: started on January 1, 2027.
>
> **Works now:** the verifier has the checks of block headers, coins, payment receipts, contract files and contract receipts,
> and it finds the contract in a voting recovery file. The page runs it in the browser, and the read-only relay and the
> JavaScript package (not on npm yet) are in this repository.
>
> **Not yet:** nothing on the site can come out as verified. The chain is checked from a signed checkpoint, and both the
> publisher's key in the verifier and the signed file are still missing. Until they are here, the page can say
> that a contract file is well formed or that a receipt is forged, but it cannot confirm a coin or a payment.

## Why

A block explorer shows what its server says. Origo downloads the proof and recomputes it in the browser, so a server cannot
invent a coin or a payment. It can still hide one, and Origo says so next to every result.

## Quick start

Needs Node.js 24 and Rust (the version is in `rust-toolchain.toml`).

```bash
npm ci
npm start        # builds the verifier and the site, then serves it on http://localhost:4173
```

## Run it on a server

With Docker, [deploy/README.md](deploy/README.md) starts the site and the relay, with a node or next to your own.

## How it works

1. The page sends an address or a file to a Web Worker.
2. The worker fetches headers and a Merkle proof through a read-only relay.
3. One WebAssembly module, written in Rust, checks the proof. It has no access to the network, files or the clock.
4. The page shows the result, the block, its age and what the check does not prove.

The rules of the network are files of [Parano1d](https://github.com/ignotusnemo/parano1d), copied from a pinned commit; see
`vendor/README.md`.

## License

Apache-2.0, see `LICENSE`.

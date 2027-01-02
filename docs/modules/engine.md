# Module engine

- Owner: naezo (see OWNERS)
- Paths: `src/modules/engine/`, `tests/engine/`
- Contracts: `contracts/relay-http.md`, `contracts/recorded.md`, `Engine` in `src/contracts`
- Related ADRs: ADR-0005, ADR-0007, ADR-0009, ADR-0010, ADR-0011

## Purpose

Runs in a Web Worker: fetches the checkpoint, headers and proofs, calls the core, returns one result to a screen.

## Public API

`startEngine()` returns `Engine`.

`recording()` is `null` on a usual site. On a recorded one it is a promise of `Recording`: when it was recorded, the tip, the
first height and the addresses that can be checked. It is rejected when `about.json` cannot be read.

## Two builds

| Command | Mode of Vite | Answers of the relay | `public/recorded/` |
| --- | --- | --- | --- |
| `npm run site` | `production` | `/v1/…` under the address of the site | not in `dist/` |
| `npm run site:recorded` | `recorded` | `/recorded/…`, files of the site | in `dist/recorded/` |

The mode is fixed when the site is built: `RECORDED` in `recorded.ts` picks the `fetch` of the engine, and `vite.config.ts` leaves
the files out of a usual build. Nothing switches at run time. `npx vite --mode recorded` is the same for development.

## Depends on

src/contracts, src/core.

## Notes for the worker

- `createEngine` takes what it needs from outside (module bytes, `fetch`), so tests run without a worker.
- The chain of the last tip is kept and reused for every address at that tip: checking headers costs about 4 ms each.
  `TipChains` in `tip.ts` owns it: checks that run together share one chain, a new tip or a failure lets it go, and it is
  forgotten when its last user is done. Call the core only inside `use`, with the core it passes.
- A core that failed once fails on every later call. Its chains are dropped with it, and `forget` in `tip.ts` lets a chain go
  without hiding the first error.
- `checkTip` reports a stage only when it ran: with a chain that is ready only `tip` comes. Its cost is the request for the
  tip plus the cost of the chain, measured when the chain was checked. Bytes are those of the bodies after decompression.
- A failure of the server is `ok: false`, never a verdict on the data. A dropped file is still read without the server (see
  below). Addresses never go to the console.
- `playLie` in `lie.ts` spoils data the core has just verified and sends it through the same check, so the reason comes from the
  core. A file of another kind is `unverified` with `not_supported_here` and nothing is played. A claimed balance outside 64
  bits is clamped, and `change.said` names the number that was played.
- `freeze` and `checkFrozen` in `frozen.ts` write and read a proof that needs no server. `freeze` returns a file only after
  `checkFrozen` has verified its bytes. A file without a single coin is `well_formed` with `no_coins_named`.
- `wire.ts` reads the JSON of the relay and of a frozen proof by the same rules; the caller decides who is to blame.
- A contract is readable without a server: when the server fails, `checkDocument` returns the verdict of the contract with
  `coins: null`. `trust` of a contract is the trust of its coins, or `null`.
- A receipt whose block could not be looked up stays `well_formed` with `trust: null` when the headers do not pass the check or
  the claimed height is above the tip of the server, or the server fails. Only `playLie` gets `ok: false` then: `checkReceipt`
  throws `RelayFailure`, and `checkDocument` turns it into the verdict of the receipt alone.
- The worker loads the core when it starts, so a file can be read after the network is gone. Calls share that one load; if it
  failed, the next call loads again.
- The server learns heights and the address of a contract, never the name or the content of a file.
- `recordedFetch` in `recorded.ts` answers the paths of the relay from the files, and `/checkpoint.json` goes to the site as usual.
  `about.json` is read first. An address that is not in it is `not_recorded`, and no request names it. Anything else that is not
  recorded is a 404, as from the relay. A proof is found by its place in the file, so what it says is judged by the core.
- `not_recorded` is not in `FailureCode` of the contract yet, so `engine.ts` casts it once.

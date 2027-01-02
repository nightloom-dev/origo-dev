# Architecture of origo

> Fixed in M0 and approved at the M0 demo. `arch-auditor` resolves differences between this file and the code.

## Stack

- Checks: Rust 1.96.0, edition 2024, compiled to one `wasm32-unknown-unknown` module without wasm-bindgen.
- Network rules: unchanged files of Parano1d at a pinned commit in `vendor/`, outside the workspace.
- Site: TypeScript strict, React 19, Vite; the checks run in a Web Worker. Two static pages: landing `/`, app `/app/`.
- Relay: Rust, read-only, next to a Parano1d node that listens on `127.0.0.1` only.
- Deployment: Docker Compose in `deploy/`. Caddy serves the site and the relay under one address; the site asks the relay there.

## Modules

| Module | Purpose | Owner | Doc |
| --- | --- | --- | --- |
| chain | signed checkpoint, header chain, coins of an address | naezo | `docs/modules/chain.md` |
| history | recursive proof of the whole history | naezo | `docs/modules/history.md` |
| documents | payment receipts, contracts, voting files, contract receipts | artem | `docs/modules/documents.md` |
| wasm | the one WebAssembly module, its binding `src/core` | naezo | `docs/modules/wasm.md` |
| engine | Web Worker: fetches from the relay, calls the core | naezo | `docs/modules/engine.md` |
| ui | the foundation of every screen: font, inks, digits, number, motion, sheet, header, search, browser lists | naezo | `docs/modules/ui.md` |
| site | the app at `/app/`: shell, Check, Address, Portfolio, Lie lab, Frozen proof; hidden Name and Vaults | naezo | `docs/modules/site.md` |
| landing | the page at `/` | naezo | `docs/modules/landing.md` |
| docscreens | Receipts, Contract and Developers screens | artem | `docs/modules/docscreens.md` |
| sdk | the npm package and `RpcTransport` | artem | `docs/modules/sdk.md` |
| relay | read-only HTTP relay, Docker, node | artem | `docs/modules/relay.md` |

## Boundaries and contracts

- `crates/contracts` and `src/contracts` hold the shared types. Modules reach each other only through them.
- `crates/wasm` and `src/app` are the two places that join modules. Nobody depends on them.
- `src/core` and `src/ui` are shared leaves: they depend only on the contracts.
- The landing page runs without React, so it imports single files of `src/ui` that need none (`digits`, `cut`, `motion`,
  `format`, `readInput`, `inks.css`) and never `src/ui/index.tsx`. React modules import the index.
- `contracts/core.md`: checks, verdicts, the WebAssembly interface. `contracts/relay-http.md`: paths, errors, caching.
  `contracts/checkpoint.md`: the file and the signed bytes. `contracts/recorded.md`: the files of a site without a relay.
- `VerifiedBlock` is the only source of a state root or a transaction root, and only `chain` and `history` create one.
  It never leaves the WebAssembly module: JavaScript holds the number of a verified chain and names a height in it.

## Data flows

Coins of an address:

1. engine: `GET /v1/tip`, `GET /v1/owners/{address}/slots`, then `GET /v1/slot-proofs` in batches. Every proof must name the
   block of that tip; if a new block arrived in between, the check starts over, up to 4 times.
2. engine: `GET /checkpoint.json` from the site, then `GET /v1/headers` from 35 blocks before the newest checkpoint entry that
   is not above the tip, up to the tip. Skipped when the chain of this tip is already in the module.
3. chain: signature → hash links → network rules → verified blocks stay in the module.
4. chain: leaves → Merkle root → compared with the verified block → only slots of this owner are summed.
5. site: verdict, block, age, how the chain is trusted, what is not proven.

The newest block (`checkTip`): the tip, then steps 2–3. The engine keeps that one chain and shares it with every address
checked at the same tip.

A receipt: documents find the kind and check the form first (`well_formed`). A claimed height above the tip stops there and
downloads nothing. Otherwise the engine fetches the headers between the claimed height and a checkpoint entry: the first one at
or above that height, or the newest one if the server has none there. The range goes up to 18 blocks past the claimed height, to
count confirmations. Then the check is repeated with the verified block.

A contract or a voting file: decoded on the device without a server, then the coins of its address are checked as above. If
the server fails, the rules are still shown and the coins are `null`.

A failure of the network or the server is an `Outcome` with `ok: false`, never a verdict.

## Decisions

See `adr/`. This file holds only the result, without the history.

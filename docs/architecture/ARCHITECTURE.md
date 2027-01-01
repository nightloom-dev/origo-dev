# Architecture of origo

> Fixed in M0 and approved at the M0 demo. `arch-auditor` resolves differences between this file and the code.

## Stack

- Checks: Rust 1.96.0, edition 2024, compiled to one `wasm32-unknown-unknown` module without wasm-bindgen.
- Network rules: unchanged files of Parano1d at a pinned commit in `vendor/`, outside the workspace.
- Site: TypeScript strict, React 19, Vite; the checks run in a Web Worker. Two static pages: landing `/`, app `/app/`.
- Relay: Rust, read-only, next to a Parano1d node that listens on `127.0.0.1` only.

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
- `contracts/core.md`: checks, verdicts, the WebAssembly interface. `contracts/relay-http.md`: paths, errors, caching.
  `contracts/checkpoint.md`: the file and the signed bytes.
- `VerifiedBlock` is the only source of a state root or a transaction root, and only `chain` and `history` create one.
  It never leaves the WebAssembly module: JavaScript holds the number of a verified chain and names a height in it.

## Data flows

Coins of an address:

1. engine: `GET /checkpoint.json` from the site, `GET /v1/tip`, `GET /v1/owners/{address}/slots`, `GET /v1/slot-proofs`.
2. engine: `GET /v1/headers` from 35 blocks before the newest checkpoint entry up to the block of the proof.
3. chain: signature → hash links → network rules → verified blocks stay in the module.
4. chain: leaves → Merkle root → compared with the verified block → only slots of this owner are summed.
5. site: verdict, block, age, how the chain is trusted, what is not proven.

Document: documents find the kind and check the form first (`well_formed`); the engine then fetches the headers from the
nearest checkpoint entry to the claimed height and repeats the check with the verified block.

The newest block (`checkTip`): steps 1–3 without slots. The engine keeps that chain and uses it for the addresses checked
at the same tip.

A failure of the network or the server is an `Outcome` with `ok: false`, never a verdict.

## Decisions

See `adr/`. This file holds only the result, without the history.

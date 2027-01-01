# ADR-0010: Lies, frozen proofs and empty addresses

- Status: accepted
- Date: 2027-01-01
- Decided by: naezo

## Context

The Lie lab must show real forgeries refused by the real core. A frozen proof must be checked with no server, years later. The
core also calls an address without coins `rejected`, which a screen shows as a forgery.

## Options

1. Build forgeries and read frozen files in Rust: more code in the trusted part, for two screens.
2. Play prepared forgeries from fixtures: a script, not a check.
3. The engine spoils real data and reads the files; the existing checks of the core judge them.

## Decision

Option 3. Two rules: the honest data is checked first, and a lie is played only when it is `verified`; the reason on the
screen is the one of the verdict. `playLie` takes:

| Lie | Real data | What is spoiled | Expected reason |
| --- | --- | --- | --- |
| `inflated_balance` | slot proofs of an address | coin values, up to the number said | `state_root` |
| `forged_receipt` | a receipt file | the amount of the last output in the summary | `summary_mismatch` |
| `changed_terms` | a contract file whose address holds coins | the deadline; the proofs of the real address are checked against the address the new terms give | `owner_mismatch` |
| `weaker_chain` | headers up to one block above a checkpoint entry | the state root of the last header | `proof_of_work` |

- The reader's own number is `inflated_balance` with `said`. If it equals the truth, nothing is spoiled and it is `verified`.
- `hidden_coin` is not offered: no check of ours finds a withheld coin. It is in the list of hidden places.
- The screen supplies the address and the files: the reader's own, or a public example labelled as one.

**Frozen proof**: JSON, at most 8 MiB, 64-bit numbers as decimal strings:
`{format: "origo-frozen-proof", version: 1, checkpoint, headers, places: [{name, address, proofs: [SlotProof]}]}`.
`checkpoint` is the signed file as published, `headers` is base64 of the raw headers from 35 before the newest entry to the block.

- No total is stored: amounts are those of the proofs. An address named twice is `malformed`, and so is a coin
  (`slotIndex`) named twice in one place: each proof would hold, and the sum would double.
- `checkFrozen` makes no request. It runs `verifyHeaderChain`, then `verifySlots` on the last block. One bad place refuses the
  file. Another kind of file is `unverified` with `not_supported_here`, a newer version with `unsupported_version`.
- `freeze` fetches all proofs at one tip, runs `checkFrozen` on the bytes it made and returns them only when `verified`. Places
  without coins are left out and named.
- The state root is read from the last header, whose bytes the core has hashed. Names are the reader's words, not facts.
- The certificate and the saved page take one `FrozenResult` and nothing else, and are made only when it is `verified`. They name
  the block, its date, the state root, the sums and the trust with its publisher, never "from block 0".

**No coins**: an empty proof at the right block is `well_formed` with the new reason `no_coins_named` and a total of 0. The server
named nothing, so nothing was compared.

## Consequences

- Dependencies: none. Affected modules: contracts, chain, engine, ui, site.
- A frozen file has up to a day of headers: about 0.8 MB and 12 s to check.
- A build that drops a checkpoint key stops accepting files signed with it, so old keys stay in the list.
- When the engine gets HistoryStep, the format gets version 2.

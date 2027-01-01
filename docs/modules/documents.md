# Module documents

- Owner: artem (see OWNERS)
- Paths: `crates/documents/`
- Contracts: `contracts/core.md`
- Related ADRs: ADR-0004

## Purpose

Reads payment receipts, contract files, voting recovery files and contract receipts.

## Public API

`detect_document`, `verify_payment_receipt`, `decode_contract`, `decode_voting_recovery`, `verify_contract_receipt`.

## Depends on

contracts; vendored `noid_tx`, `noid_chain`; `hex` and `serde_json` for the text forms of a file. Tests also use vendored `noid_poseidon2b`.

## Notes for the worker

- `noid_tx` already has the parser of the 699-byte contract (`ObjectOpening`).
- The layout of a payment receipt is in `noid_chain/src/consensus/receipt.rs` upstream; read it by hand, without `bincode`.
- Check every length before reserving memory for it.
- The wallet shares a contract as JSON: `{"format": "parano1d-contract", "version": 1, "name", "opening_hex", "proof"}`. The 699 bytes
  are in `opening_hex`. A raw 699-byte file and its hex text are accepted too.
- A payment receipt leaves the wallet as hex text; the same bytes as a binary file are accepted too.
- The header that starts the epoch in a contract receipt must hash to the `epoch_anchor` of the call, else `broken_chain`. The
  last of the later headers and the recursive proof are bound by nothing that is checked.
- Token, trade and NFT receipts are out of scope: `unverified` with `not_supported_here`, never `rejected`.
- `decode_contract` returns `rules` in this order. `claim_authority`, `claim_recipient`, `deadline`, `recovery_authority`,
  `recovery_recipient`, one argument each. The allowed modes, no arguments: `claim_continue`, `claim_close`,
  `recovery_continue`, `recovery_close`, `any_payout_recipient`. `max_fee`, `min_retained`, `max_payout`, `state0`, `state1`, one
  number each. Then one rule per instruction that is not all zeros: `op` is the opcode, `args` are step (from 0), destination,
  left, right, condition (`not_` in front when inverted) and immediate, named as in `noid_tx`.

## Voting recovery

No real file exists yet, so its layout is not read. The whole file is searched for contracts: 699 bytes from `NOIDOBJ3`, raw
or as hex text, which covers `opening_hex` at any depth of a JSON. Nothing else of the file is read or returned. Exactly one
distinct contract, a `timelocked_vault`, gives its deadline and owner; another template or two contracts are `unverified` with
`unsupported_version`, and so is a file with none, which `detect_document` calls `unknown`. The wallet's JSON stays a
contract, and so does a file, raw or hex, that starts with `NOIDOBJ3`, unless it is longer than 699 bytes and holds a whole
contract: that one carries the contract and is a recovery file.

## Templates

`decode_contract` names a contract only when the network's constructor, given the parameters read from the opening, builds
exactly that opening; otherwise `template` and `unlockHeight` are empty. The three templates with a program are compared with
the counters the file has now, and those must be ones that calls can leave: the next due height (or end of the window) is at
most a period past the last block before the deadline, what is left of a window is at most the budget, and a schedule
without a call yet is due before the deadline. `unlockHeight` is the first block at which one key can take everything.

| Template | Who, when, how much | `unlockHeight` |
| --- | --- | --- |
| `refundable_payment` | payee: everything before the deadline; payer: everything from it | none |
| `timelocked_vault` | owner: everything from the deadline, nothing before | deadline |
| `allowance_wallet` | spending key: before the deadline, payments of at most `max_payout` each, keeping `min_retained`; recovery key: the rest from the deadline | deadline |
| `period_budget` | as the allowance, and payments with fees stay within the budget of each window | deadline |
| `recurring_payment` | payee: one fixed payment when due, then the next a period after that call; payer: the rest from the deadline | deadline |
| `tranche_vesting` | beneficiary: one tranche per call for each period passed; everything left from the deadline | deadline |

Every call also pays a fee of at most `max_fee`.

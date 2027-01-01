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

contracts; vendored `noid_tx`, `noid_chain`, `noid_poseidon2b`.

## Notes for the worker

- `noid_tx` already has the parser of the 699-byte contract (`ObjectOpening`).
- The layout of a payment receipt is in `noid_chain/src/consensus/receipt.rs` upstream; read it by hand, without `bincode`.
- Check every length before reserving memory for it.
- The wallet shares a contract as JSON: `{"format": "parano1d-contract", "version": 1, "name", "opening_hex", "proof"}`. The 699 bytes
  are in `opening_hex`. A raw 699-byte file and its hex text are accepted too.
- A payment receipt leaves the wallet as hex text; the same bytes as a binary file are accepted too.
- Token, trade and NFT receipts are out of scope: `unverified` with `not_supported_here`, never `rejected`.
- `decode_contract` returns `rules` in this order. `claim_authority`, `claim_recipient`, `deadline`, `recovery_authority`,
  `recovery_recipient`, one argument each. The allowed modes, no arguments: `claim_continue`, `claim_close`,
  `recovery_continue`, `recovery_close`, `any_payout_recipient`. `max_fee`, `min_retained`, `max_payout`, `state0`, `state1`, one
  number each. Then one rule per instruction that is not all zeros: `op` is the opcode, `args` are step (from 0), destination,
  left, right, condition (`not_` in front when inverted) and immediate, named as in `noid_tx`.

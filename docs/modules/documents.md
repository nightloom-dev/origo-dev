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

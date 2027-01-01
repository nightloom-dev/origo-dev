# Module chain

- Owner: naezo (see OWNERS)
- Paths: `crates/chain/`
- Contracts: `contracts/core.md`, `contracts/checkpoint.md`
- Related ADRs: ADR-0004, ADR-0007

## Purpose

Turns untrusted headers into verified blocks and untrusted slots into the coins of an address.

## Public API

`verify_header_chain`, `verify_slots`, `Address`, `HEADER_BYTES`, `CONTEXT_HEADERS`.
`checkpoint::check` and `checkpoint::signed_bytes`, also used by `examples/sign_checkpoint.rs`, the tool that signs the file.

## Depends on

contracts; vendored `noid_chain`, `noid_poseidon2b`; `ed25519-dalek` and `hex` for the checkpoint.

## Notes for the worker

- Use `validate_header_timeless_prehashed_parent` with its real context: 11 timestamps, the 18 active counts of `finalized_expansion_window`, the ASERT anchor of `asert_anchor_height(parent height)`.
- Coins: `SlotValue::with_owner_fields`, `exact_state_hash::slot_leaf_hash`, `sparse_merkle::reconstruct_root`.
- Synthetic chains for tests: `search_pow` on headers with an easy target; say in the file name that the data is synthetic.

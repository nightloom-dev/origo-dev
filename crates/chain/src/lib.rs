//! The chain of headers, the signed checkpoint and the coins of an address.

use contracts::{BlockRef, Checkpoint, CoinsFacts, Reason, SlotProof, Verdict, VerifiedBlock};

pub use noid_poseidon2b::primitives::Address;

/// Size of one header in the raw header range.
pub const HEADER_BYTES: usize = noid_chain::BLOCK_HEADER_WIRE_SIZE;

/// Headers needed below the checkpoint block, itself included, before the full rules can be applied to the next one.
pub const CONTEXT_HEADERS: u64 = 36;

/// Checks a contiguous, ascending range of raw headers that contains one block of a signed checkpoint.
///
/// Headers below that block are proven by hash links alone; headers above it pass every network rule.
/// On success returns every block of the range, oldest first.
pub fn verify_header_chain(
    _checkpoint: &Checkpoint,
    _trusted_keys: &[[u8; 32]],
    _headers: &[u8],
) -> (Verdict<BlockRef>, Vec<VerifiedBlock>) {
    (Verdict::unverified(Reason::NotImplemented), Vec::new())
}

/// Recomputes the state root from the slots and compares it with the verified block.
pub fn verify_slots(_block: &VerifiedBlock, _owner: &Address, _proof: &SlotProof) -> Verdict<CoinsFacts> {
    Verdict::unverified(Reason::NotImplemented)
}

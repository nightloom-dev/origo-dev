//! The chain of headers, the signed checkpoint and the coins of an address.

pub mod checkpoint;
mod headers;
mod slots;

pub use headers::verify_header_chain;
pub use noid_poseidon2b::primitives::Address;
pub use slots::verify_slots;

/// Size of one header in the raw header range.
pub const HEADER_BYTES: usize = noid_chain::BLOCK_HEADER_WIRE_SIZE;

/// Headers needed below the checkpoint block, itself included, before the full rules can be applied to the next one.
pub const CONTEXT_HEADERS: u64 = 36;

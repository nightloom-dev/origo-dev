// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Paranoid Zero.

//! The part of the Parano1d chain layer that checks headers and state proofs.
//! Changed: only the modules without storage, threads and C libraries are declared.

pub mod block_header;
pub mod consensus;
pub mod exact_state_hash;
pub mod fri_state;
pub mod sparse_merkle;
pub mod tx_tree;
pub mod wire;

pub use block_header::{block_id, hash_block_header, BlockHeader};
pub use fri_state::{SlotValue, LOG_SEGMENT_SIZE};
pub use wire::BLOCK_HEADER_WIRE_SIZE;

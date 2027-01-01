// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Paranoid Zero.

//! A UTXO slot as it is stored in the state tree.
//! Changed: only `LOG_SEGMENT_SIZE` and `SlotValue` are kept, both verbatim.

use noid_core::Block128;
use noid_tx::{pack_amount_creation_id, unpack_amount_creation_id};

/// Segment size used by `SegmentedFriState`.
/// Each segment independently holds and commits `2^LOG_SEGMENT_SIZE` slots.
/// When `log_slots <= LOG_SEGMENT_SIZE` (tests), the state is monolithic
/// (one segment whose size is `2^log_slots`).
pub const LOG_SEGMENT_SIZE: usize = 16;

/// Per-slot payload: `(pack(amount, creation_id), owner)` where `owner` is
/// 256 bits split into two 128-bit halves.  The packed value keeps the raw
/// storage layout at three field elements while binding a slot incarnation to
/// every live UTXO. All-zeros means "slot empty / spent".
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct SlotValue {
    pub value: Block128,
    pub owner_hi: Block128,
    pub owner_lo: Block128,
}

impl SlotValue {
    pub const EMPTY: Self = Self {
        value: Block128(0),
        owner_hi: Block128(0),
        owner_lo: Block128(0),
    };

    #[inline]
    pub fn is_empty(&self) -> bool {
        *self == Self::EMPTY
    }

    /// Construct a live slot from its typed components without exposing the
    /// packed field layout to callers.
    #[inline]
    pub const fn from_parts(
        amount: u64,
        creation_id: u64,
        owner_hi: Block128,
        owner_lo: Block128,
    ) -> Self {
        Self {
            value: pack_amount_creation_id(amount, creation_id),
            owner_hi,
            owner_lo,
        }
    }

    /// Construct a live slot from typed value parts and the two owner fields.
    #[inline]
    pub const fn with_owner_fields(amount: u64, creation_id: u64, owner: [Block128; 2]) -> Self {
        Self::from_parts(amount, creation_id, owner[0], owner[1])
    }

    /// Monetary amount stored in the low 64 bits of the packed value lane.
    #[inline]
    pub const fn amount(&self) -> u64 {
        unpack_amount_creation_id(self.value).0
    }

    /// Monotone UTXO incarnation stored in the high 64 bits.
    #[inline]
    pub const fn creation_id(&self) -> u64 {
        unpack_amount_creation_id(self.value).1
    }
}

// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Paranoid Zero.

//! Consensus rules for headers: pure functions without I/O.
//! Changed: modules for blocks, mempool, templates and reorganisations are left out; `ConsensusError` is verbatim.

pub mod difficulty;
pub mod forks;
pub mod genesis;
pub mod header;
pub mod params;
pub mod pow;
pub mod slot_expansion;
pub mod timestamps;

pub use genesis::genesis_header;
pub use slot_expansion::{expected_child_log_slots, finalized_expansion_window};

/// Consensus validation errors — one variant per block invariant.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ConsensusError {
    /// §16.1 — PoW hash ≥ difficulty target.
    InvalidPoW,
    /// §16.2 — `prev_block_hash` does not match canonical parent.
    BadParentHash,
    /// §16.3 — `height != parent.height + 1`.
    BadHeight,
    /// §16.4 — `difficulty_target` differs from ASERT expectation.
    BadDifficultyTarget,
    /// §16.5 — Timestamp violates MTP or future-drift rules.
    BadTimestamp,
    /// §16.8 — Block contains more than `BLOCK_MAX_TXS` decoded transactions.
    TooManyTxs,
    /// §16.8b — Block exceeds a canonical shape or availability resource bound.
    BlockResourceLimitExceeded {
        limit: &'static str,
        actual: usize,
        max: usize,
    },
    /// §16.9 — `tx_root` does not match the computed Merkle root.
    BadTxRoot,
    /// §16.10 — Two transactions claim the same input or output slot.
    SlotConflict,
    /// User records do not form canonical complete PagedSpend groups.
    InvalidPagedSpend(String),
    /// §16.11 — user `epoch_anchor` differs from the one current epoch id.
    BadEpochAnchor,
    /// §16.14 — LogicProof verification failed.
    InvalidLogicProof { tx_index: usize },
    /// Every non-genesis block must carry its canonical coinbase at index zero.
    MissingCoinbase,
    /// A block carries more than one transaction marked as coinbase.
    MultipleCoinbase,
    /// The unique coinbase is present but is not transaction zero.
    CoinbaseNotFirst,
    /// The unique live coinbase output must pay `header.miner_address`.
    BadCoinbaseOwner,
    /// §16.15 — Coinbase value exceeds `block_reward + sum(fees)`.
    InflatedCoinbase,
    /// Coinbase `epoch_anchor` must equal the parent block hash.
    BadCoinbaseAnchor,
    /// A scheduled development payout record is missing.
    MissingDevelopmentPayout,
    /// A development payout record appears outside its scheduled height.
    UnexpectedDevelopmentPayout,
    /// The mandatory development payout has a wrong anchor, owner, or amount.
    BadDevelopmentPayout,
    /// The block's mandatory current-height history terminal is missing, does
    /// not natively verify, or does not bind the exact candidate header.
    /// Nodes without the pinned verifier artifacts fail closed here.
    BadHistoryStepTerminal(String),
    /// P.16 — transaction fee is below the deterministic minimum fee.
    BelowMinFee { required: u64, actual: u64 },
    /// §15.3.6 — `log_slots` must expand exactly when occupancy ≥ 75 %,
    /// and must not expand when occupancy < 75 %.
    BadLogSlotsExpansion,
    /// §16.16 — `state_root` does not match post-block state.
    BadStateRoot,
    /// Generic shape / length mismatch.
    ShapeMismatch(String),
}

impl std::fmt::Display for ConsensusError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::InvalidLogicProof { tx_index } => {
                write!(f, "InvalidLogicProof at tx_index={tx_index}")
            }
            Self::BadLogSlotsExpansion => write!(f, "BadLogSlotsExpansion"),
            Self::ShapeMismatch(msg) => write!(f, "ShapeMismatch: {msg}"),
            Self::InvalidPagedSpend(msg) => write!(f, "InvalidPagedSpend: {msg}"),
            Self::BelowMinFee { required, actual } => {
                write!(f, "BelowMinFee: required={required} actual={actual}")
            }
            other => write!(f, "{other:?}"),
        }
    }
}

impl std::error::Error for ConsensusError {}

//! The chain side: checkpoints, verified blocks and coins.

use crate::{BlockRef, Hash32, decimal};
use serde::{Deserialize, Serialize};

/// What the trust in a verified block rests on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case", rename_all_fields = "camelCase")]
pub enum Trust {
    /// A signed list of blocks: who published it and when.
    Checkpoint {
        publisher: String,
        #[serde(with = "decimal")]
        published_at: u64,
        #[serde(with = "decimal")]
        height: u64,
    },
    /// The recursive proof of the whole history.
    HistoryStep {
        #[serde(with = "decimal")]
        height: u64,
    },
}

/// Blocks named by a publisher. `signature` is Ed25519 over the bytes described in the HTTP contract.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Checkpoint {
    pub publisher: String,
    #[serde(with = "decimal")]
    pub published_at: u64,
    /// Strictly increasing heights.
    pub entries: Vec<CheckpointEntry>,
    /// 128 hex digits.
    pub signature: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CheckpointEntry {
    #[serde(with = "decimal")]
    pub height: u64,
    pub hash: Hash32,
}

/// The header fields other checks need.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct HeaderFacts {
    pub block: BlockRef,
    pub state_root: Hash32,
    pub tx_root: Hash32,
    pub log_slots: u32,
    /// How many verified blocks follow this one.
    pub confirmations: u64,
}

/// A block whose header passed the chain check. The only source of a `state_root` or `tx_root` for every other check.
///
/// It cannot be read from JSON and has no public fields. Only the crates that check headers may call
/// [`VerifiedBlock::from_checked_header`]; an architecture test looks for other callers.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VerifiedBlock {
    header: HeaderFacts,
    trust: Trust,
}

impl VerifiedBlock {
    /// For the crates `chain` and `history` after the header passed, and for tests.
    pub fn from_checked_header(header: HeaderFacts, trust: Trust) -> Self {
        Self { header, trust }
    }

    pub fn header(&self) -> &HeaderFacts {
        &self.header
    }

    pub fn trust(&self) -> &Trust {
        &self.trust
    }
}

/// One slot as the relay returns it. An empty slot has zero in every field.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SlotRecord {
    pub slot_index: u32,
    #[serde(with = "decimal")]
    pub value: u64,
    #[serde(with = "decimal")]
    pub creation_id: u64,
    pub owner: Hash32,
}

/// A Merkle multiproof of up to 128 slots against the state of one block. The block is named only to find the header.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SlotProof {
    #[serde(with = "decimal")]
    pub height: u64,
    pub block_hash: Hash32,
    pub log_slots: u32,
    pub slots: Vec<SlotRecord>,
    pub siblings: Vec<Hash32>,
}

/// A slot is reused, so a coin is the pair of the slot and the creation id.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Coin {
    pub slot_index: u32,
    #[serde(with = "decimal")]
    pub creation_id: u64,
    /// In micro-NOID: 1 NOID is 1 000 000.
    #[serde(with = "decimal")]
    pub value: u64,
}

/// The coins of one address in one block.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct CoinsFacts {
    /// `o1…`
    pub address: String,
    #[serde(with = "decimal")]
    pub total: u64,
    pub coins: Vec<Coin>,
}

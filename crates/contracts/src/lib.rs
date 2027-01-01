//! Contracts between modules: the types every check takes and returns. Modules depend on each other only through this crate.
//!
//! Numbers: amounts and counters are `u64` here, decimal strings in JSON and `bigint` in TypeScript.

mod block;
mod documents;
mod text;
mod verdict;

pub use block::{
    Checkpoint, CheckpointEntry, Coin, CoinsFacts, HeaderFacts, SlotProof, SlotRecord, Trust, VerifiedBlock,
};
pub use documents::{
    ContractFacts, ContractReceiptFacts, ContractRule, DocumentKind, PaymentFacts, PaymentOutput, VotingFacts,
};
pub use text::{Hash32, decimal};
pub use verdict::{BlockRef, Caveat, Check, Reason, Status, Verdict};

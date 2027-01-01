//! The document side: receipts and contract files.

use crate::{Hash32, decimal};
use serde::Serialize;

/// What a dropped file is. Found by its bytes, never by its name.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum DocumentKind {
    PaymentReceipt,
    Contract,
    VotingRecovery,
    ContractReceipt,
    Unknown,
}

/// One payment of a receipt.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaymentOutput {
    pub slot_index: u32,
    pub to: String,
    #[serde(with = "decimal")]
    pub value: u64,
}

/// Who paid whom, how much and where. The height is what the receipt claims until the verdict is `verified`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaymentFacts {
    pub tx_id: Hash32,
    pub from: Vec<String>,
    pub outputs: Vec<PaymentOutput>,
    #[serde(with = "decimal")]
    pub fee: u64,
    #[serde(with = "decimal")]
    pub claimed_height: u64,
    #[serde(with = "decimal")]
    pub claimed_time: u64,
}

/// One rule of a contract: a fixed name and its arguments as text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ContractRule {
    pub op: String,
    pub args: Vec<String>,
}

/// A parsed contract file. The coins are looked up by `address` with the ordinary coin check.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContractFacts {
    pub address: String,
    /// The name of a known template; `None` means "show `rules` and do not guess".
    pub template: Option<String>,
    /// Addresses that may take the coins or receive them.
    pub parties: Vec<String>,
    /// The first block at which the coins can be taken, when the template has one.
    #[serde(serialize_with = "crate::text::decimal_option")]
    pub unlock_height: Option<u64>,
    pub rules: Vec<ContractRule>,
}

/// What a voting recovery file says.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VotingFacts {
    pub contract: ContractFacts,
    #[serde(with = "decimal")]
    pub unlock_height: u64,
    pub return_address: String,
}

/// A contract call in a block: the contract before and after.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContractReceiptFacts {
    pub tx_id: Hash32,
    #[serde(with = "decimal")]
    pub claimed_height: u64,
    pub before: ContractFacts,
    pub after: Option<ContractFacts>,
}

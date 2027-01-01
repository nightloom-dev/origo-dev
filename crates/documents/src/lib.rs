//! Receipts and contract files.

use contracts::{
    ContractFacts, ContractReceiptFacts, DocumentKind, PaymentFacts, Reason, Verdict, VerifiedBlock, VotingFacts,
};

/// Finds the kind of a file by its bytes.
pub fn detect_document(_bytes: &[u8]) -> DocumentKind {
    DocumentKind::Unknown
}

/// Without a block the best result is `well_formed`; with the block at the claimed height it can be `verified`.
pub fn verify_payment_receipt(_bytes: &[u8], _block: Option<&VerifiedBlock>) -> Verdict<PaymentFacts> {
    Verdict::unverified(Reason::NotImplemented)
}

/// Parses a 699-byte contract file and recomputes its address.
pub fn decode_contract(_bytes: &[u8]) -> Verdict<ContractFacts> {
    Verdict::unverified(Reason::NotImplemented)
}

/// Reads the contract inside a voting recovery file.
pub fn decode_voting_recovery(_bytes: &[u8]) -> Verdict<VotingFacts> {
    Verdict::unverified(Reason::NotImplemented)
}

/// Checks a contract call and its place in the block.
pub fn verify_contract_receipt(_bytes: &[u8], _block: Option<&VerifiedBlock>) -> Verdict<ContractReceiptFacts> {
    Verdict::unverified(Reason::NotImplemented)
}

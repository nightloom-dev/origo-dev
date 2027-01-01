//! Receipts and contract files.

mod receipt;

use contracts::{
    ContractFacts, ContractReceiptFacts, DocumentKind, Reason, Verdict, VerifiedBlock, VotingFacts,
};

pub use receipt::verify_payment_receipt;

/// Finds the kind of a file by its bytes.
pub fn detect_document(bytes: &[u8]) -> DocumentKind {
    if receipt::is_payment_receipt(bytes) {
        DocumentKind::PaymentReceipt
    } else {
        DocumentKind::Unknown
    }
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
pub fn verify_contract_receipt(
    _bytes: &[u8],
    _block: Option<&VerifiedBlock>,
) -> Verdict<ContractReceiptFacts> {
    Verdict::unverified(Reason::NotImplemented)
}

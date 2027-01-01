//! Receipts and contract files.

mod contract;
mod receipt;
mod template;

use contracts::{ContractReceiptFacts, DocumentKind, Reason, Verdict, VerifiedBlock, VotingFacts};

pub use contract::decode_contract;
pub use receipt::verify_payment_receipt;

/// Finds the kind of a file by its bytes.
pub fn detect_document(bytes: &[u8]) -> DocumentKind {
    if receipt::is_payment_receipt(bytes) {
        DocumentKind::PaymentReceipt
    } else if contract::is_contract(bytes) {
        DocumentKind::Contract
    } else {
        DocumentKind::Unknown
    }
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

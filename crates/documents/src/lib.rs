//! Receipts and contract files.

mod contract;
mod contract_receipt;
mod receipt;
mod template;

use contracts::{DocumentKind, Reason, Verdict, VotingFacts};

pub use contract::decode_contract;
pub use contract_receipt::verify_contract_receipt;
pub use receipt::verify_payment_receipt;

/// Finds the kind of a file by its bytes.
pub fn detect_document(bytes: &[u8]) -> DocumentKind {
    if receipt::is_payment_receipt(bytes) {
        DocumentKind::PaymentReceipt
    } else if contract_receipt::is_contract_receipt(bytes) {
        DocumentKind::ContractReceipt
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

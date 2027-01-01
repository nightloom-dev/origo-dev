//! Receipts and contract files.

mod contract;
mod contract_receipt;
mod receipt;
mod recovery;
mod template;

use contracts::DocumentKind;

pub use contract::decode_contract;
pub use contract_receipt::verify_contract_receipt;
pub use receipt::verify_payment_receipt;
pub use recovery::decode_voting_recovery;

/// Finds the kind of a file by its bytes.
pub fn detect_document(bytes: &[u8]) -> DocumentKind {
    if receipt::is_payment_receipt(bytes) {
        DocumentKind::PaymentReceipt
    } else if contract_receipt::is_contract_receipt(bytes) {
        DocumentKind::ContractReceipt
    } else if contract::is_contract(bytes) {
        DocumentKind::Contract
    } else if recovery::is_voting_recovery(bytes) {
        DocumentKind::VotingRecovery
    } else {
        DocumentKind::Unknown
    }
}

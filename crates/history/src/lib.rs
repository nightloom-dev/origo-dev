//! The recursive proof of the whole history.

use contracts::{BlockRef, Reason, Verdict, VerifiedBlock};

/// Checks a terminal of the recursive proof against the raw header it names.
pub fn verify_history_step(_terminal: &[u8], _header: &[u8]) -> (Verdict<BlockRef>, Option<VerifiedBlock>) {
    (Verdict::unverified(Reason::NotSupportedHere), None)
}

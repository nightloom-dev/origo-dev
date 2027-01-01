use contracts::{Check, Reason, Status, Verdict};

/// A file that holds one contract is correct by itself and not tied to the chain.
pub fn assert_well_formed_contract<F>(verdict: &Verdict<F>) {
    assert_eq!(
        (verdict.status, verdict.reason),
        (Status::WellFormed, Some(Reason::NoVerifiedBlock))
    );
    assert_eq!(
        verdict.checked,
        [Check::DocumentForm, Check::ContractAddress]
    );
}

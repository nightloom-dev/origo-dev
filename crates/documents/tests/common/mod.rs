// Each test file is a crate of its own and uses only a part of this one.
#![allow(dead_code)]

use std::fmt::Debug;
use std::thread;

use contracts::{Check, Reason, Status, Verdict};
use documents::{
    decode_contract, decode_voting_recovery, detect_document, verify_contract_receipt,
    verify_payment_receipt,
};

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

/// Pseudo-random numbers that are the same in every run.
pub fn random() -> impl FnMut() -> u64 {
    let mut state = 0x9e37_79b9_7f4a_7c15u64;
    move || {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        state
    }
}

/// Any bytes must get an answer from every parser; a panic fails the test. Nothing is verified without a block.
pub fn through_every_parser(bytes: &[u8]) {
    detect_document(bytes);
    for status in [
        verify_payment_receipt(bytes, None).status,
        verify_contract_receipt(bytes, None).status,
        decode_contract(bytes).status,
        decode_voting_recovery(bytes).status,
    ] {
        assert_ne!(status, Status::Verified);
    }
}

/// Runs `check` on every damaged copy of a file with the first place that differs: one bit of each byte changed,
/// eight bytes of ones (a huge number wherever a length is read), every cut and one byte too many. A
/// seeded sample of the copies also goes through every parser. The work is split over threads, as hashing is slow
/// in a debug build.
pub fn for_each_damaged(file: &[u8], check: impl Fn(usize, &[u8]) + Sync) {
    let threads = thread::available_parallelism().map_or(1, usize::from);
    let (check, len) = (&check, file.len());
    thread::scope(|scope| {
        for first in 0..threads {
            scope.spawn(move || {
                for at in (first..=len).step_by(threads) {
                    let copies = if at == len {
                        vec![[file, &[0]].concat()]
                    } else {
                        let mut flipped = file.to_vec();
                        flipped[at] ^= 1 << (at % 8);
                        let mut copies = vec![flipped, file[..at].to_vec()];
                        // A window at every third place fills the high bytes of every 32 and 64-bit length.
                        if at % 3 == 0 {
                            let mut huge = file.to_vec();
                            huge[at..len.min(at + 8)].fill(0xff);
                            copies.extend((huge != file).then_some(huge));
                        }
                        copies
                    };
                    for bytes in copies {
                        check(at, &bytes);
                    }
                    if at % 32 == 0 && at < len {
                        let mut bytes = file.to_vec();
                        bytes[at] ^= 0xff;
                        through_every_parser(&bytes);
                    }
                }
            });
        }
    });
}

/// A damaged file is never verified, and if it still holds together it does not say what the good one says: it
/// gives other facts or names another block.
pub fn assert_not_verified<F: PartialEq + Debug>(good: &Verdict<F>, bad: &Verdict<F>, at: usize) {
    assert_ne!(bad.status, Status::Verified, "byte {at}");
    if bad.status == Status::WellFormed && bad.reason != Some(Reason::BlockMismatch) {
        assert_ne!(bad.facts, good.facts, "byte {at}");
    }
}

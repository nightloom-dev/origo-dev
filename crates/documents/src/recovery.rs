//! Voting recovery files: the one contract inside a file of a format nobody has seen yet.
//!
//! No real file exists to learn the layout from, so the layout is not read at all. The file is searched for the bytes of a
//! contract, and everything around them is ignored: it may hold a secret or a phrase, which must never reach an answer.

use contracts::{Caveat, Check, Reason, Verdict, VotingFacts};
use noid_tx::experimental_object::{OPENING_BYTES, ObjectOpening};

use crate::contract::{MAGIC, MAX_BYTES, facts};
use crate::receipt::file_bytes;

/// The magic and the version of a contract as hex text.
const HEADER: &[u8] = b"4e4f49444f424a330300";

/// Every distinct contract among the bytes, up to two: that is enough to know there is not exactly one.
///
/// A contract is found as raw bytes or as hex text, at any place. The hex search also covers a JSON string such as
/// `opening_hex` at any depth, without parsing the JSON and so without reading its other fields.
fn contracts_inside(file: &[u8]) -> Result<Vec<ObjectOpening>, Reason> {
    if file.len() > MAX_BYTES {
        return Err(Reason::TooLarge);
    }
    let mut found = Vec::new();
    let mut add = |bytes: &[u8]| {
        if let Ok(opening) = ObjectOpening::from_bytes(bytes)
            && found.len() < 2
            && !found.contains(&opening)
        {
            found.push(opening);
        }
    };
    // A file that is hex text as a whole may be wrapped into lines.
    let decoded = file_bytes(file, MAX_BYTES)
        .ok()
        // A binary file comes back as it is and is not searched twice.
        .filter(|decoded| decoded != file);
    for bytes in [file].into_iter().chain(decoded.as_deref()) {
        for at in 0..bytes.len() {
            let rest = &bytes[at..];
            if rest.starts_with(MAGIC) {
                if let Some(raw) = rest.get(..OPENING_BYTES) {
                    add(raw);
                }
            } else if let Some(digits) = rest.get(..2 * OPENING_BYTES)
                // Decoding is far dearer than this comparison, so a crafted file must not reach it at every place.
                && digits[..HEADER.len()].eq_ignore_ascii_case(HEADER)
                && let Ok(raw) = hex::decode(digits)
            {
                add(&raw);
            }
        }
    }
    Ok(found)
}

pub(crate) fn is_voting_recovery(file: &[u8]) -> bool {
    contracts_inside(file).is_ok_and(|found| !found.is_empty())
}

/// Reads the contract inside a voting recovery file.
///
/// Only a single vault is understood: from its deadline the owner takes everything back. Anything else is a format this
/// build does not know, and never a forgery.
pub fn decode_voting_recovery(file: &[u8]) -> Verdict<VotingFacts> {
    let found = match contracts_inside(file) {
        Ok(found) => found,
        Err(reason) => return Verdict::unverified(reason),
    };
    let [opening] = &found[..] else {
        return Verdict::unverified(Reason::UnsupportedVersion);
    };
    let contract = facts(opening);
    match (contract.template.as_deref(), contract.unlock_height) {
        (Some("timelocked_vault"), Some(unlock_height)) => Verdict::well_formed(
            Reason::NoVerifiedBlock,
            &[Check::DocumentForm, Check::ContractAddress],
            &[Caveat::MainChainNotChecked],
            VotingFacts {
                unlock_height,
                return_address: opening.claim_authority.to_bech32(),
                contract,
            },
        ),
        _ => Verdict::unverified(Reason::UnsupportedVersion),
    }
}

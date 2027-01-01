//! Contract files: the 699-byte opening, its hex text, or the JSON the wallet shares.
//!
//! The opening alone says who may take the coins of an address and when. It does not say that the address holds any.

use contracts::{Caveat, Check, ContractFacts, ContractRule, Reason, Verdict};
use noid_tx::experimental_object::integer_program::{Instruction, Program, unpack_state};
use noid_tx::experimental_object::policy::{
    ANY_PAYOUT_RECIPIENT, CLAIM_CLOSE, CLAIM_CONTINUE, RECOVERY_CLOSE, RECOVERY_CONTINUE,
};
use noid_tx::experimental_object::{OPENING_BYTES, ObjectError, ObjectOpening};
use serde_json::Value;

use crate::receipt::file_bytes;
use crate::recovery::is_voting_recovery;
use crate::template::recognise;

pub(crate) const MAGIC: &[u8] = b"NOIDOBJ3";
const FORMAT: &str = "parano1d-contract";
/// The JSON carries a proof next to the opening, so it is far longer than the opening. This bounds what is parsed.
pub(crate) const MAX_BYTES: usize = 4 * 1024 * 1024;

/// The JSON of a contract file, if the bytes are one.
fn wallet_json(bytes: &[u8]) -> Option<Value> {
    // Only an object is parsed: other files are not worth the memory.
    if !bytes.trim_ascii_start().starts_with(b"{") {
        return None;
    }
    let json: Value = serde_json::from_slice(bytes).ok()?;
    (json["format"] == FORMAT).then_some(json)
}

/// A magic with nothing after it is not a file. A wrong length is for the parser to reject, unless a whole contract is
/// among more bytes than one takes: then the file only carries it, as a recovery file may.
pub(crate) fn is_contract(file: &[u8]) -> bool {
    file_bytes(file, MAX_BYTES).is_ok_and(|bytes| {
        bytes
            .strip_prefix(MAGIC)
            .is_some_and(|rest| !rest.is_empty())
            && (bytes.len() <= OPENING_BYTES || !is_voting_recovery(&bytes))
            || wallet_json(&bytes).is_some()
    })
}

/// The opening inside a file of any of the three forms.
fn opening(file: &[u8]) -> Result<ObjectOpening, Reason> {
    let mut bytes = file_bytes(file, MAX_BYTES)?;
    if let Some(json) = wallet_json(&bytes) {
        // The name and the proof are the sender's words; neither is read.
        match json["version"].as_u64() {
            Some(1) => {}
            Some(_) => return Err(Reason::UnsupportedVersion),
            None => return Err(Reason::Malformed),
        }
        let digits = json["opening_hex"]
            .as_str()
            .filter(|digits| digits.len() == 2 * OPENING_BYTES)
            .ok_or(Reason::Malformed)?;
        bytes = hex::decode(digits).map_err(|_| Reason::Malformed)?;
    }
    parse_opening(&bytes)
}

/// The 699 bytes themselves.
pub(crate) fn parse_opening(bytes: &[u8]) -> Result<ObjectOpening, Reason> {
    ObjectOpening::from_bytes(bytes).map_err(|error| match error {
        ObjectError::Version => Reason::UnsupportedVersion,
        _ => Reason::Malformed,
    })
}

/// Parses a contract file and recomputes its address.
pub fn decode_contract(file: &[u8]) -> Verdict<ContractFacts> {
    match opening(file) {
        Ok(opening) => Verdict::well_formed(
            Reason::NoVerifiedBlock,
            &[Check::DocumentForm, Check::ContractAddress],
            &[Caveat::MainChainNotChecked],
            facts(&opening),
        ),
        // A newer format is not a forgery.
        Err(Reason::UnsupportedVersion) => Verdict::unverified(Reason::UnsupportedVersion),
        Err(reason) => Verdict::rejected(reason),
    }
}

pub(crate) fn facts(opening: &ObjectOpening) -> ContractFacts {
    let mut parties = Vec::new();
    for party in [
        opening.claim_authority,
        opening.claim_recipient,
        opening.recovery_authority,
        opening.recovery_recipient,
    ] {
        let party = party.to_bech32();
        if !parties.contains(&party) {
            parties.push(party);
        }
    }
    let template = recognise(opening);
    ContractFacts {
        address: opening.root().to_bech32(),
        template: template.as_ref().map(|known| known.name.into()),
        parties,
        unlock_height: template.and_then(|known| known.unlock_height),
        rules: rules(opening),
    }
}

/// Everything the address commits to, in the order a person asks: who and when, what is allowed, how much, the program.
fn rules(opening: &ObjectOpening) -> Vec<ContractRule> {
    let rule = |op: &str, args: Vec<String>| ContractRule {
        op: op.into(),
        args,
    };
    let terms = opening.rules;
    let [state0, state1] = unpack_state(opening.state);
    let mut out = vec![
        rule("claim_authority", vec![opening.claim_authority.to_bech32()]),
        rule("claim_recipient", vec![opening.claim_recipient.to_bech32()]),
        rule("deadline", vec![opening.deadline.to_string()]),
        rule(
            "recovery_authority",
            vec![opening.recovery_authority.to_bech32()],
        ),
        rule(
            "recovery_recipient",
            vec![opening.recovery_recipient.to_bech32()],
        ),
    ];
    out.extend(
        [
            (CLAIM_CONTINUE, "claim_continue"),
            (CLAIM_CLOSE, "claim_close"),
            (RECOVERY_CONTINUE, "recovery_continue"),
            (RECOVERY_CLOSE, "recovery_close"),
            (ANY_PAYOUT_RECIPIENT, "any_payout_recipient"),
        ]
        .into_iter()
        .filter(|(bit, _)| terms.modes & bit != 0)
        .map(|(_, op)| rule(op, Vec::new())),
    );
    for (op, value) in [
        ("max_fee", terms.max_fee),
        ("min_retained", terms.min_retained),
        ("max_payout", terms.max_payout),
        ("state0", state0),
        ("state1", state1),
    ] {
        out.push(rule(op, vec![value.to_string()]));
    }
    out.extend(program_rules(&opening.program));
    out
}

/// One rule per instruction that is not all zeros: step, destination, left, right, condition, immediate.
fn program_rules(program: &Program) -> impl Iterator<Item = ContractRule> {
    // The names the network itself gives to opcodes, registers and operands.
    let name = |value: serde_json::Result<Value>| match value {
        Ok(Value::String(name)) => name,
        _ => unreachable!("a unit variant is a string"),
    };
    program
        .iter()
        .enumerate()
        .filter(|(_, fields)| fields.iter().any(|field| field.0 != 0))
        .filter_map(move |(step, fields)| {
            // A parsed opening has no unknown instruction.
            let instruction = Instruction::from_fields(*fields)?;
            let source = name(serde_json::to_value(instruction.predicate.source));
            let condition = if instruction.predicate.inverted {
                format!("not_{source}")
            } else {
                source
            };
            Some(ContractRule {
                op: name(serde_json::to_value(instruction.opcode)),
                args: vec![
                    step.to_string(),
                    name(serde_json::to_value(instruction.destination)),
                    name(serde_json::to_value(instruction.left)),
                    name(serde_json::to_value(instruction.right)),
                    condition,
                    instruction.immediate.to_string(),
                ],
            })
        })
}

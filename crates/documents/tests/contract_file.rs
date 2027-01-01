//! Contract files built with the network's own code, then changed one field or one byte at a time.

mod common;

use common::{assert_not_verified, assert_well_formed_contract, for_each_damaged};
use contracts::{ContractFacts, DocumentKind, Reason, Status};
use documents::{decode_contract, detect_document};
use noid_poseidon2b::primitives::Address;
use noid_tx::experimental_object::ObjectOpening;
use noid_tx::experimental_object::applications::{
    PeriodBudget, period_budget_wallet, refundable_payment,
};

const PAYER: Address = Address([1; 32]);
const PAYEE: Address = Address([2; 32]);

fn payment() -> ObjectOpening {
    refundable_payment(PAYER, PAYEE, 900, 5)
}

fn bytes(opening: &ObjectOpening) -> Vec<u8> {
    opening.to_bytes().unwrap().to_vec()
}

fn wallet_json(version: u32, opening_hex: &str) -> Vec<u8> {
    format!(
        r#" {{"format":"parano1d-contract","version":{version},"name":"Rent","opening_hex":"{opening_hex}","proof":null}}"#
    )
    .into_bytes()
}

fn facts(file: &[u8]) -> ContractFacts {
    decode_contract(file).facts.unwrap()
}

fn rules(facts: &ContractFacts) -> Vec<String> {
    facts
        .rules
        .iter()
        .map(|rule| [&[rule.op.clone()][..], &rule.args].concat().join(" "))
        .collect()
}

#[test]
fn bytes_hex_text_and_wallet_json_are_the_same_contract() {
    let opening = payment();
    let raw = bytes(&opening);
    assert_eq!(raw.len(), 699);
    let text = hex::encode(&raw);
    let verdict = decode_contract(&raw);
    assert_well_formed_contract(&verdict);
    for file in [
        raw.clone(),
        format!("{text}\n").into_bytes(),
        wallet_json(1, &text),
    ] {
        assert_eq!(decode_contract(&file), verdict);
        assert_eq!(detect_document(&file), DocumentKind::Contract);
    }

    let facts = verdict.facts.unwrap();
    let (payer, payee) = (PAYER.to_bech32(), PAYEE.to_bech32());
    assert_eq!(facts.address, opening.root().to_bech32());
    assert_eq!(
        (facts.template.as_deref(), facts.unlock_height),
        (Some("refundable_payment"), None)
    );
    assert_eq!(facts.parties, [payee.clone(), payer.clone()]);
    assert_eq!(
        rules(&facts),
        [
            format!("claim_authority {payee}"),
            format!("claim_recipient {payee}"),
            "deadline 900".into(),
            format!("recovery_authority {payer}"),
            format!("recovery_recipient {payer}"),
            "claim_close".into(),
            "recovery_close".into(),
            "max_fee 5".into(),
            "min_retained 0".into(),
            "max_payout 0".into(),
            "state0 0".into(),
            "state1 0".into(),
        ]
    );
}

#[test]
fn every_instruction_of_a_program_is_listed() {
    let terms = PeriodBudget {
        start_height: 100,
        period_blocks: 10,
        budget: 50,
        recover_at: 900,
        max_fee: 1,
        max_payout: 20,
        min_retained: 2,
    };
    let opening = period_budget_wallet(PAYER, PAYEE, None, terms).unwrap();
    let all = rules(&facts(&bytes(&opening)));
    let program = all.iter().position(|rule| rule == "state1 110").unwrap() + 1;
    assert!(all.contains(&"any_payout_recipient".into()));
    assert_eq!(
        all[program..],
        [
            "assert_less_or_equal 0 state0 immediate height before_deadline 100",
            "less_than 1 scratch0 height state1 always 0",
            "move 2 scratch0 one zero not_before_deadline 0",
            "move 3 state0 immediate zero not_scratch0 50",
            "add 4 state1 height immediate not_scratch0 10",
            "add 5 scratch1 fee payout before_deadline 0",
            "assert_less_or_equal 6 state0 scratch1 state0 before_deadline 0",
            "subtract 7 state0 state0 scratch1 before_deadline 0",
        ]
    );
}

#[test]
fn another_address_or_deadline_is_another_contract_address() {
    let good = payment();
    let other = Address([3; 32]);
    let address = facts(&bytes(&good)).address;
    let mut changed = vec![good.clone(); 5];
    changed[0].claim_authority = other;
    changed[1].claim_recipient = other;
    changed[2].recovery_authority = other;
    changed[3].recovery_recipient = other;
    changed[4].deadline += 1;
    for opening in changed {
        assert_ne!(facts(&bytes(&opening)).address, address, "{opening:?}");
    }
}

#[test]
fn a_broken_byte_is_refused_or_moves_the_address() {
    let good = bytes(&payment());
    let address = facts(&good).address;
    for at in 0..good.len() {
        for mask in [0x01, 0x80, 0xff] {
            let mut file = good.clone();
            file[at] ^= mask;
            let verdict = decode_contract(&file);
            detect_document(&file);
            match verdict.facts {
                Some(facts) => assert_ne!(facts.address, address, "byte {at}"),
                None => assert!(
                    matches!(
                        verdict.reason,
                        Some(Reason::Malformed | Reason::UnsupportedVersion)
                    ),
                    "byte {at}: {:?}",
                    verdict.reason
                ),
            }
        }
    }
    for end in 0..good.len() {
        assert_eq!(decode_contract(&good[..end]).status, Status::Rejected);
    }
}

#[test]
fn bad_files_give_their_code() {
    let good = bytes(&payment());
    let text = hex::encode(&good);
    let mut newer = good.clone();
    newer[8] = 4;
    for (file, status, reason) in [
        (
            wallet_json(2, &text),
            Status::Unverified,
            Reason::UnsupportedVersion,
        ),
        (newer, Status::Unverified, Reason::UnsupportedVersion),
        (
            wallet_json(1, &text[2..]),
            Status::Rejected,
            Reason::Malformed,
        ),
        (
            wallet_json(1, &"zz".repeat(699)),
            Status::Rejected,
            Reason::Malformed,
        ),
        (
            br#"{"format":"parano1d-contract"}"#.to_vec(),
            Status::Rejected,
            Reason::Malformed,
        ),
        (
            [&good[..], &[0]].concat(),
            Status::Rejected,
            Reason::Malformed,
        ),
        (
            "[".repeat(100_000).into(),
            Status::Rejected,
            Reason::Malformed,
        ),
        (
            [&b"{"[..], &b"[".repeat(100_000)].concat(),
            Status::Rejected,
            Reason::Malformed,
        ),
        (
            vec![b'{'; 4 * 1024 * 1024 + 1],
            Status::Rejected,
            Reason::TooLarge,
        ),
    ] {
        let verdict = decode_contract(&file);
        assert_eq!((verdict.status, verdict.reason), (status, Some(reason)));
        assert_eq!(verdict.facts, None);
    }
    for other in [&b""[..], b"{}", br#"{"format":"other"}"#, b"NOIDOBJ"] {
        assert_eq!(detect_document(other), DocumentKind::Unknown);
    }
}

#[test]
fn no_damaged_byte_of_a_contract_keeps_its_facts() {
    let raw = bytes(&payment());
    let good = decode_contract(&raw);
    for_each_damaged(&raw, |at, bytes| {
        assert_not_verified(&good, &decode_contract(bytes), at);
    });
    // The name and the proof in the JSON are not read, so only an answer is asked for.
    let text = hex::encode(&raw);
    for file in [wallet_json(1, &text), text.into_bytes()] {
        for_each_damaged(&file, |_, bytes| {
            decode_contract(bytes);
        });
    }
}

/// The tests of the WebAssembly module read this file.
#[test]
fn the_fixture_is_the_file_built_here() {
    let fixture = include_str!("fixtures/contract.hex");
    assert_eq!(fixture.trim_end(), hex::encode(bytes(&payment())));
}

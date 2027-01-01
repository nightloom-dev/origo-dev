//! No real recovery file exists, so these are made up around a contract built by the network's own code.

mod common;

use common::{assert_not_verified, assert_well_formed_contract, for_each_damaged};
use contracts::{Caveat, DocumentKind, Reason, Status};
use documents::{decode_voting_recovery, detect_document};
use noid_poseidon2b::primitives::Address;
use noid_tx::experimental_object::ObjectOpening;
use noid_tx::experimental_object::applications::{refundable_payment, timelocked_vault};

const OWNER: Address = Address([1; 32]);
const OTHER: Address = Address([2; 32]);
const SECRET: &str = "abandon ability able about above absent";

fn vault() -> ObjectOpening {
    timelocked_vault(OWNER, 900, 5)
}

fn raw(opening: &ObjectOpening) -> Vec<u8> {
    opening.to_bytes().unwrap().to_vec()
}

/// The contract attached to a file with a secret in the three ways that are looked for.
fn attached(contract: &[u8]) -> [Vec<u8>; 3] {
    let text = hex::encode(contract);
    [
        [b"\0head", SECRET.as_bytes(), contract, b"tail"].concat(),
        format!("phrase: {SECRET}\ncontract: {}\n", text.to_uppercase()).into_bytes(),
        format!(r#"{{"mnemonic":"{SECRET}","vote":[{{"lock":{{"opening_hex":"{text}"}}}}]}}"#)
            .into_bytes(),
    ]
}

fn assert_unknown_format(file: &[u8]) {
    let verdict = decode_voting_recovery(file);
    assert_eq!(
        (verdict.status, verdict.reason, verdict.facts),
        (Status::Unverified, Some(Reason::UnsupportedVersion), None)
    );
}

#[test]
fn a_vault_in_any_attachment_gives_the_unlock_block_and_the_return_address() {
    for file in attached(&raw(&vault())) {
        assert_eq!(detect_document(&file), DocumentKind::VotingRecovery);
        let verdict = decode_voting_recovery(&file);
        assert_well_formed_contract(&verdict);
        assert_eq!(verdict.not_checked, [Caveat::MainChainNotChecked]);
        // Nothing of the rest of the file is in the answer.
        let answer = serde_json::to_string(&verdict).unwrap();
        assert!(!answer.contains("abandon"), "{answer}");
        let facts = verdict.facts.unwrap();
        assert_eq!(facts.unlock_height, 900);
        assert_eq!(facts.return_address, OWNER.to_bech32());
        assert_eq!(facts.contract.address, vault().root().to_bech32());
    }
}

#[test]
fn hex_text_wrapped_into_lines_and_a_repeated_contract_are_one_contract() {
    let text = hex::encode([&b"head"[..], &raw(&vault())].concat());
    let (start, end) = text.split_at(101);
    let twice = attached(&raw(&vault())).concat();
    for file in [format!("{start}\n{end}\n").into_bytes(), twice] {
        assert_eq!(
            decode_voting_recovery(&file).facts.unwrap().unlock_height,
            900
        );
    }
}

#[test]
fn another_template_or_a_second_contract_is_a_format_not_known() {
    let payment = refundable_payment(OWNER, OTHER, 900, 5);
    let second = timelocked_vault(OTHER, 900, 5);
    let two = [raw(&vault()), raw(&second)].concat();
    let two_as_text = hex::encode(&two).into_bytes();
    for file in attached(&raw(&payment))
        .into_iter()
        .chain([two, two_as_text])
    {
        assert_unknown_format(&file);
        assert_eq!(detect_document(&file), DocumentKind::VotingRecovery);
    }
}

#[test]
fn a_contract_at_the_start_of_a_longer_file_is_attached_to_it() {
    let file = [&raw(&vault())[..], b"tail"].concat();
    for file in [hex::encode(&file).into_bytes(), file] {
        assert_eq!(detect_document(&file), DocumentKind::VotingRecovery);
        assert_well_formed_contract(&decode_voting_recovery(&file));
    }
}

#[test]
fn a_cut_contract_or_none_at_all_is_unknown_and_not_a_forgery() {
    let contract = raw(&vault());
    let cut = attached(&contract[..contract.len() - 1]);
    // The raw attachment has a tail that fills the missing byte, so it is cut at the end of the file instead.
    let cut_raw = [b"head", &contract[..698]].concat();
    for file in cut.into_iter().skip(1).chain([
        cut_raw,
        [&b"head"[..], &b"NOIDOBJ3".repeat(200)].concat(),
        SECRET.into(),
    ]) {
        assert_unknown_format(&file);
        assert_eq!(detect_document(&file), DocumentKind::Unknown);
    }
}

#[test]
fn a_contract_file_stays_a_contract() {
    let text = hex::encode(raw(&vault()));
    let wallet = format!(r#"{{"format":"parano1d-contract","version":1,"opening_hex":"{text}"}}"#);
    let cut = raw(&vault())[..698].to_vec();
    let cut_and_longer = [&cut[..], &[0xff; 100]].concat();
    for file in [
        raw(&vault()),
        text.into(),
        wallet.into(),
        cut,
        cut_and_longer,
    ] {
        assert_eq!(detect_document(&file), DocumentKind::Contract);
    }
}

#[test]
fn a_file_too_large_to_search_is_not_checked() {
    let file = vec![0; 4 * 1024 * 1024 + 1];
    let verdict = decode_voting_recovery(&file);
    assert_eq!(
        (verdict.status, verdict.reason),
        (Status::Unverified, Some(Reason::TooLarge))
    );
}

#[test]
fn no_damaged_byte_of_the_contract_keeps_its_facts() {
    let raw = raw(&vault());
    let good = decode_voting_recovery(&raw);
    for_each_damaged(&raw, |at, bytes| {
        // A byte after the contract is around it and changes nothing.
        if at < raw.len() {
            assert_not_verified(&good, &decode_voting_recovery(bytes), at);
        }
    });
    // What is around the contract is not read, so only an answer is asked for.
    for file in attached(&raw) {
        for_each_damaged(&file, |_, bytes| {
            decode_voting_recovery(bytes);
        });
    }
}

/// The tests of the WebAssembly module read this file.
#[test]
fn the_fixture_is_the_vault_built_here() {
    let fixture = include_str!("fixtures/vault.hex");
    assert_eq!(fixture.trim_end(), hex::encode(raw(&vault())));
}

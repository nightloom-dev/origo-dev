//! A payment receipt built with the network's own code, then forged one field at a time.

mod common;

use common::{assert_not_verified, for_each_damaged, random};
use contracts::{
    BlockRef, Caveat, Check, DocumentKind, Hash32, HeaderFacts, Reason, Status, Trust,
    VerifiedBlock,
};
use documents::{detect_document, verify_payment_receipt};
use noid_chain::tx_tree::{path_from_hashes, root_from_hashes};
use noid_poseidon2b::primitives::Address;
use noid_tx::{
    PAGED_SPEND_END_BIT, PAGED_SPEND_START_BIT, PagedSpendIntent, TxBody, TxInput, TxOutput,
    TxPage, output_bitmap_bit,
};

const PAYER: [u8; 32] = [1; 32];
const PAYEE: [u8; 32] = [2; 32];
const HEIGHT: u64 = 500;
const TIME: u64 = 1_798_761_600;

struct Receipt {
    bytes: Vec<u8>,
    root: [u8; 32],
    tx_id: [u8; 32],
}

/// Nine inputs make two pages: 90 in, 80 to the payee, 9 change, 1 fee.
fn pages() -> Vec<TxPage> {
    let input = |index: u32| TxInput {
        slot_index: index + 1,
        amount: 10,
        creation_id: u64::from(index) + 1,
    };
    let body = |inputs, outputs, validity_bitmap, fee| TxBody {
        epoch_anchor: [7; 32],
        fee,
        input_owner: Address(PAYER),
        inputs,
        outputs,
        validity_bitmap,
        is_coinbase: false,
    };
    let mut last = [TxInput::dummy(); 8];
    last[0] = input(8);
    let outputs = [
        TxOutput {
            slot_index: 1000,
            amount: 80,
            owner: Address(PAYEE),
        },
        TxOutput {
            slot_index: 1001,
            amount: 9,
            owner: Address(PAYER),
        },
    ];
    let first_bits = 0xff | output_bitmap_bit(0) | output_bitmap_bit(1) | PAGED_SPEND_START_BIT;
    vec![
        TxPage {
            body: body(
                std::array::from_fn(|index| input(index as u32)),
                outputs,
                first_bits,
                1,
            ),
        },
        TxPage {
            body: body(last, [TxOutput::dummy(); 2], 1 | PAGED_SPEND_END_BIT, 0),
        },
    ]
}

fn receipt() -> Receipt {
    let intent = PagedSpendIntent::new(pages(), Vec::new()).unwrap();
    let tx_id = intent.logical_txid().0;
    let leaves = [[0xcb; 32], tx_id, [0xcd; 32]];
    let root = root_from_hashes(&leaves);
    let paged = intent.to_bytes().unwrap();

    let mut out = vec![0x02];
    out.extend((paged.len() as u64).to_le_bytes());
    out.extend(paged);
    out.extend(1u16.to_le_bytes());
    out.extend(3u16.to_le_bytes());
    out.extend(path_from_hashes(&leaves, 1).concat());
    out.extend(root);
    out.extend(HEIGHT.to_le_bytes());
    out.extend(tx_id);
    out.extend(9u64.to_le_bytes());
    for slot in 1u32..=9 {
        out.extend(slot.to_le_bytes());
        out.extend(PAYER);
    }
    out.extend(2u64.to_le_bytes());
    for (slot, amount, owner) in [(1000u32, 80u64, PAYEE), (1001, 9, PAYER)] {
        out.extend(slot.to_le_bytes());
        out.extend(amount.to_le_bytes());
        out.extend(owner);
    }
    for number in [1, HEIGHT, TIME] {
        out.extend(number.to_le_bytes());
    }
    Receipt {
        bytes: out,
        root,
        tx_id,
    }
}

fn block(height: u64, tx_root: [u8; 32], time: u64, confirmations: u64) -> VerifiedBlock {
    let header = HeaderFacts {
        block: BlockRef {
            height,
            hash: Hash32([3; 32]),
            time,
        },
        state_root: Hash32([4; 32]),
        tx_root: Hash32(tx_root),
        log_slots: 24,
        confirmations,
    };
    let trust = Trust::Checkpoint {
        publisher: "test".into(),
        published_at: TIME,
        height,
    };
    VerifiedBlock::from_checked_header(header, trust)
}

#[test]
fn without_a_block_the_receipt_is_well_formed() {
    let receipt = receipt();
    let verdict = verify_payment_receipt(&receipt.bytes, None);
    assert_eq!(
        (verdict.status, verdict.reason),
        (Status::WellFormed, Some(Reason::NoVerifiedBlock))
    );
    assert_eq!(verdict.block, None);
    assert_eq!(verdict.checked, [Check::DocumentForm, Check::Inclusion]);
    assert_eq!(
        verdict.not_checked,
        [Caveat::MayBeSpent, Caveat::MainChainNotChecked]
    );

    let facts = verdict.facts.unwrap();
    assert_eq!(facts.tx_id, Hash32(receipt.tx_id));
    assert_eq!(facts.from, [Address(PAYER).to_bech32()]);
    let outputs: Vec<_> = facts
        .outputs
        .iter()
        .map(|o| (o.slot_index, o.to.clone(), o.value))
        .collect();
    assert_eq!(
        outputs,
        [
            (1000, Address(PAYEE).to_bech32(), 80),
            (1001, Address(PAYER).to_bech32(), 9)
        ]
    );
    assert_eq!(
        (facts.fee, facts.claimed_height, facts.claimed_time),
        (1, HEIGHT, TIME)
    );
}

#[test]
fn with_its_block_the_receipt_is_verified() {
    let receipt = receipt();
    let deep = block(HEIGHT, receipt.root, TIME, 18);
    let verdict = verify_payment_receipt(&receipt.bytes, Some(&deep));
    assert_eq!((verdict.status, verdict.reason), (Status::Verified, None));
    assert_eq!(verdict.block, Some(deep.header().block));
    assert_eq!(
        verdict.checked,
        [Check::DocumentForm, Check::Inclusion, Check::MainChain]
    );
    assert_eq!(
        verdict.not_checked,
        [Caveat::MayBeSpent, Caveat::TrustsCheckpoint]
    );

    let fresh = block(HEIGHT, receipt.root, TIME, 17);
    let verdict = verify_payment_receipt(&receipt.bytes, Some(&fresh));
    assert!(verdict.not_checked.contains(&Caveat::BlockNotFinal));
}

#[test]
fn a_block_proven_by_the_history_step_needs_no_trust_in_a_checkpoint() {
    let receipt = receipt();
    let header = *block(HEIGHT, receipt.root, TIME, 18).header();
    let proven = VerifiedBlock::from_checked_header(header, Trust::HistoryStep { height: HEIGHT });
    let verdict = verify_payment_receipt(&receipt.bytes, Some(&proven));
    assert_eq!((verdict.status, verdict.reason), (Status::Verified, None));
    assert_eq!(verdict.not_checked, [Caveat::MayBeSpent]);
}

#[test]
fn another_block_does_not_verify_the_receipt() {
    let receipt = receipt();
    for other in [
        block(HEIGHT + 1, receipt.root, TIME, 30),
        block(HEIGHT, [9; 32], TIME, 30),
        block(HEIGHT, receipt.root, TIME + 1, 30),
    ] {
        let verdict = verify_payment_receipt(&receipt.bytes, Some(&other));
        assert_eq!(
            (verdict.status, verdict.reason),
            (Status::WellFormed, Some(Reason::BlockMismatch))
        );
        assert_eq!(verdict.block, None);
        assert!(!verdict.checked.contains(&Check::MainChain));
    }
}

#[test]
fn hex_text_with_spaces_and_the_bytes_are_the_same_file() {
    let receipt = receipt();
    let text: String = receipt
        .bytes
        .chunks(32)
        .map(|line| hex::encode(line) + " \r\n")
        .collect();
    assert_eq!(
        verify_payment_receipt(text.as_bytes(), None),
        verify_payment_receipt(&receipt.bytes, None)
    );
    assert_eq!(
        detect_document(text.as_bytes()),
        DocumentKind::PaymentReceipt
    );
    assert_eq!(
        detect_document(&receipt.bytes),
        DocumentKind::PaymentReceipt
    );
    // The marker byte followed by something else is not a receipt.
    let noise = [&[0x02][..], &[7; 64]].concat();
    for other in [
        &b""[..],
        b"NOIDOBJ3",
        b"{\"format\": 1}",
        b"0",
        b"abcd",
        b"02",
        &noise,
    ] {
        assert_eq!(detect_document(other), DocumentKind::Unknown);
    }
}

#[test]
fn every_forgery_is_rejected_with_its_code() {
    let good = receipt().bytes;
    // Offsets from the end: time, height, fee, two outputs of 44 bytes with their count, nine inputs of 36 with theirs.
    let len = good.len();
    let outputs = len - 24 - 2 * 44;
    let claimed_height = outputs - 8 - 9 * 36 - 8 - 32 - 8;
    let claimed_root = claimed_height - 32;
    let path = claimed_root - 8 * 32;
    let flip = |offset: usize| {
        let mut bytes = good.clone();
        bytes[offset] ^= 1;
        bytes
    };
    let mut huge_pages = good.clone();
    huge_pages[1..9].copy_from_slice(&u64::MAX.to_le_bytes());
    let mut huge_outputs = good.clone();
    huge_outputs[outputs - 8..outputs].copy_from_slice(&(u64::MAX / 2).to_le_bytes());

    for (name, bytes, reason) in [
        ("marker", flip(0), Reason::Malformed),
        (
            "amount in a page",
            flip(1 + 8 + 3 + 32 + 8 + 32 + 8 * 20 + 4),
            Reason::Malformed,
        ),
        (
            "amount in the summary",
            flip(outputs + 4),
            Reason::SummaryMismatch,
        ),
        ("recipient", flip(outputs + 12), Reason::SummaryMismatch),
        ("fee", flip(len - 24), Reason::SummaryMismatch),
        (
            "claimed height",
            flip(claimed_height),
            Reason::SummaryMismatch,
        ),
        (
            "height in the summary",
            flip(len - 16),
            Reason::SummaryMismatch,
        ),
        ("sibling", flip(path + 40), Reason::MerklePath),
        ("index", flip(path - 4), Reason::MerklePath),
        ("count", flip(path - 2), Reason::MerklePath),
        ("root", flip(claimed_root), Reason::MerklePath),
        ("extra byte", [&good[..], &[0]].concat(), Reason::Malformed),
        ("missing byte", good[..len - 1].to_vec(), Reason::Malformed),
        ("huge page length", huge_pages, Reason::Malformed),
        ("huge output count", huge_outputs, Reason::Malformed),
        ("odd hex", b"020".to_vec(), Reason::Malformed),
        ("large file", vec![0x02; 128 * 1024 + 1], Reason::TooLarge),
        ("large text", b"02".repeat(128 * 1024 + 1), Reason::TooLarge),
    ] {
        let verdict = verify_payment_receipt(&bytes, None);
        assert_eq!(
            (verdict.status, verdict.reason),
            (Status::Rejected, Some(reason)),
            "{name}"
        );
        assert_eq!(verdict.facts, None, "{name}");
    }
}

#[test]
fn token_and_trade_receipts_are_not_called_forgeries() {
    for magic in [b"NPR1", b"NTR1", b"NAR1"] {
        let mut bytes = vec![0x02];
        bytes.extend(4u64.to_le_bytes());
        bytes.extend(magic);
        assert_eq!(detect_document(&bytes), DocumentKind::PaymentReceipt);
        let verdict = verify_payment_receipt(&bytes, None);
        assert_eq!(
            (verdict.status, verdict.reason),
            (Status::Unverified, Some(Reason::NotSupportedHere))
        );
    }
}

#[test]
fn random_and_cut_bytes_give_a_verdict() {
    let good = receipt().bytes;
    for end in 0..good.len() {
        assert_eq!(
            verify_payment_receipt(&good[..end], None).status,
            Status::Rejected
        );
    }
    let mut random = random();
    for round in 0..2000 {
        // Half are noise, half are the good receipt with a few bytes changed, which reaches the deeper checks.
        let mut bytes = good.clone();
        if round % 2 == 0 {
            bytes = (0..random() % 700).map(|_| random() as u8).collect();
        } else {
            for _ in 0..4 {
                let at = random() as usize % bytes.len();
                bytes[at] = random() as u8;
            }
        }
        verify_payment_receipt(&bytes, None);
        detect_document(&bytes);
    }
}

#[test]
fn no_damaged_byte_leaves_the_receipt_verified() {
    let receipt = receipt();
    let verified = block(HEIGHT, receipt.root, TIME, 18);
    let good = verify_payment_receipt(&receipt.bytes, Some(&verified));
    assert_eq!(good.status, Status::Verified);
    for_each_damaged(&receipt.bytes, |at, bytes| {
        let verdict = verify_payment_receipt(bytes, Some(&verified));
        assert_not_verified(&good, &verdict, at);
    });
}

/// The tests of the WebAssembly module read this file.
#[test]
fn the_fixture_is_the_file_built_here() {
    let fixture = include_str!("fixtures/payment_receipt.hex");
    assert_eq!(fixture.trim_end(), hex::encode(receipt().bytes));
}

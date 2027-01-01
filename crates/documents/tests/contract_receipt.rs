//! Contract receipts built with the network's own code, then forged one field at a time.

mod common;

use common::{assert_not_verified, for_each_damaged};
use contracts::{
    BlockRef, Caveat, Check, DocumentKind, Hash32, HeaderFacts, Reason, Status, Trust,
    VerifiedBlock,
};
use documents::{decode_contract, detect_document, verify_contract_receipt};
use noid_chain::consensus::params::V2_ACTIVATION_HEIGHT;
use noid_chain::tx_tree::{path_from_hashes, root_from_hashes};
use noid_chain::{BLOCK_HEADER_WIRE_SIZE, BlockHeader, block_id};
use noid_poseidon2b::primitives::Address;
use noid_tx::experimental_object::ObjectOpening;
use noid_tx::experimental_object::applications::{
    PeriodBudget, period_budget_wallet, refundable_payment,
};
use noid_tx::{TxInput, TxPage, hash_paged_spend};

const PAYER: Address = Address([1; 32]);
const PAYEE: Address = Address([2; 32]);

#[derive(Clone)]
struct Receipt {
    opening: ObjectOpening,
    page: TxPage,
    header: BlockHeader,
    epoch_start: BlockHeader,
    tx_index: u16,
    tx_count: u16,
    path: Vec<u8>,
    descendants: Vec<BlockHeader>,
    terminal: Vec<u8>,
}

impl Receipt {
    fn bytes(&self) -> Vec<u8> {
        let extended = !self.descendants.is_empty();
        let mut out = if extended { *b"O1OBJRC5" } else { *b"O1OBJRC4" }.to_vec();
        out.extend(self.opening.to_bytes().unwrap());
        out.extend(self.page.to_bytes().unwrap());
        out.extend(self.header.to_bytes());
        out.extend(self.epoch_start.to_bytes());
        out.extend(self.tx_index.to_le_bytes());
        out.extend(self.tx_count.to_le_bytes());
        out.extend(&self.path);
        if extended {
            out.extend((self.descendants.len() as u16).to_le_bytes());
            for header in &self.descendants {
                out.extend(header.to_bytes());
            }
        }
        out.extend((self.terminal.len() as u32).to_le_bytes());
        out.extend(&self.terminal);
        out
    }

    fn with_descendants(mut self, count: u64) -> Self {
        let mut parent = self.header;
        for _ in 0..count {
            let mut child = parent;
            child.height += 1;
            child.prev_block_hash = block_id(&parent);
            self.descendants.push(child);
            parent = child;
        }
        self
    }
}

fn height() -> u64 {
    V2_ACTIVATION_HEIGHT.unwrap() + 100
}

fn input() -> TxInput {
    TxInput {
        slot_index: 5,
        amount: 1000,
        creation_id: 9,
    }
}

/// The header that starts the epoch of the call; the call names its hash.
fn epoch_start() -> BlockHeader {
    BlockHeader {
        prev_block_hash: [6; 32],
        state_root: [7; 32],
        tx_root: [8; 32],
        timestamp: 1_798_761_000,
        height: height() - 30,
        miner_address: PAYER,
        nonce: 3,
        difficulty_target: [0xff; 32],
        log_slots: 24,
        active_slot_count: 10,
        alloc_counter: 11,
    }
}

/// A block of three transactions with the call in the middle.
fn receipt(opening: ObjectOpening, page: TxPage) -> Receipt {
    let tx_id = hash_paged_spend(std::slice::from_ref(&page)).unwrap().0;
    let leaves = [[0xcb; 32], tx_id, [0xcd; 32]];
    let header = BlockHeader {
        prev_block_hash: [1; 32],
        state_root: [2; 32],
        tx_root: root_from_hashes(&leaves),
        timestamp: 1_798_761_600,
        height: height(),
        miner_address: PAYER,
        nonce: 0,
        // Any nonce is enough work for the headers made from this one.
        difficulty_target: [0xff; 32],
        log_slots: 24,
        active_slot_count: 10,
        alloc_counter: 11,
    };
    Receipt {
        opening,
        page,
        header,
        epoch_start: epoch_start(),
        tx_index: 1,
        tx_count: 3,
        path: path_from_hashes(&leaves, 1).concat(),
        descendants: Vec::new(),
        terminal: b"not a proof".to_vec(),
    }
}

/// The payee takes everything, which ends the contract.
fn closing() -> Receipt {
    let opening = refundable_payment(PAYER, PAYEE, height() + 1000, 5);
    let page = opening
        .build_call(input(), 77, 1, block_id(&epoch_start()), height(), true)
        .unwrap();
    receipt(opening, page)
}

/// A call that spends the fee and leaves the rest in the contract with another state.
fn continuing() -> Receipt {
    let terms = PeriodBudget {
        start_height: height() - 5,
        period_blocks: 10,
        budget: 50,
        recover_at: height() + 1000,
        max_fee: 1,
        max_payout: 20,
        min_retained: 2,
    };
    let opening = period_budget_wallet(PAYER, PAYEE, None, terms).unwrap();
    let page = opening
        .build_call(input(), 77, 1, block_id(&epoch_start()), height(), false)
        .unwrap();
    receipt(opening, page)
}

fn block(header: &BlockHeader, confirmations: u64) -> VerifiedBlock {
    let facts = HeaderFacts {
        block: BlockRef {
            height: header.height,
            hash: Hash32(block_id(header)),
            time: header.timestamp,
        },
        state_root: Hash32(header.state_root),
        tx_root: Hash32(header.tx_root),
        log_slots: header.log_slots,
        confirmations,
    };
    let trust = Trust::HistoryStep {
        height: header.height,
    };
    VerifiedBlock::from_checked_header(facts, trust)
}

#[test]
fn without_a_block_the_call_is_well_formed() {
    let receipt = closing();
    let file = receipt.bytes();
    assert_eq!(detect_document(&file), DocumentKind::ContractReceipt);
    let verdict = verify_contract_receipt(&file, None);
    assert_eq!(
        (verdict.status, verdict.reason),
        (Status::WellFormed, Some(Reason::NoVerifiedBlock))
    );
    assert_eq!(
        verdict.checked,
        [
            Check::DocumentForm,
            Check::ContractAddress,
            Check::ContractCall,
            Check::Inclusion
        ]
    );
    assert_eq!(
        verdict.not_checked,
        [
            Caveat::MayBeSpent,
            Caveat::RecursiveProofNotChecked,
            Caveat::MainChainNotChecked
        ]
    );
    let facts = verdict.facts.unwrap();
    let tx_id = hash_paged_spend(std::slice::from_ref(&receipt.page)).unwrap();
    assert_eq!(facts.tx_id, Hash32(tx_id.0));
    assert_eq!(facts.claimed_height, height());
    assert_eq!(facts.before.address, receipt.opening.root().to_bech32());
    assert_eq!(facts.after, None);
}

#[test]
fn with_its_block_the_call_is_verified_with_and_without_later_headers() {
    for receipt in [closing(), closing().with_descendants(42)] {
        let verified = block(&receipt.header, 18);
        let verdict = verify_contract_receipt(&receipt.bytes(), Some(&verified));
        assert_eq!((verdict.status, verdict.reason), (Status::Verified, None));
        assert_eq!(verdict.block, Some(verified.header().block));
        assert_eq!(verdict.checked.last(), Some(&Check::MainChain));
        assert_eq!(
            verdict.not_checked,
            [Caveat::MayBeSpent, Caveat::RecursiveProofNotChecked]
        );
    }
}

#[test]
fn another_block_does_not_verify_the_call() {
    let receipt = closing();
    let mut other = receipt.header;
    other.nonce = 1;
    let verdict = verify_contract_receipt(&receipt.bytes(), Some(&block(&other, 30)));
    assert_eq!(
        (verdict.status, verdict.reason),
        (Status::WellFormed, Some(Reason::BlockMismatch))
    );
}

#[test]
fn a_call_that_keeps_the_contract_shows_it_before_and_after() {
    let receipt = continuing();
    let facts = verify_contract_receipt(&receipt.bytes(), None)
        .facts
        .unwrap();
    let after = facts.after.unwrap();
    assert_eq!(
        facts.before,
        decode_contract(&receipt.opening.to_bytes().unwrap())
            .facts
            .unwrap()
    );
    assert_ne!(after.address, facts.before.address);
    assert_eq!(
        after.address,
        receipt.page.body.outputs[0].owner.to_bech32()
    );
}

#[test]
fn every_forgery_is_rejected_with_its_code() {
    let good = closing();
    let linked = closing().with_descendants(2);
    let forge = |base: &Receipt, change: &dyn Fn(&mut Receipt)| {
        let mut receipt = base.clone();
        change(&mut receipt);
        receipt.bytes()
    };
    let file = good.bytes();
    let terminal_at = file.len() - good.terminal.len() - 4;
    let length = |value: u32| {
        let mut bytes = file.clone();
        bytes[terminal_at..terminal_at + 4].copy_from_slice(&value.to_le_bytes());
        bytes
    };
    // The count of later headers follows the path.
    let count = |value: u16| {
        let mut bytes = linked.bytes();
        bytes[terminal_at..terminal_at + 2].copy_from_slice(&value.to_le_bytes());
        bytes
    };

    for (name, bytes, reason) in [
        (
            "recipient",
            forge(&good, &|r| r.page.body.outputs[0].owner = PAYER),
            Reason::ContractCall,
        ),
        (
            "recipient in the contract",
            forge(&good, &|r| r.opening.claim_recipient = PAYER),
            Reason::ContractCall,
        ),
        (
            "amount",
            forge(&good, &|r| r.page.body.outputs[0].amount += 1),
            Reason::ContractCall,
        ),
        (
            "both amounts",
            forge(&good, &|r| {
                r.page.body.inputs[0].amount += 1;
                r.page.body.outputs[0].amount += 1;
            }),
            Reason::MerklePath,
        ),
        (
            "before the contracts",
            forge(&good, &|r| r.header.height = 16),
            Reason::ContractCall,
        ),
        (
            "index",
            forge(&good, &|r| r.tx_index = 0),
            Reason::MerklePath,
        ),
        (
            "count",
            forge(&good, &|r| r.tx_count = 4),
            Reason::MerklePath,
        ),
        (
            "path",
            forge(&good, &|r| r.path[40] ^= 1),
            Reason::MerklePath,
        ),
        (
            "another epoch header",
            forge(&good, &|r| r.epoch_start.nonce += 1),
            Reason::BrokenChain,
        ),
        (
            "no work",
            forge(&linked, &|r| r.descendants[1].difficulty_target = [0; 32]),
            Reason::ProofOfWork,
        ),
        (
            "broken link",
            forge(&linked, &|r| r.descendants[0].prev_block_hash[0] ^= 1),
            Reason::BrokenChain,
        ),
        (
            "skipped height",
            forge(&linked, &|r| r.descendants[1].height += 1),
            Reason::BrokenChain,
        ),
        ("no later headers", count(0), Reason::Malformed),
        ("too many later headers", count(43), Reason::Malformed),
        (
            "too many real headers",
            closing().with_descendants(43).bytes(),
            Reason::Malformed,
        ),
        ("short length", length(10), Reason::Malformed),
        ("long length", length(u32::MAX), Reason::Malformed),
        (
            "empty terminal",
            forge(&good, &|r| r.terminal.clear()),
            Reason::Malformed,
        ),
        (
            "long terminal",
            forge(&good, &|r| r.terminal = vec![0; 1_100_001]),
            Reason::Malformed,
        ),
        (
            "large file",
            forge(&good, &|r| r.terminal = vec![0; 1_110_624]),
            Reason::TooLarge,
        ),
        ("extra byte", [&file[..], &[0]].concat(), Reason::Malformed),
    ] {
        let verdict = verify_contract_receipt(&bytes, None);
        assert_eq!(
            (verdict.status, verdict.reason),
            (Status::Rejected, Some(reason)),
            "{name}"
        );
        assert_eq!(verdict.facts, None, "{name}");
    }
    for end in 0..file.len() {
        assert_eq!(
            verify_contract_receipt(&file[..end], None).status,
            Status::Rejected
        );
    }
}

/// Damages a receipt and checks the copies that differ at one of the `places`.
fn assert_no_copy_is_verified(receipt: &Receipt, places: impl Fn(usize) -> bool + Sync) {
    let file = receipt.bytes();
    let verified = block(&receipt.header, 18);
    let good = verify_contract_receipt(&file, Some(&verified));
    assert_eq!(good.status, Status::Verified);
    for_each_damaged(&file, |at, bytes| {
        if places(at) {
            let verdict = verify_contract_receipt(bytes, Some(&verified));
            assert_not_verified(&good, &verdict, at);
        }
    });
}

#[test]
fn no_damaged_byte_leaves_the_call_verified() {
    let receipt = closing();
    // The recursive proof ends the file and is not checked.
    let proof = receipt.bytes().len() - receipt.terminal.len();
    assert_no_copy_is_verified(&receipt, |at| at < proof);
}

#[test]
fn no_damaged_byte_of_the_later_headers_leaves_the_call_verified() {
    let receipt = closing().with_descendants(2);
    // The count and the first of the two headers. Nothing links to the last one, where the recursive proof ends,
    // so only that unchecked proof speaks for it.
    let end = receipt.bytes().len() - receipt.terminal.len() - 4 - BLOCK_HEADER_WIRE_SIZE;
    let start = end - BLOCK_HEADER_WIRE_SIZE - 2;
    assert_no_copy_is_verified(&receipt, |at| (start..end).contains(&at));
}

#[test]
fn no_damaged_byte_of_a_call_that_keeps_the_contract_leaves_it_verified() {
    // The two layouts are the same, so a sample of the places is enough for the second kind of call.
    let receipt = continuing();
    let proof = receipt.bytes().len() - receipt.terminal.len();
    assert_no_copy_is_verified(&receipt, |at| at < proof && at % 13 == 0);
}

/// The tests of the WebAssembly module read this file.
#[test]
fn the_fixture_is_the_file_built_here() {
    let fixture = include_str!("fixtures/contract_receipt.hex");
    assert_eq!(fixture.trim_end(), hex::encode(closing().bytes()));
}

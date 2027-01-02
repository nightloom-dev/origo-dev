//! The coins of a real address: the headers and the answers of a mainnet node, all recorded at one block.
//! Only the checkpoint is ours: it names a real block of the record and is signed with a test key.
//!
//! Damaged copies get their expected answer from the node's own tree code, on a path other than the one our
//! verifier takes: the proof is expanded into one full path per slot and every path is hashed up to the root.

#[allow(dead_code)] // The header tests use all of it.
mod common;

use chain::{Address, CONTEXT_HEADERS, HEADER_BYTES, verify_header_chain, verify_slots};
use common::{signed, trusted_keys};
use contracts::{Caveat, Coin, Hash32, Reason, SlotProof, SlotRecord, Status, VerifiedBlock};
use noid_chain::exact_state_hash::{slot_leaf_hash, state_node_hash};
use noid_chain::sparse_merkle::expand_multiproof_paths;
use noid_chain::{BlockHeader, SlotValue, block_id};
use serde_json::Value;

const HEADERS: &[u8] = include_bytes!("../../relay/fixtures/headers.bin");
const ABOUT: &str = include_str!("../../relay/fixtures/about.json");
const OWNED: &str = include_str!("../../relay/fixtures/slots-by-owner.json");
const PROOF: &str = include_str!("../../relay/fixtures/slot-proof.json");
const MIXED: &str = include_str!("../../relay/fixtures/slot-proof-mixed.json");
const EMPTY: &str = include_str!("../../relay/fixtures/slot-proof-empty.json");

fn result(answer: &str) -> Value {
    serde_json::from_str::<Value>(answer).expect("an answer of the node")["result"].take()
}

fn number(value: &Value) -> u64 {
    value.as_u64().expect("a number")
}

fn hash(value: &Value) -> Hash32 {
    Hash32::from_hex(value.as_str().expect("a hash")).expect("64 hex digits")
}

fn address(text: &Value) -> Address {
    Address::parse(text.as_str().expect("an address")).expect("an address of the network")
}

fn owner() -> Address {
    address(&serde_json::from_str::<Value>(ABOUT).expect("the description of the record")["owner"])
}

/// A slot as the node writes it. An empty slot has no owner.
fn slot(value: &Value) -> SlotRecord {
    let empty = value["empty"].as_bool().expect("a flag");
    SlotRecord {
        slot_index: number(&value["slot_index"]).try_into().expect("32 bits"),
        value: number(&value["value"]),
        creation_id: number(&value["creation_id"]),
        owner: Hash32(if empty { [0; 32] } else { address(&value["owner"]).0 }),
    }
}

fn slots(list: &Value) -> Vec<SlotRecord> {
    list.as_array().expect("a list").iter().map(slot).collect()
}

fn proof(answer: &str) -> SlotProof {
    let result = result(answer);
    SlotProof {
        height: number(&result["height"]),
        block_hash: hash(&result["block_hash"]),
        log_slots: number(&result["log_slots"]).try_into().expect("32 bits"),
        slots: slots(&result["slots"]),
        siblings: result["siblings"].as_array().expect("a list").iter().map(hash).collect(),
    }
}

fn header_at(index: usize) -> BlockHeader {
    BlockHeader::from_bytes(&HEADERS[index * HEADER_BYTES..][..HEADER_BYTES]).expect("a header")
}

fn header(height: u64) -> BlockHeader {
    header_at((height - header_at(0).height) as usize)
}

/// The verified blocks of the record, as the chain check hands them out.
fn verified_blocks() -> Vec<VerifiedBlock> {
    // The first block with the full context of the network rules below it.
    let first = header_at(CONTEXT_HEADERS as usize - 1);
    let checkpoint = signed(&[(first.height, block_id(&first))]);
    let (verdict, blocks) = verify_header_chain(&checkpoint, &trusted_keys(), HEADERS);
    assert_eq!(verdict.status, Status::Verified, "{:?}", verdict.reason);
    blocks
}

fn at(blocks: &[VerifiedBlock], height: u64) -> &VerifiedBlock {
    blocks.iter().find(|block| block.header().block.height == height).expect("a block of the record")
}

/// The answer of the source code: do the named slots lead to the state root of this header?
fn in_the_tree(header: &BlockHeader, proof: &SlotProof) -> bool {
    if proof.height != header.height || proof.block_hash.0 != block_id(header) || proof.log_slots != header.log_slots {
        return false;
    }
    let indices: Vec<u32> = proof.slots.iter().map(|slot| slot.slot_index).collect();
    let leaves: Vec<[u8; 32]> = proof
        .slots
        .iter()
        .map(|slot| {
            let owner = Address(slot.owner.0).as_fields();
            slot_leaf_hash(SlotValue::with_owner_fields(slot.value, slot.creation_id, owner))
        })
        .collect();
    let siblings: Vec<[u8; 32]> = proof.siblings.iter().map(|sibling| sibling.0).collect();
    expand_multiproof_paths(&indices, &leaves, &siblings, header.log_slots).is_ok_and(|paths| {
        paths.iter().all(|path| {
            let steps = path.siblings.iter().zip(&path.directions);
            let root = steps.fold(path.leaf, |node, (&sibling, &node_is_right)| {
                if node_is_right { state_node_hash(sibling, node) } else { state_node_hash(node, sibling) }
            });
            root == header.state_root
        })
    })
}

#[test]
fn the_real_coins_are_verified_and_add_up_to_what_the_node_lists() {
    let blocks = verified_blocks();
    let proof = proof(PROOF);
    let verdict = verify_slots(at(&blocks, proof.height), &owner(), &proof);

    assert_eq!(verdict.status, Status::Verified, "{:?}", verdict.reason);
    assert_eq!(verdict.block.map(|block| block.hash), Some(proof.block_hash));
    // The proof is of the newest block, and the checkpoint is where trust starts.
    assert_eq!(
        verdict.not_checked,
        [Caveat::CoinsMayBeWithheld, Caveat::NewerBlocksMayBeWithheld, Caveat::BlockNotFinal, Caveat::TrustsCheckpoint]
    );

    let listed = slots(&result(OWNED));
    let facts = verdict.facts.expect("facts");
    assert_eq!(facts.address, owner().to_bech32());
    assert_eq!(facts.total, listed.iter().map(|slot| slot.value).sum::<u64>());
    let coins: Vec<_> = listed
        .iter()
        .map(|slot| Coin { slot_index: slot.slot_index, creation_id: slot.creation_id, value: slot.value })
        .collect();
    assert_eq!(facts.coins, coins);
}

#[test]
fn a_real_empty_slot_is_in_the_tree_but_is_not_a_coin() {
    let blocks = verified_blocks();
    for answer in [MIXED, EMPTY] {
        let proof = proof(answer);
        assert!(in_the_tree(&header(proof.height), &proof));
        let verdict = verify_slots(at(&blocks, proof.height), &owner(), &proof);
        assert_eq!((verdict.status, verdict.reason), (Status::Rejected, Some(Reason::OwnerMismatch)));
    }
}

/// Every damaged copy of the real proof, by name.
fn damaged(genuine: &SlotProof) -> Vec<(String, SlotProof)> {
    let mut copies = Vec::new();
    let mut copy = |name: String, change: &dyn Fn(&mut SlotProof)| {
        let mut proof = genuine.clone();
        change(&mut proof);
        copies.push((name, proof));
    };
    for i in 0..genuine.slots.len() {
        copy(format!("value of slot {i}"), &|p| p.slots[i].value += 1);
        copy(format!("creation id of slot {i}"), &|p| p.slots[i].creation_id += 1);
        copy(format!("owner of slot {i}"), &|p| p.slots[i].owner.0[0] ^= 1);
        copy(format!("index of slot {i}"), &|p| p.slots[i].slot_index ^= 1);
        copy(format!("slot {i} missing"), &|p| {
            p.slots.remove(i);
        });
        copy(format!("slot {i} twice"), &|p| p.slots.insert(i, p.slots[i]));
    }
    for i in 0..genuine.siblings.len() {
        copy(format!("sibling {i}"), &|p| p.siblings[i].0[31] ^= 1);
    }
    copy("slots out of order".into(), &|p| p.slots.swap(0, 1));
    copy("siblings out of order".into(), &|p| p.siblings.swap(0, 1));
    copy("index outside the tree".into(), &|p| p.slots.last_mut().expect("a slot").slot_index = 1 << p.log_slots);
    copy("sibling missing".into(), &|p| {
        p.siblings.pop();
    });
    copy("extra sibling".into(), &|p| p.siblings.push(Hash32([0; 32])));
    copy("no siblings".into(), &|p| p.siblings.clear());
    copy("another height".into(), &|p| p.height -= 1);
    copy("another block hash".into(), &|p| p.block_hash.0[0] ^= 1);
    copy("another tree depth".into(), &|p| p.log_slots += 1);
    copies
}

#[test]
fn damaged_copies_of_the_real_proof_get_the_answer_of_the_source_code() {
    let blocks = verified_blocks();
    let genuine = proof(PROOF);
    let tip = header(genuine.height);
    // The node's own answer on the untouched proof, so that a refusal below means something.
    assert!(in_the_tree(&tip, &genuine));

    for (name, copy) in damaged(&genuine) {
        let ours = verify_slots(at(&blocks, tip.height), &owner(), &copy);
        assert_eq!(ours.status == Status::Verified, in_the_tree(&tip, &copy), "{name}");
        assert_eq!(ours.status, Status::Rejected, "{name}");
    }

    // The same coins offered as coins of the block before: the names match, the state root does not.
    let parent = header(genuine.height - 1);
    let mut renamed = genuine.clone();
    renamed.height = parent.height;
    renamed.block_hash = Hash32(block_id(&parent));
    assert!(!in_the_tree(&parent, &renamed));
    let ours = verify_slots(at(&blocks, parent.height), &owner(), &renamed);
    assert_eq!(ours.reason, Some(Reason::StateRoot));
}

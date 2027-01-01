//! Coins against a state root. The data is synthetic: the tree is built by the node's own code.

use chain::{verify_slots, Address};
use contracts::{
    BlockRef, Caveat, Check, Coin, Hash32, HeaderFacts, Reason, SlotProof, SlotRecord, Status, Trust, VerifiedBlock,
};
use noid_chain::exact_state_hash::slot_leaf_hash;
use noid_chain::sparse_merkle::{build_multiproof, SparseMerkleCache};
use noid_chain::SlotValue;

const DEPTH: u32 = 24;
const OWNER: Address = Address([7; 32]);
const STRANGER: Address = Address([9; 32]);

fn record(slot_index: u32, value: u64, creation_id: u64, owner: Address) -> SlotRecord {
    SlotRecord { slot_index, value, creation_id, owner: Hash32(owner.0) }
}

/// A block whose state holds `slots` and one coin of somebody else, and the proof of `slots` against it.
fn prove(slots: &[SlotRecord]) -> (VerifiedBlock, SlotProof) {
    let leaf = |slot: &SlotRecord| {
        let owner = Address(slot.owner.0).as_fields();
        slot_leaf_hash(SlotValue::with_owner_fields(slot.value, slot.creation_id, owner))
    };
    let mut leaves: Vec<_> = slots.iter().map(|slot| (slot.slot_index, leaf(slot))).collect();
    leaves.push((1_000_000, leaf(&record(1_000_000, 5, 5, STRANGER))));
    let cache = SparseMerkleCache::from_leaves(DEPTH, &leaves).expect("a tree");
    let indices: Vec<u32> = slots.iter().map(|slot| slot.slot_index).collect();
    let siblings = build_multiproof(&cache, &indices, DEPTH).expect("a proof").siblings;

    let block = block(cache.root(), 18, trust_by_history());
    let proof = SlotProof {
        height: block.header().block.height,
        block_hash: block.header().block.hash,
        log_slots: DEPTH,
        slots: slots.to_vec(),
        siblings: siblings.into_iter().map(Hash32).collect(),
    };
    (block, proof)
}

fn block(state_root: [u8; 32], confirmations: u64, trust: Trust) -> VerifiedBlock {
    let header = HeaderFacts {
        block: BlockRef { height: 500, hash: Hash32([1; 32]), time: 1_798_761_600 },
        state_root: Hash32(state_root),
        tx_root: Hash32([2; 32]),
        log_slots: DEPTH,
        confirmations,
    };
    VerifiedBlock::from_checked_header(header, trust)
}

fn trust_by_history() -> Trust {
    Trust::HistoryStep { height: 500 }
}

fn two_coins() -> (VerifiedBlock, SlotProof) {
    prove(&[record(3, 1_500_000, 11, OWNER), record(70_000, 25, 12, OWNER)])
}

/// The reason of a rejection; a rejected verdict carries no facts.
fn reason(block: &VerifiedBlock, owner: &Address, proof: &SlotProof) -> Reason {
    let verdict = verify_slots(block, owner, proof);
    assert_eq!(verdict.status, Status::Rejected);
    assert_eq!(verdict.facts, None);
    verdict.reason.expect("a reason")
}

fn forged(change: impl FnOnce(&mut SlotProof)) -> Reason {
    let (block, mut proof) = two_coins();
    change(&mut proof);
    reason(&block, &OWNER, &proof)
}

#[test]
fn one_slot_is_proven() {
    let (block, proof) = prove(&[record(3, 1_500_000, 11, OWNER)]);
    let verdict = verify_slots(&block, &OWNER, &proof);

    assert_eq!(verdict.status, Status::Verified);
    assert_eq!(verdict.block, Some(block.header().block));
    assert_eq!(verdict.checked, [Check::StateRoot, Check::Ownership]);
    assert_eq!(verdict.not_checked, [Caveat::CoinsMayBeWithheld, Caveat::NewerBlocksMayBeWithheld]);
    let facts = verdict.facts.expect("facts");
    assert_eq!(facts.address, OWNER.to_bech32());
    assert_eq!(facts.total, 1_500_000);
    assert_eq!(facts.coins, [Coin { slot_index: 3, creation_id: 11, value: 1_500_000 }]);
}

#[test]
fn a_full_batch_of_128_slots_is_proven_and_summed() {
    let slots: Vec<_> =
        (0..128).map(|i| record(i * 1000 + i % 3, u64::from(i) + 1, u64::from(i) + 100, OWNER)).collect();
    let (block, proof) = prove(&slots);
    let facts = verify_slots(&block, &OWNER, &proof).facts.expect("facts");
    assert_eq!(facts.coins.len(), 128);
    assert_eq!(facts.total, 128 * 129 / 2);
}

#[test]
fn a_shallow_block_and_a_checkpoint_add_their_caveats() {
    let (deep, proof) = two_coins();
    let trust = Trust::Checkpoint { publisher: "test".into(), published_at: 1, height: 400 };
    let shallow = block(deep.header().state_root.0, 17, trust);
    assert_eq!(
        verify_slots(&shallow, &OWNER, &proof).not_checked,
        [Caveat::CoinsMayBeWithheld, Caveat::NewerBlocksMayBeWithheld, Caveat::BlockNotFinal, Caveat::TrustsCheckpoint]
    );
}

#[test]
fn a_changed_coin_or_tree_gives_another_root() {
    assert_eq!(forged(|p| p.slots[0].value += 1), Reason::StateRoot);
    assert_eq!(forged(|p| p.slots[1].creation_id += 1), Reason::StateRoot);
    assert_eq!(forged(|p| p.slots[0].slot_index += 1), Reason::StateRoot);
    assert_eq!(forged(|p| p.siblings[0].0[0] ^= 1), Reason::StateRoot);

    let (_, proof) = two_coins();
    assert_eq!(reason(&block([4; 32], 18, trust_by_history()), &OWNER, &proof), Reason::StateRoot);
}

#[test]
fn only_live_coins_of_the_owner_count() {
    let (block, proof) = two_coins();
    assert_eq!(reason(&block, &STRANGER, &proof), Reason::OwnerMismatch);
    assert_eq!(forged(|p| p.slots[1].owner = Hash32(STRANGER.0)), Reason::OwnerMismatch);
    assert_eq!(forged(|p| p.slots[1] = record(70_000, 0, 0, Address([0; 32]))), Reason::OwnerMismatch);

    // The all-zero address does not own the empty slots.
    let zero = Address([0; 32]);
    let (block, proof) = prove(&[record(3, 0, 0, zero)]);
    assert_eq!(reason(&block, &zero, &proof), Reason::OwnerMismatch);
}

#[test]
fn indices_must_ascend_and_fit_the_slot_space() {
    assert_eq!(forged(|p| p.slots.swap(0, 1)), Reason::SlotIndices);
    assert_eq!(forged(|p| p.slots[1].slot_index = p.slots[0].slot_index), Reason::SlotIndices);
    assert_eq!(forged(|p| p.slots[1].slot_index = 1 << DEPTH), Reason::SlotIndices);
}

#[test]
fn a_proof_of_another_block_is_refused() {
    assert_eq!(forged(|p| p.height += 1), Reason::BlockMismatch);
    assert_eq!(forged(|p| p.block_hash.0[0] ^= 1), Reason::BlockMismatch);
    assert_eq!(forged(|p| p.log_slots += 1), Reason::BlockMismatch);
}

#[test]
fn a_missing_or_extra_part_is_refused() {
    assert_eq!(forged(|p| p.siblings.truncate(p.siblings.len() - 1)), Reason::Malformed);
    assert_eq!(forged(|p| p.siblings.push(Hash32([0; 32]))), Reason::Malformed);
    assert_eq!(forged(|p| p.slots.clear()), Reason::Malformed);
    assert_eq!(forged(|p| p.slots = vec![p.slots[0]; 129]), Reason::TooLarge);
}

#[test]
fn no_coins_is_a_claim_and_not_a_forgery() {
    let (block, mut proof) = prove(&[record(3, 5, 11, OWNER)]);
    proof.slots.clear();
    proof.siblings.clear();
    let verdict = verify_slots(&block, &OWNER, &proof);
    assert_eq!((verdict.status, verdict.reason), (Status::WellFormed, Some(Reason::NoCoinsNamed)));
    assert_eq!(verdict.facts.map(|facts| facts.total), Some(0));
    assert!(verdict.checked.is_empty() && verdict.block.is_none());
    assert!(verdict.not_checked.contains(&Caveat::CoinsMayBeWithheld));

    proof.height += 1;
    assert_eq!(reason(&block, &OWNER, &proof), Reason::BlockMismatch);
}

#[test]
fn a_sum_above_64_bits_is_refused_even_when_the_root_matches() {
    let (block, proof) = prove(&[record(3, u64::MAX, 11, OWNER), record(4, 1, 12, OWNER)]);
    assert_eq!(reason(&block, &OWNER, &proof), Reason::Malformed);
}

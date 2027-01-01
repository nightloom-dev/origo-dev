//! The header chain against a signed checkpoint. The data is synthetic: the headers are made here and mined by the
//! node's own `search_pow` at its easiest target. The test key is not trusted by any build.

use std::sync::OnceLock;

use chain::{checkpoint, verify_header_chain, CONTEXT_HEADERS, HEADER_BYTES};
use contracts::{Caveat, Check, Checkpoint, CheckpointEntry, Hash32, Reason, Status, Trust};
use ed25519_dalek::{Signer, SigningKey};
use noid_chain::consensus::difficulty::next_target;
use noid_chain::consensus::header::asert_anchor_height;
use noid_chain::consensus::params::{
    block_time_at_height, GENESIS_TARGET, MAINNET_V2_1_ACTIVATION_HEIGHT, MAINNET_V2_ACTIVATION_HEIGHT,
};
use noid_chain::consensus::pow::search_pow;
use noid_chain::consensus::{expected_child_log_slots, finalized_expansion_window};
use noid_chain::{block_id, BlockHeader};
use noid_poseidon2b::primitives::Address;

/// Position of the checkpoint block: exactly as much context as the rules need.
const ANCHOR: usize = CONTEXT_HEADERS as usize - 1;
const LOG_SLOTS: u32 = 24;

fn key() -> SigningKey {
    SigningKey::from_bytes(&[1; 32])
}

fn signed(entries: &[(u64, [u8; 32])]) -> Checkpoint {
    let mut checkpoint = Checkpoint {
        publisher: "test".into(),
        published_at: 1_798_761_600,
        entries: entries.iter().map(|&(height, hash)| CheckpointEntry { height, hash: Hash32(hash) }).collect(),
        signature: String::new(),
    };
    let message = checkpoint::signed_bytes(&checkpoint).expect("a well formed checkpoint");
    checkpoint.signature = hex::encode(key().sign(&message).to_bytes());
    checkpoint
}

fn entry(header: &BlockHeader) -> (u64, [u8; 32]) {
    (header.height, block_id(header))
}

fn header(height: u64, prev_block_hash: [u8; 32], timestamp: u64) -> BlockHeader {
    BlockHeader {
        prev_block_hash,
        state_root: [2; 32],
        tx_root: [3; 32],
        timestamp,
        height,
        miner_address: Address([4; 32]),
        nonce: 0,
        difficulty_target: GENESIS_TARGET,
        log_slots: LOG_SLOTS,
        active_slot_count: 0,
        alloc_counter: 0,
    }
}

/// Proof of work of the synthetic headers, found once by `search_pow`: an unoptimised build needs minutes per block.
const NONCES: &[u128] = &[
    1387243, 446526, 406156, 86027, 452055, 1364168, 983798, 1518190, 7887, 439466, 75768, 594590, 661508, 206719,
    404457, 89903, 343944, 342422, 133140, 282582, 69011, 119413, 1023562,
];

fn mine(header: &mut BlockHeader) {
    let stored = NONCES.iter().copied().find(|&nonce| search_pow(header, nonce, 1).is_some());
    header.nonce = stored.unwrap_or_else(|| {
        let nonce = search_pow(header, 0, 1 << 30).expect("an easy target");
        eprintln!("add {nonce} to NONCES");
        nonce
    });
}

/// The header the rules expect after `chain`, before its proof of work.
fn child(chain: &[BlockHeader]) -> BlockHeader {
    let parent = chain.last().expect("a parent");
    child_at(chain, parent.timestamp + block_time_at_height(parent.height + 1))
}

/// The same header with a timestamp of the caller's choice.
fn child_at(chain: &[BlockHeader], timestamp: u64) -> BlockHeader {
    let parent = chain.last().expect("a parent");
    let at = |height: u64| &chain[(height - chain[0].height) as usize];
    let height = parent.height + 1;
    let mut next = header(height, block_id(parent), timestamp);
    let anchor = at(asert_anchor_height(parent.height));
    next.difficulty_target = next_target(
        anchor.height,
        anchor.timestamp,
        &anchor.difficulty_target,
        height,
        parent.timestamp,
        next.timestamp,
    );
    let counts: Vec<u64> = finalized_expansion_window(parent.height)
        .map(|(start, end)| (start..=end).map(|height| at(height).active_slot_count).collect())
        .unwrap_or_default();
    next.log_slots = expected_child_log_slots(parent.height, parent.log_slots, &counts);
    next
}

/// `below` hash-linked headers up to `anchor_height`, then `above` mined ones. `shape` edits the unmined part.
fn build(anchor_height: u64, below: usize, above: usize, shape: impl Fn(&mut [BlockHeader])) -> Vec<BlockHeader> {
    let first = anchor_height + 1 - below as u64;
    let mut time = 1_798_000_000;
    let mut chain: Vec<BlockHeader> = (first..=anchor_height)
        .map(|height| {
            time += block_time_at_height(height);
            header(height, [0; 32], time)
        })
        .collect();
    shape(&mut chain);
    for index in 1..chain.len() {
        chain[index].prev_block_hash = block_id(&chain[index - 1]);
    }
    for _ in 0..above {
        let mut next = child(&chain);
        mine(&mut next);
        chain.push(next);
    }
    chain
}

/// A height well inside the current rules whose context crosses several difficulty epochs.
fn usual_height() -> u64 {
    MAINNET_V2_ACTIVATION_HEIGHT + 1_000
}

/// The epoch anchor of the checkpoint block is twice as hard as its neighbours, so only the real anchor gives the
/// targets above; 10 of the 18 counted headers are full, so only the real window makes the slot space grow.
fn usual() -> &'static [BlockHeader] {
    static CHAIN: OnceLock<Vec<BlockHeader>> = OnceLock::new();
    CHAIN.get_or_init(|| {
        let height = usual_height();
        let chain = build(height, ANCHOR + 1, 8, |context| {
            let anchor = (asert_anchor_height(height) - context[0].height) as usize;
            context[anchor].difficulty_target[29] = 0x20;
            for full in &mut context[..10] {
                full.active_slot_count = 3 << (LOG_SLOTS - 2);
            }
        });
        assert_eq!(chain[ANCHOR + 1].log_slots, LOG_SLOTS + 1);
        assert_ne!(chain[ANCHOR + 1].difficulty_target, GENESIS_TARGET);
        chain
    })
}

fn raw(chain: &[BlockHeader]) -> Vec<u8> {
    chain.iter().flat_map(|header| header.to_bytes()).collect()
}

fn run(checkpoint: &Checkpoint, bytes: &[u8]) -> (Status, Option<Reason>, usize) {
    let (verdict, blocks) = verify_header_chain(checkpoint, &[key().verifying_key().to_bytes()], bytes);
    assert_eq!(verdict.facts, verdict.block);
    (verdict.status, verdict.reason, blocks.len())
}

fn reason(checkpoint: &Checkpoint, bytes: &[u8]) -> Reason {
    let (status, reason, blocks) = run(checkpoint, bytes);
    assert_eq!((status, blocks), (Status::Rejected, 0));
    reason.expect("a reason")
}

/// The usual chain with one header changed, checked against the usual checkpoint.
fn changed(index: usize, mine_again: bool, change: impl FnOnce(&mut BlockHeader)) -> Reason {
    let mut chain = usual().to_vec();
    let checkpoint = signed(&[entry(&chain[ANCHOR])]);
    change(&mut chain[index]);
    if mine_again {
        mine(&mut chain[index]);
    }
    reason(&checkpoint, &raw(&chain))
}

#[test]
fn a_correct_chain_is_verified_with_every_block() {
    let chain = usual();
    let checkpoint = signed(&[entry(&chain[ANCHOR])]);
    let keys = [key().verifying_key().to_bytes()];
    let (verdict, blocks) = verify_header_chain(&checkpoint, &keys, &raw(chain));

    let tip = chain.last().expect("a tip");
    assert_eq!(verdict.status, Status::Verified);
    assert_eq!(verdict.block.map(|block| (block.height, block.hash.0, block.time)), {
        Some((tip.height, block_id(tip), tip.timestamp))
    });
    assert_eq!(verdict.checked, [Check::CheckpointSignature, Check::HeaderLinks, Check::HeaderRules]);
    assert_eq!(
        verdict.not_checked,
        [Caveat::NewerBlocksMayBeWithheld, Caveat::TrustsCheckpoint, Caveat::BlockNotFinal]
    );

    assert_eq!(blocks.len(), chain.len());
    for (index, (block, header)) in blocks.iter().zip(chain).enumerate() {
        let facts = block.header();
        assert_eq!((facts.block.height, facts.block.hash.0), entry(header));
        assert_eq!((facts.state_root.0, facts.tx_root.0), (header.state_root, header.tx_root));
        assert_eq!(facts.log_slots, header.log_slots);
        assert_eq!(facts.confirmations, (chain.len() - 1 - index) as u64);
        let trust = Trust::Checkpoint { publisher: "test".into(), published_at: 1_798_761_600, height: usual_height() };
        assert_eq!(*block.trust(), trust);
    }
}

#[test]
fn a_range_that_ends_at_the_checkpoint_needs_only_links() {
    let chain = &usual()[ANCHOR - 2..=ANCHOR];
    let checkpoint = signed(&[entry(&chain[2])]);
    let (verdict, blocks) = verify_header_chain(&checkpoint, &[key().verifying_key().to_bytes()], &raw(chain));

    assert_eq!(verdict.status, Status::Verified);
    assert_eq!(verdict.checked, [Check::CheckpointSignature, Check::HeaderLinks]);
    assert_eq!(verdict.not_checked, [Caveat::NewerBlocksMayBeWithheld, Caveat::TrustsCheckpoint]);
    assert_eq!(blocks.len(), 3);
}

#[test]
fn rules_apply_above_the_highest_entry_in_the_range() {
    let chain = usual();
    let checkpoint = signed(&[
        (chain[0].height - 100, [9; 32]),
        entry(&chain[3]),
        entry(&chain[ANCHOR]),
        (usual_height() + 1_000, [9; 32]),
    ]);
    assert_eq!(run(&checkpoint, &raw(chain)), (Status::Verified, None, chain.len()));

    // A lower entry of the range has to match as well.
    let other = signed(&[(chain[3].height, [9; 32]), entry(&chain[ANCHOR])]);
    assert_eq!(reason(&other, &raw(chain)), Reason::CheckpointMismatch);
}

#[test]
fn the_rules_of_both_upgrades_come_from_the_node() {
    let upgrades = [MAINNET_V2_ACTIVATION_HEIGHT, MAINNET_V2_1_ACTIVATION_HEIGHT.expect("a scheduled upgrade")];
    for upgrade in upgrades {
        let chain = build(upgrade - 3, ANCHOR + 1, 5, |_| {});
        let checkpoint = signed(&[entry(&chain[ANCHOR])]);
        assert_eq!(run(&checkpoint, &raw(&chain)), (Status::Verified, None, chain.len()), "{upgrade}");
    }
}

#[test]
fn each_broken_rule_has_its_own_code() {
    let above = ANCHOR + 3;
    assert_eq!(changed(above, false, |h| h.prev_block_hash[0] ^= 1), Reason::BrokenChain);
    assert_eq!(changed(above, false, |h| h.height += 1), Reason::BrokenChain);
    assert_eq!(changed(3, false, |h| h.state_root[0] ^= 1), Reason::BrokenChain);
    assert_eq!(changed(above, false, |h| h.difficulty_target[0] ^= 1), Reason::DifficultyTarget);
    assert_eq!(changed(above, false, |h| h.timestamp = 0), Reason::HeaderTime);
    assert_eq!(changed(above, true, |h| h.log_slots += 1), Reason::SlotSpace);
    // A slot space that had to grow and did not.
    assert_eq!(changed(ANCHOR + 1, true, |h| h.log_slots = LOG_SLOTS), Reason::SlotSpace);

    // Nothing follows the last header, so only its work speaks for its contents.
    assert_eq!(changed(usual().len() - 1, false, |h| h.state_root[0] ^= 1), Reason::ProofOfWork);
    // A nonce that does not meet the target.
    let mut unmined = usual()[above].nonce;
    assert_eq!(
        changed(above, false, |h| {
            while search_pow(h, unmined, 1).is_some() {
                unmined += 1;
            }
            h.nonce = unmined;
        }),
        Reason::ProofOfWork
    );
}

#[test]
fn a_time_has_to_be_later_than_the_median_of_the_last_eleven_blocks() {
    let mut chain = usual().to_vec();
    let checkpoint = signed(&[entry(&chain[ANCHOR])]);
    // Times only rise along this chain, so the median of the last eleven is the sixth newest.
    let median = chain[chain.len() - 6].timestamp;
    assert!(median + 1 < chain.last().expect("a parent").timestamp);

    // Earlier than the parent is fine as long as it is later than the median.
    let mut next = child_at(&chain, median + 1);
    mine(&mut next);
    chain.push(next);
    assert_eq!(run(&checkpoint, &raw(&chain)), (Status::Verified, None, chain.len()));

    chain.pop();
    chain.push(child_at(&chain, median));
    assert_eq!(reason(&checkpoint, &raw(&chain)), Reason::HeaderTime);
}

#[test]
fn a_range_without_the_named_block_does_not_match() {
    let chain = usual();
    let other = signed(&[(usual_height(), [9; 32])]);
    assert_eq!(reason(&other, &raw(chain)), Reason::CheckpointMismatch);

    let checkpoint = signed(&[entry(&chain[ANCHOR])]);
    assert_eq!(reason(&checkpoint, &raw(&chain[..ANCHOR])), Reason::CheckpointMismatch);
    assert_eq!(reason(&checkpoint, &raw(&chain[ANCHOR + 1..])), Reason::CheckpointMismatch);
}

#[test]
fn a_truncated_or_short_range_is_malformed() {
    let chain = usual();
    let checkpoint = signed(&[entry(&chain[ANCHOR])]);
    let bytes = raw(chain);
    assert_eq!(reason(&checkpoint, &bytes[..bytes.len() - 1]), Reason::Malformed);
    assert_eq!(reason(&checkpoint, &[]), Reason::Malformed);
    // One header short of the context, with blocks above the checkpoint.
    assert_eq!(reason(&checkpoint, &bytes[HEADER_BYTES..]), Reason::Malformed);
}

#[test]
fn near_the_first_block_the_context_is_the_whole_chain() {
    let chain = build(5, 6, 2, |_| {});
    let checkpoint = signed(&[entry(&chain[5])]);
    assert_eq!(run(&checkpoint, &raw(&chain)), (Status::Verified, None, 8));
    assert_eq!(reason(&checkpoint, &raw(&chain[1..])), Reason::Malformed);
}

#[test]
fn an_untrusted_checkpoint_gives_no_blocks() {
    let chain = usual();
    let mut checkpoint = signed(&[entry(&chain[ANCHOR])]);
    checkpoint.published_at += 1;
    assert_eq!(reason(&checkpoint, &raw(chain)), Reason::CheckpointSignature);
}

#[test]
fn random_bytes_give_a_verdict() {
    let mut state = 0x9e37_79b9_7f4a_7c15u64;
    let mut random = move || {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        state
    };
    let chain = usual();
    let checkpoint = signed(&[entry(&chain[ANCHOR])]);
    let valid = raw(chain);

    for round in 0..600 {
        let mut bytes = valid.clone();
        match round % 3 {
            // Noise of any length.
            0 => bytes = (0..random() % 2_000).map(|_| random() as u8).collect(),
            // A few bytes of a correct chain overwritten.
            1 => {
                for _ in 0..=random() % 4 {
                    let at = random() as usize % bytes.len();
                    bytes[at] = random() as u8;
                }
            }
            // Extreme numbers in a header above the checkpoint that still links to its parent.
            _ => {
                let mut wild = chain[ANCHOR].to_bytes();
                wild[32..].iter_mut().for_each(|byte| *byte = if random() % 4 == 0 { random() as u8 } else { 0xff });
                wild[..32].copy_from_slice(&block_id(&chain[ANCHOR]));
                wild[104..112].copy_from_slice(&(usual_height() + 1).to_le_bytes());
                bytes.truncate((ANCHOR + 1) * HEADER_BYTES);
                bytes.extend_from_slice(&wild);
            }
        }
        let (status, reason, _) = run(&checkpoint, &bytes);
        assert_eq!(status == Status::Verified, reason.is_none());
    }
}

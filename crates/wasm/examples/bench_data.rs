//! Writes the synthetic input of the browser benchmark: data of the shape of the network, none of it real.

use std::sync::atomic::{AtomicBool, Ordering};
use std::{env, fs, path::PathBuf, thread};

use chain::{Address, CONTEXT_HEADERS, checkpoint};
use contracts::{Checkpoint, CheckpointEntry, Hash32, SlotProof, SlotRecord};
use ed25519_dalek::{Signer, SigningKey};
use noid_chain::consensus::params::{GENESIS_TARGET, MAINNET_V2_1_ACTIVATION_HEIGHT, block_time_at_height};
use noid_chain::consensus::pow::search_pow;
use noid_chain::exact_state_hash::slot_leaf_hash;
use noid_chain::sparse_merkle::{SparseMerkleCache, build_multiproof};
use noid_chain::{BlockHeader, SlotValue, block_id};

/// About one day of blocks.
const HEADERS: u64 = 2_880;
/// Headers with a proof of work. Each costs the same to check and most of a second to mine, so a sample is enough.
const MINED: u64 = 256;
const LOG_SLOTS: u32 = 24;
/// The proof holds 128 coins, 16 in each of 8 segments of 65 536 slots.
const SEGMENTS: u32 = 8;
const COINS_PER_SEGMENT: u32 = 16;

fn main() {
    let out = PathBuf::from(env::args().nth(1).expect("the output directory"));
    fs::create_dir_all(&out).expect("the output directory");
    let (proof, state_root) = coins();

    // The checkpoint names the newest header: every header is proven by hash links alone.
    let links = headers(HEADERS, state_root, false);
    write(&out, "links", &links, links.len() - 1);
    // The checkpoint names the last header of the context: every header above it passes every rule.
    let context = CONTEXT_HEADERS as usize;
    let rules = headers(CONTEXT_HEADERS + MINED, state_root, true);
    write(&out, "rules", &rules, context - 1);

    let tip = links.last().expect("a tip");
    let proof = SlotProof { height: tip.height, block_hash: Hash32(block_id(tip)), ..proof };
    fs::write(out.join("proof.json"), serde_json::to_vec(&proof).expect("json")).expect("proof.json");
}

/// A proof of 128 coins of the all-7 address and the state root it leads to. The block is filled in by the caller.
fn coins() -> (SlotProof, [u8; 32]) {
    let owner = Address([7; 32]);
    let slots: Vec<SlotRecord> = (0..SEGMENTS * COINS_PER_SEGMENT)
        .map(|n| {
            let (segment, coin) = (n / COINS_PER_SEGMENT, n % COINS_PER_SEGMENT);
            SlotRecord {
                slot_index: segment * (1 << 21) + coin * 4_001,
                value: 1_000_000,
                creation_id: u64::from(n) + 1,
                owner: Hash32(owner.0),
            }
        })
        .collect();
    let leaves: Vec<_> = slots
        .iter()
        .map(|slot| {
            let value = SlotValue::with_owner_fields(slot.value, slot.creation_id, owner.as_fields());
            (slot.slot_index, slot_leaf_hash(value))
        })
        .collect();
    let tree = SparseMerkleCache::from_leaves(LOG_SLOTS, &leaves).expect("a tree");
    let indices: Vec<u32> = slots.iter().map(|slot| slot.slot_index).collect();
    let siblings = build_multiproof(&tree, &indices, LOG_SLOTS).expect("a proof").siblings;
    let proof = SlotProof {
        height: 0,
        block_hash: Hash32([0; 32]),
        log_slots: LOG_SLOTS,
        slots,
        siblings: siblings.into_iter().map(Hash32).collect(),
    };
    (proof, tree.root())
}

/// Linked headers with blocks exactly on schedule, so the difficulty stays at its easiest. With `mined`, the headers
/// after the context carry a real proof of work.
fn headers(count: u64, state_root: [u8; 32], mined: bool) -> Vec<BlockHeader> {
    let first = MAINNET_V2_1_ACTIVATION_HEIGHT.expect("a scheduled upgrade") + 1_000;
    let mut chain: Vec<BlockHeader> = Vec::new();
    let mut time = 1_798_000_000;
    for index in 0..count {
        let height = first + index;
        time += block_time_at_height(height);
        let mut header = BlockHeader {
            prev_block_hash: chain.last().map_or([0; 32], block_id),
            state_root,
            tx_root: [3; 32],
            timestamp: time,
            height,
            miner_address: Address([4; 32]),
            nonce: 0,
            difficulty_target: GENESIS_TARGET,
            log_slots: LOG_SLOTS,
            active_slot_count: 0,
            alloc_counter: 0,
        };
        if mined && index >= CONTEXT_HEADERS {
            header.nonce = mine(&header);
        }
        chain.push(header);
    }
    chain
}

/// The node's own search, on all cores.
fn mine(header: &BlockHeader) -> u128 {
    const BATCH: u128 = 4_096;
    let threads = thread::available_parallelism().map_or(1, usize::from) as u128;
    let found = AtomicBool::new(false);
    thread::scope(|scope| {
        let workers: Vec<_> = (0..threads)
            .map(|worker| {
                let found = &found;
                scope.spawn(move || {
                    let mut start = worker * BATCH;
                    while !found.load(Ordering::Relaxed) {
                        if let Some(nonce) = search_pow(header, start, BATCH) {
                            found.store(true, Ordering::Relaxed);
                            return Some(nonce);
                        }
                        start += threads * BATCH;
                    }
                    None
                })
            })
            .collect();
        workers.into_iter().filter_map(|worker| worker.join().expect("a miner")).min().expect("a nonce")
    })
}

/// `<name>.headers` and `<name>.checkpoint.json`, signed with a test key that no build of the site trusts.
fn write(out: &std::path::Path, name: &str, chain: &[BlockHeader], named: usize) {
    let mut file = Checkpoint {
        publisher: "benchmark".into(),
        published_at: 1_798_761_600,
        entries: vec![CheckpointEntry { height: chain[named].height, hash: Hash32(block_id(&chain[named])) }],
        signature: String::new(),
    };
    let message = checkpoint::signed_bytes(&file).expect("a well formed checkpoint");
    file.signature = hex::encode(SigningKey::from_bytes(&[1; 32]).sign(&message).to_bytes());
    let raw: Vec<u8> = chain.iter().flat_map(|header| header.to_bytes()).collect();
    fs::write(out.join(format!("{name}.headers")), raw).expect("headers");
    let json = serde_json::to_vec(&file).expect("json");
    fs::write(out.join(format!("{name}.checkpoint.json")), json).expect("checkpoint");
}

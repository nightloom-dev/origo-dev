//! The header chain on real data: 2916 headers in a row recorded from a mainnet node, the ones the relay tests use.
//! Only the checkpoint is ours: it names a real block of the record and is signed with a test key.
//!
//! Damaged copies get their expected answer from the node's own `validate_header_timeless`, applied to the same bytes.

mod signing;

use chain::{CONTEXT_HEADERS, HEADER_BYTES, verify_header_chain};
use contracts::Status;
use noid_chain::consensus::finalized_expansion_window;
use noid_chain::consensus::header::{asert_anchor_height, validate_header_timeless};
use noid_chain::consensus::params::MEDIAN_TIME_BLOCKS;
use noid_chain::{BlockHeader, block_id};
use signing::{signed, trusted_keys};

const RECORDED: &[u8] = include_bytes!("../../relay/fixtures/headers.bin");
const CHAIN_INFO: &str = include_str!("../../relay/fixtures/chain-info.json");

/// Position of the checkpoint block: exactly as much context as the rules need.
const ANCHOR: usize = CONTEXT_HEADERS as usize - 1;

/// Length of the short copies. Their last header has no child, so only its own rules can refuse a change to it.
const SHORT: usize = ANCHOR + 25;

type Change = fn(&mut BlockHeader);

fn header(bytes: &[u8], index: usize) -> BlockHeader {
    BlockHeader::from_bytes(&bytes[index * HEADER_BYTES..][..HEADER_BYTES]).expect("a header")
}

fn anchor() -> (u64, [u8; 32]) {
    let block = header(RECORDED, ANCHOR);
    (block.height, block_id(&block))
}

fn ours(bytes: &[u8]) -> bool {
    let (verdict, _) = verify_header_chain(&signed(&[anchor()]), &trusted_keys(), bytes);
    verdict.status == Status::Verified
}

/// The answer of the source rules: hash links up to the checkpoint block, every rule of the node above it.
fn source(bytes: &[u8]) -> bool {
    if !bytes.len().is_multiple_of(HEADER_BYTES) {
        return false;
    }
    let headers: Vec<_> = (0..bytes.len() / HEADER_BYTES).map(|index| header(bytes, index)).collect();
    let (height, hash) = anchor();
    let Some(first) = headers.first().map(|header| header.height) else {
        return false;
    };
    let Some(named) = height.checked_sub(first).map(|index| index as usize) else {
        return false;
    };
    if headers.get(named).is_none_or(|header| block_id(header) != hash) {
        return false;
    }
    let linked = headers[..=named].windows(2).all(|pair| {
        pair[1].prev_block_hash == block_id(&pair[0]) && pair[0].height.checked_add(1) == Some(pair[1].height)
    });
    // Without the full context the node's rules cannot be applied above the checkpoint block.
    if !linked || (named + 1 < headers.len() && named < ANCHOR) {
        return false;
    }
    (named + 1..headers.len()).all(|index| {
        let parent = &headers[index - 1];
        let at = |height: u64| &headers[(height - first) as usize];
        let times: Vec<u64> =
            headers[index.saturating_sub(MEDIAN_TIME_BLOCKS)..index].iter().map(|h| h.timestamp).collect();
        let counts: Vec<u64> = finalized_expansion_window(parent.height)
            .map(|(start, end)| (start..=end).map(|height| at(height).active_slot_count).collect())
            .unwrap_or_default();
        let epoch = at(asert_anchor_height(parent.height));
        validate_header_timeless(
            &headers[index],
            parent,
            &times,
            &counts,
            epoch.height,
            epoch.timestamp,
            &epoch.difficulty_target,
        )
        .is_ok()
    })
}

/// A copy of the first `length` recorded headers with one of them changed.
fn changed(length: usize, index: usize, change: impl FnOnce(&mut BlockHeader)) -> Vec<u8> {
    let mut bytes = RECORDED[..length * HEADER_BYTES].to_vec();
    let mut damaged = header(&bytes, index);
    change(&mut damaged);
    bytes[index * HEADER_BYTES..][..HEADER_BYTES].copy_from_slice(&damaged.to_bytes());
    bytes
}

fn swapped(length: usize, index: usize) -> Vec<u8> {
    let mut bytes = RECORDED[..length * HEADER_BYTES].to_vec();
    bytes[index * HEADER_BYTES..][..2 * HEADER_BYTES].rotate_left(HEADER_BYTES);
    bytes
}

#[test]
fn the_real_mainnet_headers_are_verified_up_to_the_best_block_of_the_node() {
    let info: serde_json::Value = serde_json::from_str(CHAIN_INFO).expect("the answer of the node");
    let (verdict, blocks) = verify_header_chain(&signed(&[anchor()]), &trusted_keys(), RECORDED);

    assert_eq!(verdict.status, Status::Verified, "{:?}", verdict.reason);
    let tip = verdict.block.expect("a tip");
    assert_eq!(Some(tip.height), info["result"]["height"].as_u64());
    assert_eq!(Some(hex::encode(tip.hash.0).as_str()), info["result"]["best_hash"].as_str());
    assert_eq!(blocks.len() - (ANCHOR + 1), 2880, "headers under every rule of the network");
}

#[test]
fn damaged_copies_of_the_real_mainnet_headers_get_the_answer_of_the_source_rules() {
    let all = RECORDED.len() / HEADER_BYTES;
    let mut copies: Vec<(String, Vec<u8>)> = Vec::new();
    let places = [
        ("in the context", SHORT, ANCHOR / 2),
        ("at the checkpoint", SHORT, ANCHOR),
        ("just above it", SHORT, ANCHOR + 1),
        ("at the tip", SHORT, SHORT - 1),
        ("inside the whole record", all, all / 2),
    ];
    for (place, length, index) in places {
        let changes: [(&str, Change); 6] = [
            ("parent link", |h| h.prev_block_hash[0] ^= 1),
            ("time a second later", |h| h.timestamp += 1),
            ("time an hour earlier", |h| h.timestamp -= 3_600),
            ("difficulty target", |h| h.difficulty_target[0] ^= 1),
            ("nonce", |h| h.nonce ^= 1),
            ("active slot count", |h| h.active_slot_count += 1),
        ];
        for (name, change) in changes {
            copies.push((format!("{name} {place}"), changed(length, index, change)));
        }
        // The tip has nothing after it to change places with.
        copies.push((format!("order {place}"), swapped(length, index.min(length - 2))));
    }
    let short = &RECORDED[..SHORT * HEADER_BYTES];
    copies.extend([
        ("cut inside a header".into(), short[..short.len() - 1].to_vec()),
        ("cut after a whole header".into(), short[..short.len() - HEADER_BYTES].to_vec()),
        ("cut at the checkpoint".into(), short[..(ANCHOR + 1) * HEADER_BYTES].to_vec()),
        ("cut below the checkpoint".into(), short[..ANCHOR * HEADER_BYTES].to_vec()),
        ("first header missing".into(), short[HEADER_BYTES..].to_vec()),
        ("empty".into(), Vec::new()),
    ]);

    let mut accepted = Vec::new();
    for (name, bytes) in &copies {
        let answer = ours(bytes);
        assert_eq!(answer, source(bytes), "{name}");
        if answer {
            accepted.push(name.as_str());
        }
    }
    // A range that ends earlier is still a correct chain, so both answers occur.
    assert_eq!(accepted, ["cut after a whole header", "cut at the checkpoint"]);
}

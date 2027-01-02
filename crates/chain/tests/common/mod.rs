//! What the header tests share: a checkpoint signed with a test key, which no build trusts, and one lookup.

use contracts::{Checkpoint, CheckpointEntry, Hash32};
use ed25519_dalek::{Signer, SigningKey};
use noid_chain::BlockHeader;
use noid_chain::consensus::finalized_expansion_window;

pub fn trusted_keys() -> [[u8; 32]; 1] {
    [key().verifying_key().to_bytes()]
}

fn key() -> SigningKey {
    SigningKey::from_bytes(&[1; 32])
}

pub fn signed(entries: &[(u64, [u8; 32])]) -> Checkpoint {
    let mut checkpoint = Checkpoint {
        publisher: "test".into(),
        published_at: 1_798_761_600,
        entries: entries.iter().map(|&(height, hash)| CheckpointEntry { height, hash: Hash32(hash) }).collect(),
        signature: String::new(),
    };
    let message = chain::checkpoint::signed_bytes(&checkpoint).expect("a well formed checkpoint");
    checkpoint.signature = hex::encode(key().sign(&message).to_bytes());
    checkpoint
}

/// The active slot counts that decide the slot space of the child of `parent_height`.
pub fn window_counts<'a>(parent_height: u64, at: impl Fn(u64) -> &'a BlockHeader) -> Vec<u64> {
    finalized_expansion_window(parent_height)
        .map(|(start, end)| (start..=end).map(|height| at(height).active_slot_count).collect())
        .unwrap_or_default()
}

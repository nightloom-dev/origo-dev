//! A checkpoint signed with a test key, which no build trusts.

use contracts::{Checkpoint, CheckpointEntry, Hash32};
use ed25519_dalek::{Signer, SigningKey};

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

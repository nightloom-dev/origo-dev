//! The signed checkpoint: the rules of the file, the bytes under the signature and the signature itself.

use contracts::{Checkpoint, Reason};
use ed25519_dalek::{Signature, VerifyingKey};

const DOMAIN: &[u8] = b"origo-checkpoint-v1\0";
const MAX_ENTRIES: usize = 4096;
const MAX_PUBLISHER_BYTES: usize = 64;

/// The bytes the publisher signs. The `signature` field is not read.
///
/// Fails with `Malformed` if the publisher or the list of blocks breaks the rules of the file.
pub fn signed_bytes(checkpoint: &Checkpoint) -> Result<Vec<u8>, Reason> {
    let publisher = checkpoint.publisher.as_bytes();
    let entries = &checkpoint.entries;
    let printable = publisher.iter().all(|byte| (b' '..=b'~').contains(byte));
    if !(1..=MAX_PUBLISHER_BYTES).contains(&publisher.len())
        || !printable
        || !(1..=MAX_ENTRIES).contains(&entries.len())
        || !entries.windows(2).all(|pair| pair[0].height < pair[1].height)
    {
        return Err(Reason::Malformed);
    }

    let mut bytes = DOMAIN.to_vec();
    bytes.push(publisher.len() as u8);
    bytes.extend_from_slice(publisher);
    bytes.extend_from_slice(&checkpoint.published_at.to_le_bytes());
    bytes.extend_from_slice(&(entries.len() as u32).to_le_bytes());
    for entry in entries {
        bytes.extend_from_slice(&entry.height.to_le_bytes());
        bytes.extend_from_slice(&entry.hash.0);
    }
    Ok(bytes)
}

/// Checks the rules of the file and that one of the trusted keys signed it.
///
/// Fails with `Malformed` or `CheckpointSignature`.
pub fn check(checkpoint: &Checkpoint, trusted_keys: &[[u8; 32]]) -> Result<(), Reason> {
    let message = signed_bytes(checkpoint)?;
    let mut signature = [0u8; Signature::BYTE_SIZE];
    hex::decode_to_slice(&checkpoint.signature, &mut signature).map_err(|_| Reason::Malformed)?;
    let signature = Signature::from_bytes(&signature);

    // Strict verification also refuses weak keys, under which one signature would fit many files.
    let signed = trusted_keys
        .iter()
        .filter_map(|key| VerifyingKey::from_bytes(key).ok())
        .any(|key| key.verify_strict(&message, &signature).is_ok());
    if signed { Ok(()) } else { Err(Reason::CheckpointSignature) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use contracts::{CheckpointEntry, Hash32};
    use ed25519_dalek::{Signer, SigningKey};

    /// A test key. It is not in the list of any build.
    fn key(seed: u8) -> SigningKey {
        SigningKey::from_bytes(&[seed; 32])
    }

    fn trusted() -> [[u8; 32]; 1] {
        [key(1).verifying_key().to_bytes()]
    }

    fn entry(height: u64, byte: u8) -> CheckpointEntry {
        CheckpointEntry { height, hash: Hash32([byte; 32]) }
    }

    fn unsigned() -> Checkpoint {
        Checkpoint {
            publisher: "nightloom".into(),
            published_at: 1_798_761_600,
            entries: vec![entry(300_000, 0xaa), entry(302_880, 0xbb)],
            signature: String::new(),
        }
    }

    fn signed_by(signer: &SigningKey, mut checkpoint: Checkpoint) -> Checkpoint {
        let message = signed_bytes(&checkpoint).expect("a well formed checkpoint");
        checkpoint.signature = hex::encode(signer.sign(&message).to_bytes());
        checkpoint
    }

    fn signed() -> Checkpoint {
        signed_by(&key(1), unsigned())
    }

    fn check_changed(change: impl FnOnce(&mut Checkpoint)) -> Result<(), Reason> {
        let mut checkpoint = signed();
        change(&mut checkpoint);
        check(&checkpoint, &trusted())
    }

    #[test]
    fn the_signed_bytes_follow_the_contract() {
        let mut expected = b"origo-checkpoint-v1\0".to_vec();
        expected.push(9);
        expected.extend_from_slice(b"nightloom");
        expected.extend_from_slice(&[0x80, 0xec, 0x36, 0x6b, 0, 0, 0, 0]);
        expected.extend_from_slice(&[2, 0, 0, 0]);
        expected.extend_from_slice(&[0xe0, 0x93, 0x04, 0, 0, 0, 0, 0]);
        expected.extend_from_slice(&[0xaa; 32]);
        expected.extend_from_slice(&[0x20, 0x9f, 0x04, 0, 0, 0, 0, 0]);
        expected.extend_from_slice(&[0xbb; 32]);
        assert_eq!(signed_bytes(&unsigned()), Ok(expected));
    }

    #[test]
    fn a_signature_of_any_trusted_key_is_accepted() {
        let keys = [key(2).verifying_key().to_bytes(), key(1).verifying_key().to_bytes()];
        assert_eq!(check(&signed(), &keys), Ok(()));
    }

    #[test]
    fn another_key_is_not_trusted() {
        let checkpoint = signed_by(&key(2), unsigned());
        assert_eq!(check(&checkpoint, &trusted()), Err(Reason::CheckpointSignature));
        assert_eq!(check(&signed(), &[]), Err(Reason::CheckpointSignature));
    }

    #[test]
    fn every_signed_field_is_covered_by_the_signature() {
        let changes: [fn(&mut Checkpoint); 6] = [
            |c| c.publisher = "nightl00m".into(),
            |c| c.published_at += 1,
            |c| c.entries[0].height += 1,
            |c| c.entries[1].hash.0[31] ^= 1,
            |c| c.entries.truncate(1),
            |c| c.entries.push(entry(305_760, 0xcc)),
        ];
        for change in changes {
            assert_eq!(check_changed(change), Err(Reason::CheckpointSignature));
        }
    }

    #[test]
    fn entries_out_of_order_are_malformed() {
        assert_eq!(check_changed(|c| c.entries.swap(0, 1)), Err(Reason::Malformed));
        assert_eq!(check_changed(|c| c.entries[1] = c.entries[0]), Err(Reason::Malformed));
    }

    #[test]
    fn the_limits_of_the_file_are_enforced() {
        let with_publisher = |publisher: &str| {
            let mut checkpoint = unsigned();
            checkpoint.publisher = publisher.into();
            signed_bytes(&checkpoint).map(|_| ())
        };
        assert_eq!(with_publisher(&"~".repeat(64)), Ok(()));
        for publisher in ["", &"a".repeat(65), "night\nloom", "ночь", "a\u{7f}"] {
            assert_eq!(with_publisher(publisher), Err(Reason::Malformed), "{publisher:?}");
        }

        let with_entries = |count: u64| {
            let mut checkpoint = unsigned();
            checkpoint.entries = (0..count).map(|height| entry(height, 0)).collect();
            signed_bytes(&checkpoint).map(|_| ())
        };
        assert_eq!(with_entries(0), Err(Reason::Malformed));
        assert_eq!(with_entries(4096), Ok(()));
        assert_eq!(with_entries(4097), Err(Reason::Malformed));
    }

    #[test]
    fn a_signature_that_is_not_128_hex_digits_is_malformed() {
        for signature in [String::new(), "0".repeat(126), "0".repeat(130), "g".repeat(128)] {
            assert_eq!(check_changed(|c| c.signature = signature), Err(Reason::Malformed));
        }
    }

    /// With the neutral point as the key, `R` = neutral and `s` = 0 pass the lenient check for every message.
    #[test]
    fn a_weak_key_signs_nothing() {
        let mut neutral = [0u8; 32];
        neutral[0] = 1;
        let mut checkpoint = unsigned();
        checkpoint.signature = format!("{}{}", hex::encode(neutral), "00".repeat(32));
        assert_eq!(check(&checkpoint, &[neutral]), Err(Reason::CheckpointSignature));
    }
}

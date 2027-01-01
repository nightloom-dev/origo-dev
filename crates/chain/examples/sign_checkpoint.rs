//! Signs a checkpoint file. The publisher runs it on their own machine; the key never leaves it.
//!
//! ```text
//! cargo run -p chain --example sign_checkpoint -- --new-key KEY_FILE
//! cargo run -p chain --example sign_checkpoint -- KEY_FILE HEIGHT HASH [HEIGHT HASH]... > checkpoint.json
//! ```
//!
//! `--new-key` writes a new secret key, readable by its owner only, and prints the public key.

use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::os::unix::fs::OpenOptionsExt;
use std::time::{SystemTime, UNIX_EPOCH};

use chain::checkpoint::signed_bytes;
use contracts::{Checkpoint, CheckpointEntry, Hash32};
use ed25519_dalek::{Signer, SigningKey};

const PUBLISHER: &str = "nightloom";
const USAGE: &str = "usage: sign_checkpoint --new-key KEY_FILE | sign_checkpoint KEY_FILE HEIGHT HASH [HEIGHT HASH]...";

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|error| error.to_string())?;
    println!("{}", run(&args, now.as_secs())?);
    Ok(())
}

/// Returns what goes to the standard output.
fn run(args: &[String], now: u64) -> Result<String, String> {
    match args {
        [flag, path] if flag == "--new-key" => new_key(path),
        [path, blocks @ ..] if !blocks.is_empty() && blocks.len() % 2 == 0 => sign(path, blocks, now),
        _ => Err(USAGE.into()),
    }
}

/// The key file holds the 32 secret bytes as hex. An existing file is never overwritten.
fn new_key(path: &str) -> Result<String, String> {
    let mut seed = [0u8; 32];
    File::open("/dev/urandom")
        .and_then(|mut random| random.read_exact(&mut seed))
        .map_err(|error| format!("no random bytes: {error}"))?;
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(path)
        .and_then(|mut file| writeln!(file, "{}", hex::encode(seed)))
        .map_err(|error| format!("{path}: {error}"))?;
    Ok(hex::encode(SigningKey::from_bytes(&seed).verifying_key().to_bytes()))
}

fn sign(path: &str, blocks: &[String], now: u64) -> Result<String, String> {
    let text = fs::read_to_string(path).map_err(|error| format!("{path}: {error}"))?;
    let mut seed = [0u8; 32];
    // The error does not quote the file: it holds a secret.
    hex::decode_to_slice(text.trim(), &mut seed).map_err(|_| format!("{path}: not a key file"))?;

    let entries = blocks
        .chunks_exact(2)
        .map(|block| {
            let height = block[0].parse().map_err(|_| format!("not a height: {}", block[0]))?;
            let hash = Hash32::from_hex(&block[1]).ok_or_else(|| format!("not a block hash: {}", block[1]))?;
            Ok(CheckpointEntry { height, hash })
        })
        .collect::<Result<Vec<_>, String>>()?;

    let mut checkpoint =
        Checkpoint { publisher: PUBLISHER.into(), published_at: now, entries, signature: String::new() };
    let message = signed_bytes(&checkpoint).map_err(|_| "heights must increase, at most 4096 blocks")?;
    checkpoint.signature = hex::encode(SigningKey::from_bytes(&seed).sign(&message).to_bytes());
    serde_json::to_string_pretty(&checkpoint).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use chain::checkpoint::check;
    use contracts::Reason;
    use std::os::unix::fs::PermissionsExt;
    use std::path::PathBuf;

    /// A key file in its own directory, removed with it.
    struct Scratch(PathBuf);

    impl Scratch {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("origo-sign-{name}-{}", std::process::id()));
            fs::create_dir_all(&dir).expect("a scratch directory");
            Self(dir)
        }

        fn key_file(&self) -> String {
            self.0.join("key").to_string_lossy().into_owned()
        }
    }

    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn strings(args: &[&str]) -> Vec<String> {
        args.iter().map(|arg| arg.to_string()).collect()
    }

    fn public_key(hex_key: &str) -> [u8; 32] {
        let mut key = [0u8; 32];
        hex::decode_to_slice(hex_key, &mut key).expect("64 hex digits");
        key
    }

    #[test]
    fn a_new_key_signs_a_file_that_passes_the_check() {
        let scratch = Scratch::new("sign");
        let path = scratch.key_file();
        let public = run(&strings(&["--new-key", &path]), 0).expect("a new key");
        let (first, second) = ("aa".repeat(32), "bb".repeat(32));
        let json = run(&strings(&[&path, "300000", &first, "302880", &second]), 1_798_761_600).expect("a signed file");

        let checkpoint: Checkpoint = serde_json::from_str(&json).expect("the checkpoint format");
        assert_eq!(check(&checkpoint, &[public_key(&public)]), Ok(()));
        assert_eq!(checkpoint.published_at, 1_798_761_600);
        assert_eq!(checkpoint.entries.iter().map(|entry| entry.height).collect::<Vec<_>>(), [300_000, 302_880]);
        let other = Scratch::new("other");
        let other_public = run(&strings(&["--new-key", &other.key_file()]), 0).expect("another key");
        assert_eq!(check(&checkpoint, &[public_key(&other_public)]), Err(Reason::CheckpointSignature));
    }

    #[test]
    fn a_new_key_is_private_and_never_overwrites() {
        let scratch = Scratch::new("new");
        let path = scratch.key_file();
        let public = run(&strings(&["--new-key", &path]), 0).expect("a new key");

        let secret = fs::read_to_string(&path).expect("the key file");
        assert_eq!(fs::metadata(&path).expect("the key file").permissions().mode() & 0o777, 0o600);
        assert!(!public.contains(secret.trim()));
        assert!(run(&strings(&["--new-key", &path]), 0).is_err());
        assert_eq!(fs::read_to_string(&path).expect("the key file"), secret);
    }

    #[test]
    fn bad_input_gives_no_file() {
        let scratch = Scratch::new("bad");
        let path = scratch.key_file();
        run(&strings(&["--new-key", &path]), 0).expect("a new key");
        let hash = "aa".repeat(32);

        for args in [
            strings(&[&path]),
            strings(&[&path, "300000"]),
            strings(&[&path, "high", &hash]),
            strings(&[&path, "300000", "aa"]),
            strings(&[&path, "302880", &hash, "300000", &hash]),
            strings(&["/nonexistent/key", "300000", &hash]),
        ] {
            assert!(run(&args, 0).is_err(), "{args:?}");
        }
    }
}

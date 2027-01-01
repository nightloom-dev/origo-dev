//! The checks of the browser benchmark. The module of the site trusts no test key, so this one calls the same checks
//! with the key of the synthetic data. Every call returns 0 if the check did not pass.

use std::cell::RefCell;

use chain::{Address, verify_header_chain, verify_slots};
use contracts::{Status, VerifiedBlock};
use ed25519_dalek::SigningKey;

thread_local! {
    static TIP: RefCell<Option<VerifiedBlock>> = const { RefCell::new(None) };
}

/// A buffer for one input. It is never freed: an instance lives for one measurement.
#[unsafe(no_mangle)]
pub extern "C" fn bench_alloc(len: usize) -> *mut u8 {
    vec![0u8; len].leak().as_mut_ptr()
}

unsafe fn input<'a>(ptr: *const u8, len: usize) -> &'a [u8] {
    // SAFETY: the page passes a buffer of `bench_alloc` and its length.
    unsafe { std::slice::from_raw_parts(ptr, len) }
}

/// The number of verified blocks.
///
/// # Safety
/// Both pairs must be buffers of [`bench_alloc`] with their lengths.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn bench_headers(json: *const u8, json_len: usize, raw: *const u8, raw_len: usize) -> usize {
    let (json, raw) = unsafe { (input(json, json_len), input(raw, raw_len)) };
    let Ok(checkpoint) = serde_json::from_slice(json) else { return 0 };
    let key = SigningKey::from_bytes(&[1; 32]).verifying_key().to_bytes();
    let (_, mut blocks) = verify_header_chain(&checkpoint, &[key], raw);
    let count = blocks.len();
    TIP.set(blocks.pop());
    count
}

/// The number of proven coins, against the newest block of the last verified headers.
///
/// # Safety
/// `json` must be a buffer of [`bench_alloc`] with its length.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn bench_slots(json: *const u8, json_len: usize) -> usize {
    let Ok(proof) = serde_json::from_slice(unsafe { input(json, json_len) }) else { return 0 };
    TIP.with_borrow(|tip| {
        let Some(block) = tip else { return 0 };
        let verdict = verify_slots(block, &Address([7; 32]), &proof);
        match verdict.facts {
            Some(facts) if verdict.status == Status::Verified => facts.coins.len(),
            _ => 0,
        }
    })
}

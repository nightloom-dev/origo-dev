//! Exported functions. Memory goes both ways as a pointer and a length.

use crate::Session;
use std::cell::RefCell;

thread_local! {
    static SESSION: RefCell<Session> = RefCell::new(Session::default());
}

/// Reserves `len` bytes for a request. Release them with [`origo_free`].
#[unsafe(no_mangle)]
pub extern "C" fn origo_alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()).cast()
}

/// Releases a buffer of `len` bytes.
///
/// # Safety
/// `ptr` and `len` must come from [`origo_alloc`], or from [`origo_call`] with the 4 bytes of the length counted in.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn origo_free(ptr: *mut u8, len: usize) {
    // SAFETY: by contract the buffer is a boxed slice of exactly this length, released once.
    drop(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)) });
}

/// Runs one request and returns a response buffer.
///
/// # Safety
/// `ptr` and `len` must describe a buffer from [`origo_alloc`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn origo_call(ptr: *const u8, len: usize) -> *mut u8 {
    // SAFETY: by contract the buffer is alive and initialised for the whole call.
    let request = unsafe { std::slice::from_raw_parts(ptr, len) };
    let json = SESSION.with_borrow_mut(|session| session.call(request));
    let mut response = Vec::with_capacity(json.len() + 4);
    response.extend_from_slice(&(json.len() as u32).to_le_bytes());
    response.extend_from_slice(json.as_bytes());
    Box::into_raw(response.into_boxed_slice()).cast()
}

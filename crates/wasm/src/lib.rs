//! The one WebAssembly module of Origo: bytes in, a JSON verdict out. No network, files or clock.
//!
//! A request is `[u32 LE: length of the JSON][JSON][binary part]`, a response is `[u32 LE: length][JSON]`.
//! Verified blocks stay inside the module: JavaScript gets the number of a chain and can only name a height in it.

mod abi;
mod api;

pub use api::Session;

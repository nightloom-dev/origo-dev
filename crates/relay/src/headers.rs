//! `GET /v1/tip` and `/v1/headers`: the tip and the raw block headers, with the old headers kept in memory.

use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use axum::Json;
use axum::extract::rejection::QueryRejection;
use axum::extract::{Path, Query, State};
use axum::http::header;
use axum::response::{IntoResponse, Response};
use contracts::Hash32;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::sync::Semaphore;
use tokio::task::JoinSet;

use crate::error::ApiError;
use crate::node::{Node, failed};

const HEADER_BYTES: usize = 212;
/// The height is a little-endian `u64` after three 32-byte hashes and the 8-byte timestamp.
const HEIGHT_AT: usize = 104;
const MAX_COUNT: u64 = 4096;
/// A header this far below the tip is taken as final: no other branch can replace it.
const MATURITY: u64 = 18;
/// Headers asked of the node at the same time, over all requests.
const PARALLEL: usize = 16;
/// About 20 MB of memory.
const CACHED: usize = 65_536;

type Header = [u8; HEADER_BYTES];

#[derive(Clone)]
pub struct Headers {
    node: Node,
    gate: Arc<Semaphore>,
    cache: Arc<Mutex<Cache>>,
}

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum Key {
    Height(u64),
    Hash(Hash32),
}

/// Holds final headers only. The oldest entry makes room for a new one.
struct Cache {
    limit: usize,
    headers: HashMap<Key, Header>,
    order: VecDeque<Key>,
}

impl Cache {
    fn new(limit: usize) -> Self {
        Self {
            limit,
            headers: HashMap::new(),
            order: VecDeque::new(),
        }
    }

    fn insert(&mut self, key: Key, header: Header) {
        if self.headers.insert(key, header).is_none() {
            self.order.push_back(key);
        }
        if self.order.len() > self.limit
            && let Some(oldest) = self.order.pop_front()
        {
            self.headers.remove(&oldest);
        }
    }
}

/// What the node says about its chain. Its other fields are not passed on.
#[derive(Deserialize)]
struct ChainInfo {
    height: u64,
    best_hash: Hash32,
    difficulty_target: Hash32,
    log_slots: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tip {
    #[serde(with = "contracts::decimal")]
    height: u64,
    hash: Hash32,
    log_slots: u32,
    difficulty_target: Hash32,
}

#[derive(Deserialize)]
pub struct Range {
    from: u64,
    count: u64,
}

impl Headers {
    pub fn new(node: Node) -> Self {
        Self {
            node,
            gate: Arc::new(Semaphore::new(PARALLEL)),
            cache: Arc::new(Mutex::new(Cache::new(CACHED))),
        }
    }

    fn cache(&self) -> MutexGuard<'_, Cache> {
        // Every entry is complete on its own, so a panic elsewhere cannot leave the cache half written.
        self.cache.lock().unwrap_or_else(PoisonError::into_inner)
    }

    async fn chain_info(&self) -> Result<ChainInfo, ApiError> {
        let info = self.node.call("paranoid_getChainInfo", json!([])).await?;
        Ok(serde_json::from_value(info).map_err(|_| failed("unreadable chain info"))?)
    }

    /// One header from the node, checked to be 212 bytes long. `None` if the node has no such block.
    async fn fetch(&self, method: &'static str, param: Value) -> Result<Option<Header>, ApiError> {
        // The semaphore is never closed, so this always holds a permit.
        let _permit = self.gate.acquire().await;
        let answer = self.node.call(method, json!([param])).await?;
        if answer.is_null() {
            return Ok(None);
        }
        let mut header = [0; HEADER_BYTES];
        answer
            .as_str()
            .and_then(|text| hex::decode_to_slice(text, &mut header).ok())
            .ok_or_else(|| failed("not a header"))?;
        Ok(Some(header))
    }

    /// The header at `height`, kept in memory if it is final under `tip`.
    async fn at(self, height: u64, tip: u64) -> Result<(u64, Header), ApiError> {
        let header = self
            .fetch("paranoid_getHeaderByHeight", height.into())
            .await?
            .ok_or(ApiError::NotFound)?;
        if height_of(&header) != height {
            return Err(failed("a header of another height").into());
        }
        if is_final(height, tip) {
            self.cache().insert(Key::Height(height), header);
        }
        Ok((height, header))
    }
}

fn height_of(header: &Header) -> u64 {
    let mut bytes = [0; 8];
    bytes.copy_from_slice(&header[HEIGHT_AT..HEIGHT_AT + 8]);
    u64::from_le_bytes(bytes)
}

fn is_final(height: u64, tip: u64) -> bool {
    tip.checked_sub(height)
        .is_some_and(|depth| depth >= MATURITY)
}

fn binary(body: Vec<u8>, immutable: bool) -> Response {
    let cache = if immutable {
        "public, max-age=31536000, immutable"
    } else {
        "no-store"
    };
    (
        [
            (header::CONTENT_TYPE, "application/octet-stream"),
            (header::CACHE_CONTROL, cache),
        ],
        body,
    )
        .into_response()
}

pub async fn tip(State(headers): State<Headers>) -> Result<Json<Tip>, ApiError> {
    let info = headers.chain_info().await?;
    Ok(Json(Tip {
        height: info.height,
        hash: info.best_hash,
        log_slots: info.log_slots,
        difficulty_target: info.difficulty_target,
    }))
}

pub async fn range(
    State(headers): State<Headers>,
    query: Result<Query<Range>, QueryRejection>,
) -> Result<Response, ApiError> {
    let Query(Range { from, count }) = query.map_err(|_| ApiError::BadRequest)?;
    if count == 0 {
        return Err(ApiError::BadRequest);
    }
    if count > MAX_COUNT {
        return Err(ApiError::TooLarge);
    }
    let last = from.checked_add(count - 1).ok_or(ApiError::NotFound)?;

    let mut body = vec![0; count as usize * HEADER_BYTES];
    let mut put = |height: u64, header: &Header| {
        let start = (height - from) as usize * HEADER_BYTES;
        body[start..start + HEADER_BYTES].copy_from_slice(header);
    };
    let mut missing = Vec::new();
    {
        let cache = headers.cache();
        for height in from..=last {
            match cache.headers.get(&Key::Height(height)) {
                Some(header) => put(height, header),
                None => missing.push(height),
            }
        }
    }
    // A range that is all in memory is all final: the node is not asked even for its tip.
    if missing.is_empty() {
        return Ok(binary(body, true));
    }

    let tip = headers.chain_info().await?.height;
    if last > tip {
        return Err(ApiError::NotFound);
    }
    // Dropping the set on the first failure stops the other requests.
    let mut asked = JoinSet::new();
    let mut missing = missing.into_iter();
    loop {
        while asked.len() < PARALLEL
            && let Some(height) = missing.next()
        {
            asked.spawn(headers.clone().at(height, tip));
        }
        let Some(done) = asked.join_next().await else {
            break;
        };
        let (height, header) = done.map_err(|_| failed("a request task broke"))??;
        put(height, &header);
    }
    Ok(binary(body, is_final(last, tip)))
}

pub async fn by_hash(
    State(headers): State<Headers>,
    Path(hash): Path<String>,
) -> Result<Response, ApiError> {
    let hash = Hash32::from_hex(&hash).ok_or(ApiError::BadRequest)?;
    let cached = headers.cache().headers.get(&Key::Hash(hash)).copied();
    if let Some(header) = cached {
        return Ok(binary(header.to_vec(), true));
    }
    // The relay cannot hash a header, so it trusts the node that this is the block asked for; the client checks.
    let header = headers
        .fetch("paranoid_getHeaderByHash", hash.to_string().into())
        .await?
        .ok_or(ApiError::NotFound)?;
    let tip = headers.chain_info().await?.height;
    let immutable = is_final(height_of(&header), tip);
    if immutable {
        headers.cache().insert(Key::Hash(hash), header);
    }
    Ok(binary(header.to_vec(), immutable))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_full_cache_drops_its_oldest_entry() {
        let mut cache = Cache::new(2);
        for height in [1, 2, 2, 3] {
            cache.insert(Key::Height(height), [0; HEADER_BYTES]);
        }
        assert_eq!(cache.headers.len(), 2);
        assert!(!cache.headers.contains_key(&Key::Height(1)));
    }
}

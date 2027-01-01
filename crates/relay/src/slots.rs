//! The coins of an address, their proofs, and the history step: the answers of the node in the shape of the contract.

use axum::Json;
use axum::extract::rejection::QueryRejection;
use axum::extract::{Path, Query, State};
use axum::http::header;
use axum::response::{IntoResponse, Response};
use contracts::{Hash32, SlotProof, SlotRecord};
use noid_poseidon2b::primitives::Address;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::App;
use crate::error::ApiError;
use crate::node::{NodeDown, failed, request, result};

const MAX_INDICES: usize = 128;
const MAX_SEGMENTS: usize = 8;
const SEGMENT_BITS: u32 = 16;

/// A slot as the node writes it.
#[derive(Deserialize)]
struct NodeSlot {
    slot_index: u32,
    value: u64,
    creation_id: u64,
    /// `o1…`, or nothing for an empty slot.
    owner: String,
    empty: bool,
}

#[derive(Deserialize)]
struct NodeProof {
    height: u64,
    block_hash: Hash32,
    log_slots: u32,
    slots: Vec<NodeSlot>,
    siblings: Vec<Hash32>,
}

fn record(slot: NodeSlot) -> Result<SlotRecord, NodeDown> {
    let owner = if slot.empty {
        Hash32::default()
    } else {
        let address = Address::parse(&slot.owner).map_err(|_| failed("an unreadable owner"))?;
        Hash32(address.0)
    };
    Ok(SlotRecord {
        slot_index: slot.slot_index,
        value: slot.value,
        creation_id: slot.creation_id,
        owner,
    })
}

#[derive(Serialize)]
pub struct Owned {
    slots: Vec<SlotRecord>,
}

pub async fn owned(
    State(app): State<App>,
    Path(address): Path<String>,
) -> Result<Json<Owned>, ApiError> {
    let address = Address::parse(&address).map_err(|_| ApiError::BadRequest)?;
    let found: Vec<NodeSlot> = app
        .node
        .call("paranoid_getSlotsByOwner", json!([address.to_bech32()]))
        .await?
        .ok_or_else(|| failed("no slots in the answer"))?;
    let mut slots = found
        .into_iter()
        .filter(|slot| !slot.empty)
        .map(record)
        .collect::<Result<Vec<_>, _>>()?;
    slots.sort_by_key(|slot| slot.slot_index);
    Ok(Json(Owned { slots }))
}

#[derive(Deserialize)]
pub struct Indices {
    indices: String,
}

/// The node has the same limits; checking them here keeps a bad request out of the queue.
fn indices(list: &str) -> Option<Vec<u32>> {
    let indices = list
        .split(',')
        .take(MAX_INDICES + 1)
        .map(|index| index.parse().ok())
        .collect::<Option<Vec<u32>>>()?;
    let segments = 1 + indices
        .windows(2)
        .filter(|pair| pair[0] >> SEGMENT_BITS != pair[1] >> SEGMENT_BITS)
        .count();
    (indices.len() <= MAX_INDICES
        && indices.windows(2).all(|pair| pair[0] < pair[1])
        && segments <= MAX_SEGMENTS)
        .then_some(indices)
}

pub async fn proof(
    State(app): State<App>,
    query: Result<Query<Indices>, QueryRejection>,
) -> Result<Json<SlotProof>, ApiError> {
    let indices = query
        .ok()
        .and_then(|Query(query)| indices(&query.indices))
        .ok_or(ApiError::BadRequest)?;
    let request = request("paranoid_getSlotProof", json!([indices]));
    let answer = app
        .proofs
        .send(&app.node, request, app.limits.busy_wait)
        .await?;
    let proof: NodeProof = result(&answer)?.ok_or_else(|| failed("no proof in the answer"))?;
    Ok(Json(SlotProof {
        height: proof.height,
        block_hash: proof.block_hash,
        log_slots: proof.log_slots,
        slots: proof
            .slots
            .into_iter()
            .map(record)
            .collect::<Result<_, _>>()?,
        siblings: proof.siblings,
    }))
}

pub async fn history_step(State(app): State<App>) -> Result<Response, ApiError> {
    let terminal: String = app
        .node
        .call("paranoid_getHistoryStepTerminal", json!([]))
        .await?
        .ok_or(ApiError::NotFound)?;
    let bytes = hex::decode(terminal).map_err(|_| failed("a terminal that is not hex"))?;
    Ok(([(header::CONTENT_TYPE, "application/octet-stream")], bytes).into_response())
}

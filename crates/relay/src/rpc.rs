//! `POST /rpc`: the few reading methods of the node, and nothing else.

use axum::body::{Body, to_bytes};
use axum::extract::State;
use axum::http::header;
use axum::response::{IntoResponse, Response};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::App;
use crate::error::ApiError;

const MAX_BODY: usize = 16 * 1024;

const ALLOWED: [&str; 7] = [
    "paranoid_getChainInfo",
    "paranoid_getHeaderByHeight",
    "paranoid_getHeaderByHash",
    "paranoid_getSlotsByOwner",
    "paranoid_getSlotProof",
    "paranoid_getHistoryStepTerminal",
    "paranoid_getSlot",
];

/// What goes to the node. The body of the browser is parsed into this and written again, so the node never reads
/// bytes that the check has read differently. A repeated field is a parse error; unknown fields are dropped.
#[derive(Deserialize, Serialize)]
struct Call {
    jsonrpc: Value,
    #[serde(default)]
    id: Value,
    method: String,
    #[serde(default, skip_serializing_if = "Value::is_null")]
    params: Value,
}

pub async fn handle(State(app): State<App>, body: Body) -> Result<Response, ApiError> {
    let body = tokio::time::timeout(app.limits.body_wait, to_bytes(body, MAX_BODY))
        .await
        .map_err(|_| ApiError::BadRequest)?
        .map_err(|_| ApiError::TooLarge)?;
    let call = allowed_call(&body).ok_or(ApiError::MethodNotAllowed)?;
    let request = serde_json::to_vec(&call).map_err(|_| ApiError::MethodNotAllowed)?;
    // A proof asked for here waits in the same queue, or it would make the node refuse the ones that do.
    let answer = if call.method == "paranoid_getSlotProof" {
        app.proofs
            .send(&app.node, request, app.limits.busy_wait)
            .await?
    } else {
        app.node.send(request).await?
    };
    Ok(([(header::CONTENT_TYPE, "application/json")], answer).into_response())
}

fn allowed_call(body: &[u8]) -> Option<Call> {
    // A struct can also be read from an array, and an array is a batch for the node: only an object passes.
    if !body.trim_ascii_start().starts_with(b"{") {
        return None;
    }
    let call: Call = serde_json::from_slice(body).ok()?;
    ALLOWED.contains(&call.method.as_str()).then_some(call)
}

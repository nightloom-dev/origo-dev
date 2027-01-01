//! The client of the node: JSON-RPC over HTTP.

use std::time::Duration;

use axum::body::{Body, Bytes, to_bytes};
use axum::http::{Request, Uri, header};
use hyper_util::client::legacy::Client;
use hyper_util::client::legacy::connect::HttpConnector;
use hyper_util::rt::TokioExecutor;
use serde::Deserialize;
use serde::de::{DeserializeOwned, IgnoredAny};
use serde_json::{Value, json};

const TIMEOUT: Duration = Duration::from_secs(30);
// ponytail: one limit for every method, far above a proof or a terminal in hex; split by method if memory matters.
const MAX_ANSWER: usize = 32 * 1024 * 1024;

#[derive(Clone)]
pub struct Node {
    client: Client<HttpConnector, Body>,
    url: Uri,
}

/// The node did not answer, or its answer cannot be used.
#[derive(Debug)]
pub struct NodeDown;

impl Node {
    pub fn new(url: Uri) -> Self {
        Self {
            client: Client::builder(TokioExecutor::new()).build_http(),
            url,
        }
    }

    /// Calls one method. `None` is a `null` result.
    pub async fn call<T: DeserializeOwned>(
        &self,
        method: &str,
        params: Value,
    ) -> Result<Option<T>, NodeDown> {
        result(&self.send(request(method, params)).await?)
    }

    /// Sends one JSON-RPC request and returns the answer byte for byte, so no number in it loses precision.
    /// The request carries no `Origin` header: the node refuses those.
    pub async fn send(&self, body: Vec<u8>) -> Result<Bytes, NodeDown> {
        let request = Request::post(self.url.clone())
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(body))
            .map_err(|_| failed("the request cannot be built"))?;
        let answer = async {
            let response = self
                .client
                .request(request)
                .await
                .map_err(|_| failed("no connection"))?;
            if !response.status().is_success() {
                return Err(failed("an HTTP error"));
            }
            to_bytes(Body::new(response.into_body()), MAX_ANSWER)
                .await
                .map_err(|_| failed("the answer is broken or too large"))
        };
        tokio::time::timeout(TIMEOUT, answer)
            .await
            .map_err(|_| failed("timeout"))?
    }
}

pub fn request(method: &str, params: Value) -> Vec<u8> {
    json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params })
        .to_string()
        .into_bytes()
}

#[derive(Deserialize)]
struct Reply<T> {
    error: Option<RpcError>,
    result: Option<T>,
}

#[derive(Deserialize)]
struct RpcError {
    message: String,
}

/// The `result` of an answer. Integers are read as integers, so a 64-bit number keeps all its digits.
pub fn result<T: DeserializeOwned>(answer: &[u8]) -> Result<Option<T>, NodeDown> {
    let reply: Reply<T> =
        serde_json::from_slice(answer).map_err(|_| failed("an answer that cannot be read"))?;
    match reply.error {
        // The text of the error may repeat the request, so it stays out of the output.
        Some(_) => Err(failed("an error answer")),
        None => Ok(reply.result),
    }
}

/// The node computes one proof at a time and refuses another one with this word.
pub fn is_busy(answer: &[u8]) -> bool {
    serde_json::from_slice::<Reply<IgnoredAny>>(answer)
        .ok()
        .and_then(|reply| reply.error)
        .is_some_and(|error| error.message.contains("busy"))
}

/// Only a fixed text goes to the output: never an address or a body.
pub(crate) fn failed(what: &'static str) -> NodeDown {
    eprintln!("relay: the node failed: {what}");
    NodeDown
}

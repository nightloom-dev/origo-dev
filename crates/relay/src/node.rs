//! The client of the node: JSON-RPC over HTTP.

use std::time::Duration;

use axum::body::{Body, Bytes, to_bytes};
use axum::http::{Request, Uri, header};
use hyper_util::client::legacy::Client;
use hyper_util::client::legacy::connect::HttpConnector;
use hyper_util::rt::TokioExecutor;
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

    /// Calls one method and returns its `result`, which is `null` when the node has nothing to give.
    pub async fn call(&self, method: &str, params: Value) -> Result<Value, NodeDown> {
        let request = json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params });
        let answer = self.send(request.to_string().into_bytes()).await?;
        serde_json::from_slice::<Value>(&answer)
            .ok()
            .and_then(|mut answer| answer.as_object_mut()?.remove("result"))
            .ok_or_else(|| failed("no result in the answer"))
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

/// Only a fixed text goes to the output: never an address or a body.
pub(crate) fn failed(what: &'static str) -> NodeDown {
    eprintln!("relay: the node failed: {what}");
    NodeDown
}

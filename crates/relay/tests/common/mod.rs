//! What the tests of the relay share: a server on port 0 and a client for it.

use std::time::Duration;

use axum::Router;
use axum::body::{Body, Bytes, to_bytes};
use axum::http::{HeaderMap, Method, Request, StatusCode};
use hyper_util::client::legacy::Client;
use hyper_util::rt::TokioExecutor;
use tokio::net::TcpListener;

pub async fn serve(app: Router) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(relay::serve(
        listener,
        app,
        std::future::pending(),
        Duration::from_secs(30),
        Duration::ZERO,
    ));
    format!("http://{address}")
}

// Each test file is a crate of its own, and not every one of them needs this.
#[allow(dead_code)]
pub async fn send(
    method: Method,
    url: &str,
    body: impl Into<Body>,
) -> (StatusCode, HeaderMap, Bytes) {
    let request = Request::builder()
        .method(method)
        .uri(url)
        .header("origin", "https://example.org");
    fetch(request.body(body.into()).unwrap()).await
}

pub async fn fetch(request: Request<Body>) -> (StatusCode, HeaderMap, Bytes) {
    let client = Client::builder(TokioExecutor::new()).build_http::<Body>();
    let response = client.request(request).await.unwrap();
    let (parts, body) = response.into_parts();
    (
        parts.status,
        parts.headers,
        to_bytes(Body::new(body), usize::MAX).await.unwrap(),
    )
}

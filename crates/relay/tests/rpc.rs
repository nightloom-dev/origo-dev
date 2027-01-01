//! The relay and a fake node on port 0, in one process.

use std::sync::{Arc, Mutex};

use axum::Router;
use axum::body::{Body, Bytes, to_bytes};
use axum::http::{HeaderMap, Method, Request, StatusCode, Uri};
use hyper_util::client::legacy::Client;
use hyper_util::rt::TokioExecutor;
use relay::{Node, router};
use tokio::net::TcpListener;

const ANSWER: &str = r#"{"jsonrpc":"2.0","id":1,"result":9007199254740993}"#;

type Seen = Arc<Mutex<Vec<(HeaderMap, String)>>>;

async fn serve(app: Router) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    format!("http://{address}")
}

/// A relay in front of a node that records every request and answers `ANSWER`.
async fn start() -> (String, Seen) {
    let seen = Seen::default();
    let record = seen.clone();
    let node = serve(
        Router::new().fallback(async move |headers: HeaderMap, body: String| {
            record.lock().unwrap().push((headers, body));
            ANSWER
        }),
    )
    .await;
    (
        serve(router(Node::new(node.parse::<Uri>().unwrap()))).await,
        seen,
    )
}

async fn send(method: Method, url: &str, body: impl Into<Body>) -> (StatusCode, HeaderMap, Bytes) {
    let client = Client::builder(TokioExecutor::new()).build_http::<Body>();
    let request = Request::builder()
        .method(method)
        .uri(url)
        .header("origin", "https://example.org");
    let response = client
        .request(request.body(body.into()).unwrap())
        .await
        .unwrap();
    let (parts, body) = response.into_parts();
    (
        parts.status,
        parts.headers,
        to_bytes(Body::new(body), usize::MAX).await.unwrap(),
    )
}

fn call(method: &str) -> String {
    format!(r#"{{"jsonrpc":"2.0","id":1,"method":"{method}","params":[9007199254740993]}}"#)
}

#[tokio::test]
async fn refused_requests_never_reach_the_node() {
    let (relay, seen) = start().await;
    let allowed = call("paranoid_getSlot");
    let refused = [
        call("paranoid_walletSend"),
        call("paranoid_submitTxIntent"),
        call("paranoid_unknown"),
        call("getSlot"),
        format!("[{allowed}]"),
        r#"["2.0",1,"paranoid_getSlot",[]]"#.into(),
        r#"{"jsonrpc":"2.0","id":1,"method":"paranoid_walletSend","method":"paranoid_getSlot"}"#.into(),
        r#"{"jsonrpc":"2.0","id":1,"method":"paranoid_getSlot","m\u0065thod":"paranoid_walletSend"}"#.into(),
        format!("{allowed}{allowed}"),
        "not json".into(),
    ];
    for body in refused {
        let (status, headers, answer) =
            send(Method::POST, &format!("{relay}/rpc"), body.clone()).await;
        assert_eq!(status, StatusCode::FORBIDDEN, "{body}");
        assert_eq!(headers["access-control-allow-origin"], "*");
        assert!(
            String::from_utf8_lossy(&answer).contains(r#""code":"method_not_allowed""#),
            "{body}"
        );
    }
    assert_eq!(seen.lock().unwrap().len(), 0);
}

#[tokio::test]
async fn an_allowed_call_is_rewritten_and_keeps_large_numbers() {
    let (relay, seen) = start().await;
    let body = call("paranoid_getSlot").replace('}', r#","extra":true}"#);
    let (status, headers, answer) = send(Method::POST, &format!("{relay}/rpc"), body).await;
    assert_eq!(
        (status, answer.as_ref()),
        (StatusCode::OK, ANSWER.as_bytes())
    );
    assert_eq!(headers["cache-control"], "no-store");
    assert_eq!(headers["access-control-allow-origin"], "*");
    let seen = seen.lock().unwrap();
    assert_eq!(seen.len(), 1);
    assert_eq!(seen[0].1, call("paranoid_getSlot"));
    assert!(!seen[0].0.contains_key("origin"));
}

#[tokio::test]
async fn a_large_body_is_refused() {
    let (relay, seen) = start().await;
    let body = call("paranoid_getSlot") + &" ".repeat(16 * 1024);
    let (status, _, _) = send(Method::POST, &format!("{relay}/rpc"), body).await;
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(seen.lock().unwrap().len(), 0);
}

#[tokio::test]
async fn a_dead_node_is_a_bad_gateway() {
    // Bound and dropped: nobody listens on this port.
    let address = TcpListener::bind("127.0.0.1:0")
        .await
        .unwrap()
        .local_addr()
        .unwrap();
    let relay = serve(router(Node::new(
        format!("http://{address}").parse().unwrap(),
    )))
    .await;
    let (status, _, answer) = send(
        Method::POST,
        &format!("{relay}/rpc"),
        call("paranoid_getSlot"),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_GATEWAY);
    assert!(String::from_utf8_lossy(&answer).contains(r#""code":"node_down""#));
}

#[tokio::test]
async fn preflight_and_unknown_paths() {
    let (relay, _) = start().await;
    let (status, headers, _) = send(Method::OPTIONS, &format!("{relay}/rpc"), Body::empty()).await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    assert_eq!(headers["access-control-allow-origin"], "*");
    assert_eq!(headers["access-control-allow-headers"], "content-type");
    for (method, path) in [(Method::GET, "/rpc"), (Method::GET, "/nothing")] {
        let (status, headers, _) = send(method, &format!("{relay}{path}"), Body::empty()).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{path}");
        assert_eq!(headers["access-control-allow-origin"], "*");
    }
}

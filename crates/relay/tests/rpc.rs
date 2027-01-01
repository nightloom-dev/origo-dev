//! The relay and a fake node on port 0, in one process.

use std::io::{Read, Write};
use std::net::TcpStream;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::Router;
mod common;

use axum::body::Body;
use axum::http::{HeaderMap, Method, StatusCode, Uri};
use common::{send, serve};
use relay::{Limits, Node, router};
use tokio::net::TcpListener;

const ANSWER: &str = r#"{"jsonrpc":"2.0","id":1,"result":9007199254740993}"#;

/// Long enough for every request that does arrive.
const WAIT: Duration = Duration::from_secs(30);

type Seen = Arc<Mutex<Vec<(HeaderMap, String)>>>;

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
        serve(router(
            Node::new(node.parse::<Uri>().unwrap()),
            Limits::default(),
        ))
        .await,
        seen,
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
    let node = Node::new(format!("http://{address}").parse().unwrap());
    let relay = serve(router(node, Limits::default())).await;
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

/// Sends the head of a `POST /rpc` and one byte of its body, then falls silent. Returns once the relay waits for the
/// rest: that is when it answers `100 Continue`.
async fn stall(address: String) -> TcpStream {
    tokio::task::spawn_blocking(move || {
        let mut stream = TcpStream::connect(address).unwrap();
        stream.set_read_timeout(Some(WAIT)).unwrap();
        stream
            .write_all(b"POST /rpc HTTP/1.1\r\nhost: relay\r\ncontent-length: 100\r\nexpect: 100-continue\r\n\r\n")
            .unwrap();
        let mut interim = [0; "HTTP/1.1 100 Continue\r\n\r\n".len()];
        stream.read_exact(&mut interim).unwrap();
        assert!(interim.starts_with(b"HTTP/1.1 100"));
        stream.write_all(b"{").unwrap();
        stream
    })
    .await
    .unwrap()
}

#[tokio::test]
async fn a_body_that_never_arrives_is_refused_and_the_connection_closed() {
    let node = Node::new("http://127.0.0.1:9".parse().unwrap());
    let relay = serve(router(
        node,
        Limits {
            body_wait: Duration::from_millis(100),
            ..Limits::default()
        },
    ))
    .await;
    let mut stream = stall(relay.trim_start_matches("http://").into()).await;
    let answer = tokio::task::spawn_blocking(move || {
        let mut answer = String::new();
        stream.read_to_string(&mut answer).unwrap();
        answer
    })
    .await
    .unwrap();
    assert!(answer.starts_with("HTTP/1.1 400"), "{answer}");
    assert!(answer.contains(r#""code":"bad_request""#), "{answer}");
}

#[tokio::test]
async fn a_silent_client_does_not_hold_up_the_stop() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap().to_string();
    let node = Node::new("http://127.0.0.1:9".parse().unwrap());
    let (stop, stopped) = tokio::sync::oneshot::channel::<()>();
    let server = tokio::spawn(relay::serve(
        listener,
        router(node, Limits::default()),
        async move {
            stopped.await.unwrap();
        },
        Duration::from_secs(600),
        Duration::from_millis(100),
    ));
    let _open = stall(address).await;
    stop.send(()).unwrap();
    tokio::time::timeout(Duration::from_secs(5), server)
        .await
        .expect("the relay is still running")
        .unwrap();
}

#[tokio::test]
async fn a_client_that_does_not_finish_its_headers_is_cut_off() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let node = Node::new("http://127.0.0.1:9".parse().unwrap());
    tokio::spawn(relay::serve(
        listener,
        router(node, Limits::default()),
        std::future::pending(),
        Duration::from_millis(100),
        Duration::ZERO,
    ));
    // Nothing at all, half of the first request, and silence after an answered one.
    for sent in [
        "",
        "GET /v1/tip HTTP/1.1\r\nHost: relay\r\n",
        "GET /nothing HTTP/1.1\r\nHost: relay\r\n\r\n",
    ] {
        let closed = tokio::task::spawn_blocking(move || {
            let mut client = TcpStream::connect(address).unwrap();
            client.set_read_timeout(Some(WAIT)).unwrap();
            client.write_all(sent.as_bytes()).unwrap();
            // Reads to the end only if the relay closes the connection.
            client.read_to_end(&mut Vec::new())
        })
        .await
        .unwrap();
        assert!(closed.is_ok(), "still open after {sent:?}: {closed:?}");
    }
}

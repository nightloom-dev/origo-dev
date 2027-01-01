//! The header paths of the relay in front of a fake node that counts what it is asked.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::body::{Body, Bytes, to_bytes};
use axum::http::{HeaderMap, Request, StatusCode};
use axum::{Json, Router};
use hyper_util::client::legacy::Client;
use hyper_util::rt::TokioExecutor;
use relay::{Node, router};
use serde_json::{Value, json};
use tokio::net::TcpListener;

const TIP: u64 = 5000;
const IMMUTABLE: &str = "public, max-age=31536000, immutable";

#[derive(Default)]
struct Fake {
    /// Every method and first parameter the node was asked for.
    asked: Mutex<Vec<(String, Value)>>,
    /// How many requests are inside the node now, and the most there ever were.
    now: AtomicU64,
    most: AtomicU64,
}

/// A header whose every byte outside the height tells its height, too.
fn header(height: u64) -> Vec<u8> {
    let mut header = vec![height as u8; 212];
    header[104..112].copy_from_slice(&height.to_le_bytes());
    header
}

fn hash(byte: u8) -> String {
    format!("{byte:02x}").repeat(32)
}

/// Heights above `TIP` are unknown. The heights 7 and 8 are broken: a short header and a header of another block.
/// The hash of byte `n` names the block at `TIP - n`.
fn result(method: &str, param: &Value) -> Value {
    let found = |height: u64| json!(hex::encode(header(height)));
    match method {
        "paranoid_getChainInfo" => json!({
            "height": TIP, "best_hash": hash(0xaa), "difficulty_target": hash(0xbb), "log_slots": 24, "peers": 3,
        }),
        "paranoid_getHeaderByHeight" => match param.as_u64().unwrap() {
            7 => json!("00".repeat(211)),
            8 => found(9),
            height if height > TIP => Value::Null,
            height => found(height),
        },
        "paranoid_getHeaderByHash" => match u8::from_str_radix(&param.as_str().unwrap()[..2], 16) {
            Ok(0xff) => Value::Null,
            byte => found(TIP - u64::from(byte.unwrap())),
        },
        other => panic!("{other}"),
    }
}

async fn serve(app: Router) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    format!("http://{address}")
}

async fn start() -> (String, Arc<Fake>) {
    let fake = Arc::new(Fake::default());
    let node = fake.clone();
    let node = serve(
        Router::new().fallback(async move |Json(call): Json<Value>| {
            let method = call["method"].as_str().unwrap();
            let param = call["params"][0].clone();
            node.asked
                .lock()
                .unwrap()
                .push((method.into(), param.clone()));
            let now = node.now.fetch_add(1, Ordering::SeqCst) + 1;
            node.most.fetch_max(now, Ordering::SeqCst);
            tokio::task::yield_now().await;
            node.now.fetch_sub(1, Ordering::SeqCst);
            Json(json!({ "jsonrpc": "2.0", "id": 1, "result": result(method, &param) }))
        }),
    )
    .await;
    let relay = router(Node::new(node.parse().unwrap()), Duration::from_secs(30));
    (serve(relay).await, fake)
}

async fn get(url: String) -> (StatusCode, HeaderMap, Bytes) {
    let client = Client::builder(TokioExecutor::new()).build_http::<Body>();
    let request = Request::get(url).body(Body::empty()).unwrap();
    let (parts, body) = client.request(request).await.unwrap().into_parts();
    let body = to_bytes(Body::new(body), usize::MAX).await.unwrap();
    (parts.status, parts.headers, body)
}

fn asked(fake: &Fake) -> usize {
    fake.asked.lock().unwrap().len()
}

#[tokio::test]
async fn the_tip_has_four_fields_and_a_decimal_height() {
    let (relay, _) = start().await;
    let (status, headers, body) = get(format!("{relay}/v1/tip")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(headers["cache-control"], "no-store");
    assert_eq!(
        serde_json::from_slice::<Value>(&body).unwrap(),
        json!({ "height": "5000", "hash": hash(0xaa), "logSlots": 24, "difficultyTarget": hash(0xbb) })
    );
}

#[tokio::test]
async fn a_long_range_is_in_order_and_asked_of_the_node_once() {
    let (relay, fake) = start().await;
    let url = format!("{relay}/v1/headers?from=100&count=2916");
    let expected: Vec<u8> = (100..3016).flat_map(header).collect();
    for _ in 0..2 {
        let (status, headers, body) = get(url.clone()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(headers["content-type"], "application/octet-stream");
        assert_eq!(headers["cache-control"], IMMUTABLE);
        assert_eq!(headers["access-control-allow-origin"], "*");
        assert!(body == expected, "wrong bytes, {} of them", body.len());
        // One header each and the chain info.
        assert_eq!(asked(&fake), 2917);
    }
    assert!(fake.most.load(Ordering::SeqCst) <= 16);
}

#[tokio::test]
async fn only_headers_18_below_the_tip_are_kept() {
    let (relay, fake) = start().await;
    let last_final = format!("{relay}/v1/headers?from={}&count=1", TIP - 18);
    assert_eq!(get(last_final).await.1["cache-control"], IMMUTABLE);

    let url = format!("{relay}/v1/headers?from={}&count=2", TIP - 18);
    for _ in 0..2 {
        let (status, headers, body) = get(url.clone()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(headers["cache-control"], "no-store");
        assert_eq!(body.len(), 424);
    }
    // The young header is asked for every time, the final one only the first time.
    let asked = fake.asked.lock().unwrap();
    let times = |height: u64| asked.iter().filter(|call| call.1 == json!(height)).count();
    assert_eq!((times(TIP - 18), times(TIP - 17)), (1, 2));
}

#[tokio::test]
async fn a_header_by_hash_follows_the_same_rule() {
    let (relay, fake) = start().await;
    for (byte, cache, calls) in [(18, IMMUTABLE, 2), (17, "no-store", 4)] {
        let url = format!("{relay}/v1/headers/{}", hash(byte));
        for _ in 0..2 {
            let (status, headers, body) = get(url.clone()).await;
            assert_eq!(status, StatusCode::OK);
            assert_eq!(headers["cache-control"], cache);
            assert_eq!(body.as_ref(), header(TIP - u64::from(byte)));
        }
        // A header and the chain info: once for the final block, both times for the young one.
        assert_eq!(asked(&fake), if byte == 18 { calls } else { 2 + calls });
    }
}

#[tokio::test]
async fn refusals() {
    let (relay, fake) = start().await;
    let unreadable = [
        "?from=1&count=0",
        "?from=1",
        "?from=-1&count=1",
        "?from=a&count=1",
        "/abc",
    ];
    for (paths, status, code) in [
        (&unreadable[..], StatusCode::BAD_REQUEST, "bad_request"),
        (
            &["?from=1&count=4097"],
            StatusCode::PAYLOAD_TOO_LARGE,
            "too_large",
        ),
    ] {
        for path in paths {
            let (got, headers, body) = get(format!("{relay}/v1/headers{path}")).await;
            assert_eq!(got, status, "{path}");
            assert_eq!(headers["access-control-allow-origin"], "*");
            assert!(String::from_utf8_lossy(&body).contains(code), "{path}");
        }
    }
    assert_eq!(asked(&fake), 0);

    let unknown = format!("/{}", "ff".repeat(32));
    let past_the_tip = format!("?from={TIP}&count=2");
    let past_all = format!("?from={}&count=2", u64::MAX);
    for path in [unknown, past_the_tip, past_all] {
        let (status, _, body) = get(format!("{relay}/v1/headers{path}")).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{path}");
        assert!(String::from_utf8_lossy(&body).contains("not_found"));
    }
}

#[tokio::test]
async fn a_broken_header_is_not_passed_on() {
    let (relay, _) = start().await;
    for height in [7, 8] {
        let (status, headers, body) =
            get(format!("{relay}/v1/headers?from={height}&count=1")).await;
        assert_eq!(status, StatusCode::BAD_GATEWAY, "{height}");
        assert_eq!(headers["cache-control"], "no-store");
        assert!(String::from_utf8_lossy(&body).contains("node_down"));
    }
}

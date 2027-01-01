//! Coins, proofs and limits: the relay in front of a fake node, in one process.

mod common;

use std::io::{BufRead, BufReader, Read};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::Router;
use axum::body::{Body, Bytes};
use axum::http::{HeaderMap, Request, StatusCode};
use common::{fetch, serve};
use noid_poseidon2b::primitives::Address;
use relay::{Limits, Node, router};
use serde_json::{Value, json};
use tokio::sync::Semaphore;

const BIG: u64 = 1 << 63;

/// A node that answers each request with `reply` of it, after a permit of `gate`.
struct Fake {
    url: String,
    calls: Arc<Mutex<Vec<Value>>>,
    running: Arc<AtomicUsize>,
    gate: Arc<Semaphore>,
}

impl Fake {
    async fn start(
        open: bool,
        reply: impl Fn(&Value) -> Value + Clone + Send + Sync + 'static,
    ) -> Self {
        let calls = Arc::<Mutex<Vec<Value>>>::default();
        let running = Arc::<AtomicUsize>::default();
        let gate = Arc::new(Semaphore::new(if open { 1000 } else { 0 }));
        let (seen, now, wait) = (calls.clone(), running.clone(), gate.clone());
        let url = serve(Router::new().fallback(async move |body: String| {
            let call: Value = serde_json::from_str(&body).unwrap();
            seen.lock().unwrap().push(call.clone());
            now.fetch_add(1, Ordering::SeqCst);
            wait.acquire().await.unwrap().forget();
            now.fetch_sub(1, Ordering::SeqCst);
            reply(&call).to_string()
        }))
        .await;
        Self {
            url,
            calls,
            running,
            gate,
        }
    }

    async fn relay(&self, limits: Limits) -> String {
        serve(router(Node::new(self.url.parse().unwrap()), limits)).await
    }

    fn calls(&self) -> usize {
        self.calls.lock().unwrap().len()
    }
}

async fn get(url: &str) -> (StatusCode, HeaderMap, Bytes) {
    get_from(url, None).await
}

async fn get_from(url: &str, forwarded: Option<&str>) -> (StatusCode, HeaderMap, Bytes) {
    let mut request = Request::get(url);
    if let Some(address) = forwarded {
        request = request.header("x-forwarded-for", address);
    }
    fetch(request.body(Body::empty()).unwrap()).await
}

fn answer(result: Value) -> Value {
    json!({ "jsonrpc": "2.0", "id": 1, "result": result })
}

fn error(message: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": 1, "error": { "code": -32000, "message": message } })
}

fn slot(slot_index: u32, value: u64, owner: &str, empty: bool) -> Value {
    json!({ "slot_index": slot_index, "value": value, "creation_id": value, "owner": owner, "empty": empty })
}

fn proof(_: &Value) -> Value {
    let owner = Address([7; 32]).to_bech32();
    answer(json!({
        "height": BIG,
        "block_hash": "11".repeat(32),
        "state_root": "22".repeat(32),
        "log_slots": 24,
        "slots": [slot(1, BIG, &owner, false), slot(2, 0, "", true)],
        "siblings": ["33".repeat(32)],
    }))
}

/// Lets the spawned requests run until `done`.
async fn until(done: impl Fn() -> bool) {
    tokio::time::timeout(Duration::from_secs(30), async {
        while !done() {
            tokio::time::sleep(Duration::from_millis(1)).await;
        }
    })
    .await
    .expect("never happened");
}

#[tokio::test]
async fn owned_slots_are_sorted_without_empty_ones_and_exact() {
    let address = Address([7; 32]).to_bech32();
    let owner = address.clone();
    let node = Fake::start(true, move |_| {
        answer(json!([
            slot(9, BIG, &owner, false),
            slot(5, 0, "", true),
            slot(3, 1, &owner, false),
        ]))
    })
    .await;
    let relay = node.relay(Limits::default()).await;
    let (status, headers, body) = get(&format!("{relay}/v1/owners/{address}/slots")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(headers["cache-control"], "no-store");
    let owner = "07".repeat(32);
    assert_eq!(
        serde_json::from_slice::<Value>(&body).unwrap(),
        json!({ "slots": [
            { "slotIndex": 3, "value": "1", "creationId": "1", "owner": owner },
            { "slotIndex": 9, "value": "9223372036854775808", "creationId": "9223372036854775808", "owner": owner },
        ] })
    );
    assert_eq!(node.calls.lock().unwrap()[0]["params"], json!([address]));

    let (status, _, _) = get(&format!("{relay}/v1/owners/o1nothing/slots")).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(node.calls(), 1);
}

#[tokio::test]
async fn a_proof_is_answered_in_the_shape_of_the_contract() {
    let node = Fake::start(true, proof).await;
    let relay = node.relay(Limits::default()).await;
    let (status, _, body) = get(&format!("{relay}/v1/slot-proofs?indices=1,2")).await;
    assert_eq!(status, StatusCode::OK);
    let proof: contracts::SlotProof = serde_json::from_slice(&body).unwrap();
    assert_eq!((proof.height, proof.slots[0].value), (BIG, BIG));
    assert_eq!(proof.slots[0].owner.0, [7; 32]);
    assert_eq!(proof.slots[1].owner.0, [0; 32]);
    assert_eq!(node.calls.lock().unwrap()[0]["params"], json!([[1, 2]]));
}

#[tokio::test]
async fn bad_indices_never_reach_the_node() {
    let node = Fake::start(true, proof).await;
    let relay = node.relay(Limits::default()).await;
    let list = |indices: Vec<u32>| {
        indices
            .iter()
            .map(u32::to_string)
            .collect::<Vec<_>>()
            .join(",")
    };
    let bad = [
        "indices=".into(),
        "indices=1,1".into(),
        "indices=2,1".into(),
        "indices=1,x".into(),
        "indices=4294967296".into(),
        "indices=1&indices=2".into(),
        "other=1".into(),
        format!("indices={}", list((0..129).collect())),
        format!("indices={}", list((0..9).map(|id| id << 16).collect())),
    ];
    for query in bad {
        let (status, _, _) = get(&format!("{relay}/v1/slot-proofs?{query}")).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{query}");
    }
    assert_eq!(node.calls(), 0);
    for good in [
        list((0..128).collect()),
        list((0..8).map(|id| id << 16).collect()),
    ] {
        let (status, _, _) = get(&format!("{relay}/v1/slot-proofs?indices={good}")).await;
        assert_eq!(status, StatusCode::OK, "{good}");
    }
}

#[tokio::test]
async fn proofs_go_to_the_node_one_at_a_time_and_a_full_queue_is_refused() {
    let node = Fake::start(false, proof).await;
    let relay = node
        .relay(Limits {
            queue: 2,
            ..Limits::default()
        })
        .await;
    let url = format!("{relay}/v1/slot-proofs?indices=1,2");
    let spawn = |url: String| tokio::spawn(async move { get(&url).await });
    let first = spawn(url.clone());
    until(|| node.calls() == 1).await;
    // One place is left: of these two, one waits in it and the other is refused, whichever comes first.
    let (mut second, mut third) = (spawn(url.clone()), spawn(url.clone()));
    let (refused, waiting) = tokio::select! {
        answer = &mut second => (answer, third),
        answer = &mut third => (answer, second),
    };
    let (status, headers, body) = refused.unwrap();
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(headers["retry-after"], "5");
    assert_eq!(headers["access-control-expose-headers"], "retry-after");
    assert!(String::from_utf8_lossy(&body).contains(r#""code":"busy""#));
    assert_eq!((node.calls(), node.running.load(Ordering::SeqCst)), (1, 1));

    node.gate.add_permits(1);
    assert_eq!(first.await.unwrap().0, StatusCode::OK);
    until(|| node.calls() == 2).await;
    assert_eq!(node.running.load(Ordering::SeqCst), 1);
    node.gate.add_permits(1000);
    assert_eq!(waiting.await.unwrap().0, StatusCode::OK);
}

#[tokio::test]
async fn a_busy_node_is_asked_again_until_the_time_is_up() {
    let left = Arc::new(AtomicUsize::new(2));
    let node = Fake::start(true, move |call| {
        let busy = left.fetch_update(Ordering::SeqCst, Ordering::SeqCst, |n| n.checked_sub(1));
        match busy {
            Ok(_) => error("Merkle proof service is busy; retry the request"),
            Err(_) => proof(call),
        }
    })
    .await;
    let relay = node.relay(Limits::default()).await;
    let (status, _, _) = get(&format!("{relay}/v1/slot-proofs?indices=1,2")).await;
    assert_eq!((status, node.calls()), (StatusCode::OK, 3));

    let node = Fake::start(true, |_| error("busy")).await;
    let relay = node
        .relay(Limits {
            busy_wait: Duration::ZERO,
            ..Limits::default()
        })
        .await;
    let (status, _, _) = get(&format!("{relay}/v1/slot-proofs?indices=1")).await;
    assert_eq!((status, node.calls()), (StatusCode::SERVICE_UNAVAILABLE, 1));
}

#[tokio::test]
async fn the_history_step_is_binary_or_not_found() {
    let node = Fake::start(true, |_| answer(json!("00ff10"))).await;
    let relay = node.relay(Limits::default()).await;
    let (status, headers, body) = get(&format!("{relay}/v1/history-step")).await;
    assert_eq!(
        (status, body.as_ref()),
        (StatusCode::OK, [0, 255, 16].as_slice())
    );
    assert_eq!(headers["content-type"], "application/octet-stream");

    for (reply, expected) in [
        (answer(Value::Null), StatusCode::NOT_FOUND),
        (error("no"), StatusCode::BAD_GATEWAY),
    ] {
        let node = Fake::start(true, move |_| reply.clone()).await;
        let relay = node.relay(Limits::default()).await;
        let (status, _, _) = get(&format!("{relay}/v1/history-step")).await;
        assert_eq!(status, expected);
    }
}

#[tokio::test]
async fn requests_above_the_limit_are_refused_per_address() {
    let node = Fake::start(true, |_| answer(json!("00"))).await;
    for trust_proxy in [false, true] {
        let relay = node
            .relay(Limits {
                requests: 2,
                trust_proxy,
                ..Limits::default()
            })
            .await;
        let url = format!("{relay}/v1/history-step");
        for _ in 0..2 {
            assert_eq!(get_from(&url, Some("1.1.1.1")).await.0, StatusCode::OK);
        }
        let (status, headers, body) = get_from(&url, Some("1.1.1.1")).await;
        assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
        let wait: u64 = headers["retry-after"].to_str().unwrap().parse().unwrap();
        assert!((1..=60).contains(&wait));
        assert_eq!(headers["access-control-allow-origin"], "*");
        assert!(String::from_utf8_lossy(&body).contains(r#""code":"rate_limited""#));
        // One count for all paths, the header ones too.
        for path in ["/v1/tip", "/v1/headers?from=1&count=1"] {
            let refused = get_from(&format!("{relay}{path}"), Some("1.1.1.1")).await.0;
            assert_eq!(refused, StatusCode::TOO_MANY_REQUESTS, "{path}");
        }
        // Without a trusted proxy the header changes nothing.
        let other = get_from(&url, Some("2.2.2.2")).await.0;
        assert_eq!(other == StatusCode::OK, trust_proxy);
    }
}

#[tokio::test]
async fn the_output_of_the_process_has_no_address_from_a_request() {
    let address = Address([7; 32]).to_bech32();
    // A node that repeats the request in its error.
    let node = Fake::start(true, |call| error(&call["params"].to_string())).await;
    let mut relay = Command::new(env!("CARGO_BIN_EXE_relay"))
        .env("RELAY_LISTEN", "127.0.0.1:0")
        .env("RELAY_NODE", &node.url)
        .env("RELAY_TRUST_PROXY", "1")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let mut log = BufReader::new(relay.stderr.take().unwrap());
    let mut output = String::new();
    log.read_line(&mut output).unwrap();
    let listening = output.trim().rsplit(' ').next().unwrap();
    let url = format!("http://{listening}/v1/owners/{address}/slots");
    let (status, _, _) = get_from(&url, Some("203.0.113.9")).await;
    relay.kill().unwrap();
    relay.wait().unwrap();
    log.read_to_string(&mut output).unwrap();
    relay
        .stdout
        .take()
        .unwrap()
        .read_to_string(&mut output)
        .unwrap();
    assert_eq!(status, StatusCode::BAD_GATEWAY);
    assert!(output.contains("the node failed"), "{output}");
    assert!(!output.contains(&address), "{output}");
    assert!(!output.contains("203.0.113.9"), "{output}");
}

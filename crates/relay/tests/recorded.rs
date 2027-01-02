//! The relay in front of a node that repeats what a mainnet node answered, see `fixtures/README.md`.

mod common;

use axum::body::Body;
use axum::http::{Method, StatusCode};
use axum::{Json, Router};
use common::{send, serve};
use noid_poseidon2b::primitives::Address;
use relay::{Limits, Node, router};
use serde_json::{Value, json};

const CHAIN_INFO: &str = include_str!("../fixtures/chain-info.json");
const SLOTS: &str = include_str!("../fixtures/slots-by-owner.json");
const PROOF: &str = include_str!("../fixtures/slot-proof.json");
const ABOUT: &str = include_str!("../fixtures/about.json");
/// `headers.bin.gz` unpacked: the relay has nothing that reads gzip.
const HEADERS: &[u8] = include_bytes!("../fixtures/headers.bin");

fn parsed(text: &str) -> Value {
    serde_json::from_str(text).unwrap()
}

/// The relay in front of the recorded node.
async fn start() -> String {
    let first = parsed(ABOUT)["first_height"].as_u64().unwrap();
    let node = serve(
        Router::new().fallback(async move |Json(call): Json<Value>| {
            match call["method"].as_str().unwrap() {
                "paranoid_getChainInfo" => CHAIN_INFO.to_owned(),
                "paranoid_getSlotsByOwner" => {
                    assert_eq!(call["params"][0], parsed(ABOUT)["owner"]);
                    SLOTS.to_owned()
                }
                "paranoid_getSlotProof" => {
                    assert_eq!(call["params"][0], parsed(ABOUT)["proof_indices"]);
                    PROOF.to_owned()
                }
                "paranoid_getHeaderByHeight" => {
                    let index = call["params"][0].as_u64().unwrap() - first;
                    let header = HEADERS.chunks_exact(212).nth(index as usize).unwrap();
                    json!({ "jsonrpc": "2.0", "id": 1, "result": hex::encode(header) }).to_string()
                }
                other => panic!("{other}"),
            }
        }),
    )
    .await;
    serve(router(Node::new(node.parse().unwrap()), Limits::default())).await
}

async fn get(url: String) -> Vec<u8> {
    let (status, _, body) = send(Method::GET, &url, Body::empty()).await;
    assert_eq!(status, StatusCode::OK, "{url}");
    body.to_vec()
}

/// Slots of the node as the relay writes them.
fn coins(slots: &Value) -> Vec<Value> {
    let slots = slots.as_array().unwrap().iter();
    slots
        .map(|slot| {
            json!({
                "slotIndex": slot["slot_index"],
                "value": slot["value"].to_string(),
                "creationId": slot["creation_id"].to_string(),
                "owner": hex::encode(Address::parse(slot["owner"].as_str().unwrap()).unwrap().0),
            })
        })
        .collect()
}

#[tokio::test]
async fn the_recorded_coins_keep_their_numbers() {
    let owner = parsed(ABOUT)["owner"].as_str().unwrap().to_owned();
    let relay = start().await;
    let body = get(format!("{relay}/v1/owners/{owner}/slots")).await;

    let expected = coins(&parsed(SLOTS)["result"]);
    assert_eq!(expected.len(), 7);
    assert_eq!(
        serde_json::from_slice::<Value>(&body).unwrap(),
        json!({ "slots": expected })
    );
}

#[tokio::test]
async fn the_recorded_proof_covers_every_coin_and_keeps_its_numbers() {
    let about = parsed(ABOUT);
    let indices = about["proof_indices"].as_array().unwrap().iter();
    let indices: Vec<String> = indices.map(Value::to_string).collect();
    let relay = start().await;
    let body = get(format!(
        "{relay}/v1/slot-proofs?indices={}",
        indices.join(",")
    ))
    .await;

    let proof = &parsed(PROOF)["result"];
    let slots = coins(&proof["slots"]);
    assert_eq!(slots, coins(&parsed(SLOTS)["result"]));
    assert_eq!(
        serde_json::from_slice::<Value>(&body).unwrap(),
        json!({
            "height": proof["height"].to_string(),
            "blockHash": parsed(CHAIN_INFO)["result"]["best_hash"],
            "logSlots": proof["log_slots"],
            "slots": slots,
            "siblings": proof["siblings"],
        })
    );
}

#[tokio::test]
async fn the_recorded_headers_come_back_byte_for_byte() {
    let about = parsed(ABOUT);
    let first = about["first_height"].as_u64().unwrap();
    let count = about["last_height"].as_u64().unwrap() - first + 1;
    assert_eq!(HEADERS.len() as u64, count * 212);

    let relay = start().await;
    let body = get(format!("{relay}/v1/headers?from={first}&count={count}")).await;
    // Not `assert_eq!`: a failure would print both ranges whole.
    assert!(body == HEADERS, "the headers differ from the recorded ones");
}

#[tokio::test]
async fn the_recorded_tip_is_passed_on() {
    let relay = start().await;
    let body = get(format!("{relay}/v1/tip")).await;

    let info = &parsed(CHAIN_INFO)["result"];
    assert_eq!(info["height"], parsed(ABOUT)["last_height"]);
    assert_eq!(
        serde_json::from_slice::<Value>(&body).unwrap(),
        json!({
            "height": info["height"].to_string(),
            "hash": info["best_hash"],
            "logSlots": info["log_slots"],
            "difficultyTarget": info["difficulty_target"],
        })
    );
}

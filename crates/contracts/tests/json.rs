//! The JSON that TypeScript reads. `codes.json` is also read by the TypeScript tests, so both sides keep the same codes.

use contracts::{BlockRef, Caveat, Check, Coin, CoinsFacts, Hash32, Reason, SlotProof, Verdict};
use serde_json::{Value, json};

#[test]
fn codes_match_the_shared_file() {
    let shared: Value = serde_json::from_str(include_str!("../codes.json")).unwrap();
    let reasons: Vec<&str> = Reason::ALL.iter().map(|code| code.code()).collect();
    let checks: Vec<&str> = Check::ALL.iter().map(|code| code.code()).collect();
    let caveats: Vec<&str> = Caveat::ALL.iter().map(|code| code.code()).collect();
    assert_eq!(shared, json!({ "reason": reasons, "check": checks, "caveat": caveats }));
}

#[test]
fn a_verdict_keeps_64_bit_numbers_as_text() {
    let block = BlockRef { height: 300_000, hash: Hash32([0xab; 32]), time: 1_798_761_600 };
    let coin = Coin { slot_index: 7, creation_id: (1 << 63) | 5, value: u64::MAX };
    let facts = CoinsFacts { address: "o1test".into(), total: u64::MAX, coins: vec![coin] };
    let verdict = Verdict::verified(block, &[Check::StateRoot], &[Caveat::CoinsMayBeWithheld], facts);
    assert_eq!(
        serde_json::to_value(&verdict).unwrap(),
        json!({
            "status": "verified",
            "reason": null,
            "block": { "height": "300000", "hash": "ab".repeat(32), "time": "1798761600" },
            "checked": ["state_root"],
            "notChecked": ["coins_may_be_withheld"],
            "facts": {
                "address": "o1test",
                "total": "18446744073709551615",
                "coins": [{ "slotIndex": 7, "creationId": "9223372036854775813", "value": "18446744073709551615" }],
            },
        })
    );
}

#[test]
fn a_slot_proof_with_a_json_number_for_an_amount_is_refused() {
    let proof = |value: Value| {
        json!({
            "height": "1", "blockHash": "00".repeat(32), "logSlots": 24, "siblings": [],
            "slots": [{ "slotIndex": 1, "value": value, "creationId": "1", "owner": "00".repeat(32) }],
        })
    };
    assert!(serde_json::from_value::<SlotProof>(proof(json!("5"))).is_ok());
    for bad in [json!(5), json!("+5"), json!("05"), json!("18446744073709551616"), json!("")] {
        assert!(serde_json::from_value::<SlotProof>(proof(bad.clone())).is_err(), "accepted {bad}");
    }
}

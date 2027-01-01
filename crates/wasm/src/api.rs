//! Requests and the verified blocks they refer to.

use chain::Address;
use contracts::{Checkpoint, Reason, SlotProof, Verdict, VerifiedBlock};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

/// Keys that may sign a checkpoint. Empty until the publisher creates one.
const CHECKPOINT_KEYS: &[[u8; 32]] = &[];

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
enum Request {
    /// Binary part: raw headers.
    VerifyHeaderChain { checkpoint: Checkpoint },
    /// Binary part: the terminal, then one raw header.
    VerifyHistoryStep {},
    ForgetChain { chain: usize },
    VerifySlots { at: BlockAt, address: String, proof: SlotProof },
    /// Binary part of every request below: the file.
    DetectDocument {},
    VerifyPaymentReceipt { at: Option<BlockAt> },
    DecodeContract {},
    DecodeVotingRecovery {},
    VerifyContractReceipt { at: Option<BlockAt> },
}

/// A block inside a chain this session has verified.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct BlockAt {
    chain: usize,
    #[serde(with = "contracts::decimal")]
    height: u64,
}

/// Verified chains of one module instance.
#[derive(Default)]
pub struct Session {
    chains: Vec<Vec<VerifiedBlock>>,
}

impl Session {
    /// Runs a framed request. A broken frame gives `{"error": …}`, never a panic.
    pub fn call(&mut self, request: &[u8]) -> String {
        let answer = match parse(request) {
            Ok((request, binary)) => self.run(request, binary),
            Err(message) => json!({ "error": message }),
        };
        answer.to_string()
    }

    fn run(&mut self, request: Request, binary: &[u8]) -> Value {
        match request {
            Request::VerifyHeaderChain { checkpoint } => {
                let (verdict, blocks) = chain::verify_header_chain(&checkpoint, CHECKPOINT_KEYS, binary);
                self.remember(&verdict, blocks)
            }
            Request::VerifyHistoryStep {} => {
                let header_at = binary.len().saturating_sub(chain::HEADER_BYTES);
                let (terminal, header) = binary.split_at(header_at);
                let (verdict, block) = history::verify_history_step(terminal, header);
                self.remember(&verdict, block.into_iter().collect())
            }
            Request::ForgetChain { chain } => {
                if let Some(blocks) = self.chains.get_mut(chain) {
                    *blocks = Vec::new();
                }
                Value::Null
            }
            Request::VerifySlots { at, address, proof } => {
                let verdict = match (self.block(&at), Address::parse(&address)) {
                    (_, Err(_)) => Verdict::rejected(Reason::Malformed),
                    (None, _) => Verdict::unverified(Reason::NoVerifiedBlock),
                    (Some(block), Ok(owner)) => chain::verify_slots(block, &owner, &proof),
                };
                json!({ "verdict": verdict })
            }
            Request::DetectDocument {} => json!({ "kind": documents::detect_document(binary) }),
            Request::VerifyPaymentReceipt { at } => {
                json!({ "verdict": documents::verify_payment_receipt(binary, at.and_then(|at| self.block(&at))) })
            }
            Request::DecodeContract {} => json!({ "verdict": documents::decode_contract(binary) }),
            Request::DecodeVotingRecovery {} => json!({ "verdict": documents::decode_voting_recovery(binary) }),
            Request::VerifyContractReceipt { at } => {
                json!({ "verdict": documents::verify_contract_receipt(binary, at.and_then(|at| self.block(&at))) })
            }
        }
    }

    fn remember<T: Serialize>(&mut self, verdict: &Verdict<T>, blocks: Vec<VerifiedBlock>) -> Value {
        if blocks.is_empty() {
            return json!({ "verdict": verdict, "chain": null, "trust": null });
        }
        let trust = json!(blocks[0].trust());
        self.chains.push(blocks);
        json!({ "verdict": verdict, "chain": self.chains.len() - 1, "trust": trust })
    }

    fn block(&self, at: &BlockAt) -> Option<&VerifiedBlock> {
        self.chains.get(at.chain)?.iter().find(|block| block.header().block.height == at.height)
    }
}

fn parse(request: &[u8]) -> Result<(Request, &[u8]), String> {
    let (len, rest) = request.split_first_chunk::<4>().ok_or("the request has no length")?;
    let len = u32::from_le_bytes(*len) as usize;
    let (json, binary) = rest.split_at_checked(len).ok_or("the request is cut short")?;
    let request = serde_json::from_slice(json).map_err(|error| error.to_string())?;
    Ok((request, binary))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn call(json: &str, binary: &[u8]) -> Value {
        let mut request = (json.len() as u32).to_le_bytes().to_vec();
        request.extend_from_slice(json.as_bytes());
        request.extend_from_slice(binary);
        serde_json::from_str(&Session::default().call(&request)).unwrap()
    }

    #[test]
    fn a_broken_request_is_an_error_and_not_a_verdict() {
        for request in [&b""[..], &[1, 0, 0], &[9, 0, 0, 0, b'{'], &[2, 0, 0, 0, b'{', b'}']] {
            let answer: Value = serde_json::from_str(&Session::default().call(request)).unwrap();
            assert!(answer["error"].is_string(), "{answer}");
            assert!(answer.get("verdict").is_none());
        }
    }

    #[test]
    fn coins_are_not_checked_against_a_block_nobody_verified() {
        let address = Address([7; 32]).to_bech32();
        let zero = "00".repeat(32);
        let request = json!({
            "op": "verify_slots", "address": address, "at": { "chain": 0, "height": "5" },
            "proof": { "height": "5", "blockHash": zero, "logSlots": 24, "slots": [], "siblings": [] },
        });
        let answer = call(&request.to_string(), &[]);
        assert_eq!(answer["verdict"]["status"], "unverified");
        assert_eq!(answer["verdict"]["reason"], "no_verified_block");
    }

    #[test]
    fn every_file_request_reaches_its_check() {
        assert_eq!(call(r#"{"op":"detect_document"}"#, b"?")["kind"], "unknown");
        let requests = [
            r#"{"op":"verify_payment_receipt","at":null}"#,
            r#"{"op":"verify_contract_receipt"}"#,
            r#"{"op":"decode_contract"}"#,
            r#"{"op":"decode_voting_recovery"}"#,
        ];
        for request in requests {
            let answer = call(request, b"?");
            assert!(answer["verdict"]["status"].is_string(), "{request}: {answer}");
        }
    }
}

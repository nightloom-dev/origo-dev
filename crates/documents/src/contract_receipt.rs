//! Contract receipts: one call of a contract, its place in the transaction tree of a block, and a recursive proof.
//!
//! The layout is the network's: a magic, the contract opening, the page of the call, the header of its block, the
//! header that starts the epoch, the index and count of the transaction, the Merkle path, for the second magic only a
//! counted list of later headers, then the length of the recursive proof and the proof, which ends the file.
//!
//! The recursive proof is not checked. The call names the hash of the header that starts its epoch, so that header
//! is compared with it.

use contracts::{Caveat, Check, ContractReceiptFacts, Hash32, Reason, Verdict, VerifiedBlock};
use noid_chain::consensus::{params::v2_active, pow::validate_pow};
use noid_chain::tx_tree::{self, TX_TREE_DEPTH};
use noid_chain::{BLOCK_HEADER_WIRE_SIZE, BlockHeader, block_id};
use noid_tx::experimental_object::{CheckedTransition, OPENING_BYTES, ObjectOpening};
use noid_tx::{TX_BODY_WIRE_SIZE, TxPage, hash_paged_spend};

use crate::contract::{facts, parse_opening};
use crate::receipt::{Input, file_bytes, tie};

const MAGIC: &[u8; 8] = b"O1OBJRC4";
const DESCENDANT_MAGIC: &[u8; 8] = b"O1OBJRC5";
/// The largest file the network writes: 42 later headers and a proof of 1 100 000 bytes.
const MAX_BYTES: usize = 1_110_624;
const MAX_TERMINAL_BYTES: usize = 1_100_000;
const MAX_DESCENDANTS: u16 = 42;

struct Receipt {
    opening: ObjectOpening,
    page: TxPage,
    header: BlockHeader,
    epoch_start: BlockHeader,
    tx_index: u16,
    tx_count: u16,
    path: [[u8; 32]; TX_TREE_DEPTH],
    /// Headers that link the block of the call to the later block the recursive proof ends at.
    descendants: Vec<BlockHeader>,
}

pub(crate) fn is_contract_receipt(file: &[u8]) -> bool {
    file_bytes(file, MAX_BYTES).is_ok_and(|bytes| {
        [MAGIC, DESCENDANT_MAGIC].iter().any(|magic| {
            bytes
                .strip_prefix(*magic)
                .is_some_and(|rest| !rest.is_empty())
        })
    })
}

/// Checks a contract call and its place in the block. The recursive proof is never checked.
pub fn verify_contract_receipt(
    file: &[u8],
    block: Option<&VerifiedBlock>,
) -> Verdict<ContractReceiptFacts> {
    let checked = parse(file).and_then(|receipt| {
        let (call, tx_id) = check(&receipt)?;
        Ok((receipt, call, tx_id))
    });
    let (receipt, call, tx_id) = match checked {
        Ok(checked) => checked,
        Err(Reason::UnsupportedVersion) => return Verdict::unverified(Reason::UnsupportedVersion),
        Err(reason) => return Verdict::rejected(reason),
    };
    let facts = ContractReceiptFacts {
        tx_id: Hash32(tx_id),
        claimed_height: receipt.header.height,
        before: facts(&receipt.opening),
        after: (!call.terminal).then(|| facts(&receipt.opening.successor(call.next))),
    };
    let id = block_id(&receipt.header);
    // The hash covers every field of the header.
    let named = block.map(VerifiedBlock::header).is_some_and(|verified| {
        verified.block.height == receipt.header.height && verified.block.hash.0 == id
    });
    tie(
        block,
        named,
        &[
            Check::DocumentForm,
            Check::ContractAddress,
            Check::ContractCall,
            Check::Inclusion,
        ],
        &[Caveat::RecursiveProofNotChecked],
        facts,
    )
}

fn header(input: &mut Input) -> Result<BlockHeader, Reason> {
    BlockHeader::from_bytes(input.take(BLOCK_HEADER_WIRE_SIZE)?).map_err(|_| Reason::Malformed)
}

/// Reads the whole file; nothing is judged beyond its form.
fn parse(file: &[u8]) -> Result<Receipt, Reason> {
    let bytes = file_bytes(file, MAX_BYTES)?;
    let mut input = Input(&bytes);
    let magic = input.array::<8>()?;
    if magic != *MAGIC && magic != *DESCENDANT_MAGIC {
        return Err(Reason::Malformed);
    }
    let opening = parse_opening(input.take(OPENING_BYTES)?)?;
    let page = TxPage::from_bytes(input.take(TX_BODY_WIRE_SIZE)?).map_err(|_| Reason::Malformed)?;
    let block_header = header(&mut input)?;
    let epoch_start = header(&mut input)?;
    let tx_index = u16::from_le_bytes(input.array()?);
    let tx_count = u16::from_le_bytes(input.array()?);
    let path = input.path()?;
    let mut descendants = Vec::new();
    if magic == *DESCENDANT_MAGIC {
        let count = u16::from_le_bytes(input.array()?);
        if !(1..=MAX_DESCENDANTS).contains(&count) {
            return Err(Reason::Malformed);
        }
        for _ in 0..count {
            descendants.push(header(&mut input)?);
        }
    }
    let terminal = u32::from_le_bytes(input.array()?) as usize;
    if !(1..=MAX_TERMINAL_BYTES).contains(&terminal) || terminal != input.0.len() {
        return Err(Reason::Malformed);
    }
    Ok(Receipt {
        opening,
        page,
        header: block_header,
        epoch_start,
        tx_index,
        tx_count,
        path,
        descendants,
    })
}

/// Everything that can be checked without the chain. Returns what the call did and its transaction id.
fn check(receipt: &Receipt) -> Result<(CheckedTransition, [u8; 32]), Reason> {
    // Contracts do not exist before the second protocol version.
    if !v2_active(receipt.header.height) {
        return Err(Reason::ContractCall);
    }
    let call = receipt
        .opening
        .check_call(&receipt.page, receipt.header.height)
        .map_err(|_| Reason::ContractCall)?;
    let tx_id = included(receipt)?;
    if block_id(&receipt.epoch_start) != receipt.page.body.epoch_anchor {
        return Err(Reason::BrokenChain);
    }
    let mut parent = &receipt.header;
    for child in &receipt.descendants {
        if parent.height.checked_add(1) != Some(child.height)
            || child.prev_block_hash != block_id(parent)
        {
            return Err(Reason::BrokenChain);
        }
        validate_pow(child).map_err(|_| Reason::ProofOfWork)?;
        parent = child;
    }
    Ok((call, tx_id))
}

/// The id of the call, if the transaction tree of its block holds it.
fn included(receipt: &Receipt) -> Result<[u8; 32], Reason> {
    let tx_id = hash_paged_spend(std::slice::from_ref(&receipt.page))
        .map_err(|_| Reason::ContractCall)?
        .0;
    if !tx_tree::verify_path(
        tx_id,
        &receipt.path,
        receipt.tx_index.into(),
        receipt.tx_count.into(),
        receipt.header.tx_root,
    ) {
        return Err(Reason::MerklePath);
    }
    Ok(tx_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use contracts::{DocumentKind, Status};

    /// A real test network receipt is from a block below the activation height of the main network, so the whole
    /// check refuses it. Its form, call and inclusion are still the network's own.
    #[test]
    fn a_receipt_of_the_test_network_is_read_and_its_call_is_in_the_block() {
        let text: String = include_str!("../tests/fixtures/contract_receipt_head.hex")
            .split_whitespace()
            .collect();
        let mut file = hex::decode(text).unwrap();
        assert_eq!(file.len(), 1714);
        // The real proof is almost a megabyte and is not read.
        file.extend(4u32.to_le_bytes());
        file.extend(*b"stub");

        assert_eq!(crate::detect_document(&file), DocumentKind::ContractReceipt);
        let receipt = parse(&file).unwrap();
        assert_eq!(receipt.header.height, 16);
        assert!(receipt.descendants.is_empty());
        receipt
            .opening
            .check_call(&receipt.page, receipt.header.height)
            .unwrap();
        included(&receipt).unwrap();
        assert_eq!(
            block_id(&receipt.epoch_start),
            receipt.page.body.epoch_anchor
        );

        let verdict = verify_contract_receipt(&file, None);
        assert_eq!(
            (verdict.status, verdict.reason),
            (Status::Rejected, Some(Reason::ContractCall))
        );
    }
}

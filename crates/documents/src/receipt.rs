//! Payment receipts: one transfer, its place in the transaction tree of a block, and a readable summary.
//!
//! The layout is the wallet's: a marker byte, the pages of the transfer, the Merkle path, the claimed root and height,
//! then the summary. Numbers are little-endian, variable fields start with a 64-bit length, nothing may follow.

use contracts::{
    Caveat, Check, Hash32, PaymentFacts, PaymentOutput, Reason, Trust, Verdict, VerifiedBlock,
};
use noid_chain::consensus::params::CONSENSUS_FINALITY_DEPTH;
use noid_chain::tx_tree::{self, TX_TREE_DEPTH};
use noid_tx::{PAGED_SPEND_INTENT_MARKER, PagedSpendIntent, TxPage, validate_paged_spend};

const MARKER: u8 = 0x02;
/// The largest receipt, counted in bytes of the receipt itself and not of its hex text.
const MAX_BYTES: usize = 128 * 1024;
/// Transfers of tokens, trades and NFTs start with their own magic and follow other rules.
const OTHER_KINDS: [&[u8]; 3] = [b"NPR1", b"NTR1", b"NAR1"];

/// The bytes of a file that is either the document itself, at most `max` long, or its hex text.
pub(crate) fn file_bytes(file: &[u8], max: usize) -> Result<Vec<u8>, Reason> {
    // A binary document has a byte that is neither a hex digit nor a space, so it is never taken for text.
    if !file
        .iter()
        .all(|byte| byte.is_ascii_hexdigit() || byte.is_ascii_whitespace())
    {
        return if file.len() > max {
            Err(Reason::TooLarge)
        } else {
            Ok(file.to_vec())
        };
    }
    let digits: Vec<u8> = file
        .iter()
        .copied()
        .filter(|byte| !byte.is_ascii_whitespace())
        .take(2 * max + 1)
        .collect();
    if digits.len() > 2 * max {
        return Err(Reason::TooLarge);
    }
    hex::decode(digits).map_err(|_| Reason::Malformed)
}

/// The marker alone is one byte in 256 of any file, so the start of the transfer is looked at too.
pub(crate) fn is_payment_receipt(file: &[u8]) -> bool {
    file_bytes(file, MAX_BYTES).is_ok_and(|bytes| {
        let mut input = Input(&bytes);
        input.array() == Ok([MARKER])
            // The length of the transfer is not judged here: a wrong one is for the check to reject.
            && input.u64().is_ok()
            && (input.0.first() == Some(&PAGED_SPEND_INTENT_MARKER)
                || OTHER_KINDS.iter().any(|magic| input.0.starts_with(magic)))
    })
}

/// Without a block the best result is `well_formed`; with the block at the claimed height it can be `verified`.
pub fn verify_payment_receipt(file: &[u8], block: Option<&VerifiedBlock>) -> Verdict<PaymentFacts> {
    let (facts, claimed_root) = match check(file) {
        Ok(checked) => checked,
        Err(Reason::NotSupportedHere) => return Verdict::unverified(Reason::NotSupportedHere),
        Err(reason) => return Verdict::rejected(reason),
    };
    let named = block.map(VerifiedBlock::header).is_some_and(|header| {
        header.block.height == facts.claimed_height
            && header.tx_root == claimed_root
            && header.block.time == facts.claimed_time
    });
    tie(
        block,
        named,
        &[Check::DocumentForm, Check::Inclusion],
        &[],
        facts,
    )
}

/// The verdict of a receipt that holds together by itself: `verified` if `block` is the one it names (`named`).
/// `unchecked` is what stays unproven in either case.
pub(crate) fn tie<T>(
    block: Option<&VerifiedBlock>,
    named: bool,
    checked: &[Check],
    unchecked: &[Caveat],
    facts: T,
) -> Verdict<T> {
    let mut caveats = vec![Caveat::MayBeSpent];
    caveats.extend(unchecked);
    let untied = |reason, mut caveats: Vec<Caveat>, facts| {
        caveats.push(Caveat::MainChainNotChecked);
        Verdict::well_formed(reason, checked, &caveats, facts)
    };
    let Some(block) = block else {
        return untied(Reason::NoVerifiedBlock, caveats, facts);
    };
    if !named {
        // Not a forgery by itself: the receipt may come from a branch that lost.
        return untied(Reason::BlockMismatch, caveats, facts);
    }
    let header = block.header();
    let shallow = header.confirmations < CONSENSUS_FINALITY_DEPTH;
    let trusted = matches!(block.trust(), Trust::Checkpoint { .. });
    caveats.extend(shallow.then_some(Caveat::BlockNotFinal));
    caveats.extend(trusted.then_some(Caveat::TrustsCheckpoint));
    let checked = [checked, &[Check::MainChain]].concat();
    Verdict::verified(header.block, &checked, &caveats, facts)
}

/// Everything that can be checked without the chain. Returns the facts and the transaction root they rest on.
fn check(file: &[u8]) -> Result<(PaymentFacts, Hash32), Reason> {
    let bytes = file_bytes(file, MAX_BYTES)?;
    let mut input = Input(&bytes);
    if input.array::<1>()? != [MARKER] {
        return Err(Reason::Malformed);
    }
    let paged_spend = input.list(1)?;
    if OTHER_KINDS
        .iter()
        .any(|magic| paged_spend.starts_with(magic))
    {
        return Err(Reason::NotSupportedHere);
    }
    let tx_index = u16::from_le_bytes(input.array()?);
    let tx_count = u16::from_le_bytes(input.array()?);
    let path = input.path()?;
    let claimed_root = input.array()?;
    let claimed_height = input.u64()?;

    // The summary is kept as bytes: it has to equal the one the pages give, byte for byte.
    let from_summary = input.0;
    input.array::<32>()?;
    input.list(4 + 32)?;
    input.list(4 + 8 + 32)?;
    input.u64()?;
    let summary = &from_summary[..from_summary.len() - input.0.len()];
    let confirmed_height = input.u64()?;
    let claimed_time = input.u64()?;
    if !input.0.is_empty() {
        return Err(Reason::Malformed);
    }

    let intent = PagedSpendIntent::from_bytes(paged_spend).map_err(|_| Reason::Malformed)?;
    if !intent.authorization_bytes.is_empty() {
        return Err(Reason::Malformed);
    }
    let spend = validate_paged_spend(&intent.pages).map_err(|_| Reason::Malformed)?;
    let tx_id = spend.logical_txid.0;
    if summary != summary_of(&intent.pages, tx_id, spend.fee) || confirmed_height != claimed_height
    {
        return Err(Reason::SummaryMismatch);
    }
    // The whole transfer is one leaf of the tree, however many pages it has.
    if !tx_tree::verify_path(tx_id, &path, tx_index.into(), tx_count.into(), claimed_root) {
        return Err(Reason::MerklePath);
    }

    let facts = PaymentFacts {
        tx_id: Hash32(tx_id),
        // One owner pays for all inputs of a transfer.
        from: vec![spend.input_owner.to_bech32()],
        outputs: intent
            .pages
            .iter()
            .flat_map(|page| page.body.live_outputs())
            .map(|(_, output)| PaymentOutput {
                slot_index: output.slot_index,
                to: output.owner.to_bech32(),
                value: output.amount,
            })
            .collect(),
        fee: spend.fee,
        claimed_height,
        claimed_time,
    };
    Ok((facts, Hash32(claimed_root)))
}

/// The summary a receipt of these pages must carry, without the block height and time.
fn summary_of(pages: &[TxPage], tx_id: [u8; 32], fee: u64) -> Vec<u8> {
    let mut out = tx_id.to_vec();
    let inputs: Vec<_> = pages
        .iter()
        .flat_map(|page| {
            page.body
                .live_inputs()
                .map(|(_, input)| (input.slot_index, page.body.input_owner))
        })
        .collect();
    out.extend((inputs.len() as u64).to_le_bytes());
    for (slot, owner) in inputs {
        out.extend(slot.to_le_bytes());
        out.extend(owner.0);
    }
    let outputs: Vec<_> = pages
        .iter()
        .flat_map(|page| page.body.live_outputs())
        .collect();
    out.extend((outputs.len() as u64).to_le_bytes());
    for (_, output) in outputs {
        out.extend(output.slot_index.to_le_bytes());
        out.extend(output.amount.to_le_bytes());
        out.extend(output.owner.0);
    }
    out.extend(fee.to_le_bytes());
    out
}

/// What is left of a file being read. Running out of bytes is `malformed`; nothing is allocated from a length.
pub(crate) struct Input<'a>(pub(crate) &'a [u8]);

impl<'a> Input<'a> {
    pub(crate) fn take(&mut self, len: usize) -> Result<&'a [u8], Reason> {
        let (head, tail) = self.0.split_at_checked(len).ok_or(Reason::Malformed)?;
        self.0 = tail;
        Ok(head)
    }

    pub(crate) fn array<const N: usize>(&mut self) -> Result<[u8; N], Reason> {
        self.take(N)?.try_into().map_err(|_| Reason::Malformed)
    }

    /// The siblings of one leaf of the transaction tree.
    pub(crate) fn path(&mut self) -> Result<[[u8; 32]; TX_TREE_DEPTH], Reason> {
        let mut path = [[0; 32]; TX_TREE_DEPTH];
        for sibling in &mut path {
            *sibling = self.array()?;
        }
        Ok(path)
    }

    fn u64(&mut self) -> Result<u64, Reason> {
        self.array().map(u64::from_le_bytes)
    }

    /// A 64-bit count and that many items of `size` bytes.
    fn list(&mut self, size: usize) -> Result<&'a [u8], Reason> {
        let count = usize::try_from(self.u64()?).map_err(|_| Reason::Malformed)?;
        self.take(count.checked_mul(size).ok_or(Reason::Malformed)?)
    }
}

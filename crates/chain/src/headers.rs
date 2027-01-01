//! A range of raw headers, checked against one block of a signed checkpoint.

use contracts::{BlockRef, Caveat, Check, Checkpoint, Hash32, HeaderFacts, Reason, Trust, Verdict, VerifiedBlock};
use noid_chain::consensus::header::{asert_anchor_height, validate_header_timeless_prehashed_parent};
use noid_chain::consensus::params::MEDIAN_TIME_BLOCKS;
use noid_chain::consensus::{finalized_expansion_window, ConsensusError};
use noid_chain::BlockHeader;

use crate::{checkpoint, CONTEXT_HEADERS, HEADER_BYTES};

/// Checks a contiguous, ascending range of raw headers that contains a block of a signed checkpoint.
///
/// Headers up to the highest such block are proven by hash links alone; headers above it pass every network rule.
/// On success the verdict names the newest block, and every block of the range is returned, oldest first.
pub fn verify_header_chain(
    checkpoint: &Checkpoint,
    trusted_keys: &[[u8; 32]],
    headers: &[u8],
) -> (Verdict<BlockRef>, Vec<VerifiedBlock>) {
    match check(checkpoint, trusted_keys, headers) {
        Ok(accepted) => accepted,
        Err(reason) => (Verdict::rejected(reason), Vec::new()),
    }
}

fn check(
    checkpoint: &Checkpoint,
    trusted_keys: &[[u8; 32]],
    bytes: &[u8],
) -> Result<(Verdict<BlockRef>, Vec<VerifiedBlock>), Reason> {
    checkpoint::check(checkpoint, trusted_keys)?;
    if bytes.is_empty() || !bytes.len().is_multiple_of(HEADER_BYTES) {
        return Err(Reason::Malformed);
    }
    let headers = bytes
        .chunks_exact(HEADER_BYTES)
        .map(BlockHeader::from_bytes)
        .collect::<Result<Vec<_>, _>>()
        .map_err(|_| Reason::Malformed)?;
    let ids: Vec<[u8; 32]> = headers.iter().map(noid_chain::block_id).collect();

    // Where each block of the checkpoint would stand in a contiguous range. The links below prove contiguity.
    let first = headers[0].height;
    let named: Vec<_> = checkpoint
        .entries
        .iter()
        .filter_map(|entry| {
            let index = usize::try_from(entry.height.checked_sub(first)?).ok()?;
            (index < headers.len()).then_some((index, entry))
        })
        .collect();
    // Heights increase along the list, so the last one is the highest.
    let &(anchor, entry) = named.last().ok_or(Reason::CheckpointMismatch)?;

    for index in 1..=anchor {
        let (parent, header) = (&headers[index - 1], &headers[index]);
        if header.prev_block_hash != ids[index - 1] || parent.height.checked_add(1) != Some(header.height) {
            return Err(Reason::BrokenChain);
        }
    }
    if named.iter().any(|&(index, entry)| ids[index] != entry.hash.0) {
        return Err(Reason::CheckpointMismatch);
    }

    let above = anchor + 1..headers.len();
    // The rules look back from the checkpoint block; a shorter range cannot be checked above it.
    if !above.is_empty() && (anchor as u64) < entry.height.min(CONTEXT_HEADERS - 1) {
        return Err(Reason::Malformed);
    }
    for index in above.clone() {
        check_rules(&headers[..=index], ids[index - 1])?;
    }

    let trust = Trust::Checkpoint {
        publisher: checkpoint.publisher.clone(),
        published_at: checkpoint.published_at,
        height: entry.height,
    };
    let tip = headers.len() - 1;
    let blocks: Vec<VerifiedBlock> = headers
        .iter()
        .zip(ids)
        .enumerate()
        .map(|(index, (header, id))| {
            let facts = HeaderFacts {
                block: BlockRef { height: header.height, hash: Hash32(id), time: header.timestamp },
                state_root: Hash32(header.state_root),
                tx_root: Hash32(header.tx_root),
                log_slots: header.log_slots,
                confirmations: (tip - index) as u64,
            };
            VerifiedBlock::from_checked_header(facts, trust.clone())
        })
        .collect();

    let newest = blocks[tip].header().block;
    let mut checked = vec![Check::CheckpointSignature, Check::HeaderLinks];
    let mut caveats = vec![Caveat::NewerBlocksMayBeWithheld, Caveat::TrustsCheckpoint];
    if !above.is_empty() {
        checked.push(Check::HeaderRules);
    }
    // The publisher names only final blocks; anything newer than that may still be replaced.
    if tip > anchor {
        caveats.push(Caveat::BlockNotFinal);
    }
    Ok((Verdict::verified(newest, &checked, &caveats, newest), blocks))
}

/// Applies every rule of the node to the last header of `headers`, which holds the context before it.
fn check_rules(headers: &[BlockHeader], parent_id: [u8; 32]) -> Result<(), Reason> {
    let [context @ .., header] = headers else {
        return Err(Reason::Malformed);
    };
    let parent = context.last().ok_or(Reason::Malformed)?;
    let first = context[0].height;
    // The caller has checked the links and the length of the context, so these heights are in the range.
    let at = |height: u64| usize::try_from(height - first).map_err(|_| Reason::Malformed);

    let timestamps: Vec<u64> =
        context[context.len().saturating_sub(MEDIAN_TIME_BLOCKS)..].iter().map(|h| h.timestamp).collect();
    let counts: Vec<u64> = match finalized_expansion_window(parent.height) {
        Some((start, end)) => context[at(start)?..=at(end)?].iter().map(|h| h.active_slot_count).collect(),
        None => Vec::new(),
    };
    let asert = &context[at(asert_anchor_height(parent.height))?];

    validate_header_timeless_prehashed_parent(
        header,
        parent,
        parent_id,
        &timestamps,
        &counts,
        asert.height,
        asert.timestamp,
        &asert.difficulty_target,
    )
    .map_err(|error| match error {
        ConsensusError::BadParentHash | ConsensusError::BadHeight => Reason::BrokenChain,
        ConsensusError::InvalidPoW => Reason::ProofOfWork,
        ConsensusError::BadDifficultyTarget => Reason::DifficultyTarget,
        ConsensusError::BadTimestamp => Reason::HeaderTime,
        ConsensusError::BadLogSlotsExpansion => Reason::SlotSpace,
        // The other errors belong to block bodies; header validation does not return them.
        _ => Reason::Malformed,
    })
}

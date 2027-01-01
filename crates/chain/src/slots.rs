//! The coins of an address, proven against the state root of a verified block.

use contracts::{Caveat, Check, Coin, CoinsFacts, Reason, SlotProof, SlotRecord, Trust, Verdict, VerifiedBlock};
use noid_chain::consensus::params::CONSENSUS_FINALITY_DEPTH;
use noid_chain::exact_state_hash::slot_leaf_hash;
use noid_chain::sparse_merkle::reconstruct_root;
use noid_chain::SlotValue;
use noid_poseidon2b::primitives::Address;

/// The largest proof a node builds.
const MAX_SLOTS: usize = 128;

/// Recomputes the state root from the slots and compares it with the verified block.
///
/// The root is taken from `block` only. Every slot must be a live coin of `owner`.
pub fn verify_slots(block: &VerifiedBlock, owner: &Address, proof: &SlotProof) -> Verdict<CoinsFacts> {
    match check(block, owner, proof) {
        // An empty list proves nothing and contradicts nothing: it is only what the server says.
        Ok(facts) if facts.coins.is_empty() => Verdict::well_formed(
            Reason::NoCoinsNamed,
            &[],
            &[Caveat::CoinsMayBeWithheld, Caveat::NewerBlocksMayBeWithheld],
            facts,
        ),
        Ok(facts) => {
            let header = block.header();
            let mut caveats = vec![Caveat::CoinsMayBeWithheld, Caveat::NewerBlocksMayBeWithheld];
            if header.confirmations < CONSENSUS_FINALITY_DEPTH {
                caveats.push(Caveat::BlockNotFinal);
            }
            if matches!(block.trust(), Trust::Checkpoint { .. }) {
                caveats.push(Caveat::TrustsCheckpoint);
            }
            Verdict::verified(header.block, &[Check::StateRoot, Check::Ownership], &caveats, facts)
        }
        Err(reason) => Verdict::rejected(reason),
    }
}

fn check(block: &VerifiedBlock, owner: &Address, proof: &SlotProof) -> Result<CoinsFacts, Reason> {
    let header = block.header();
    if proof.height != header.block.height
        || proof.block_hash != header.block.hash
        || proof.log_slots != header.log_slots
    {
        return Err(Reason::BlockMismatch);
    }
    if proof.slots.len() > MAX_SLOTS {
        return Err(Reason::TooLarge);
    }
    if proof.slots.is_empty() {
        // Siblings of nothing are not an empty answer.
        return if proof.siblings.is_empty() {
            Ok(CoinsFacts { address: owner.to_bech32(), total: 0, coins: Vec::new() })
        } else {
            Err(Reason::Malformed)
        };
    }

    let indices: Vec<u32> = proof.slots.iter().map(|slot| slot.slot_index).collect();
    let in_range = indices.iter().all(|&index| u64::from(index).checked_shr(header.log_slots) == Some(0));
    if !in_range || !indices.windows(2).all(|pair| pair[0] < pair[1]) {
        return Err(Reason::SlotIndices);
    }

    let leaves = proof.slots.iter().map(|slot| leaf(owner, slot)).collect::<Result<Vec<_>, _>>()?;
    let siblings: Vec<[u8; 32]> = proof.siblings.iter().map(|sibling| sibling.0).collect();
    // Indices are valid by now, so what is left to fail is the number of siblings.
    let root = reconstruct_root(&indices, &leaves, &siblings, header.log_slots).map_err(|_| Reason::Malformed)?;
    if root != header.state_root.0 {
        return Err(Reason::StateRoot);
    }

    let total = proof.slots.iter().try_fold(0u64, |sum, slot| sum.checked_add(slot.value)).ok_or(Reason::Malformed)?;
    let coins = proof
        .slots
        .iter()
        .map(|slot| Coin { slot_index: slot.slot_index, creation_id: slot.creation_id, value: slot.value })
        .collect();
    Ok(CoinsFacts { address: owner.to_bech32(), total, coins })
}

/// The tree leaf of a slot that holds a coin of `owner`.
fn leaf(owner: &Address, slot: &SlotRecord) -> Result<[u8; 32], Reason> {
    let value = SlotValue::with_owner_fields(slot.value, slot.creation_id, Address(slot.owner.0).as_fields());
    // An empty slot has no owner, even when the address asked about is all zeros.
    if value.is_empty() || slot.owner.0 != owner.0 {
        return Err(Reason::OwnerMismatch);
    }
    Ok(slot_leaf_hash(value))
}

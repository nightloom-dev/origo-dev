//! One verdict for every check.

use crate::{Hash32, decimal};
use serde::Serialize;

/// The outcome of a check.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    /// Computed on this device and tied to a verified block.
    Verified,
    /// Correct by itself, not tied to the main chain.
    WellFormed,
    /// Not checked; `reason` says why. This is not a forgery.
    Unverified,
    /// The data contradicts itself or the chain; `reason` says where.
    Rejected,
}

macro_rules! codes {
    ($(#[$meta:meta])* $name:ident { $($(#[$doc:meta])* $variant:ident = $code:literal,)+ }) => {
        $(#[$meta])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
        pub enum $name { $($(#[$doc])* #[serde(rename = $code)] $variant,)+ }

        impl $name {
            pub const ALL: &'static [Self] = &[$(Self::$variant,)+];

            pub const fn code(self) -> &'static str {
                match self { $(Self::$variant => $code,)+ }
            }
        }
    };
}

codes! {
    /// Why a check did not end in `verified`. The code is stable: the site and the package map it to text.
    Reason {
        /// Too few or too many bytes, or a field that cannot be read.
        Malformed = "malformed",
        /// The input is larger than the network allows.
        TooLarge = "too_large",
        /// The format or protocol version is not known to this build.
        UnsupportedVersion = "unsupported_version",
        /// The checkpoint is signed by a key that is not trusted, or the signature is wrong.
        CheckpointSignature = "checkpoint_signature",
        /// The headers do not contain the block named by the checkpoint.
        CheckpointMismatch = "checkpoint_mismatch",
        /// A header does not point to the one before it.
        BrokenChain = "broken_chain",
        /// The proof of work of a header is above its target.
        ProofOfWork = "proof_of_work",
        /// The difficulty target of a header is not the one the rules give.
        DifficultyTarget = "difficulty_target",
        /// The time of a header is not after the median of the blocks before it.
        HeaderTime = "header_time",
        /// The slot space of a header grew, or did not grow, against the rules.
        SlotSpace = "slot_space",
        /// The data belongs to another block than the verified one.
        BlockMismatch = "block_mismatch",
        /// The recomputed state root differs from the verified block: an amount, an owner, a coin id or a sibling was changed.
        StateRoot = "state_root",
        /// A slot of the proof belongs to another address.
        OwnerMismatch = "owner_mismatch",
        /// Slot indices are not strictly increasing or are out of range.
        SlotIndices = "slot_indices",
        /// The transaction is not in the block the receipt names.
        MerklePath = "merkle_path",
        /// The readable summary of a receipt differs from its transaction.
        SummaryMismatch = "summary_mismatch",
        /// No verified block was given, so the link to the main chain is not checked.
        NoVerifiedBlock = "no_verified_block",
        /// The contract data does not match its commitment or address.
        ContractCommitment = "contract_commitment",
        /// The contract call breaks the rules of the contract.
        ContractCall = "contract_call",
        /// The recursive proof is wrong.
        RecursiveProof = "recursive_proof",
        /// This device or build cannot run the check.
        NotSupportedHere = "not_supported_here",
        /// The check is not implemented yet.
        NotImplemented = "not_implemented",
        /// The server named no coins of the address, so there was nothing to compare with the state.
        NoCoinsNamed = "no_coins_named",
    }
}

codes! {
    /// What was computed on the device.
    Check {
        CheckpointSignature = "checkpoint_signature",
        HistoryStep = "history_step",
        HeaderLinks = "header_links",
        HeaderRules = "header_rules",
        StateRoot = "state_root",
        Ownership = "ownership",
        DocumentForm = "document_form",
        Inclusion = "inclusion",
        MainChain = "main_chain",
        ContractAddress = "contract_address",
        ContractCall = "contract_call",
        RecursiveProof = "recursive_proof",
    }
}

codes! {
    /// What the verdict does not prove. Always shown next to it.
    Caveat {
        /// The server could leave coins out.
        CoinsMayBeWithheld = "coins_may_be_withheld",
        /// The server could hide newer blocks.
        NewerBlocksMayBeWithheld = "newer_blocks_may_be_withheld",
        /// The block is less than 18 blocks deep and may still be replaced.
        BlockNotFinal = "block_not_final",
        /// The history before the checkpoint rests on the word of its publisher.
        TrustsCheckpoint = "trusts_checkpoint",
        /// The link to the main chain is not checked.
        MainChainNotChecked = "main_chain_not_checked",
        /// A receipt does not say whether the coin is still unspent.
        MayBeSpent = "may_be_spent",
        /// The recursive proof inside the document is not checked.
        RecursiveProofNotChecked = "recursive_proof_not_checked",
    }
}

/// A block as it is shown to a person.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct BlockRef {
    #[serde(with = "decimal")]
    pub height: u64,
    pub hash: Hash32,
    /// Seconds since the Unix epoch. The age is computed by the caller: the core has no clock.
    #[serde(with = "decimal")]
    pub time: u64,
}

/// The result of a check. `facts` may be present in any status; only `verified` makes them proven.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Verdict<T> {
    pub status: Status,
    pub reason: Option<Reason>,
    pub block: Option<BlockRef>,
    pub checked: Vec<Check>,
    pub not_checked: Vec<Caveat>,
    pub facts: Option<T>,
}

impl<T> Verdict<T> {
    fn with(status: Status, reason: Option<Reason>, facts: Option<T>) -> Self {
        Self { status, reason, block: None, checked: Vec::new(), not_checked: Vec::new(), facts }
    }

    /// Proven against `block`.
    pub fn verified(block: BlockRef, checked: &[Check], not_checked: &[Caveat], facts: T) -> Self {
        Self {
            block: Some(block),
            checked: checked.to_vec(),
            not_checked: not_checked.to_vec(),
            ..Self::with(Status::Verified, None, Some(facts))
        }
    }

    /// Correct by itself; `reason` says why it is not tied to the chain.
    pub fn well_formed(reason: Reason, checked: &[Check], not_checked: &[Caveat], facts: T) -> Self {
        Self {
            checked: checked.to_vec(),
            not_checked: not_checked.to_vec(),
            ..Self::with(Status::WellFormed, Some(reason), Some(facts))
        }
    }

    pub fn unverified(reason: Reason) -> Self {
        Self::with(Status::Unverified, Some(reason), None)
    }

    pub fn rejected(reason: Reason) -> Self {
        Self::with(Status::Rejected, Some(reason), None)
    }
}

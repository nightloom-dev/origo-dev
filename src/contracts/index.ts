// Contracts between modules: types and interfaces. Modules reach each other only through this file.
// The verdict types mirror the Rust crate `contracts`; the lists of codes are compared with its `codes.json` in tests.
// Every 64-bit number is a bigint. A `number` is used only for slot indices, counts and sizes.

export type Status = 'verified' | 'well_formed' | 'unverified' | 'rejected';

/** Why a check did not end in `verified`. */
export const REASONS = [
  'malformed',
  'too_large',
  'unsupported_version',
  'checkpoint_signature',
  'checkpoint_mismatch',
  'broken_chain',
  'proof_of_work',
  'difficulty_target',
  'header_time',
  'slot_space',
  'block_mismatch',
  'state_root',
  'owner_mismatch',
  'slot_indices',
  'merkle_path',
  'summary_mismatch',
  'no_verified_block',
  'contract_commitment',
  'contract_call',
  'recursive_proof',
  'not_supported_here',
  'not_implemented',
  'no_coins_named',
] as const;
export type Reason = (typeof REASONS)[number];

/** What was computed on the device. */
export const CHECKS = [
  'checkpoint_signature',
  'history_step',
  'header_links',
  'header_rules',
  'state_root',
  'ownership',
  'document_form',
  'inclusion',
  'main_chain',
  'contract_address',
  'contract_call',
  'recursive_proof',
] as const;
export type Check = (typeof CHECKS)[number];

/** What the verdict does not prove. Always shown next to it. */
export const CAVEATS = [
  'coins_may_be_withheld',
  'newer_blocks_may_be_withheld',
  'block_not_final',
  'trusts_checkpoint',
  'main_chain_not_checked',
  'may_be_spent',
  'recursive_proof_not_checked',
] as const;
export type Caveat = (typeof CAVEATS)[number];

export interface BlockRef {
  height: bigint;
  /** 64 lowercase hex digits. */
  hash: string;
  /** Seconds since the Unix epoch. */
  time: bigint;
}

export interface Verdict<T> {
  status: Status;
  reason: Reason | null;
  block: BlockRef | null;
  checked: Check[];
  notChecked: Caveat[];
  /** Proven only when `status` is `verified`. */
  facts: T | null;
}

export type Trust =
  | { kind: 'checkpoint'; publisher: string; publishedAt: bigint; height: bigint }
  | { kind: 'history_step'; height: bigint };

export interface Checkpoint {
  publisher: string;
  publishedAt: bigint;
  entries: { height: bigint; hash: string }[];
  signature: string;
}

export interface SlotProof {
  height: bigint;
  blockHash: string;
  logSlots: number;
  slots: { slotIndex: number; value: bigint; creationId: bigint; owner: string }[];
  siblings: string[];
}

export interface Coin {
  slotIndex: number;
  creationId: bigint;
  /** In micro-NOID: 1 NOID is 1 000 000. */
  value: bigint;
}

export interface CoinsFacts {
  address: string;
  total: bigint;
  coins: Coin[];
}

/** The steps of a check of the newest block, in the order they finish. */
export const TIP_STAGES = ['tip', 'checkpoint', 'headers', 'verified'] as const;
export type TipStage = (typeof TIP_STAGES)[number];

export interface TipResult {
  /** The newest block the server showed. */
  block: Verdict<BlockRef>;
  trust: Trust | null;
  /** The height the server calls its tip. A claim, not a fact. */
  serverTip: bigint;
  /** What the check took on this device: measured, never estimated. */
  cost: { headers: number; bytes: number; milliseconds: number };
}

export type DocumentKind = 'payment_receipt' | 'contract' | 'voting_recovery' | 'contract_receipt' | 'unknown';

export interface PaymentFacts {
  txId: string;
  from: string[];
  outputs: { slotIndex: number; to: string; value: bigint }[];
  fee: bigint;
  claimedHeight: bigint;
  claimedTime: bigint;
}

export interface ContractFacts {
  address: string;
  /** The name of a known template; `null` means "show `rules` and do not guess". */
  template: string | null;
  parties: string[];
  unlockHeight: bigint | null;
  rules: { op: string; args: string[] }[];
}

export interface VotingFacts {
  contract: ContractFacts;
  unlockHeight: bigint;
  returnAddress: string;
}

export interface ContractReceiptFacts {
  txId: string;
  claimedHeight: bigint;
  before: ContractFacts;
  after: ContractFacts | null;
}

/** A block of a chain that the core has verified and keeps. JavaScript cannot create one from data. */
export interface BlockAt {
  chain: number;
  height: bigint;
}

export interface ChainResult {
  verdict: Verdict<BlockRef>;
  /** The number of the kept chain, `null` when nothing was verified. */
  chain: number | null;
  trust: Trust | null;
}

/** Every check of the WebAssembly module. It does no network calls. */
export interface Core {
  verifyHeaderChain(checkpoint: Checkpoint, headers: Uint8Array): ChainResult;
  verifyHistoryStep(terminal: Uint8Array, header: Uint8Array): ChainResult;
  forgetChain(chain: number): void;
  verifySlots(at: BlockAt, address: string, proof: SlotProof): Verdict<CoinsFacts>;
  detectDocument(file: Uint8Array): DocumentKind;
  verifyPaymentReceipt(file: Uint8Array, at?: BlockAt): Verdict<PaymentFacts>;
  decodeContract(file: Uint8Array): Verdict<ContractFacts>;
  decodeVotingRecovery(file: Uint8Array): Verdict<VotingFacts>;
  verifyContractReceipt(file: Uint8Array, at?: BlockAt): Verdict<ContractReceiptFacts>;
}

/** Failures that are not about the data. They are never shown as a forgery. */
export type FailureCode = 'server_down' | 'server_busy' | 'server_answer' | 'not_recorded' | 'bad_address' | 'core_failed';

export type Outcome<T> = { ok: true; value: T } | { ok: false; code: FailureCode; detail: string };

export interface AddressResult {
  coins: Verdict<CoinsFacts>;
  trust: Trust | null;
  /** The height the server calls its tip. A claim, not a fact. */
  serverTip: bigint;
}

export type DocumentResult = (
  | { kind: 'payment_receipt'; verdict: Verdict<PaymentFacts> }
  | { kind: 'contract'; verdict: Verdict<ContractFacts>; coins: AddressResult | null }
  | { kind: 'voting_recovery'; verdict: Verdict<VotingFacts>; coins: AddressResult | null }
  | { kind: 'contract_receipt'; verdict: Verdict<ContractReceiptFacts> }
  | { kind: 'unknown' }
) & { trust: Trust | null };

/** A forgery made from real data. The screen gives the address or the file. */
export type Lie =
  /** `said` is the balance to claim; without it the engine picks a larger one. */
  | { kind: 'inflated_balance'; address: string; said?: bigint }
  | { kind: 'forged_receipt'; file: Uint8Array }
  | { kind: 'changed_terms'; file: Uint8Array }
  | { kind: 'weaker_chain' };

/** What was spoiled: the real value and the one the lie says. */
export type LieChange =
  | { what: 'balance' | 'payment'; real: bigint; said: bigint }
  | { what: 'terms'; real: { deadline: bigint; address: string }; said: { deadline: bigint; address: string } }
  | { what: 'state_root'; height: bigint; real: string; said: string };

export interface LieResult {
  /** The verdict on the real data, before anything was spoiled. */
  honest: Verdict<unknown>;
  trust: Trust | null;
  /** `null` when the real data is not `verified`: there is no truth to compare with. */
  played: {
    change: LieChange;
    /** The verdict of the core on the spoiled data. `verified` only when `said` equals `real`. */
    verdict: Verdict<unknown>;
    /** Measured, never estimated. */
    milliseconds: number;
  } | null;
}

export interface FrozenResult {
  verdict: Verdict<{ stateRoot: string; total: bigint }>;
  trust: Trust | null;
  /** What the file says, also when it is refused; `null` when it cannot be read. Proven only when `verdict` is `verified`. */
  says: { height: bigint; time: bigint; stateRoot: string; total: bigint } | null;
  /** `name` is the word of whoever made the file, `said` the sum of its amounts. */
  places: { name: string; address: string; said: bigint; coins: Verdict<CoinsFacts> }[];
}

export interface Frozen {
  /** The file to save, `null` when its own check did not end in `verified`. */
  file: Uint8Array | null;
  result: FrozenResult;
  /** Addresses without coins: there is nothing to prove about them. */
  leftOut: string[];
}

/** What screens call. Runs in a Web Worker: fetches from the relay and checks with the core. */
export interface Engine {
  /** Loads the core. Screens call it once to show that this device can check. */
  ready(): Promise<Outcome<{ wasmBytes: number }>>;
  /** Checks the newest block. `onStage` is called when a step finishes, and never for a step that did not run. */
  checkTip(onStage?: (stage: TipStage) => void): Promise<Outcome<TipResult>>;
  checkAddress(address: string): Promise<Outcome<AddressResult>>;
  checkDocument(file: Uint8Array): Promise<Outcome<DocumentResult>>;
  /** Spoils real data on this device and lets the core judge it. */
  playLie(lie: Lie): Promise<Outcome<LieResult>>;
  /** Makes a file that proves what these addresses hold at the newest block. */
  freeze(places: { name: string; address: string }[]): Promise<Outcome<Frozen>>;
  /** Checks such a file. Makes no request. */
  checkFrozen(file: Uint8Array): Promise<Outcome<FrozenResult>>;
}

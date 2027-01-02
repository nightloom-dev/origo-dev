// Every code of a verdict in plain words. The Record types keep the lists complete.
import type { Caveat, Check, Reason, Status } from '../contracts';

// Only a verified result may use the word "verified".
export const STATUS_TEXT: Record<Status, string> = {
  verified: 'Verified on this device',
  well_formed: 'Well formed, not confirmed by the chain',
  unverified: 'Not checked',
  rejected: 'Forged or damaged',
};

// A reason can stand under "Not checked" as well, so none of these accuses anyone.
export const REASON_TEXT: Record<Reason, string> = {
  malformed: 'The data does not have the expected form.',
  too_large: 'The data is larger than the limit.',
  unsupported_version: 'This version of the format is not supported.',
  checkpoint_signature: 'The checkpoint is not signed by a trusted key.',
  checkpoint_mismatch: 'The blocks do not match the checkpoint.',
  broken_chain: 'The block headers do not form one chain.',
  proof_of_work: 'A block does not carry enough proof of work.',
  difficulty_target: 'A block has the wrong difficulty target.',
  header_time: 'A block has a time that the network does not allow.',
  slot_space: 'A block describes a coin space that the network does not allow.',
  block_mismatch: 'The chain has a different block at this height.',
  state_root: 'The coin data does not match the state of the block.',
  owner_mismatch: 'A coin in the answer does not belong to this address.',
  slot_indices: 'The positions of the coins in the answer are not valid.',
  merkle_path: 'The transaction is not in the block the receipt names.',
  summary_mismatch: 'The summary does not match the details.',
  no_verified_block: 'There is no checked block to compare with.',
  contract_commitment: 'The contract rules do not match the contract address.',
  contract_call: 'The call does not follow the rules of the contract.',
  recursive_proof: 'The recursive proof does not hold.',
  not_supported_here: 'This device or browser cannot run this check.',
  not_implemented: 'This check is not built yet.',
  no_coins_named: 'The server named no coins here, so there was nothing to check.',
};

// Names of what was computed, not claims that it passed: a rejected result lists them too.
export const CHECK_TEXT: Record<Check, string> = {
  checkpoint_signature: 'Signature of the checkpoint',
  history_step: 'Proof of the chain history (HistoryStep)',
  header_links: 'Links between block headers',
  header_rules: 'Network rules for block headers, including proof of work',
  state_root: 'Coin data against the state of the block',
  ownership: 'Owner of every coin',
  document_form: 'Form of the file',
  inclusion: 'Inclusion of the transaction in its block',
  main_chain: 'Place of that block in the chain',
  contract_address: 'Contract address against its rules',
  contract_call: 'Contract call against its rules',
  recursive_proof: 'Recursive proof inside the file',
};

export const CAVEAT_TEXT: Record<Caveat, string> = {
  coins_may_be_withheld: 'The server may have left coins out.',
  newer_blocks_may_be_withheld: 'The server may have held back newer blocks.',
  block_not_final: 'The block is recent and can still be replaced.',
  trusts_checkpoint: 'This relies on whoever signed the checkpoint.',
  main_chain_not_checked: 'The block may not be part of the main chain.',
  may_be_spent: 'The money may have been spent since.',
  recursive_proof_not_checked: 'The recursive proof inside the file was not checked.',
};

/** These texts name a server as the source. In recorded data the source is the recording. */
export const sourced = (text: string, recorded: boolean) => (recorded ? text.replace(/\bThe server\b/g, 'The recording') : text);

export const OLD_BLOCK_SECONDS = 3600n;
export const OLD_BLOCK_TEXT = 'This block is more than an hour old. Anything that happened after it is not shown here.';

/** What a field says after it has erased a secret. */
export const SECRET_TEXT = 'That looks like a secret key. It is cleared.';

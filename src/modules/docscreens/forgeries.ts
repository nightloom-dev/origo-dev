// What the tests of the core forge, and the reason it gives for each. A test compares this list with those tests.
import type { Reason } from '../../contracts';

export const FORGERIES: readonly (readonly [what: string, reason: Reason])[] = [
  ['A coin with another amount', 'state_root'],
  ['A coin of somebody else', 'owner_mismatch'],
  ['A coin that is not there any more', 'owner_mismatch'],
  ['One coin counted twice', 'slot_indices'],
  ['One bit of a path turned over', 'state_root'],
  ['A path that is too short', 'malformed'],
  ['Coins from another block', 'block_mismatch'],
  ['A block changed under later ones', 'broken_chain'],
  ['A block without enough work', 'proof_of_work'],
  ['A block with another difficulty', 'difficulty_target'],
  ['A block with a time in the past', 'header_time'],
  ['A chain without the block of the checkpoint', 'checkpoint_mismatch'],
  ['A checkpoint changed after it was signed', 'checkpoint_signature'],
  ['A checkpoint signed by somebody else', 'checkpoint_signature'],
  ['A receipt with another amount', 'summary_mismatch'],
  ['A receipt for another person', 'summary_mismatch'],
  ['A receipt from another block', 'merkle_path'],
  ['A receipt with one byte more', 'malformed'],
  ['A contract that paid somebody else', 'contract_call'],
  ['A contract that paid another amount', 'contract_call'],
  ['A contract receipt with a block left out', 'broken_chain'],
];

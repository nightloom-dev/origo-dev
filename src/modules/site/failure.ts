import type { FailureCode } from '../../contracts';

// None of these says anything about the data: nothing was checked.
export const FAILURE_TEXT: Record<FailureCode | 'not_recorded', string> = {
  server_down: 'The server cannot be reached.',
  server_busy: 'The server is busy.',
  server_answer: 'The server sent an answer that cannot be read.',
  // The site is built on recorded answers of a node, and they have no such address.
  not_recorded: 'This address is not in the recorded data.',
  bad_address: 'This is not a valid address.',
  core_failed: 'The check could not run on this device.',
};

/** What a screen says when the storage takes nothing more. */
export const FULL = 'This browser has no room left. Nothing was changed.';

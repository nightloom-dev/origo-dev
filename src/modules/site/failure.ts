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

/** Nobody has looked at this address, so nothing is known about it. Asking again does not change that. */
export const isNotRecorded = (code: FailureCode | 'not_recorded') => code === 'not_recorded';

/** Recorded data has no server behind it that could be down or busy: only its files can be missing or damaged. */
export const failureOf = (code: FailureCode | 'not_recorded', recorded: boolean) =>
  recorded && code.startsWith('server_') ? 'The recorded data cannot be read.' : FAILURE_TEXT[code];

/** The head over what was sent, in the proof. */
export const IN_RECORDING = 'In the recording';

/** The shared texts name a server as the source. In recorded data the source is the recording. */
export const sourced = (text: string, recorded: boolean) => (recorded ? text.replace(/\bThe server\b/g, 'The recording') : text);

/** What a screen says when the storage takes nothing more. */
export const FULL = 'This browser has no room left. Nothing was changed.';

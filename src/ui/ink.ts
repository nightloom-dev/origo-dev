import type { Status } from '../contracts';

/** The value of `data-ink` in styles.css: olive for the word of a server, black for what this device has proven. */
type StatusInk = 'server' | 'proven';

/** The ink of a status. Everything short of `verified` is still only the word of a server, so it stays olive. */
export function inkOf(status: Status): StatusInk {
  return status === 'verified' ? 'proven' : 'server';
}

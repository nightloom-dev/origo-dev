// What the engine reads from a raw header by itself. It is a fact only after the core has verified the header.
import { HEADER_BYTES } from './relay';

/** Where a header keeps the state root: after the hash of the previous block. */
const STATE_ROOT = 32;
const TIME = 96;
const HEIGHT = 104;
const HASH_BYTES = 32;

export const hex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

export const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

const lastHeader = (headers: Uint8Array) => headers.subarray(headers.length - HEADER_BYTES);

/** The state root of the last header. */
export const lastStateRoot = (headers: Uint8Array) => lastHeader(headers).subarray(STATE_ROOT, STATE_ROOT + HASH_BYTES);

/** The block the last header speaks of. */
export function lastBlock(headers: Uint8Array): { height: bigint; time: bigint; stateRoot: string } {
  const header = view(lastHeader(headers));
  return { height: header.getBigUint64(HEIGHT, true), time: header.getBigUint64(TIME, true), stateRoot: hex(lastStateRoot(headers)) };
}

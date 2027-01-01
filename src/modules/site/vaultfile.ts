// The .noidvault file: what the reader keeps in Origo, locked with a password on this device.
// Eight letters that name the format, 16 bytes of salt, 12 bytes of nonce, and then AES-GCM.
import type { ScreenProps } from '../../ui';
import { base64 } from '../../ui/base64';

type Lists = ReturnType<ScreenProps['store']['lists']>;

const NAME = new TextEncoder().encode('NOIDVLT1');
const SALT = 16;
const NONCE = 12;
const HEAD = NAME.length + SALT + NONCE;
const SEAL = 16;
const ITERATIONS = 600_000;
const LONGEST_NOTE = 40;

async function keyOf(password: string, salt: BufferSource) {
  const word = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, word, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export const isVault = (file: Uint8Array) => file.length > HEAD + SEAL && NAME.every((byte, i) => file[i] === byte);

export async function lockUp({ watch, contracts, receipts }: Lists, password: string): Promise<Uint8Array<ArrayBuffer>> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT)), iv = crypto.getRandomValues(new Uint8Array(NONCE));
  const text = JSON.stringify({ watch, contracts, receipts }, (_, value) => (value instanceof Uint8Array ? base64(value) : value));
  const locked = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: NAME }, await keyOf(password, salt), new TextEncoder().encode(text));
  return new Uint8Array(await new Blob([NAME, salt, iv, locked]).arrayBuffer());
}

/** Throws when the password is wrong or the file was changed. The store leaves out what is not valid and what is a secret. */
export async function unlock(file: Uint8Array, password: string): Promise<Lists> {
  const bytes = new Uint8Array(file), salt = bytes.subarray(NAME.length, NAME.length + SALT), iv = bytes.subarray(NAME.length + SALT, HEAD);
  const open = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: NAME }, await keyOf(password, salt), bytes.subarray(HEAD));
  const found = JSON.parse(new TextDecoder().decode(open)) as Record<string, unknown>;
  return { watch: each(found.watch, 'address', String), contracts: each(found.contracts, 'file', decode), receipts: each(found.receipts, 'file', decode) };
}

const decode = (text: unknown) => Uint8Array.from(atob(String(text)), (char) => char.charCodeAt(0));

function each<K extends string, T>(list: unknown, name: K, read: (value: unknown) => T) {
  return (Array.isArray(list) ? (list as Record<string, unknown>[]) : [])
    .map((entry) => ({ [name]: read(entry[name]), note: String(entry.note ?? '').slice(0, LONGEST_NOTE) }) as Record<K, T> & { note: string });
}

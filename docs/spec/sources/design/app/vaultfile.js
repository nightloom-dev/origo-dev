// The .noidvault file: what the reader keeps in Origo, locked with a password on this device.
// Eight letters that name the format, 16 bytes of salt, 12 bytes of nonce, and then AES-GCM.

const NAME = 'NOIDVLT1', bytes = text => new TextEncoder().encode(text);

async function key(password, salt) {
  const word = await crypto.subtle.importKey('raw', bytes(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, word, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function lockUp(data, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const locked = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bytes(NAME) }, await key(password, salt), bytes(JSON.stringify(data)));
  return new Blob([bytes(NAME), salt, iv, locked], { type: 'application/octet-stream' });
}
export async function unlock(buffer, password) {
  if (!isVault(buffer)) throw new Error('not a vault file');
  const at = NAME.length, salt = new Uint8Array(buffer, at, 16), iv = new Uint8Array(buffer, at + 16, 12);
  const open = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: bytes(NAME) }, await key(password, salt), new Uint8Array(buffer, at + 28));
  const { watch = [], contracts = [], receipts = [] } = JSON.parse(new TextDecoder().decode(open));
  return { watch: watch.filter(w => /^o1[a-z0-9]{54}$/.test(w.address)).map(w => ({ note: String(w.note).slice(0, 40), address: w.address })), contracts: contracts.map(String), receipts: receipts.map(String) };
}
export const isVault = buffer => buffer.byteLength > 60 && new TextDecoder().decode(new Uint8Array(buffer, 0, NAME.length)) === NAME;

export const waiting = { file: null };                     // dropped on another screen, the portfolio opens it

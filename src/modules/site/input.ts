// What a person typed, or put into a file, before anything is done with it.

// A bech32m address: "o1" and 58 characters. The core checks the checksum.
const ADDRESS = /^o1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{58}$/;
const HEX_KEY = /(?<![0-9a-f])(0x)?[0-9a-f]{64}(?![0-9a-f])/i;
// Twelve words is the shortest common recovery phrase.
const PHRASE = /^([a-z]+[\s,]+){11,}[a-z]+$/i;

/** The address in the text, or `null`. Only this may be sent anywhere. */
export function parseAddress(text: string): string | null {
  const trimmed = text.trim();
  // Bech32 allows all capitals, but not a mix.
  const address = trimmed === trimmed.toUpperCase() ? trimmed.toLowerCase() : trimmed;
  return ADDRESS.test(address) ? address : null;
}

/** Text that holds 64 hex digits, or is a list of words, can be a key or a recovery phrase. */
export function looksSecret(text: string): boolean {
  return HEX_KEY.test(text) || PHRASE.test(text.trim());
}

/** A file is secret only when it holds nothing else: documents carry 64-digit hashes of their own. */
export function isSecretFile(bytes: Uint8Array): boolean {
  if (bytes.length > 1024) return false;
  const text = new TextDecoder().decode(bytes).trim();
  return looksSecret(text) && (PHRASE.test(text) || text.replace(HEX_KEY, '') === '');
}

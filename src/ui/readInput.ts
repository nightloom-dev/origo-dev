// What a person typed, pasted or put into a file, told apart before anything is done with it.

/** Only the `address` of an `address` may be sent anywhere. A `secret` is erased at once. */
type Input = { kind: 'address'; address: string } | { kind: 'file' } | { kind: 'secret' } | { kind: 'unknown' };

// A bech32m address: "o1" and 58 characters. The core checks the checksum.
const ADDRESS = /^o1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{58}$/;
const HEX_KEY = /(?<![0-9a-f])(0x)?[0-9a-f]{64}(?![0-9a-f])/i;
// Twelve words is the shortest common recovery phrase.
const PHRASE = /^([a-z]+[\s,]+){11,}[a-z]+$/i;

/** Takes the text of a field or the bytes of a file. What kind of file it is, the core says. */
export function readInput(input: string | Uint8Array): Input {
  if (typeof input !== 'string') return { kind: isSecretFile(input) ? 'secret' : 'file' };
  const text = input.trim();
  // Bech32 allows all capitals, but not a mix.
  const address = text === text.toUpperCase() ? text.toLowerCase() : text;
  if (ADDRESS.test(address)) return { kind: 'address', address };
  // 64 hex digits, or a list of words, can be a key or a recovery phrase.
  return { kind: HEX_KEY.test(text) || PHRASE.test(text) ? 'secret' : 'unknown' };
}

/** A file is secret only when it holds nothing else: documents carry 64-digit hashes of their own. */
function isSecretFile(bytes: Uint8Array): boolean {
  if (bytes.length > 1024) return false;
  const text = new TextDecoder().decode(bytes).trim();
  return PHRASE.test(text) || (HEX_KEY.test(text) && text.replace(HEX_KEY, '') === '');
}

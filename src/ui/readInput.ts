// What a person typed, pasted or put into a file, told apart before anything is done with it.

/** Only the `address` of an `address` may be sent anywhere. A `secret` is erased at once. */
type Input = { kind: 'address'; address: string } | { kind: 'file' } | { kind: 'secret' } | { kind: 'unknown' };

// A bech32m address: "o1" and 58 characters. The core checks the checksum.
const ADDRESS = /^o1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{58}$/;
const HEX_KEY = /(?<![0-9a-f])(0x)?[0-9a-f]{64}(?![0-9a-f])/i;
// Twelve words is the shortest common recovery phrase, and its words have 3 to 8 letters. It may stand after a label.
const PHRASE = /(?<![a-z])([a-z]{3,8}[\s,;]+){11}[a-z]{3,8}(?![a-z])/i;
// The number of a word in a written down phrase: "1. abandon", "2) ability", "#3 able".
const ORDINAL = /(?<![a-z\d])[(#]?\d{1,2}(?!\d)\s?[.):-]?/gi;

/** Takes the text of a field or the bytes of a file. What kind of file it is, the core says. */
export function readInput(input: string | Uint8Array): Input {
  if (typeof input !== 'string') return { kind: isSecretFile(input) ? 'secret' : 'file' };
  const text = input.trim();
  // Bech32 allows all capitals, but not a mix.
  const address = text === text.toUpperCase() ? text.toLowerCase() : text;
  if (ADDRESS.test(address)) return { kind: 'address', address };
  // 64 hex digits, or a list of words, can be a key or a recovery phrase.
  return { kind: HEX_KEY.test(text) || hasPhrase(text) ? 'secret' : 'unknown' };
}

const hasPhrase = (text: string) => PHRASE.test(text.replace(ORDINAL, ' '));

/** A key makes a file secret only when it is alone there: documents carry 64-digit hashes of their own. */
function isSecretFile(bytes: Uint8Array): boolean {
  if (bytes.length > 1024) return false;
  const text = new TextDecoder().decode(bytes).trim();
  return hasPhrase(text) || (HEX_KEY.test(text) && text.replace(HEX_KEY, '') === '');
}

/** Bytes as base64. A file can be megabytes long, so the letters are joined one by one and not spread into a call. */
export function base64(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

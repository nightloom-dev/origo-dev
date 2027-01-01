// `JSON.parse` that never rounds an integer.

/** A string (with the colon that makes it a key) or a number. Only for text that is already known to be JSON. */
const TOKEN = /("[^"\\]*(?:\\.[^"\\]*)*")(\s*:)?|-?\d+(\.\d+)?([eE][+-]?\d+)?/g;

const exact = (value: number, source: string): number | bigint =>
  Number.isSafeInteger(value) || !/^-?\d+$/.test(source) ? value : BigInt(source);

/** Integer literals outside the safe range of `number` come as `bigint`, everything else as `JSON.parse` gives it. */
export function parseJson(text: string): unknown {
  let noSource = false;
  const parsed: unknown = JSON.parse(text, (_, value: unknown, context?: { source: string }) => {
    if (typeof value !== 'number') return value;
    if (context) return exact(value, context.source);
    noSource = true;
    return value;
  });
  return noSource ? parseMarked(text) : parsed;
}

/**
 * For engines whose reviver does not see the source, such as Node.js 20. Every string value gets the prefix `s` and every
 * large integer becomes a string with the prefix `n`, so no text of the server can pass for a number.
 */
function parseMarked(text: string): unknown {
  const marked = text.replace(TOKEN, (token, string?: string, colon?: string) => {
    if (string !== undefined) return colon === undefined ? `"s${string.slice(1)}` : token;
    return typeof exact(Number(token), token) === 'bigint' ? `"n${token}"` : token;
  });
  return JSON.parse(marked, (_, value: unknown) => {
    if (typeof value !== 'string') return value;
    return value.startsWith('n') ? BigInt(value.slice(1)) : value.slice(1);
  });
}

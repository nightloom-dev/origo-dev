// Numbers and times as people read them. Amounts and heights stay bigint, so no digit is ever lost.

const MICRO = 1_000_000n;

/** An amount in micro-NOID as NOID, exact to the last digit. */
export function formatNoid(micro: bigint): string {
  const fraction = (micro % MICRO).toString().padStart(6, '0').replace(/0+$/, '');
  return `${formatCount(micro / MICRO)}${fraction && `.${fraction}`} NOID`;
}

export function formatCount(value: bigint): string {
  return value.toLocaleString('en-US');
}

/** A time in seconds since the Unix epoch, to the minute. */
export function formatTime(seconds: bigint): string {
  const date = new Date(Number(seconds) * 1000);
  // A 64-bit time can lie outside what Date holds, and toISOString would throw.
  if (Number.isNaN(date.getTime())) return `${seconds} seconds after 1970`;
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** How long ago something happened. A time ahead of the clock counts as just now. */
export function formatAge(seconds: bigint): string {
  if (seconds < 60n) return 'less than a minute ago';
  const [size, unit] = seconds < 3600n ? [60n, 'minute'] : seconds < 86400n ? [3600n, 'hour'] : [86400n, 'day'];
  const count = seconds / size;
  return `${formatCount(count)} ${unit}${count === 1n ? '' : 's'} ago`;
}

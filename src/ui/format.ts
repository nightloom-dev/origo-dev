// Numbers and times as people read them. Amounts and heights stay bigint, so no digit is ever lost.
import type { BlockRef } from '../contracts';

// A number never parts from its thousands or its unit at the end of a line.
const NBSP = '\u00a0';
const MICRO = 1_000_000n;
/** Seconds between two blocks since version 2 of the network rules. */
const BLOCK_SECONDS = 30n;

/** An amount in micro-NOID as NOID, exact to the last digit. */
export function formatNoid(micro: bigint): string {
  return `${formatAmount(micro)}${NBSP}NOID`;
}

/** The same without the unit, for a column or a headline that names it. */
export function formatAmount(micro: bigint): string {
  const fraction = (micro % MICRO).toString().padStart(6, '0').replace(/0+$/, '');
  return `${formatCount(micro / MICRO)}${fraction && `.${fraction}`}`;
}

/** A whole number with its thousands apart. */
export function formatCount(value: bigint | number): string {
  return String(value).replace(/\B(?=(\d{3})+$)/g, NBSP);
}

/** A count with its word: "1 slot", "6 slots". */
export function formatMany(count: bigint | number, one: string, more = `${one}s`): string {
  return `${formatCount(count)}${NBSP}${Number(count) === 1 ? one : more}`;
}

/** The two ends of an address. */
export function shortAddress(address: string): string {
  return shorten(address, 8);
}

/** The two ends of a state root or another hash. */
export function shortRoot(root: string): string {
  return shorten(root, 6);
}

export function shorten(text: string, head: number, tail = 6): string {
  return text.length > head + tail + 1 ? `${text.slice(0, head)}…${text.slice(-tail)}` : text;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return formatMany(bytes, 'byte');
  const kilobytes = Number((bytes / 1024).toFixed(bytes < 10240 ? 1 : 0));
  return kilobytes < 1024 ? `${kilobytes}${NBSP}KB` : `${(bytes / 1_048_576).toFixed(1)}${NBSP}MB`;
}

/** How long a piece of work took. */
export function formatTook(milliseconds: number): string {
  const whole = Math.round(milliseconds);
  return whole < 1000 ? `${whole}${NBSP}ms` : `${(milliseconds / 1000).toFixed(1)}${NBSP}s`;
}

/** About how long that many blocks take. */
export function formatSpan(blocks: bigint): string {
  const minutes = (blocks * BLOCK_SECONDS + 30n) / 60n;
  const hours = minutes / 60n;
  const days = hours / 24n;
  if (hours === 0n) return formatMany(minutes || 1n, 'minute');
  if (days === 0n) return formatMany(hours, 'hour');
  const rest = hours % 24n;
  return days < 8n && rest ? `${formatMany(days, 'day')} ${formatMany(rest, 'hour')}` : formatMany(days, 'day');
}

/** About when a block comes, or came, worked out from a checked block and the pace of the chain. */
export function estimateTime(height: bigint, from: BlockRef): bigint {
  return from.time + (height - from.height) * BLOCK_SECONDS;
}

/** The day where the reader is: "15 January", or with its year. */
export function formatDay(seconds: bigint, withYear = false): string {
  const date = dateOf(seconds);
  if (!date) return outside(seconds);
  const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }).replace(' ', NBSP);
  return withYear ? `${day} ${date.getFullYear()}` : day;
}

/** The same day for everybody, for a paper or a page that travels: "15 January 2027". */
export function formatDate(seconds: bigint): string {
  const date = dateOf(seconds);
  return date ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : outside(seconds);
}

/** The day and the clock where the reader is: "15 January, 09:41". */
export function formatMoment(seconds: bigint): string {
  const clock = dateOf(seconds)?.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return clock ? `${formatDay(seconds)}, ${clock}` : outside(seconds);
}

/** A time in seconds since the Unix epoch, to the minute. */
export function formatTime(seconds: bigint): string {
  const date = dateOf(seconds);
  return date ? `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC` : outside(seconds);
}

/** A 64-bit time can lie outside what Date holds, and printing such a date would throw. */
function dateOf(seconds: bigint): Date | null {
  const date = new Date(Number(seconds) * 1000);
  return Number.isNaN(date.getTime()) ? null : date;
}

const outside = (seconds: bigint) => `${seconds} seconds after 1970`;

/** How long ago something happened. A time ahead of the clock counts as just now. */
export function formatAge(seconds: bigint): string {
  if (seconds < 60n) return 'less than a minute ago';
  const [size, unit] = seconds < 3600n ? [60n, 'minute'] : seconds < 86400n ? [3600n, 'hour'] : [86400n, 'day'];
  return `${formatMany(seconds / size, unit as string)} ago`;
}

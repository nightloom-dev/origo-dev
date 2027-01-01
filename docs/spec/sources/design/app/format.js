// How the app writes numbers, dates and addresses.

import { BLOCK, moment } from './server.js';

const NBSP = '\u00a0';
export const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
export const noid = n => num(n) + NBSP + 'NOID';
export const short = (a, head = 8, tail = 6) => a.length > head + tail + 1 ? `${a.slice(0, head)}…${a.slice(-tail)}` : a;
export const root = h => short(h, 6, 6);
export const many = (n, one, more = one + 's') => num(n) + NBSP + (n === 1 ? one : more);
export const size = bytes => bytes < 1024 ? many(bytes, 'byte') : bytes < 1048576 ? `${+(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)}${NBSP}KB` : `${(bytes / 1048576).toFixed(1)}${NBSP}MB`;
export const took = ms => ms < 1000 ? `${Math.round(ms)}${NBSP}ms` : `${(ms / 1000).toFixed(1)}${NBSP}s`;

export const UNITS = { USD: 'US dollars', EUR: 'euros', JPY: 'yen', CNY: 'yuan' };
export const money = (n, unit, rates) => n && n * rates[unit] < 100 && unit !== 'JPY' ? (n * rates[unit]).toFixed(2) : num(n * rates[unit]);

// Where other people find this app. Opened from a disk or shown inside another site, the page has no address of its own
// to give, and then it gives the one from its head.
export const home = () => location.protocol !== 'file:' && self === top ? location.origin + location.pathname : document.querySelector('link[rel=canonical]').href;

// A block has no date of its own yet when it lies ahead: the date is worked out from the pace of the chain.
const day = d => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }).replace(' ', NBSP);
const clock = d => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const date = height => day(moment(height));
export const when = height => `${day(moment(height))}, ${clock(moment(height))}`;
export const full = height => `${day(moment(height))} ${moment(height).getFullYear()}`;

export function span(blocks) {                             // how long that many blocks take
  const minutes = Math.round(blocks * BLOCK / 60), hours = Math.floor(minutes / 60), days = Math.floor(hours / 24);
  if (minutes < 60) return many(Math.max(1, minutes), 'minute');
  if (hours < 24) return many(hours, 'hour');
  return days < 8 && hours % 24 ? `${many(days, 'day')} ${many(hours % 24, 'hour')}` : many(days, 'day');
}

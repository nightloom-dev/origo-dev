// The address of a screen is a plain word: `#address-o1…` is the screen "address" with the argument "o1…".
import { HIDDEN, MENU, readInput } from '../../ui';

/** The screens and their names in the title of the page. */
const TITLES = {
  check: 'Origo app',
  portfolio: 'Portfolio',
  receipts: 'Receipts',
  lab: 'Lie lab',
  developers: 'Developers',
  address: 'Address',
  name: 'Name',
  contract: 'Contract',
  vaults: 'Vaults',
  proof: 'Frozen proof',
} as const;
export type Word = keyof typeof TITLES;

export interface Place {
  at: Word;
  arg: string;
  /** What the address of the page has to say. It differs from what it says when the reader was led elsewhere. */
  hash: string;
  /** A text nobody can open. The search says what is wrong with it. */
  ask?: string;
}

export function placeOf(hash: string): Place {
  const text = plain(hash.slice(1));
  const [, word = '', arg = ''] = /^([a-z]+)-?(.*)$/s.exec(text) ?? [];
  // A secret must not stay in the address of the page, whatever word it stands behind.
  const secret = [arg, text].find((part) => readInput(part).kind === 'secret');
  if (secret) return puzzled(secret);
  // `#find-` is followed by whatever somebody has pasted on another page.
  if (word === 'find' || word === 'address') {
    const input = readInput(arg);
    return input.kind === 'address' ? { at: 'address', arg: input.address, hash: `#address-${input.address}` } : puzzled(arg);
  }
  if (!text) return { at: 'check', arg: '', hash };
  if (!isWord(word) || HIDDEN.includes(word)) return puzzled();
  return { at: word, arg, hash };
}

export const titleOf = (at: Word) => (at === 'check' ? TITLES.check : `${TITLES[at]} – Origo`);
export const nameOf = (at: Word) => TITLES[at];

/** The logo and the menu from left to right. */
const LINE: readonly Word[] = ['check', ...MENU.map(([word]) => word)];
/** What has no word there lies behind the last one. */
const lies = (at: Word) => (LINE.includes(at) ? LINE.indexOf(at) : LINE.length);
/** Where a screen lies, seen from another one: 1 is right, -1 is left. */
export const sideOf = (from: Word, to: Word) => (lies(to) < lies(from) ? -1 : 1);

const isWord = (word: string): word is Word => Object.hasOwn(TITLES, word);
const puzzled = (ask?: string): Place => ({ at: 'check', arg: '', hash: '#check', ask });

/** The text as a person wrote it: the browser encodes spaces. */
function plain(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    // A stray "%" must not hide a secret, and secrets are plain ASCII.
    return text.replace(/%([0-9a-f]{2})/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)));
  }
}

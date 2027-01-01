// What the reader keeps here: addresses with notes, contracts and receipts. It stays in this browser and is sent nowhere.
// There is no key among it: anything that looks like one is dropped on the way in and on the way out.
import { readInput } from './readInput';

const KEY = 'origo-1';
// A payment receipt fits. The receipt of a contract can take over a megabyte, a large part of what a browser gives a site.
const MAX_FILE = 128 * 1024;

interface Watched {
  address: string;
  note: string;
}

/** A contract or a receipt is kept as its own file: nodes forget old blocks, and the file is checked again each time. */
interface KeptFile {
  file: Uint8Array;
  note: string;
}

interface Lists {
  watch: readonly Watched[];
  contracts: readonly KeptFile[];
  receipts: readonly KeptFile[];
}

/**
 * What became of a change. `until_closed`: this browser keeps nothing for the page, so the lists live until it is closed.
 * `full` (no room left) and `too_large` (a file over 128 KiB) are refusals: every list stays as it was.
 */
type Kept = 'kept' | 'until_closed' | 'full' | 'too_large';

/** `subscribe` and `lists` fit `useSyncExternalStore`. */
export interface Store {
  /** The same object until something changes. */
  lists(): Lists;
  /** Replaces the given lists. An entry that is not valid, repeats another or is a secret is left out. */
  keep(more: Partial<Lists>): Kept;
  /** Deletes everything Origo keeps in this browser. */
  clear(): void;
  subscribe(listener: () => void): () => void;
}

const EMPTY: Lists = { watch: [], contracts: [], receipts: [] };

export function createStore(): Store {
  let lists = EMPTY;
  // The record `lists` was read from or written to. `undefined` until the browser has let us read.
  let record: string | null | undefined;
  const listeners = new Set<() => void>();
  const change = (next: Lists) => {
    lists = next;
    for (const listener of listeners) listener();
  };
  // Takes over what another tab has written. Lists that live only in memory stay: the record under them has not changed.
  const refresh = () => {
    try {
      const now = localStorage.getItem(KEY);
      if (now === record) return;
      record = now;
      change(parse(now));
    } catch {
      // The browser does not let this page read.
    }
  };
  refresh();
  // From the start and not from the first subscriber: a screen may read `lists` without following them.
  window.addEventListener('storage', refresh);
  return {
    lists: () => lists,
    keep(more) {
      if ([...(more.contracts ?? []), ...(more.receipts ?? [])].some(({ file }) => file.length > MAX_FILE)) return 'too_large';
      refresh();
      const next = clean({ ...lists, ...more });
      const text = JSON.stringify(next, (_, value) => (value instanceof Uint8Array ? encode(value) : value));
      let kept: Kept = 'kept';
      try {
        localStorage.setItem(KEY, text);
        record = text;
      } catch (error) {
        if (isFull(error)) return 'full';
        kept = 'until_closed';
      }
      change(next);
      return kept;
    },
    clear() {
      try {
        localStorage.removeItem(KEY);
        record = null;
      } catch {
        // Nothing was kept.
      }
      change(EMPTY);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** No room left, as opposed to a browser that keeps nothing for this page. Older Firefox has its own name for it. */
const isFull = (error: unknown) =>
  error instanceof DOMException && ['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED'].includes(error.name);

/** A damaged record is an empty list, and a damaged entry is left out. Neither stops the page. */
function parse(text: string | null): Lists {
  try {
    return clean(JSON.parse(text ?? '{}'));
  } catch {
    return EMPTY;
  }
}

function clean(raw: unknown): Lists {
  const { watch, contracts, receipts } = fields(raw);
  return { watch: each(watch, watched), contracts: each(contracts, keptFile), receipts: each(receipts, keptFile) };
}

/** Every valid entry once, by what it is about. */
function each<T>(list: unknown, read: (raw: Record<string, unknown>) => [id: string, entry: T] | null): T[] {
  const found = new Map<string, T>();
  for (const raw of Array.isArray(list) ? list : []) {
    const entry = read(fields(raw));
    if (entry && !found.has(entry[0])) found.set(...entry);
  }
  return [...found.values()];
}

function watched({ address, note }: Record<string, unknown>): [string, Watched] | null {
  const input = readInput(typeof address === 'string' ? address : '');
  return input.kind === 'address' ? [input.address, { address: input.address, note: noteOf(note) }] : null;
}

function keptFile({ file: raw, note }: Record<string, unknown>): [string, KeptFile] | null {
  const file = typeof raw === 'string' ? decode(raw) : raw;
  if (!(file instanceof Uint8Array) || file.length > MAX_FILE || readInput(file).kind === 'secret') return null;
  return [encode(file), { file, note: noteOf(note) }];
}

/** A secret in a note costs the note, not the address it stands by. */
function noteOf(note: unknown): string {
  return typeof note === 'string' && readInput(note).kind !== 'secret' ? note : '';
}

const fields = (raw: unknown) => (typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {});

const encode = (bytes: Uint8Array) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));

function decode(text: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

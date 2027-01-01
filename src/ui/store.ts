// What the reader keeps here: addresses with notes, contracts and receipts. It stays in this browser and is sent nowhere.
// There is no key among it: anything that looks like one is dropped on the way in and on the way out.
import { readInput } from './readInput';

const KEY = 'origo-1';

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

/** `subscribe` and `lists` fit `useSyncExternalStore`. */
export interface Store {
  /** The same object until something changes. */
  lists(): Lists;
  /** Replaces the given lists. An entry that is not valid, repeats another or is a secret is left out. */
  keep(more: Partial<Lists>): void;
  /** Deletes everything Origo keeps in this browser. */
  clear(): void;
  subscribe(listener: () => void): () => void;
}

const EMPTY: Lists = { watch: [], contracts: [], receipts: [] };

export function createStore(): Store {
  let lists = load();
  const listeners = new Set<() => void>();
  const change = (next: Lists) => {
    lists = next;
    for (const listener of listeners) listener();
  };
  // Another tab has changed the lists. Without this the next change here would bring the old ones back.
  const follow = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) change(load());
  };
  return {
    lists: () => lists,
    keep(more) {
      const next = clean({ ...lists, ...more });
      try {
        localStorage.setItem(KEY, JSON.stringify(next, (_, value) => (value instanceof Uint8Array ? encode(value) : value)));
      } catch {
        // The browser keeps nothing for this page, or is full. The lists live until the page is closed.
      }
      change(next);
    },
    clear() {
      try {
        localStorage.removeItem(KEY);
      } catch {
        // Nothing was kept.
      }
      change(EMPTY);
    },
    subscribe(listener) {
      if (listeners.size === 0) window.addEventListener('storage', follow);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) window.removeEventListener('storage', follow);
      };
    },
  };
}

/** A damaged record is an empty list, and a damaged entry is left out. Neither stops the page. */
function load(): Lists {
  try {
    return clean(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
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
  if (!(file instanceof Uint8Array) || readInput(file).kind === 'secret') return null;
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

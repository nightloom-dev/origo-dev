// What the reader can take away: a proof that stays true, a page to print or to open, a table for taxes, and everything at
// once in a file that only the password opens.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Frozen, FrozenResult, Outcome } from '../../contracts';
import { Action, Field, Track, certificate, formatMany, prepare, savedPage, sourced, type ScreenProps, type SheetGroup, type SheetRow } from '../../ui';
import { REASON_TEXT } from '../../ui/text';
import { FULL, failureOf } from './failure';
import { save, table } from './save';
import { isVault, lockUp, unlock } from './vaultfile';

type Store = ScreenProps['store'];
type Named = { name: string; address: string };
type Made = { file: Uint8Array<ArrayBuffer>; result: FrozenResult; leftOut: string[] };
type Waiting = { name: string; file: Uint8Array };

const SHORTEST = 10;
const LARGEST = 8 * 1024 * 1024;
const DROPPED = 'this vault file';
const NOTHING = 'Nothing was saved.';

const latin = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));
const quoted = (names: string[]) => names.map((name) => `“${name}”`).join(', ');
/** "2 addresses, 1 contract and 1 receipt". */
const counted = (counts: readonly [addresses: number, contracts: number, receipts: number], zeros: boolean) =>
  (['address', 'contract', 'receipt'] as const)
    .flatMap((one, i) => (zeros || counts[i] ? [formatMany(counts[i]!, one, one === 'address' ? 'addresses' : undefined)] : []))
    .join(', ').replace(/, ([^,]*)$/, ' and $1');

/** Why there is nothing to save, or `null` when all of it is proven. */
function whyNot(outcome: Outcome<Frozen>, recorded: boolean): string | null {
  if (!outcome.ok) return `${failureOf(outcome.code, recorded)} ${NOTHING}`;
  const { file, result: { verdict: { status, reason } } } = outcome.value;
  if (status === 'verified' && file) return null;
  if (status === 'rejected') return `${recorded ? 'The recording has' : 'The server sent'} a false proof. ${reason ? REASON_TEXT[reason] : ''} ${NOTHING}`;
  if (reason === 'no_coins_named') return `${sourced('The server', recorded)} named no coins here, so there is nothing to prove. ${NOTHING}`;
  return `${reason ? REASON_TEXT[reason] : 'Your device could not check it.'} ${NOTHING}`;
}

interface TakeProps extends Pick<ScreenProps, 'engine' | 'tip' | 'store'> {
  places: Named[];
  recorded: boolean;
  /** A vault file that was dropped on the page. */
  vault?: Uint8Array;
}

/** This part of the table. Every file is made from one and the same proof as long as the block and the places are the same. */
export function useTake({ engine, tip, store, places, vault, recorded }: TakeProps): SheetGroup {
  const picker = useRef<HTMLInputElement>(null);
  const made = useRef<{ key: string; made: Made }>(null);
  const busy = useRef(false);
  const [told, tell] = useState('');
  const [given, setGiven] = useState(vault);
  // What stands in the track stays there until it has closed.
  const [form, setForm] = useState<'pack' | Waiting | null>(vault ? { name: DROPPED, file: vault } : null);
  const [open, setOpen] = useState(vault !== undefined);
  const show = (next: 'pack' | Waiting) => {
    setForm(next);
    setOpen(true);
  };
  if (vault !== given) {
    setGiven(vault);
    if (vault) show({ name: DROPPED, file: vault });
  }
  const lists = store.lists();
  const some = places.length > 0, any = some || lists.contracts.length + lists.receipts.length > 0;

  useEffect(() => {
    // The page to save needs its letters. They are fetched while there still is a network, and asked for again at the press.
    if (some) prepare().catch(() => {});
  }, [some]);

  const freeze = async (): Promise<Made | string> => {
    const key = JSON.stringify([tip?.block.block?.hash, places]);
    if (made.current?.key === key) return made.current.made;
    const outcome = await engine.freeze(places);
    const why = whyNot(outcome, recorded);
    if (why !== null || !outcome.ok || !outcome.value.file) return why ?? NOTHING;
    const { file, result, leftOut } = outcome.value;
    const now = { file: new Uint8Array(file), result, leftOut };
    made.current = { key, made: now };
    return now;
  };
  const take = (kind: string, type: string, make: (made: Made) => BlobPart | null | Promise<BlobPart | null>) => async () => {
    if (busy.current) throw { said: 'One moment' };
    busy.current = true;
    tell('Your device is checking every path before it saves them.');
    try {
      const now = await freeze();
      const data = typeof now === 'string' ? null : await make(now);
      if (typeof now === 'string') return tell(now);
      const height = now.result.verdict.block?.height;
      if (data === null || height === undefined) return tell(NOTHING);
      const name = `origo-block-${height}.${kind}`;
      save(name, data, type);
      const without = now.leftOut.map((address) => places.find((place) => place.address === address)?.name ?? address);
      tell(`Your device made ${name}.${without.length ? ` Not in it: ${quoted(without)}. ${sourced('The server', recorded)} named no coins there.` : ''}`);
    } catch (why) {
      tell(NOTHING);
      throw why;
    } finally {
      busy.current = false;
    }
  };

  const pick = async (file?: File) => {
    if (!file) return;
    const bytes = file.size > LARGEST ? null : new Uint8Array(await file.arrayBuffer());
    if (!bytes || !isVault(bytes)) return tell('This is not a vault file.');
    tell('');
    show({ name: file.name, file: bytes });
  };
  const row = (id: string, name: string, about: string, kind: string, run: () => unknown): SheetRow =>
    ({ id, name, run, cells: [{ text: about, ink: 'grey', span: 3 }, { text: `.${kind}`, ink: 'grey' }] });

  return {
    before: (
      <div className="tools">
        <h2>{any ? 'Take it with you' : 'Or bring it all back'}</h2>
        <input
          ref={picker} type="file" id="vault-file" aria-label="Open a vault file" accept=".noidvault" hidden
          onChange={({ target }) => { void pick(target.files?.[0]); target.value = ''; }}
        />
      </div>
    ),
    name: any ? 'Take it with you' : 'Bring it all back',
    rows: [
      ...(some ? [
        row('frozen', 'Frozen proof', 'It stays provable after the nodes have thrown these blocks away. Any copy of Origo can check it.', 'json',
          take('json', 'application/json', ({ file }) => file)),
        row('paper', 'Certificate', 'One page to print: the number, where it lies, the roots and the block.', 'pdf',
          take('pdf', 'application/pdf', ({ result }) => { const page = certificate(result, recorded); return page === null ? null : latin(page); })),
        row('page', 'Saved page', 'The same page for a screen. It opens from a disk, without a network, and has the proof in it.', 'html',
          take('html', 'text/html', ({ result, file }) => savedPage(result, file, recorded))),
        row('table', 'Table for taxes', 'Every slot with its exact amount, and the block and the day it was proven at.', 'csv',
          take('csv', 'text/csv', ({ result }) => table(result))),
      ] : []),
      ...(any ? [row('pack', 'Pack a vault file', 'Your addresses, notes, contracts and receipts under a password. There is no key in it.', 'noidvault',
        () => (open && form === 'pack' ? setOpen(false) : show('pack')))] : []),
      row('open', 'Open a vault file', 'It brings all of that back on another computer or phone.', 'noidvault', () => picker.current?.click()),
    ],
    after: (
      <>
        <p role="status" data-ink="device" style={told ? { padding: '12px var(--m) 0' } : undefined}>{told}</p>
        <Track open={open} name="vault" what={form}>
          {form === 'pack' ? <Pack store={store} /> : form && <Open key={form.name} store={store} {...form} />}
        </Track>
      </>
    ),
  };
}

/** A form of the vault. `run` answers with what became of it. Its first field has the focus. */
function Ask({ wait, run, children }: { wait: string; run: () => string | Promise<string>; children: ReactNode }) {
  const form = useRef<HTMLFormElement>(null);
  const busy = useRef(false);
  const [said, say] = useState('');
  useLayoutEffect(() => form.current?.querySelector('input')?.focus(), []);
  const send = async () => {
    if (busy.current) return;
    busy.current = true;
    say(wait);
    say(await run());
    busy.current = false;
  };
  return (
    <form className="ask" ref={form} onSubmit={(event) => { event.preventDefault(); void send(); }}>
      {children}
      <p role="status">{said}</p>
    </form>
  );
}

function Pack({ store }: { store: Store }) {
  const [one, setOne] = useState('');
  const [two, setTwo] = useState('');
  const run = async () => {
    if (one.length < SHORTEST) return 'Make it 10 letters or longer.';
    if (one !== two) return 'The two are not the same.';
    const lists = store.lists();
    try {
      save('my.noidvault', await lockUp(lists, one), 'application/octet-stream');
    } catch {
      return 'It was not saved.';
    }
    setOne('');
    setTwo('');
    return `${counted([lists.watch.length, lists.contracts.length, lists.receipts.length], true)} are in the file. Nobody can open it without the password, and we cannot bring it back.`;
  };
  return (
    <Ask wait="Your device is locking it." run={run}>
      <Field id="vault-password" type="password" autoComplete="new-password" hint="A password, 10 letters or more" value={one} onChange={(event) => setOne(event.target.value)} />
      <Field id="vault-again" type="password" autoComplete="new-password" hint="The same once more" value={two} onChange={(event) => setTwo(event.target.value)} />
      <Action type="submit" id="lock" label="Lock it and save" />
    </Ask>
  );
}

function Open({ store, name, file }: Waiting & { store: Store }) {
  const [password, setPassword] = useState('');
  const run = async () => {
    const found = await unlock(file, password).catch(() => null);
    if (!found) return 'This password does not open it, or the file is damaged.';
    const before = store.lists();
    // What is here already stands first, so its notes stay as they are.
    const kept = store.keep({
      watch: [...before.watch, ...found.watch], contracts: [...before.contracts, ...found.contracts], receipts: [...before.receipts, ...found.receipts],
    });
    if (kept === 'full') return FULL;
    if (kept === 'too_large') return 'A file in it is too large for this browser. Nothing was changed.';
    setPassword('');
    const after = store.lists();
    const more = [after.watch.length - before.watch.length, after.contracts.length - before.contracts.length, after.receipts.length - before.receipts.length] as const;
    const total = more.reduce((sum, count) => sum + count, 0);
    if (total === 0) return 'Everything in it was here already.';
    const back = `${counted(more, false)} ${total === 1 ? 'is' : 'are'} back.`;
    return kept === 'until_closed' ? `${back} This browser keeps nothing for us, so they are here until you close the page.` : back;
  };
  return (
    <Ask wait="Your device is opening it." run={run}>
      <Field id="open-password" type="password" hint={`The password of ${name}`} value={password} onChange={(event) => setPassword(event.target.value)} />
      <Action type="submit" id="unlock" label="Open it" />
    </Ask>
  );
}

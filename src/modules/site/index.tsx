// The frame around the screens: the header, the last block, dropped files and the way from one screen to another.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentType } from 'react';
import type { DocumentResult, Engine } from '../../contracts';
import { Header, Passage, base64, createStore, type ScreenProps, type SearchHandle } from '../../ui';
import { AddressScreen } from './address';
import { createChain, type Live } from './chain';
import { CheckScreen } from './check';
import { failureOf } from './failure';
import { LabScreen } from './lab';
import { PortfolioScreen } from './portfolio';
import { ProofScreen, type Opened } from './proof';
import { Notice, useRecorded, type Recorded, type Recording } from './recording';
import { nameOf, placeOf, sideOf, titleOf, type Place, type Word } from './route';
import { Plain } from './screens';
import { isVault } from './vaultfile';

const SCREENS: Partial<Record<Word, ComponentType<ScreenProps & { live: Live; again: boolean; recorded: Recorded | null }>>> = {
  check: CheckScreen,
  address: AddressScreen,
  lab: LabScreen,
};

const EMPTY_TEXT: Partial<Record<Word, string>> = { contract: 'Choose a file, or drop it on the page. It is read on this device.' };

/** The name of the format inside such a file. Only for showing the screen while the check still runs: what it is, the engine says. */
const FROZEN = 'origo-frozen-proof';

interface View extends Pick<Place, 'at' | 'arg'> {
  visit: number;
  side?: 1 | -1;
  again: boolean;
}

interface SiteProps {
  engine: Engine;
  /** The list of payment receipts. It checks the file it is given by itself, and keeps it only when the reader says so. */
  receipts: ComponentType<ScreenProps & {
    file: Uint8Array | null;
    /** Told which receipt is in sight but not kept, or null. It comes back as `file` after another screen. */
    hold: (file: Uint8Array | null) => void;
  }>;
  /** Everything else a file can be: a contract, the recovery details of a vote, the receipt of a contract. */
  documents: ComponentType<{ result: DocumentResult }>;
  /** What the site is recorded from, or `null` when a server answers it. */
  recording?: Promise<Recording> | null;
}

export function Site({ engine, receipts: Receipts, documents: Document, recording = null }: SiteProps) {
  const recorded = useRecorded(recording);
  const [chain] = useState(() => createChain(engine, recording !== null));
  const [store] = useState(createStore);
  const live = useSyncExternalStore(chain.subscribe, chain.live);
  const { said, tip, online } = live;
  // `visit` grows with every way to a screen, so the same address asked for again is checked again.
  // `side` is there only on the way to another screen. `again`: the reader has already been on Check.
  const [{ at, arg, visit, side, again }, setView] = useState<View>(() => {
    const { at, arg } = placeOf(window.location.hash);
    return { at, arg, visit: 0, again: false };
  });
  // Files live in memory until the page is closed. They never get into its address or the storage by themselves.
  const [receipt, setReceipt] = useState<Uint8Array | null>(null);
  /** The receipt the reader has removed from the list they keep. It is not shown to them again. */
  const removed = useRef<Uint8Array>(undefined);
  const [contract, setContract] = useState<DocumentResult | null>(null);
  const [frozen, setFrozen] = useState<Opened>();
  /** It waits on the portfolio for its password, and no longer than the reader is there. */
  const [vault, setVault] = useState<Uint8Array>();
  const [reading, setReading] = useState(false);
  const search = useRef<SearchHandle>(null);
  const turn = useRef(0);

  const settle = ({ hash, ask }: Place) => {
    // Replaced and not added: what nobody can open does not stay in the history.
    if (hash !== window.location.hash) window.history.replaceState(window.history.state, '', hash);
    if (ask) search.current?.ask(ask);
  };
  const go = useEffectEvent(() => {
    turn.current++; // the reader has gone on: a file that is still being checked does not call them back
    setReading(false);
    const place = placeOf(window.location.hash);
    if (place.at !== 'portfolio') setVault(undefined);
    setView((last) => ({
      at: place.at, arg: place.arg, visit: last.visit + 1,
      side: place.at === last.at ? undefined : sideOf(last.at, place.at),
      again: last.again || last.at === 'check',
    }));
    // Only on the way to another screen: a new file would take away what else the reader has open on this one.
    setReceipt((last) => (last === removed.current ? null : last));
    settle(place);
  });
  const enter = useEffectEvent(() => settle(placeOf(window.location.hash)));
  useEffect(() => {
    const follow = () => go();
    enter();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);

  useEffect(() => {
    if (!receipt) return;
    const id = base64(receipt);
    const isKept = () => store.lists().receipts.some(({ file }) => base64(file) === id);
    let kept = isKept();
    return store.subscribe(() => {
      const before = kept;
      kept = isKept();
      if (kept) removed.current = undefined;
      else if (before) removed.current = receipt;
    });
  }, [store, receipt]);

  useLayoutEffect(() => {
    document.title = titleOf(at);
    window.scrollTo(0, 0);
  }, [at, arg]);

  // What the server said fades without a network.
  useEffect(() => {
    document.documentElement.classList.toggle('alone', !online);
  }, [online]);

  useEffect(() => {
    const { classList } = document.documentElement;
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Tab') classList.add('keys');
    };
    const pointer = () => classList.remove('keys');
    // The next element is entered before the last one is left, so only the way out of the page leaves the one entered last.
    let entered: EventTarget | null = null;
    const enter = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      entered = event.target;
      search.current?.invite(true);
    };
    const leave = (event: DragEvent) => {
      if (event.target === entered) search.current?.invite(false);
    };
    // A file can be dropped anywhere on the page. Without this the browser would open it instead.
    const over = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      search.current?.invite(false);
      const file = event.dataTransfer?.files[0];
      if (!file) return;
      event.preventDefault();
      void search.current?.read(file);
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', pointer);
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', pointer);
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  const openFrozen = async (file: Uint8Array, asked: number): Promise<string | undefined> => {
    const show = (opened: Opened) => {
      setFrozen(opened);
      window.location.hash = '#proof';
    };
    const check = engine.checkFrozen(file);
    if (new TextDecoder().decode(file).includes(FROZEN)) {
      // It can take seconds, so its screen opens now. The answer finds it there unless another file has taken its place.
      show({ file });
      void check.then((outcome) => setFrozen((now) => (now?.file === file ? { file, outcome } : now)));
      return undefined;
    }
    setReading(true);
    const outcome = await check;
    if (asked !== turn.current) return undefined;
    setReading(false);
    if (!outcome.ok) return `${failureOf(outcome.code, recording !== null)} Nothing was checked.`;
    const { status, reason } = outcome.value.verdict;
    if (status === 'unverified' && reason === 'not_supported_here') return 'This is not a receipt or a contract, a frozen proof or a vault file. Nothing was sent anywhere.';
    show({ file, outcome });
    return undefined;
  };
  const openFile = async (bytes: Uint8Array): Promise<string | undefined> => {
    const asked = ++turn.current;
    if (isVault(bytes)) {
      setReading(false);
      setVault(bytes);
      window.location.hash = '#portfolio';
      return undefined;
    }
    setReading(true);
    const outcome = await engine.checkDocument(bytes);
    if (asked !== turn.current) return undefined;
    setReading(false);
    if (!outcome.ok) return `${failureOf(outcome.code, recording !== null)} Nothing was checked.`;
    const { value } = outcome;
    if (value.kind === 'unknown') return openFrozen(bytes, asked);
    if (value.kind === 'payment_receipt') {
      setReceipt(bytes);
      window.location.hash = '#receipts';
    } else {
      setContract(value);
      window.location.hash = '#contract';
    }
    return undefined;
  };

  const Screen = SCREENS[at];
  const given = { engine, tip, arg, store };
  return (
    <>
      <Header at={at} said={said} proven={tip?.block.block?.height ?? null} offline={!online} open={openFile} search={search} />
      <main>
        {recorded && <Notice {...recorded} />}
        {reading && (
          <p role="status" style={{ padding: '0 var(--m)' }}>
            Checking…
          </p>
        )}
        <Passage turn={visit} side={side}>
          {at === 'receipts' ? (
            <Receipts key={visit} {...given} file={receipt} hold={setReceipt} />
          ) : at === 'proof' ? (
            <ProofScreen opened={frozen} />
          ) : at === 'portfolio' ? (
            <PortfolioScreen key={visit} {...given} vault={vault} recorded={recorded} />
          ) : Screen ? (
            <Screen key={visit} {...given} live={live} again={again} recorded={recorded} />
          ) : (
            <Plain>
              <h1 className="statement">{nameOf(at)}</h1>
              {at === 'contract' && contract ? <Document result={contract} /> : <p>{EMPTY_TEXT[at] ?? 'This screen is not built yet.'}</p>}
            </Plain>
          )}
        </Passage>
      </main>
    </>
  );
}

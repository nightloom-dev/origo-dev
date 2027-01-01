// The frame around the screens: the header, the last block, dropped files and the way from one screen to another.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentType } from 'react';
import { flushSync } from 'react-dom';
import type { DocumentResult, Engine } from '../../contracts';
import { Header, createStore, type ScreenProps, type SearchHandle } from '../../ui';
import { AddressScreen } from './address';
import { createChain } from './chain';
import { FAILURE_TEXT } from './failure';
import { PortfolioScreen } from './portfolio';
import { nameOf, placeOf, titleOf, type Place, type Word } from './route';
import { CheckScreen, Plain } from './screens';

const SCREENS: Partial<Record<Word, ComponentType<ScreenProps>>> = { check: CheckScreen, address: AddressScreen, portfolio: PortfolioScreen };

const NO_FILE = 'Choose a file, or drop it on the page. It is read on this device.';
const EMPTY_TEXT: Partial<Record<Word, string>> = { receipts: NO_FILE, contract: NO_FILE };

/** The screen a file opens. */
type FileWord = 'receipts' | 'contract';
const FILE_SCREEN: Record<Exclude<DocumentResult['kind'], 'unknown'>, FileWord> = {
  payment_receipt: 'receipts',
  contract_receipt: 'receipts',
  contract: 'contract',
  voting_recovery: 'contract',
};

export function Site({ engine, documents: Document }: { engine: Engine; documents: ComponentType<{ result: DocumentResult }> }) {
  const [chain] = useState(() => createChain(engine));
  const [store] = useState(createStore);
  const { said, tip, online } = useSyncExternalStore(chain.subscribe, chain.live);
  // `visit` grows with every way to a screen, so the same address asked for again is checked again.
  const [{ at, arg, visit }, setView] = useState(() => {
    const { at, arg } = placeOf(window.location.hash);
    return { at, arg, visit: 0 };
  });
  // Files live in memory until the page is closed. They never get into its address or the storage by themselves.
  const [files, setFiles] = useState<Partial<Record<Word, DocumentResult>>>({});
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
    const change = () => setView((last) => ({ at: place.at, arg: place.arg, visit: last.visit + 1 }));
    if (place.at !== at && 'startViewTransition' in document && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // A transition that is skipped for a newer one is not an error.
      document.startViewTransition(() => flushSync(change)).ready.catch(() => {});
    } else change();
    settle(place);
  });
  const enter = useEffectEvent(() => settle(placeOf(window.location.hash)));
  useEffect(() => {
    const follow = () => go();
    enter();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);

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
    // A file can be dropped anywhere on the page. Without this the browser would open it instead.
    const over = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      const file = event.dataTransfer?.files[0];
      if (!file) return;
      event.preventDefault();
      void search.current?.read(file);
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', pointer);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', pointer);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  const openFile = async (bytes: Uint8Array): Promise<string | undefined> => {
    const asked = ++turn.current;
    setReading(true);
    const outcome = await engine.checkDocument(bytes);
    if (asked !== turn.current) return undefined;
    setReading(false);
    if (!outcome.ok) return `${FAILURE_TEXT[outcome.code]} Nothing was checked.`;
    const { value } = outcome;
    if (value.kind === 'unknown') return 'This is not a receipt or a contract. Nothing was sent anywhere.';
    const word = FILE_SCREEN[value.kind];
    setFiles((all) => ({ ...all, [word]: value }));
    window.location.hash = `#${word}`;
    return undefined;
  };

  const Screen = SCREENS[at];
  const file = files[at];
  return (
    <>
      <Header at={at} said={said} proven={tip?.block.block?.height ?? null} offline={!online} open={openFile} search={search} />
      <main>
        {reading && (
          <p role="status" style={{ padding: '0 var(--m)' }}>
            Checking…
          </p>
        )}
        {Screen ? (
          <Screen key={visit} engine={engine} tip={tip} arg={arg} store={store} />
        ) : (
          <Plain>
            <h1 className="statement">{nameOf(at)}</h1>
            {file ? <Document result={file} /> : <p>{EMPTY_TEXT[at] ?? 'This screen is not built yet.'}</p>}
          </Plain>
        )}
      </main>
    </>
  );
}

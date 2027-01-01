import { useCallback, useEffect, useRef, useState, type ComponentType, type FormEvent } from 'react';
import type { DocumentResult, Engine, Outcome } from '../../contracts';
import { readInput } from '../../ui';
import { AddressScreen, FileResult } from './screens';

const ADDRESS_ROUTE = '#/address/';
const DOCUMENT_ROUTE = '#/document';
const SECRET_NOTICE = 'This looks like a secret key or a recovery phrase. It was not sent and not saved. Origo never needs it.';

/** The page around every screen. The screen is chosen by the hash of the page address. */
export function Site({ engine, documents }: { engine: Engine; documents: ComponentType<{ result: DocumentResult }> }) {
  const [core, setCore] = useState('Loading the verifier…');
  const [hash, setHash] = useState(() => window.location.hash);
  const [text, setText] = useState(() => routeAddress(window.location.hash) ?? '');
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [file, setFile] = useState<{ outcome: Outcome<DocumentResult> | null } | null>(null);
  const lastFile = useRef(0);

  useEffect(() => {
    void engine.ready().then((outcome) => {
      setCore(
        outcome.ok
          ? `The verifier runs on this device (${Math.round(outcome.value.wasmBytes / 1024)} KB).`
          : `The verifier did not start: ${outcome.detail}`,
      );
    });
  }, [engine]);

  useEffect(() => {
    const follow = () => {
      const next = window.location.hash;
      // A secret in the page address must not stay in the history of the browser.
      if (readInput(routeText(next)).kind === 'secret') {
        window.history.replaceState(null, '', '#/');
        setNotice(SECRET_NOTICE);
        setHash('#/');
        return;
      }
      setHash(next);
      const address = routeAddress(next);
      if (address) setText(address);
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);

  const openFile = useCallback(
    async (chosen: File) => {
      const id = ++lastFile.current;
      const bytes = new Uint8Array(await chosen.arrayBuffer());
      if (id !== lastFile.current) return;
      setText('');
      if (readInput(bytes).kind === 'secret') {
        setNotice(SECRET_NOTICE);
        setFile(null);
        window.location.hash = '#/';
        return;
      }
      setNotice('');
      setFile({ outcome: null });
      window.location.hash = DOCUMENT_ROUTE;
      const outcome = await engine.checkDocument(bytes);
      if (id === lastFile.current) setFile({ outcome });
    },
    [engine],
  );

  // A file can be dropped anywhere on the page. Without this the browser would open it instead.
  useEffect(() => {
    const over = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      const dropped = event.dataTransfer?.files[0];
      if (!dropped) return;
      event.preventDefault();
      void openFile(dropped);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [openFile]);

  function type(value: string) {
    // The field is emptied at once, so a secret does not stay on the screen.
    const secret = readInput(value).kind === 'secret';
    setText(secret ? '' : value);
    setNotice(secret ? SECRET_NOTICE : '');
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const input = readInput(text);
    if (input.kind !== 'address') {
      // The notice about a secret stays: the field is already empty.
      if (text.trim()) setNotice('This is not an address. An address starts with o1 and has 60 characters.');
      return;
    }
    setNotice('');
    // A new hash mounts the screen by itself. Only the same address again needs a new attempt,
    // otherwise the address still on the screen would be checked once more.
    const next = ADDRESS_ROUTE + input.address;
    if (window.location.hash === next) setAttempt((count) => count + 1);
    else window.location.hash = next;
  }

  const address = routeAddress(hash);
  return (
    <main style={{ overflowWrap: 'anywhere' }}>
      <h1>
        <a href="#/">Origo</a>
      </h1>
      <p>Check Parano1d coins, receipts and contracts without trusting a server.</p>
      <p role="status">{core}</p>
      <form onSubmit={submit}>
        <p>
          <label htmlFor="address">Address</label>
          <input
            id="address"
            value={text}
            onChange={(event) => type(event.target.value)}
            placeholder="o1…"
            autoComplete="off"
            autoCapitalize="off"
            // Some spell checkers send the text to their maker.
            spellCheck={false}
            style={{ display: 'block', width: '100%', boxSizing: 'border-box' }}
          />
        </p>
        <button type="submit">Check</button>
        <p>
          <label>
            Or choose a file, or drop it on the page. It is read on this device.{' '}
            <input
              type="file"
              onChange={(event) => {
                const chosen = event.target.files?.[0];
                // Emptied so that choosing the same file again checks it again.
                event.target.value = '';
                if (chosen) void openFile(chosen);
              }}
            />
          </label>
        </p>
      </form>
      {notice && <p role="alert">{notice}</p>}
      {address && <AddressScreen key={`${attempt} ${address}`} engine={engine} address={address} />}
      {hash === DOCUMENT_ROUTE && file && <FileResult outcome={file.outcome} screen={documents} />}
    </main>
  );
}

/** What follows the route in the page address, as a person wrote it: the browser encodes spaces. */
function routeText(hash: string): string {
  // Not decodeURIComponent: it throws on a stray "%", and secrets are plain ASCII.
  return hash
    .replace(/^#\/?(address\/)?/, '')
    .replace(/%([0-9a-f]{2})/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)));
}

function routeAddress(hash: string): string | null {
  if (!hash.startsWith(ADDRESS_ROUTE)) return null;
  const input = readInput(hash.slice(ADDRESS_ROUTE.length));
  return input.kind === 'address' ? input.address : null;
}

import { useEffect, useState } from 'react';
import type { Engine } from '../../contracts';

/** The page around every screen. */
export function Site({ engine }: { engine: Engine }) {
  const [core, setCore] = useState('Loading the verifier…');
  useEffect(() => {
    void engine.ready().then((outcome) => {
      setCore(
        outcome.ok
          ? `The verifier runs on this device (${Math.round(outcome.value.wasmBytes / 1024)} KB).`
          : `The verifier did not start: ${outcome.detail}`,
      );
    });
  }, [engine]);
  return (
    <main>
      <h1>Origo</h1>
      <p>Check Parano1d coins, receipts and contracts without trusting a server.</p>
      <p role="status">{core}</p>
    </main>
  );
}

import { useEffect, useState, type ReactNode } from 'react';
import type { ScreenProps } from '../../ui';

/** The place of a screen that does not stand on `Sheet` yet. */
export function Plain({ children }: { children: ReactNode }) {
  return (
    <div className="sheet" style={{ padding: '0 var(--m) 96px', overflowWrap: 'anywhere' }}>
      {children}
    </div>
  );
}

/** Says whether this device can check anything at all. */
export function CheckScreen({ engine }: ScreenProps) {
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
    <Plain>
      <h1 className="statement">Origo</h1>
      <p>Check Parano1d coins, receipts and contracts without trusting a server.</p>
      <p role="status">{core}</p>
    </Plain>
  );
}

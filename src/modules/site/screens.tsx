import { useEffect, useState, type ReactNode } from 'react';
import type { AddressResult, FailureCode, Outcome } from '../../contracts';
import { VerdictCard, formatAmount, formatCount, formatNoid, useNow, type ScreenProps } from '../../ui';

// None of these says anything about the data: nothing was checked.
export const FAILURE_TEXT: Record<FailureCode, string> = {
  server_down: 'The server cannot be reached.',
  server_busy: 'The server is busy.',
  server_answer: 'The server sent an answer that cannot be read.',
  bad_address: 'This is not a valid address.',
  core_failed: 'The check could not run on this device.',
};

/** The place of a screen that does not stand on `Sheet` yet. */
export function Plain({ children }: { children: ReactNode }) {
  return (
    <div className="sheet" style={{ padding: '0 var(--m) 96px', overflowWrap: 'anywhere' }}>
      {children}
    </div>
  );
}

function Pending({ outcome }: { outcome: Outcome<unknown> | null }) {
  if (!outcome) return <p aria-live="polite">Checking…</p>;
  if (outcome.ok) return null;
  return (
    <section aria-live="polite">
      <h2>{FAILURE_TEXT[outcome.code]}</h2>
      <p>Nothing was checked. Send it again to retry.</p>
    </section>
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

/** Checks the coins of an address once. Mount it again to check again. */
export function AddressScreen({ engine, arg: address }: ScreenProps) {
  const [outcome, setOutcome] = useState<Outcome<AddressResult> | null>(null);
  useEffect(() => {
    let current = true;
    void engine.checkAddress(address).then((answer) => {
      if (current) setOutcome(answer);
    });
    return () => {
      current = false;
    };
  }, [engine, address]);
  return (
    <Plain>
      <p>
        <code>{address}</code>
      </p>
      <Pending outcome={outcome} />
      {outcome?.ok && <Coins result={outcome.value} />}
    </Plain>
  );
}

function Coins({ result: { coins, trust, serverTip } }: { result: AddressResult }) {
  const now = useNow();
  const { facts, block } = coins;
  return (
    <VerdictCard {...coins} trust={trust} now={now}>
      {facts && (
        <>
          <p>
            <strong>{formatNoid(facts.total)}</strong>
          </p>
          {facts.coins.length === 0 ? (
            <p>No coins at this address.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Coin slot</th>
                  <th>NOID</th>
                </tr>
              </thead>
              <tbody>
                {facts.coins.map((coin) => (
                  <tr key={coin.slotIndex}>
                    <td>{coin.slotIndex}</td>
                    <td>{formatAmount(coin.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
      {block && (
        <p data-ink="server">
          {block.height >= serverTip
            ? 'At the tip the server reports.'
            : `The server reports a newer tip: block ${formatCount(serverTip)}.`}
        </p>
      )}
    </VerdictCard>
  );
}

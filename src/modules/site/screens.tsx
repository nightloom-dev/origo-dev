import { useEffect, useState, type ComponentType } from 'react';
import type { AddressResult, DocumentResult, Engine, FailureCode, Outcome } from '../../contracts';
import { VerdictCard, formatNoid } from '../../ui';

// None of these says anything about the data: nothing was checked.
const FAILURE_TEXT: Record<FailureCode, string> = {
  server_down: 'The server cannot be reached.',
  server_busy: 'The server is busy.',
  server_answer: 'The server sent an answer that cannot be read.',
  bad_address: 'This is not a valid address.',
  core_failed: 'The check could not run on this device.',
};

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

/** Seconds since the Unix epoch. It moves on, so the age of a block on an open page stays true. */
function useNow(): bigint {
  const read = () => BigInt(Math.floor(Date.now() / 1000));
  const [now, setNow] = useState(read);
  useEffect(() => {
    const timer = setInterval(() => setNow(read()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Checks the coins of an address once. Mount it again to check again. */
export function AddressScreen({ engine, address }: { engine: Engine; address: string }) {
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
    <>
      <p>
        <code>{address}</code>
      </p>
      <Pending outcome={outcome} />
      {outcome?.ok && <Coins result={outcome.value} />}
    </>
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
                    <td>{formatNoid(coin.value).replace(' NOID', '')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
      {block && (
        <p>
          {block.height >= serverTip
            ? 'At the tip the server reports.'
            : `The server reports a newer tip: block ${serverTip.toLocaleString('en-US')}.`}
        </p>
      )}
    </VerdictCard>
  );
}

/** The result of a file, drawn by the screen that `src/app` passes in. */
export function FileResult({
  outcome,
  screen: Screen,
}: {
  outcome: Outcome<DocumentResult> | null;
  screen: ComponentType<{ result: DocumentResult }>;
}) {
  return (
    <>
      <Pending outcome={outcome} />
      {outcome?.ok && <Screen result={outcome.value} />}
    </>
  );
}

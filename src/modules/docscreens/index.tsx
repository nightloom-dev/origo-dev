import type { DocumentResult } from '../../contracts';
import { ProofAction, Sheet, VerdictCard } from '../../ui';
import { receiptView } from './receipt';

export { DevelopersScreen } from './developers';
export { ReceiptsScreen } from './receipts';

/** Shows the result of checking a dropped file. */
export function DocumentScreen({ result }: { result: DocumentResult }) {
  if (result.kind === 'unknown') return <p>This file is not a Parano1d document.</p>;
  if (result.kind === 'payment_receipt') {
    const tools = <div className="tools"><h2>The receipt</h2><ProofAction /></div>;
    return <Sheet {...receiptView({ ok: true, value: result }, null)} own groups={[{ before: tools }]} />;
  }
  return <VerdictCard status={result.verdict.status} />;
}

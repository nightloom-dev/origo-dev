import type { DocumentResult } from '../../contracts';
import { VerdictCard } from '../../ui';

/** Shows the result of checking a dropped file. */
export function DocumentScreen({ result }: { result: DocumentResult }) {
  if (result.kind === 'unknown') return <p>This file is not a Parano1d document.</p>;
  return <VerdictCard status={result.verdict.status} />;
}

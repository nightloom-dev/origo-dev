// Shared pieces of every screen. No requests and no checks here.
import type { ReactNode } from 'react';
import type { Status } from '../contracts';

const STATUS_TEXT: Record<Status, string> = {
  verified: 'Verified on this device',
  well_formed: 'Well formed, not confirmed by the chain',
  unverified: 'Not verified',
  rejected: 'Forged or damaged',
};

/** The result of a check and what it says. */
export function VerdictCard({ status, children }: { status: Status; children?: ReactNode }) {
  return (
    <section className={`verdict verdict-${status}`} aria-live="polite">
      <h2>{STATUS_TEXT[status]}</h2>
      {children}
    </section>
  );
}

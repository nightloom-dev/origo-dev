import type { ReactNode } from 'react';

/** The place of a screen that does not stand on `Sheet` yet. */
export function Plain({ children }: { children: ReactNode }) {
  return (
    <div className="sheet" style={{ padding: '0 var(--m) 96px', overflowWrap: 'anywhere' }}>
      {children}
    </div>
  );
}

// The site built on recorded answers of a node: there is no server behind it, and nothing on it gets newer.
import { useEffect, useState } from 'react';
import { formatCount, formatDate, formatMany, shortAddress, useNow, type SheetRow } from '../../ui';

/** What the recording says about itself. Nothing in it is proven. */
export interface Recording {
  /** Seconds since 1970. */
  recordedAt: bigint;
  tip: { height: bigint };
  addresses: readonly { address: string; coins: number }[];
}

/** `about` is `null` until the recording is read, and stays so when it cannot be. The site is a recorded one all the same. */
export interface Recorded {
  about: Recording | null;
}

/** `null` on a usual site. Which of the two it is never changes while the page is open. */
export function useRecorded(recording: Promise<Recording> | null): Recorded | null {
  const [recorded, setRecorded] = useState<Recorded | null>(recording && { about: null });
  useEffect(() => {
    let current = true;
    recording?.then((about) => {
      if (current) setRecorded({ about });
    }, () => {}); // the notice then stands without a block, and the check says what is wrong
    return () => {
      current = false;
    };
  }, [recording]);
  return recorded;
}

/** The clock for the age of a block. `null` in recorded data: its age is no fault of anybody, so a date stands there instead. */
export function useClock(recorded: Recorded | null): bigint | null {
  const now = useNow();
  return recorded ? null : now;
}

/** Stands over every screen. */
export function Notice({ about }: Recorded) {
  return (
    <p className="recorded" data-ink="grey">
      Recorded data.{about && ` Block ${formatCount(about.tip.height)}, ${formatDate(about.recordedAt)}.`} It does not update yet. The
      check is real and runs on your device.
    </p>
  );
}

/** The addresses that can be tried. The recording has no names for them. */
export const addressRows = (recorded: Recorded | null, except?: string): SheetRow[] =>
  (recorded?.about?.addresses ?? []).filter(({ address }) => address !== except).map(({ address, coins }) => ({
    id: address, href: `#address-${address}`, name: shortAddress(address), cells: [{ text: formatMany(coins, 'slot'), ink: 'grey', span: 3 }],
  }));

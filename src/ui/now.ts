import { useEffect, useState } from 'react';

const readClock = () => BigInt(Math.floor(Date.now() / 1000));

/** Seconds since the Unix epoch. It moves on, so the age of a block on an open page stays true. */
export function useNow(): bigint {
  const [now, setNow] = useState(readClock);
  useEffect(() => {
    const timer = setInterval(() => setNow(readClock()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

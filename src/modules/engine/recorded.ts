// The answers of a node recorded at one block, served as files instead of a relay. Nothing here is trusted either: the
// answers go through the same checks, so a spoiled file is refused like a lie of a server.
import { batches } from './address';
import { sameAddress } from './frozen';
import { type Fetch, HEADER_BYTES, RelayFailure, get, slotIndices } from './relay';
import { hash, list, object, u32, u64 } from './wire';

/** Set when the site is built and never changes while it runs. */
export const RECORDED = import.meta.env.MODE === 'recorded';

/** What the recording says about itself. The screens show it; nothing in it is proven. */
export interface Recording {
  /** Seconds since 1970. */
  recordedAt: bigint;
  /** The newest block of the recording: every answer belongs to it. */
  tip: { height: bigint; hash: string };
  firstHeight: bigint;
  /** The addresses that can be checked, with the number of their coins. */
  addresses: { address: string; coins: number }[];
}

const file = <T>(fetch: Fetch, name: string, read: (response: Response) => Promise<T>) => get(fetch, `/recorded/${name}`, read);

const readAbout = (fetch: Fetch): Promise<Recording & { tipAnswer: unknown }> =>
  file(fetch, 'about.json', async (response) => {
    const about = object(await response.json());
    const tip = object(about.tip);
    return {
      recordedAt: u64(about.recordedAt),
      tip: { height: u64(tip.height), hash: hash(tip.hash) },
      firstHeight: u64(about.firstHeight),
      addresses: list(about.addresses, (item) => {
        const { address, coins } = object(item);
        // The address becomes the name of a file.
        if (typeof address !== 'string' || !/^[a-z0-9]+$/.test(address)) throw new Error('an address has a wrong form');
        return { address, coins: u32(coins) };
      }),
      tipAnswer: tip,
    };
  });

/** Throws `RelayFailure` when the file cannot be read. */
export async function readRecording(fetch: Fetch): Promise<Recording> {
  const { recordedAt, tip, firstHeight, addresses } = await readAbout(fetch);
  return { recordedAt, tip, firstHeight, addresses };
}

/** Runs `load` once for each key; a load that failed runs again the next time. */
function once<T>(load: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const loaded = new Map<string, Promise<T>>();
  return (key) => {
    const known = loaded.get(key);
    if (known) return known;
    const loading = load(key);
    loaded.set(key, loading);
    loading.catch(() => loaded.delete(key));
    return loading;
  };
}

const notFound = () => Response.json({ error: { code: 'not_found', message: 'not in the recorded data' } }, { status: 404 });

/** A `fetch` that answers the paths of the relay from the files. Other paths go to `fetch` as they are. */
export function recordedFetch(fetch: Fetch): Fetch {
  /** Proofs of the addresses asked about so far, by the list of slots the engine asks a proof for. */
  const proofs = new Map<string, unknown>();
  const about = once(() => readAbout(fetch));
  const headers = once((name) => file(fetch, name, async (response) => new Uint8Array(await response.arrayBuffer())));
  const slotsOf = once((address) =>
    file(fetch, `addresses/${address}.json`, async (response) => {
      const body = object(await response.json());
      const proven = list(body.proofs, object);
      // By its place and not by the slots it names: what a proof says is for the core to judge.
      batches(slotIndices(body.slots)).forEach((batch, i) => proofs.set(batch.join(), proven[i]));
      return body.slots;
    }),
  );

  return async (path) => {
    const url = new URL(path, 'http://recorded');
    if (!url.pathname.startsWith('/v1/')) return fetch(path);
    const { tipAnswer, firstHeight, addresses } = await about('about.json');
    if (url.pathname === '/v1/tip') return Response.json(tipAnswer);

    const owner = /^\/v1\/owners\/([^/]+)\/slots$/.exec(url.pathname)?.[1];
    if (owner !== undefined) {
      const wanted = sameAddress(decodeURIComponent(owner));
      const known = addresses.find(({ address }) => sameAddress(address) === wanted);
      // Not an empty list: nobody has looked at this address. The message must not repeat it.
      if (!known) throw new RelayFailure('not_recorded', 'the address is not in the recorded data');
      return Response.json({ slots: await slotsOf(known.address) });
    }
    if (url.pathname === '/v1/slot-proofs') {
      const proof = proofs.get(url.searchParams.get('indices') ?? '');
      return proof === undefined ? notFound() : Response.json(proof);
    }
    if (url.pathname === '/v1/headers') {
      const all = await headers('headers.bin');
      const start = (Number(url.searchParams.get('from')) - Number(firstHeight)) * HEADER_BYTES;
      const end = start + Number(url.searchParams.get('count')) * HEADER_BYTES;
      return start < 0 || end > all.length ? notFound() : new Response(all.slice(start, end));
    }
    return notFound();
  };
}

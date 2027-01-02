// The client of the read-only relay and of the checkpoint file. Nothing here is trusted: an answer is only turned into
// the types the core takes, and the core checks it.
import type { Checkpoint, FailureCode, SlotProof } from '../../contracts';
import { hash, list, object, readCheckpoint, readSlotProof, u32, u64 } from './wire';

export type Fetch = (path: string) => Promise<Response>;

/** The request failed because of the network or the server. It says nothing about the data. */
export class RelayFailure extends Error {
  constructor(
    /** `not_recorded`: the site is built on recorded answers of a node, and this is not among them. */
    readonly code: FailureCode | 'not_recorded',
    detail: string,
  ) {
    super(detail);
  }
}

export const HEADER_BYTES = 212;
const HEADERS_PER_REQUEST = 4096n;
const RETRIES = 3;
/** A server cannot make a person wait longer than this before one retry. */
const MAX_WAIT_SECONDS = 30;

export interface Tip {
  height: bigint;
  hash: string;
  logSlots: number;
}

/** The same `fetch` that also counts the bytes of the bodies as they arrive. */
export function metered(fetch: Fetch): { fetch: Fetch; received: () => number } {
  let bytes = 0;
  const count = () =>
    new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform(chunk, controller) {
        bytes += chunk.length;
        controller.enqueue(chunk);
      },
    });
  return {
    fetch: async (path) => {
      const response = await fetch(path);
      const { status, headers } = response;
      return new Response(response.body?.pipeThrough(count()) ?? null, { status, headers });
    },
    received: () => bytes,
  };
}

export async function get<T>(fetch: Fetch, path: string, read: (response: Response) => Promise<T>): Promise<T> {
  for (let retry = 0; ; retry++) {
    let response: Response;
    try {
      response = await fetch(path);
    } catch (error) {
      if (error instanceof RelayFailure) throw error;
      // The text of the error may repeat the path, and with it the address.
      throw new RelayFailure('server_down', 'the server cannot be reached');
    }
    if (response.ok) {
      try {
        return await read(response);
      } catch (error) {
        if (error instanceof RelayFailure) throw error;
        throw new RelayFailure('server_answer', 'the answer of the server cannot be read');
      }
    }
    const { status } = response;
    if (status !== 429 && status !== 503) {
      throw new RelayFailure(status >= 500 ? 'server_down' : 'server_answer', `the server answered HTTP ${status}`);
    }
    if (retry === RETRIES) throw new RelayFailure('server_busy', `the server is busy: HTTP ${status}`);
    const seconds = Number(response.headers.get('Retry-After') ?? 1);
    await new Promise((resolve) => setTimeout(resolve, Math.min(seconds >= 0 ? seconds : 1, MAX_WAIT_SECONDS) * 1000));
  }
}

const json = async <T>(fetch: Fetch, path: string, decode: (body: Record<string, unknown>) => T): Promise<T> =>
  get(fetch, path, async (response) => decode(object(await response.json())));

export const getCheckpoint = (fetch: Fetch): Promise<Checkpoint> => json(fetch, '/checkpoint.json', readCheckpoint);

export const getTip = (fetch: Fetch): Promise<Tip> =>
  json(fetch, '/v1/tip', (body) => ({ height: u64(body.height), hash: hash(body.hash), logSlots: u32(body.logSlots) }));

/** The indices of a list of slots, ascending and without repeats. */
export const slotIndices = (slots: unknown): number[] =>
  [...new Set(list(slots, (slot) => u32(object(slot).slotIndex)))].sort((a, b) => a - b);

/** The indices of the slots the server says the address owns, ascending. */
export const getSlotIndices = (fetch: Fetch, address: string): Promise<number[]> =>
  json(fetch, `/v1/owners/${encodeURIComponent(address)}/slots`, ({ slots }) => slotIndices(slots));

export const getSlotProof = (fetch: Fetch, indices: number[]): Promise<SlotProof> =>
  json(fetch, `/v1/slot-proofs?indices=${indices.join(',')}`, readSlotProof);

/** Raw headers of the blocks `from`..`to`, both included. */
export async function getHeaders(fetch: Fetch, from: bigint, to: bigint): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  for (let start = from; start <= to; start += HEADERS_PER_REQUEST) {
    const left = to - start + 1n;
    const count = left < HEADERS_PER_REQUEST ? left : HEADERS_PER_REQUEST;
    parts.push(
      await get(fetch, `/v1/headers?from=${start}&count=${count}`, async (response) => {
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length !== Number(count) * HEADER_BYTES) {
          throw new RelayFailure('server_answer', 'the server cut the headers short');
        }
        return bytes;
      }),
    );
  }
  const all = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    all.set(part, offset);
    offset += part.length;
  }
  return all;
}

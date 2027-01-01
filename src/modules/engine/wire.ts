// The JSON of the relay, of the checkpoint and of a frozen proof, read by the same rules. A wrong field throws: the caller
// knows whether a server or a file is to blame.
import type { Checkpoint, SlotProof } from '../../contracts';

const wrong = () => new Error('a field is missing or has a wrong form');

export function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) throw wrong();
  return value as Record<string, unknown>;
}

export function list<T>(value: unknown, item: (value: unknown) => T): T[] {
  if (!Array.isArray(value)) throw wrong();
  return value.map(item);
}

export function text(value: unknown): string {
  // The core takes only text that can be written as UTF-8: half of a surrogate pair would look like a failure of the core.
  if (typeof value !== 'string' || !value.isWellFormed()) throw wrong();
  return value;
}

/** A 64-bit number travels as a decimal string: a JSON number would lose digits above 2^53. */
export function u64(value: unknown): bigint {
  const digits = text(value);
  if (!/^(0|[1-9]\d{0,19})$/.test(digits) || BigInt(digits) >= 1n << 64n) throw wrong();
  return BigInt(digits);
}

export function u32(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 0xffffffff) throw wrong();
  return value;
}

export function hash(value: unknown): string {
  const digits = text(value);
  if (!/^[0-9a-f]{64}$/.test(digits)) throw wrong();
  return digits;
}

export function readCheckpoint(value: unknown): Checkpoint {
  const body = object(value);
  return {
    publisher: text(body.publisher),
    publishedAt: u64(body.publishedAt),
    entries: list(body.entries, (entry) => {
      const { height, hash: id } = object(entry);
      return { height: u64(height), hash: hash(id) };
    }),
    signature: text(body.signature),
  };
}

export function readSlotProof(value: unknown): SlotProof {
  const body = object(value);
  return {
    height: u64(body.height),
    blockHash: hash(body.blockHash),
    logSlots: u32(body.logSlots),
    slots: list(body.slots, (item) => {
      const slot = object(item);
      return {
        slotIndex: u32(slot.slotIndex),
        value: u64(slot.value),
        creationId: u64(slot.creationId),
        owner: hash(slot.owner),
      };
    }),
    siblings: list(body.siblings, hash),
  };
}

// Files for the reader. The page makes them on the spot, no server takes part.
import type { FrozenResult } from '../../contracts';
import { formatAmount } from '../../ui';

const KEEP_MS = 10_000;

export function save(name: string, data: BlobPart, type: string) {
  const href = URL.createObjectURL(new Blob([data], { type }));
  Object.assign(document.createElement('a'), { href, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(href), KEEP_MS);
}

/** A note is free text. A spreadsheet would run one that begins like a formula, so it gets an apostrophe in front. */
function cell(text: string): string {
  const plain = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(plain) ? `"${plain.replaceAll('"', '""')}"` : plain;
}

/**
 * Every proven slot in a row, its amount exact to the last digit and without spaces. The chain does not say here when a coin
 * came, so the block and the day are those of the proof. `null` when the result is not verified.
 */
export function table({ verdict: { status, block }, places }: FrozenResult): string | null {
  if (status !== 'verified' || !block) return null;
  const day = new Date(Number(block.time) * 1000).toISOString().slice(0, 10);
  const rows = places.flatMap(({ name, coins }) => coins.status === 'verified' && coins.facts
    ? coins.facts.coins.map(({ slotIndex, creationId, value }) =>
        [coins.facts!.address, name, formatAmount(value).replace(/\s/g, ''), String(slotIndex), String(creationId), String(block.height), day])
    : []);
  return [['address', 'note', 'amount_noid', 'slot', 'creation_id', 'proven_at_block', 'proven_at_date'], ...rows]
    .map((row) => `${row.map(cell).join(',')}\n`).join('');
}

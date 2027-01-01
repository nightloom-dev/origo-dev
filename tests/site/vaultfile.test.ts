import { describe, expect, test } from 'vitest';
import { isVault, lockUp, unlock } from '../../src/modules/site/vaultfile';

const PASSWORD = 'correct horse';
const LISTS = {
  watch: [{ address: `o1${'q'.repeat(58)}`, note: 'Café, “savings”' }, { address: `o1${'p'.repeat(58)}`, note: '' }],
  contracts: [{ file: new Uint8Array([0, 1, 128, 255]), note: 'Vote' }],
  receipts: [{ file: new TextEncoder().encode('{"a":1}'), note: '' }],
};

describe('a vault file', () => {
  test('brings back the same lists', async () => {
    const file = await lockUp(LISTS, PASSWORD);
    expect(isVault(file)).toBe(true);
    expect(await unlock(file, PASSWORD)).toEqual(LISTS);
  });

  test('shows nothing of what is in it, and two of them have nothing in common but the name of the format', async () => {
    const [one, two] = await Promise.all([lockUp(LISTS, PASSWORD), lockUp(LISTS, PASSWORD)]);
    expect(new TextDecoder('latin1').decode(one)).not.toContain('qqqq');
    expect(one.subarray(0, 8)).toEqual(two.subarray(0, 8));
    for (const [from, to] of [[8, 24], [24, 36], [36, 68]]) expect(one.subarray(from, to)).not.toEqual(two.subarray(from, to));
  });

  test('does not open with another password', async () => {
    await expect(unlock(await lockUp(LISTS, PASSWORD), `${PASSWORD} `)).rejects.toThrow();
  });

  test.each([['the salt', 8], ['the nonce', 24], ['the locked part', 40]])('with a changed byte in %s does not open', async (_, at) => {
    const file = await lockUp(LISTS, PASSWORD);
    file[at]! ^= 1;
    await expect(unlock(file, PASSWORD)).rejects.toThrow();
  });

  test('is told from any other file by its first letters', () => {
    const bytes = (text: string) => new TextEncoder().encode(text);
    expect(isVault(bytes('NOIDVLT1'))).toBe(false);
    expect(isVault(bytes('NOIDVLT2'.padEnd(200)))).toBe(false);
    expect(isVault(bytes('{"format":"origo-frozen-proof"}'.padEnd(200)))).toBe(false);
  });
});

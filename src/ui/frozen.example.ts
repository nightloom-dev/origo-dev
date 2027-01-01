// For tests only: a verified snapshot of two places, 1 284 500.25 NOID together.
import type { Coin, FrozenResult, Status, Verdict } from '../contracts';

const BLOCK = { height: 486325n, hash: 'ab'.repeat(32), time: BigInt(Date.UTC(2027, 0, 15, 23, 41) / 1000) };

const verdict = <T>(facts: T, status: Status = 'verified'): Verdict<T> => ({
  status, reason: status === 'verified' ? null : 'state_root', block: BLOCK, checked: ['state_root'], notChecked: ['coins_may_be_withheld', 'trusts_checkpoint'], facts,
});

export function place(name: string, letter: string, value: bigint, status?: Status): FrozenResult['places'][number] {
  const address = `o1${letter.repeat(58)}`, coins: Coin[] = [{ slotIndex: 7, creationId: 1n, value }];
  return { name, address, said: value, coins: verdict({ address, total: value, coins }, status) };
}

export function snapshot(places = [place('Savings', 'q', 1_284_000_000_000n), place('Café (till)', 'p', 500_250_000n)], status?: Status): FrozenResult {
  const total = places.reduce((sum, { said }) => sum + said, 0n), stateRoot = 'cd'.repeat(32);
  return {
    verdict: verdict({ stateRoot, total }, status),
    trust: { kind: 'checkpoint', publisher: 'naezo', publishedAt: BLOCK.time - 86_400n, height: 486290n },
    says: { height: BLOCK.height, time: BLOCK.time, stateRoot, total },
    places,
  };
}

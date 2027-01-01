import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { CAVEATS, CHECKS, REASONS } from '../src/contracts';

test('the codes are the same in Rust and TypeScript', () => {
  const shared: unknown = JSON.parse(readFileSync('crates/contracts/codes.json', 'utf8'));
  expect({ reason: REASONS, check: CHECKS, caveat: CAVEATS }).toEqual(shared);
});

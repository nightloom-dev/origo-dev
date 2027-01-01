import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

interface Origin {
  files: Record<string, { sha256: string; changed?: string; sha256_here?: string }>;
}

test('every vendored file is the recorded one', () => {
  const { files } = JSON.parse(readFileSync('vendor/upstream.json', 'utf8')) as Origin;
  const own = new Set(['README.md', 'upstream.json']);
  const present = readdirSync('vendor', { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`.slice('vendor/'.length))
    .filter((path) => !own.has(path));
  expect(present.sort()).toEqual(Object.keys(files).sort());
  const wrong = Object.entries(files).filter(([path, file]) => {
    const here = createHash('sha256').update(readFileSync(`vendor/${path}`)).digest('hex');
    return here !== (file.changed === undefined ? file.sha256 : file.sha256_here);
  });
  expect(wrong.map(([path]) => path)).toEqual([]);
});

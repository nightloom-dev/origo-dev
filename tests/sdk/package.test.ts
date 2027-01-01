import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { loadCore } from '../../src/core';
import { run } from './scenario.mjs';

// Built by `npm run wasm:debug`.
const WASM = resolve('target/wasm32-unknown-unknown/debug/origo_core.wasm');

const temp = mkdtempSync(join(tmpdir(), 'origo-sdk-'));
const installed = join(temp, 'node_modules/origo-sdk');
const exec = (command: string, args: string[]) => execFileSync(command, args, { cwd: temp, encoding: 'utf8' });
const files = () => readdirSync(installed, { recursive: true, encoding: 'utf8' });

beforeAll(() => {
  execFileSync(process.execPath, ['src/modules/sdk/build.mjs', '--out', temp, '--wasm', WASM]);
  writeFileSync(join(temp, 'package.json'), '{ "private": true, "type": "module" }');
  exec('npm', ['install', '--offline', '--no-audit', '--no-fund', join(temp, 'origo-sdk-0.1.0.tgz')]);
  copyFileSync('tests/sdk/scenario.mjs', join(temp, 'scenario.mjs'));
}, 120_000);
afterAll(() => rmSync(temp, { recursive: true, force: true }));

test('an empty project gets the answers of the core of the site', async () => {
  writeFileSync(
    join(temp, 'main.mjs'),
    `import { readFileSync } from 'node:fs';
     import { loadCore } from 'origo-sdk';
     import { run } from './scenario.mjs';
     const bytes = readFileSync('node_modules/origo-sdk/dist/modules/sdk/origo_core.wasm');
     process.stdout.write(JSON.stringify([run(await loadCore()), run(await loadCore(bytes))]));`,
  );
  const site = run(await loadCore(readFileSync(WASM)));
  expect(site).toContain('64-bit');
  expect(JSON.parse(exec(process.execPath, ['main.mjs']))).toEqual([site, site]);
});

test('the types resolve in a strict Node project', () => {
  writeFileSync(
    join(temp, 'types.ts'),
    `import { loadCore, type CoinsFacts, type Verdict } from 'origo-sdk';
     const core = await loadCore();
     export const verdict: Verdict<CoinsFacts> = core.verifySlots({ chain: 0, height: 1n }, '', {
       height: 1n, blockHash: '', logSlots: 24, slots: [], siblings: [],
     });
     // @ts-expect-error a 64-bit number is never a number, and \`any\` would accept it
     export const wrong: number | undefined = verdict.facts?.total;`,
  );
  const tsc = resolve('node_modules/typescript/bin/tsc');
  exec(process.execPath, [tsc, '--noEmit', '--strict', '--module', 'nodenext', '--target', 'es2022', 'types.ts']);
});

test('the tarball holds the build and no sources or tests', () => {
  const allowed = /^(package\.json|README\.md|LICENSE|NOTICE|dist(\/[a-z]+)*(\/(index\.js|index\.d\.ts|origo_core\.wasm))?)$/;
  expect(files().filter((name) => !allowed.test(name))).toEqual([]);
  expect(files()).toContain('dist/modules/sdk/origo_core.wasm');
});

// A browser without a bundler loads exactly the path that is written.
test('every relative import of the build names a file', () => {
  const paths = files()
    .filter((name) => /\.(js|d\.ts)$/.test(name))
    .flatMap((name) => [...readFileSync(join(installed, name), 'utf8').matchAll(/from\s+['"](\.[^'"]+)/g)])
    .map((match) => match[1]!);
  expect(paths.length).toBeGreaterThan(0);
  expect(paths.filter((path) => !path.endsWith('.js'))).toEqual([]);
});

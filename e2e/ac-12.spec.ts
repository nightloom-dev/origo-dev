import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { drop, fixture } from './document';

const project = mkdtempSync(join(tmpdir(), 'origo-empty-project-'));
const run = (command: string, args: string[], cwd = project) => execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

/** What a developer writes: read a contract, and ask a node for a number that JSON.parse would round. */
const SCRIPT = `
import { readFileSync } from 'node:fs';
import { JsonRpcTransport, loadCore } from 'origo-sdk';
const core = await loadCore();
const contract = core.decodeContract(readFileSync('contract.bin'));
const node = async (_, { body }) => new Response('{"jsonrpc":"2.0","id":"' + JSON.parse(body).id + '","result":{"value":9007199254740993}}');
const { value } = await new JsonRpcTransport('http://localhost', { fetch: node }).call('paranoid_getSlot', [1]);
console.log(JSON.stringify({ address: contract.facts.address, value: typeof value + ' ' + value }));
`;

test.afterAll(() => rmSync(project, { recursive: true, force: true }));

test('the package in an empty project says what the site says, and a large number stays exact', async ({ page, request }) => {
  run(process.execPath, ['src/modules/sdk/build.mjs', '--out', project, '--wasm', 'src/core/origo_core.wasm'], '.');
  writeFileSync(join(project, 'package.json'), '{ "private": true, "type": "module" }');
  run('npm', ['install', '--offline', '--no-audit', '--no-fund', './origo-sdk-0.1.0.tgz']);
  writeFileSync(join(project, 'contract.bin'), fixture('contract'));
  writeFileSync(join(project, 'main.mjs'), SCRIPT);
  const { address, value } = JSON.parse(run(process.execPath, ['main.mjs'])) as Record<'address' | 'value', string>;
  expect(value).toBe('bigint 9007199254740993');

  const loaded = page.waitForResponse((response) => response.url().endsWith('.wasm'));
  await page.goto('/app/');
  await drop(page, fixture('contract'));
  await expect(page.locator('h2.whole')).toHaveText(address);
  // The same bytes give the same verdicts, those on coins included.
  const served = await (await request.get((await loaded).url())).body();
  expect(served.equals(readFileSync(join(project, 'node_modules/origo-sdk/dist/modules/sdk/origo_core.wasm')))).toBe(true);
});

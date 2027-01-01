// Times the checks of headers and coins in real browsers: `node crates/wasm/bench/run.mjs`.
// CHROMIUM_PATH starts another Chromium than the one of this playwright version.
// The first run mines the synthetic headers, which takes a few minutes. They are kept in target/bench under the hash of
// bench_data.rs, so an edited generator mines them again. Delete that directory after a change of the header or
// checkpoint format, which the hash does not see.
/* global console, process, URL, window */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, statSync } from 'node:fs';
import { cpus, totalmem, type, release } from 'node:os';
import { chromium, webkit } from '@playwright/test';

const RUNS = 5;
const ROOT = new URL('../../../', import.meta.url).pathname;
const GENERATOR = readFileSync(`${ROOT}crates/wasm/examples/bench_data.rs`);
const DATA = `${ROOT}target/bench/${createHash('sha256').update(GENERATOR).digest('hex').slice(0, 16)}`;
const WASM = `${ROOT}target/wasm32-unknown-unknown/release/examples/bench.wasm`;

const cargo = (...args) => execFileSync('cargo', args, { cwd: ROOT, stdio: 'inherit' });
cargo('build', '--release', '--locked', '--target', 'wasm32-unknown-unknown', '-p', 'wasm', '--example', 'bench');
if (!existsSync(DATA)) {
  // Renamed when complete, so an interrupted run does not leave half of the data behind.
  cargo('run', '--release', '--locked', '-p', 'wasm', '--example', 'bench_data', '--', `${DATA}.part`);
  renameSync(`${DATA}.part`, DATA);
}

const files = { 'index.html': `${ROOT}crates/wasm/bench/index.html`, 'bench.wasm': WASM };
const types = { html: 'text/html', wasm: 'application/wasm' };

console.log(`machine: ${cpus()[0].model}, ${cpus().length} cores, ${Math.round(totalmem() / 2 ** 30)} GiB, ${type()} ${release()}`);
console.log(`module: ${statSync(WASM).size} bytes; medians of ${RUNS} runs`);
for (const engine of [chromium, webkit]) {
  const executablePath = (engine === chromium && process.env.CHROMIUM_PATH) || engine.executablePath();
  if (!existsSync(executablePath)) {
    console.log(`${engine.name()}: not installed`);
    continue;
  }
  const browser = await engine.launch({ executablePath });
  const page = await browser.newPage();
  await page.route('**/*', (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    return route.fulfill({
      body: readFileSync(files[name] ?? `${DATA}/${name}`),
      contentType: types[name.split('.').pop()] ?? 'application/octet-stream',
    });
  });
  page.on('pageerror', (error) => console.error(error));
  await page.goto('http://bench.localhost/index.html');
  await page.waitForFunction('window.measure');
  const results = await page.evaluate((runs) => window.measure(runs), RUNS);
  console.log(`${engine.name()} ${browser.version()}`);
  const mib = (bytes) => `${(bytes / 2 ** 20).toFixed(1)} MiB`;
  const per1000 = (ms, headers) => `${((ms * 1000) / headers).toFixed(0)} ms per 1000`;
  const { links, rules } = results;
  // The range with rules starts with the context, which is only linked; the rest pass every rule.
  const context = 36;
  const above = rules.headers - context;
  const aboveMs = rules.headersMs - (context * links.headersMs) / links.headers;
  console.log(`  hash links only: ${links.headers} headers ${links.headersMs.toFixed(1)} ms, ${per1000(links.headersMs, links.headers)}`);
  console.log(`  full rules: ${above} headers ${aboveMs.toFixed(1)} ms, ${per1000(aboveMs, above)}, memory ${mib(rules.memoryBytes)}`);
  console.log(`  proof of 128 slots: ${links.proofMs.toFixed(1)} ms; memory with ${links.headers} headers ${mib(links.memoryBytes)}`);
  await browser.close();
}

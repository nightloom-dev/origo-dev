// Builds the tarball of the package: node src/modules/sdk/build.mjs [--out <dir>] [--wasm <ready module>]
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const sdk = dirname(fileURLToPath(import.meta.url));
const root = resolve(sdk, '../../..');
const { values } = parseArgs({ options: { out: { type: 'string' }, wasm: { type: 'string' } } });
const out = resolve(values.out ?? join(root, 'target/sdk'));
const stage = join(out, 'package');
const dist = join(stage, 'dist');
const run = (command, args, cwd = root) => execFileSync(command, args, { cwd, stdio: ['ignore', 'ignore', 'inherit'] });

let wasm = values.wasm;
if (!wasm) {
  run('cargo', ['build', '--release', '--locked', '--target', 'wasm32-unknown-unknown', '-p', 'wasm']);
  wasm = join(root, 'target/wasm32-unknown-unknown/release/origo_core.wasm');
}

rmSync(stage, { recursive: true, force: true });
// The compiler reports its errors on stdout.
execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', sdk, '--outDir', dist], {
  stdio: 'inherit',
});

// The sources import directories, which neither Node nor a browser resolves.
for (const name of readdirSync(dist, { recursive: true })) {
  if (!name.endsWith('.js') && !name.endsWith('.d.ts')) continue;
  const file = join(dist, name);
  const code = readFileSync(file, 'utf8').replace(/(from\s+['"])(\.\.?\/[^'"]+)/g, (_, from, path) =>
    from + (existsSync(join(dirname(file), `${path}.js`)) ? `${path}.js` : `${path}/index.js`),
  );
  writeFileSync(file, code);
}

copyFileSync(wasm, join(dist, 'modules/sdk/origo_core.wasm'));
for (const name of ['package.json', 'README.md']) copyFileSync(join(sdk, name), join(stage, name));
copyFileSync(join(root, 'LICENSE'), join(stage, 'LICENSE'));
writeFileSync(join(stage, 'NOTICE'), readFileSync(join(sdk, 'NOTICE'), 'utf8') + readFileSync(join(root, 'vendor/NOTICE'), 'utf8'));

run('npm', ['pack', '--pack-destination', out], stage);
rmSync(stage, { recursive: true });

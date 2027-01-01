import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview, type PreviewServer } from 'vite';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

const FONT = '/fonts/archivo-latin-wght-normal.woff2';
const LICENSE = '/fonts/OFL.txt';

describe('the built site', () => {
  let outDir: string;
  let server: PreviewServer;
  let origin: string;

  // Only the styles and public/: the whole site also needs the compiled verifier.
  beforeAll(async () => {
    outDir = await mkdtemp(join(tmpdir(), 'origo-styles-'));
    const common = { configFile: false, logLevel: 'error' } as const;
    await build({ ...common, build: { outDir, emptyOutDir: true, rolldownOptions: { input: 'src/ui/styles.css' } } });
    server = await preview({ ...common, build: { outDir }, preview: { port: 0, host: '127.0.0.1' } });
    const address = server.httpServer.address();
    if (!address || typeof address === 'string') throw new Error('the server has no port');
    origin = `http://127.0.0.1:${address.port}`;
  }, 60_000);

  afterAll(async () => {
    await server?.close();
    await rm(outDir, { recursive: true, force: true });
  });

  test('serves the font and its license from its own address', async () => {
    const font = await fetch(origin + FONT);
    expect(font.status).toBe(200);
    expect(font.headers.get('content-type')).toBe('font/woff2');
    expect(Buffer.from(await font.arrayBuffer()).subarray(0, 4).toString()).toBe('wOF2');
    const license = await fetch(origin + LICENSE);
    expect(license.status).toBe(200);
    expect(await license.text()).toContain('SIL Open Font License, Version 1.1');
  });

  test('asks nobody else for anything', async () => {
    const names = (await readdir(outDir, { recursive: true })).filter((name) => name.endsWith('.css'));
    expect(names).toHaveLength(1);
    const css = await readFile(join(outDir, names[0] ?? ''), 'utf8');
    const urls = [...css.matchAll(/url\(["']?([^"')]+)/g)].map((match) => match[1]);
    expect(urls).toEqual([FONT]);
    expect(css).not.toContain('@import');
    for (const page of ['index.html', 'app/index.html']) {
      // A link asks nobody until the reader follows it. Everything else with an address is loaded at once.
      const loaded = (await readFile(page, 'utf8')).replace(/<a\s[^>]*>/g, '');
      expect(loaded).not.toMatch(/(?:src|href|action)="(?:https?:)?\/\//);
    }
  });
});

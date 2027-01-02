// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { place, snapshot } from './frozen.example';

let load: ReturnType<typeof vi.fn>;
let ui: typeof import('.');

beforeEach(async () => {
  vi.resetModules();                                       // the font is kept for the life of the page
  load = vi.fn(async () => new Response(new Uint8Array([1, 2, 3])));
  vi.stubGlobal('fetch', load);
  ui = await import('.');
});
afterEach(() => vi.unstubAllGlobals());

const open = (html: string | null) => new DOMParser().parseFromString(html!, 'text/html');

test('names the block, the day, the root, the sums and who signed the checkpoint', async () => {
  const text = open(await ui.savedPage(snapshot())).body.textContent!.replaceAll('\u00a0', ' ');
  for (const part of ['1 284 500.25 NOID', '486 325', 'ab'.repeat(32), '15 January 2027', 'cd'.repeat(32), 'Savings', '500.25 NOID', `o1${'p'.repeat(58)}`,
    'from the checkpoint at block 486 290, signed by naezo on 14 January 2027.', 'The server may have left coins out.']) expect(text).toContain(part);
  expect(text).not.toMatch(/block 0|No server/);
});

test('of recorded data it names the recording, not a server', async () => {
  const text = open(await ui.savedPage(snapshot(), undefined, true)).body.textContent;
  expect(text).toContain('The recording may have left coins out.');
  expect(text).not.toMatch(/the server/i);
});

test('a sum under one NOID stands in the headline, and no zero is drawn', async () => {
  const headline = async (micro: bigint) => {
    const page = open(await ui.savedPage(snapshot([place('Till', 'q', micro)])));
    return [page.querySelector('h1')!.textContent!.replaceAll('\u00a0', ' '), page.querySelectorAll('svg').length];
  };
  expect(await headline(500_000n)).toEqual(['The page says this address\nheld 0.5 NOID.', 0]);
  expect(await headline(999_999n)).toEqual(['The page says this address\nheld 0.999999 NOID.', 0]);
  expect(await headline(1_000_000n)).toEqual(['The page says this address\nheld this much NOID.', 2]);
});

test('asks for nothing when it is opened', async () => {
  const html = await ui.savedPage(snapshot(), new TextEncoder().encode('{}')), page = open(html);
  expect(page.querySelector('script, link, img, iframe, form, object')).toBeNull();
  expect(page.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content')).toMatch(/^default-src 'none'/);
  for (const [, to] of html!.matchAll(/(?:src|href)\s*=\s*"([^"]*)"|url\(([^)]*)\)/g)) if (to) expect(to).toMatch(/^data:/);
  for (const [, to] of html!.matchAll(/url\(([^)]*)\)/g)) expect(to).toMatch(/^data:/);
});

test('does not claim a check of its own', async () => {
  const html = await ui.savedPage(snapshot());
  expect(open(html).querySelector('h1')?.textContent).toBe('The page says these places\nheld this much NOID.');
  expect(open(html).body.textContent).toContain('It does not check itself');
  expect(html).not.toContain('#151500');                   // the black of what is proven
});

test('is not made of anything short of verified', async () => {
  for (const status of ['well_formed', 'unverified', 'rejected'] as const) {
    expect(await ui.savedPage(snapshot(undefined, status))).toBeNull();
    expect(await ui.savedPage(snapshot([place('Bad', 'p', 1n, status)]))).toBeNull();
  }
  expect(load).not.toHaveBeenCalled();
});

test('carries the frozen proof along, byte for byte', async () => {
  const proof = Uint8Array.from({ length: 300 }, (_, i) => i % 256);
  const link = open(await ui.savedPage(snapshot(), proof)).querySelector('a')!;
  expect(link.download).toBe('origo-block-486325.json');
  expect(Uint8Array.from(atob(link.href.split(',')[1]!), (c) => c.charCodeAt(0))).toEqual(proof);
  expect(open(await ui.savedPage(snapshot())).querySelector('a')).toBeNull();
});

test('a name is only text', async () => {
  const name = '</dt><script>alert(1)</script><img src="https://evil.example/">';
  const page = open(await ui.savedPage(snapshot([place(name, 'q', 1n)])));
  expect(page.querySelector('script, img')).toBeNull();
  expect(page.body.textContent).toContain(name);
});

test('the font is fetched once, and again after a failure', async () => {
  load.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await expect(ui.savedPage(snapshot())).rejects.toEqual({ said: 'That needs the network' });
  await ui.prepare();
  load.mockRejectedValue(new TypeError('no network'));
  expect(await ui.savedPage(snapshot())).toContain('data:font/woff2;base64,AQID');
  expect(load).toHaveBeenCalledTimes(2);
});

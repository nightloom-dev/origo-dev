// @vitest-environment jsdom
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { startLanding } from '../../src/modules/landing';
import { browser } from './stage';

const html = await readFile('index.html', 'utf8');
let page: Document;
beforeEach(() => {
  page = new DOMParser().parseFromString(html, 'text/html');
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const text = (selector: string) => page.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

describe('the words of the landing page', () => {
  test('headings are in order', () => {
    const levels = [...page.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((heading) => heading.localName);
    expect(levels[0]).toBe('h1');
    expect(new Set(levels.slice(1))).toEqual(new Set(['h2']));
    expect(text('h1')).toBe('Lie to me.');
  });

  test('links lead to the app, and only to screens that have real data', () => {
    const own = [...page.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '').filter((href) => !href.startsWith('https://'));
    expect(own).toContain('/app/');
    for (const href of own) expect(href).toMatch(/^(\/app\/(#(portfolio|receipts|contract|developers|lab))?|#|#sheet)$/);
    for (const form of page.querySelectorAll('form')) expect(form.getAttribute('action')).toBe('/app/');
  });

  test('a scene with invented numbers says that it is an example', () => {
    const scenes = [...page.querySelectorAll('.stage section')].filter((scene) => /\d[ \u00a0]\d{3}/.test(scene.textContent ?? ''));
    expect(scenes.map((scene) => scene.classList[0])).toEqual(['hero', 'five', 'late', 'forget']);
    for (const scene of scenes) expect(scene.textContent).toMatch(/\bexample\b/i);
    expect(text('.sheet')).not.toMatch(/\d[ \u00a0]\d{3}/);
  });

  test('nothing is promised that the checks do not give', () => {
    const all = page.body.textContent?.replace(/\s+/g, ' ') ?? '';
    for (const claim of [/from block 0/i, /no server/i, /trusted servers/i, /@name/, /@mira/, /Parano1d Lab/]) {
      expect(all.replace('so that no server can hide a coin', '')).not.toMatch(claim);
    }
    expect(text('.sheet')).toContain('From a signed checkpoint');
    expect(text('.sheet')).toContain('A relay sees your IP address');
  });
});

test('with scripts only the words of the first scene are printed at the start', () => {
  browser();
  const stop = startLanding(page);
  expect(page.querySelector('.stage')?.classList.contains('on')).toBe(true);
  const shown = [...page.querySelectorAll('.stage section')].filter((scene) => scene.querySelector('.words:not(.dry)')).map((scene) => scene.classList[0]);
  expect(shown).toEqual(['hero']);
  expect(page.querySelector('main')?.style.height).toBe('');
  stop();
});

test('the page erases a secret next to the running first scene', () => {
  browser();
  const stop = startLanding(page);
  const field = page.querySelector<HTMLInputElement>('#address')!;
  field.value = 'c0'.repeat(32);
  field.dispatchEvent(new Event('input', { bubbles: true }));
  expect(field.value).toBe('');
  expect(text('.address [role=status]')).toContain('That looks like a secret key.');
  stop();
});

describe('the built page', () => {
  let outDir: string;
  beforeAll(async () => {
    outDir = await mkdtemp(join(tmpdir(), 'origo-landing-'));
    await build({ configFile: false, logLevel: 'error', build: { outDir, emptyOutDir: true, rolldownOptions: { input: 'index.html' } } });
  }, 60_000);
  afterAll(() => rm(outDir, { recursive: true, force: true }));

  test('the styles for reading without scripts stay out of the usual ones and come after them', async () => {
    const built = await readFile(join(outDir, 'index.html'), 'utf8');
    const plain = built.match(/<noscript><link[^>]*href="\/assets\/(plain-[^"]+\.css)"/);
    expect(plain).not.toBeNull();
    expect(plain?.index).toBeGreaterThan(built.lastIndexOf('<link rel="stylesheet" crossorigin'));
    const usual = (await readdir(join(outDir, 'assets'))).filter((name) => name.endsWith('.css') && name !== plain?.[1]);
    expect(usual).toHaveLength(1);
    const css = await readFile(join(outDir, 'assets', usual[0] ?? ''), 'utf8');
    expect(css).toContain('850lvh');
    expect(css).not.toContain('visibility:visible!important');
  });
});

import { readFile } from 'node:fs/promises';
import { describe, expect, test } from 'vitest';
import type { Status } from '../contracts';
import { inkOf } from '.';

describe('inks', () => {
  test('black is only for a verified result', () => {
    const inks = (['verified', 'well_formed', 'unverified', 'rejected'] satisfies Status[]).map(inkOf);
    expect(inks).toEqual(['proven', 'server', 'server', 'server']);
  });

  test('the colours are those of the design', async () => {
    const css = await readFile('src/ui/styles.css', 'utf8');
    const inks = await readFile('src/ui/inks.css', 'utf8');
    expect(css).toContain("@import './inks.css';");
    const value = (name: string) => inks.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))?.[1];
    expect(Object.fromEntries(['olive', 'ultramarine', 'both', 'grey', 'paper'].map((name) => [name, value(name)]))).toEqual({
      olive: '#7a7a00',
      ultramarine: '#2b2be0',
      both: '#151500',
      grey: '#6f6f6f',
      paper: '#ffffff',
    });
    expect(css).toContain('[data-ink=server] { color: var(--olive); }');
    expect(css).toContain('[data-ink=proven] { color: var(--both); }');
  });
});

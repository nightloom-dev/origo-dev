// @vitest-environment node
// drawn.json holds the approved JavaScript film: its timing, the boxes of its screens measured in a browser on a desktop
// and on a phone, and everything it prints at the beginning, on the way and at the end of every scene.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ANSWER, BEATS, FALL, Film, GONE, LENGTH, PASS, Sheet, SOAK, stems, type Hero, type Lie, type Places } from '../../src/modules/landing/film';
import { Outline, paper } from './canvas';

type Layout = Omit<Hero, 'falling'> & { sheet: [width: number, height: number, ratio: number]; places: Places; lies: Lie[] };
interface Frame { layout: string; at: number; dye: number; cover: string | null; flooded: boolean; ink: string[] }
const drawn = JSON.parse(readFileSync(new URL('./drawn.json', import.meta.url), 'utf8')) as {
  time: Record<string, unknown>;
  layouts: Record<string, Layout>;
  frames: Frame[];
};

const ask = (reduced: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: reduced }));

function open(name: string) {
  const { sheet: [width, height, ratio], places, lies, ...hero } = drawn.layouts[name]!;
  vi.stubGlobal('devicePixelRatio', ratio);
  const { canvas, log } = paper(width, height), sheet = new Sheet(canvas), film = new Film(sheet);
  sheet.fit();
  film.fit(places);
  const falling: Hero['falling'] = (cells) => {
    for (const lie of lies) sheet.topple(lie, cells[lie.i]!, stems(cells[lie.i]!.w, cells[lie.i]!.h));
  };
  const shot = (at: number, dye = 1) => {
    log.length = 0;
    sheet.dye = dye;
    film.draw(at, { ...hero, falling });
    return { cover: film.cover, flooded: film.flooded, ink: [...log] };
  };
  return { sheet, shot };
}

beforeEach(() => {
  vi.stubGlobal('Path2D', Outline);
  ask(false);
});
afterEach(() => void vi.unstubAllGlobals());

test('every beat lasts as long as in the approved film', () => {
  expect({ BEATS, LENGTH, ANSWER, PASS: [0, 1, 2, 3, 4].map(PASS), SOAK, FALL, GONE }).toEqual(drawn.time);
});

describe.each(['desktop', 'phone'])('on a %s', (name) => {
  const frames = drawn.frames.filter(({ layout }) => layout === name);

  test('every scene prints the same as the approved film', () => {
    const { shot } = open(name);
    for (let scene = 0; scene < BEATS.length; scene++) {
      expect(frames.filter(({ at }) => Math.floor(at) === scene).length).toBeGreaterThanOrEqual(5);
    }
    for (const { at, dye, cover, flooded, ink } of frames) {
      expect(shot(at, dye), `at ${at}, ink ${dye}`).toEqual({ cover, flooded, ink });
    }
  });

  test('with reduced motion a scene is at once the screen it leads to', () => {
    ask(true);
    const { shot } = open(name);
    for (let scene = 0; scene < BEATS.length; scene++) {
      const last = frames.find(({ at, dye }) => at === scene + 1 && dye === 1)!;
      for (const way of [0.01, 0.5, 0.99]) expect(shot(scene + way).ink, `at ${scene + way}`).toEqual(last.ink);
    }
  });
});

test('the sheet knows when its room has changed', () => {
  const { sheet } = open('phone');
  expect([sheet.w, sheet.h, sheet.stale]).toEqual([1170, 2532, false]);
  vi.stubGlobal('devicePixelRatio', 2);
  expect(sheet.stale).toBe(true);
});

test('a place on the page is found in device pixels and stays on the sheet', () => {
  const { sheet } = open('phone');
  const at = (left: number, top: number, width: number, height: number) => ({ getBoundingClientRect: () => ({ left, top, width, height }) });
  Object.assign(sheet.canvas, at(10, 20, 390, 844));
  expect(sheet.box(at(20, 30, 100, 50) as Element)).toEqual({ x: 30, y: 30, w: 300, h: 150 });
  expect(sheet.box(at(301, 815, 100, 50) as Element)).toEqual({ x: 870, y: 2382, w: 300, h: 150 });
});

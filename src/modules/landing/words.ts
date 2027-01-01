// The words of all screens. They are ink too: every sentence takes its weight and gives it back at its moment of the take.
import { part, SWELL } from '../../ui/motion';
import { ANSWER, LENGTH, PASS, SOAK } from './film';
import { LAST, type Take } from './take';

// Who, comes from, stands at, leaves at, is gone at. w: the share of ink it has now.
type Cue = [who: string | HTMLElement, from: number, full: number, leaves: number, gone: number];
interface Line { list: HTMLElement[]; from: number; full: number; leaves: number; gone: number; w?: number }

const at = (scene: number, ms: number) => scene + ms / LENGTH[scene]!;
const away = (scene: number): [number, number] => [scene, at(scene, 170)];
const stays: [number, number] = [LAST + 2, LAST + 2];
const answer = (scene: number) => ANSWER[scene]!, end = (scene: number) => at(scene, LENGTH[scene]!);

const CUES: Cue[] = [
  ['.hero .words', -2, -1, ...away(0)],
  ['.five h2', at(0, 880), at(0, 1320), ...away(1)],
  ['.five .line.server', at(0, 960), at(0, 1380), at(0, answer(0) - 40), at(0, answer(0) + 160)],
  ['.proved', at(0, answer(0) + 240), at(0, answer(0) + 760), ...away(1)],
  ['.late h2', at(1, 760), at(1, 1200), ...away(2)],
  ['.late .line.server', at(1, 920), at(1, 1340), ...away(2)],
  ['.late .device', at(1, answer(1) + 720), at(1, answer(1) + 1200), ...away(2)],
  ['.nodes', at(2, 1040), at(2, 1480), ...away(3)],
  ['.receipt', at(2, answer(2) + 560), at(2, answer(2) + 1040), ...away(3)],
  ['.try .words', at(2, answer(2) + 820), end(2), ...away(3)],
  ['.two h2', at(3, 820), at(3, 1260), ...away(4)],
  ['.who:not(.other, .both)', at(3, 1340), at(3, 1740), ...away(4)],
  ['.other', at(3, 1540), at(3, 1940), ...away(4)],
  ['.both', at(3, 1860), at(3, 2260), ...away(4)],
  ['.two .more', at(3, 1980), end(3), ...away(4)],
  ['.one h2', at(4, 860), at(4, 1300), ...away(5)],
  ['.yours', at(4, 1480), at(4, 1900), ...away(5)],
  ['.lock', at(4, 1660), at(4, 2100), ...away(5)],
  ['.one .more', at(4, 1900), end(4), ...away(5)],
  ['header :is(.find, .vote)', -2, -1, ...away(5)],        // the last screen has both of them in its middle
  ['.none h2', at(5, 1160), at(5, 1600), ...stays],
  ['.address', at(5, 1300), at(5, 1720), ...stays],
  ['.cast', at(5, 1380), at(5, 1800), ...stays],
  ['.facts', at(5, 1460), at(5, 1880), ...stays],
  ['.down', at(5, 1520), end(5), ...stays],
];

export class Words {
  private readonly lines: Line[];
  private readonly answers: { says: HTMLElement; soak?: number }[];
  private readonly stage: HTMLElement;
  private readonly lead: HTMLElement;
  private readonly white: HTMLElement;
  private readonly dark: HTMLElement;

  constructor(page: Document) {
    const $ = (s: string) => page.querySelector<HTMLElement>(s)!, $$ = (s: string) => [...page.querySelectorAll<HTMLElement>(s)];
    this.stage = $('.stage');
    this.lead = $('.stage > header');
    this.white = $('.on-ink');
    this.dark = $('.forget');
    this.answers = $$('.rows span.words').map(says => ({ says }));
    const cues = CUES.concat(
      $$('.rows b').map((ask, r): Cue => [ask, at(0, 860 + 70 * r), at(0, 1260 + 70 * r), ...away(1)]),
      this.answers.map(({ says }, r): Cue => [says, at(0, 960 + 70 * r), at(0, 1360 + 70 * r), ...away(1)]),
    );
    this.lines = cues.map(([who, from, full, leaves, gone]) => ({ list: typeof who === 'string' ? $$(who) : [who], from, full, leaves, gone }));
  }

  show({ here, leap, dye }: Take) {
    const stands = leap || Math.abs(here - Math.round(here)) > .01 ? -1 : Math.round(here);
    for (let i = 0; i <= LAST; i++) this.stage.classList.toggle(`at-${i}`, i === stands);
    for (const line of this.lines) {
      const { list, from, full, leaves, gone } = line, w = here <= from || here >= gone ? 0 : dye * Math.min(SWELL(part(here, from, full)), 1 - part(here, leaves, gone));
      if (w === line.w) continue;
      line.w = w;
      for (const el of list) { el.style.setProperty('--here', w.toFixed(3)); el.classList.toggle('dry', !w); }
    }
    this.answers.forEach((row, r) => {                     // an answer turns black together with its number
      const soak = SWELL(part(here, at(0, PASS(r)), at(0, PASS(r) + SOAK)));
      if (soak !== row.soak) row.says.style.setProperty('--soak', (row.soak = soak).toFixed(3));
    });
  }
  /** Dark words above, white words where the ink runs under them. cover: that ink, in device pixels. k: how many make one CSS pixel. */
  shade(here: number, cover: string | null, k: number) {
    const { lead, white, dark, stage } = this;
    white.style.visibility = cover ? 'visible' : '';
    if (!cover) { if (lead.style.clipPath) lead.style.clipPath = dark.style.clipPath = ''; return; }
    const p = cover.replace(/([MLHVA])([^MLHVAZ]*)/g, (_, op: string, args: string) => op + args.trim().split(/[ ,]+/).map((v, i) => op === 'A' && i > 1 && i < 5 ? v : +(+v / k).toFixed(2)).join(' '));
    const outside = (height: number) => `path(evenodd, "M0 0H${innerWidth + 9}V${height}H0Z${p}")`;
    white.style.clipPath = `path("${p}")`;
    lead.style.clipPath = outside(lead.offsetHeight);
    dark.style.clipPath = here > 2 && here < 3 ? outside(stage.offsetHeight) : '';
  }
}

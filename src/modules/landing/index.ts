import { Film, OLIVE, PAPER, Sheet } from './film';
import { startLie } from './lie';
import { startLive } from './live';
import { startScroll } from './scroll';
import { Take } from './take';
import { Frames } from './time';
import { Words } from './words';

/** Starts the page and returns what stops it: no listener, frame or timer is left. */
export function startLanding(page: Document): () => void {
  page.documentElement.dataset.landing = 'on';
  const $ = <T extends HTMLElement>(s: string) => page.querySelector<T>(s)!, $$ = (s: string) => [...page.querySelectorAll<HTMLElement>(s)];
  const frames = new Frames(), life = new AbortController(), bar = page.querySelector<HTMLMetaElement>('meta[name=theme-color]')!;
  const sheet = new Sheet($<HTMLCanvasElement>('.stage canvas')), film = new Film(sheet), words = new Words(page);
  const table = $$('.rows li').map(li => ({ n: li.dataset.n!, room: li.querySelector('i')! }));

  const take = new Take(leaving => {
    if (leaving) lie.leave();
    frames.animate(play);
  });
  const lie = startLie(page, { sheet, animate: step => frames.animate(step), here: () => take.here, home: () => scroll.far(0), resize }, life.signal);
  const scroll = startScroll(page, take, () => { lie.leave(); show(); }, life.signal);

  function show() {                                        // everything on the screen follows from the take
    const { here, leap } = take;
    sheet.dye = take.dye;
    $('.hero').classList.toggle('leaving', here > 0 || !!leap);
    words.show(take);
    lie.ink();
    if (here === 0) lie.paint(); else film.draw(here, lie.printed());
    words.shade(here, here === 0 ? null : film.cover, sheet.k);
    const top = here && film.flooded ? OLIVE : PAPER;      // the flood goes on into the bar of the browser
    if (bar.content !== top) bar.content = top;
  }
  function play(dt: number) {
    take.move(dt, scroll.sure());
    show();
    if (!take.moving) scroll.arrived();
    scroll.settle();
    if (!take.here && !take.goal) lie.resume();
    return take.moving;
  }
  function resize() {
    if (sheet.stale) { sheet.fit(); sheet.cuts.clear(); }
    const box = (s: string) => sheet.box($(s)), [two, uno] = $$('.pair .box').map(el => sheet.box(el));
    film.fit({ rows: table.map(({ n, room }) => ({ n, ...sheet.box(room) })), seven: $$('.seven i').map(el => sheet.box(el)), two: two!, uno: uno!, second: box('.two .box'), first: box('.one .box'), zero: box('.none .box') });
    lie.fit();
    show();
    scroll.resize();
  }
  addEventListener('resize', resize, { signal: life.signal });
  const stopLive = startLive(page);

  scroll.restore();
  resize();
  $('.stage').classList.add('on');
  lie.open();
  return () => {
    life.abort();
    frames.stop();
    stopLive();
  };
}

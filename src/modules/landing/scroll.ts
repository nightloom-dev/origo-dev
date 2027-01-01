// One gesture is one scene: its first pixels start the scene, the rest of it changes nothing, see Take.step(). Nothing is blocked.
// The page scrolls as usual under a picture that stands still, and when the hand is quiet, the scroll position is put
// in line with the screen that is shown. Nobody can see that. Under the last screen the page is an ordinary sheet.
import { calm, clamp } from '../../ui/motion';
import { GAZE, LAST, LOOK, type Take } from './take';

/** What moves the page. far: a jump. Nothing: the scrollbar or the browser itself. */
type Hand = 'wheel' | 'touch' | 'keys' | 'far' | '';

/** Listens to every way of moving through the page. moved: the browser put the page at another screen by itself. */
export function startScroll(page: Document, take: Take, moved: () => void, signal: AbortSignal) {
  const $ = <T extends HTMLElement>(s: string) => page.querySelector<T>(s)!;
  const main = $('main'), stage = $('.stage'), hero = $('.hero'), finger = matchMedia('(pointer: coarse)');
  const quietly = { passive: true, signal };

  let hand: Hand = '', called = false, free = false, touched = false;
  let from = 0, seen = 0;                                  // where the gesture began, and the last position we know of
  let quiet = true, hush = 0, look = 0, fingers = 0;
  let active = -1e9;                                       // when the hand pushed last
  const stride = () => stage.getBoundingClientRect().height;
  const park = (i: number) => Math.round(i < LAST ? i * stride() : main.offsetHeight - stride());  // the last screen waits at the end of its room: the sheet begins right there
  const below = (y = scrollY) => y > park(LAST) + 2;
  const zoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;
  const nearest = () => clamp(Math.round(scrollY / stride()), 0, LAST);
  const jump = (top: number) => scrollTo({ top, behavior: 'instant' });
  const writes = () => page.activeElement?.tagName === 'INPUT';

  function gesture(by: Hand) {                             // seen, not scrollY: the page may have moved before anybody tells us about the wheel
    const end = park(LAST);
    free = take.goal === LAST && !take.moving && take.enough(1);
    if (free && by !== 'far' && seen < end - 1) jump(seen = end);        // whoever goes on pushing at the last screen comes to the sheet
    [hand, called, from, touched] = [by, below(seen), seen, true];
    listen();
  }
  function call(way: number) {
    if (called || zoomed()) return;
    called = true;
    take.step(way);
  }
  function listen() {
    quiet = false;
    clearTimeout(hush);
    hush = window.setTimeout(() => { if (fingers) return; quiet = true; settle(); }, hand === 'keys' ? 300 : 130);
  }
  function settle() { if (quiet && take.ready()) align(); }
  function align(anew = false) {                           // while somebody writes, a phone keeps the field above its keypad
    const last = take.goal === LAST, early = last && (take.here !== take.goal || !take.enough(1));         // the last screen keeps the sheet away until it has been seen
    const y = park(take.goal) - (early ? stride() : 0), writing = !anew && finger.matches && writes();
    hand = '';
    if (Math.abs(scrollY - y) > 1 && !writing && !zoomed() && (anew || !last || !below())) jump(y);
  }
  function restore() {                                     // the browser came back to an old place: that screen just stands there
    take.put(nearest());
    seen = scrollY;
  }
  // The sheet opens only from the last screen. Whoever flies there with strong pushes, or comes up from the sheet with one,
  // runs on the spot until the hand is quiet: nobody is thrown past the zero.
  function hold() {
    const end = park(LAST), low = end - stride();
    if (!hand || hand === 'far') return;
    if (!free && scrollY > end - stride() / 2) jump(low);
    else if (take.goal === LAST && from > end + 2 && scrollY < low) jump(end - 2);
  }
  addEventListener('scroll', () => {
    const y = scrollY / stride();
    hold();
    if (!touched && performance.now() < 2500) { restore(); moved(); }
    else if (hand === 'keys' && Math.abs(scrollY - from) > 8) call(Math.sign(scrollY - from));
    else if (!hand && nearest() !== take.goal && Math.abs(y - take.goal) > .5) take.go(nearest());
    if (below(seen) && !below()) take.back();
    seen = scrollY;
    listen();
  }, quietly);

  // A wheel tells nothing about fingers. A new push shows as a pause, a turn, or a stream that swells again after it had
  // run dry. Whoever does not stop pushing makes a new push every 700 ms, and on a finished screen as soon as it has been seen.
  // What goes on by itself is no push: a stream that has lost half of its speed, a free wheel whose notches come later and
  // later, fingers that rest on the trackpad, tremble and creep.
  const push = { at: -1e9, last: -1e9, gap: 0, n: 0, way: 0, sum: 0, peak: 0, top: 0, low: 1e9, slow: 1e9 };
  addEventListener('wheel', e => {
    if (e.ctrlKey) return;                                 // that is a zoom
    const p = Math.abs(e.deltaY) * (e.deltaMode ? 30 : 1), way = Math.sign(e.deltaY), t = e.timeStamp, gap = t - push.last;
    if (below(seen)) push.at = t;                          // in the sheet nobody waits for a scene: the time counts from the last screen on
    const age = t - push.at;
    const speed = p * 16 / clamp(gap, 16, 200);            // a busy page gets several events as one: the step is long, the speed is not
    const later = push.n > 3 && gap > 1.05 * push.gap && gap < 2.5 * push.gap, pause = gap > (later ? 1000 : 200);
    const turn = way && way !== push.way && (p > 3 || push.sum < -12);
    const again = age > 250 && p > 2 * push.low + 12 && speed > 2 * push.slow + 12, fresh = pause || turn || again;
    take.idle = t - active;
    const on = age > 700 && speed > .5 * push.top && (take.here !== take.goal || take.enough(way, GAZE));
    Object.assign(push, { last: t, gap });
    if (!p) return;
    if (fresh) Object.assign(push, { n: 0, top: 0 });
    if (fresh || on) { gesture('wheel'); Object.assign(push, { at: t, way, sum: 0, peak: 0, low: 1e9, slow: 1e9 }); }
    push.n++;
    push.sum = push.sum * Math.exp(-gap / 300) + p * way * push.way;
    push.peak = Math.max(push.peak, p);
    push.top = Math.max(push.top, speed);
    if (p < .6 * push.peak) Object.assign(push, { low: Math.min(push.low, p), slow: Math.min(push.slow, speed) });
    if (push.sum > 16) {
      call(push.way);
      if (speed > .5 * push.top) active = t;               // the hand itself, not the run-out of a flick
    }
    hand = 'wheel';
    listen();
  }, quietly);

  const swipe = { x: 0, y: 0, way: 0 };
  addEventListener('touchstart', e => {
    const { clientX: x, clientY: y } = e.touches[0]!;
    fingers = e.touches.length;
    take.idle = performance.now() - active;
    gesture('touch');
    Object.assign(swipe, { x, y, way: 0 });
  }, quietly);
  addEventListener('touchmove', e => {
    if (fingers > 1 || hero.classList.contains('pulling')) return;
    const { clientX: x, clientY: y } = e.touches[0]!, d = swipe.y - y, way = Math.sign(d);
    if (way === swipe.way) { Object.assign(swipe, { x, y }); return; }   // it goes on in the same direction
    if (Math.abs(d) < 12 || Math.abs(d) < Math.abs(swipe.x - x)) return;
    if (swipe.way) gesture('touch');                       // the finger turned back
    Object.assign(swipe, { x, y, way });
    call(way);
  }, quietly);
  for (const end of ['touchend', 'touchcancel'] as const) addEventListener(end, e => { fingers = e.touches.length; if (swipe.way) active = performance.now(); listen(); }, quietly);

  addEventListener('keydown', e => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || writes()) return;
    const end = { End: LAST, Home: 0 }[e.key] ?? (e.metaKey ? { ArrowDown: LAST, ArrowUp: 0 }[e.key] : undefined);
    if (end !== undefined) far(end);
    else if (/^(Page|Arrow| )/.test(e.key)) {
      take.idle = performance.now() - active;
      active = performance.now();
      gesture('keys');
    }
  }, { signal });

  // ---- whoever comes to a screen with the keyboard or by a link gets that screen

  const screens = [...stage.querySelectorAll('section')];
  function far(to: number, soon = false) { gesture('far'); take.go(to, soon); }
  let tab = false;
  addEventListener('keydown', e => { tab = e.key === 'Tab'; }, { capture: true, signal });
  addEventListener('pointerdown', () => { tab = false; }, { capture: true, signal });
  stage.addEventListener('focusin', e => {
    const to = screens.indexOf((e.target as Element).closest('section')!);
    if (to < 0) return;
    if (to !== take.goal) far(to, tab);                    // nobody sits through a scene to see where the focus went
    else if (tab && to === LAST && below()) jump(park(LAST));
  }, { signal });
  $('.up').addEventListener('click', e => { e.preventDefault(); far(0); jump(0); }, { signal });
  $('.down').addEventListener('click', e => {
    e.preventDefault();
    gesture('far');
    scrollTo({ top: main.offsetHeight, behavior: calm() ? 'instant' : 'smooth' });
    $('#sheet').focus({ preventScroll: true });
  }, { signal });
  signal.addEventListener('abort', () => { clearTimeout(hush); clearTimeout(look); }, { once: true });

  let tall = 0, room = 0;                                  // the height of one screen and of all of them
  return {
    far, restore, settle,
    /** Whether the scroll position is final: the scrollbar may still be on its way. */
    sure: () => !!hand || quiet,
    /** A screen stands there. */
    arrived() {
      take.arrive();
      if (take.goal === LAST) { clearTimeout(look); look = window.setTimeout(settle, LOOK + 20); }
    },
    resize() {
      const deep = tall && seen > room - tall + 2 ? seen - room : null, anew = !!tall && (tall !== stride() || room !== main.offsetHeight);
      [tall, room] = [stride(), main.offsetHeight];
      if (anew && deep !== null) jump(Math.max(park(LAST), room + deep));          // somebody is reading the sheet
      else if (quiet && take.ready()) align(anew);
    },
  };
}

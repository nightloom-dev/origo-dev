import { vi } from 'vitest';
import { Outline, paper } from './canvas';

const WIDTH = 600, HEIGHT = 500, TOP = 300;

/**
 * Gives jsdom what it has no idea of: the sizes of the first screen, a canvas, capture of a pointer, media queries.
 * The digits stand in one row, each 90 wide, 100 apart. Time is fake. Answers with what the canvas was asked to print.
 */
export function browser({ reduced = false, coarse = false } = {}) {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced') ? reduced : coarse }));
  vi.stubGlobal('Path2D', Outline);
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('scrollTo', vi.fn());
  const { canvas, log } = paper(WIDTH, HEIGHT);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvas.getContext('2d'));
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(WIDTH);
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(HEIGHT);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const i = [...this.ownerDocument.querySelectorAll('.hero [role=spinbutton]')].indexOf(this);
    return i < 0 ? new DOMRect(0, 0, WIDTH, HEIGHT) : new DOMRect(i * 100, TOP, 90, HEIGHT - TOP);
  });
  Object.assign(Element.prototype, { getAnimations: () => [], setPointerCapture: () => {} });
  return log;
}

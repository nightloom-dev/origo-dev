import { unclosed, type OneCell, type ZeroCell } from '../../ui/digits';

/**
 * The one on its way to a closed zero, as `unclosed` draws it, and the line in the middle of its stroke:
 * the second ink soaks in from there.
 */
export function closing(from: OneCell, zero: ZeroCell, e: number, g: number): [path: string, axis: string] {
  const { path, edge, bend, cut } = unclosed(from, zero, e, g), { x, y, w, h, sv, sh } = zero;
  const middle = from.x + from.w - from.stem / 2, top = from.y + from.thick / 2, foot = from.y + from.h;
  const ring = edge(x + sv / 2, y + sh / 2, x + w - sv / 2, y + h - sh / 2);
  const axis = bend(ring, p => [middle, foot - (y + h - sh / 2 - p[1])], [middle, top],
    [[middle, top], [from.x, from.y + from.drop + from.thick / 2]], from.drop * Math.min(1, 6 * e) / 2);
  return [path, cut(axis).map(([x, y], i) => `${i ? 'L' : 'M'}${+x.toFixed(2)} ${+y.toFixed(2)}`).join('')];
}

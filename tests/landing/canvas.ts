import { createHash } from 'node:crypto';

/** Stands in for the one of the browser and keeps the outline it was made from. */
export class Outline {
  readonly d: string;
  constructor(d: string) { this.d = d; }
}
const short = (d: string) => createHash('sha256').update(d).digest('hex').slice(0, 10);
const say = (value: unknown) => typeof value === 'number' ? +value.toFixed(3) : value instanceof Outline ? short(value.d) : value;

/** A canvas that draws nothing and writes down everything it is asked to print. Outlines are written as their hash. */
export function paper(width: number, height: number) {
  const log: string[] = [];
  const ink = new Proxy({}, {
    get: (_, name) => (...args: unknown[]) => { log.push([name, ...args.map(say)].join(' ')); },
    set: (_, name, value) => { log.push(`${String(name)} = ${say(value)}`); return true; },
  });
  const canvas = { clientWidth: width, clientHeight: height, width: 0, height: 0, getContext: () => ink };
  return { canvas: canvas as unknown as HTMLCanvasElement, log };
}

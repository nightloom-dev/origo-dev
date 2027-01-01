// Fast or full: how much the reader wants to know. The same choice stands on every screen that shows a balance.

export const DEPTH = { name: 'How much to check', options: [{ full: false, label: 'Fast' }, { full: true, label: 'Full' }] } as const;

/** full: what the reader chose. whole: how much of the whole state is read here, from 0 to 1. size: of that state, in words. */
export interface Depth { full: boolean; whole: number; size: string }

const deep = ({ full, whole }: Depth) => full && whole < 1;  // the reader wants to know it all, and the device is not there yet

// What a balance may say about itself. ok: every slot the server has named is proven.
export const sure = (ok: boolean, depth: Depth) => ok && !deep(depth);
// Until the whole state is read, the ink stays thinner than the stroke. part: the share that is proven so far.
export const share = (ok: boolean, part: number, { whole }: Depth) => ok ? .3 + .7 * whole : part;
// slots: what was checked, in words, such as "all 3 slots".
export const words = (ok: boolean, slots: string, { full, whole, size }: Depth) => !ok ? 'Your device is checking\nevery slot of it.'
  : !full ? `Your device checked ${slots}.\nOne could still be hidden.`
  : whole < 1 ? `Your device is reading the whole state,\n${size}.` : 'Your device read the whole state.\nNothing is hidden.';

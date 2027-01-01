// What this device checks. In this version every check only takes its time and says how it ended.
// The real one runs in a Web Worker and answers in the same shape: { ok, ms }.

import { pause } from './motion.js';

export const STAGES = ['State root', 'Tip header', 'Proof of work', 'History proof', 'Genesis'];

// From block 0 to the tip. The first stage to be done is the last one in the row.
export async function chain(done) {
  const took = [180, 120, 260, 1100, 240];
  for (let i = 4; i >= 0; i--) { await pause(took[i]); done?.(i, took[i]); }
  return { ok: true, ms: 1900, took };
}

export const slot = async () => { await pause(46); return { ok: true, ms: 3.6 }; };
export const lock = async () => { await pause(70); return { ok: true, ms: 6 }; };
export const wholeState = async (part = 1) => { await pause(740 * part); return { ok: true, ms: 740 }; };
export const receipt = async r => { await pause(120); return { ok: !r.broken, ms: 12 }; };
export const vote = async v => { await pause(90 + v.locks); return { ok: v.claimed === v.proven, ms: v.locks * 4 }; };

// What the reader may call the machine in front of them.
export function device() {
  const { userAgent: ua, maxTouchPoints } = navigator;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || /Macintosh/.test(ua) && maxTouchPoints > 1) return 'iPad';
  if (/Android/.test(ua)) return 'phone';
  if (/Macintosh/.test(ua)) return 'Mac';
  return /Windows/.test(ua) ? 'PC' : 'computer';
}

// The picture for X, 1200 by 675. It shows what black is made of: two plates, a third apart.
// On the left only the server, on the right only this device, and where they cover each other, what is proven.
import type { TipResult } from '../contracts';
import { cut, stems } from './cut';
import { digit } from './digits';
import { formatCount, formatDate, formatSize, formatTook } from './format';
import { G, I, LAST, O, R } from './letters';

export const W = 1200;
export const H = 675;
const SHIFT = 305;
const M = 32;
const LETTER = .04208;
const LETTERS: [at: number, d: string][] = [[0, O], [658, R], [1124, I], [1408.8, G], [LAST, O]];

/** What stands on the picture. `\n` is a new line. */
export interface CardWords {
  /** The big number. */
  number: string;
  /** What is proven. It stands on black, right above the number. */
  title: string;
  /** What the server did or the recording holds, and what this device did. */
  left: string;
  right: string;
  foot: string;
  /** The post that goes with the picture. */
  post: string;
}

/** What the reader may call the machine in front of them. */
function device(): string {
  const { userAgent: ua, maxTouchPoints } = navigator;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'phone';
  if (/Macintosh/.test(ua)) return 'Mac';
  return /Windows/.test(ua) ? 'PC' : 'computer';
}

/**
 * The words about the newest block: only what was measured here. `null` unless the block is verified and it is known from where.
 * The picture goes around without the page, so in recorded data it says by itself that it is a recording, and of which day.
 */
export function cardOf({ block: { status, block }, trust, cost }: TipResult, recorded = false): CardWords | null {
  if (status !== 'verified' || !block || !trust) return null;
  const number = formatCount(block.height), mine = `My ${device()}`, took = formatTook(cost.milliseconds);
  const whole = trust.kind === 'history_step';
  const start = whole ? 'block 0' : `block ${formatCount(trust.height)}`;
  const rest = whole ? '0 trusted servers' : `Checkpoint ${formatCount(trust.height)},\nsigned by ${trust.publisher}`;
  const day = formatDate(block.time), size = formatSize(cost.bytes);
  return {
    number,
    title: `Parano1d is verified\nfrom ${start} to block`,
    left: recorded ? `The recording holds\n${size} of proof\nfrom ${day}` : `The server sent\n${size} of proof`,
    right: `${mine}\nchecked it in ${took}`,
    foot: rest,
    post: `${mine} checked ${recorded ? 'a recording of ' : ''}Parano1d from ${start} to block ${number}${recorded ? `, ${day},` : ''} in ${took}. ${rest.replace('\n', ' ')}. $NOID #beyondquantum`,
  };
}

/** `away`: how far the plates still are from their places, 1 is outside of the picture. */
export function paint(ink: CanvasRenderingContext2D, { number, title, left, right, foot }: CardWords, away: number): void {
  ink.save();
  ink.fillStyle = '#ffffff';
  ink.fillRect(0, 0, W, H);
  ink.globalCompositeOperation = 'multiply';
  ink.fillStyle = '#7a7a00';
  ink.fillRect(-(W - SHIFT) * away, 0, W - SHIFT, H);
  ink.fillStyle = '#2b2be0';
  ink.fillRect(SHIFT + (W - SHIFT) * away, 0, W - SHIFT, H);
  ink.restore();
  if (away > .001) return;

  ink.fillStyle = '#ffffff';
  const cells = cut(number), share = cells[0]?.w ?? 1, most = W - 2 * M;
  const w = Math.min(share * most, 230), room = w / share, top = 188, high = 362;
  let x = (W + room) / 2;
  if (room < most) x = Math.min(SHIFT + M - 4 + room, W - M); // a short number begins where black begins, if it has the room
  for (const cell of cells) {
    x -= (cell.g + cell.w) * room;
    ink.save();
    ink.translate(x, top);
    ink.fill(new Path2D(digit(cell.c, w, high, ...stems(w, high))));
    ink.restore();
  }
  const write = (text: string, x: number, y: number, size: number, lead: number, room: number, end = false) => {
    ink.font = `600 ${size}px Archivo, 'Helvetica Neue', Arial, sans-serif`;
    ink.letterSpacing = `${-.02 * size}px`;
    ink.textAlign = end ? 'right' : 'left';
    ink.textBaseline = 'alphabetic';
    text.split('\n').forEach((line, i) => ink.fillText(line, x, y + i * lead, room));
  };
  const black = W - 2 * SHIFT - 2 * 28, side = SHIFT - 2 * 28, logo = 28 + (LAST + 600) * LETTER;
  write(left, M, 56, 27, 32, side);
  write(title, SHIFT + 28, 64, 42, 46, black);
  write(right, W - SHIFT + 28, 56, 27, 32, side);
  // The last line stands on the line of the logo. A long name of a publisher gets narrower and never runs into it.
  write(foot, W - SHIFT - 28, 622 - 32 * (foot.split('\n').length - 1), 27, 32, black - logo, true);
  for (const [at, d] of LETTERS) {
    ink.save();
    ink.translate(SHIFT + 28 + at * LETTER, 592);
    ink.scale(LETTER, LETTER);
    ink.fill(new Path2D(d), 'evenodd');
    ink.restore();
  }
}

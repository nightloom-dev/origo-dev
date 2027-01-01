// The picture for X, 1200 by 675. It shows what black is made of: two plates, a third apart.
// On the left only the server, on the right only this device, and where they cover each other, what is proven.

import { act, h, link } from './dom.js';
import { digit } from './digits.js';
import { cut, stems } from './cut.js';
import { calm, curve, play } from './motion.js';
import { save } from './save.js';

const W = 1200, H = 675, SHIFT = 305, M = 32, CLOSE = curve(.4, 0, .1, 1);
const MARK = [
  [0, 'M0 300V413A300 300 0 0 0 300 713A300 300 0 0 0 600 413V300A300 300 0 0 0 300 0A300 300 0 0 0 0 300ZM384 270V443A84 84 0 0 1 300 527A84 84 0 0 1 216 443V270A84 84 0 0 1 300 186A84 84 0 0 1 384 270Z'],
  [658, 'M0 0V713H216V270A84 84 0 0 1 300 186H408V20.13A286.46 286.46 0 0 0 387.09 12.92A300 300 0 0 0 300 0H0Z'],
  [1124, 'M71.66 -293.91A118.8 118.8 0 0 0 28.22 -92.78A118.8 118.8 0 0 0 224.12 -155.72A118.8 118.8 0 0 0 71.66 -293.91ZM0 0V713H216V0H0Z'],
  [1408.8, 'M384 700.99V970A84 84 0 0 1 300 1054A84 84 0 0 1 216 970V883.5H0V940A300 300 0 0 0 300 1240A300 300 0 0 0 600 940V300A300 300 0 0 0 300 0A300 300 0 0 0 0 300V413A300 300 0 0 0 384 700.99ZM216 443V270A84 84 0 0 1 300 186A84 84 0 0 1 384 270V443A84 84 0 0 1 300 527A84 84 0 0 1 216 443Z'],
  [2066.8, 'M0 300V413A300 300 0 0 0 300 713A300 300 0 0 0 600 413V300A300 300 0 0 0 300 0A300 300 0 0 0 0 300ZM384 270V443A84 84 0 0 1 300 527A84 84 0 0 1 216 443V270A84 84 0 0 1 300 186A84 84 0 0 1 384 270Z'],
];

// away: how far the plates still are from their places, 1 is outside of the picture
function paint(ink, { number, title, left, right, foot }, away) {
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
  const cells = cut(number), most = W - 2 * M, w = Math.min(cells[0].w * most, 230), room = w / cells[0].w, top = 188, high = 362;
  let x = (W + room) / 2;
  if (room < most) x = SHIFT + M - 4 + room;               // a short number begins where black begins
  for (const cell of cells) {
    x -= (cell.g + cell.w) * room;
    ink.save();
    ink.translate(x, top);
    ink.fill(new Path2D(digit(cell.c, w, high, ...stems(w, high))));
    ink.restore();
  }
  const write = (text, x, y, size, lead, end) => {
    ink.font = `600 ${size}px Archivo, 'Helvetica Neue', Arial, sans-serif`;
    ink.letterSpacing = `${-.02 * size}px`;
    ink.textAlign = end ? 'right' : 'left';
    ink.textBaseline = 'alphabetic';
    text.split('\n').forEach((line, i) => ink.fillText(line, x, y + i * lead));
  };
  write(left, M, 56, 27, 32);
  write(title, SHIFT + 28, 64, 42, 46);
  write(right, W - SHIFT + 28, 56, 27, 32);
  write(foot, W - SHIFT - 28, 622, 27, 32, true);
  for (const [at, d] of MARK) {
    ink.save();
    ink.translate(SHIFT + 28 + at * .04208, 592);
    ink.scale(.04208, .04208);
    ink.fill(new Path2D(d), 'evenodd');
    ink.restore();
  }
}

export function openCard(track, card) {
  if (track.on && track.what === card.number + card.title) { track.close(); return; }
  track.what = card.number + card.title;
  const canvas = h('canvas.card', { width: 2 * W, height: 2 * H, role: 'img', 'aria-label': [card.left, card.title + ' ' + card.number, card.right, card.foot].join('. ').replace(/\n/g, ' ') });
  const ink = canvas.getContext('2d');
  ink.scale(2, 2);
  const picture = () => new Promise(done => canvas.toBlob(done, 'image/png'));
  const note = h('p');
  track.open(h('div.made', canvas, h('div', h('h2', card.about ?? 'Only measured things are on it: the block, the size of the proof, the time and the device.'),
    h('p', act('Save the picture', async () => save('origo.png', await picture()), { id: 'save-card' })),
    h('p', link('Write a post on X', 'https://x.com/intent/post?text=' + encodeURIComponent(card.post))),
    h('p', act('Put it away', () => track.close(), { id: 'close-card' })), note)));
  play(canvas, calm() ? 0 : 900, t => paint(ink, card, 1 - CLOSE(t)));
}

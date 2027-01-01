// The certificate: one page of paper, written as a PDF by hand. The number is drawn with the same numerals as on the screen.

import { digit } from './digits.js';
import { home, many, num, short } from './format.js';
import { cut, stems } from './cut.js';
import { code } from './qr.js';

const W = 595, H = 842, M = 40, f = v => v.toFixed(2);

// An outline of the numerals in the words of a PDF. Round corners become curves.
function outline(d, dx, dy) {
  let x = 0, y = 0, out = '';
  const at = (px, py) => `${f(dx + px)} ${f(H - dy - py)}`;
  for (const [, op, args] of d.matchAll(/([MLAZ])([^MLAZ]*)/g)) {
    const v = args.trim().split(' ').map(Number);
    if (op === 'Z') { out += 'h\n'; continue; }
    const [nx, ny] = v.slice(-2);
    if (op !== 'A') out += `${at(nx, ny)} ${op === 'M' ? 'm' : 'l'}\n`;
    else {
      const r = v[0], sweep = v[4] ? 1 : -1, half = Math.hypot(nx - x, ny - y) / 2;
      if (r > .01 && half > .001) {
        const deep = Math.sqrt(Math.max(0, r * r - half * half)), ux = (nx - x) / half / 2, uy = (ny - y) / half / 2;
        const cx = (x + nx) / 2 - sweep * uy * deep, cy = (y + ny) / 2 + sweep * ux * deep, a = Math.atan2(y - cy, x - cx), turn = sweep * 2 * Math.asin(Math.min(1, half / r)), k = 4 / 3 * Math.tan(turn / 4), b = a + turn;
        out += `${at(x - k * r * Math.sin(a), y + k * r * Math.cos(a))} ${at(nx + k * r * Math.sin(b), ny - k * r * Math.cos(b))} ${at(nx, ny)} c\n`;
      } else out += `${at(nx, ny)} l\n`;
    }
    [x, y] = [nx, ny];
  }
  return out;
}

const plain = text => [...String(text).replace(/\u00a0/g, ' ')].map(c => ({ '…': '\\205', '“': '\\223', '”': '\\224', '’': '\\222', '(': '\\(', ')': '\\)', '\\': '\\\\' })[c] ?? (c.charCodeAt(0) < 127 ? c : '?')).join('');

export function certificate({ total, block, date, root, header, places }) {
  let page = '.082 .082 0 rg\n';
  const text = (t, x, y, size = 10, bold = false, grey = false) => { page += `${grey ? '.435 .435 .435' : '.082 .082 0'} rg BT /${bold ? 'B' : 'R'} ${size} Tf ${f(x)} ${f(H - y)} Td (${plain(t)}) Tj ET\n`; };
  const number = (n, x, y, w, h) => { let at = x + w; page += '.082 .082 0 rg\n'; for (const cell of cut(n)) { at -= (cell.g + cell.w) * w; page += outline(digit(cell.c, cell.w * w, h, ...stems(cell.w * w, h)), at, y); } page += 'f\n'; };

  text(`On ${date} these places held`, M, 70, 20, true);
  text('this much NOID.', M, 94, 20, true);
  number(num(total), M, 122, W - 2 * M, 150);
  let y = 312;
  for (const a of places.slice(0, 18)) {
    text(a.note, M, y, 10, false, true);
    text(short(a.address, 14, 10), M + 150, y);
    text(a.contract ? `opens at block ${num(a.opens)}` : many(a.slots.length, 'slot'), M + 330, y, 10, false, true);
    const n = num(a.holds).replace(/\u00a0/g, ' ');
    text(n, W - M - [...n].reduce((w, c) => w + (c === ' ' ? 2.78 : 5.56), 0), y);
    y += 17;
  }
  y = Math.max(y + 24, 606);
  for (const [k, v] of [['Block', num(block)], ['State root', root], ['Header', header]]) { text(k, M, y, 9, false, true); text(v, M + 70, y, 9); y += 15; }

  const link = home(), dots = code(link), size = 92 / dots.length;
  page += '.082 .082 0 rg\n';
  dots.forEach((row, i) => row.forEach((on, j) => { if (on) page += `${f(M + j * size)} ${f(H - (680 + (i + 1) * size))} ${f(size + .05)} ${f(size + .05)} re\n`; }));
  page += 'f\n';
  text('Checked on this device from block 0. No server had to be trusted.', M + 112, 700, 10, true);
  text('Keep the frozen proof next to this page. Drop it on the page below, and', M + 112, 720, 10, false, true);
  text('any device checks the number again, also when no node remembers the block.', M + 112, 734, 10, false, true);
  text(link, M + 112, 758, 9);

  const parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 4 0 R /Resources << /Font << /R 5 0 R /B 6 0 R >> >> >>`, `<< /Length ${page.length} >>\nstream\n${page}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>', `<< /Title (Origo certificate, block ${block}) /Creator (Origo) >>`];
  let out = '%PDF-1.4\n';
  const at = parts.map((p, i) => { const here = out.length; out += `${i + 1} 0 obj\n${p}\nendobj\n`; return here; }), end = out.length;
  return `${out}xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${at.map(a => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${parts.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${end}\n%%EOF\n`;
}

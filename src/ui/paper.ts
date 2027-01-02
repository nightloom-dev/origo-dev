// The certificate: one page of paper, written as a PDF by hand. The number is drawn with the same numerals as on the screen.
import type { FrozenResult } from '../contracts';
import { formatAmount, formatCount, formatDate, formatMany, formatNoid, formatTime, shorten } from './format';
import { home, plate, provenOf, trustWords, wholeNoid } from './frozen';
import { code } from './qr';
import { CAVEAT_TEXT, sourced } from './text';

const W = 595, H = 842, M = 40, MOST = 17, f = (v: number) => v.toFixed(2);

// An outline of the numerals in the words of a PDF. Round corners become curves.
function outline(d: string, dx: number, dy: number): string {
  let x = 0, y = 0, out = '';
  const at = (px: number, py: number) => `${f(dx + px)} ${f(H - dy - py)}`;
  for (const [, op, args] of d.matchAll(/([MLAZ])([^MLAZ]*)/g)) {
    if (op === 'Z') { out += 'h\n'; continue; }
    const v = args!.trim().split(' ').map(Number), nx = v.at(-2)!, ny = v.at(-1)!;
    if (op !== 'A') out += `${at(nx, ny)} ${op === 'M' ? 'm' : 'l'}\n`;
    else {
      const r = v[0]!, sweep = v[4] ? 1 : -1, half = Math.hypot(nx - x, ny - y) / 2;
      if (r > .01 && half > .001) {
        const deep = Math.sqrt(Math.max(0, r * r - half * half)), ux = (nx - x) / half / 2, uy = (ny - y) / half / 2;
        const cx = (x + nx) / 2 - sweep * uy * deep, cy = (y + ny) / 2 + sweep * ux * deep, a = Math.atan2(y - cy, x - cx);
        const turn = sweep * 2 * Math.asin(Math.min(1, half / r)), k = 4 / 3 * Math.tan(turn / 4), b = a + turn;
        out += `${at(x - k * r * Math.sin(a), y + k * r * Math.cos(a))} ${at(nx + k * r * Math.sin(b), ny - k * r * Math.cos(b))} ${at(nx, ny)} c\n`;
      } else out += `${at(nx, ny)} l\n`;
    }
    [x, y] = [nx, ny];
  }
  return out;
}

// Helvetica of a PDF has the letters of Western Europe only. What it lacks becomes a question mark.
const SIGNS: Record<string, string> = { '…': '\\205', '“': '\\223', '”': '\\224', '’': '\\222', '(': '\\(', ')': '\\)', '\\': '\\\\', '\u00a0': ' ' };
const sign = (c: string) => SIGNS[c] ?? (/[ -~]/.test(c) ? c : /[¡-ÿ]/.test(c) ? `\\${c.charCodeAt(0).toString(8)}` : null);
const plain = (text: string) => [...text].map((c) => sign(c) ?? '?').join('');
const printable = (text: string) => [...text].every((c) => sign(c) !== null);

/** The PDF as text of one byte per letter. `null` when the result is not verified: then there is nothing to certify. `recorded`: no server sent the data. */
export function certificate(result: FrozenResult, recorded = false): string | null {
  const proven = provenOf(result);
  if (!proven) return null;
  const { block, stateRoot, total, trust, notChecked, places } = proven, sum = wholeNoid(total);
  let page = '';
  const text = (t: string, x: number, y: number, size = 10, bold = false, grey = false) => { page += `${grey ? '.435 .435 .435' : '.082 .082 0'} rg BT /${bold ? 'B' : 'R'} ${size} Tf ${f(x)} ${f(H - y)} Td (${plain(t)}) Tj ET\n`; };

  text(`On ${formatDate(block.time)} ${places.length === 1 ? 'this address' : 'these places'} held`, M, 70, 20, true);
  text(`${sum ? 'this much NOID' : formatNoid(total)}.`, M, 94, 20, true);
  if (sum) page += `.082 .082 0 rg\n${outline(plate(sum, W - 2 * M, 150), M, 122)}f\n`;
  let y = sum ? 312 : 136;
  const shown = places.length > MOST ? places.slice(0, MOST - 1) : places;
  shown.forEach(({ name, address, total, coins }, i) => {
    page += `q ${M} ${f(H - y - 4)} 142 16 re W n\n`;      // a long name may not run into the address
    text(name.trim() && printable(name) ? name : `Place ${i + 1}`, M, y, 10, false, true);
    page += 'Q\n';
    text(shorten(address, 14, 10), M + 150, y);
    text(formatMany(coins, 'slot'), M + 330, y, 10, false, true);
    const n = formatAmount(total);
    text(n, W - M - [...n].reduce((w, c) => w + (/\d/.test(c) ? 5.56 : 2.78), 0), y);
    y += 17;
  });
  if (shown.length < places.length) { text(`and ${formatCount(places.length - shown.length)} more places. They are in the sum and in the frozen proof.`, M, y, 10, false, true); y += 17; }
  y = Math.max(y + 8, 606);
  for (const [k, v] of [['Sum', formatNoid(total)], ['Block', `${formatCount(block.height)}, ${formatTime(block.time)}`], ['State root', stateRoot], ['Block hash', block.hash]] as const) { text(k, M, y, 9, false, true); text(v, M + 70, y, 9); y += 15; }

  const link = home(), dots = code(link), size = 92 / dots.length;
  page += '.082 .082 0 rg\n';
  dots.forEach((row, i) => row.forEach((on, j) => { if (on) page += `${f(M + j * size)} ${f(H - (680 + (i + 1) * size))} ${f(size + .05)} ${f(size + .05)} re\n`; }));
  page += 'f\n';
  const [from, who] = trustWords(trust);
  text(`Checked on this device ${from}`, M + 112, 690, 10, true);
  text(who, M + 112, 704, 10, true);
  text('Keep the frozen proof next to this page. Drop it on the page below, and', M + 112, 724, 10, false, true);
  text('any device checks the number again, also when no node remembers the block.', M + 112, 738, 10, false, true);
  text(link, M + 112, 762, 9);
  for (let i = 0; i < notChecked.length; i += 2) text(notChecked.slice(i, i + 2).map((c) => sourced(CAVEAT_TEXT[c], recorded)).join(' '), M, 788 + 5.5 * i, 8, false, true);

  const parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 4 0 R /Resources << /Font << /R 5 0 R /B 6 0 R >> >> >>`, `<< /Length ${page.length} >>\nstream\n${page}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>', `<< /Title (Origo certificate, block ${block.height}) /Creator (Origo) >>`];
  let out = '%PDF-1.4\n';
  const at = parts.map((p, i) => { const here = out.length; out += `${i + 1} 0 obj\n${p}\nendobj\n`; return here; }), end = out.length;
  return `${out}xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${parts.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${end}\n%%EOF\n`;
}

// A proven sum as one page. It opens from a disk, without a network and without this site.
//
// The page has no checker inside, so it does not claim a check: anybody can change a page on a disk. Its words stay olive,
// and it says how to check the number again. There is no script in it, and its own policy forbids every request.
import type { FrozenResult } from '../contracts';
import { base64 } from './base64';
import { formatCount, formatDate, formatMany, formatNoid, formatTime } from './format';
import { home, plate, provenOf, trustWords, wholeNoid } from './frozen';
import { CAVEAT_TEXT, sourced } from './text';

const FONT = '/fonts/archivo-latin-wght-normal.woff2';

// The letters are the same for every page. Fetched ahead, they are there when the network is not.
let letters: Promise<string> | undefined;
/** Fetches the font from our own address. Call it when the action to save comes into view. */
export const prepare = () => letters ??= fetch(FONT)
  .then(async (answer) => { if (!answer.ok) throw new Error(`the font: ${answer.status}`); return base64(new Uint8Array(await answer.arrayBuffer())); })
  .catch(() => { letters = undefined; throw { said: 'That needs the network' }; });

const safe = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
// A narrow column breaks before the unit, not inside it.
const noid = (micro: bigint) => formatNoid(micro).replace(/\s(?=NOID$)/, ' ');
const fact = (name: string, ...lines: string[]) => `<div><dt>${safe(name)}</dt>${lines.map((line) => `<dd>${safe(line)}</dd>`).join('')}</div>`;
const number = (text: string, kind: string, w: number, h: number) =>
  `<svg class="${kind}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${text}"><path d="${plate(text, w, h)}"/></svg>`;

/**
 * `null` when the result is not verified. `file` is the frozen proof this very result came from: the page carries it along.
 * `recorded`: no server sent the data.
 */
export async function savedPage(result: FrozenResult, file?: Uint8Array, recorded = false): Promise<string | null> {
  const proven = provenOf(result);
  if (!proven) return null;
  const font = await prepare();
  const { block, stateRoot, total, trust, notChecked, places } = proven, sum = wholeNoid(total);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Origo, block ${block.height}</title>
<style>
@font-face { font-family: Archivo; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 100 900; }
${STYLE}</style>
</head>
<body>
<main>
  <div class="words"><h1>${places.length === 1 ? 'The page says this address' : 'The page says these places'}
held ${sum ? 'this much NOID' : formatNoid(total)}.</h1><p>The device that saved it
checked it on that block.</p></div>
${sum ? `  <div class="number">${number(sum, 'wide', 1376, 288)}${number(sum, 'thin', 358, 128)}</div>\n` : ''}  <dl>
${[fact('Sum', noid(total)), fact('Block', formatCount(block.height), block.hash), fact('Date', formatDate(block.time), formatTime(block.time)), fact('State root', stateRoot), fact('Checked', trustWords(trust).join(' '))].join('\n')}
  </dl>
  <h2>Where it lay. The names are the words of whoever saved the page.</h2>
  <dl>
${places.map(({ name, address, total, coins }) => fact(name || 'No name', noid(total), formatMany(coins, 'slot'), address)).join('\n')}
  </dl>
  <h2>What this does not prove</h2>
  <ul>${notChecked.map((c) => `<li>${sourced(CAVEAT_TEXT[c], recorded)}</li>`).join('')}</ul>
  <p class="foot">This page asks nobody, and it works from a disk. It does not check itself: to check the number again, drop the frozen proof on ${safe(home())}.${file ? ` <a download="origo-block-${block.height}.json" href="data:application/json;base64,${base64(file)}">Save the frozen proof</a>` : ''}</p>
</main>
</body>
</html>
`;
}

const STYLE = `* { box-sizing: border-box; margin: 0; }
body { color-scheme: light; background: #ffffff; color: #6f6f6f; font: 500 17px/24px Archivo, 'Helvetica Neue', Arial, sans-serif; letter-spacing: -.003em; -webkit-font-smoothing: antialiased; }
main { min-height: 100vh; padding: 40px 32px 32px; display: flex; flex-direction: column; }
.words { display: grid; grid-template-columns: 40% 60%; align-items: end; min-height: 76px; font-weight: 600; font-size: clamp(24px, 2.361vw, 34px); line-height: 1.118; letter-spacing: -.018em; white-space: pre-line; color: #7a7a00; }
h1, h2 { font: inherit; }
h2 { margin: 56px 0 16px; }
.words p { padding-left: 32px; }
.number { margin: 30px 0 32px; }
.words + dl { margin-top: 32px; }
svg { display: block; width: 100%; height: auto; fill: #7a7a00; }
.thin { display: none; }
dl { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px 32px; }
dt, dd { overflow-wrap: anywhere; }
dd { margin: 0; color: #7a7a00; }
ul { padding: 0; list-style: none; }
a { color: #2b2be0; text-decoration: none; }
:focus-visible { outline: 2px solid #2b2be0; outline-offset: 3px; }
.foot { margin-top: auto; padding-top: 40px; overflow-wrap: anywhere; }
@media (max-width: 700px) { main { padding: 24px 16px; } .words { grid-template-columns: 1fr; gap: 10px; } .words p { padding: 0; } .wide { display: none; } .thin { display: block; } dl { grid-template-columns: 1fr 1fr; gap: 16px; } }
`;

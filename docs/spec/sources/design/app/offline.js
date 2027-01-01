// A proof as one page. It opens from a disk, without a network and without this site, and checks what it carries.
// The letters, the numerals and the checker are inside. Another saved page can be dropped on it.
//
// proof: { kind: 'receipt' | 'balance', amount, hash, facts: [[label, text]] }, or nothing for an empty checker.

const own = async file => { const r = await fetch(new URL(file, import.meta.url)).catch(() => null); if (!r?.ok) throw { said: 'That needs the network' }; return r; };
const code = async file => (await (await own(file)).text()).replace(/^import .*$/gm, '').replace(/^export /gm, '');
const letters = async file => btoa(new Uint8Array(await (await own(file)).arrayBuffer()).reduce((text, b) => text + String.fromCharCode(b), ''));

// In this version the check is a checksum over everything the page carries. The real one brings the WASM checker along.
function sealOf({ kind, amount, hash, facts }) {
  let a = 0x811c9dc5;
  for (const c of JSON.stringify([kind, amount, hash, facts])) a = Math.imul(a ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return a.toString(16).padStart(8, '0');
}

// The parts are the same for every page. Fetched ahead, they are there when the network is not.
let parts;
export const prepare = () => parts ??= Promise.all([letters('fonts/archivo-latin-wght-normal.woff2'), code('digits.js'), code('cut.js'), code('motion.js'), code('num.js')]).catch(why => { parts = null; throw why; });

export async function offline(proof) {
  const [font, ...rest] = await prepare();
  const inside = proof ? JSON.stringify({ ...proof, seal: sealOf(proof) }).replace(/</g, '\\u003c') : 'null';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Origo, offline checker</title>
<style>
@font-face { font-family: Archivo; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 100 900; }
${STYLE}</style>
</head>
<body>
<main>
  <div class="words"><h1></h1><p></p></div>
  <div class="number"></div>
  <dl></dl>
  <form><label for="text">Drop another saved page here, or paste what is in it</label><input id="text" autocomplete="off" spellcheck="false"><button>Check it</button></form>
  <p class="foot">This page asks nobody. Everything it needs is inside, and it works from a disk.</p>
</main>
<script type="application/json" id="proof">${inside}</script>
<script>
${rest.join('\n')}
${sealOf}
(${checker})();
</script>
</body>
</html>
`;
}

const STYLE = `* { box-sizing: border-box; margin: 0; }
body { color-scheme: light; background: #ffffff; color: #6f6f6f; font: 500 17px/24px Archivo, 'Helvetica Neue', Arial, sans-serif; letter-spacing: -.003em; -webkit-font-smoothing: antialiased; }
main { min-height: 100vh; padding: 40px 32px 32px; display: flex; flex-direction: column; }
.words { display: grid; grid-template-columns: 40% 60%; align-items: end; min-height: 76px; font-weight: 600; font-size: clamp(24px, 2.361vw, 34px); line-height: 1.118; letter-spacing: -.018em; white-space: pre-line; }
h1 { font: inherit; }
.words p { padding-left: 32px; }
.number { margin: 30px 0 32px; }
.number svg { display: block; width: 100%; height: 100%; overflow: visible; isolation: isolate; }
.olive { fill: #7a7a00; }
.blue { fill: #2b2be0; mix-blend-mode: multiply; }
.server { color: #7a7a00; }
.device { color: #2b2be0; }
.proven { color: #151500; }
dl { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px 32px; }
dd { margin: 0; overflow-wrap: anywhere; }
form { display: flex; flex-wrap: wrap; gap: 0 28px; margin-top: 56px; align-items: center; }
label { flex-basis: 100%; }
input { flex: 1; min-width: 0; height: 44px; padding: 0; border: 0; background: none; font: inherit; color: #2b2be0; caret-color: #2b2be0; outline: none; box-shadow: inset 2px 0 0 #2b2be0; text-indent: 8px; }
button { height: 44px; padding: 0; border: 0; background: none; font: inherit; color: #2b2be0; cursor: pointer; }
:focus-visible { outline: 2px solid #2b2be0; outline-offset: 3px; }
.foot { margin-top: auto; padding-top: 40px; }
@media (max-width: 700px) { main { padding: 24px 16px; } .words { grid-template-columns: 1fr; gap: 10px; } .words p { padding: 0; } dl { grid-template-columns: 1fr 1fr; gap: 16px; } }
`;

// This runs in the saved page. Only what is written above is around it.
function checker() {
  const find = what => document.querySelector(what), [said, found] = [find('h1'), find('.words p')], box = find('.number'), big = new Big(), NBSP = '\u00a0';
  const num = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  const say = (el, text, whose) => { el.textContent = text; el.className = whose; };
  const fit = () => { const W = box.clientWidth, H = Math.round(Math.min(.32 * innerHeight, W / 7.74 / .36, 460)); box.style.height = H + 'px'; big.fit(0, W, H); };
  box.append(big.el);
  addEventListener('resize', fit);
  fit();

  async function check(proof) {
    const receipt = proof.kind === 'receipt', facts = whose => { find('dl').replaceChildren(...proof.facts.map(([k, v]) => { const el = document.createElement('div'); el.innerHTML = '<dt></dt><dd></dd>'; el.firstChild.textContent = k; say(el.lastChild, v, whose); return el; })); };
    say(said, receipt ? 'The receipt says\nthis much NOID was paid.' : 'The page says this address\nheld this much NOID.', 'server');
    say(found, 'Your device\nis checking it.', 'device');
    facts('server');
    if (sealOf(proof) !== proof.seal) {
      await big.lie(num(proof.amount), '', { ms: 0 });
      say(found, receipt ? 'Your device found\nno such payment.' : 'Your device found\nno such balance.', 'proven');
      return;
    }
    await big.show(cut(num(proof.amount)), { ms: 0 });
    await pause(400);
    big.check(1);
    say(said, receipt ? 'This much NOID\nwas paid.' : 'This address held\nthis much NOID.', 'proven');
    say(found, 'Your device checked it\nwithout asking anybody.', 'proven');
    facts('proven');
  }
  const read = text => {
    const inside = text.match(/<script type="application\/json" id="proof">([^]*?)<\/script>/)?.[1] ?? text;
    try { const proof = JSON.parse(inside); if (Number.isFinite(proof.amount) && Array.isArray(proof.facts)) return check(proof); } catch { /* it is something else */ }
    find('label').textContent = 'That is not a page saved by Origo. Drop another one, or paste what is in it';
  };
  find('form').addEventListener('submit', e => { e.preventDefault(); if (find('input').value.trim()) read(find('input').value); });
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', async e => { e.preventDefault(); const file = e.dataTransfer.files[0]; if (file) read(await file.text()); });

  const proof = JSON.parse(find('#proof').textContent);
  if (proof) return check(proof);
  say(said, 'This page needs\nthis many servers.', 'proven');
  say(found, 'Drop a saved receipt here,\nand your device checks it.', 'device');
  find('label').textContent = 'Drop a page saved by Origo here, or paste what is in it';
  big.show(cut('0'), { proven: true, ms: 0 });
}

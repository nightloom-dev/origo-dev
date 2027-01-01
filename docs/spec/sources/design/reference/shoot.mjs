// node docs/spec/sources/design/reference/shoot.mjs <folder with app/ and landing/> <out>
// Every screen of the design, without motion, on two sizes. The day is fixed: 15 January 2027.
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
const { chromium } = createRequire(import.meta.url)('@playwright/test');
const [root, out] = process.argv.slice(2);
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = createServer(async (q, a) => {
  let path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  try { const body = await readFile(join(root, path)); a.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }); a.end(body); }
  catch { a.writeHead(404); a.end(); }
}).listen(0);
await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const sizes = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } };
const problems = [];
async function page(size, slow) {
  const context = await browser.newContext({ ...sizes[size], reducedMotion: 'reduce', locale: 'en-US', timezoneId: 'UTC', acceptDownloads: true });
  const p = await context.newPage();
  await p.clock.setFixedTime('2027-01-15T09:45:00Z');
  p.on('pageerror', e => problems.push(`${size}: ${e.message}`));
  if (slow) await p.route('**/device.js', async r => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace(/await pause\(/g, 'await pause(1e8 + ') }); });
  return p;
}
const shot = (p, size, name, fullPage = true) => p.screenshot({ path: `${out}/${size}/${name}.png`, fullPage, animations: 'disabled' });
const open = async (p, hash) => { await p.goto('about:blank'); await p.goto(`${base}/app/${hash}`); await p.waitForTimeout(2600); };

async function app(size) {
  await mkdir(`${out}/${size}`, { recursive: true });
  const p = await page(size);
  await open(p, '#check');
  const ids = await p.evaluate(async () => { const s = await import('/app/server.js'); return { ...s.examples, mine: s.addressOf('savings') }; });
  const screens = { check: '#check', portfolio: '#portfolio', receipts: '#receipts-ada', 'receipts-false': '#receipts-invoice', 'vaults-funds': '#vaults', 'vaults-exchange': '#vaults-exchange',
    'vaults-pools': '#vaults-pools', 'vaults-votes': '#vaults-votes', lab: '#lab', developers: '#developers', address: '#address-' + ids.someone, 'address-exchange': '#address-' + ids.deposit,
    'address-empty': '#address-' + ids.empty, name: '#name-mira', contract: '#contract-voting', 'proof-empty': '#proof' };
  for (const [name, hash] of Object.entries(screens)) {
    await open(p, hash);
    await p.waitForFunction(() => !/is checking|is looking up/.test(document.querySelector('main').innerText), null, { timeout: 25000 }).catch(() => problems.push(`${size}: ${name} is still checking`));
    await shot(p, size, name);
  }
  await open(p, '#portfolio');
  await p.locator('#show').first().click(); await p.waitForTimeout(700); await shot(p, size, 'portfolio-proof-open', size === 'desktop');
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator('tr', { hasText: 'Frozen proof' }).locator('button, a').first().click()]);
  await file.saveAs(`${out}/${size}.json`);
  const text = await readFile(`${out}/${size}.json`, 'utf8');
  await p.evaluate(async text => { const { read } = await import('/app/search.js'); await read(new File([text], 'origo.json')); }, text);
  await p.waitForTimeout(2600); await shot(p, size, 'proof');
  await open(p, '#check'); await p.locator('#search').click(); await p.waitForTimeout(600); await shot(p, size, 'search-open');
  await p.locator('#search').fill('ab'.repeat(32)); await p.waitForTimeout(600); await shot(p, size, 'search-secret-key');
  await p.locator('#search').fill('hello'); await p.waitForTimeout(600); await shot(p, size, 'search-unknown');
  await open(p, '#receipts-ada'); await p.context().setOffline(true); await p.waitForTimeout(900); await shot(p, size, 'receipts-no-network');
  const q = await page(size, true);                                                         // the device never answers: only the server has spoken
  for (const name of ['check', 'portfolio', 'receipts', 'address', 'contract']) { await open(q, screens[name]); await shot(q, size, name + '-not-checked-yet'); }
}
async function landing(size) {
  await mkdir(`${out}/${size}`, { recursive: true });
  const p = await page(size);
  await p.goto(`${base}/landing/`); await p.waitForTimeout(2500);
  const names = ['0-lie', '1-five-questions', '2-wallet', '3-receipt', '4-two-people', '5-lock', '6-no-server'];
  for (let i = 0; i <= 6; i++) {
    if (i) { await p.keyboard.press('PageDown'); await p.waitForTimeout(1500); }
    const at = await p.evaluate(() => [...document.querySelector('.stage').classList].join(' '));
    if (!at.includes(`at-${i}`)) problems.push(`${size}: landing ${i} stands at "${at}"`);
    await shot(p, size, 'landing-' + names[i], false);
  }
  await p.locator('.down').click(); await p.waitForTimeout(1200);
  const box = await p.locator('#sheet').boundingBox(), y = await p.evaluate(() => scrollY);
  await p.screenshot({ path: `${out}/${size}/landing-7-sheet.png`, fullPage: true, animations: 'disabled', clip: { x: 0, y: box.y + y, width: box.width + box.x * 2, height: box.height } });
}
const done = await Promise.allSettled([app('desktop'), app('phone'), landing('desktop'), landing('phone')]);
for (const d of done) if (d.status === 'rejected') problems.push(String(d.reason).slice(0, 700));
console.log(problems.length ? problems.join('\n') : 'no problems');
await browser.close(); server.close();

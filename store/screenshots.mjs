// Store screenshot capture: serves native/web locally and screenshots key screens.
// Usage: node store/screenshots.mjs  (requires playwright-core + chromium)
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'screenshots');
fs.mkdirSync(outDir, { recursive: true });

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const file = path.join(root, p);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise(r => server.listen(8899, '127.0.0.1', r));

const browser = await chromium.launch({ executablePath: '/opt/meta-chromium/chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });

async function shoot(name, viewport, deviceScaleFactor, actions) {
  const page = await browser.newPage({ viewport, deviceScaleFactor, locale: 'ja-JP' });
  await page.goto('http://127.0.0.1:8899/index.html');
  await page.evaluate(() => {
    const DAY = 86400000;
    const now = Date.now();
    const s = Records.fresh(now - 32 * DAY, 'ja');
    s.goal = { name: '旅行', amount: 30000, photo: '' };
    const last = now - 12 * DAY - 5 * 3600000 - 23 * 60000;
    s.smokes = [now - 20 * DAY, last];
    s.seen['best-' + last] = true;
    for (const [k, d] of [['24h', 1], ['3d', 3], ['7d', 7], ['14d', 14], ['21d', 21], ['1m', 30]]) { s.earned[k] = s.start + d * DAY + 3600000; s.seen['trophy-' + k] = true; }
    localStorage.setItem('hitoiki.records.2', JSON.stringify(s));
  });
  await page.reload();
  await page.waitForTimeout(4200);
  if (actions) await actions(page);
  await page.screenshot({ path: path.join(outDir, name + '.png') });
  await page.close();
  console.log('shot', name);
}

const iphone = { width: 430, height: 932 };
const android = { width: 360, height: 800 };

for (const [tag, vp] of [['iphone67', iphone], ['android', android]]) {
  await shoot(tag + '-01-home', vp, 3);
  await shoot(tag + '-02-rewards', vp, 3, async page => {
    await page.click('.bottomNav button:nth-child(2)');
    await page.waitForTimeout(1200);
  });
  await shoot(tag + '-03-share', vp, 3, async page => {
    await page.click('#share');
    await page.waitForTimeout(4200);
  });
  await shoot(tag + '-05-trophies', vp, 3, async page => {
    await page.locator('button', { hasText: 'トロフィー' }).first().click();
    await page.waitForTimeout(1200);
  });
  await shoot(tag + '-04-settings', vp, 3, async page => {
    await page.click('.bottomNav button:nth-child(3)');
    await page.waitForTimeout(800);
  });
}

await browser.close();
server.close();
console.log('done');

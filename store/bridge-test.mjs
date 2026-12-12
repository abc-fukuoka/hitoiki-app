// Android bridge simulation test: injects a mock HitoikiAndroid native interface
// and verifies share/save/backup/notification/preferences flows end to end.
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'native', 'web');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  fs.readFile(path.join(root, p), (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise(r => server.listen(8898, '127.0.0.1', r));

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' });

await page.addInitScript(() => {
  const prefs = new Map();
  window.__calls = [];
  window.HitoikiAndroid = {
    share: j => { window.__calls.push(['share', j]); return JSON.stringify({ completed: true }); },
    saveImage: j => { window.__calls.push(['saveImage', j.length]); return '{}'; },
    prefsGet: k => prefs.get(k) ?? null,
    prefsSet: (k, v) => { prefs.set(k, v); window.__calls.push(['prefsSet', k]); },
    prefsRemove: k => { prefs.delete(k); },
    notifyPermissionStatus: () => 'granted',
    requestNotifyPermission: () => { window.__calls.push(['requestNotifyPermission']); return 'granted'; },
    notify: (t, b) => { window.__calls.push(['notify', t, b]); },
    writeCacheFile: (name, data) => { window.__calls.push(['writeCacheFile', name, data.length]); return JSON.stringify({ uri: 'content://jp.abc.hitoiki.share/files/' + name }); },
    shareFiles: (uri, text) => { window.__calls.push(['shareFiles', uri]); },
    billingEntitlement: () => JSON.stringify(window.__entitlement || { plan: 'free', expiresAt: 0 }),
    billingProducts: () => JSON.stringify([{ id: 'hitoiki_monthly_100', priceText: '¥100' }, { id: 'hitoiki_lifetime_500', priceText: '¥500' }]),
    billingPurchase: id => {
      window.__calls.push(['billingPurchase', id]);
      window.__entitlement = id.includes('lifetime') ? { plan: 'lifetime', expiresAt: 0 } : { plan: 'monthly', expiresAt: Date.now() + 30 * 86400000 };
      setTimeout(() => window.__hitoikiPurchase?.resolve(window.__entitlement), 50);
    },
    adsInit: () => { window.__calls.push(['adsInit']); },
    adsShowBanner: () => { window.__calls.push(['adsShowBanner']); },
    adsHideBanner: () => { window.__calls.push(['adsHideBanner']); },
    adsShowInterstitial: () => { window.__calls.push(['adsShowInterstitial']); setTimeout(() => window.__hitoikiAd?.(true), 50); },
    adsShowPrivacyOptions: () => { window.__calls.push(['adsShowPrivacyOptions']); },
    adsPrivacyRequired: () => 'false'
  };
  window.__prefs = prefs;
});

const results = [];
const check = (name, ok) => { results.push([name, ok]); console.log(ok ? 'PASS' : 'FAIL', name); };

await page.goto('http://127.0.0.1:8898/index.html');
await page.evaluate(() => {
  const now = Date.now();
  const s = Records.fresh(now - 3 * 86400000, 'ja');
  localStorage.setItem('hitoiki.records.2', JSON.stringify(s));
});
await page.reload();
await page.waitForTimeout(1500);

// smoke -> prefs mirror
await page.locator('button', { hasText: '1本吸った' }).first().click();
await page.waitForTimeout(600);
const prefsSaved = await page.evaluate(() => {
  const v = window.__prefs.get('hitoiki.records.2');
  return !!v && JSON.parse(v).smokes.length === 1;
});
check('records mirrored to native preferences after smoke', prefsSaved);

// share image save via native bridge
await page.click('#share');
await page.waitForTimeout(1200);
await page.locator('#fields button').filter({ hasText: /^保存$/ }).first().click();
await page.waitForTimeout(600);
let calls = await page.evaluate(() => window.__calls.map(c => c[0]));
check('saveImage called via bridge', calls.includes('saveImage'));

// share post via native bridge
await page.locator('#fields button.primary, #fields button').filter({ hasText: '共有' }).first().click();
await page.waitForTimeout(600);
calls = await page.evaluate(() => window.__calls.map(c => c[0]));
check('share called via bridge', calls.includes('share'));

// backup via Filesystem+Share bridge
await page.click('.bottomNav button:nth-child(3)');
await page.waitForTimeout(800);
await page.locator('button', { hasText: 'データ管理' }).first().click();
await page.waitForTimeout(600);
await page.locator('button', { hasText: 'バックアップ' }).first().click();
await page.waitForTimeout(800);
calls = await page.evaluate(() => window.__calls.map(c => c[0]));
check('backup writeCacheFile called', calls.includes('writeCacheFile'));
check('backup shareFiles called', calls.includes('shareFiles'));

// notifications permission request via settings
await page.reload();
await page.waitForTimeout(1500);
await page.click('.bottomNav button:nth-child(3)');
await page.waitForTimeout(800);
await page.locator('button', { hasText: '通知設定' }).first().click();
await page.waitForTimeout(600);

await page.locator('dialog[open] button').filter({ hasText: /^保存$/ }).first().click();
await page.waitForTimeout(600);
calls = await page.evaluate(() => window.__calls.map(c => c[0]));
check('requestNotifyPermission called', calls.includes('requestNotifyPermission'));

// billing purchase via bridge unlocks paid plan
await page.reload();
await page.waitForTimeout(1500);
calls = await page.evaluate(() => window.__calls.map(c => c[0]));
check('adsShowBanner called for free user', calls.includes('adsShowBanner'));
await page.click('.bottomNav button:nth-child(3)');
await page.waitForTimeout(800);
await page.locator('button', { hasText: '有料プラン' }).first().click();
await page.waitForTimeout(600);
await page.locator('dialog[open] button', { hasText: '買い切り版' }).first().click();
await page.waitForTimeout(800);
calls = await page.evaluate(() => window.__calls.map(c => c[0]));
check('billingPurchase called via bridge', calls.includes('billingPurchase'));
const ent = await page.evaluate(() => JSON.parse(localStorage.getItem('hitoiki.entitlement') || '{}'));
check('entitlement stored after purchase', ent.plan === 'lifetime');
const bannerHidden = await page.evaluate(() => document.querySelector('.adBanner').hidden);
check('banner hidden for paid user', bannerHidden === true);

await browser.close();
server.close();
const failed = results.filter(([, ok]) => !ok);
console.log(failed.length ? `FAILED: ${failed.length}` : 'ALL PASS');
process.exit(failed.length ? 1 : 0);

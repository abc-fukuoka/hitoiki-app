// Full UI walkthrough test: onboarding -> goal -> scenery -> language -> backup/restore -> reset.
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
await new Promise(r => server.listen(8897, '127.0.0.1', r));

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'ja-JP', acceptDownloads: true });
const results = [];
const check = (name, ok) => { results.push([name, ok]); console.log(ok ? 'PASS' : 'FAIL', name); };

// --- onboarding (fresh state) ---
await page.goto('http://127.0.0.1:8897/index.html');
await page.waitForTimeout(1200);
check('onboarding shows language step', await page.locator('.initialSetup select').count() === 1);
await page.locator('.initialSetup button.primary').click(); // next
await page.waitForTimeout(400);
await page.locator('.initialSetup button.primary').click(); // currency next
await page.waitForTimeout(400);
const numInputs = page.locator('.initialSetup input[type="number"]');
check('record step has 3 number inputs', await numInputs.count() === 3);
await numInputs.nth(0).fill('20');
await numInputs.nth(1).fill('600');
await numInputs.nth(2).fill('20');
await page.locator('.initialSetup button.primary').click(); // save
await page.waitForTimeout(1000);
check('home shows after onboarding', await page.locator('button', { hasText: '1本吸った' }).count() > 0);
const savedRate = await page.evaluate(() => JSON.parse(localStorage.getItem('hitoiki.records.2')).rates.at(-1));
check('baseline rate saved (20/600/20)', savedRate.daily === 20 && savedRate.price === 600 && savedRate.pack === 20);

// --- goal edit ---
await page.click('.bottomNav button:nth-child(2)');
await page.waitForTimeout(600);
await page.locator('button', { hasText: '目標を設定' }).first().click().catch(async () => {
  await page.locator('button', { hasText: '目標を編集' }).first().click();
});
await page.waitForTimeout(500);
await page.locator('dialog[open] input[type="text"]').first().fill('温泉旅行');
await page.locator('dialog[open] input[type="number"]').first().fill('50000');
await page.locator('dialog[open] button').filter({ hasText: /^(保存|Save)$/ }).first().click();
await page.waitForTimeout(600);
check('goal name shows on rewards', (await page.locator('body').innerText()).includes('温泉旅行'));

// --- scenery pin (paid feature) ---
await page.click('.bottomNav button:nth-child(3)');
await page.waitForTimeout(500);
await page.locator('button', { hasText: '背景画像' }).first().click();
await page.waitForTimeout(800);
check('free plan cannot pin scenery', await page.locator('dialog[open] select').first().isDisabled());
check('paid background note shows', (await page.locator('dialog[open]').innerText()).includes('有料プランで背景を選択できます'));
await page.locator('dialog[open] button', { hasText: '有料プラン' }).first().click();
await page.waitForTimeout(600);
const planText = await page.locator('dialog[open]').innerText();
check('plan dialog lists lifetime and monthly', planText.includes('買い切り版') && planText.includes('月額版'));
check('plan dialog lists support', planText.includes('アプリの運営を支援する'));
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.evaluate(() => localStorage.setItem('hitoiki.entitlement', JSON.stringify({ plan: 'lifetime', expiresAt: 0 })));
await page.reload();
await page.waitForTimeout(700);
await page.click('.bottomNav button:nth-child(3)');
await page.waitForTimeout(500);
await page.locator('button', { hasText: '背景画像' }).first().click();
await page.waitForTimeout(800);
const sceneSelect = page.locator('dialog[open] select').first();
check('paid plan can pin scenery', !(await sceneSelect.isDisabled()));
await sceneSelect.selectOption({ index: 1 });
await page.locator('dialog[open] button').filter({ hasText: /^(保存|Save)$/ }).first().click();
await page.waitForTimeout(500);
const pinned = await page.evaluate(() => JSON.parse(localStorage.getItem('hitoiki.records.2')).pinned);
check('scene pinned and persisted', !!pinned);
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

// --- language switch to English and back ---
await page.locator('button', { hasText: 'Language' }).first().click();
await page.waitForTimeout(500);
await page.locator('dialog[open] select').selectOption('en');
await page.locator('dialog[open] button').filter({ hasText: /^(保存|Save)$/ }).first().click();
await page.waitForTimeout(700);
check('UI switches to English', (await page.locator('body').innerText()).includes('Settings'));
await page.locator('button', { hasText: 'Language' }).first().click();
await page.waitForTimeout(500);
await page.locator('dialog[open] select').selectOption('ja');
await page.locator('dialog[open] button').filter({ hasText: /^(保存|Save)$/ }).first().click();
await page.waitForTimeout(700);
check('UI switches back to Japanese', (await page.locator('body').innerText()).includes('設定'));

// --- backup download ---
await page.locator('button', { hasText: 'データ管理' }).first().click();
await page.waitForTimeout(500);
const [download] = await Promise.all([
  page.waitForEvent('download', { timeout: 10000 }),
  page.locator('dialog[open] button').filter({ hasText: 'バックアップ' }).first().click()
]);
const backupPath = '/tmp/hitoiki-backup-test.json';
await download.saveAs(backupPath);
const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
check('backup file has checksum format', backup.format === 'hitoiki-local-2' && typeof backup.checksum === 'string');

// --- reset then restore ---
await page.locator('dialog[open] button').filter({ hasText: '自分のデータを削除' }).first().click();
await page.waitForTimeout(500);
await page.locator('dialog[open] button').filter({ hasText: /^削除$/ }).first().click();
await page.waitForTimeout(2500);
const dbg = await page.evaluate(() => ({
  setup: JSON.parse(localStorage.getItem('hitoiki.records.2') || '{}').setupComplete,
  dialogs: document.querySelectorAll('dialog[open]').length,
  initial: document.querySelectorAll('.initialSetup').length
}));
console.log('DEBUG', JSON.stringify(dbg));
check('reset returns to onboarding', dbg.initial === 1);
// complete onboarding again quickly
await page.locator('.initialSetup button.primary').click();
await page.waitForTimeout(300);
await page.locator('.initialSetup button.primary').click();
await page.waitForTimeout(300);
await page.locator('.initialSetup button.primary').click();
await page.waitForTimeout(800);
await page.click('.bottomNav button:nth-child(3)');
await page.waitForTimeout(500);
await page.locator('button', { hasText: 'データ管理' }).first().click();
await page.waitForTimeout(500);
await page.locator('dialog[open] button').filter({ hasText: 'データ復元' }).first().click();
await page.waitForTimeout(500);
await page.locator('dialog[open] input[type="file"]').setInputFiles(backupPath);
await page.locator('dialog[open] button').filter({ hasText: /^確認$/ }).first().click();
await page.waitForTimeout(1000);
const restoredGoal = await page.evaluate(() => JSON.parse(localStorage.getItem('hitoiki.records.2')).goal?.name);
check('restore brings back goal 温泉旅行', restoredGoal === '温泉旅行');

await browser.close();
server.close();
const failed = results.filter(([, ok]) => !ok);
console.log(failed.length ? `FAILED: ${failed.map(f => f[0]).join(', ')}` : 'ALL PASS');
process.exit(failed.length ? 1 : 0);

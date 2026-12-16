import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const code = fs.readFileSync(new URL('../public/records.js', import.meta.url), 'utf8');
const mod = { exports: {} };
new Function('module', 'exports', code)(mod, mod.exports);
const Records = mod.exports;
const { DAY, fresh, stats, validated } = Records;

const T0 = new Date(2024, 0, 1, 12).getTime();
const LANGS = ['ja', 'en'];
const create = () => fresh(T0, 'ja');

// ---- 通貨の複数回切替（conversionFactors の検証） ----
// fxFromPrev は「新通貨の箱価格 / 旧通貨の箱価格」。各セグメントの金額は
// 後続セグメントの fxFromPrev の積で現行通貨へ換算される。

test('JPY -> USD -> EUR -> JPY keeps every segment at the latest pack price', () => {
  const s = create();
  s.currency = 'JPY';
  s.rates = [
    { at: T0, daily: 20, price: 600, pack: 20, currency: 'JPY', fxFromPrev: 1 },
    { at: T0 + 10 * DAY, daily: 20, price: 6, pack: 20, currency: 'USD', fxFromPrev: 6 / 600 },
    { at: T0 + 20 * DAY, daily: 20, price: 5.4, pack: 20, currency: 'EUR', fxFromPrev: 5.4 / 6 },
    { at: T0 + 30 * DAY, daily: 20, price: 660, pack: 20, currency: 'JPY', fxFromPrev: 660 / 5.4 },
  ];
  // 各区間とも10日×20本=10箱分。換算係数は JPY:1.1 / USD:110 / EUR:660/5.4 / JPY:1
  // となり、どの区間も 6,600円相当になる（合計 26,400円）
  const v = stats(s, T0 + 40 * DAY);
  assert.equal(v.saved, 26400);
  assert.equal(v.count, 800);

  // 各区間で1本ずつ吸った場合も、どの区間の1本も 33円として差し引かれる
  s.smokes = [T0 + 5 * DAY, T0 + 15 * DAY, T0 + 25 * DAY, T0 + 35 * DAY];
  assert.equal(stats(s, T0 + 40 * DAY).saved, 26400 - 33 * 4);
});

test('a same-currency price change between switches is not double-converted', () => {
  const s = create();
  s.currency = 'EUR';
  s.rates = [
    { at: T0, daily: 20, price: 600, pack: 20, currency: 'JPY', fxFromPrev: 1 },
    { at: T0 + 10 * DAY, daily: 20, price: 6, pack: 20, currency: 'USD', fxFromPrev: 6 / 600 },
    // 同一通貨内の値上げ: fxFromPrev=1 のセグメント追加
    { at: T0 + 20 * DAY, daily: 20, price: 7.5, pack: 20, currency: 'USD', fxFromPrev: 1 },
    { at: T0 + 30 * DAY, daily: 20, price: 6.75, pack: 20, currency: 'EUR', fxFromPrev: 6.75 / 7.5 },
  ];
  // 換算係数: JPY 0.009 / USD($6区間) 0.9 / USD($7.5区間) 0.9 / EUR 1
  // JPY区間 6,000円->€54、$6区間 $60->€54、$7.5区間 $75->€67.5、EUR区間 €67.5
  const v = stats(s, T0 + 40 * DAY);
  assert.equal(v.saved, 54 + 54 + 67.5 + 67.5);
  assert.equal(v.count, 800);

  // 値上げ前後のUSD区間の1本は、それぞれの単価で換算される
  // （243 - 0.27 - 0.3375 = 242.3925、節約額は小数第2位で切り捨て）
  s.smokes = [T0 + 15 * DAY, T0 + 25 * DAY];
  assert.equal(stats(s, T0 + 40 * DAY).saved, 242.39);
});

test('goal amount set in an earlier currency converts through later segments', () => {
  const s = create();
  s.currency = 'EUR';
  s.rates = [
    { at: T0, daily: 20, price: 600, pack: 20, currency: 'JPY', fxFromPrev: 1 },
    { at: T0 + 10 * DAY, daily: 20, price: 6, pack: 20, currency: 'USD', fxFromPrev: 6 / 600 },
    { at: T0 + 20 * DAY, daily: 20, price: 5.4, pack: 20, currency: 'EUR', fxFromPrev: 5.4 / 6 },
  ];
  // USD区間で設定した $120 の目標は EUR 換算で €108 になる
  s.goal = { name: 'goal', amount: 120, currency: 'USD', photo: '' };
  const v = stats(s, T0 + 30 * DAY);
  // 節約額: JPY区間 €54 + USD区間 €54 + EUR区間 €54 = €162
  assert.equal(v.saved, 162);
  assert.equal(v.progress, 150);
});

test('multi-switch segments survive validated() round-trip unchanged', () => {
  const s = create();
  s.currency = 'JPY';
  s.rates = [
    { at: T0, daily: 20, price: 600, pack: 20, currency: 'JPY', fxFromPrev: 1 },
    { at: T0 + 10 * DAY, daily: 20, price: 6, pack: 20, currency: 'USD', fxFromPrev: 6 / 600 },
    { at: T0 + 20 * DAY, daily: 20, price: 5.4, pack: 20, currency: 'EUR', fxFromPrev: 5.4 / 6 },
    { at: T0 + 30 * DAY, daily: 20, price: 660, pack: 20, currency: 'JPY', fxFromPrev: 660 / 5.4 },
  ];
  s.smokes = [T0 + 5 * DAY, T0 + 25 * DAY];
  const restored = validated(JSON.parse(JSON.stringify(s)), T0 + 40 * DAY, LANGS);
  assert.deepEqual(restored.rates, s.rates);
  assert.equal(stats(restored, T0 + 40 * DAY).saved, stats(s, T0 + 40 * DAY).saved);
});

test('switching back to the original currency restores the original amounts', () => {
  const s = create();
  s.currency = 'JPY';
  s.rates = [
    { at: T0, daily: 20, price: 600, pack: 20, currency: 'JPY', fxFromPrev: 1 },
    { at: T0 + 10 * DAY, daily: 20, price: 6, pack: 20, currency: 'USD', fxFromPrev: 6 / 600 },
    // 同じ600円でJPYに戻すと、JPY区間の金額は元のまま
    { at: T0 + 20 * DAY, daily: 20, price: 600, pack: 20, currency: 'JPY', fxFromPrev: 600 / 6 },
  ];
  const v = stats(s, T0 + 30 * DAY);
  assert.equal(v.saved, 6000 + 6000 + 6000);
});

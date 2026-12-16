import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const code = fs.readFileSync(new URL('../public/records.js', import.meta.url), 'utf8');
const mod = { exports: {} };
new Function('module', 'exports', code)(mod, mod.exports);
const Records = mod.exports;
const { DAY, fresh, stats, validated, nextAwards, rebuildAchievements } = Records;

const T0 = new Date(2024, 0, 1, 12).getTime();
const LANGS = ['ja', 'en'];
const create = () => fresh(T0, 'ja');
const clone = (v) => JSON.parse(JSON.stringify(v));

// ---- 1. 通貨セグメント方式 ----

function jpyUsd() {
  const s = create();
  s.currency = 'USD';
  s.rates = [
    { at: T0, daily: 20, price: 600, pack: 20, currency: 'JPY', fxFromPrev: 1 },
    { at: T0 + 10 * DAY, daily: 20, price: 6, pack: 20, currency: 'USD', fxFromPrev: 0.01 },
  ];
  return s;
}

test('currency segments convert savings instead of adding unlike currencies', () => {
  const s = jpyUsd();
  const v = stats(s, T0 + 20 * DAY);
  // JPY区間 6000円 -> $60、USD区間 $60。直接加算の6060にはならない
  assert.equal(v.saved, 120);
  assert.equal(v.count, 400);

  // JPY区間の喫煙コスト 30円 -> $0.30 として差し引かれる
  s.smokes = [T0 + 5 * DAY];
  assert.equal(stats(s, T0 + 20 * DAY).saved, 119.7);
});

test('currency conversion chains across three segments', () => {
  const s = jpyUsd();
  s.currency = 'EUR';
  s.rates.push({ at: T0 + 20 * DAY, daily: 20, price: 5.4, pack: 20, currency: 'EUR', fxFromPrev: 0.9 });
  // 6000円*0.01*0.9=54、$60*0.9=54、EUR区間54
  assert.equal(stats(s, T0 + 30 * DAY).saved, 162);
});

test('goal progress converts the goal amount into the current currency', () => {
  const s = jpyUsd();
  s.goal = { name: '旅行', amount: 6000, photo: '', currency: 'JPY' };
  // 目標6000円 -> $60、節約$120 で進捗200%
  assert.equal(stats(s, T0 + 20 * DAY).progress, 200);

  // goal.currency欠如は現在通貨として扱う
  s.goal = { name: '旅行', amount: 60, photo: '' };
  assert.equal(stats(s, T0 + 20 * DAY).progress, 200);

  // 現在通貨の目標はそのまま
  s.goal = { name: '旅行', amount: 120, photo: '', currency: 'USD' };
  assert.equal(stats(s, T0 + 20 * DAY).progress, 100);
});

test('validated fills segment currency/fx and goal currency, rejects bad values', () => {
  const s = create();
  s.rates = [{ at: T0, daily: 20, price: 600, pack: 20 }];
  s.goal = { name: '旅行', amount: 1000, photo: '' };
  const v = validated(clone(s), T0 + DAY, LANGS);
  assert.deepEqual(v.rates, [{ at: T0, daily: 20, price: 600, pack: 20, currency: 'JPY', fxFromPrev: 1 }]);
  assert.equal(v.goal.currency, 'JPY');
  // 冪等
  assert.deepEqual(validated(clone(v), T0 + DAY, LANGS), v);

  const badCurrency = create();
  badCurrency.rates = [{ at: T0, daily: 20, price: 600, pack: 20, currency: 'jp' }];
  assert.throws(() => validated(badCurrency, T0 + DAY, LANGS), /Invalid backup/);

  const badFx = create();
  badFx.rates = [{ at: T0, daily: 20, price: 600, pack: 20, currency: 'JPY', fxFromPrev: 0 }];
  assert.throws(() => validated(badFx, T0 + DAY, LANGS), /Invalid backup/);

  const hugeFx = create();
  hugeFx.rates = [{ at: T0, daily: 20, price: 600, pack: 20, currency: 'JPY', fxFromPrev: 1e13 }];
  assert.throws(() => validated(hugeFx, T0 + DAY, LANGS), /Invalid backup/);

  const badGoal = create();
  badGoal.goal = { name: '旅行', amount: 1000, photo: '', currency: 'US' };
  assert.throws(() => validated(badGoal, T0 + DAY, LANGS), /Invalid backup/);
});

test('stats treats missing segment currency/fx as current currency with fx 1', () => {
  const s = create();
  s.rates.push({ at: T0 + DAY, daily: 10, price: 1000, pack: 20 });
  assert.equal(stats(s, T0 + 2 * DAY).saved, 1100);
});

test('stats cache notices fx changes', () => {
  const s = jpyUsd();
  const cache = {};
  assert.equal(stats(s, T0 + 20 * DAY, cache).saved, 120);
  s.rates[1].fxFromPrev = 0.02;
  assert.equal(stats(s, T0 + 20 * DAY, cache).saved, 180);
});

// ---- 2. historyFirst永続化 ----

test('historyFirst keeps best/total across repeated later start moves', () => {
  const s = create();
  assert.equal(s.historyFirst, T0);
  s.smokes = [T0 + 10 * DAY];
  const now = T0 + 30 * DAY;
  assert.equal(stats(s, now).best, 20 * 86400);

  const moved1 = { ...s, start: T0 + 15 * DAY };
  let v = stats(moved1, now);
  assert.equal(v.priorBest, 10 * 86400);
  assert.equal(v.total, 1);

  const moved2 = { ...moved1, start: T0 + 25 * DAY };
  v = stats(moved2, now);
  // v4d: ストリーク分割は喫煙履歴のみ。開始日を後ろへ動かしても
  // 現在ストリーク(T0+10d開始)は分割されず、過去最高20日は減らない。
  // priorBestは完了ストリーク(T0→T0+10d)の10日。
  assert.equal(v.priorBest, 10 * 86400);
  assert.equal(v.best, 20 * 86400);
  assert.equal(v.streakStart, T0 + 10 * DAY);
  assert.equal(v.total, 1);
  assert.equal(v.earned['7d'], T0 + 7 * DAY);

  // 開始日を前へ動かすとeffectiveFirstも広がる
  const earlier = { ...s, start: T0 - 10 * DAY };
  v = stats(earlier, T0 + 20 * DAY);
  assert.equal(v.priorBest, 20 * 86400);
});

test('validated fills and preserves historyFirst', () => {
  const legacy = create();
  delete legacy.historyFirst;
  legacy.start = T0 + 15 * DAY;
  legacy.smokes = [T0 + 10 * DAY];
  const v = validated(clone(legacy), T0 + 20 * DAY, LANGS);
  assert.equal(v.historyFirst, T0);
  assert.equal(stats(v, T0 + 20 * DAY).priorBest, 10 * 86400);

  const kept = create();
  kept.historyFirst = T0 - 5 * DAY;
  kept.first = T0 - 5 * DAY;
  kept.start = T0 - 5 * DAY;
  kept.rates = [{ at: T0 - 5 * DAY, daily: 20, price: 600, pack: 20, currency: 'JPY', fxFromPrev: 1 }];
  assert.equal(validated(clone(kept), T0 + DAY, LANGS).historyFirst, T0 - 5 * DAY);

  const bad = create();
  bad.historyFirst = 'x';
  assert.throws(() => validated(bad, T0 + DAY, LANGS), /Invalid backup/);
});

// ---- 3. undo再構築ヘルパー ----

test('rebuildAchievements restores correct state after undo', () => {
  const s = create();
  s.goal = { name: '旅行', amount: 10000, photo: '', currency: 'JPY' };
  s.smokes = [T0 + 3 * DAY, T0 + 6 * DAY];
  const now = T0 + 20 * DAY;
  // undo前の状態: 現在ストリーク(T0+6d開始)が自己ベスト更新、7dはT0+13d到達
  s.earned = { '24h': T0 + DAY, '3d': T0 + 3 * DAY, '7d': T0 + 13 * DAY };
  s.seen = {
    'trophy-24h': true, 'trophy-3d': true, 'trophy-7d': true,
    [`best-${T0 + 6 * DAY}`]: true, 'goal-旅行-10000': true,
  };
  s.history = [
    { key: 'trophy-24h', kind: 'milestone', at: T0 + DAY, name: '' },
    { key: 'trophy-3d', kind: 'milestone', at: T0 + 3 * DAY, name: '' },
    { key: `best-${T0 + 6 * DAY}`, kind: 'best', at: T0 + 9 * DAY + 1000, name: '' },
    { key: 'trophy-7d', kind: 'milestone', at: T0 + 13 * DAY, name: '' },
    { key: 'goal-旅行-10000', kind: 'goal', at: T0 + 17 * DAY, name: '旅行' },
  ];

  s.smokes.pop(); // undo: 最後の喫煙を除去
  const snapshotBefore = clone(s);
  const rebuilt = rebuildAchievements(s, now);
  assert.deepEqual(s, snapshotBefore); // s自体は変更しない

  // 結合ストリーク(T0+3d開始)は7dをT0+10dに到達
  assert.equal(rebuilt.earned['7d'], T0 + 10 * DAY);
  assert.equal(rebuilt.earned['24h'], T0 + DAY);
  // 古いbestキー(T0+6d)は消える。v4d: 獲得済みと通知済みは分離管理され、
  // 結合ストリーク(T0+3d開始)のベスト更新はまだ通知されていないため
  // seen/historyには入らない（次のcheckpointで通知される）。
  assert.equal(rebuilt.seen[`best-${T0 + 6 * DAY}`], undefined);
  assert.equal(rebuilt.seen[`best-${T0 + 3 * DAY}`], undefined);
  assert.equal(rebuilt.seen['trophy-7d'], true);
  // goal関連は保持される
  assert.equal(rebuilt.seen['goal-旅行-10000'], true);

  const bestEntry = rebuilt.history.find((e) => e.kind === 'best');
  assert.equal(bestEntry, undefined);
  assert.ok(rebuilt.history.some((e) => e.key === 'trophy-7d' && e.at === T0 + 10 * DAY));
  assert.ok(rebuilt.history.some((e) => e.kind === 'goal' && e.at === T0 + 17 * DAY));
  assert.ok(!rebuilt.history.some((e) => e.key === `best-${T0 + 6 * DAY}`));
  // 時刻順
  const ats = rebuilt.history.map((e) => e.at);
  assert.deepEqual(ats, [...ats].sort((a, b) => a - b));

  // 置き換え後の状態でstatsと一致する
  const applied = { ...s, ...rebuilt };
  assert.deepEqual(stats(applied, now).earned, rebuilt.earned);
});

test('rebuildAchievements preserves legacy trophies and first streak has no best entry', () => {
  const s = create();
  s.smokes = [T0 + 3 * DAY];
  s.earned = { '121m': T0 + 30 * DAY };
  const rebuilt = rebuildAchievements(s, T0 + 40 * DAY);
  assert.equal(rebuilt.earned['121m'], T0 + 30 * DAY);
  // v4d: 通知済み(seen)は元のseenにあったものだけ引き継ぐ。121mは
  // 獲得済みだが未通知のためseenには入らない。
  assert.equal(rebuilt.seen['trophy-121m'], undefined);
  // 24h/3dは履歴から再計算される
  assert.equal(rebuilt.earned['3d'], T0 + 3 * DAY);
  // 最初のストリークは自己ベスト更新に数えない。現在ストリーク37日は
  // 3日を超えるが未通知のため、bestのseen/historyはまだ作られない。
  const bestEntries = rebuilt.history.filter((e) => e.kind === 'best');
  assert.deepEqual(bestEntries, []);
  assert.equal(rebuilt.seen[`best-${T0 + 3 * DAY}`], undefined);
});

// ---- 4. 端末時刻が戻った場合の検証 ----

test('validated accepts data written before a clock rollback', () => {
  const s = create();
  s.smokes = [T0 + 10 * DAY];
  s.earned = { '7d': T0 + 7 * DAY };
  s.history = [{ key: 'trophy-7d', kind: 'milestone', at: T0 + 7 * DAY, name: '' }];
  s.updatedAt = T0 + 10 * DAY;
  // nowがデータ内タイムスタンプより前でも通る
  const v = validated(clone(s), T0 + 5 * DAY, LANGS);
  assert.deepEqual(v.smokes, [T0 + 10 * DAY]);
  assert.equal(v.updatedAt, T0 + 10 * DAY);
});

test('validated still rejects absurd future timestamps and broken ordering', () => {
  const far = create();
  far.smokes = [new Date(2200, 0, 1).getTime()];
  assert.throws(() => validated(far, T0 + DAY, LANGS), /Invalid backup/);

  const dup = create();
  dup.smokes = [T0 + 10 * DAY, T0 + 10 * DAY];
  assert.throws(() => validated(dup, T0 + 5 * DAY, LANGS), /Invalid backup/);

  const unordered = create();
  unordered.rates = [
    { at: T0 + 10 * DAY, daily: 20, price: 600, pack: 20, currency: 'JPY', fxFromPrev: 1 },
    { at: T0, daily: 20, price: 600, pack: 20, currency: 'JPY', fxFromPrev: 1 },
  ];
  assert.throws(() => validated(unordered, T0 + 5 * DAY, LANGS), /Invalid backup/);
});

// ---- 5. nextAwards拡張 ----

test('nextAwards returns all unearned milestones (no 3-item cap)', () => {
  const s = create();
  const all = nextAwards(s, T0 + DAY / 2);
  assert.equal(all.length, Records.milestones.length);
  assert.deepEqual(all.slice(0, 3), [
    { kind: 'milestone', key: '24h', at: T0 + DAY },
    { kind: 'milestone', key: '3d', at: T0 + 3 * DAY },
    { kind: 'milestone', key: '7d', at: T0 + 7 * DAY },
  ]);
  assert.equal(all[all.length - 1].key, '72m');

  // 獲得済み(24h/3d/7d)は除外され、残り全件が返る
  s.smokes = [T0 + 10 * DAY];
  const awards = nextAwards(s, T0 + 12 * DAY);
  const milestoneAwards = awards.filter((a) => a.kind === 'milestone');
  assert.equal(milestoneAwards.length, Records.milestones.length - 3);
  assert.deepEqual(milestoneAwards.slice(0, 3), [
    { kind: 'milestone', key: '14d', at: T0 + 24 * DAY },
    { kind: 'milestone', key: '21d', at: T0 + 31 * DAY },
    { kind: 'milestone', key: '1m', at: new Date(2024, 1, 11, 12).getTime() },
  ]);
  assert.ok(awards.some((a) => a.kind === 'best'));
  assert.ok(awards.every((a) => a.at > T0 + 12 * DAY));
});

test('nextAwards includes a goal forecast only while the goal is unmet', () => {
  const s = create();
  s.goal = { name: '旅行', amount: 6000, photo: '', currency: 'JPY' };
  // 5日時点で節約3000円、日あたり600円 -> 残り5日でT0+10d到達見込み
  const awards = nextAwards(s, T0 + 5 * DAY);
  assert.deepEqual(awards.find((a) => a.kind === 'goal'), { kind: 'goal', key: 'goal', at: T0 + 10 * DAY });

  // 達成済みなら返らない
  assert.ok(!nextAwards(s, T0 + 11 * DAY).some((a) => a.kind === 'goal'));

  // 通貨換算後の目標で見込みを計算する
  const fx = jpyUsd();
  fx.goal = { name: '旅行', amount: 18000, photo: '', currency: 'JPY' };
  // 目標18000円->$180、15日時点で節約$90、日あたり$6 -> 残り15日
  const fxAwards = nextAwards(fx, T0 + 15 * DAY);
  assert.deepEqual(fxAwards.find((a) => a.kind === 'goal'), { kind: 'goal', key: 'goal', at: T0 + 30 * DAY });

  // 日あたり節約額が0なら返らない
  const zero = create();
  zero.rates = [{ at: T0, daily: 0, price: 600, pack: 20, currency: 'JPY', fxFromPrev: 1 }];
  zero.goal = { name: '旅行', amount: 6000, photo: '', currency: 'JPY' };
  assert.ok(!nextAwards(zero, T0 + 5 * DAY).some((a) => a.kind === 'goal'));
});

// ---- 6. 背景3状態のデータ移行 ----

test('bgMode migration from legacy pinned fields', () => {
  assert.deepEqual([create().bgMode, create().pinnedScene], ['auto', null]);

  const custom = create();
  delete custom.bgMode;
  delete custom.pinnedScene;
  custom.pinned = 'custom';
  custom.pinnedPhoto = 'data:image/png;base64,iVBORw0KGgo=';
  let v = validated(clone(custom), T0 + DAY, LANGS);
  assert.deepEqual([v.bgMode, v.pinnedScene, v.pinned], ['photo', null, 'custom']);
  assert.equal(v.pinnedPhoto, custom.pinnedPhoto);

  const scene = create();
  delete scene.bgMode;
  delete scene.pinnedScene;
  scene.pinned = 'morning-sea';
  v = validated(clone(scene), T0 + DAY, LANGS);
  assert.deepEqual([v.bgMode, v.pinnedScene, v.pinned], ['scene', 'morning-sea', 'morning-sea']);

  const auto = create();
  delete auto.bgMode;
  delete auto.pinnedScene;
  v = validated(clone(auto), T0 + DAY, LANGS);
  assert.deepEqual([v.bgMode, v.pinnedScene], ['auto', null]);

  // 既存のbgMode/pinnedSceneは保持され、移行は冪等
  const kept = create();
  kept.bgMode = 'scene';
  kept.pinnedScene = 'keep-me';
  kept.pinned = 'other';
  v = validated(clone(kept), T0 + DAY, LANGS);
  assert.deepEqual([v.bgMode, v.pinnedScene], ['scene', 'keep-me']);
  assert.deepEqual(validated(clone(v), T0 + DAY, LANGS), v);
});

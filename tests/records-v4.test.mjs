import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
// package.json が type:module のため records.js を直接 require すると ESM 扱いで
// module.exports が効かない。CommonJS の module を渡して評価し、export を受け取る。
const fs = require('node:fs');
const code = fs.readFileSync(new URL('../public/records.js', import.meta.url), 'utf8');
const mod = { exports: {} };
new Function('module', 'exports', code)(mod, mod.exports);
const Records = mod.exports;
const { DAY, fresh, stats, validated, nextAwards, milestones } = Records;

const T0 = new Date(2024, 0, 1, 12).getTime();
const LANGS = ['ja', 'en'];
const create = () => fresh(T0, 'ja');

// (a) earned=null / seen=null / history=null でも validated を通過し stats が例外を出さない
test('(a) null earned/seen/history are normalized', () => {
  const input = create();
  input.earned = null;
  input.seen = null;
  input.history = null;
  const v = validated(JSON.parse(JSON.stringify(input)), T0 + DAY, LANGS);
  assert.deepEqual(v.earned, {});
  assert.deepEqual(v.seen, {});
  assert.deepEqual(v.history, []);
  assert.doesNotThrow(() => stats(v, T0 + DAY));

  // 非オブジェクト全般も {} / [] に正規化される
  const input2 = create();
  input2.earned = 42;
  input2.seen = 'x';
  input2.history = 'bad';
  const v2 = validated(input2, T0 + DAY, LANGS);
  assert.deepEqual([v2.earned, v2.seen, v2.history], [{}, {}, []]);

  // history 欠落（旧データ）も [] になる
  const input3 = create();
  delete input3.history;
  assert.deepEqual(validated(input3, T0 + DAY, LANGS).history, []);

  // stats 側の防御: validated を通さず earned=null でも例外にならない
  const raw = create();
  raw.earned = null;
  assert.doesNotThrow(() => stats(raw, T0 + DAY));

  // オブジェクトだが中身が不正な earned は従来どおり弾く
  const bad = create();
  bad.earned = { '24h': 'x' };
  assert.throws(() => validated(bad, T0 + DAY, LANGS), /Invalid backup/);
});

// (b) 開始日を後ろにずらしても best と total が減らない
test('(b) moving start later keeps best/total/trophies', () => {
  const s = create();
  s.smokes = [T0 + 10 * DAY];
  const now = T0 + 20 * DAY;
  const before = stats(s, now);
  assert.equal(before.best, 10 * 86400);
  assert.equal(before.total, 1);
  assert.equal(before.earned['7d'], T0 + 7 * DAY);

  const moved = { ...s, start: T0 + 15 * DAY };
  const after = stats(moved, now);
  assert.equal(after.best, before.best);
  assert.equal(after.total, before.total);
  assert.equal(after.priorBest, 10 * 86400);
  assert.equal(after.earned['7d'], T0 + 7 * DAY);
  // seconds / count / saved は新しい s.start 基準のまま
  assert.equal(after.seconds, 5 * 86400);
  assert.equal(after.count, 100);
  assert.equal(after.saved, 3000);
  assert.equal(after.today, 0);

  // キャッシュ再利用時も effectiveFirst / start 変更で正しく無効化される
  const cache = {};
  stats(s, now, cache);
  s.start = T0 + 15 * DAY;
  const cached = stats(s, now, cache);
  assert.equal(cached.best, 10 * 86400);
  assert.equal(cached.total, 1);
  assert.equal(cached.seconds, 5 * 86400);
});

// (c) 開始1秒後に1本吸った場合 reductionReady=false、2日後なら true
test('(c) reductionReady gates early reduction values', () => {
  const s = create();
  s.smokes = [T0 + 1000];
  assert.equal(stats(s, T0 + 1000).reductionReady, false);
  assert.equal(stats(s, T0 + 2 * DAY).reductionReady, true);
  // 境界: ちょうど1日経過し expected>=1 なら true
  assert.equal(stats(s, T0 + DAY).reductionReady, true);
  // 1日経過しても expected<1 なら false
  const low = create();
  low.rates = [{ at: T0, daily: 0.5, price: 600, pack: 20 }];
  assert.equal(stats(low, T0 + DAY).reductionReady, false);
  // reduction の数値自体は従来どおり返る
  assert.equal(typeof stats(s, T0 + 1000).reduction, 'number');
});

// (d) nextAwards が未来のマイルストーン時刻を返す
test('(d) nextAwards returns future milestone and best times', () => {
  const s = create();
  // v4d: every future unearned milestone is returned (no 3-item cap),
  // so long-term awards stay scheduled even without app launches.
  const first = nextAwards(s, T0 + DAY / 2);
  assert.equal(first.length, Records.milestones.length);
  assert.deepEqual(first.slice(0, 3), [
    { kind: 'milestone', key: '24h', at: T0 + DAY },
    { kind: 'milestone', key: '3d', at: T0 + 3 * DAY },
    { kind: 'milestone', key: '7d', at: T0 + 7 * DAY },
  ]);
  assert.equal(first[first.length - 1].key, '72m');

  const s2 = create();
  s2.smokes = [T0 + 10 * DAY];
  const both = nextAwards(s2, T0 + 12 * DAY);
  // 24h/3d/7d were already earned by the first 10-day streak, so the
  // upcoming list starts at 14d and runs through 72m, plus the best.
  assert.deepEqual(both.slice(0, 3), [
    { kind: 'milestone', key: '14d', at: T0 + 24 * DAY },
    { kind: 'milestone', key: '21d', at: T0 + 31 * DAY },
    { kind: 'milestone', key: '1m', at: T0 + 41 * DAY },
  ]);
  assert.deepEqual(both[both.length - 1], { kind: 'best', key: 'best', at: T0 + 10 * DAY + (10 * 86400 + 1) * 1000 });
  assert.ok(both.every(x => x.at > T0 + 12 * DAY));

  // 過去最高を超えたら best は返らない。獲得済みマイルストーンも除外される
  const exceeded = nextAwards(s2, T0 + 21 * DAY);
  assert.deepEqual(exceeded.slice(0, 3), [
    { kind: 'milestone', key: '14d', at: T0 + 24 * DAY },
    { kind: 'milestone', key: '21d', at: T0 + 31 * DAY },
    { kind: 'milestone', key: '1m', at: T0 + 41 * DAY },
  ]);
  assert.ok(!exceeded.some(x => x.kind === 'best'));
});

// (e) 通常ケースの saved/count が従来値と一致する（回帰確認）
test('(e) normal case matches legacy values', () => {
  const s = create();
  let v = stats(s, T0 + DAY / 2);
  assert.deepEqual([v.seconds, v.saved, v.count], [43200, 300, 10]);

  s.smokes = [T0 + 5 * DAY];
  v = stats(s, T0 + 10 * DAY);
  assert.equal(v.saved, 5970);
  assert.equal(v.count, 199);
  assert.equal(v.seconds, 5 * 86400);
  assert.equal(v.best, 5 * 86400);
  assert.equal(v.priorBest, 5 * 86400);
  assert.equal(v.total, 1);
  assert.equal(v.reduction, 99.5);
  assert.equal(v.average, 0.1);
  assert.equal(v.reductionReady, true);
  assert.equal(v.earned['24h'], T0 + DAY);
  assert.equal(v.earned['7d'], undefined);
});

// (f) updatedAt: fresh に入り、validated で保持され、旧データは 0 になる
test('(f) updatedAt is set, preserved, and defaults to 0', () => {
  assert.equal(create().updatedAt, T0);

  const input = create();
  input.updatedAt = T0 + 5000;
  assert.equal(validated(input, T0 + DAY, LANGS).updatedAt, T0 + 5000);

  const legacy = create();
  delete legacy.updatedAt;
  assert.equal(validated(legacy, T0 + DAY, LANGS).updatedAt, 0);

  const broken = create();
  broken.updatedAt = 'x';
  assert.equal(validated(broken, T0 + DAY, LANGS).updatedAt, 0);
});

// (g) earnedキー検証: stats() が付与する全マイルストーンキー（24m〜72m含む）が
// validated を通り、長期トロフィーのバックアップ復元が失敗しない
test('(g) every milestone key awarded by stats passes validated', () => {
  const now = T0 + 400 * DAY;
  // 全マイルストーンキーを earned に持つバックアップが通る
  const all = create();
  for (const key of milestones) all.earned[key] = T0 + DAY;
  const roundtripped = validated(JSON.parse(JSON.stringify(all)), now, LANGS);
  assert.deepEqual(roundtripped.earned, all.earned);

  // stats() が実際に付与するキー（6年超・100年超の継続、喫煙履歴あり）が通る
  const sixYears = new Date(2030, 0, 1, 12).getTime();
  const long = create();
  const longStats = stats(long, sixYears);
  assert.equal(longStats.earned['72m'], sixYears);
  assert.doesNotThrow(() => validated({ ...long, earned: longStats.earned }, sixYears, LANGS));

  const century = new Date(2124, 0, 31, 12).getTime();
  const withHistory = create();
  withHistory.smokes = [T0 + 400 * DAY, T0 + 900 * DAY];
  const centuryStats = stats(withHistory, century);
  assert.deepEqual(Object.keys(centuryStats.earned).sort(), [...milestones].sort());
  assert.doesNotThrow(() => validated({ ...withHistory, earned: centuryStats.earned }, century, LANGS));

  // 旧バックアップのレガシー月キーも引き続き通る
  for (const key of ['12m', '13m', '121m', '1200m']) {
    const legacy = create();
    legacy.earned = { [key]: T0 + DAY };
    assert.doesNotThrow(() => validated(legacy, now, LANGS), key);
  }

  // 不正なキーは従来どおり弾く
  for (const key of ['2y', '0m', '1201m', '73x', 'other', '24h ']) {
    const bad = create();
    bad.earned = { [key]: T0 + DAY };
    assert.throws(() => validated(bad, now, LANGS), /Invalid backup/, key);
  }
});

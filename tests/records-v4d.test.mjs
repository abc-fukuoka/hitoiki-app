import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const code = fs.readFileSync(new URL('../public/records.js', import.meta.url), 'utf8');
const mod = { exports: {} };
new Function('module', 'exports', code)(mod, mod.exports);
const Records = mod.exports;
const { DAY, fresh, stats, nextAwards, rebuildAchievements } = Records;

const T0 = new Date(2024, 0, 1, 12).getTime();
const create = () => fresh(T0, 'ja');

// v4d repro: 5 days quit, no smokes, then the start date moves 3 days
// later. Streak segmentation is by smoking history only, so the
// all-time best stays 5 days (it must not drop to 3).
test('moving start later with no smokes keeps the 5-day best', () => {
  const s = create();
  const now = T0 + 5 * DAY;
  assert.equal(stats(s, now).best, 5 * 86400);

  const moved = { ...s, start: T0 + 3 * DAY };
  const v = stats(moved, now);
  assert.equal(v.best, 5 * 86400, 'best is maintained across the start move');
  assert.equal(v.priorBest, 0, 'no completed streak: the gap is part of the current streak');
  assert.equal(v.streakStart, T0);
  assert.equal(v.streakSeconds, 5 * 86400);
  assert.equal(v.seconds, 2 * 86400, 'displayed streak still follows s.start');
  assert.equal(v.earned['3d'], T0 + 3 * DAY);
});

// Goal forecasts use the unclamped savings: with negative savings the
// remaining amount includes the deficit.
test('goal forecast uses unclamped (negative) savings', () => {
  const s = create();
  s.goal = { name: '旅行', amount: 10000, photo: '', currency: 'JPY' };
  // 100 smokes on day 1 at ¥30 each: expected ¥600, cost ¥3000.
  s.smokes = Array.from({ length: 100 }, (_, i) => T0 + (i + 1) * 500000);
  const now = T0 + DAY;
  const st = stats(s, now);
  assert.equal(st.saved, 0, 'display savings clamp at zero');
  assert.equal(st.savedRaw, -2400, 'raw savings keep the deficit');
  const goal = nextAwards(s, now).find((a) => a.kind === 'goal');
  // remaining = 10000 - (-2400) = 12400 at ¥600/day.
  // (With clamped savings it would be 10000/600 days instead.)
  assert.equal(goal.at, now + Math.ceil(12400 / 600 * DAY));
});

// Device clock moved backwards: a future-dated currency segment exists
// while `now` is still in the old segment. Amounts must be expressed
// in s.currency consistently.
test('clock rollback keeps amounts in s.currency with a future rate segment', () => {
  const s = create();
  s.currency = 'USD';
  s.rates = [
    { at: T0, daily: 20, price: 600, pack: 20, currency: 'JPY', fxFromPrev: 1 },
    { at: T0 + 10 * DAY, daily: 20, price: 4, pack: 20, currency: 'USD', fxFromPrev: 4 / 600 },
  ];
  s.goal = { name: 'Trip', amount: 6000, photo: '', currency: 'JPY' };
  const v = stats(s, T0 + 5 * DAY);
  assert.equal(v.currency, 'USD');
  // 5 days * ¥600 = ¥3000 -> $20 at the pack-price ratio.
  assert.equal(v.saved, 20);
  // Goal ¥6000 -> $40 in current currency.
  assert.equal(v.goalAmount, 40);
  assert.equal(v.progress, 50);
});

// nextAwards best timing follows the smoke-based streak start even
// after the start date moved later.
test('nextAwards best time uses the smoke-based streak start', () => {
  const s = create();
  s.smokes = [T0 + 10 * DAY];
  s.start = T0 + 15 * DAY;
  const awards = nextAwards(s, T0 + 18 * DAY);
  const best = awards.find((a) => a.kind === 'best');
  assert.equal(best.at, T0 + 10 * DAY + (10 * 86400 + 1) * 1000);
});

// Earned and notified stay separate: a best update that was already
// notified keeps its seen/history entry across a rebuild, keyed by
// the segment start.
test('rebuildAchievements preserves an already-notified best by segment start', () => {
  const s = create();
  s.smokes = [T0 + 3 * DAY];
  const now = T0 + 20 * DAY;
  s.seen = { [`best-${T0 + 3 * DAY}`]: true, 'trophy-24h': true };
  const rebuilt = rebuildAchievements(s, now);
  assert.equal(rebuilt.seen[`best-${T0 + 3 * DAY}`], true);
  const entry = rebuilt.history.find((e) => e.kind === 'best');
  assert.deepEqual(entry, { key: `best-${T0 + 3 * DAY}`, kind: 'best', at: T0 + 6 * DAY + 1000, name: '' });
  assert.equal(rebuilt.seen['trophy-24h'], true);
  // 3d/7d trophies are earned but were never notified: not in seen.
  assert.equal(rebuilt.earned['7d'], T0 + 10 * DAY);
  assert.equal(rebuilt.seen['trophy-7d'], undefined);
});

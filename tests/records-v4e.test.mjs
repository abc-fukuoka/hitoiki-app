import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const code = fs.readFileSync(new URL('../public/records.js', import.meta.url), 'utf8');
const mod = { exports: {} };
new Function('module', 'exports', code)(mod, mod.exports);
const Records = mod.exports;
const { DAY, fresh, stats, nextAwards, goalReachedAt } = Records;

const T0 = new Date(2024, 0, 1, 12).getTime();
// fresh(): 20/day, 600 yen per pack of 20 -> 600 yen/day, 30 yen per smoke.

test('goalReachedAt: crossing time without smokes', () => {
  const s = fresh(T0, 'ja');
  s.goal = { name: 'g', amount: 300, photo: '', currency: 'JPY' };
  assert.equal(goalReachedAt(s, T0 + DAY), T0 + DAY / 2, '300 yen at 600 yen/day is reached after 12h');
});

test('goalReachedAt: a smoke delays the crossing by its cost', () => {
  const s = fresh(T0, 'ja');
  s.goal = { name: 'g', amount: 300, photo: '', currency: 'JPY' };
  s.smokes = [T0 + 6 * 3600000]; // value 150 -> 120 after the 30-yen smoke
  const expected = T0 + 6 * 3600000 + (180 / 600) * DAY;
  assert.equal(goalReachedAt(s, T0 + DAY), Math.floor(expected));
});

test('goalReachedAt: null before the goal is reached, and without a goal', () => {
  const s = fresh(T0, 'ja');
  s.goal = { name: 'g', amount: 300, photo: '', currency: 'JPY' };
  assert.equal(goalReachedAt(s, T0 + 3600000), null);
  assert.equal(goalReachedAt(fresh(T0, 'ja'), T0 + DAY), null);
});

test('negative savings: saved clamps at zero, forecast remaining includes the deficit', () => {
  const s = fresh(T0, 'ja');
  s.goal = { name: 'g', amount: 6000, photo: '', currency: 'JPY' };
  // 30 smokes in the first 30 minutes: cost 900, accrual 25 after 1h.
  s.smokes = Array.from({ length: 30 }, (_, i) => T0 + (i + 1) * 60000);
  const now = T0 + 3600000;
  const st = stats(s, now);
  assert.equal(st.saved, 0, 'display savings clamp at zero');
  assert.equal(st.savedRaw, -875, 'unclamped savings keep the deficit');
  assert.equal(st.progress, 0);
  const goalAward = nextAwards(s, now).find((a) => a.kind === 'goal');
  assert.ok(goalAward, 'goal forecast exists');
  // remaining = 6000 - (-875) = 6875 at 600 yen/day.
  assert.equal(goalAward.at, now + Math.ceil(6875 / 600 * DAY), 'forecast remaining includes the deficit');
});

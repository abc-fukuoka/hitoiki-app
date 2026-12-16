'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
// Execute the same classic script the browser loads, in the test realm.
const code = fs.readFileSync(path.join(__dirname, '../public/records.js'), 'utf8');
const api = new Function('module', code + '\nreturn Records;')(undefined);
const { DAY, fresh, stats, validated, migrate, milestones } = api;
const start = new Date(2024, 0, 1, 12).getTime();
const create = () => fresh(start, 'ja');
const languages = ['ja', 'en', 'ko', 'zh-CN', 'zh-TW', 'th', 'vi', 'id', 'es', 'fr', 'de', 'pt'];

test('partial-day savings, counts, and goal progress', () => {
  const s = create();
  s.goal = { name: '旅行', amount: 200, photo: '' };
  let v = stats(s, start + DAY / 2);
  assert.deepEqual([v.seconds, v.saved, v.count, v.progress], [43200, 300, 10, 150]);
  s.smokes.push(start + 4 * 3600000, start + 5 * 3600000);
  v = stats(s, start + DAY / 2);
  assert.deepEqual([v.saved, v.count, v.seconds, v.average, v.reduction], [240, 8, 25200, 4, 80]);
});
test('zero-length interval and smoking above baseline', () => {
  const s = create();
  const v0 = stats(s, start);
  for (const key of ['saved', 'count', 'reduction', 'total', 'today', 'average']) assert.equal(v0[key], 0);
  s.goal = { name: '旅行', amount: 100, photo: '' };
  s.smokes.push(start + 60000, start + 120000);
  const v = stats(s, start + 180000);
  assert.deepEqual([v.count, v.saved, v.progress, v.total], [0, 0, 0, 2]);
  assert.ok(v.reduction < 0);
});
test('dated baseline settings keep prior unit prices and consumption', () => {
  const s = create();
  s.rates.push({at:start+DAY, daily:10, price:1000, pack:20});
  s.smokes.push(start + 3600000, start + DAY + 3600000);
  const before = stats(s, start + DAY / 2);
  assert.equal(before.saved, 270);
  const after = stats(s, start + 2 * DAY);
  assert.equal(after.saved, 600 + 500 - 30 - 50);
  assert.equal(after.count, 28);
  s.lang = 'de';
  assert.deepEqual(stats(s, start + 2 * DAY), after);
});
test('a slip preserves the previous streak, trophies, goal and first-use date; undo restores values', () => {
  const s = create();
  s.goal = {name:'旅行', amount:10000, photo:''};
  const now = start + 7 * DAY;
  const prior = stats(s, now);
  s.smokes.push(now);
  const v = stats(s, now);
  assert.deepEqual([v.seconds, v.best, v.toBest, v.saved, v.count], [0, 604800, 604800, 4170, 139]);
  assert.equal(v.earned['7d'], now);
  assert.deepEqual(v.trophies, prior.trophies);
  assert.equal(s.goal.name, '旅行');
  assert.equal(s.first, start);
  s.smokes.pop();
  assert.deepEqual(stats(s, now), prior);
});
test('calendar month thresholds clamp to leap-month end and calendar year', () => {
  const anchor = +new Date(2024, 0, 31, 12);
  const s = fresh(anchor, 'ja');
  const month = +new Date(2024, 1, 29, 12);
  const quarter = +new Date(2024, 3, 30, 12);
  assert.equal(stats(s, month-1).earned['1m'], undefined);
  assert.equal(stats(s, month).earned['1m'], month);
  assert.equal(stats(s, quarter).earned['3m'], quarter);
  assert.equal(stats(s, +new Date(2025,0,31,12)).trophies.filter(t => t.at!=null).length, 17);
  assert.equal(stats(s, anchor+21*DAY).earned['21d'], anchor+21*DAY);
  assert.equal(stats(s, +new Date(2025,1,28,12)).earned['13m'], undefined);
  assert.equal(stats(s, +new Date(2029,0,31,12)).trophies.filter(t=>t.at).length,21);
  assert.equal(stats(s, +new Date(2030,0,31,12)).earned['72m'], +new Date(2030,0,31,12));
  const legacy={...s,start:quarter,earned:{'121m':month}};
  assert.equal(validated(legacy,quarter,['ja']).earned['121m'],month);
  assert.equal(stats(legacy,quarter).earned['72m'],month);
  assert.equal(stats(s, +new Date(2124,0,31,12)).trophies.filter(t => t.at!=null).length, milestones.length);
});
test('today uses the local calendar boundary', () => {
  const midnight = +new Date(2024,0,2);
  const s = create();s.smokes.push(midnight-1,midnight,midnight+1);
  const v = stats(s, midnight+60000);
  assert.equal(v.today, 2);
  assert.equal(v.total, 3);
});
test('backup roundtrip is idempotent and does not import entitlement', () => {
  const s=create();s.smokes=[start+1234];s.paid=true;s.plan='lifetime';
  const now=start+DAY;
  const once=validated(JSON.parse(JSON.stringify(s)),now,languages);
  assert.ok(!('paid' in once));assert.ok(!('plan' in once));
  assert.deepEqual(validated(once,now,languages),once);
  assert.deepEqual(once.smokes,[start+1234]);
  assert.deepEqual(stats(once,now),stats(s,now));
});
test('reject corrupt backups, duplicate smoking timestamps, and unsupported locale', () => {
  const now=start+DAY;
  const cases=[{schema:1},{currency:'<>'},{lang:'xxx'},{smokes:[start,start]},{smokes:[now+101*365*86400000]},
    {rates:[{at:start,daily:20,pack:0,price:600}]},{goal:{name:'x',amount:1,photo:'data:text/html,hello'}},
    {earned:{other:start}},{seen:{'bad-key':true}}];
  for(const patch of cases)assert.throws(()=>validated({...create(),...patch},now,languages));
});
test('legacy data migrates with preserved goal and de-duplicated smoking timestamps', () => {
  const s = migrate({v:1, start, rates:create().rates, smokes:[start+2,start+2,start+1],
    goals:[{name:'completed', cost:500, at:start},{name:'current',cost:100}]}, start+DAY,'ja');
  assert.deepEqual(s.smokes, [start+1,start+2]);
  assert.deepEqual(s.goal, {name:'current',amount:100,photo:''});
  assert.equal(s.start,start);
});

test('legacy demonstration histories are never counted as personal progress', () => {
  const now=Date.UTC(2026,11,9), old={v:1,demo:true,start:now-86400000,rates:[{at:now-86400000,price:600,pack:20,daily:20}],smokes:[]};
  const s=api.migrate(old,now,'ja');
  assert.equal(s.start,now);
  assert.equal(api.stats(s,now).saved,0);
});

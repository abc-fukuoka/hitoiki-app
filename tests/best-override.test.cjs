const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const _ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/records.js'),'utf8'),_ctx);const R=vm.runInContext('Records',_ctx);
const DAY=R.DAY,T=Date.UTC(2026,0,1);
test('bestOverride replaces the computed prior best and can be cleared',()=>{
 const s=R.fresh(T,'ja');s.historyFirst=T-620*DAY;s.first=T-620*DAY;s.start=T-620*DAY;s.smokes=[T];
 assert.equal(R.stats(s,T+DAY).priorBest,620*86400);
 s.bestOverride=10*86400;
 const st=R.stats(s,T+DAY);
 assert.equal(st.priorBest,10*86400);
 assert.equal(st.best,10*86400);
 s.bestOverride=null;
 assert.equal(R.stats(s,T+DAY).priorBest,620*86400);
});
test('bestOverride survives validation and invalid values are dropped',()=>{
 const s=R.fresh(T,'ja');s.bestOverride=12345;
 assert.equal(R.validated(JSON.parse(JSON.stringify(s)),T,['ja']).bestOverride,12345);
 s.bestOverride=-5;
 assert.equal(R.validated(JSON.parse(JSON.stringify(s)),T,['ja']).bestOverride,null);
});

test('matching the best to the current streak keeps it after smoking', () => {
  const T = Date.UTC(2026, 0, 1), D = 86400000;
  const s = R.fresh(T, 'ja'); s.start = T; s.first = T; s.historyFirst = T;
  s.smokes = [T + 100 * D];
  const now = T + 103 * D;
  const streak = R.stats(s, now).streakSeconds;
  assert.equal(streak, 3 * 86400);
  s.bestOverride = streak; s.bestOverrideAt = now;
  assert.equal(R.stats(s, now).best, 3 * 86400);
  s.smokes.push(now + 2 * D);
  assert.equal(R.stats(s, now + 2 * D + 1000).best, 5 * 86400);
});

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const _ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/records.js'),'utf8'),_ctx);const R=vm.runInContext('Records',_ctx);
const DAY=R.DAY,T=Date.UTC(2026,0,1);
test('rollback before edited start excludes future smoking records and future awards',()=>{
 const s=R.fresh(T,'ja');s.start=T+10*DAY;s.smokes=[T+8*DAY];
 const v=R.validated(s,T+5*DAY,['ja']),st=R.stats(v,T+5*DAY);
 assert.equal(st.total,0);assert.equal(st.best,5*86400);assert.equal(st.priorBest,0);
 assert.equal(st.earned['7d'],undefined);assert.equal(st.saved,0);
 assert.deepEqual(R.rebuildAchievements(v,T+5*DAY).earned,st.earned);
});
test('rollback before first use never produces negative totals',()=>{
 const s=R.fresh(T+10*DAY,'ja');s.smokes=[T+8*DAY];
 assert.equal(R.stats(s,T+5*DAY).total,0);
});
test('1000 deterministic multi-currency histories match an independent interval integral',()=>{
 let seed=7319;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(let n=0;n<1000;n++){
  const s=R.fresh(T,'ja');s.start=T+Math.floor(rand()*15)*DAY;
  s.currency='USD';s.rates=[{at:T,daily:5+Math.floor(rand()*40),price:200+Math.floor(rand()*1000),pack:20,currency:'JPY',fxFromPrev:1},
   {at:T+7*DAY,daily:5+Math.floor(rand()*40),price:1+rand()*20,pack:10,currency:'USD',fxFromPrev:.01}];
  s.smokes=[1,3,6,8,12,17].map(d=>T+d*DAY);
  const now=T+Math.floor(rand()*21)*DAY;
  let value=0,expected=0;
  for(let i=0;i<s.rates.length;i++){
   const r=s.rates[i],from=Math.max(s.start,r.at),to=Math.min(now,s.rates[i+1]?.at??now);
   const q=Math.max(0,to-from)/DAY*r.daily,fx=i===0?.01:1;
   expected+=q;value+=q*r.price/r.pack*fx;
  }
  const smokes=s.smokes.filter(t=>t>=s.start&&t<=now);
  for(const t of smokes){const i=t<T+7*DAY?0:1,r=s.rates[i];value-=r.price/r.pack*(i===0?.01:1)}
  const st=R.stats(s,now),cached=R.stats(s,now,{});
  assert.equal(st.total,s.smokes.filter(t=>t>=T&&t<=now).length,`history ${n}`);
  assert.ok(Math.abs(st.savedRaw-Math.floor(value*100+.00001)/100)<.011,`money ${n}`);
  assert.equal(st.count,Math.max(0,Math.floor(expected-smokes.length+1e-8)));
  assert.deepEqual(cached,st);
 }
});
test('rollback before quit start forecasts goal after the start, using its active rate',()=>{
 const s=R.fresh(T+10*DAY,'ja');s.goal={name:'g',amount:600,photo:'',currency:'JPY'};
 const goal=R.nextAwards(s,T+5*DAY).find(x=>x.kind==='goal');
 assert.equal(goal.at,T+11*DAY);
});

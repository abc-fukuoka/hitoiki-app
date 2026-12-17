const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {browser}=require('./helpers/review-runtime.cjs');
const DAY=86400000, NOW=Date.UTC(2026,11,17,3), KEY='hitoiki.records.2';
const copy=x=>JSON.parse(JSON.stringify(x));
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<0.011,`${actual} != ${expected}`);
const rate=(daily=20,price=600,pack=20,currency='JPY')=>({daily,price,pack,currency,fxFromPrev:1});
const mixed=(s)=>{
 const at=s.start;
 s.currency='USD';
 s.rates=[{...rate(),at},{...rate(20,1200),at:at+3*DAY},
  {...rate(20,12,20,'USD'),at:at+5*DAY,fxFromPrev:.01}];
};
async function seeded(mutator,options={}){
 return browser({now:NOW,daysAgo:10,...options,seed:(local,at)=>{
  const s=JSON.parse(local.getItem(KEY));mutator?.(s,at);local.setItem(KEY,JSON.stringify(s));
 }});
}
for(const [label,r,expected,count] of [
 ['price',rate(20,1200),12000,200],['daily',rate(10),3000,100],
 ['pack',rate(20,600,10),12000,200],['all assumptions',rate(30,800,10),24000,300],
 ['decimal daily/price',rate(2.5,123.4),154.25,25]
])test(`correction recalculates ${label} from the start`,async()=>{
 const a=await seeded();await a.app.ctx.changeSettings({rate:r});
 near(a.app.ctx.stats.saved,expected);assert.equal(a.app.ctx.stats.count,count);
 assert.equal(a.app.ctx.s.rates.length,1);
});
test('correction removes differing legacy JPY segments',async()=>{
 const a=await seeded(s=>s.rates.push({...rate(10,1200),at:s.start+5*DAY}));
 await a.app.ctx.changeSettings({rate:rate(20,1200)});
 near(a.app.ctx.stats.saved,12000);assert.equal(a.app.ctx.s.rates.length,1);
});
test('mixed currency correction removes old erroneous price differences',async()=>{
 const a=await seeded(mixed);const oldFx=a.app.ctx.s.rates.map(r=>r.fxFromPrev);
 await a.app.ctx.changeSettings({rate:rate(20,24,20,'USD')});
 near(a.app.ctx.stats.saved,240);assert.equal(a.app.ctx.stats.count,200);
 assert.deepEqual(copy(a.app.ctx.s.rates.map(r=>r.fxFromPrev)),copy(oldFx));
 const converted=a.app.ctx.s.rates.map((r,i,rows)=>r.price*rows.slice(i+1).reduce((v,x)=>v*x.fxFromPrev,1));
 converted.forEach(v=>near(v,24));
});
test('mixed currency correction works with an unchanged latest price',async()=>{
 const a=await seeded(mixed);await a.app.ctx.changeSettings({rate:rate(20,12,20,'USD')});
 near(a.app.ctx.stats.saved,120);
});
test('mixed currency correction updates daily and pack with smoke deductions',async()=>{
 const a=await seeded(s=>{mixed(s);s.smokes=[s.start+DAY,s.start+7*DAY]});
 await a.app.ctx.changeSettings({rate:rate(10,24,10,'USD')});
 near(a.app.ctx.stats.saved,235.2);assert.equal(a.app.ctx.stats.count,98);
 assert.equal(a.app.ctx.stats.total,2);
});
for(const [days,expected] of [[12,288],[4,96]])test(`mixed correction with start ${days} days ago`,async()=>{
 const a=await seeded(mixed);
 await a.app.ctx.changeSettings({start:NOW-days*DAY,rate:rate(20,24,20,'USD')});
 near(a.app.ctx.stats.saved,expected);
});
test('multi-currency roundtrip preserves currency history and equivalent prices',async()=>{
 const a=await seeded(s=>{
  s.rates.push({...rate(20,6,20,'USD'),at:s.start+2*DAY,fxFromPrev:.01},
   {...rate(20,9000,20,'KRW'),at:s.start+4*DAY,fxFromPrev:1500},
   {...rate(20,600),at:s.start+8*DAY,fxFromPrev:1/15});
 });
 await a.app.ctx.changeSettings({rate:rate(10,1200)});
 near(a.app.ctx.stats.saved,6000);assert.equal(a.app.ctx.s.rates.length,4);
});
test('correction does not move smoke history, trophies, first-use or goal',async()=>{
 const a=await seeded(s=>{s.smokes=[s.start+2*DAY,s.start+7*DAY];s.goal={name:'bike',amount:10000,photo:'',currency:'JPY'};s.earned={'24h':s.start+DAY}});
 const before=copy(a.app.ctx.s);
 await a.app.ctx.changeSettings({rate:rate(10,1200)});
 near(a.app.ctx.stats.saved,5880);near(a.app.ctx.stats.progress,58.8);
 for(const k of ['smokes','earned','first','goal'])assert.deepEqual(copy(a.app.ctx.s[k]),before[k]);
});
test('a smoke deducts the corrected unit cost and undo restores the amount',async()=>{
 const a=await seeded();await a.app.ctx.changeSettings({rate:rate(20,1200)});
 near(a.app.ctx.stats.saved,12000);await a.app.ctx.smoke();await a.sync();
 near(a.app.ctx.stats.saved,11940);await a.app.ctx.undo();await a.sync();near(a.app.ctx.stats.saved,12000);
});
test('smokes before a later start stay in all-time totals but do not reduce savings',async()=>{
 const a=await seeded(s=>s.smokes=[s.start+DAY,s.start+8*DAY]);
 await a.app.ctx.changeSettings({start:NOW-5*DAY,rate:rate(20,1200)});
 near(a.app.ctx.stats.saved,5940);assert.equal(a.app.ctx.stats.total,2);assert.equal(a.app.ctx.stats.count,99);
});
test('cache and rendering update on two corrections in the very same second',async()=>{
 const a=await seeded();near(a.app.ctx.stats.saved,6000);
 await a.app.ctx.changeSettings({rate:rate(20,1200)});near(a.app.ctx.stats.saved,12000);
 await a.app.ctx.changeSettings({rate:rate(5,800,10)});near(a.app.ctx.stats.saved,4000);
});
test('corrected mixed savings survive restart',async()=>{
 const a=await seeded(mixed);await a.app.ctx.changeSettings({rate:rate(20,24,20,'USD')});
 const raw=a.local.getItem(KEY);
 const b=await browser({now:NOW,seed:local=>local.setItem(KEY,raw)});
 near(b.app.ctx.stats.saved,240);assert.equal(b.app.ctx.s.currency,'USD');
});
test('corrected data can restore and restore-previous without changing savings',async()=>{
 const a=await seeded(mixed);await a.app.ctx.changeSettings({rate:rate(20,24,20,'USD')});
 const payload=a.local.getItem(KEY),checksum=createHash('sha256').update(payload).digest('hex');
 await a.app.ctx.changeSettings({rate:rate(20,48,20,'USD')});
 await a.app.ctx.restore({size:payload.length,text:async()=>JSON.stringify({format:'hitoiki-local-2',checksum,payload})});
 near(a.app.ctx.stats.saved,240);await a.app.ctx.restorePrevious();near(a.app.ctx.stats.saved,480);
});
test('currency change still converts existing money and explicitly updates goal amount',async()=>{
 const a=await seeded(s=>s.goal={name:'g',amount:10000,photo:'',currency:'JPY'});
 await a.app.ctx.changeSettings({currency:'USD',rate:{...rate(20,6,20,'USD'),fxFromPrev:.01},goalAmount:100});
 near(a.app.ctx.stats.saved,60);near(a.app.ctx.stats.progress,60);assert.equal(a.app.ctx.stats.goalAmount,100);
});
test('mixed correction recomputes goal progress, forecast and achievement time',async()=>{
 const a=await seeded(s=>{mixed(s);s.goal={name:'g',amount:300,photo:'',currency:'USD'}});
 await a.app.ctx.changeSettings({rate:rate(20,24,20,'USD')});near(a.app.ctx.stats.progress,80);
 a.runtime.state=a.app.ctx.s;
 const awards=require('node:vm').runInContext(`Records.nextAwards(state,${NOW})`,a.runtime);
 assert.equal(awards.find(x=>x.kind==='goal').at,NOW+2.5*DAY);
 await a.app.ctx.setGoal({name:'small',amount:200,photo:''});a.runtime.state=a.app.ctx.s;
 const at=require('node:vm').runInContext(`Records.goalReachedAt(state,${NOW})`,a.runtime);
 assert.equal(at,a.app.ctx.s.start+Math.floor(200/24*DAY));
});
for(const [key,value] of [['daily',0],['price',0],['pack',0],['daily',-1],['price',NaN],['price',Infinity],['daily',1001],['price',100000001],['pack',1001]])
test(`invalid correction ${key}=${value} keeps stored state`,async()=>{
 const a=await seeded(),before=a.local.getItem(KEY);
 await assert.rejects(a.app.ctx.changeSettings({rate:{...rate(),[key]:value}}));
 assert.equal(a.local.getItem(KEY),before);near(a.app.ctx.stats.saved,6000);
});
test('notifications use the corrected goal forecast',async()=>{
 let pending=[];
 const capacitor={Plugins:{LocalNotifications:{
  checkPermissions:async()=>({display:'granted'}),getPending:async()=>({notifications:pending}),
  getDeliveredNotifications:async()=>({notifications:[]}),
  cancel:async({notifications})=>{pending=pending.filter(x=>!notifications.some(y=>y.id===x.id))},
  schedule:async({notifications})=>{pending=notifications;return {notifications}}
 }}};
 const a=await seeded(s=>{mixed(s);s.goal={name:'g',amount:300,photo:'',currency:'USD'}},{capacitor});
 await a.app.ctx.changeSettings({rate:rate(20,24,20,'USD')});await a.sync();
 assert.equal(+pending.find(x=>x.id===2002).schedule.at,NOW+2.5*DAY);
});
test('changing language or font alone does not alter the rate history',async()=>{
 const a=await seeded(mixed),before=copy(a.app.ctx.s.rates);
 await a.app.ctx.changeSettings({lang:'en',font:'arial'});
 assert.deepEqual(copy(a.app.ctx.s.rates),before);
});
test('clock rollback: currency changes keep sorted rate history',async()=>{
 const a=await seeded(s=>s.rates.push({...rate(),at:NOW+DAY}));
 await a.app.ctx.changeSettings({currency:'USD',rate:{...rate(20,6,20,'USD'),fxFromPrev:.01}});
 assert.equal(a.app.ctx.s.currency,'USD');
 const rates=a.app.ctx.s.rates;assert.ok(rates.every((r,i)=>!i||r.at>=rates[i-1].at));
});
test('clock rollback: existing future start does not block unrelated correction',async()=>{
 const a=await seeded(s=>{s.start=NOW+DAY;s.rates=[{...rate(),at:s.start}]});
 await a.app.ctx.changeSettings({rate:rate(20,1200)});near(a.app.ctx.stats.saved,0);
});
test('setting a new future start is rejected',async()=>{
 const a=await seeded();await assert.rejects(a.app.ctx.changeSettings({start:NOW+DAY}));
});

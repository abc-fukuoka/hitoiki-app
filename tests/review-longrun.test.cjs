const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {browser}=require('./helpers/review-runtime.cjs');
const DAY=86400000,NOW=Date.UTC(2026,11,17,3),KEY='hitoiki.records.2';
const near=(a,b)=>assert.ok(Math.abs(a-b)<.011,`${a} != ${b}`);
const rounded=v=>Math.floor(v*100+.00001)/100;
test('one second through 365 days: accrual depends only on elapsed time',async()=>{
 const a=await browser({now:NOW});let elapsed=0;
 for(const duration of [0,1000,60000,3600000,DAY,30*DAY,90*DAY,365*DAY]){
  a.advance(duration-elapsed);elapsed=duration;a.app.ctx.rerender();
  near(a.app.ctx.stats.saved,rounded(duration/DAY*600));
  assert.equal(a.app.ctx.stats.seconds,Math.floor(duration/1000));
  const saved=a.app.ctx.stats.saved;
  for(let i=0;i<20;i++)a.app.ctx.rerender();
  near(a.app.ctx.stats.saved,saved);
 }
});
test('100 edits and 1000 redraws with smoking/undo never compound savings',async()=>{
 const a=await browser({now:NOW,daysAgo:10});const start=a.app.ctx.s.start;
 for(let i=0;i<100;i++){
  a.advance(37000);const daily=5+(i%40),price=400+(i%8)*100,pack=10+(i%3)*10;
  await a.app.ctx.changeSettings({rate:{daily,price,pack,currency:'JPY',fxFromPrev:1}});
  if(i%10===0){await a.app.ctx.smoke();await a.sync()}
  if(i%10===5){await a.app.ctx.undo();await a.sync()}
  const expected=Math.max(0,rounded(((a.now()-start)/DAY*daily-a.app.ctx.s.smokes.length)*price/pack));
  near(a.app.ctx.stats.saved,expected);
  for(let j=0;j<10;j++)a.app.ctx.rerender();
  near(a.app.ctx.stats.saved,expected);assert.equal(a.app.ctx.s.rates.length,1);
 }
});
test('30 restarts retain corrected money and records without multiplying totals',async()=>{
 let a=await browser({now:NOW,daysAgo:10});
 await a.app.ctx.changeSettings({rate:{daily:12,price:750,pack:25,currency:'JPY',fxFromPrev:1}});
 await a.app.ctx.smoke();await a.sync();near(a.app.ctx.stats.saved,3570);
 for(let i=0;i<30;i++){
  const raw=a.local.getItem(KEY);
  a=await browser({now:NOW,seed:local=>local.setItem(KEY,raw)});
  near(a.app.ctx.stats.saved,3570);assert.equal(a.app.ctx.stats.total,1);
 }
});
test('30 background/foreground cycles preserve accrual and smoke counts',async()=>{
 const a=await browser({now:NOW,daysAgo:10}),start=a.app.ctx.s.start;
 for(let i=0;i<30;i++){
  await a.fireVisibility(true);a.advance(60000);await a.fireVisibility(false);a.app.ctx.rerender();
  near(a.app.ctx.stats.saved,rounded((a.now()-start)/DAY*600));assert.equal(a.app.ctx.stats.total,0);
 }
});
test('250 deterministic histories match a scalar monetary oracle after correction',async()=>{
 let seed=20261217;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 for(let n=0;n<250;n++){
  const days=1+Math.floor(rand()*364),daily=1+Math.floor(rand()*100),price=1+Math.floor(rand()*1000),pack=1+Math.floor(rand()*40);
  const smoked=Math.floor(rand()*40),elapsed=days*DAY;
  const a=await browser({now:NOW,daysAgo:days,seed:(local,at)=>{
   const s=JSON.parse(local.getItem(KEY));s.currency='USD';
   s.rates=[{at,daily:20,price:600,pack:20,currency:'JPY',fxFromPrev:1},
    {at:at+Math.floor(elapsed*.3),daily:30,price:900,pack:30,currency:'JPY',fxFromPrev:1},
    {at:at+Math.floor(elapsed*.6),daily:20,price:9,pack:20,currency:'USD',fxFromPrev:.01}];
   s.smokes=Array.from({length:smoked},(_,i)=>at+Math.floor((i+1)*elapsed/(smoked+1)));
   local.setItem(KEY,JSON.stringify(s));
  }});
  await a.app.ctx.changeSettings({rate:{daily,price,pack,currency:'USD',fxFromPrev:1}});
  near(a.app.ctx.stats.savedRaw,rounded((days*daily-smoked)*price/pack));
  assert.equal(a.app.ctx.stats.count,Math.max(0,days*daily-smoked));
  a.runtime.record=a.app.ctx.s;
  const cached={},direct=vm.runInContext(`Records.stats(record,${NOW})`,a.runtime);
  a.runtime.testCache=cached;
  const withCache=vm.runInContext(`Records.stats(record,${NOW},testCache)`,a.runtime);
  assert.equal(direct.savedRaw,withCache.savedRaw);
 }
});

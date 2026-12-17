const {test}=require('node:test');
const assert=require('node:assert/strict');
const {browser}=require('./helpers/review-runtime.cjs');
const NOW=Date.UTC(2026,11,17,3),DAY=86400000,KEY='hitoiki.records.2';
const rate={daily:20,price:1200,pack:20,currency:'JPY',fxFromPrev:1};
test('reset clears unused offer caches while preserving purchased rights',async()=>{
 const a=await browser({now:NOW,daysAgo:10,seed:local=>{
  local.setItem('hitoiki.affiliate',JSON.stringify([{id:'old',url:'https://example.test'}]));
  local.setItem('hitoiki.entitlement',JSON.stringify({plan:'lifetime',expiresAt:0}));
 }});
 const ent=a.local.getItem('hitoiki.entitlement');assert.equal(a.app.ctx.appliedAds().length,1);
 await a.app.ctx.reset();await a.sync();
 assert.equal(a.local.getItem(KEY),null);assert.equal(a.local.getItem('hitoiki.affiliate'),null);
 assert.equal(a.local.getItem('hitoiki.entitlement'),ent);assert.ok(a.app.setup);
 await a.app.setup.complete({lang:'ja',currency:'JPY',start:NOW,rate});await a.sync();
 assert.equal(a.app.ctx.appliedAds().length,0);assert.equal(a.app.ctx.stats.saved,0);
});
test('local storage failure rejects a correction and restores the saved record',async()=>{
 const a=await browser({now:NOW,daysAgo:10}),before=a.local.getItem(KEY),write=a.local.setItem;
 a.local.setItem=(k,v)=>{if(k===KEY){const e=Error('Quota exceeded');e.name='QuotaExceededError';throw e}return write(k,v)};
 await assert.rejects(a.app.ctx.changeSettings({rate}));a.local.setItem=write;
 a.app.ctx.rerender();assert.equal(a.local.getItem(KEY),before);assert.equal(a.app.ctx.stats.saved,6000);
});
test('native preference copies receive the corrected rates',async()=>{
 const data=new Map();
 const capacitor={Plugins:{Preferences:{get:async({key})=>({value:data.get(key)??null}),
  set:async({key,value})=>{data.set(key,value)},remove:async({key})=>{data.delete(key)}}}};
 const a=await browser({now:NOW,daysAgo:10,capacitor});
 await a.app.ctx.changeSettings({rate});await a.sync();
 assert.equal(data.get(KEY),a.local.getItem(KEY));
 const b=await browser({now:NOW,capacitor,seed:local=>local.removeItem(KEY)});
 assert.equal(b.app.ctx.stats.saved,12000);assert.equal(b.app.ctx.s.rates[0].price,1200);
});
test('notification switches survive assumption edits',async()=>{
 const a=await browser({now:NOW,daysAgo:10});
 await a.app.ctx.changeSettings({flags:{goal:false,best:false,milestone:false}});
 await a.app.ctx.changeSettings({rate});
 assert.deepEqual(JSON.parse(JSON.stringify(a.app.ctx.s.flags)),{goal:false,best:false,milestone:false});
});
for(const start of [NaN,-1,Infinity,1.5,NOW+1])test(`invalid start ${start} does not corrupt the stored record`,async()=>{
 const a=await browser({now:NOW,daysAgo:10}),before=a.local.getItem(KEY);
 await assert.rejects(a.app.ctx.changeSettings({start,rate}));assert.equal(a.local.getItem(KEY),before);
});
for(const lang of ['ja','en','ko','zh-CN','zh-TW','th','vi','id','es','fr','de','pt'])
test(`assumption correction works with language ${lang}`,async()=>{
 const a=await browser({now:NOW,daysAgo:10});
 await a.app.ctx.changeSettings({lang,rate});assert.equal(a.app.ctx.stats.saved,12000);
 assert.ok(a.app.ctx.money(a.app.ctx.stats.saved));assert.equal(a.app.ctx.lang,lang);
});

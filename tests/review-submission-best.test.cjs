const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const _ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/records.js'),'utf8'),_ctx);const R=vm.runInContext('Records',_ctx);
const {browser}=require('./helpers/review-runtime.cjs');
const {createHash}=require('node:crypto');
const D=R.DAY,NOW=Date.UTC(2026,11,17,3),KEY='hitoiki.records.2';
async function boot(){return browser({now:NOW,daysAgo:101,seed:local=>{const s=JSON.parse(local.getItem(KEY));s.smokes=[NOW-D];local.setItem(KEY,JSON.stringify(s))}})}
test('a new best after a correction survives smoking and restart',async()=>{
 const a=await boot();await a.app.ctx.changeSettings({bestOverride:2*86400});
 a.advance(2*D);a.app.ctx.rerender();assert.equal(a.app.ctx.stats.best,3*86400);
 await a.app.ctx.smoke();await a.sync();assert.equal(a.app.ctx.stats.best,3*86400);
 const raw=a.local.getItem(KEY),b=await browser({now:a.now(),seed:local=>local.setItem(KEY,raw)});
 assert.equal(b.app.ctx.stats.best,3*86400);
});
test('undo retains a best notice judged against the corrected threshold',()=>{
 const s=R.fresh(NOW-103*D,'ja');s.smokes=[NOW-3*D];s.bestOverride=2*86400;s.bestOverrideAt=NOW-2*D;
 const key='best-'+(NOW-3*D);s.seen[key]=true;
 assert.equal(R.rebuildAchievements(s,NOW).seen[key],true);
});
test('corrected best and its reset survive restore without changing money or trophies',async()=>{
 const a=await boot(),money=a.app.ctx.stats.saved;
 const trophies=JSON.stringify(R.stats(a.app.ctx.s,NOW).earned);
 await a.app.ctx.changeSettings({bestOverride:2*86400});
 assert.equal(a.app.ctx.stats.best,2*86400);assert.equal(a.app.ctx.stats.saved,money);
 assert.equal(JSON.stringify(R.stats(a.app.ctx.s,NOW).earned),trophies);
 const payload=a.local.getItem(KEY),checksum=createHash('sha256').update(payload).digest('hex');
 await a.app.ctx.changeSettings({bestOverride:null});assert.equal(a.app.ctx.stats.best,100*86400);
 await a.app.ctx.restore({size:payload.length,text:async()=>JSON.stringify({format:'hitoiki-local-2',payload,checksum})});
 assert.equal(a.app.ctx.stats.best,2*86400);
 a.advance(2*D);await a.app.ctx.smoke();await a.sync();assert.equal(a.app.ctx.stats.best,3*86400);
 await a.app.ctx.changeSettings({bestOverride:null});assert.equal(a.app.ctx.stats.best,100*86400);
});
test('an unmodified legacy override is pinned to its saved timestamp across validation',()=>{
 const s=R.fresh(NOW-100*D,'ja');s.bestOverride=86400;s.updatedAt=NOW;
 const a=R.validated(s,NOW,['ja']);assert.equal(a.bestOverrideAt,NOW);
 a.updatedAt=NOW+D;const b=R.validated(a,NOW+D,['ja']);assert.equal(b.bestOverrideAt,NOW);
});
test('later completed streaks raise the next best threshold without reviving pre-correction errors',async()=>{
 const a=await boot();await a.app.ctx.changeSettings({bestOverride:2*86400});a.advance(2*D);
 await a.app.ctx.smoke();await a.sync();
 const next=R.nextAwards(a.app.ctx.s,a.now()).find(x=>x.kind==='best');
 assert.equal(a.app.ctx.stats.priorBest,3*86400);
 assert.equal(next.at,a.now()+(3*86400+1)*1000);
 await a.app.ctx.undo();await a.sync();
 assert.equal(a.app.ctx.stats.best,3*86400);
 assert.equal(a.app.ctx.stats.priorBest,2*86400);
});
test('a failed best correction leaves the record and correction boundary unchanged',async()=>{
 const a=await boot();await a.app.ctx.changeSettings({bestOverride:2*86400});
 const before=a.local.getItem(KEY),write=a.local.setItem;
 a.local.setItem=(k,v)=>{if(k===KEY)throw Error('QuotaExceededError');return write(k,v)};
 await assert.rejects(a.app.ctx.changeSettings({bestOverride:4*86400}));
 a.local.setItem=write;a.app.ctx.rerender();
 assert.equal(a.local.getItem(KEY),before);assert.equal(a.app.ctx.stats.best,2*86400);
});

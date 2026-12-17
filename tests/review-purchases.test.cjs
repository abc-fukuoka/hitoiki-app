const {test}=require('node:test');
const assert=require('node:assert/strict');
const {browser}=require('./helpers/review-runtime.cjs');
const NOW=Date.UTC(2026,11,17,3);
test('a failed fresh fetch after restore timeout keeps verification pending',async()=>{
 let offline=false;
 const a=await browser({now:NOW,capacitor:{Plugins:{HitoikiBilling:{
  getEntitlement:async()=>{if(offline)throw Error('offline');return {plan:'free',expiresAt:0}},
  restore:()=>new Promise(()=>{})
 }}}});
 await a.app.ctx.refreshEntitlement();offline=true;
 const pending=a.app.ctx.restorePurchases();await a.sync();await a.fireTimer(120000);
 assert.equal((await pending).status,'verifying');await a.fireTimer(3000);
 assert.equal(a.app.ctx.purchaseVerifying(),true);
 assert.equal(a.app.ctx.purchaseOutcome(),null);
});
test('a malformed late restore result is not reported as success',async()=>{
 let resolveRestore,id;
 const a=await browser({now:NOW,capacitor:{Plugins:{HitoikiBilling:{
  getEntitlement:async()=>({plan:'free',expiresAt:0}),
  restore:rid=>{id=rid;return new Promise(r=>{resolveRestore=r})}
 }}}});
 const pending=a.app.ctx.restorePurchases();await a.sync();await a.fireTimer(120000);
 assert.equal((await pending).status,'verifying');resolveRestore({requestId:id});await a.sync();
 assert.equal(a.app.ctx.purchaseVerifying(),true);
 assert.equal(a.app.ctx.purchaseOutcome(),null);
});

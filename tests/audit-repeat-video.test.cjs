const {test}=require('node:test');
const assert=require('node:assert/strict');
const {browser}=require('./helpers/review-runtime.cjs');
const NOW=Date.UTC(2026,11,17,3);
async function boot(){
 let plan='free',shown=0;
 const a=await browser({now:NOW,capacitor:{Plugins:{
  HitoikiBilling:{getEntitlement:async()=>({plan,expiresAt:0})},
  HitoikiAds:{init:async()=>{},canRequestAds:()=>true,showBanner:async()=>{},hideBanner:async()=>{},preloadAppOpen:async()=>false,
   showInterstitial:async()=>{shown++;return true},privacyOptionsRequired:async()=>false}
 }},seed:local=>local.setItem('hitoiki.setupDone','1')});
 await a.app.ctx.refreshEntitlement();await a.sync();
 return {...a,shown:()=>shown,setPlan:async p=>{plan=p;await a.app.ctx.refreshEntitlement();await a.sync()}};
}
async function elapsed(a,seconds){for(let i=0;i<seconds;i++){a.advance(1000);a.app.tick()}await a.sync()}
async function boundary(a){a.app.ctx.naturalBreak('nav');await a.sync()}
test('video repeats across five three-minute intervals and never inside cooldown',async()=>{
 const a=await boot();await elapsed(a,59);await boundary(a);assert.equal(a.shown(),0);
 await elapsed(a,1);await boundary(a);assert.equal(a.shown(),1);
 for(let count=2;count<=6;count++){
  await elapsed(a,179);await boundary(a);assert.equal(a.shown(),count-1);
  await elapsed(a,1);await boundary(a);assert.equal(a.shown(),count);
  for(let i=0;i<10;i++)await boundary(a);assert.equal(a.shown(),count);
 }
});
test('a paid period suppresses video and returning to free restores eligibility',async()=>{
 const a=await boot();await elapsed(a,60);await a.setPlan('lifetime');await boundary(a);assert.equal(a.shown(),0);
 await elapsed(a,200);await boundary(a);assert.equal(a.shown(),0);
 await a.setPlan('free');await elapsed(a,60);await boundary(a);assert.equal(a.shown(),1);
});

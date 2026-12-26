const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {browser}=require('./helpers/review-runtime.cjs');
const NOW=Date.UTC(2026,11,17,3);
function plugins({deferred=false,paid=false}={}){
 const calls={appOpen:0,banner:0,video:0,release:null};
 const capacitor={Plugins:{
  HitoikiBilling:{getEntitlement:async()=>({plan:paid?'lifetime':'free',expiresAt:0}),getProducts:async()=>[]},
  HitoikiAds:{init:async()=>{},canRequestAds:()=>true,
   showBanner:async()=>{calls.banner++},hideBanner:async()=>{},
   preloadAppOpen:async()=>deferred?new Promise(r=>{calls.release=r}):true,
   showAppOpen:async()=>{calls.appOpen++;return true},
   showInterstitial:async()=>{calls.video++;return true},privacyOptionsRequired:async()=>false}
 }};
 return {calls,capacitor};
}
async function boot(options={}){
 const cap=plugins(options);
 const a=await browser({now:NOW,capacitor:cap.capacitor,seed:local=>{
  local.setItem('hitoiki.setupDone','1');options.seed?.(local);
 }});
 return {...a,calls:cap.calls};
}
test('home is directly available while an App Open ad is still loading; no title/close overlay is created',async()=>{
 const a=await boot({deferred:true});assert.equal(a.app.page,'home');
 assert.equal(a.node('#main').dataset.page,'home');assert.equal(a.document.body.children.length,0);
 assert.equal(a.calls.appOpen,0);assert.equal(typeof a.calls.release,'function');
 a.listeners.get('pointerdown')();a.calls.release(true);await a.sync();assert.equal(a.calls.appOpen,0);
});
test('removing the title screen preserves eligible App Open ads',async()=>{
 const a=await boot({deferred:true});assert.equal(a.document.body.children.length,0);
 a.calls.release(true);await a.sync();assert.equal(a.calls.appOpen,1);assert.equal(a.document.body.children.length,0);
});
test('slow loads after the original 8-second window do not appear',async()=>{
 const a=await boot({deferred:true});a.advance(9000);await a.fireTimer(8000);
 a.calls.release(true);await a.sync();assert.equal(a.calls.appOpen,0);assert.equal(a.app.page,'home');
});
test('warm returns do not create the title screen',async()=>{
 const a=await boot();await a.sync();assert.equal(a.calls.appOpen,1);
 await a.fireVisibility(true);a.advance(4*60000);await a.fireVisibility(false);await a.sync();
 assert.equal(a.calls.appOpen,2);assert.equal(a.document.body.children.length,0);
});
test('first setup and paid accounts keep their full-screen ad exclusions',async()=>{
 const first=await boot({seed:local=>{local.removeItem('hitoiki.records.2');local.removeItem('hitoiki.setupDone')}});
 assert.ok(first.app.setup);assert.equal(first.calls.appOpen,0);assert.equal(first.document.body.children.length,0);
 const paid=await boot({paid:true});assert.equal(paid.app.ctx.paid,true);assert.equal(paid.calls.appOpen,0);assert.equal(paid.calls.banner,0);
});
test('the 3-minute cooldown remains active without a title screen',async()=>{
 const a=await boot({seed:local=>local.setItem('hitoiki.ad.days',JSON.stringify({last:NOW-10000,n:1,day:'2026-12-17'}))});
 assert.equal(a.calls.appOpen,0);assert.equal(a.document.body.children.length,0);
 await a.app.ctx._ad.maybe('video');assert.equal(a.calls.video,0);
});
test('video eligibility after 60 visible seconds still respects the 3-minute cooldown',async()=>{
 const a=await boot();await a.sync();assert.equal(a.calls.appOpen,1);
 for(let i=0;i<61;i++){a.advance(1000);a.app.tick();await a.sync()}
 a.node('.bottomNav').children[1].onclick();await a.sync();assert.equal(a.calls.video,0);
 for(let i=0;i<121;i++){a.advance(1000);a.app.tick();await a.sync()}
 a.node('.bottomNav').children[0].onclick();await a.sync();assert.equal(a.calls.video,1);
});
test('the native banner spacer has no text even if the translation contains a test label',async()=>{
 const a=await boot();const original=a.runtime.HLang;
 a.runtime.HLang={...original,t:(lang,key,vars)=>key==='banner'?'テスト広告':original.t(lang,key,vars)};
 a.app.ctx.rerender();assert.equal(a.node('.adBanner').hidden,false);assert.equal(a.node('.adBanner').textContent,'');
 const css=fs.readFileSync(path.join(__dirname,'../public/app.css'),'utf8');
 assert.doesNotMatch(css,/\.adBanner:empty\s*\{\s*display\s*:\s*none/,'an empty native-ad spacer must still reserve its height');
});
test('home, rewards and settings retain one shared navigation footer without per-page row rewrites',async()=>{
 const a=await browser({now:NOW});
 for(const [index,page,headerHidden] of [[1,'rewards',true],[2,'settings',false],[0,'home',false],[2,'settings',false],[1,'rewards',true]]){
  a.node('.bottomNav').children[index].onclick();await a.sync();
  assert.equal(a.node('#main').dataset.page,page);assert.equal(a.node('.appHead').hidden,headerHidden);
  assert.equal(a.node('#app').style.gridTemplateRows,undefined);
 }
 const css=fs.readFileSync(path.join(__dirname,'../public/app.css'),'utf8');
 assert.match(css,/grid-template-areas:\s*"head"\s*"content"\s*"nav"\s*"banner"/);
 for(const [selector,area] of [['\.appHead','head'],['#main','content'],['\.adBanner','banner'],['\.bottomNav','nav']])
  assert.match(css,new RegExp(selector+' \\{grid-area:'+area+'\\}'));
 assert.match(css,/\.bottomNav \{[^}]*padding:3px 5px 2px/);assert.match(css,/\.adBanner \{margin:0;/);assert.doesNotMatch(css,/\.adBanner \{margin:0 0 env\(safe-area/);
});

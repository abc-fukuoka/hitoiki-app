const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function storage(){
 const data = new Map();
 return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k),keys:()=>[...data.keys()]};
}
function element(){
 return {style:{},dataset:{},hidden:false,open:false,children:[],textContent:'',innerHTML:'',className:'',isConnected:true,disabled:false,
  setAttribute(){},append(...kids){this.children.push(...kids)},appendChild(k){this.children.push(k);return k},replaceChildren(...kids){this.children=[...kids]},
  showModal(){this.open=true},close(){this.open=false},querySelector(){return element()},querySelectorAll(){return []},addEventListener(){},remove(){},click(){},
  classList:{add(){},remove(){},toggle(){}},getBoundingClientRect(){return {width:400,height:400}}};
}
// Browser harness with a controllable timer registry, a fake clock and
// dispatchable document events, so retry timers, visibility changes
// and the 5-minute purchase deadline can be driven deterministically.
async function browser(opts={}){
 const nodes=new Map(),listeners=new Map(),docEvents=new Map(),local=storage();
 const node=k=>{if(!nodes.has(k))nodes.set(k,element());return nodes.get(k)};
 const document={querySelector:k=>k==='dialog[open]'?null:node(k),createElement:element,documentElement:{},body:element(),
  addEventListener:(k,f)=>docEvents.set(k,f),hasFocus:()=>true,hidden:false};
 const desktop={addEventListener:(k,f)=>listeners.set(k,f)};
 const app={events:[]};
 let fakeNow=opts.now||Date.now();
 class FakeDate extends Date{
  constructor(...args){super(...(args.length?args:[fakeNow]))}
  static now(){return fakeNow}
 }
 const timers=new Map();let timerSeq=0;
 const setTimeoutFake=(fn,delay)=>{
  const id=++timerSeq;
  if(delay<500){fn();return id}
  timers.set(id,{fn,delay,cleared:false});
  return id;
 };
 const clearTimeoutFake=id=>{const t=timers.get(id);if(t)t.cleared=true};
 const runtime=vm.createContext({
  localStorage:local,sessionStorage:storage(),document,window:desktop,navigator:{languages:['ja-JP']},
  location:{origin:'capacitor://localhost'},sceneNames:['One'],structuredClone,URL,Intl,Blob,Date:FakeDate,
  fetch:async()=>{throw new Error('offline')},
  setTimeout:setTimeoutFake,clearTimeout:clearTimeoutFake,setInterval(){return 0},clearInterval(){},
  crypto:require('node:crypto').webcrypto,TextEncoder,
  Capacitor:opts.capacitor||undefined,
  Life:{render:(_,page,ctx)=>{app.ctx=ctx;app.page=page;app.events.push('render')},tick(){},share(){},screenshot:async()=>{},rewardScreenshot:async()=>{},celebrateAngel(){},awardName:k=>k},
  Settings:{onboard:(_,context)=>{app.setup=context},render:(_,ctx)=>{app.settingsCtx=ctx}}
 });
 const sync=async()=>{for(let i=0;i<15;i++)await new Promise(r=>setImmediate(r))};
 function load(name){vm.runInContext(fs.readFileSync(path.join(__dirname,'../public',name),'utf8'),runtime)}
 load('i18n.js');load('records.js');load('store-config.js');
 const at=fakeNow-(opts.daysAgo||0)*86400000-(opts.hoursAgo||0)*3600000;
 local.setItem('hitoiki.records.2',vm.runInContext(`JSON.stringify(Records.fresh(${at},'ja'))`,runtime));
 if(opts.seed)opts.seed(local,at);
 load('app.js');await sync();
 const activeTimers=delay=>[...timers.values()].filter(t=>!t.cleared&&(delay==null||t.delay===delay));
 const fireTimer=async(delay)=>{
  const t=[...timers.values()].find(x=>!x.cleared&&x.delay===delay);
  assert.ok(t,`timer ${delay}ms was scheduled`);
  t.cleared=true;await t.fn();await sync();
 };
 const fireVisibility=async(hidden)=>{
  document.hidden=hidden;
  const f=docEvents.get('visibilitychange');assert.ok(f,'visibilitychange listener registered');
  f();await sync();
 };
 return {app,node,local,sync,runtime,timers,activeTimers,fireTimer,fireVisibility,
  advance:ms=>{fakeNow+=ms},now:()=>fakeNow};
}
const freeBilling=(over={})=>({Plugins:{HitoikiBilling:{
 getEntitlement:async()=>({plan:'free',expiresAt:0}),
 getProducts:async()=>[{id:'hitoiki_monthly_100',priceText:'¥100'},{id:'hitoiki_lifetime_500',priceText:'¥600'},{id:'hitoiki_support_100',priceText:'¥100'}],
 purchase:async()=>({plan:'free',expiresAt:0}),
 restore:async()=>({plan:'free',expiresAt:0}),
 ...over
}}});

// --- Gemini 1: reset lock -------------------------------------------------

test('reset: the lock spans the notification cancel; saves cannot slip in',async()=>{
 let releaseCancel;
 const gate=new Promise(r=>{releaseCancel=r});
 const prefData=new Map();
 const capacitor={Plugins:{
  Preferences:{
   get:async({key})=>({value:prefData.get(key)??null}),
   set:async({key,value})=>{prefData.set(key,value)},
   remove:async({key})=>{prefData.delete(key)}
  },
  LocalNotifications:{
   checkPermissions:async()=>({display:'granted'}),
   cancel:async()=>{await gate},
   schedule:async()=>({notifications:[]}),
   getPending:async()=>({notifications:[]}),
   getDeliveredNotifications:async()=>({notifications:[]})
  }
 }};
 const a=await browser({capacitor,seed:local=>{
  local.setItem('hitoiki.setupDone','1');
  local.setItem('hitoiki.notif.scheduled',JSON.stringify({1001:Date.now()+86400000}));
 }});
 a.app.ctx.smoke();await a.sync();
 assert.ok(prefData.get('hitoiki.records.2'),'records mirrored to preferences before reset');
 let resetDone=false;
 const resetting=a.app.ctx.reset().then(()=>{resetDone=true});
 await a.sync();
 assert.equal(resetDone,false,'reset waits for the notification cancel');
 assert.ok(!a.app.setup,'setup is not shown before the cancel completes');
 assert.ok(a.local.getItem('hitoiki.records.2'),'deletion has not run ahead of the cancel');
 // Attempts to write during the locked window must not resurrect data.
 a.app.ctx.save();
 a.app.ctx.smoke();
 await a.fireVisibility(true);
 await a.sync();
 releaseCancel();
 await resetting;await a.sync();
 assert.ok(a.app.setup,'reset completes to setup after the cancel');
 assert.equal(a.local.getItem('hitoiki.records.2'),null,'no save resurrects records after reset');
 assert.equal(prefData.get('hitoiki.records.2')??null,null,'preferences copy stays deleted');
});

// --- Gemini 2: generation issuing is centralized --------------------------

test('entitlement: generation increments live only in the entitlement section',()=>{
 const src=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');
 assert.equal((src.match(/\+\+entitlementGen/g)||[]).length,1,'only nextEntitlementGen increments the generation');
 assert.equal((src.match(/entitlementGen\+\+/g)||[]).length,0,'no direct post-increments remain');
});

test('entitlement: a stale refresh cannot overwrite a restore result',async()=>{
 let releaseFetch;
 const gate=new Promise(r=>{releaseFetch=r});
 let first=true;
 const capacitor=freeBilling({
  getEntitlement:async()=>{if(first){first=false;await gate;return {plan:'free',expiresAt:0}}return {plan:'lifetime',expiresAt:0}},
  restore:async(requestId)=>({plan:'lifetime',expiresAt:0,requestId})
 });
 const a=await browser({capacitor});
 const restored=await a.app.ctx.restorePurchases();
 assert.equal(restored.plan,'lifetime');
 releaseFetch();
 await a.sync();
 assert.equal(a.app.ctx.paid,true,'older generation response is dropped after restore');
 assert.equal(a.app.ctx.plan,'lifetime');
});

// --- Gemini 3: retry timer lifecycle --------------------------------------

test('entitlement retry: cleared on success, on hide, and on reset; never duplicated',async()=>{
 let fail=true;
 const capacitor={Plugins:{HitoikiBilling:{
  getEntitlement:async()=>{if(fail)throw new Error('offline');return {plan:'free',expiresAt:0}},
  getProducts:async()=>[],purchase:async()=>({plan:'free'}),restore:async()=>({plan:'free'})
 }}};
 const a=await browser({capacitor});
 assert.equal(a.activeTimers(30000).length,1,'failed fetch schedules one retry');
 await a.app.ctx.refreshEntitlement();
 assert.equal(a.activeTimers(30000).length,1,'a second failure replaces, not stacks, the retry');
 fail=false;
 await a.app.ctx.refreshEntitlement();
 assert.equal(a.activeTimers(30000).length,0,'successful fetch clears the retry');
 fail=true;
 await a.app.ctx.refreshEntitlement();
 assert.equal(a.activeTimers(30000).length,1,'retry scheduled again after failure');
 await a.fireVisibility(true);
 assert.equal(a.activeTimers(30000).length,0,'hiding the page clears the retry');
 await a.fireVisibility(false);
 assert.equal(a.activeTimers(30000).length,1,'returning refetches and reschedules on failure');
 await a.app.ctx.reset();await a.sync();
 assert.equal(a.activeTimers(30000).length,0,'reset clears the retry');
});

// --- ChatGPT P1-1: cancel failure is never a success ----------------------

test('reset: unconfirmed notification cancel aborts the deletion',async()=>{
 const capacitor={Plugins:{LocalNotifications:{
  checkPermissions:async()=>({display:'granted'}),
  cancel:async()=>{throw new Error('cancel failed')},
  schedule:async()=>({notifications:[]}),
  getDeliveredNotifications:async()=>({notifications:[]})
 }}};
 const a=await browser({capacitor,seed:local=>{
  local.setItem('hitoiki.setupDone','1');
  local.setItem('hitoiki.notif.scheduled',JSON.stringify({1001:Date.now()+86400000}));
 }});
 a.app.ctx.smoke();await a.sync();
 await a.app.ctx.reset();await a.sync();
 assert.ok(!a.app.setup,'setup is not shown when the cancel cannot be confirmed');
 assert.ok(a.local.getItem('hitoiki.records.2'),'records survive the aborted reset');
 assert.equal(a.app.ctx.stats.total,1,'in-memory data is untouched');
});

test('notifications: immediate post waits for a confirmed cancel',async()=>{
 const scheduleCalls=[];
 const capacitor={Plugins:{LocalNotifications:{
  checkPermissions:async()=>({display:'granted'}),
  cancel:async()=>{throw new Error('cancel failed')},
  schedule:async({notifications})=>{for(const n of notifications)scheduleCalls.push({id:n.id,at:+n.schedule.at});return {notifications:notifications.map(n=>({id:n.id}))}},
  getDeliveredNotifications:async()=>({notifications:[]})
 }}};
 const a=await browser({capacitor,hoursAgo:25});
 scheduleCalls.length=0;
 a.app.ctx.smoke();await a.sync();
 const immediate=scheduleCalls.filter(c=>c.id===1000&&c.at-a.now()<5000);
 assert.equal(immediate.length,0,'no immediate notification is posted on an unconfirmed cancel');
 const saved=JSON.parse(a.local.getItem('hitoiki.records.2'));
 assert.equal(saved.seen['trophy-24h'],true,'the award itself is still recorded in-app');
});

// --- ChatGPT P2-4/P2-5: sync ordering and hold ----------------------------

test('notifications: schedule rebuild never runs ahead of the delivered sync',async()=>{
 let releaseDelivered;
 const gate=new Promise(r=>{releaseDelivered=r});
 const events=[];
 const capacitor={Plugins:{LocalNotifications:{
  checkPermissions:async()=>({display:'granted'}),
  cancel:async()=>{events.push('cancel')},
  schedule:async({notifications})=>{for(const n of notifications)events.push('schedule:'+n.id);return {notifications:notifications.map(n=>({id:n.id}))}},
  getPending:async()=>({notifications:[]}),
  getDeliveredNotifications:async()=>{events.push('sync');await gate;return {notifications:[{id:1000,at:Date.now()}]}}
 }}};
 const a=await browser({capacitor,hoursAgo:25,seed:(local,at)=>{
  local.setItem('hitoiki.setupDone','1');
  local.setItem('hitoiki.notif.scheduled',JSON.stringify({1000:at+86400000}));
 }});
 // Boot is paused inside the gated delivered sync; a checkpoint and
 // a schedule rebuild requested now must both wait behind it.
 assert.ok(events.includes('sync'),'delivered sync started at boot');
 a.app.ctx.smoke();await a.sync();
 assert.equal(events.filter(e=>e.startsWith('schedule:')).length,0,'no scheduling while the sync is pending');
 releaseDelivered();
 await a.sync();
 const syncAt=events.indexOf('sync');
 const firstSchedule=events.findIndex(e=>e.startsWith('schedule:'));
 assert.ok(firstSchedule>syncAt,'schedule rebuild runs after the sync');
 assert.ok(!events.includes('schedule:1000'),'the delivered award is not rescheduled or re-announced');
});

test('notifications: unconfirmable delivery holds announcements until it can be read',async()=>{
 let failFetch=true;
 const scheduleCalls=[];
 const pending=new Set([1000]);
 const capacitor={Plugins:{LocalNotifications:{
  checkPermissions:async()=>({display:'granted'}),
  cancel:async({notifications})=>{for(const n of notifications)pending.delete(n.id)},
  schedule:async({notifications})=>{for(const n of notifications){scheduleCalls.push(n.id);pending.add(n.id)}return {notifications:notifications.map(n=>({id:n.id}))}},
  getPending:async()=>({notifications:[...pending].map(id=>({id}))}),
  getDeliveredNotifications:async()=>{if(failFetch)throw new Error('native record unavailable');return {notifications:[]}}
 }}};
 const a=await browser({capacitor,hoursAgo:25,seed:(local,at)=>{
  local.setItem('hitoiki.setupDone','1');
  local.setItem('hitoiki.notif.scheduled',JSON.stringify({1000:at+86400000}));
 }});
 a.app.ctx.smoke();await a.sync();
 let saved=JSON.parse(a.local.getItem('hitoiki.records.2'));
 assert.notEqual(saved.seen['trophy-24h'],true,'announcement is held while delivery cannot be confirmed');
 assert.ok(!scheduleCalls.includes(1000),'no immediate notification while held');
 failFetch=false;
 a.advance(2000); // pass the smoke debounce so the retry checkpoint runs
 a.app.ctx.smoke();await a.sync();
 saved=JSON.parse(a.local.getItem('hitoiki.records.2'));
 assert.equal(saved.seen['trophy-24h'],true,'announcement proceeds once the record reads as zero delivered');
 assert.ok(scheduleCalls.includes(1000),'immediate notification fires after the hold lifts');
});

// --- ChatGPT P1-2: request IDs --------------------------------------------

test('purchase request IDs: time+counter+random, unique across purchases',async()=>{
 const seen=[];
 const capacitor=freeBilling({
  purchase:async(productId,requestId)=>{seen.push(requestId);return {plan:'lifetime',expiresAt:0,requestId}}
 });
 const a=await browser({capacitor});
 await a.app.ctx.purchase('hitoiki_lifetime_500');
 await a.app.ctx.purchase('hitoiki_lifetime_500');
 assert.equal(seen.length,2);
 assert.notEqual(seen[0],seen[1],'IDs never repeat');
 for(const id of seen)assert.match(String(id),/^p[0-9a-z]+-\d+-[0-9a-f]{12}$/,'ID carries time, counter and random parts');
});

// --- ChatGPT P2-7: late results after the deadline ------------------------

test('purchase: a result arriving after the 5-minute deadline still lands',async()=>{
 let state={plan:'free',expiresAt:0};
 let releaseRaw,rawRequestId;
 const rawGate=new Promise(r=>{releaseRaw=r});
 const capacitor=freeBilling({
  getEntitlement:async()=>state,
  purchase:async(productId,requestId)=>{rawRequestId=requestId;await rawGate;state={plan:'lifetime',expiresAt:0};return {...state,requestId}}
 });
 const a=await browser({capacitor});
 const pending=a.app.ctx.purchase('hitoiki_lifetime_500');
 await a.sync();
 await a.fireTimer(120000); // purchase timeout -> verifying
 const result=await pending;
 assert.equal(result.status,'verifying');
 a.advance(6*60*1000);
 await a.fireTimer(3000); // confirmation poll past the deadline
 assert.equal(a.app.ctx.purchaseVerifying(),false,'confirmation ended at the deadline');
 assert.equal(a.app.ctx.paid,false,'not paid yet');
 releaseRaw();
 await a.sync();
 assert.equal(a.app.ctx.paid,true,'late result updates the entitlement');
 assert.equal(a.app.ctx.plan,'lifetime');
 const thanks=vm.runInContext(`HLang.t('ja','purchaseThanks')`,a.runtime);
 assert.equal(a.node('#toast').textContent,thanks,'late success reaches the user as a toast');
 assert.equal(a.app.ctx.purchaseOutcome().status,'success');
});

test('purchase: a later purchase does not overwrite an earlier late-result sink',async()=>{
 let state={plan:'free',expiresAt:0};
 let firstRequestId,calls=0;
 const capacitor=freeBilling({
  getEntitlement:async()=>state,
  purchase:async(productId,requestId)=>{
   calls++;
   if(calls===1){firstRequestId=requestId;return new Promise(()=>{})} // never settles in time
   state={plan:'lifetime',expiresAt:0};
   return {...state,requestId};
  }
 });
 const a=await browser({capacitor});
 const pending=a.app.ctx.purchase('hitoiki_lifetime_500');
 await a.sync();
 await a.fireTimer(120000);
 assert.equal((await pending).status,'verifying');
 a.advance(6*60*1000);
 await a.fireTimer(3000);
 assert.equal(a.app.ctx.purchaseVerifying(),false);
 // A second purchase completes normally while the first is still
 // only a late-result watcher.
 await a.app.ctx.purchase('hitoiki_lifetime_500');
 await a.sync();
 assert.equal(a.app.ctx.paid,true);
 // The first purchase's native result finally arrives via the
 // bridge's per-ID record; the watcher must still consume it.
 a.runtime.__hitoikiPurchaseResults={[firstRequestId]:{plan:'lifetime',expiresAt:0,requestId:firstRequestId}};
 a.node('#toast').textContent='';
 await a.fireVisibility(false);
 const thanks=vm.runInContext(`HLang.t('ja','purchaseThanks')`,a.runtime);
 assert.equal(a.node('#toast').textContent,thanks,'the earlier watcher still reports its late success');
 assert.equal(a.app.ctx.paid,true);
});

// --- Bridge: cancel / purchase fallback / App Open load -------------------

function loadBridge(native,opts={}){
 const window={};
 const timers=new Map();let seq=0;
 const runtime=vm.createContext({window,console,Promise,JSON,Error,String,Date,Math,
  setTimeout:opts.fakeTimers?(fn,delay)=>{const id=++seq;timers.set(id,{fn,delay});return id}:setTimeout,
  clearTimeout:opts.fakeTimers?id=>timers.delete(id):clearTimeout});
 window.HitoikiAndroid=native;
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/android-bridge.js'),'utf8'),runtime);
 return {window,runtime,timers};
}
const baseNative={
 share:()=>'{}',saveImage:()=>'{}',
 prefsGet:()=>null,prefsSet(){},prefsRemove(){},
 notifyPermissionStatus:()=>'granted',requestNotifyPermission:()=>'granted',notify(){},
 writeCacheFile:()=>'{"uri":"x"}',shareFiles(){}
};

test('bridge cancel: missing API, false, "false" and exceptions all fail',async()=>{
 const cases=[
  [{},'missing notifyCancel'],
  [{notifyCancel:()=>false},'boolean false'],
  [{notifyCancel:()=>'false'},'string "false"'],
  [{notifyCancel:()=>{throw new Error('native boom')}},'exception'],
  [{notifyCancel:()=>undefined},'no confirmation']
 ];
 for(const [extra,label] of cases){
  const {window}=loadBridge({...baseNative,...extra});
  await assert.rejects(window.Capacitor.Plugins.LocalNotifications.cancel({notifications:[{id:1}]}),/notify cancel/,label);
 }
 const {window}=loadBridge({...baseNative,notifyCancel:()=>'true'});
 await window.Capacitor.Plugins.LocalNotifications.cancel({notifications:[{id:1},{id:2}]});
});

test('bridge purchase: no ID-less fallback when billingPurchaseWithRequest is absent',async()=>{
 let legacyCalled=false;
 const {window}=loadBridge({...baseNative,
  billingEntitlement:()=>'{"plan":"free"}',
  billingProducts:()=>'[]',
  billingPurchase(){legacyCalled=true}
 });
 await assert.rejects(window.Capacitor.Plugins.HitoikiBilling.purchase('hitoiki_lifetime_500','req-1'),/purchase-unavailable/);
 assert.equal(legacyCalled,false,'the old purchase API is never invoked');
});

test('bridge app open: readiness needs the native load callback',async()=>{
 let capturedRid=null;
 const {window}=loadBridge({...baseNative,
  adsInit(){},adsCanRequestAds:()=>'true',adsShowBanner(){},adsHideBanner(){},
  adsPreloadAppOpenWithRequest(rid){capturedRid=rid},
  adsShowAppOpenWithRequest(){},adsAppOpenLoaded:()=>'false',
  adsShowPrivacyOptions(){},adsPrivacyRequired:()=>'false'
 });
 const ads=window.Capacitor.Plugins.HitoikiAds;
 const pending=ads.preloadAppOpen();
 assert.ok(capturedRid,'native received the load request ID');
 let settled=false;pending.then(()=>{settled=true});
 window.__hitoikiAppOpenLoad(true,'someone-else');
 await new Promise(r=>setTimeout(r,20));
 assert.equal(settled,false,'a mismatched load callback is ignored');
 window.__hitoikiAppOpenLoad(false,capturedRid);
 assert.equal((await pending).ok,false,'a failed load is not ready');
});

test('bridge app open: load timeout and missing preload API are not ready',async()=>{
 const {window,timers}=loadBridge({...baseNative,
  adsInit(){},adsCanRequestAds:()=>'true',adsShowBanner(){},adsHideBanner(){},
  adsPreloadAppOpenWithRequest(){}, // never calls back
  adsShowAppOpenWithRequest(){},
  adsShowPrivacyOptions(){},adsPrivacyRequired:()=>'false'
 },{fakeTimers:true});
 const pending=window.Capacitor.Plugins.HitoikiAds.preloadAppOpen();
 const timer=[...timers.values()].find(t=>t.delay===45000);
 assert.ok(timer,'a load timeout is armed');
 timer.fn();
 assert.equal((await pending).ok,false,'an unconfirmed load times out as not ready');

 const noPreload=loadBridge({...baseNative,
  adsInit(){},adsCanRequestAds:()=>'true',adsShowBanner(){},adsHideBanner(){},
  adsShowAppOpenWithRequest(){},
  adsShowPrivacyOptions(){},adsPrivacyRequired:()=>'false'
 });
 assert.equal((await noPreload.window.Capacitor.Plugins.HitoikiAds.preloadAppOpen()).ok,false,'show API presence alone never counts as loaded');
});

test('bridge delivered: missing or malformed native record rejects',async()=>{
 const missing=loadBridge({...baseNative});
 await assert.rejects(missing.window.Capacitor.Plugins.LocalNotifications.getDeliveredNotifications(),/delivered-unavailable/);
 const malformed=loadBridge({...baseNative,notifySent:()=>'not json'});
 await assert.rejects(malformed.window.Capacitor.Plugins.LocalNotifications.getDeliveredNotifications(),/delivered-unavailable/);
 const ok=loadBridge({...baseNative,notifySent:()=>'[{"id":1000,"at":123}]'});
 const r=await ok.window.Capacitor.Plugins.LocalNotifications.getDeliveredNotifications();
 assert.deepEqual(r.notifications,[{id:1000,at:123}]);
});

// --- Gemini 4: settings verify timer is module-scoped ---------------------

test('settings: reopening the plan dialog replaces the verify observer',async()=>{
 const src=fs.readFileSync(path.join(__dirname,'../public/settings.js'),'utf8');
 assert.match(src,/let verifyTimer=null;\n  function stopVerifyTimer/,'timer is declared at module scope');
 assert.equal((src.match(/let verifyTimer/g)||[]).length,1,'only one verifyTimer declaration');

 const intervals=new Map();let seq=0;
 const bodyChildren=[];
 function el(){
  const node=element();
  node.remove=()=>{const i=bodyChildren.indexOf(node);if(i>=0)bodyChildren.splice(i,1)};
  return node;
 }
 const document={
  createElement:el,
  querySelector:sel=>sel==='dialog.ht-settings'?bodyChildren.find(n=>n.className==='ht-settings'&&n.open)||null:null,
  querySelectorAll:()=>[],
  body:{append(n){bodyChildren.push(n)}},
  head:el()
 };
 const runtime=vm.createContext({
  document,window:{},navigator:{languages:['ja-JP']},location:{origin:'capacitor://localhost',href:'capacitor://localhost/'},
  Intl,URL,console,
  setInterval:(fn,delay)=>{const id=++seq;intervals.set(id,{fn,delay,cleared:false});return id},
  clearInterval:id=>{const t=intervals.get(id);if(t)t.cleared=true},
  setTimeout,clearTimeout
 });
 const load=name=>vm.runInContext(fs.readFileSync(path.join(__dirname,'../public',name),'utf8'),runtime);
 load('i18n.js');load('records.js');load('settings.js');
 const s=vm.runInContext(`Records.fresh(${Date.now()},'ja')`,runtime);
 const ctx={
  t:k=>k,s,lang:'ja',plan:'free',entitlement:{plan:'free'},
  storeCfg:{products:{monthly:'m',lifetime:'l',support:[]}},
  config:{},paid:false,adsAvailable:false,billingAvailable:false,
  purchaseVerifying:()=>true,purchaseKind:()=>'restore',purchaseOutcome:()=>null,
  entitlementNow:()=>({plan:'free'}),
  refreshEntitlement:async()=>({plan:'free'}),
  notify(){},rerender(){},naturalBreak(){},changeSettings:async()=>{}
 };
 const host=el();
 runtime.Settings.render(host,ctx);
 const findPlanRow=()=>{
  const walk=n=>{
   if(!n||typeof n!=='object')return null;
   if(typeof n.onclick==='function'&&(n.children||[]).some(c=>c.textContent==='plan'))return n;
   for(const c of n.children||[]){const hit=walk(c);if(hit)return hit}
   return null;
  };
  return walk(host);
 };
 const row=findPlanRow();assert.ok(row,'plan menu row exists');
 await row.onclick();
 const active=()=>[...intervals.values()].filter(t=>!t.cleared);
 assert.equal(active().length,1,'first dialog starts one observer');
 await row.onclick();
 assert.equal(active().length,1,'reopening replaces the observer instead of stacking a second');
});

// --- Gemini 5: award snapshot fallback ------------------------------------

test('life: award snapshot falls back to a medallion when the icon cannot decode',async()=>{
 function canvasEl(){
  const calls={drawImage:0,arc:0};
  const g={
   fillStyle:'',strokeStyle:'',lineWidth:0,font:'',textAlign:'',textBaseline:'',
   fillRect(){},drawImage(){calls.drawImage++},beginPath(){},arc(){calls.arc++},fill(){},stroke(){},
   measureText:()=>({width:10}),fillText(){}
  };
  return {...element(),width:0,height:0,calls,getContext:()=>g,toDataURL:()=>'data:image/png;base64,x',toBlob:cb=>cb(null)};
 }
 function imgEl(decodeOk){
  const img={...element(),complete:decodeOk,naturalWidth:decodeOk?400:0,
   decode:decodeOk?async()=>{}:async()=>{throw new Error('decode failed')},
   addEventListener(){}};
  return img;
 }
 async function runShare(decodeOk){
  const canvases=[];
  const document={
   createElement:tag=>{
    if(tag==='canvas'){const c=canvasEl();canvases.push(c);return c}
    if(tag==='img')return imgEl(decodeOk);
    if(tag==='select'){const s=element();s.options=[];s.add=o=>s.options.push(o);s.value='image';return s}
    return element();
   },
   getElementById:()=>element(),
   querySelector:()=>null,querySelectorAll:()=>[],
   head:element(),body:element()
  };
  class Option{constructor(text,value){this.text=text;this.value=value}}
  const runtime=vm.createContext({
   document,window:{},navigator:{languages:['ja-JP']},location:{origin:'capacitor://localhost',href:'capacitor://localhost/'},
   Intl,URL,Option,setTimeout,setInterval,clearTimeout
  });
  const load=name=>vm.runInContext(fs.readFileSync(path.join(__dirname,'../public',name),'utf8'),runtime);
  load('i18n.js');load('records.js');load('life.js');
  const notices=[];
  const ctx={
   s:{goal:null,lang:'ja',currency:'JPY'},
   stats:{seconds:90000,saved:100,total:0,progress:0,priorBest:0,reductionReady:false,reduction:0,count:0,best:0},
   lang:'ja',t:k=>k,money:v=>'¥'+v,config:{},paid:false,
   dialog(){},close(){},notify:t=>notices.push(t),shared(){}
  };
  await runtime.window.Life.share(ctx,'24h trophy','24h');
  return {canvases,notices};
 }
 const broken=await runShare(false);
 assert.ok(broken.canvases.length>=1,'a snapshot canvas is still produced');
 assert.equal(broken.canvases[0].calls.drawImage,0,'the undecodable icon is never drawn');
 assert.ok(broken.canvases[0].calls.arc>=1,'the medallion fallback is drawn');
 assert.ok(!broken.notices.includes('imageFailed'),'no failure notice for the fallback snapshot');
 const good=await runShare(true);
 assert.equal(good.canvases[0].calls.drawImage,1,'a decoded icon is drawn as before');
});

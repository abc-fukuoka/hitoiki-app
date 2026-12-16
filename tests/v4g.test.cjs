const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

// --- Bridge harness -------------------------------------------------------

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
 notifyPermissionStatus:()=>'granted',requestNotifyPermission:()=>'granted',notify:()=>'true',
 writeCacheFile:()=>'{"uri":"x"}',shareFiles(){}
};
const billingNative={...baseNative,
 billingEntitlement:()=>'{"plan":"free"}',
 billingProducts:()=>'[]',
 billingPurchaseWithRequest(){}
};

// --- Fix 1: purchase results are dispatched per request ID ----------------

test('bridge purchase registry: A late result reaches A after B completes',async()=>{
 const {window,timers}=loadBridge(billingNative,{fakeTimers:true});
 const billing=window.Capacitor.Plugins.HitoikiBilling;
 const pA=billing.purchase('hitoiki_monthly_100','A');
 const timeoutA=[...timers.values()].find(t=>t.delay===120000);
 assert.ok(timeoutA,'purchase A timeout is armed');
 timeoutA.fn();
 await assert.rejects(pA,/timeout/);
 const pB=billing.purchase('hitoiki_lifetime_500','B');
 window.__hitoikiPurchase.resolve('{"plan":"lifetime"}','B');
 const resultB=await pB;
 assert.equal(resultB.plan,'lifetime','purchase B settles with its own result');
 // A's native result arrives only now, after B has finished and
 // B's registry entry is gone. It must still land in A's sink.
 window.__hitoikiPurchase.resolve('{"plan":"monthly","transactionId":"txA"}','A');
 assert.equal(window.__hitoikiPurchaseResults['A'].transactionId,'txA','A late result is recorded under A');
 assert.equal(window.__hitoikiPurchaseResults['A'].plan,'monthly');
});

test('bridge purchase registry: A late result during B does not disturb B',async()=>{
 const {window,timers}=loadBridge(billingNative,{fakeTimers:true});
 const billing=window.Capacitor.Plugins.HitoikiBilling;
 const pA=billing.purchase('hitoiki_support_100','A');
 [...timers.values()].find(t=>t.delay===120000).fn();
 await assert.rejects(pA,/timeout/);
 const pB=billing.purchase('hitoiki_support_100','B');
 let bSettled=false;pB.then(()=>{bSettled=true},()=>{bSettled=true});
 window.__hitoikiPurchase.resolve('{"productId":"hitoiki_support_100","transactionId":"txA","state":"completed"}','A');
 await new Promise(r=>setImmediate(r));
 assert.equal(bSettled,false,'A result never settles B');
 assert.equal(window.__hitoikiPurchaseResults['A'].transactionId,'txA');
 window.__hitoikiPurchase.reject(new Error('cancelled-by-user'),'B');
 await assert.rejects(pB,/cancelled-by-user/);
});

test('bridge purchase registry: ID-less and unknown-ID results are handled safely',async()=>{
 const {window}=loadBridge(billingNative);
 const billing=window.Capacitor.Plugins.HitoikiBilling;
 const pending=billing.purchase('hitoiki_lifetime_500','C');
 let settled=false;pending.then(()=>{settled=true},()=>{settled=true});
 window.__hitoikiPurchase.resolve('{"plan":"lifetime"}');
 window.__hitoikiPurchase.reject(new Error('boom'));
 await new Promise(r=>setImmediate(r));
 assert.equal(settled,false,'ID-less results settle nothing');
 // A result for an ID with no live entry (e.g. from before a
 // WebView restart) is kept by ID for the app to judge.
 window.__hitoikiPurchase.resolve('{"plan":"monthly"}','Z');
 assert.equal(window.__hitoikiPurchaseResults['Z'].plan,'monthly');
 window.__hitoikiPurchase.resolve('{"plan":"lifetime"}','C');
 assert.equal((await pending).plan,'lifetime');
});

// --- Fix 4: schedule confirmation -----------------------------------------

test('bridge schedule: unconfirmed notifyAt IDs are partial failures',async()=>{
 const {window}=loadBridge({...baseNative,
  notifyAt:(title,body,at,id)=>id===1002?'false':'true'
 });
 const ln=window.Capacitor.Plugins.LocalNotifications;
 const at=new Date(Date.now()+3600000);
 await assert.rejects(
  ln.schedule({notifications:[{id:1001,title:'t',body:'b',schedule:{at}},{id:1002,title:'t',body:'b',schedule:{at}}]}),
  e=>{assert.equal(JSON.stringify(e.scheduled),'[{"id":1001}]','only the confirmed ID is reported');return true});
});

test('bridge schedule: notifyAt exception and unconfirmed immediate post fail',async()=>{
 const throwing=loadBridge({...baseNative,notifyAt:()=>{throw new Error('alarm boom')}});
 await assert.rejects(
  throwing.window.Capacitor.Plugins.LocalNotifications.schedule({notifications:[{id:1001,title:'t',body:'b',schedule:{at:new Date(Date.now()+3600000)}}]}),
  e=>{assert.equal(JSON.stringify(e.scheduled),'[]');return true});
 const immediate=loadBridge({...baseNative,notifyWithId:()=>'false'});
 await assert.rejects(
  immediate.window.Capacitor.Plugins.LocalNotifications.schedule({notifications:[{id:1001,title:'t',body:'b',schedule:{at:new Date(Date.now()+500)}}]}),
  /notifyAt unavailable/);
 const ok=loadBridge({...baseNative,notifyAt:()=>'true',notifyWithId:()=>'true'});
 const r=await ok.window.Capacitor.Plugins.LocalNotifications.schedule({notifications:[{id:1001,title:'t',body:'b',schedule:{at:new Date(Date.now()+3600000)}}]});
 assert.equal(JSON.stringify(r.notifications),'[{"id":1001}]');
});

test('bridge getPending: missing or malformed native list rejects',async()=>{
 const missing=loadBridge({...baseNative});
 await assert.rejects(missing.window.Capacitor.Plugins.LocalNotifications.getPending(),/pending-unavailable/);
 const malformed=loadBridge({...baseNative,notifyPending:()=>'{"id":1001}'});
 await assert.rejects(malformed.window.Capacitor.Plugins.LocalNotifications.getPending(),/pending-unavailable/);
 const ok=loadBridge({...baseNative,notifyPending:()=>'[{"id":1001,"at":123}]'});
 const r=await ok.window.Capacitor.Plugins.LocalNotifications.getPending();
 assert.equal(JSON.stringify(r.notifications),'[{"id":1001,"at":123}]');
});

// --- Fix 3 (bridge side): App Open goes through WithRequest only ----------

test('bridge app open: legacy show/preload APIs never count',async()=>{
 let legacyShown=false,legacyPreloaded=false;
 const {window}=loadBridge({...baseNative,
  adsInit(){},adsCanRequestAds:()=>'true',adsShowBanner(){},adsHideBanner(){},
  adsShowAppOpen(){legacyShown=true},
  adsPreloadAppOpen(){legacyPreloaded=true},adsAppOpenLoaded:()=>'true',
  adsShowPrivacyOptions(){},adsPrivacyRequired:()=>'false'
 });
 const ads=window.Capacitor.Plugins.HitoikiAds;
 assert.equal((await ads.showAppOpen()).ok,false,'no WithRequest entry point means not shown');
 assert.equal(legacyShown,false,'the legacy show API is never called');
 assert.equal((await ads.preloadAppOpen()).ok,false,'legacy loaded flag never counts as a confirmed load');
 assert.equal(legacyPreloaded,false);
});

test('bridge app open: show settles only on the matching request ID',async()=>{
 let capturedRid=null;
 const {window}=loadBridge({...baseNative,
  adsInit(){},adsCanRequestAds:()=>'true',adsShowBanner(){},adsHideBanner(){},
  adsPreloadAppOpenWithRequest(){},
  adsShowAppOpenWithRequest(rid){capturedRid=rid},
  adsShowPrivacyOptions(){},adsPrivacyRequired:()=>'false'
 });
 const ads=window.Capacitor.Plugins.HitoikiAds;
 const pending=ads.showAppOpen();
 assert.ok(capturedRid,'native received the show request ID');
 let settled=false;pending.then(()=>{settled=true});
 window.__hitoikiAppOpen(true,'someone-else');
 await new Promise(r=>setTimeout(r,20));
 assert.equal(settled,false,'a mismatched show callback is ignored');
 window.__hitoikiAppOpen(true,capturedRid);
 assert.equal((await pending).ok,true);
});

// --- App harness ----------------------------------------------------------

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
 return {app,node,local,sync,runtime,timers,advance:ms=>{fakeNow+=ms},now:()=>fakeNow};
}
const freeBilling=(over={})=>({Plugins:{HitoikiBilling:{
 getEntitlement:async()=>({plan:'free',expiresAt:0}),
 getProducts:async()=>[{id:'hitoiki_monthly_100',priceText:'¥100'},{id:'hitoiki_lifetime_500',priceText:'¥600'},{id:'hitoiki_support_100',priceText:'¥100'}],
 purchase:async()=>({plan:'free',expiresAt:0}),
 restore:async()=>({plan:'free',expiresAt:0}),
 ...over
}}});

// --- Fix 2 (app side): cancel must be confirmed via the pending list ------

test('notifications: cancel that leaves the ID pending is not confirmed',async()=>{
 let scheduleCalls=0;
 const capacitor={Plugins:{LocalNotifications:{
  checkPermissions:async()=>({display:'granted'}),
  cancel:async()=>{}, // resolves, but the native side keeps the alarm
  schedule:async()=>{scheduleCalls++;return {notifications:[]}},
  getPending:async()=>({notifications:[{id:1001}]}),
  getDeliveredNotifications:async()=>({notifications:[]})
 }}};
 const a=await browser({capacitor,seed:local=>local.setItem('hitoiki.notif.scheduled',JSON.stringify({1001:Date.now()+86400000}))});
 await a.sync();
 assert.equal(scheduleCalls,0,'no rescheduling on top of an unconfirmed cancel');
 const map=JSON.parse(a.local.getItem('hitoiki.notif.scheduled')||'{}');
 assert.ok(map[1001],'the map entry survives so the cancel is retried');
});

test('notifications: cancel without a readable pending list is not confirmed',async()=>{
 let scheduleCalls=0;
 const capacitor={Plugins:{LocalNotifications:{
  checkPermissions:async()=>({display:'granted'}),
  cancel:async()=>{},
  schedule:async()=>{scheduleCalls++;return {notifications:[]}},
  getDeliveredNotifications:async()=>({notifications:[]})
 }}};
 const a=await browser({capacitor,seed:local=>local.setItem('hitoiki.notif.scheduled',JSON.stringify({1001:Date.now()+86400000}))});
 await a.sync();
 assert.equal(scheduleCalls,0,'an unconfirmable cancel aborts the rebuild');
});

// --- Fix 4 (app side): only pending-confirmed IDs enter the map -----------

test('notifications: schedule IDs missing from the pending list stay out of the map',async()=>{
 const pending=new Set();let requested=[];
 const capacitor={Plugins:{LocalNotifications:{
  checkPermissions:async()=>({display:'granted'}),
  cancel:async({notifications})=>{for(const n of notifications)pending.delete(n.id)},
  schedule:async({notifications})=>{
   requested=notifications.map(n=>n.id);
   // The native side registers all but the last one.
   for(const id of requested.slice(0,-1))pending.add(id);
   return {notifications:requested.map(id=>({id}))};
  },
  getPending:async()=>({notifications:[...pending].map(id=>({id}))}),
  getDeliveredNotifications:async()=>({notifications:[]})
 }}};
 const a=await browser({capacitor});
 await a.sync();
 assert.ok(requested.length>=2,'several awards were scheduled');
 const map=JSON.parse(a.local.getItem('hitoiki.notif.scheduled')||'{}');
 const dropped=requested[requested.length-1];
 assert.ok(!(dropped in map),'the unconfirmed ID is not recorded');
 for(const id of requested.slice(0,-1))assert.ok(id in map,`confirmed ID ${id} is recorded`);
});

// --- Fix 3 (app side): App Open via the native plugin callbacks -----------

function appOpenCapacitor(calls){
 return {Plugins:{
  HitoikiBilling:freeBilling().Plugins.HitoikiBilling,
  LocalNotifications:{
   checkPermissions:async()=>({display:'granted'}),
   cancel:async()=>{},
   schedule:async({notifications})=>({notifications:notifications.map(n=>({id:n.id}))}),
   getPending:async()=>({notifications:[]}),
   getDeliveredNotifications:async()=>({notifications:[]})
  },
  AdMob:{
   initialize:async()=>{},
   requestConsentInfo:async()=>({canRequestAds:true,status:'NOT_REQUIRED',isConsentFormAvailable:false}),
   showBanner:async()=>{},removeBanner:async()=>{},hideBanner:async()=>{},
   prepareInterstitial:async()=>{},showInterstitial:async()=>{},
   loadAppOpen:async()=>{calls.communityLoad++},
   isAppOpenLoaded:async()=>({value:true}),
   showAppOpen:async()=>{calls.communityShow++}
  },
  HitoikiAppOpen:{
   preloadAppOpenWithRequest:async({adId,requestId})=>{calls.load.push({adId,requestId})},
   showAppOpenWithRequest:async({requestId})=>{calls.show.push({requestId})}
  }
 }};
}

test('app open: native load callback by request ID gates the launch show',async()=>{
 const calls={load:[],show:[],communityLoad:0,communityShow:0};
 const a=await browser({capacitor:appOpenCapacitor(calls),seed:local=>local.setItem('hitoiki.setupDone','1')});
 await a.sync();
 assert.equal(calls.load.length,1,'the native plugin received the preload request');
 assert.ok(calls.load[0].adId,'the App Open ad unit ID is passed');
 const loadRid=calls.load[0].requestId;
 a.runtime.__hitoikiAppOpenLoad(true,'someone-else');
 await a.sync();
 assert.equal(calls.show.length,0,'a mismatched load callback does not mark the ad ready');
 a.runtime.__hitoikiAppOpenLoad(true,loadRid);
 await a.sync();
 assert.equal(calls.show.length,1,'the launch show starts after the confirmed load');
 const showRid=calls.show[0].requestId;
 a.runtime.__hitoikiAppOpen(true,'someone-else');
 await a.sync();
 assert.equal(a.local.getItem('hitoiki.ad.days'),null,'a mismatched show callback records nothing');
 a.runtime.__hitoikiAppOpen(true,showRid);
 await a.sync();
 const adDays=JSON.parse(a.local.getItem('hitoiki.ad.days'));
 assert.equal(adDays.n,1,'the shown launch ad is recorded');
 assert.equal(calls.communityLoad,0,'the community plugin App Open path is not used');
 assert.equal(calls.communityShow,0);
});

test('app open: a failed native load never shows',async()=>{
 const calls={load:[],show:[],communityLoad:0,communityShow:0};
 const a=await browser({capacitor:appOpenCapacitor(calls),seed:local=>local.setItem('hitoiki.setupDone','1')});
 await a.sync();
 assert.equal(calls.load.length,1);
 a.runtime.__hitoikiAppOpenLoad(false,calls.load[0].requestId);
 await a.sync();
 assert.equal(calls.show.length,0,'no show after a failed load');
 assert.equal(a.local.getItem('hitoiki.ad.days'),null);
});

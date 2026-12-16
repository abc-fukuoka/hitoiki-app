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
 return {style:{},dataset:{},hidden:false,open:false,children:[],textContent:'',innerHTML:'',
  setAttribute(){},append(...kids){this.children.push(...kids)},replaceChildren(){this.children=[]},
  showModal(){this.open=true},close(){this.open=false},querySelector(){return element()},addEventListener(){}};
}
async function browser(opts={}){
 const nodes=new Map(),listeners=new Map(),docEvents=new Map(),local=storage();
 const node=k=>{if(!nodes.has(k))nodes.set(k,element());return nodes.get(k)};
 const document={querySelector:k=>k==='dialog[open]'?null:node(k),createElement:element,documentElement:{},body:element(),
  addEventListener:(k,f)=>docEvents.set(k,f),hasFocus:()=>true,hidden:false};
 const desktop={addEventListener:(k,f)=>listeners.set(k,f)};
 const app={events:[]};
 const timers=[];
 const runtime=vm.createContext({
  localStorage:local,sessionStorage:storage(),document,window:desktop,navigator:{languages:['ja-JP']},
  location:{origin:'capacitor://localhost'},sceneNames:['One'],structuredClone,URL,Intl,Blob,
  fetch:async()=>{throw new Error('offline')},clearTimeout(){},
  setTimeout:opts.setTimeout||((fn,delay)=>{if(delay<500)fn();else timers.push({fn,delay});return timers.length}),
  setInterval(){},
  crypto:require('node:crypto').webcrypto,TextEncoder,
  Capacitor:opts.capacitor||undefined,
  Life:{render:(_,page,ctx)=>{app.ctx=ctx;app.page=page;app.events.push('render')},tick(){},share(){},screenshot:async()=>{},rewardScreenshot:async()=>{},celebrateAngel(){}},
  Settings:{onboard:(_,context)=>{app.setup=context},render:(_,ctx)=>{app.settingsCtx=ctx}}
 });
 const sync=async()=>{for(let i=0;i<10;i++)await new Promise(r=>setImmediate(r))};
 function load(name){vm.runInContext(fs.readFileSync(path.join(__dirname,'../public',name),'utf8'),runtime)}
 load('i18n.js');load('records.js');load('store-config.js');
 const at=Date.now()-(opts.daysAgo||0)*86400000-(opts.hoursAgo||0)*3600000;
 local.setItem('hitoiki.records.2',vm.runInContext(`JSON.stringify(Records.fresh(${at},'ja'))`,runtime));
 if(opts.seed)opts.seed(local,at);
 load('app.js');await sync();
 const fire=async(delay)=>{const t=timers.find(x=>x.delay===delay);assert.ok(t,`timer ${delay}ms was scheduled`);await t.fn();await sync()};
 return {app,node,local,sync,runtime,timers,fire};
}
const freeBilling=(over={})=>({Plugins:{HitoikiBilling:{
 getEntitlement:async()=>({plan:'free',expiresAt:0}),
 getProducts:async()=>[{id:'hitoiki_monthly_100',priceText:'¥100'},{id:'hitoiki_lifetime_500',priceText:'¥600'},{id:'hitoiki_support_100',priceText:'¥100'}],
 purchase:async()=>({plan:'free',expiresAt:0}),
 restore:async()=>({plan:'free',expiresAt:0}),
 ...over
}}});

test('notifications: checkpoint waits for delivered sync and never re-notifies a delivered award',async()=>{
 let releaseDelivered;
 const gate=new Promise(r=>{releaseDelivered=r});
 const scheduleCalls=[];
 const capacitor={Plugins:{LocalNotifications:{
  checkPermissions:async()=>({display:'granted'}),
  requestPermissions:async()=>({display:'granted'}),
  cancel:async()=>{},
  schedule:async({notifications})=>{for(const n of notifications)scheduleCalls.push({id:n.id,at:+n.schedule.at});return {notifications:notifications.map(n=>({id:n.id}))}},
  getPending:async()=>({notifications:[]}),
  getDeliveredNotifications:async()=>{await gate;return {notifications:[{id:1000,at:Date.now()}]}}
 }}};
 let start;
 const a=await browser({capacitor,hoursAgo:25,seed:(local,at)=>{
  start=at;
  local.setItem('hitoiki.setupDone','1');
  local.setItem('hitoiki.notif.scheduled',JSON.stringify({1000:at+86400000}));
 }});
 const immediate=()=>scheduleCalls.filter(c=>c.id===1000&&c.at-Date.now()<5000);
 // Boot is paused inside the delivered sync; a checkpoint now must
 // not announce the 24h trophy before the sync folds it into seen.
 a.app.ctx.smoke();await a.sync();
 assert.equal(immediate().length,0,'no immediate notification while the delivered sync is pending');
 const before=JSON.parse(a.local.getItem('hitoiki.records.2'));
 assert.notEqual(before.seen['trophy-24h'],true,'checkpoint has not announced yet');
 releaseDelivered();
 await a.sync();
 assert.equal(immediate().length,0,'delivered award is never notified a second time');
 const after=JSON.parse(a.local.getItem('hitoiki.records.2'));
 assert.equal(after.seen['trophy-24h'],true);
 assert.equal(after.earned['24h'],start+86400000);
 const entry=after.history.find(e=>e.key==='trophy-24h');
 assert.ok(entry,'history recorded');
 assert.equal(entry.at,start+86400000,'history uses the actual achievement time');
});

test('notifications: cancel failure aborts the schedule rebuild',async()=>{
 let scheduleCalls=0;
 const capacitor={Plugins:{LocalNotifications:{
  checkPermissions:async()=>({display:'granted'}),
  cancel:async()=>{throw new Error('cancel failed')},
  schedule:async()=>{scheduleCalls++;return {notifications:[]}},
  getDeliveredNotifications:async()=>({notifications:[]})
 }}};
 const a=await browser({capacitor,seed:local=>local.setItem('hitoiki.notif.scheduled',JSON.stringify({1001:Date.now()+86400000}))});
 await a.sync();
 assert.equal(scheduleCalls,0,'no rescheduling on top of unconfirmed cancels');
});

test('notifications: only actually-registered IDs enter the scheduled map',async()=>{
 const pending=new Set();
 const capacitor={Plugins:{LocalNotifications:{
  checkPermissions:async()=>({display:'granted'}),
  cancel:async({notifications})=>{for(const n of notifications)pending.delete(n.id)},
  schedule:async()=>{pending.add(1000);return {notifications:[{id:1000}]}},
  getPending:async()=>({notifications:[...pending].map(id=>({id}))}),
  getDeliveredNotifications:async()=>({notifications:[]})
 }}};
 const a=await browser({capacitor});
 await a.sync();
 const map=JSON.parse(a.local.getItem('hitoiki.notif.scheduled')||'{}');
 assert.deepEqual(Object.keys(map),['1000'],'partial registration records only the registered ID');
});

test('notifications: partial schedule failure records the IDs that did register',async()=>{
 const pending=new Set();
 const capacitor={Plugins:{LocalNotifications:{
  checkPermissions:async()=>({display:'granted'}),
  cancel:async({notifications})=>{for(const n of notifications)pending.delete(n.id)},
  schedule:async()=>{pending.add(1001);const e=new Error('notifyAt unavailable');e.scheduled=[{id:1001}];throw e},
  getPending:async()=>({notifications:[...pending].map(id=>({id}))}),
  getDeliveredNotifications:async()=>({notifications:[]})
 }}};
 const a=await browser({capacitor});
 await a.sync();
 const map=JSON.parse(a.local.getItem('hitoiki.notif.scheduled')||'{}');
 assert.deepEqual(Object.keys(map),['1001']);
});

test('purchase: first confirmation poll waits instead of fetching immediately',async()=>{
 let entitlementCalls=0;
 const capacitor=freeBilling({
  getEntitlement:async()=>{entitlementCalls++;return {plan:'free',expiresAt:0}},
  purchase:()=>new Promise(()=>{})
 });
 const a=await browser({capacitor});
 const baseline=entitlementCalls;
 const attempt=a.app.ctx.purchase('hitoiki_lifetime_500');
 await a.sync(); // let purchase() register its timeout timer
 await a.fire(120000); // purchase timeout
 const result=await attempt;
 assert.equal(result.status,'verifying');
 assert.equal(entitlementCalls,baseline,'no confirmation fetch fires immediately after the timeout');
 await a.fire(3000);
 assert.equal(entitlementCalls,baseline+1,'first poll runs after the short wait');
});

test('purchase: result without a request ID is never a success by itself',async()=>{
 let state={plan:'free',expiresAt:0};
 const capacitor=freeBilling({
  getEntitlement:async()=>state,
  purchase:async()=>({plan:'lifetime',expiresAt:0})
 });
 const a=await browser({capacitor});
 const result=await a.app.ctx.purchase('hitoiki_lifetime_500');
 assert.equal(result.status,'verifying','unattributable result goes to confirmation, not success');
 assert.equal(a.app.ctx.paid,false);
 state={plan:'lifetime',expiresAt:0};
 await a.fire(3000);
 assert.equal(a.app.ctx.paid,true,'independent entitlement fetch proves the purchase');
 assert.equal(a.app.ctx.purchaseOutcome().status,'success');
});

test('purchase: support result without request ID or completed state is rejected',async()=>{
 const noId=freeBilling({purchase:async()=>({productId:'hitoiki_support_100',transactionId:'tx-1',state:'completed',plan:'free'})});
 const a=await browser({capacitor:noId});
 await assert.rejects(a.app.ctx.purchase('hitoiki_support_100'),/unverified/);
 const noState=freeBilling({purchase:async(productId,requestId)=>({productId:'hitoiki_support_100',transactionId:'tx-1',plan:'free',requestId})});
 const b=await browser({capacitor:noState});
 await assert.rejects(b.app.ctx.purchase('hitoiki_support_100'),/unverified/,'missing completed state is rejected');
});

test('restore: result without a request ID settles only via fetch proof',async()=>{
 let state={plan:'free',expiresAt:0};
 const capacitor=freeBilling({
  getEntitlement:async()=>state,
  restore:async()=>({plan:'lifetime',expiresAt:0})
 });
 const a=await browser({capacitor});
 const result=await a.app.ctx.restorePurchases();
 assert.equal(result.status,'verifying');
 assert.equal(a.app.ctx.paid,false,'unattributable restore result is not applied');
 state={plan:'lifetime',expiresAt:0};
 await a.fire(3000);
 assert.equal(a.app.ctx.paid,true);
 assert.equal(a.app.ctx.purchaseOutcome().kind,'restore');
 assert.equal(a.app.ctx.purchaseOutcome().status,'success');
});

test('entitlement: contradictory payloads are rejected',async()=>{
 const a=await browser({capacitor:freeBilling({getEntitlement:async()=>({lifetime:true,plan:'free'})})});
 await a.app.ctx.refreshEntitlement();await a.sync();
 assert.equal(a.app.ctx.entitlementState,'unknown','lifetime:true with plan:free is contradictory');
 assert.equal(a.app.ctx.paid,false);
 const b=await browser({capacitor:freeBilling({getEntitlement:async()=>({monthlyActive:true,plan:'free'})})});
 await b.app.ctx.refreshEntitlement();await b.sync();
 assert.equal(b.app.ctx.entitlementState,'unknown');
 const c=await browser({capacitor:freeBilling({getEntitlement:async()=>({lifetime:true,plan:'lifetime'})})});
 await c.app.ctx.refreshEntitlement();await c.sync();
 assert.equal(c.app.ctx.paid,true,'consistent payload still applies');
});

test('entitlement: stale refresh response cannot overwrite a purchase result',async()=>{
 let releaseFetch;
 const gate=new Promise(r=>{releaseFetch=r});
 let first=true;
 const capacitor=freeBilling({
  getEntitlement:async()=>{if(first){first=false;await gate;return {plan:'free',expiresAt:0}}return {plan:'lifetime',expiresAt:0}},
  purchase:async(productId,requestId)=>({plan:'lifetime',expiresAt:0,requestId})
 });
 const a=await browser({capacitor});
 const result=await a.app.ctx.purchase('hitoiki_lifetime_500');
 assert.equal(result.plan,'lifetime');
 assert.equal(a.app.ctx.paid,true);
 releaseFetch();
 await a.sync();
 assert.equal(a.app.ctx.paid,true,'older generation response is dropped');
 assert.equal(a.app.ctx.plan,'lifetime');
});

test('reset: unconfirmable deletion does not proceed to setup',async()=>{
 const prefData=new Map();let failGet=false;
 const capacitor={Plugins:{Preferences:{
  get:async({key})=>{if(failGet)throw new Error('storage unavailable');return {value:prefData.get(key)??null}},
  set:async({key,value})=>{prefData.set(key,value)},
  remove:async({key})=>{prefData.delete(key)}
 }}};
 const a=await browser({capacitor});
 a.app.ctx.smoke();await a.sync();
 assert.equal(a.app.ctx.stats.total,1);
 failGet=true;
 await a.app.ctx.reset();await a.sync();
 assert.ok(!a.app.setup,'unknown deletion state never reaches setup');
 assert.equal(a.app.ctx.stats.total,1,'in-memory data survives the unconfirmed reset');
 failGet=false;
 a.app.ctx.save();await a.sync();
 assert.ok(a.local.getItem('hitoiki.records.2'),'data is written back after the aborted reset');
});

test('app open: main screen renders while preload is pending, ad shows when the load lands inside the launch window',async()=>{
 let releasePreload;
 const gate=new Promise(r=>{releasePreload=r});
 const events=[];
 const capacitor={Plugins:{
  HitoikiBilling:{getEntitlement:async()=>({plan:'free',expiresAt:0}),getProducts:async()=>[],purchase:async()=>({plan:'free'}),restore:async()=>({plan:'free'})},
  HitoikiAds:{
   init:async()=>{},
   canRequestAds:()=>true,
   showBanner:async()=>{},
   hideBanner:async()=>{},
   showInterstitial:async()=>true,
   preloadAppOpen:async()=>{await gate;return true},
   showAppOpen:async()=>{events.push('ad');return true}
  }
 }};
 const a=await browser({capacitor,seed:local=>local.setItem('hitoiki.setupDone','1')});
 assert.ok(a.app.ctx,'main screen renders immediately, without waiting for the ad load');
 assert.equal(events.length,0,'no ad while the preload is still pending');
 releasePreload();
 await a.sync();
 assert.equal(events[0],'ad','app open shows once the load completes inside the launch window');
});

test('app open: skipped for this launch when the preload is not ready',async()=>{
 const events=[];
 const capacitor={Plugins:{
  HitoikiBilling:{getEntitlement:async()=>({plan:'free',expiresAt:0}),getProducts:async()=>[],purchase:async()=>({plan:'free'}),restore:async()=>({plan:'free'})},
  HitoikiAds:{
   init:async()=>{},
   canRequestAds:()=>true,
   showBanner:async()=>{},
   hideBanner:async()=>{},
   showInterstitial:async()=>true,
   preloadAppOpen:async()=>false,
   showAppOpen:async()=>{events.push('ad');return true}
  }
 }};
 const a=await browser({capacitor,seed:local=>local.setItem('hitoiki.setupDone','1')});
 await a.sync();
 assert.deepEqual(events,[],'no app open ad when the preload did not complete ready');
 assert.ok(a.app.ctx,'main screen still renders');
});

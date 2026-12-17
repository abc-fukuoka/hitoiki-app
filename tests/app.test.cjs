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
  showModal(){this.open=true},close(){this.open=false},querySelector(){return element()}};
}
async function browser(firstRun=false,opts={}){
 const nodes=new Map(),listeners=new Map(),docEvents=new Map(),local=storage();
 const node=k=>{if(!nodes.has(k))nodes.set(k,element());return nodes.get(k)};
 const document={querySelector:k=>k==='dialog[open]'?null:node(k),createElement:element,documentElement:{},body:element(),
  addEventListener:(k,f)=>docEvents.set(k,f),hasFocus:()=>true,hidden:false};
 const desktop={addEventListener:(k,f)=>listeners.set(k,f)};
 const app={};
 const runtime=vm.createContext({
  localStorage:local,sessionStorage:storage(),document,window:desktop,navigator:{languages:['ja-JP']},
  location:{origin:'capacitor://localhost'},sceneNames:['One'],structuredClone,URL,Intl,Blob,
  fetch:async()=>{throw new Error('offline')},clearTimeout(){},
  setTimeout:(fn,delay)=>{if(delay<500)fn();return 1},setInterval(){},
  crypto:require('node:crypto').webcrypto,TextEncoder,
  Capacitor:opts.capacitor||undefined,
  Life:{render:(_,page,ctx)=>{app.ctx=ctx;app.page=page},tick(){},share(){},screenshot:async()=>{},rewardScreenshot:async()=>{},celebrateAngel(){}},
  Settings:{onboard:(_,context)=>{app.setup=context},render:(_,ctx)=>{app.settingsCtx=ctx}}
 });
 const sync=async()=>{for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r))};
 function load(name){vm.runInContext(fs.readFileSync(path.join(__dirname,'../public',name),'utf8'),runtime)}
 load('i18n.js');load('records.js');load('store-config.js');
 if(!firstRun){
  const at=Date.now()-(opts.daysAgo||0)*86400000;
  local.setItem('hitoiki.records.2',vm.runInContext(`JSON.stringify(Records.fresh(${at},'ja'))`,runtime));
 }
 if(opts.entitlement)local.setItem('hitoiki.entitlement',JSON.stringify(opts.entitlement));
 if(opts.seed)opts.seed(local);
 load('app.js');await sync();
 return {app,node,local,sync};
}

test('production app boots offline, records smoking, undo and settings persist',async()=>{
 const a=await browser(), key='hitoiki.records.2';
 assert.equal(a.app.page,'home');
 assert.equal(a.app.ctx.paid,false,'free by default without billing');
 assert.equal(a.app.ctx.plan,'free');
 assert.equal(a.node('.adBanner').hidden,true,'no banner without native ads');
 a.app.ctx.smoke();await a.sync();
 assert.equal(a.app.ctx.stats.total,1);
 assert.equal(JSON.parse(a.local.getItem(key)).smokes.length,1);
 a.app.ctx.undo();await a.sync();
 assert.equal(a.app.ctx.stats.total,0);
 await a.app.ctx.changeSettings({lang:'en'});await a.sync();
 assert.equal(a.app.ctx.lang,'en');
 assert.equal(JSON.parse(a.local.getItem(key)).lang,'en');
});

test('backup and restore roundtrip keeps records',async()=>{
 const a=await browser();
 a.app.ctx.smoke();await a.sync();
 const payload=a.local.getItem('hitoiki.records.2');
 const crypto=require('node:crypto');
 const checksum=crypto.createHash('sha256').update(payload).digest('hex');
 const file={size:payload.length,text:async()=>JSON.stringify({format:'hitoiki-local-2',checksum,payload})};
 await new Promise(r=>setTimeout(r,1600));
 a.app.ctx.smoke();await a.sync();
 assert.equal(a.app.ctx.stats.total,2);
 await a.app.ctx.restore(file);await a.sync();
 assert.equal(a.app.ctx.stats.total,1,'restore returns to backed-up state');
});

test('restore uses the backup first-use date as-is and marks setup done',async()=>{
 const a=await browser(false,{daysAgo:30});
 const crypto=require('node:crypto');
 const backupFirst=Date.now()-5*86400000;
 const payloadObj=JSON.parse(a.local.getItem('hitoiki.records.2'));
 payloadObj.first=backupFirst;
 payloadObj.start=backupFirst;
 payloadObj.historyFirst=backupFirst;
 payloadObj.rates=[{at:backupFirst,daily:20,price:600,pack:20}];
 payloadObj.smokes=[];
 const payload=JSON.stringify(payloadObj);
 const checksum=crypto.createHash('sha256').update(payload).digest('hex');
 const file={size:payload.length,text:async()=>JSON.stringify({format:'hitoiki-local-2',checksum,payload})};
 a.local.removeItem('hitoiki.setupDone');
 await a.app.ctx.restore(file);await a.sync();
 assert.equal(a.app.ctx.s.first,backupFirst,'restored first is the backup value, not min(device, backup)');
 assert.ok(a.app.ctx.stats.best<10*86400,'no phantom streak from the device first-use date');
 assert.equal(a.local.getItem('hitoiki.setupDone'),'1','restore marks setup done');
 assert.equal(a.app.page,'home');
});

test('reset clears records and starts fresh',async()=>{
 const a=await browser();
 a.app.ctx.smoke();await a.sync();
 await a.app.ctx.reset();await a.sync();
 assert(a.app.setup,'reset returns to onboarding');
 assert.equal(a.local.getItem('hitoiki.records.2'),null,'nothing saved until setup completes again');
 const now=Date.now();
 await a.app.setup.complete({lang:'ja',currency:'JPY',start:now,rate:{daily:20,price:600,pack:20}});
 await a.sync();
 assert.equal(JSON.parse(a.local.getItem('hitoiki.records.2')).smokes.length,0);
});

test('entitlement cache gates paid features',async()=>{
 const life=await browser(false,{entitlement:{plan:'lifetime',expiresAt:0}});
 assert.equal(life.app.ctx.paid,true,'lifetime is paid');
 assert.equal(life.app.ctx.plan,'lifetime');
 const active=await browser(false,{entitlement:{plan:'monthly',expiresAt:Date.now()+86400000}});
 assert.equal(active.app.ctx.paid,true,'active monthly is paid');
 const expired=await browser(false,{entitlement:{plan:'monthly',expiresAt:Date.now()-1000}});
 assert.equal(expired.app.ctx.paid,false,'expired monthly is free');
 assert.equal(expired.app.ctx.plan,'free');
});

test('purchase and restore update entitlement through native billing',async()=>{
 let state={plan:'free',expiresAt:0};
 const capacitor={Plugins:{HitoikiBilling:{
  getEntitlement:async()=>state,
  getProducts:async()=>[{id:'hitoiki_monthly_100',priceText:'¥100'},{id:'hitoiki_lifetime_500',priceText:'¥500'}],
  purchase:async(productId,requestId)=>{state=productId.includes('lifetime')?{plan:'lifetime',expiresAt:0}:{plan:'monthly',expiresAt:Date.now()+30*86400000};return {...state,requestId}},
  restore:async(requestId)=>({...state,requestId})
 }}};
 const a=await browser(false,{capacitor});
 assert.equal(a.app.ctx.billingAvailable,true);
 const products=await a.app.ctx.getProducts();
 assert.equal(products.length,2);
 await a.app.ctx.purchase('hitoiki_lifetime_500');await a.sync();
 assert.equal(a.app.ctx.paid,true,'paid after purchase');
 assert.equal(JSON.parse(a.local.getItem('hitoiki.entitlement')).plan,'lifetime');
 const restored=await a.app.ctx.restorePurchases();
 assert.equal(restored.plan,'lifetime');
});

test('ad policy: banner from day 1, launch is App Open only, 3-minute interval guard',async()=>{
 let shown=0,appOpenShown=0,bannerShown=0;
 const capacitor={Plugins:{
  HitoikiBilling:{getEntitlement:async()=>({plan:'free',expiresAt:0}),getProducts:async()=>[],purchase:async()=>({plan:'free'}),restore:async()=>({plan:'free'})},
  HitoikiAds:{
  init:async()=>{},
  canRequestAds:()=>true,
  showBanner:async()=>{bannerShown++},
  hideBanner:async()=>{},
  showInterstitial:async()=>{shown++;return true},
  preloadAppOpen:async()=>true,
  showAppOpen:async()=>{appOpenShown++;return true},
  showPrivacyOptions:async()=>{},
  privacyOptionsRequired:async()=>false
 }}};
 const day1=await browser(false,{capacitor,daysAgo:0,seed:local=>local.setItem('hitoiki.setupDone','1')});
 assert.equal(day1.app.ctx._ad.eligible('banner'),true,'banner eligible on day 1');
 assert.equal(day1.app.ctx._ad.eligible('launch'),true,'launch ad eligible on day 1');
 assert.equal(day1.node('.adBanner').hidden,false,'banner area visible');
 for(let i=0;i<10&&appOpenShown===0;i++)await day1.sync();
 assert.equal(appOpenShown,1,'App Open ad shown on open');
 assert.equal(shown,0,'no interstitial substituted at launch');
 await day1.app.ctx._ad.maybe('launch');
 assert.equal(appOpenShown,1,'3-minute cooldown blocks immediate repeat');
 await day1.app.ctx._ad.maybe('video');
 assert.equal(shown,0,'video also blocked during cooldown');
 const paidCapacitor={Plugins:{...capacitor.Plugins,HitoikiBilling:{getEntitlement:async()=>({plan:'lifetime',expiresAt:0}),getProducts:async()=>[],purchase:async()=>({plan:'lifetime'}),restore:async()=>({plan:'lifetime'})}}};
 const paidUser=await browser(false,{capacitor:paidCapacitor,daysAgo:8,entitlement:{plan:'lifetime',expiresAt:0}});
 assert.equal(paidUser.app.ctx._ad.eligible('banner'),false,'no ads for paid users');
 assert.equal(paidUser.node('.adBanner').hidden,true);
});

test('launch ad: App Open failure starts without any ad (no interstitial fallback)',async()=>{
 let shown=0;
 const capacitor={Plugins:{
  HitoikiBilling:{getEntitlement:async()=>({plan:'free',expiresAt:0}),getProducts:async()=>[],purchase:async()=>({plan:'free'}),restore:async()=>({plan:'free'})},
  HitoikiAds:{
  init:async()=>{},
  canRequestAds:()=>true,
  showBanner:async()=>{},
  hideBanner:async()=>{},
  showInterstitial:async()=>{shown++;return true},
  showAppOpen:async()=>false,
  showPrivacyOptions:async()=>{},
  privacyOptionsRequired:async()=>false
 }}};
 const a=await browser(false,{capacitor,daysAgo:0});
 const result=await a.app.ctx._ad.maybe('launch');
 assert.equal(result,false,'launch reports no ad shown');
 assert.equal(shown,0,'interstitial never used as launch fallback');
});

test('entitlement: failed fetch never confirms free, ads stay blocked',async()=>{
 const capacitor={Plugins:{
  HitoikiBilling:{getEntitlement:async()=>{throw new Error('offline')},getProducts:async()=>[],purchase:async()=>({plan:'free'}),restore:async()=>({plan:'free'})},
  HitoikiAds:{init:async()=>{},canRequestAds:()=>true,showBanner:async()=>{},hideBanner:async()=>{},showInterstitial:async()=>true,showAppOpen:async()=>true,showPrivacyOptions:async()=>{},privacyOptionsRequired:async()=>false}
 }};
 const a=await browser(false,{capacitor,daysAgo:0});
 await a.app.ctx.refreshEntitlement();await a.sync();
 assert.equal(a.app.ctx.entitlementState,'unknown','state stays unconfirmed after failures');
 assert.equal(a.app.ctx._ad.eligible('banner'),false,'no ads while entitlement is unconfirmed');
});

test('entitlement: stale refresh result cannot overwrite a fresher one',async()=>{
 let call=0;
 const capacitor={Plugins:{HitoikiBilling:{
  getEntitlement:async()=>{call++;if(call===1){await new Promise(r=>setTimeout(r,50));return {plan:'free',expiresAt:0}}return {plan:'lifetime',expiresAt:0}},
  getProducts:async()=>[],purchase:async()=>({plan:'lifetime'}),restore:async()=>({plan:'lifetime'})
 }}};
 const a=await browser(false,{capacitor});
 const first=a.app.ctx.refreshEntitlement();
 const second=a.app.ctx.refreshEntitlement();
 await Promise.all([first,second]);await a.sync();
 assert.equal(a.app.ctx.paid,true,'fresher lifetime result wins over the slow stale free result');
});

test('reset discards a pending preferences save',async()=>{
 const prefData=new Map();let releaseSave;
 const gate=new Promise(r=>{releaseSave=r});
 const capacitor={Plugins:{Preferences:{
  get:async({key})=>({value:prefData.get(key)??null}),
  set:async({key,value})=>{await gate;prefData.set(key,value)},
  remove:async({key})=>{prefData.delete(key)}
 }}};
 const a=await browser(false,{capacitor});
 a.app.ctx.smoke();await a.sync();
 const resetting=a.app.ctx.reset();
 releaseSave();
 await resetting;await a.sync();
 assert.equal(prefData.get('hitoiki.records.2')??null,null,'pending save must not resurrect records after reset');
 assert.equal(a.local.getItem('hitoiki.records.2'),null);
 assert(a.app.setup,'reset returns to onboarding');
});

test('first-run setup saves baseline only on completion',async()=>{
 const a=await browser(true);
 assert(a.app.setup,'onboarding shown on first run');
 assert.equal(a.local.getItem('hitoiki.records.2'),null,'nothing saved before completion');
 const now=Date.now();
 await a.app.setup.complete({lang:'ja',currency:'JPY',start:now,rate:{daily:20,price:580,pack:20}});
 await a.sync();
 const saved=JSON.parse(a.local.getItem('hitoiki.records.2'));
 assert(saved,'record saved after setup');
 assert.equal(saved.rates[0].price,580);
 assert.equal(a.app.page,'home');
});

test('correcting the smoking assumptions recalculates past savings',async()=>{
 const a=await browser(false,{daysAgo:10});
 const before=a.app.ctx.stats.saved;
 assert.ok(before>0,'savings accumulate from the start date');
 await a.app.ctx.changeSettings({rate:{daily:20,price:1200,pack:20,currency:'JPY',fxFromPrev:1}});await a.sync();
 const after=a.app.ctx.stats.saved;
 assert.ok(Math.abs(after-before*2)<1,'doubling the pack price doubles past savings, got '+before+' -> '+after);
 const saved=JSON.parse(a.local.getItem('hitoiki.records.2'));
 assert.equal(saved.rates.length,1,'correction replaces the rate instead of appending');
 assert.equal(saved.rates[0].price,1200);
});

test('correction also fixes segments left by earlier edits',async()=>{
 const a=await browser(false,{daysAgo:10,seed:(local)=>{
  const s=JSON.parse(local.getItem('hitoiki.records.2'));
  s.rates.push({at:s.start+5*86400000,daily:20,price:600,pack:20,currency:'JPY',fxFromPrev:1});
  local.setItem('hitoiki.records.2',JSON.stringify(s));
 }});
 const before=a.app.ctx.stats.saved;
 await a.app.ctx.changeSettings({rate:{daily:20,price:1200,pack:20,currency:'JPY',fxFromPrev:1}});await a.sync();
 const after=a.app.ctx.stats.saved;
 assert.ok(Math.abs(after-before*2)<1,'whole history recalculated, got '+before+' -> '+after);
 assert.equal(JSON.parse(a.local.getItem('hitoiki.records.2')).rates.length,1);
});

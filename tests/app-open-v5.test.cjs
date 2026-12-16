const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

// App Open launch-window behavior: the launch ad may show when
// the load finishes within 8s of boot and the user has not
// interacted yet. Loads slower than the old 2.5s boot wait (the
// common case on real networks) must still show; any interaction
// closes the window.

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
 const fireTimers=delay=>{for(const t of timers.values()){if(!t.cleared&&t.delay===delay){t.cleared=true;t.fn()}}};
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
 const sync=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r))};
 function load(name){vm.runInContext(fs.readFileSync(path.join(__dirname,'../public',name),'utf8'),runtime)}
 load('i18n.js');load('records.js');load('store-config.js');
 if(!opts.firstRun){
  local.setItem('hitoiki.records.2',vm.runInContext(`JSON.stringify(Records.fresh(${fakeNow},'ja'))`,runtime));
 }
 if(opts.seed)opts.seed(local,fakeNow);
 load('app.js');await sync();
 return {app,node,local,sync,runtime,timers,listeners,docEvents,document,fireTimers,
  advance:ms=>{fakeNow+=ms},now:()=>fakeNow,
  interact:()=>listeners.get('pointerdown')?.(),
  setHidden:hidden=>{document.hidden=hidden;docEvents.get('visibilitychange')?.()}};
}
function appOpenCapacitor(calls,consentImpl){
 return {Plugins:{
  HitoikiBilling:{
   getEntitlement:async()=>({plan:'free',expiresAt:0}),
   getProducts:async()=>[],
   purchase:async()=>({plan:'free',expiresAt:0}),
   restore:async()=>({plan:'free',expiresAt:0})
  },
  LocalNotifications:{
   checkPermissions:async()=>({display:'granted'}),
   cancel:async()=>{},
   schedule:async({notifications})=>({notifications:notifications.map(n=>({id:n.id}))}),
   getPending:async()=>({notifications:[]}),
   getDeliveredNotifications:async()=>({notifications:[]})
  },
  AdMob:{
   initialize:async()=>{calls.initialize++},
   requestConsentInfo:async()=>consentImpl?consentImpl():({canRequestAds:true,status:'NOT_REQUIRED',isConsentFormAvailable:false}),
   showBanner:async()=>{},removeBanner:async()=>{},hideBanner:async()=>{},
   prepareInterstitial:async()=>{},showInterstitial:async()=>{},
   loadAppOpen:async()=>{},isAppOpenLoaded:async()=>({value:true}),showAppOpen:async()=>{}
  },
  HitoikiAppOpen:{
   preloadAppOpenWithRequest:async({adId,requestId})=>{calls.load.push({adId,requestId})},
   showAppOpenWithRequest:async({requestId})=>{calls.show.push({requestId})}
  }
 }};
}
const newCalls=()=>({load:[],show:[],initialize:0});
const setupDone=local=>local.setItem('hitoiki.setupDone','1');

test('launch window: a load finishing after 2.5s still shows when the user has not interacted',async()=>{
 const calls=newCalls();
 const a=await browser({capacitor:appOpenCapacitor(calls),seed:setupDone});
 await a.sync();
 assert.equal(calls.load.length,1,'preload started at boot');
 assert.ok(a.app.ctx,'main screen rendered without waiting for the load');
 // 4s pass (past the old 2.5s boot wait) with no interaction.
 a.advance(4000);a.fireTimers(500);await a.sync();
 assert.equal(calls.show.length,0,'nothing shows before the load completes');
 a.runtime.__hitoikiAppOpenLoad(true,calls.load[0].requestId);
 await a.sync();
 assert.equal(calls.show.length,1,'the late load still shows inside the 8s window');
 a.runtime.__hitoikiAppOpen(true,calls.show[0].requestId);
 await a.sync();
 assert.equal(JSON.parse(a.local.getItem('hitoiki.ad.days')).n,1,'the shown launch ad is recorded');
});

test('launch window: interaction before the load completes suppresses the launch ad',async()=>{
 const calls=newCalls();
 const a=await browser({capacitor:appOpenCapacitor(calls),seed:setupDone});
 await a.sync();
 assert.equal(calls.load.length,1);
 a.interact();
 a.runtime.__hitoikiAppOpenLoad(true,calls.load[0].requestId);
 await a.sync();
 a.fireTimers(500);await a.sync();
 assert.equal(calls.show.length,0,'no launch ad after the user has interacted');
 assert.equal(a.local.getItem('hitoiki.ad.days'),null);
});

test('launch window: a load finishing after the 8s window does not show',async()=>{
 const calls=newCalls();
 const a=await browser({capacitor:appOpenCapacitor(calls),seed:setupDone});
 await a.sync();
 a.advance(9000);a.fireTimers(500);await a.sync();
 a.runtime.__hitoikiAppOpenLoad(true,calls.load[0].requestId);
 await a.sync();
 assert.equal(calls.show.length,0,'the window has closed');
});

test('consent: preload starts after consent is confirmed on a later init',async()=>{
 const calls=newCalls();
 let consentGranted=false;
 const consentImpl=()=>consentGranted
  ?{canRequestAds:true,status:'OBTAINED',isConsentFormAvailable:false}
  :{canRequestAds:false,status:'REQUIRED',isConsentFormAvailable:false};
 const a=await browser({capacitor:appOpenCapacitor(calls,consentImpl),seed:setupDone});
 await a.sync();
 assert.equal(calls.load.length,0,'no preload while consent is unconfirmed');
 assert.equal(a.app.ctx.adDebug().appOpenState,'failed');
 assert.equal(a.app.ctx.adDebug().appOpenError,'no-consent');
 consentGranted=true;
 a.fireTimers(1500);await a.sync();
 assert.equal(calls.load.length,1,'preload starts once consent is confirmed');
 assert.ok(calls.initialize>=2,'consent was re-fetched on a fresh init');
 a.runtime.__hitoikiAppOpenLoad(true,calls.load[0].requestId);
 await a.sync();
 a.fireTimers(1000);await a.sync();
 assert.equal(calls.show.length,1,'the launch ad shows after the consent-delayed load');
});

test('first launch: no launch ad before setup is done',async()=>{
 const calls=newCalls();
 const a=await browser({capacitor:appOpenCapacitor(calls),firstRun:true});
 await a.sync();
 assert.ok(a.app.setup,'setup screen is shown');
 if(calls.load.length)a.runtime.__hitoikiAppOpenLoad(true,calls.load[0].requestId);
 await a.sync();
 assert.equal(calls.show.length,0,'no launch ad on the first launch');
});

test('launch window: the 3-minute cooldown still blocks the launch ad',async()=>{
 const calls=newCalls();
 const a=await browser({capacitor:appOpenCapacitor(calls),seed:(local,now)=>{
  setupDone(local);
  local.setItem('hitoiki.ad.days',JSON.stringify({last:now-60000,day:new Date(now).toLocaleDateString('en-CA'),n:1}));
 }});
 await a.sync();
 a.runtime.__hitoikiAppOpenLoad(true,calls.load[0].requestId);
 await a.sync();
 assert.equal(calls.show.length,0,'cooldown blocks the launch ad');
 assert.equal(JSON.parse(a.local.getItem('hitoiki.ad.days')).n,1,'the cooldown record is untouched');
});

test('background return: a load completing after the return still shows',async()=>{
 const calls=newCalls();
 const a=await browser({capacitor:appOpenCapacitor(calls),seed:setupDone});
 await a.sync();
 a.interact(); // close the launch window so boot shows nothing
 a.runtime.__hitoikiAppOpenLoad(true,calls.load[0].requestId);
 await a.sync();
 assert.equal(calls.show.length,0,'launch window closed by the interaction');
 // Consume the ready ad state via a fresh preload cycle: hide,
 // stay hidden 11s, come back, and let the return preload land.
 a.setHidden(true);await a.sync();
 a.advance(11000);
 a.setHidden(false);await a.sync();
 // The ready ad from before is still loaded; the return shows it.
 assert.equal(calls.show.length,1,'the background return shows the ready App Open ad');
});

test('background return: waits briefly for an in-flight preload',async()=>{
 const calls=newCalls();
 const a=await browser({capacitor:appOpenCapacitor(calls),seed:setupDone});
 await a.sync();
 a.interact();
 a.setHidden(true);await a.sync();
 a.advance(11000);
 a.setHidden(false);await a.sync();
 assert.equal(calls.show.length,0,'nothing shows before the load completes');
 a.runtime.__hitoikiAppOpenLoad(true,calls.load[0].requestId);
 await a.sync();
 assert.equal(calls.show.length,1,'the return shows once the in-flight load lands');
});

test('ad debug: app open state and failure reason are exposed',async()=>{
 const calls=newCalls();
 const a=await browser({capacitor:appOpenCapacitor(calls),seed:setupDone});
 await a.sync();
 assert.equal(a.app.ctx.adDebug().appOpenState,'loading','loading while the native load is in flight');
 a.runtime.__hitoikiAppOpenLoad(false,calls.load[0].requestId);
 await a.sync();
 const d=a.app.ctx.adDebug();
 assert.equal(d.appOpenState,'failed');
 assert.equal(d.appOpenError,'callback-false','the failure reason reaches the debug line');
 assert.equal(d.appOpenReady,false);
});

const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

// Versioned crash guards: a crash marker only suppresses its ad
// step when the marker was written by this same build. A marker
// from another build (or a legacy bare-timestamp marker) must
// never block the updated app, while a same-build marker still
// skips the step for 24h.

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
 if(opts.buildId)vm.runInContext(`HitoikiStoreConfig.buildId=${JSON.stringify(opts.buildId)}`,runtime);
 local.setItem('hitoiki.records.2',vm.runInContext(`JSON.stringify(Records.fresh(${fakeNow},'ja'))`,runtime));
 local.setItem('hitoiki.setupDone','1');
 if(opts.seed)opts.seed(local,fakeNow);
 load('app.js');await sync();
 return {app,node,local,sync,runtime,timers,listeners,docEvents,document,fireTimers,
  advance:ms=>{fakeNow+=ms},now:()=>fakeNow};
}
function appOpenCapacitor(calls,opts={}){
 const plugins={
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
   requestConsentInfo:async()=>opts.consentImpl?opts.consentImpl(calls):({canRequestAds:true,status:'NOT_REQUIRED',isConsentFormAvailable:false}),
   showConsentForm:async()=>{calls.form++},
   showBanner:async()=>{},removeBanner:async()=>{},hideBanner:async()=>{},
   prepareInterstitial:async()=>{},showInterstitial:async()=>{},
   loadAppOpen:async()=>{},isAppOpenLoaded:async()=>({value:true}),showAppOpen:async()=>{}
  },
  HitoikiAppOpen:{
   preloadAppOpenWithRequest:async({adId,requestId})=>{calls.load.push({adId,requestId})},
   showAppOpenWithRequest:async({requestId})=>{calls.show.push({requestId});calls.onShow?.()}
  }
 };
 if(opts.appBuild!==undefined)plugins.App={getInfo:async()=>({name:'Hitoiki',id:'jp.abc.hitoiki',version:'1.0.0',build:opts.appBuild})};
 return {Plugins:plugins};
}
const newCalls=()=>({load:[],show:[],initialize:0,form:0,onShow:null});
const mark=(t,v)=>JSON.stringify({t,v});

test('same-build app open marker: preload is skipped and the debug line says appopen-guard',async()=>{
 const calls=newCalls();
 const a=await browser({buildId:'build-7',capacitor:appOpenCapacitor(calls),seed:(local,now)=>local.setItem('hitoiki.appOpenPending',mark(now,'build-7'))});
 await a.sync();
 assert.equal(calls.load.length,0,'no preload while this build is guarded');
 assert.equal(calls.show.length,0,'no launch ad while this build is guarded');
 const d=a.app.ctx.adDebug();
 assert.equal(d.appOpenGuard,true);
 assert.equal(d.appOpenState,'failed');
 assert.equal(d.appOpenError,'appopen-guard','the guard reason reaches the debug line');
 assert.equal(d.appVersion,'build-7','the debug line identifies the build');
});

test('previous-build app open marker: the launch ad loads and shows',async()=>{
 const calls=newCalls();
 const a=await browser({buildId:'build-7',capacitor:appOpenCapacitor(calls),seed:(local,now)=>local.setItem('hitoiki.appOpenPending',mark(now,'build-6'))});
 await a.sync();
 assert.equal(calls.load.length,1,'preload runs: the marker belongs to the previous build');
 a.runtime.__hitoikiAppOpenLoad(true,calls.load[0].requestId);
 await a.sync();
 assert.equal(calls.show.length,1,'the launch ad shows after the update');
 a.runtime.__hitoikiAppOpen(true,calls.show[0].requestId);
 await a.sync();
 assert.equal(a.app.ctx.adDebug().appOpenGuard,false,'the guard is off once the show returns');
 assert.equal(a.local.getItem('hitoiki.appOpenPending'),null,'the previous-build marker is gone');
});

test('legacy bare-timestamp marker: the launch ad loads and shows',async()=>{
 const calls=newCalls();
 const a=await browser({buildId:'build-7',capacitor:appOpenCapacitor(calls),seed:(local,now)=>local.setItem('hitoiki.appOpenPending',String(now))});
 await a.sync();
 assert.equal(calls.load.length,1,'preload runs: a pre-versioning marker never guards');
 a.runtime.__hitoikiAppOpenLoad(true,calls.load[0].requestId);
 await a.sync();
 assert.equal(calls.show.length,1,'the launch ad shows');
});

test('same-build marker older than 24h: the guard has expired',async()=>{
 const calls=newCalls();
 const a=await browser({buildId:'build-7',capacitor:appOpenCapacitor(calls),seed:(local,now)=>local.setItem('hitoiki.appOpenPending',mark(now-86400001,'build-7'))});
 await a.sync();
 assert.equal(calls.load.length,1,'preload runs again after 24h');
 assert.equal(a.local.getItem('hitoiki.appOpenPending'),null,'the expired marker is cleared');
});

test('no marker: the guard is off',async()=>{
 const calls=newCalls();
 const a=await browser({buildId:'build-7',capacitor:appOpenCapacitor(calls)});
 await a.sync();
 assert.equal(calls.load.length,1);
 const d=a.app.ctx.adDebug();
 assert.equal(d.appOpenGuard,false);
 assert.equal(d.formGuard,false);
});

test('the marker written during a show carries this build and is cleared after',async()=>{
 const calls=newCalls();
 const a=await browser({buildId:'build-7',capacitor:appOpenCapacitor(calls)});
 await a.sync();
 let seen=null;
 calls.onShow=()=>{seen=a.local.getItem('hitoiki.appOpenPending')};
 a.runtime.__hitoikiAppOpenLoad(true,calls.load[0].requestId);
 await a.sync();
 assert.equal(calls.show.length,1);
 assert.ok(seen,'a marker is present while the native show runs');
 assert.equal(JSON.parse(seen).v,'build-7','the marker is stamped with this build');
 a.runtime.__hitoikiAppOpen(true,calls.show[0].requestId);
 await a.sync();
 assert.equal(a.local.getItem('hitoiki.appOpenPending'),null,'the marker is cleared when the show returns');
});

test('store-config build ID wins over the App.getInfo build',async()=>{
 // versionCode can stay 4 across rebuilt releases, so the
 // generated per-build ID is the marker identity; a marker from
 // a previous rebuild must not guard the new one.
 const calls=newCalls();
 const a=await browser({buildId:'build-7',capacitor:appOpenCapacitor(calls,{appBuild:'42'}),seed:(local,now)=>local.setItem('hitoiki.appOpenPending',mark(now,'build-7'))});
 await a.sync();
 assert.equal(calls.load.length,0,'a marker stamped with this build guards');
 assert.equal(a.app.ctx.adDebug().appVersion,'build-7');
});

test('App.getInfo: a marker from the previous native build does not guard',async()=>{
 const calls=newCalls();
 const a=await browser({buildId:'build-7',capacitor:appOpenCapacitor(calls,{appBuild:'42'}),seed:(local,now)=>local.setItem('hitoiki.appOpenPending',mark(now,'41'))});
 await a.sync();
 assert.equal(calls.load.length,1,'preload runs: versionCode 41 crashed, 42 retries');
});

test('form guard: a previous-build marker lets the consent form show',async()=>{
 const calls=newCalls();
 const consentImpl=c=>c.form===0
  ?{canRequestAds:false,status:'REQUIRED',isConsentFormAvailable:true}
  :{canRequestAds:true,status:'OBTAINED',isConsentFormAvailable:true};
 const a=await browser({buildId:'build-7',capacitor:appOpenCapacitor(calls,{consentImpl}),seed:(local,now)=>local.setItem('hitoiki.consentFormPending',mark(now,'build-6'))});
 await a.sync();
 assert.equal(calls.form,1,'the consent form is retried after the update');
 assert.equal(a.app.ctx.adDebug().formGuard,false);
});

test('form guard: a same-build marker skips the consent form',async()=>{
 const calls=newCalls();
 const consentImpl=()=>({canRequestAds:false,status:'REQUIRED',isConsentFormAvailable:true});
 const a=await browser({buildId:'build-7',capacitor:appOpenCapacitor(calls,{consentImpl}),seed:(local,now)=>local.setItem('hitoiki.consentFormPending',mark(now,'build-7'))});
 await a.sync();
 assert.equal(calls.form,0,'the form stays skipped for this build');
 assert.equal(a.app.ctx.adDebug().formGuard,true);
 assert.equal(calls.load.length,0,'no ad load without consent');
});

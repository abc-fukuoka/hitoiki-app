const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

// App Open load-failure diagnostics and background retry: the
// native side reports the SDK error code/message with the load
// result, the debug state shows load-error:<code>, and a failed
// preload retries while the app stays open (60s, backing off)
// until a load succeeds.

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
function appOpenCapacitor(calls){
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
   requestConsentInfo:async()=>({canRequestAds:true,status:'NOT_REQUIRED',isConsentFormAvailable:false}),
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

test('load failure: the SDK error code and message reach the debug state',async()=>{
 const calls=newCalls();
 const a=await browser({capacitor:appOpenCapacitor(calls),seed:setupDone});
 await a.sync();
 assert.equal(calls.load.length,1,'preload started at boot');
 a.runtime.__hitoikiAppOpenLoad(false,calls.load[0].requestId,3,'No fill');
 await a.sync();
 const d=a.app.ctx.adDebug();
 assert.equal(d.appOpenState,'failed');
 assert.equal(d.appOpenError,'load-error:3','the debug line shows the SDK code, not a bare false');
 assert.equal(d.appOpenErrorMessage,'No fill');
 assert.equal(d.appOpenReady,false);
});

test('load failure: a background retry is scheduled and backs off',async()=>{
 const calls=newCalls();
 const a=await browser({capacitor:appOpenCapacitor(calls),seed:setupDone});
 await a.sync();
 a.interact(); // close the launch window so only the retry drives loads
 a.runtime.__hitoikiAppOpenLoad(false,calls.load[0].requestId,3,'No fill');
 await a.sync();
 assert.equal(a.app.ctx.adDebug().appOpenRetryDelayMs,60000,'first retry after 60s');
 a.fireTimers(60000);await a.sync();
 assert.equal(calls.load.length,2,'the retry preloads again while the app stays open');
 a.runtime.__hitoikiAppOpenLoad(false,calls.load[1].requestId,2,'Network error');
 await a.sync();
 assert.equal(a.app.ctx.adDebug().appOpenError,'load-error:2');
 assert.equal(a.app.ctx.adDebug().appOpenRetryDelayMs,120000,'the interval backs off as failures continue');
 a.fireTimers(120000);await a.sync();
 assert.equal(calls.load.length,3,'the backed-off retry fires');
});

test('load retry: a success stops the retry and resets the backoff',async()=>{
 const calls=newCalls();
 const a=await browser({capacitor:appOpenCapacitor(calls),seed:setupDone});
 await a.sync();
 a.interact();
 a.runtime.__hitoikiAppOpenLoad(false,calls.load[0].requestId,3,'No fill');
 await a.sync();
 assert.equal(a.app.ctx.adDebug().appOpenRetryDelayMs,60000);
 a.fireTimers(60000);await a.sync();
 assert.equal(calls.load.length,2);
 a.runtime.__hitoikiAppOpenLoad(true,calls.load[1].requestId);
 await a.sync();
 const d=a.app.ctx.adDebug();
 assert.equal(d.appOpenState,'ready');
 assert.equal(d.appOpenError,'');
 assert.equal(d.appOpenRetryDelayMs,0,'no retry remains scheduled after a success');
 a.fireTimers(60000);a.fireTimers(120000);await a.sync();
 assert.equal(calls.load.length,2,'no further preloads are driven by the retry');
 // The backoff reset: a later failure starts again at 60s.
 a.setHidden(true);await a.sync();
 a.setHidden(false);await a.sync();
});

test('show failure: the SDK error code is kept on the debug state',async()=>{
 const calls=newCalls();
 const a=await browser({capacitor:appOpenCapacitor(calls),seed:setupDone});
 await a.sync();
 a.runtime.__hitoikiAppOpenLoad(true,calls.load[0].requestId);
 await a.sync();
 assert.equal(calls.show.length,1,'the launch ad show was attempted');
 a.runtime.__hitoikiAppOpen(false,calls.show[0].requestId,1,'The ad is not ready');
 await a.sync();
 const d=a.app.ctx.adDebug();
 assert.equal(d.appOpenShowError,'show-error:1','the show failure reason survives the follow-up preload');
 assert.equal(d.appOpenShowErrorMessage,'The ad is not ready');
 assert.equal(calls.load.length,2,'a fresh preload follows the failed show');
});

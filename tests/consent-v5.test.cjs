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
async function browserWithAdMob(admob,preset={}){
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
  Capacitor:{Plugins:{AdMob:admob,Purchases:{
   async configure(){},
   async getCustomerInfo(){return {customerInfo:{entitlements:{active:{}},activeSubscriptions:[],allExpirationDates:{}}}},
   async getProducts(){return {products:[]}},
  }},getPlatform:()=>'android'},
  Life:{render:(_,page,ctx)=>{app.ctx=ctx;app.page=page},tick(){},share(){},screenshot:async()=>{},rewardScreenshot:async()=>{},celebrateAngel(){}},
  Settings:{onboard:(_,context)=>{app.setup=context},render:(_,ctx)=>{app.settingsCtx=ctx}}
 });
 const sync=async()=>{for(let i=0;i<16;i++)await new Promise(r=>setImmediate(r))};
 function load(name){vm.runInContext(fs.readFileSync(path.join(__dirname,'../public',name),'utf8'),runtime)}
 load('i18n.js');load('records.js');load('store-config.js');
 vm.runInContext(`HitoikiStoreConfig.revenueCatApiKey.android='test-key';HitoikiStoreConfig.buildId='test-build-1'`,runtime);
 local.setItem('hitoiki.records.2',vm.runInContext(`JSON.stringify(Records.fresh(${Date.now()},'ja'))`,runtime));
 for(const [k,v] of Object.entries(preset))local.setItem(k,v);
 load('app.js');await sync();
 return {app,node,local,sync};
}
function fakeAdMob(consentImpl){
 const calls={initialize:0,requestConsentInfo:0,showConsentForm:0,showBanner:0,prepareInterstitial:0,showInterstitial:0};
 const admob={
  async initialize(){calls.initialize++},
  async requestConsentInfo(){calls.requestConsentInfo++;return consentImpl(calls.requestConsentInfo)},
  async showConsentForm(){calls.showConsentForm++},
  async showBanner(){calls.showBanner++},
  async removeBanner(){},
  async hideBanner(){},
  async prepareInterstitial(){calls.prepareInterstitial++},
  async showInterstitial(){calls.showInterstitial++},
  async loadAppOpen(){calls.loadAppOpen=(calls.loadAppOpen||0)+1},
  async isAppOpenLoaded(){return {value:true}},
  async showAppOpen(){calls.showAppOpen=(calls.showAppOpen||0)+1},
  async showPrivacyOptionsForm(){},
 };
 return {admob,calls};
}

test('consent NOT_REQUIRED allows the banner',async()=>{
 const {admob,calls}=fakeAdMob(()=>({status:'NOT_REQUIRED',isConsentFormAvailable:false,canRequestAds:true}));
 const a=await browserWithAdMob(admob);
 assert.equal(a.app.page,'home');
 assert.equal(calls.showBanner,1,'banner requested when consent is not required');
});

test('a transient consent info failure is retried and then allows ads',async()=>{
 const {admob,calls}=fakeAdMob(n=>{if(n===1)throw new Error('ump network');return {status:'NOT_REQUIRED',isConsentFormAvailable:false}});
 const a=await browserWithAdMob(admob);
 assert.equal(a.app.page,'home');
 assert.ok(calls.requestConsentInfo>=2,'consent info retried after failure');
 assert.equal(calls.showBanner,1,'banner requested after retry succeeds');
});

test('UNKNOWN consent status is re-requested once',async()=>{
 const {admob,calls}=fakeAdMob(n=>n===1?{status:'UNKNOWN',isConsentFormAvailable:false}:{status:'NOT_REQUIRED',isConsentFormAvailable:false});
 await browserWithAdMob(admob);
 assert.equal(calls.showBanner,1,'banner requested after UNKNOWN resolves');
});

test('REQUIRED shows the form and OBTAINED allows ads',async()=>{
 const {admob,calls}=fakeAdMob(n=>n===1?{status:'REQUIRED',isConsentFormAvailable:true,canRequestAds:false}:{status:'OBTAINED',isConsentFormAvailable:true,canRequestAds:true});
 await browserWithAdMob(admob);
 assert.equal(calls.showConsentForm,1,'consent form shown');
 assert.equal(calls.showBanner,1,'banner requested after consent obtained');
});

test('consent still REQUIRED after the form keeps ads blocked',async()=>{
 const {admob,calls}=fakeAdMob(()=>({status:'REQUIRED',isConsentFormAvailable:true,canRequestAds:false}));
 const a=await browserWithAdMob(admob);
 assert.equal(a.app.page,'home');
 assert.equal(calls.showConsentForm,1,'consent form shown');
 assert.equal(calls.showBanner,0,'no banner without consent');
 assert.equal(calls.prepareInterstitial,0,'no interstitial without consent');
});

test('persistent consent info failure keeps ads blocked but the app boots',async()=>{
 const {admob,calls}=fakeAdMob(()=>{throw new Error('ump unavailable')});
 const a=await browserWithAdMob(admob);
 assert.equal(a.app.page,'home');
 assert.equal(calls.showBanner,0,'no banner when consent cannot be confirmed');
});

test('consent form crash guard skips the form after a crashed attempt',async()=>{
 const {admob,calls}=fakeAdMob(()=>({status:'REQUIRED',isConsentFormAvailable:true,canRequestAds:false}));
 const a=await browserWithAdMob(admob,{'hitoiki.consentFormPending':JSON.stringify({t:Date.now(),v:'test-build-1'})});
 assert.equal(a.app.page,'home','app still opens');
 assert.equal(calls.showConsentForm,0,'form not shown again while the guard is active');
 assert.equal(calls.showBanner,0,'ads stay blocked without consent');
});

test('app open crash guard skips the launch ad after a crashed attempt',async()=>{
 const {admob,calls}=fakeAdMob(()=>({status:'NOT_REQUIRED',isConsentFormAvailable:false,canRequestAds:true}));
 const a=await browserWithAdMob(admob,{'hitoiki.setupDone':'1','hitoiki.appOpenPending':JSON.stringify({t:Date.now(),v:'test-build-1'})});
 assert.equal(a.app.page,'home','app still opens');
 assert.equal(calls.showAppOpen||0,0,'launch ad skipped while the guard is active');
 assert.equal(calls.showBanner,1,'banner still works');
});

test('a legacy crash marker without a version does not guard this build',async()=>{
 const {admob,calls}=fakeAdMob(n=>n===1?{status:'REQUIRED',isConsentFormAvailable:true,canRequestAds:false}:{status:'OBTAINED',isConsentFormAvailable:true,canRequestAds:true});
 const a=await browserWithAdMob(admob,{'hitoiki.setupDone':'1','hitoiki.consentFormPending':String(Date.now()),'hitoiki.appOpenPending':String(Date.now())});
 assert.equal(a.app.page,'home','app still opens');
 assert.equal(calls.showConsentForm,1,'the form is retried: the old marker belongs to another build');
 assert.equal(calls.showAppOpen||0,1,'the launch ad is retried: the old marker belongs to another build');
 assert.equal(a.local.getItem('hitoiki.consentFormPending'),null,'the stale form marker is cleared');
 assert.equal(a.local.getItem('hitoiki.appOpenPending'),null,'the stale app open marker is cleared');
});

test('a crash marker from another build does not guard this build',async()=>{
 const {admob,calls}=fakeAdMob(()=>({status:'NOT_REQUIRED',isConsentFormAvailable:false,canRequestAds:true}));
 const a=await browserWithAdMob(admob,{'hitoiki.setupDone':'1','hitoiki.appOpenPending':JSON.stringify({t:Date.now(),v:'test-build-0'})});
 assert.equal(calls.showAppOpen||0,1,'launch ad shown: the marker is from the previous build');
 assert.equal(a.local.getItem('hitoiki.appOpenPending'),null,'the other-build marker is cleared');
});

test('launch ad shows for a returning user without a crash guard',async()=>{
 const {admob,calls}=fakeAdMob(()=>({status:'NOT_REQUIRED',isConsentFormAvailable:false,canRequestAds:true}));
 await browserWithAdMob(admob,{'hitoiki.setupDone':'1'});
 assert.equal(calls.showAppOpen||0,1,'launch ad shown once');
});

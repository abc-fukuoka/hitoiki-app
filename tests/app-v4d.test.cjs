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
 const app={};
 const runtime=vm.createContext({
  localStorage:local,sessionStorage:storage(),document,window:desktop,navigator:{languages:['ja-JP']},
  location:{origin:'capacitor://localhost'},sceneNames:['One'],structuredClone,URL,Intl,Blob,
  fetch:async()=>{throw new Error('offline')},clearTimeout(){},
  setTimeout:opts.setTimeout||((fn,delay)=>{if(delay<500)fn();return 1}),setInterval(){},
  crypto:opts.crypto||require('node:crypto').webcrypto,TextEncoder,
  Capacitor:opts.capacitor||undefined,
  Life:{render:(_,page,ctx)=>{app.ctx=ctx;app.page=page},tick(){},share(){},screenshot:async()=>{},rewardScreenshot:async()=>{},celebrateAngel(){}},
  Settings:{onboard:(_,context)=>{app.setup=context},render:(_,ctx)=>{app.settingsCtx=ctx}}
 });
 const sync=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r))};
 function load(name){vm.runInContext(fs.readFileSync(path.join(__dirname,'../public',name),'utf8'),runtime)}
 load('i18n.js');load('records.js');load('store-config.js');
 const at=Date.now()-(opts.daysAgo||0)*86400000;
 local.setItem('hitoiki.records.2',vm.runInContext(`JSON.stringify(Records.fresh(${at},'ja'))`,runtime));
 load('app.js');await sync();
 return {app,node,local,sync,runtime};
}
const freeBilling=(over={})=>({Plugins:{HitoikiBilling:{
 getEntitlement:async()=>({plan:'free',expiresAt:0}),
 getProducts:async()=>[{id:'hitoiki_monthly_100',priceText:'¥100'},{id:'hitoiki_lifetime_500',priceText:'¥600'},{id:'hitoiki_support_100',priceText:'¥100'}],
 purchase:async()=>({plan:'free',expiresAt:0}),
 restore:async()=>({plan:'free',expiresAt:0}),
 ...over
}}});

test('entitlement: empty-object response is rejected, state stays unknown',async()=>{
 const capacitor=freeBilling({getEntitlement:async()=>({})});
 const a=await browser({capacitor});
 await a.app.ctx.refreshEntitlement();await a.sync();
 assert.equal(a.app.ctx.entitlementState,'unknown','empty entitlement never confirms free');
 assert.equal(a.app.ctx.paid,false);
 assert.equal(a.local.getItem('hitoiki.entitlement'),null,'invalid entitlement is not persisted');
});

test('entitlement: malformed field types are rejected',async()=>{
 const capacitor=freeBilling({getEntitlement:async()=>({lifetime:'yes',monthlyActive:1})});
 const a=await browser({capacitor});
 await a.app.ctx.refreshEntitlement();await a.sync();
 assert.equal(a.app.ctx.entitlementState,'unknown');
});

test('support purchase: timeout with unverified late result is not a success',async()=>{
 let releaseRaw;
 const rawPromise=new Promise(r=>{releaseRaw=r});
 const capacitor=freeBilling({purchase:()=>rawPromise});
 const a=await browser({capacitor,setTimeout:(fn,delay)=>{if(delay<500||delay===120000)fn();return 1}});
 const attempt=await a.app.ctx.purchase('hitoiki_support_100');
 assert.equal(attempt.status,'verifying','timeout returns a verifying result, not an exception');
 assert.equal(a.app.ctx.purchaseVerifying(),true,'verifying state is held after timeout');
 assert.equal(a.app.ctx.purchaseOutcome(),null,'no outcome before determination');
 // Late result without a transaction ID / product proof: failure.
 releaseRaw({plan:'free',expiresAt:0});
 await a.sync();
 assert.equal(a.app.ctx.purchaseVerifying(),false);
 const outcome=a.app.ctx.purchaseOutcome();
 assert.equal(outcome.status,'failed','unverified support result is never a success');
 assert.equal(a.app.ctx.paid,false);
});

test('support purchase: timeout with verified late transaction succeeds',async()=>{
 let releaseRaw,seenRequestId;
 const rawPromise=new Promise(r=>{releaseRaw=r});
 const capacitor=freeBilling({purchase:(productId,requestId)=>{seenRequestId=requestId;return rawPromise}});
 const a=await browser({capacitor,setTimeout:(fn,delay)=>{if(delay<500||delay===120000)fn();return 1}});
 const attempt=await a.app.ctx.purchase('hitoiki_support_100');
 assert.equal(attempt.status,'verifying');
 releaseRaw({productId:'hitoiki_support_100',transactionId:'tx-42',state:'completed',plan:'free',requestId:seenRequestId});
 await a.sync();
 assert.equal(a.app.ctx.purchaseVerifying(),false);
 const outcome=a.app.ctx.purchaseOutcome();
 assert.equal(outcome.status,'success');
 assert.equal(outcome.transactionId,'tx-42');
});

test('support purchase: immediate result without transaction proof is unverified',async()=>{
 const capacitor=freeBilling({purchase:async()=>({plan:'free',expiresAt:0})});
 const a=await browser({capacitor});
 await assert.rejects(a.app.ctx.purchase('hitoiki_support_100'),/unverified/);
 assert.equal(a.app.ctx.purchaseOutcome(),null,'no success outcome recorded');
});

test('purchase confirmation: a successful fetch alone does not end verifying',async()=>{
 let entitlement={plan:'free',expiresAt:0};
 const capacitor=freeBilling({
  getEntitlement:async()=>entitlement,
  purchase:async()=>{throw new Error('timeout')}
 });
 const a=await browser({capacitor});
 const attempt=await a.app.ctx.purchase('hitoiki_lifetime_500');
 assert.equal(attempt.status,'verifying');
 assert.equal(a.app.ctx.purchaseVerifying(),true);
 await assert.rejects(a.app.ctx.purchase('hitoiki_monthly_100'),/busy/,'new purchases are refused while verifying');
 entitlement={plan:'lifetime',expiresAt:0};
 await a.app.ctx.refreshEntitlement();await a.sync();
 assert.equal(a.app.ctx.paid,true,'fetch updated the entitlement');
 assert.equal(a.app.ctx.purchaseVerifying(),true,'verifying ends only on determination, not on fetch success');
});

test('reset: saves and record updates stop from the moment reset starts',async()=>{
 const prefData=new Map();let releaseRemove;
 const gate=new Promise(r=>{releaseRemove=r});
 const capacitor={Plugins:{Preferences:{
  get:async({key})=>({value:prefData.get(key)??null}),
  set:async({key,value})=>{prefData.set(key,value)},
  remove:async({key})=>{await gate;prefData.delete(key)}
 }}};
 const a=await browser({capacitor});
 a.app.ctx.smoke();await a.sync();
 assert.ok(a.local.getItem('hitoiki.records.2'));
 const resetting=a.app.ctx.reset();
 await a.sync();
 // Reset is in flight (Preferences removal gated): writes must stop.
 a.app.ctx.save();
 a.app.ctx.smoke();
 await a.sync();
 assert.equal(a.local.getItem('hitoiki.records.2'),null,'no save resurrects records during reset');
 releaseRemove();
 await resetting;await a.sync();
 assert.ok(a.app.setup,'reset completes to onboarding after verified deletion');
 assert.equal(prefData.get('hitoiki.records.2')??null,null);
});

test('restore: success only after the Preferences write is confirmed',async()=>{
 const prefData=new Map();let releaseSet;
 const gate=new Promise(r=>{releaseSet=r});
 const capacitor={Plugins:{Preferences:{
  get:async({key})=>({value:prefData.get(key)??null}),
  set:async({key,value})=>{await gate;prefData.set(key,value)},
  remove:async({key})=>{prefData.delete(key)}
 }}};
 const a=await browser({capacitor});
 a.app.ctx.smoke();await a.sync();
 const payload=a.local.getItem('hitoiki.records.2');
 const crypto=require('node:crypto');
 const checksum=crypto.createHash('sha256').update(payload).digest('hex');
 const file={size:payload.length,text:async()=>JSON.stringify({format:'hitoiki-local-2',checksum,payload})};
 await new Promise(r=>setTimeout(r,1600));
 a.app.ctx.smoke();await a.sync();
 assert.equal(a.app.ctx.stats.total,2);
 let settled=false;
 const restoring=a.app.ctx.restore(file).then(()=>{settled=true});
 await a.sync();
 assert.equal(settled,false,'restore is not done while the Preferences write is unconfirmed');
 releaseSet();
 await restoring;await a.sync();
 assert.equal(settled,true);
 assert.equal(a.app.ctx.stats.total,1);
 assert.equal(prefData.get('hitoiki.records.2'),a.local.getItem('hitoiki.records.2'),'Preferences holds the restored data');
});

test('restore: Preferences failure rolls back to the previous data',async()=>{
 const prefData=new Map();
 let failPersist=false;
 const capacitor={Plugins:{Preferences:{
  get:async({key})=>({value:prefData.get(key)??null}),
  set:async({key,value})=>{if(failPersist&&key==='hitoiki.records.2')throw new Error('disk full');prefData.set(key,value)},
  remove:async({key})=>{prefData.delete(key)}
 }}};
 const a=await browser({capacitor});
 a.app.ctx.smoke();await a.sync();
 assert.equal(a.app.ctx.stats.total,1);
 // Backup with zero smokes; persisting it to Preferences will fail.
 const emptyObj=JSON.parse(a.local.getItem('hitoiki.records.2'));
 emptyObj.smokes=[];
 const payload=JSON.stringify(emptyObj);
 const crypto=require('node:crypto');
 const checksum=crypto.createHash('sha256').update(payload).digest('hex');
 const file={size:payload.length,text:async()=>JSON.stringify({format:'hitoiki-local-2',checksum,payload})};
 failPersist=true;
 await assert.rejects(a.app.ctx.restore(file));
 await a.sync();
 assert.equal(a.app.ctx.stats.total,1,'previous data is restored after the failed persist');
});

test('backup checksum works without crypto.subtle (pure-JS SHA-256 fallback)',async()=>{
 const a=await browser({crypto:{}});
 a.app.ctx.smoke();await a.sync();
 const payload=a.local.getItem('hitoiki.records.2');
 const crypto=require('node:crypto');
 const checksum=crypto.createHash('sha256').update(payload).digest('hex');
 const file={size:payload.length,text:async()=>JSON.stringify({format:'hitoiki-local-2',checksum,payload})};
 await new Promise(r=>setTimeout(r,1600));
 a.app.ctx.smoke();await a.sync();
 assert.equal(a.app.ctx.stats.total,2);
 await a.app.ctx.restore(file);await a.sync();
 assert.equal(a.app.ctx.stats.total,1,'fallback checksum matches the native digest');
});

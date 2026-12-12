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
async function browser(firstRun=false){
 const nodes=new Map(),listeners=new Map(),docEvents=new Map(),local=storage();
 const node=k=>{if(!nodes.has(k))nodes.set(k,element());return nodes.get(k)};
 const document={querySelector:node,createElement:element,documentElement:{},body:element(),
  addEventListener:(k,f)=>docEvents.set(k,f),hasFocus:()=>true,hidden:false};
 const desktop={addEventListener:(k,f)=>listeners.set(k,f)};
 const app={};
 const runtime=vm.createContext({
  localStorage:local,sessionStorage:storage(),document,window:desktop,navigator:{languages:['ja-JP']},
  location:{origin:'capacitor://localhost'},sceneNames:['One'],structuredClone,URL,Intl,Blob,
  fetch:async()=>{throw new Error('offline')},clearTimeout(){},
  setTimeout:(fn,delay)=>{if(delay<500)fn();return 1},setInterval(){},
  crypto:require('node:crypto').webcrypto,TextEncoder,
  Life:{render:(_,page,ctx)=>{app.ctx=ctx;app.page=page},tick(){},share(){},screenshot:async()=>{},rewardScreenshot:async()=>{},celebrateAngel(){}},
  Settings:{onboard:(_,context)=>{app.setup=context},render:(_,ctx)=>{app.settingsCtx=ctx}}
 });
 const sync=async()=>{for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r))};
 function load(name){vm.runInContext(fs.readFileSync(path.join(__dirname,'../public',name),'utf8'),runtime)}
 load('i18n.js');load('records.js');
 if(!firstRun)local.setItem('hitoiki.records.2',vm.runInContext("JSON.stringify(Records.fresh(Date.now(),'ja'))",runtime));
 load('app.js');await sync();
 return {app,node,local,sync};
}

test('production app boots offline, records smoking, undo and settings persist',async()=>{
 const a=await browser(), key='hitoiki.records.2';
 assert.equal(a.app.page,'home');
 assert.equal(a.app.ctx.paid,true,'scenery unlocked in free v1');
 assert.equal(a.node('.adBanner').hidden,true,'no ads in v1');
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

test('reset clears records and starts fresh',async()=>{
 const a=await browser();
 a.app.ctx.smoke();await a.sync();
 await a.app.ctx.reset();await a.sync();
 assert(a.app.setup,'reset returns to onboarding');
 assert.equal(JSON.parse(a.local.getItem('hitoiki.records.2')).smokes.length,0);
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

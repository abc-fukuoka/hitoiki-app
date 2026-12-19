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
  showModal(){this.open=true},close(){this.open=false},querySelector(){return element()},addEventListener(){},click(){}};
}
async function trial(opts={}){
 const nodes=new Map(),local=storage(),session=storage();
 const node=k=>{if(!nodes.has(k))nodes.set(k,element());return nodes.get(k)};
 const document={querySelector:k=>k==='dialog[open]'?null:node(k),createElement:element,documentElement:{},body:element(),
  addEventListener(){},hasFocus:()=>true,hidden:false};
 const app={notifications:[]};
 class FakeNotification{constructor(title,options){app.notifications.push({title,...options})}static permission='granted'}
 const runtime=vm.createContext({
  localStorage:local,sessionStorage:session,document,window:{addEventListener(){}},navigator:{languages:['ja-JP']},
  location:{origin:'https://trial.example',hostname:'trial.example'},sceneNames:['One'],structuredClone,URL,Intl,Blob,
  fetch:async()=>({ok:true,json:async()=>({config:{},notices:[]})}),
  clearTimeout(){},setTimeout:(fn,delay)=>{if(delay<500)fn();return 1},setInterval(){},
  crypto:require('node:crypto').webcrypto,TextEncoder,Notification:FakeNotification,
  Life:{render:(_,page,ctx)=>{app.ctx=ctx;app.page=page},tick(){},share(){},screenshot:async()=>{},rewardScreenshot:async()=>{},celebrateAngel(){},awardName:k=>k},
  Settings:{onboard:(_,context)=>{app.setup=context},render:(_,ctx)=>{app.settingsCtx=ctx}},
  Community:{render(){}}
 });
 const sync=async()=>{for(let i=0;i<10;i++)await new Promise(r=>setImmediate(r))};
 function load(name){vm.runInContext(fs.readFileSync(path.join(__dirname,'../public',name),'utf8'),runtime)}
 load('i18n.js');load('records.js');
 const now=Date.now();
 const seed=opts.seed?opts.seed(now):vm.runInContext(`Records.fresh(${now},'ja')`,runtime);
 local.setItem('hitoiki.records.2',JSON.stringify(seed));
 load('trial.js');await sync();
 return {app,local,sync,runtime};
}

test('trial checkpoint: best key and condition use the streak start',async()=>{
 const DAY=86400000;
 let seedNow;
 // Seed a 2-day completed streak followed by a 3-day current streak.
 const t2=await trial({seed:n=>{
  seedNow=n;
  const s={schema:2,start:n-5*DAY,first:n-5*DAY,historyFirst:n-5*DAY,updatedAt:n,lang:'ja',currency:'JPY',
   rates:[{at:n-5*DAY,daily:20,price:600,pack:20,currency:'JPY',fxFromPrev:1}],
   smokes:[n-3*DAY],goal:null,flags:{milestone:true,best:true,goal:true},earned:{},seen:{},history:[],
   favorites:[],pinned:null,pinnedPhoto:'',bgMode:'auto',pinnedScene:null,font:'normal'};
  return s;
 }});
 t2.app.ctx.smoke();await t2.sync(); // smoke() runs checkpoint first
 const best=t2.app.notifications.find(n=>String(n.tag||'').startsWith('best-'));
 assert.ok(best,'best notification fired');
 assert.equal(best.tag,'best-'+(seedNow-3*DAY),'best key is the streak start, not max(start, streak start)');
 const saved=JSON.parse(t2.local.getItem('hitoiki.records.2'));
 assert.equal(saved.seen['best-'+(seedNow-3*DAY)],true);
 const entry=saved.history.find(e=>e.kind==='best');
 assert.equal(entry.at,(seedNow-3*DAY)+(2*86400+1)*1000,'history time is the actual best-crossing time');
});

test('trial restore: verified roundtrip and restore-previous swap',async()=>{
 const t=await trial();
 t.app.ctx.smoke();await t.sync();
 assert.equal(t.app.ctx.stats.total,1);
 let captured=null;
 const originalCreate=URL.createObjectURL;
 URL.createObjectURL=blob=>{captured=blob;return 'blob:test'};
 try{await t.app.ctx.backup()}finally{URL.createObjectURL=originalCreate}
 assert.ok(captured,'backup file created');
 const text=await captured.text();
 const file={size:text.length,text:async()=>text};
 await new Promise(r=>setTimeout(r,1600));
 t.app.ctx.smoke();await t.sync();
 assert.equal(t.app.ctx.stats.total,2);
 await t.app.ctx.restore(file);await t.sync();
 assert.equal(t.app.ctx.stats.total,1,'restore reproduces the backup');
 assert.equal(t.app.ctx.hasPreviousBackup(),true,'pre-restore snapshot is kept');
 await t.app.ctx.restorePrevious();await t.sync();
 assert.equal(t.app.ctx.stats.total,2,'restore-previous swaps back');
});

test('trial reset: verified deletion returns to setup',async()=>{
 const t=await trial();
 t.app.ctx.smoke();await t.sync();
 assert.ok(t.local.getItem('hitoiki.records.2'));
 await t.app.ctx.reset();await t.sync();
 assert.equal(t.local.getItem('hitoiki.records.2'),null,'records are deleted');
 assert.ok(t.app.setup,'setup is shown after verified deletion');
});

test('trial shared best-match action uses the displayed start and supports recalculation',async()=>{
 const DAY=86400000;
 const t=await trial({seed:n=>({
   schema:2,start:n-3*DAY,first:n-210*DAY,historyFirst:n-210*DAY,updatedAt:n,lang:'ja',currency:'JPY',
   rates:[{at:n-210*DAY,daily:20,price:600,pack:20,currency:'JPY',fxFromPrev:1}],
   smokes:[n-10*DAY],goal:null,flags:{milestone:true,best:true,goal:true},earned:{},seen:{},history:[],
   favorites:[],pinned:null,pinnedPhoto:'',bgMode:'auto',pinnedScene:null,font:'normal'
 })});
 await t.app.ctx.changeSettings({bestMatchCurrent:true});await t.sync();
 assert.equal(t.app.ctx.stats.best,t.app.ctx.stats.seconds);
 assert.ok(t.app.ctx.stats.best>=3*86400&&t.app.ctx.stats.best<3*86400+10);
 await t.app.ctx.changeSettings({bestOverride:null});await t.sync();
 assert.equal(t.app.ctx.stats.best,200*86400);
});

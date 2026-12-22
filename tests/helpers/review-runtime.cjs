const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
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
// Browser harness with a controllable timer registry, a fake clock and
// dispatchable document events, so retry timers, visibility changes
// and the 5-minute purchase deadline can be driven deterministically.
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
  fetch:opts.fetch|| (async()=>{throw new Error('offline')}),
  setTimeout:setTimeoutFake,clearTimeout:clearTimeoutFake,setInterval(fn,delay){if(delay===1000)app.tick=fn;return 0},clearInterval(){},
  crypto:require('node:crypto').webcrypto,TextEncoder,performance:{now:()=>fakeNow},
  Capacitor:opts.capacitor||undefined,
  Life:{render:(_,page,ctx)=>{app.ctx=ctx;app.page=page;app.events.push('render')},tick(){},share(){},screenshot:async()=>{},rewardScreenshot:async()=>{},celebrateAngel(){},awardName:k=>k},
  Settings:{onboard:(_,context)=>{app.setup=context},render:(_,ctx)=>{app.settingsCtx=ctx}}
 });
 const sync=async()=>{for(let i=0;i<15;i++)await new Promise(r=>setImmediate(r))};
 function load(name){vm.runInContext(fs.readFileSync(path.join(process.env.REVIEW_SOURCE||path.resolve(__dirname,'../../public'),name),'utf8'),runtime)}
 load('i18n.js');load('records.js');load('store-config.js');load('invite.js');
 const at=fakeNow-(opts.daysAgo||0)*86400000-(opts.hoursAgo||0)*3600000;
 local.setItem('hitoiki.records.2',vm.runInContext(`JSON.stringify(Records.fresh(${at},'ja'))`,runtime));
 if(opts.seed)opts.seed(local,at);
 load('app.js');await sync();
 const activeTimers=delay=>[...timers.values()].filter(t=>!t.cleared&&(delay==null||t.delay===delay));
 const fireTimer=async(delay)=>{
  const t=[...timers.values()].find(x=>!x.cleared&&x.delay===delay);
  assert.ok(t,`timer ${delay}ms was scheduled`);
  t.cleared=true;await t.fn();await sync();
 };
 const fireVisibility=async(hidden)=>{
  document.hidden=hidden;
  const f=docEvents.get('visibilitychange');assert.ok(f,'visibilitychange listener registered');
  f();await sync();
 };
 return {app,node,local,sync,runtime,timers,activeTimers,fireTimer,fireVisibility,document,docEvents,listeners,
  advance:ms=>{fakeNow+=ms},now:()=>fakeNow};
}

module.exports={browser,storage,element};

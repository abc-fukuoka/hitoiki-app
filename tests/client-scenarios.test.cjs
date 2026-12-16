const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function storage(){
 const data = new Map();
 return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
}
function element(){
 return {style:{},dataset:{},hidden:false,open:false,children:[],setAttribute(){},
  append(child){this.children.push(child)},replaceChildren(){this.children=[]},
  showModal(){this.open=true},close(){this.open=false}};
}
async function browser(firstRun=false){
 const nodes=new Map(),listeners=new Map(),docEvents=new Map(),session=storage(),local=storage();
 const node=k=>{if(!nodes.has(k))nodes.set(k,element());return nodes.get(k)};
 const document={querySelector:node,createElement:element,documentElement:{},body:element(),
  addEventListener:(k,f)=>docEvents.set(k,f),hasFocus:()=>true};
 const desktop={addEventListener:(k,f)=>listeners.set(k,f)};
 const app={};let data;
 const runtime=vm.createContext({
  localStorage:local,sessionStorage:session,document,window:desktop,navigator:{languages:['en-US']},
  location:{origin:'https://example.test'},sceneNames:['One'],structuredClone,URL,Intl,
  fetch:async()=>({ok:true,json:async()=>structuredClone(data)}),clearTimeout(){},
  setTimeout:(fn,delay)=>{if(delay<500)fn();return 1},setInterval(){},
  Life:{render:(_,page,ctx)=>{app.ctx=ctx},tick(){}},Settings:{onboard:(_,context)=>{app.setup=context}},Community:{}
 });
 const sync=()=>new Promise(r=>setImmediate(r));
 function load(name){vm.runInContext(fs.readFileSync(path.join(__dirname,'../public',name),'utf8'),runtime)}
 load('i18n.js');load('records.js');
 if(!firstRun)local.setItem('hitoiki.records.2',vm.runInContext("JSON.stringify(Records.fresh(Date.now(),'en'))",runtime));
 const defaults={country:'JP',config:{board:true,testMode:true},catalog:[],plans:[],ads:[],test:{}};
 data=defaults;load('trial.js');await sync();
 return {app,node,local,session,desktop,docEvents,async update(patch){
  data={...defaults,...patch};await listeners.get('online')();await sync();
 }};
}
test('simulated purchases, dates, achievements and record edits leave everyday records and ad counters intact',async()=>{
 const a=await browser(), key='hitoiki.records.2', baseline=a.local.getItem(key);
 const run=(scenario,at,more={})=>a.update({test:{at,scenario,...more}});
 await run('day1',1,{day:1});assert.equal(a.node('#sheet').open,false);assert.equal(a.node('.adBanner').hidden,false);
 a.app.ctx.smoke();assert.equal(a.app.ctx.stats.total,1);assert.equal(a.local.getItem(key),baseline);
 await run('day8',2,{day:8});assert.equal(a.node('#sheet').open,true);assert.equal(a.local.getItem('hitoiki.ad.days'),null);
 a.node('#sheet').close();await run('shareReturn',3,{day:8});assert.equal(a.node('#sheet').open,false,'interval applies across both fullscreen formats');
 await run('monthly',4,{plan:'monthly',day:8});assert.equal(a.app.ctx.paid,true);assert.equal(a.node('.adBanner').hidden,true);
 await run('notification',5,{language:'fr'});assert.equal(a.app.ctx.lang,'fr');assert(a.app.ctx.stats.progress>=100);assert(a.app.ctx.stats.earned['24h']);
 assert(a.node('#toast').textContent.includes('récompense'));assert.equal(a.local.getItem(key),baseline);
 await a.update({});assert.equal(a.app.ctx.lang,'en');assert.equal(a.app.ctx.stats.total,0);assert.equal(a.app.ctx.s.goal,null);assert.equal(a.session.getItem('hitoiki.owner.trial'),null);
});
test('regional ad targeting, expiry, paid gating, translations and return frequency',async()=>{
 const a=await browser(), ads=[
  {id:'fr',country:'FR',language:'fr',title:'A'},
  {id:'jp',country:'JP',title:'B'}, {id:'gone',end:'2000-01-01',title:'C'},
  {id:'later',minSavings:100,title:'D'}, {id:'disabled',enabled:false,title:'E'}
 ];
 const config={testMode:true,adCountry:'FR',minIntervalMinutes:0,dailyCap:1};
 const state={scenario:'language',at:1,language:'fr',country:'FR',day:8};
 await a.update({config,ads,test:state,translations:[{language:'fr',key:'ad',text:'Annonce régionale'}]});
 assert.deepEqual(Array.from(a.app.ctx.appliedAds(),a=>a.id),['fr']);assert.equal(a.app.ctx.t('ad'),'Annonce régionale');assert.equal(a.node('.adBanner').hidden,false);
 a.app.ctx.shared('native');assert.equal(a.node('#sheet').open,true);a.node('#sheet').close();
 a.app.ctx.shared('native');assert.equal(a.node('#sheet').open,false);
 await a.update({config,ads,test:{...state,at:2,scenario:'lifetime',plan:'lifetime'}});
 assert.equal(a.app.ctx.appliedAds().length,0);assert.equal(a.node('.adBanner').hidden,true);
 await a.update({config,ads,test:{...state,at:3,scenario:'country',country:'JP'}});
 assert.equal(a.node('.adBanner').hidden,true);
});

test('first-run setup saves the chosen baseline only on completion and starts without ads',async()=>{
 const a=await browser(true),key='hitoiki.records.2';
 assert.ok(a.app.setup);
 assert.equal(a.local.getItem(key),null);
 assert.equal(a.app.ctx,undefined);
 const start=Date.now()-86400000;
 await a.app.setup.complete({lang:'ja',currency:'JPY',start,rate:{daily:12,price:480,pack:20}});
 const saved=JSON.parse(a.local.getItem(key));
 assert.equal(saved.start,start);
 assert.deepEqual(saved.rates,[{at:start,daily:12,price:480,pack:20,currency:'JPY',fxFromPrev:1}]);
 assert.equal(a.app.ctx.lang,'ja');
 assert.equal(a.node('#sheet').open,false);
});

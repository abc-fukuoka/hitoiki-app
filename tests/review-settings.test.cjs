const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const SOURCE=process.env.REVIEW_SOURCE||path.join(__dirname,'../public');
// DOM test double: verifies event-handler payloads, not browser layout/validity UI.
function element(tag='div'){
 const events={};let value='';
 const n={tag,children:[],style:{},dataset:{},textContent:'',className:'',disabled:false,open:false,
  append(...kids){for(const k of kids){this.children.push(k);if(this.tag==='select'&&(this.children.length===1||k.selected))this.value=k.value}},
  replaceChildren(...kids){this.children=kids},setAttribute(){},removeAttribute(){},
  addEventListener(k,fn){events[k]=fn},showModal(){this.open=true},close(){this.open=false;events.close?.()},
  remove(){this.removed=true},reportValidity(){return true},focus(){}};
 Object.defineProperties(n,{value:{get:()=>value,set:v=>{value=String(v)}},valueAsNumber:{get:()=>value===''?NaN:Number(value)}});
 return n;
}
const walk=n=>[n,...n.children.flatMap(walk)];
function harness(overrides={}){
 const body=element(),host=element(),patches=[],timers=[],toasts=[];
 const s={lang:'ja',currency:'JPY',start:Date.UTC(2026,11,1,1,2,37),font:'normal',rates:[{at:0,daily:20,price:600,pack:20,currency:'JPY',fxFromPrev:1}],flags:{milestone:true,best:true,goal:true},favorites:[]};
 const document={body,documentElement:{},createElement:element,querySelector:()=>body.children.find(x=>x.open)};
 const context={s,lang:'ja',t:k=>k,paid:false,plan:'free',config:{catalog:[]},storeCfg:{},
  changeSettings:async p=>patches.push(p),adPrivacyRequired:async()=>false,showAdPrivacyOptions:async()=>{},
  notify:msg=>toasts.push(msg),...overrides};
 const runtime=vm.createContext({document,window:{},Intl,Date,URL,setTimeout(){},
  setInterval(fn){timers.push(fn);return timers.length},clearInterval(){}});
 vm.runInContext(fs.readFileSync(path.join(SOURCE,'settings.js'),'utf8'),runtime);
 runtime.Settings.render(host,context);
 const open=async key=>{const b=walk(host).find(x=>x.tag==='button'&&x.children.some(y=>y.textContent===key));assert.ok(b,key);await b.onclick()};
 return {body,host,s,context,patches,open,timers,toasts};
}
test('saving unchanged assumptions still requests a historical correction',async()=>{
 const a=harness();await a.open('recordSettings');const form=walk(a.body).find(x=>x.tag==='form');
 await form.onsubmit({preventDefault(){}});
 assert.deepEqual(JSON.parse(JSON.stringify(a.patches[0].rate)),{daily:20,price:600,pack:20,currency:'JPY',fxFromPrev:1});
});
test('unchanged start retains seconds instead of being truncated to a minute',async()=>{
 const a=harness();await a.open('recordSettings');const form=walk(a.body).find(x=>x.tag==='form');
 await form.onsubmit({preventDefault(){}});assert.equal(Object.hasOwn(a.patches[0],'start'),false);
});
test('record form sends changed daily, price and pack values',async()=>{
 const a=harness();await a.open('recordSettings');const form=walk(a.body).find(x=>x.tag==='form');
 const inputs=walk(form).filter(x=>x.tag==='input'&&x.type==='number');
 inputs[0].value='12.5';inputs[1].value='780';inputs[2].value='25';
 await form.onsubmit({preventDefault(){}});
 assert.deepEqual(JSON.parse(JSON.stringify(a.patches[0].rate)),{daily:12.5,price:780,pack:25,currency:'JPY',fxFromPrev:1});
});
test('ad diagnostics are absent from regular settings',()=>{
 const a=harness({adsAvailable:true});assert.equal(walk(a.host).some(x=>String(x.textContent).startsWith('Ads:')),false);
});
test('ad diagnostics remain available only with the explicit debug switch',()=>{
 const a=harness({adsAvailable:true,storeCfg:{debugAds:true}});
 assert.equal(walk(a.host).some(x=>String(x.textContent).startsWith('Ads:')),true);
});
test('a failed purchase restore cannot be reported as restored from cached paid status',async()=>{
 let verifying=true;
 const a=harness({plan:'lifetime',entitlement:{plan:'lifetime',lifetime:true},
  purchaseVerifying:()=>verifying,purchaseKind:()=> 'restore',
  entitlementNow:()=>({plan:'lifetime',lifetime:true}),
  purchaseOutcome:()=>({kind:'restore',status:'failed',at:1}),
  getProducts:async()=>[],billingAvailable:false});
 await a.open('plan');assert.equal(a.timers.length,1);verifying=false;a.timers[0]();
 assert.ok(!a.toasts.includes('restoreDone'),'cached lifetime is not proof of this restore');
});

test('manual best form reads days, hours and minutes and clears the override on recalculation',async()=>{
 const a=harness({stats:{best:5*86400+8*3600+9*60+27}});
 await a.open('best');
 const form=walk(a.body).find(x=>x.tag==='form');
 const fields=walk(form).filter(x=>x.tag==='input'&&x.type==='number');
 assert.deepEqual(fields.map(x=>x.value),['5','8','9']);
 assert.deepEqual(fields.map(x=>x.max),['36500','23','59']);
 fields[0].value='2';fields[1].value='3';fields[2].value='4';
 await form.onsubmit({preventDefault(){}});
 assert.equal(a.patches[0].bestOverride,2*86400+3*3600+4*60);
 await a.open('best');
 const recalc=walk(a.body).find(x=>x.tag==='button'&&x.textContent==='bestRecalc'&&!x.removed);
 assert.ok(recalc);
 await recalc.onclick();
 assert.equal(a.patches[1].bestOverride,null);
});

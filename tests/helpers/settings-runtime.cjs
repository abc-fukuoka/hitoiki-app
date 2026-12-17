const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const SOURCE=process.env.REVIEW_SOURCE||path.resolve(__dirname,'../../public');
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
 return {body,host,s,context,patches,open,timers,toasts,runtime,sync:async()=>{for(let i=0;i<12;i++)await new Promise(r=>setImmediate(r))}};
}

module.exports={harness,element,walk};

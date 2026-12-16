const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function element(){
 return {style:{},dataset:{},hidden:false,children:[],textContent:'',className:'',id:'',isConnected:true,
  classList:{add(){},remove(){},toggle(){}},
  setAttribute(){},append(...kids){this.children.push(...kids)},appendChild(k){this.children.push(k);return k},
  replaceChildren(...kids){this.children=[...kids]},
  querySelector(){return null},querySelectorAll(){return []},
  getBoundingClientRect(){return {width:400,height:400}},
  addEventListener(){},remove(){}};
}

test('rewards: remaining amount includes the deficit when savings are negative',()=>{
 const document={
  createElement:element,
  getElementById:()=>null,
  querySelector:()=>null,
  head:element(),body:element(),
 };
 const runtime=vm.createContext({
  document,window:{},navigator:{languages:['ja-JP']},
  location:{origin:'capacitor://localhost',href:'capacitor://localhost/'},
  Intl,URL,setTimeout,setInterval,clearTimeout,
 });
 const load=name=>vm.runInContext(fs.readFileSync(path.join(__dirname,'../public',name),'utf8'),runtime);
 load('i18n.js');load('records.js');load('life.js');
 const T0=new Date(2024,0,1,12).getTime();
 const s=vm.runInContext(`Records.fresh(${T0},'ja')`,runtime);
 s.goal={name:'g',amount:6000,photo:'',currency:'JPY'};
 s.smokes=Array.from({length:30},(_,i)=>T0+(i+1)*60000);
 const stats=vm.runInContext(`Records.stats(Records.validated(${JSON.stringify(s)},${T0+3600000},['ja']),${T0+3600000})`,runtime);
 assert.equal(stats.savedRaw,-875);
 assert.equal(stats.saved,0);
 const money=v=>new Intl.NumberFormat('ja',{style:'currency',currency:'JPY',maximumFractionDigits:0}).format(v||0);
 const ctx={s,stats,lang:'ja',t:k=>k,money,appliedAds:()=>[],entitlementState:'free',config:{},paid:false};
 const host=element();
 runtime.window.Life.render(host,'rewards',ctx);
 const texts=[];
 const walk=n=>{if(!n||typeof n!=='object')return;if(n.textContent)texts.push(n.textContent);for(const c of n.children||[])walk(c)};
 walk(host);
 const remaining=texts.find(x=>x.startsWith('remaining'));
 assert.ok(remaining,'remaining amount is displayed');
 assert.equal(remaining,'remaining  '+money(6875),'remaining = goal 6000 + deficit 875');
 const balance=texts.find(x=>x===money(0));
 assert.ok(balance,'displayed savings stay clamped at zero');
});

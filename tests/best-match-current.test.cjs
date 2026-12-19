const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {browser,element}=require('./helpers/review-runtime.cjs');
const crypto=require('node:crypto');
const NOW=Date.UTC(2026,11,20,0),D=86400000,KEY='hitoiki.records.2';
const walk=n=>[n,...(n.children||[]).filter(x=>!x.removed).flatMap(walk)];
const read=a=>JSON.parse(a.local.getItem(KEY));
// Run the real Settings and Life handlers against an isolated DOM/canvas
// double; app.js, records.js, i18n.js, persistence and clock are real.
function installViews(a){
 const {document,runtime}=a,originalQuery=document.querySelector;
 document.head=element();document.getElementById=()=>null;
 const paint=[];
 document.createElement=tag=>{
  const n=element(),events={};n.tag=tag;n.addEventListener=(k,f)=>events[k]=f;
  n.close=()=>{n.open=false;events.close?.()};n.remove=()=>{n.removed=true;n.isConnected=false};
  n.reportValidity=()=>true;
  if(tag==='canvas'){
   const g=new Proxy({measureText:s=>({width:String(s).length*8}),fillText:s=>paint.push(String(s))},{get:(o,k)=>k in o?o[k]:()=>{}});
   n.getContext=()=>g;
  }
  return n;
 };
 document.querySelector=k=>k==='dialog.ht-settings'||k==='dialog[open]'?document.body.children.find(x=>x.open&&!x.removed)||null:originalQuery(k);
 runtime.Image=class {constructor(){this.complete=false;this.naturalWidth=0}};
 runtime.location.href=runtime.location.origin+'/';
 for(const f of ['settings.js','life.js'])vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../public',f),'utf8'),runtime);
 const L=runtime.window.Life,S=runtime.Settings;
 runtime.Life={...L,render:(host,page,ctx)=>{a.app.ctx=ctx;a.app.page=page;L.render(host,page,ctx)}};
 runtime.Settings={...S,render:(host,ctx)=>{a.app.settingsCtx=ctx;S.render(host,ctx)}};
 a.app.ctx.rerender();return paint;
}
async function boot({edited=true,smoke=true,raw}={}){
 const a=await browser({now:NOW,daysAgo:210,seed:local=>{
  if(raw){local.setItem(KEY,raw);return}
  const s=JSON.parse(local.getItem(KEY));
  if(smoke)s.smokes=[NOW-10*D];
  if(edited)s.start=NOW-3*D;
  local.setItem(KEY,JSON.stringify(s));
 }});
 a.paint=installViews(a);
 return a;
}
function home(a){a.node('.bottomNav').children[0].onclick()}
async function openBest(a){
 a.node('.bottomNav').children[2].onclick();
 const row=walk(a.node('#main')).find(x=>x.tag==='button'&&x.children.some(y=>y.textContent===a.app.ctx.t('best')));
 assert.ok(row,'settings best row');await row.onclick();
 const dlg=a.document.body.children.find(x=>x.open&&!x.removed);assert.ok(dlg,'best dialog');
 return dlg;
}
async function button(a,key,dlg){
 const b=walk(dlg).find(x=>x.tag==='button'&&x.textContent===a.app.ctx.t(key));assert.ok(b,key);await b.onclick();await a.sync();
}
async function match(a,delay=0){const d=await openBest(a);if(delay)a.advance(delay);await button(a,'bestMatchCurrent',d);assert.equal(d.open,false,'saved and closed');home(a);await a.sync()}
function description(a){return walk(a.node('#main')).find(x=>x.className==='recordDescription').textContent}
function displayedMatch(a){
 const st=a.app.ctx.stats;assert.equal(st.best,st.seconds);
 const t=a.app.ctx.t,fmt=new Intl.NumberFormat('ja');
 const period=[Math.floor(st.seconds/86400),Math.floor(st.seconds/3600)%24,Math.floor(st.seconds/60)%60].map((n,i)=>fmt.format(n)+' '+t(['days','hours','minutes'][i])).join(' ');
 assert.ok(description(a).includes(t('streak')+' '+period+', '+t('best')+' '+period),description(a));
 assert.ok(a.paint.some(x=>x.includes(t('best')+'  '+period)),'actual canvas best label drawn');
}
test('real settings button matches home time after quit start was moved later',async()=>{
 const a=await boot();assert.equal(a.app.ctx.stats.best,200*86400);assert.equal(a.app.ctx.stats.seconds,3*86400);
 const before=read(a),money=a.app.ctx.stats.saved,earned=JSON.stringify(a.app.ctx.stats.earned);
 await match(a);displayedMatch(a);
 assert.equal(read(a).bestOverride,3*86400);
 assert.equal(read(a).bestOverrideAt,NOW);
 assert.deepEqual(read(a).smokes,before.smokes);assert.deepEqual(read(a).rates,before.rates);
 assert.equal(read(a).start,before.start);assert.equal(a.app.ctx.stats.saved,money);assert.equal(JSON.stringify(a.app.ctx.stats.earned),earned);
});
test('button reads the current second at click time, not the stale settings snapshot',async()=>{
 const a=await boot({edited:false});await match(a,123456);
 displayedMatch(a);
 assert.equal(read(a).bestOverride,10*86400+123);
 assert.equal(read(a).bestOverrideAt,NOW+123456);
});
test('no-smoke history with later start also matches',async()=>{
 const a=await boot({smoke:false});assert.equal(a.app.ctx.stats.best,210*86400);
 await match(a);displayedMatch(a);
});
test('matched record grows, survives smoking, undo, restart and checksum restore',async()=>{
 const a=await boot();await match(a);a.advance(2*D);a.app.ctx.rerender();displayedMatch(a);
 await a.app.ctx.smoke();await a.sync();assert.equal(a.app.ctx.stats.best,5*86400);assert.equal(a.app.ctx.stats.seconds,0);
 const payload=a.local.getItem(KEY),checksum=crypto.createHash('sha256').update(payload).digest('hex');
 const b=await browser({now:a.now(),seed:l=>l.setItem(KEY,payload)});assert.equal(b.app.ctx.stats.best,5*86400);
 await a.app.ctx.undo();await a.sync();displayedMatch(a);
 await a.app.ctx.restore({size:payload.length,text:async()=>JSON.stringify({format:'hitoiki-local-2',payload,checksum})});await a.sync();
 assert.equal(a.app.ctx.stats.best,5*86400);
 const d=await openBest(a);await button(a,'bestRecalc',d);home(a);assert.equal(a.app.ctx.stats.best,200*86400);
});
test('manual best and automatic recalculation clear the match-only anchor',async()=>{
 const a=await boot();await match(a);
 await a.app.ctx.changeSettings({bestOverride:4*86400});assert.equal(read(a).bestMatchStart,null);
 assert.equal(a.app.ctx.stats.best,10*86400);
 await a.app.ctx.changeSettings({bestOverride:null});assert.equal(read(a).bestOverrideAt,null);assert.equal(read(a).bestMatchStart,null);assert.equal(a.app.ctx.stats.best,200*86400);
});
test('matching keeps the notification threshold and the undo notification marker consistent',async()=>{
 const a=await boot();await match(a);
 const R=vm.runInContext('Records',a.runtime),state=read(a);
 const award=R.nextAwards(state,NOW).find(x=>x.kind==='best');assert.equal(award.at,NOW+1000);
 a.advance(2000);a.app.tick();await a.sync();
 const key='best-'+(NOW-10*D);assert.equal(read(a).seen[key],true);
 await a.app.ctx.smoke();await a.sync();await a.app.ctx.undo();await a.sync();
 assert.equal(read(a).seen[key],true);
 assert.equal(read(a).history.filter(e=>e.key===key).length,1);
});

test('later start edits preserve the matched best; earlier start edits cannot make best shorter than current',async()=>{
 const a=await boot();await match(a);
 await a.app.ctx.changeSettings({start:NOW-6*D});displayedMatch(a);
 assert.equal(a.app.ctx.stats.best,6*86400);
 await a.app.ctx.changeSettings({start:NOW-D});assert.equal(a.app.ctx.stats.best,6*86400);assert.equal(a.app.ctx.stats.seconds,86400);
 a.advance(2000);await a.app.ctx.smoke();await a.sync();assert.equal(a.app.ctx.stats.best,6*86400+2);
});
test('undoing an older smoke after matching can extend the displayed streak naturally',async()=>{
 const a=await boot({edited:false});await match(a);await a.app.ctx.undo();await a.sync();
 assert.equal(a.app.ctx.stats.seconds,210*86400);displayedMatch(a);
});
test('zero displayed seconds after a rollback to before start are matched without reviving older elapsed time',async()=>{
 const a=await boot();a.advance(-4*D);a.app.ctx.rerender();assert.equal(a.app.ctx.stats.seconds,0);
 await match(a);displayedMatch(a);assert.equal(read(a).bestOverride,0);
 a.advance(2*D);a.app.ctx.rerender();displayedMatch(a);assert.equal(a.app.ctx.stats.best,86400);
});
test('matching again and undo do not erase a best already announced in this same streak',async()=>{
 const a=await boot();await match(a);a.advance(2000);a.app.tick();await a.sync();
 const key='best-'+(NOW-10*D),entry=read(a).history.find(x=>x.key===key);assert.ok(entry);
 await match(a);await a.app.ctx.smoke();await a.sync();await a.app.ctx.undo();await a.sync();
 assert.equal(read(a).seen[key],true);assert.deepEqual(read(a).history.filter(e=>e.key===key),[entry]);
 const R=vm.runInContext('Records',a.runtime);
 assert.equal(R.nextAwards(read(a),a.now()).some(x=>x.kind==='best'),false);
});
test('a storage failure during the match action keeps the existing record and displays an error',async()=>{
 const a=await boot(),before=a.local.getItem(KEY),write=a.local.setItem;
 const dlg=await openBest(a);
 a.local.setItem=(k,v)=>{if(k===KEY)throw Error('QuotaExceededError');return write(k,v)};
 try{await button(a,'bestMatchCurrent',dlg)}finally{a.local.setItem=write}
 assert.equal(dlg.open,true);assert.ok(walk(dlg).some(n=>n.className==='settingsStatus'&&n.textContent===a.app.ctx.t('storageFull')));
 assert.equal(a.local.getItem(KEY),before);home(a);assert.equal(a.app.ctx.stats.best,200*86400);
});

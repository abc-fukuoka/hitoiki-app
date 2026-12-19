'use strict';
(()=>{
 const K='hitoiki.records.2', A='hitoiki.ad.days', cache='hitoiki.public.config', $=s=>document.querySelector(s),main=$('#main'),sheet=$('#sheet');
 const langs=Object.keys(HLang.languages),detect=()=>HLang.detect(navigator.languages),read=(key,defaultValue)=>{try{return JSON.parse(localStorage.getItem(key))??defaultValue}catch{return defaultValue}};
 const saved=read(K,null),legacy=read('hitoiki-trial-v1',null);
 const legacyValid=!!(legacy?.v===1&&legacy.demo!==true&&Number.isFinite(legacy.start)&&legacy.rates?.length);
 let localCandidate=null;try{if(saved)localCandidate=Records.validated(saved,Date.now(),langs)}catch{localCandidate=null}
 let needsSetup=!localCandidate&&!legacyValid;
 let s=localCandidate||(legacyValid?Records.migrate(legacy,Date.now(),detect()):Records.fresh(Date.now(),detect())),page='home',messageTimer,dayCheck='',opened=false,requestSeq=0,adTimer,hasRemote=false;
 if(!needsSetup){try{localStorage.setItem('hitoiki.setupDone','1')}catch{}}
 const basics=sceneNames.flatMap((name,i)=>['morning','day','evening','night'].map(phase=>{const id=String(i+1).padStart(3,'0')+'-'+phase;return {id,phase,name,url:'/scenes/'+id+'.webp'}}));
 const sandboxKey = 'hitoiki.owner.trial';
 let sandbox = null, scenarioChanged = false, shareReturnPending = false, shareLeft = false;
 let lastRefresh = 0, archiveCache = {}, angelPending = false;
 let remote=read(cache,{}), autoId='',timePhase='',sceneKey='',smokeLock=0,clockStats,statKey='',achQueue=[];
 const test=()=>hasRemote?(remote.test||{}):{},paid=()=>['monthly','lifetime'].includes(test().plan),conf=()=>({...remote.config,catalog:remote.catalog||basics,plans:remote.plans,notices:remote.notices||[],country:test().country||remote.country,test:test()});
 const t=(key,vars)=>{
  const override=remote.translations?.find?.(r=>r.language===s.lang&&r.key===key);
  return override ? HLang.format(override.text,vars) : HLang.t(s.lang,key,vars)
 };
 const money=v=>new Intl.NumberFormat(s.lang,{style:'currency',currency:s.currency,maximumFractionDigits:s.currency==='JPY'?0:2}).format(v||0);
 function notify(txt){const a=$('#toast');a.textContent=txt;a.hidden=false;clearTimeout(messageTimer);messageTimer=setTimeout(()=>a.hidden=true,3500)}
 // Same write discipline as app.js: while resetting/restoring is set,
 // record updates and saves stop; only the operation's own verified
 // writes (persistNow, read back and compared) go through. The trial
 // has no native Preferences, so localStorage read-back is the
 // confirmation step.
 let resetting=false,restoring=false,storageChain=Promise.resolve(),storageGen=0;
 function dataBusy(){return resetting||restoring}
 function enqueueStorage(op){storageChain=storageChain.then(op,op);return storageChain}
 function writeNow(){
  archiveCache={};
  s.updatedAt=Date.now();
  if(sandbox){sandbox.record=s;sessionStorage.setItem(sandboxKey,JSON.stringify(sandbox))}
  else {
   try{localStorage.setItem(K,JSON.stringify(s))}
   catch(error){const previous=read(K,null);if(previous){s=previous;statKey='';archiveCache={}}notify(t('backup')+' · '+(error.name||'Storage'));throw error}
  }
  statKey=''
 }
 function save(){
  if(dataBusy())return;
  writeNow();
 }
 async function persistNow(){
  writeNow();
  const value=JSON.stringify(s);
  if(sandbox){
   const back=JSON.parse(sessionStorage.getItem(sandboxKey)||'null')?.record;
   if(JSON.stringify(back)!==value)throw Error('persist-failed');
  }else if(localStorage.getItem(K)!==value)throw Error('persist-failed');
 }
 function selectScenario(next){
  scenarioChanged=false;
  const valid=next?.scenario&&Number.isFinite(next.at);
  if(!valid){
   if(sandbox){s=read(K,null)||Records.fresh(Date.now(),detect());sandbox=null;statKey='';achQueue=[];smokeLock=0;shareReturnPending=false;if(sheet.open)close()}
   sessionStorage.removeItem(sandboxKey);return;
  }
  const token=String(next.at)+'/'+next.scenario;
  if(!sandbox){
   let stored;try{stored=JSON.parse(sessionStorage.getItem(sandboxKey))}catch{}
   if(stored?.token===token){try{stored.record=Records.validated(stored.record,Date.now(),langs);sandbox=stored}catch{}}
   sandbox??={record:window.structuredClone?structuredClone(s):JSON.parse(JSON.stringify(s)),token:'',adHistory:{}};
   s=sandbox.record;statKey='';smokeLock=0;achQueue=[];
  }
  if(sandbox.token===token)return;
  sandbox.token=token;scenarioChanged=true;
  if(sheet.open)close();
  if(next.language)s.lang=HLang.detect(next.language);
  if(['trophy','notification'].includes(next.scenario)){
   const at=Date.now()-Records.DAY-1000;
   s=Records.fresh(at,s.lang);s.flags={milestone:true,goal:true,best:true};
  }
  if(next.scenario==='notification')s.goal={name:t('testPurchase'),amount:500,photo:''};
  save();
 }
 async function finishSetup(patch){
  const now=Date.now();
  const next={...s,lang:patch.lang,currency:patch.currency,start:patch.start,historyFirst:patch.start,rates:[{...patch.rate,at:patch.start,currency:patch.currency,fxFromPrev:1}]};
  const completed=Records.validated(next,now,langs);
  s=completed;needsSetup=false;archiveCache={};statKey='';
  try{localStorage.setItem('hitoiki.setupDone','1')}catch{}
  save();
  render();await refresh();
 }
 function dialog(title,html){$('#sheet h2').textContent=title;$('#fields').innerHTML=html;$('#dismiss').setAttribute('aria-label',t('close'));if(!sheet.open)sheet.showModal()}
 function close(){sheet.close()}
 $('#dismiss').onclick=close;
 async function api(path,body,extraHeaders={}){if(sandbox&&path==='/api/ad-event')return {ok:true};const u=new URL(path,location.origin);u.searchParams.set('lang',s.lang);const r=await fetch(u,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json',...extraHeaders}:extraHeaders,body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error||t('networkError'));return j}
 async function refresh(){
  if(needsSetup)return;
  const seq=++requestSeq;lastRefresh=Date.now();
  try{
   const r=await api('/api/session');if(seq!==requestSeq)return;
   remote=r;hasRemote=true;selectScenario(r.test);
   if(!sandbox)try{const {test:ignored,ownerTrialToken:ignoredOwnerToken,ownerDevice:ignoredOwnerDevice,...publicOnly}=r;localStorage.setItem(cache,JSON.stringify(publicOnly))}catch{}
   render();
   const kind=r.test?.scenario;
   if(scenarioChanged&&kind==='shareReturn')maybeAd('return');
   else if((!opened||scenarioChanged&&['day1','day8'].includes(kind))&&!(sandbox&&kind==='shareReturn'))maybeAd('launch');
   opened=true;
   if(scenarioChanged&&['trophy','notification'].includes(kind))checkpoint();
   if(scenarioChanged&&['monthly','lifetime','free','restore','expire','refund','cancel','support'].includes(kind)){
    const planKey=paid()?r.test.plan:'free';
    const listed=(r.plans||[]).find(p=>p.kind===planKey);
    const value=planKey==='free'?0:listed?.price;
    const price=kind==='support'||value==null?'':' · '+new Intl.NumberFormat(s.lang,{style:'currency',currency:'JPY'}).format(value);
    notify(t('testPurchase')+' · '+t(kind==='support'?'support':planKey)+price);
   }
  }catch(error){
   if(/試用枠が満員/.test(error.message)){
    try{
     const published=await api('/api/affiliate');if(seq!==requestSeq)return;
     remote={...remote,ads:published.ads,country:published.country,config:{...remote.config,affiliate:published.enabled}};
     opened=true;render();return;
    }catch{}
   }
   if(!opened){opened=true;render()}
  }
 }
 function scene(){
  const c=conf().catalog,h=new Date().getHours(),phase=h<5||h>=19?'night':h<10?'morning':h<16?'day':'evening';
  if(paid()&&s.bgMode==='photo'&&s.pinnedPhoto)return s.pinnedPhoto;
  if(paid()&&s.pinned==='custom'&&s.pinnedPhoto&&s.bgMode!=='scene'&&s.bgMode!=='auto')return s.pinnedPhoto;
  const sceneId=s.bgMode==='scene'?(s.pinnedScene||s.pinned):(s.bgMode==='photo'||s.bgMode==='auto'?null:s.pinned);
  const pinned=paid()&&sceneId&&c.find(x=>x.id===sceneId);
  if(pinned)return pinned.url;
  if(phase!==timePhase||!c.some(x=>x.id===autoId)){const pool=c.filter(x=>x.phase===phase);const list=pool.length?pool:c;autoId=list[Math.floor(Math.random()*list.length)]?.id;timePhase=phase}
  return c.find(x=>x.id===autoId)?.url||''
 }
 function snapshot(){
  const now=Date.now(),key=Math.floor(now/1000)+':'+s.lang;
  if(statKey!==key){clockStats=Records.stats(s,now,archiveCache);statKey=key}
  return clockStats
 }
 function countryMatches(rule){
  if(!rule||rule==='*')return true;
  return String(rule).toUpperCase().split(/[ ,;]+/).includes(String(test().country||remote.country||'unknown').toUpperCase())
 }
 let rotatingAds=new Map();
 function eligibleAds(){
  if(paid()||conf().affiliate===false)return [];
  let now=Date.now(),saved=snapshot().saved;
  const visible=(remote.ads||[]).filter(a=>a.enabled!==false&&countryMatches(a.country)&&
   (!a.language||a.language==='*'||a.language===s.lang)&&
   (!a.start||Date.parse(a.start)<=now)&&(!a.end||Date.parse(a.end)>now)&&
   (!a.minSavings||((!a.currency||a.currency===s.currency)&&Number(a.minSavings)<=saved)));
  for(const a of visible)if(!rotatingAds.has(a.id))rotatingAds.set(a.id,Math.random());
  return visible.sort((a,b)=>Number(b.mode==='fixed')-Number(a.mode==='fixed')||
    Number(b.priority||0)-Number(a.priority||0)||(a.mode==='random'&&b.mode==='random'?rotatingAds.get(a.id)-rotatingAds.get(b.id):0))
 }
 const clone=v=>window.structuredClone?structuredClone(v):JSON.parse(JSON.stringify(v));
 const hasOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 async function changeSettings(patch){
  if(dataBusy())throw Error('busy');
  const oldLang=s.lang,now=Date.now(),next=clone(s);
  for(const k of ['lang','currency','start','flags','pinned','pinnedPhoto','pinnedScene','bgMode','favorites','font'])if(hasOwn(patch,k))next[k]=patch[k];
  const currencyChanged=hasOwn(patch,'currency')&&patch.currency!==s.currency;
  if(currencyChanged){
   // Same price-segment scheme as app.js: append a segment in the new
   // currency carrying fxFromPrev (pack-price ratio), never rescale
   // past segment prices, and re-denominate the goal amount.
   const rate=patch.rate;
   if(!rate||rate.currency!==patch.currency||!(rate.fxFromPrev>0)||!(rate.price>0))throw Error(t('currency'));
   if(s.goal&&!(patch.goalAmount>0))throw Error(t('goalAmount'));
   next.rates.push({daily:rate.daily,price:rate.price,pack:rate.pack,at:now,currency:patch.currency,fxFromPrev:rate.fxFromPrev});
   if(next.goal)next.goal={...next.goal,amount:patch.goalAmount,currency:patch.currency};
  }else if(patch.rate){
   const rate={daily:patch.rate.daily,price:patch.rate.price,pack:patch.rate.pack};
   const firstEntry=hasOwn(patch,'start')&&next.start<s.first&&s.rates.length===1&&s.start===s.first&&!s.smokes.length;
   if(firstEntry)next.rates=[{...rate,at:next.start,currency:next.currency,fxFromPrev:1}];
   else next.rates.push({...rate,at:now,currency:next.currency,fxFromPrev:1})
  }
  if(next.start>now)throw Error(t('startDate'));
  next.historyFirst=Math.min(Number.isFinite(s.historyFirst)?s.historyFirst:s.first,s.first,next.start);
  Records.applyBestCorrection(next,patch,now);
  s=Records.validated(next,now,langs);save();render();if(s.lang!==oldLang)await refresh()
 }
 function setGoal(goal){if(dataBusy())throw Error('busy');const next={...s,goal:goal?{...goal,currency:s.currency}:goal};Records.validated(next,Date.now(),langs);s=next;save();render()}
 function smoke(){if(dataBusy())return;const n=Date.now();if(n<smokeLock||n-(s.smokes[s.smokes.length-1]||0)<1500)return;smokeLock=n+1500;
  checkpoint();s.smokes.push(n);save();render()
 }
 function undo(){
  if(dataBusy()||!s.smokes.length)return;
  s.smokes.pop();
  // Same rebuild as app.js: earned/seen/history are recomputed from
  // the remaining smoking history instead of deleting a single key.
  const rebuilt=Records.rebuildAchievements(s,Date.now());
  s.earned=rebuilt.earned;s.seen=rebuilt.seen;s.history=rebuilt.history;
  smokeLock=0;save();render()
 }
 function checkpoint(){
  if(dataBusy())return;
  const st=snapshot();let dirty=false;
  function announce(key,kind,text,at){if(s.seen[key])return;s.seen[key]=true;dirty=true;
   (s.history||=[]).push({key,kind,at:Math.min(at,Date.now()),name:kind==='goal'?s.goal.name:''});
   if(s.flags[kind])achQueue.push({text,kind,key})}
  const newAwards=st.trophies.filter(({key,at})=>at&&!s.earned[key]);
  for(const {key,at} of newAwards){s.earned[key]=at;dirty=true}
  for(const {key,at} of newAwards){
   if(key==='72m'&&!s.seen['trophy-'+key])angelPending=true;
   announce('trophy-'+key,'milestone',key==='72m'?Life.awardName(key,s.lang):Records.awardLabel(key,s.lang),at);
  }
  // Same streakStart-based best key and condition as app.js; the
  // legacy key (max(s.start, streak start)) counts as already seen.
  const bestKey='best-'+st.streakStart;
  if(!s.seen[bestKey]&&s.seen['best-'+st.last]){s.seen[bestKey]=true;dirty=true}
  if(st.priorBest>0&&st.bestStreakSeconds>st.priorBest)announce(bestKey,'best',t('bestReached'),st.bestStreakStart+(st.priorBest+1)*1000);
  if(s.goal&&st.progress>=100)announce('goal-'+s.goal.name+'-'+s.goal.amount,'goal',t('goalReached')+' · '+s.goal.name,Records.goalReachedAt(s,Date.now())??Date.now());
  if(dirty)save();
  if(angelPending&&!document.hidden&&!document.querySelector('dialog[open]')){
   angelPending=false;
   Life.celebrateAngel(context());
  }
  if(achQueue.length&&!document.hidden){
   const items=achQueue.splice(0);
   notify(items.map(i=>i.text).join(' · '));
   // The tag dedups per award, mirroring app.js's stable notification IDs.
   if(typeof Notification!=='undefined'&&Notification.permission==='granted')for(const item of items)try{new Notification(t('appName'),{body:item.text,tag:item.key})}catch{}
  }
 }
 // Same checksum scheme as app.js (SHA-256 with a pure-JS fallback),
 // so trial and production backups are interchangeable. The old
 // FNV-style checksum is still accepted on restore for backups made
 // before this unification.
 function sha256Fallback(bytes){
  const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const H=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const rotr=(x,n)=>(x>>>n)|(x<<(32-n));
  const len=bytes.length;
  const total=Math.ceil((len+9)/64)*64;
  const buf=new Uint8Array(total);buf.set(bytes);buf[len]=0x80;
  const view=new DataView(buf.buffer);
  view.setUint32(total-4,(len*8)>>>0);view.setUint32(total-8,Math.floor(len/0x20000000));
  const w=new Uint32Array(64);
  for(let off=0;off<total;off+=64){
   for(let i=0;i<16;i++)w[i]=view.getUint32(off+i*4);
   for(let i=16;i<64;i++){const s0=rotr(w[i-15],7)^rotr(w[i-15],18)^(w[i-15]>>>3),s1=rotr(w[i-2],17)^rotr(w[i-2],19)^(w[i-2]>>>10);w[i]=(w[i-16]+s0+w[i-7]+s1)>>>0}
   let [a,b,c,d,e,f,g,h]=H;
   for(let i=0;i<64;i++){
    const S1=rotr(e,6)^rotr(e,11)^rotr(e,25),ch=(e&f)^(~e&g),t1=(h+S1+ch+K[i]+w[i])>>>0,S0=rotr(a,2)^rotr(a,13)^rotr(a,22),mj=(a&b)^(a&c)^(b&c),t2=(S0+mj)>>>0;
    h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;
   }
   H[0]=(H[0]+a)>>>0;H[1]=(H[1]+b)>>>0;H[2]=(H[2]+c)>>>0;H[3]=(H[3]+d)>>>0;H[4]=(H[4]+e)>>>0;H[5]=(H[5]+f)>>>0;H[6]=(H[6]+g)>>>0;H[7]=(H[7]+h)>>>0;
  }
  return H.map(x=>x.toString(16).padStart(8,'0')).join('');
 }
 async function sha(data){
  const bytes=new TextEncoder().encode(data);
  if(globalThis.crypto?.subtle){try{return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')}catch{}}
  return sha256Fallback(bytes);
 }
 function legacyChecksum(data){
  let h1=0x811c9dc5,h2=0x01000193;for(let i=0;i<data.length;i++){h1=Math.imul(h1^data.charCodeAt(i),0x01000193)>>>0;h2=Math.imul(h2+data.charCodeAt(i),0x85ebca6b)>>>0}
  return 'fnv:'+h1.toString(16)+'-'+h2.toString(16)+'-'+data.length;
 }
 const MAX_BACKUP_BYTES=20000000,PRE='hitoiki.prerestore';
 async function backup(){if(dataBusy())throw Error('busy');checkpoint();const payload=JSON.stringify(s),data=JSON.stringify({format:'hitoiki-local-2',checksum:await sha(payload),payload});if(new TextEncoder().encode(data).length>MAX_BACKUP_BYTES)throw Error(t('backupTooLarge'));const file=new Blob([data],{type:'application/json'}),url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download='hitoiki-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}
 // Restore mirrors app.js: stash the current data first (verified by
 // read-back; abort when it cannot be stored), then write the backup
 // and confirm by reading it back, rolling back on failure.
 async function stashPrevious(value){
  const current=value??JSON.stringify(s);
  if(current.length>1500000)throw Error('stash-failed');
  localStorage.setItem(PRE,current);
  if(localStorage.getItem(PRE)!==current)throw Error('stash-failed');
 }
 async function readPrevious(){
  try{return localStorage.getItem(PRE)}catch{return null}
 }
 async function restore(file){
  if(dataBusy())throw Error('busy');
  restoring=true;
  try{
   if(file.size>MAX_BACKUP_BYTES)throw Error(t('restore'));
   const b=JSON.parse(await file.text());
   if(b.format!=='hitoiki-local-2'||typeof b.payload!=='string'||(b.checksum!==await sha(b.payload)&&b.checksum!==legacyChecksum(b.payload)))throw Error(t('restore'));
   const next=Records.validated(JSON.parse(b.payload),Date.now(),langs);
   await enqueueStorage(async()=>{
    storageGen++;
    await stashPrevious();
    s=next;needsSetup=false;statKey='';archiveCache={};
    try{localStorage.setItem('hitoiki.setupDone','1')}catch{}
    try{
     await persistNow();
    }catch(error){
     try{const prev=await readPrevious();if(prev){s=Records.validated(JSON.parse(prev),Date.now(),langs);statKey='';archiveCache={};await persistNow()}}catch{}
     throw error;
    }
   });
  }finally{restoring=false}
  render();await refresh();
 }
 async function restorePrevious(){
  if(dataBusy())throw Error('busy');
  restoring=true;
  try{
   const raw=await readPrevious();
   if(!raw)throw Error(t('restore'));
   const prev=Records.validated(JSON.parse(raw),Date.now(),langs);
   await enqueueStorage(async()=>{
    storageGen++;
    const currentRaw=JSON.stringify(s);
    await stashPrevious(currentRaw);
    if(await readPrevious()!==currentRaw)throw Error('stash-failed');
    s=prev;needsSetup=false;statKey='';archiveCache={};
    try{localStorage.setItem('hitoiki.setupDone','1')}catch{}
    try{await persistNow()}
    catch(error){
     try{s=Records.validated(JSON.parse(currentRaw),Date.now(),langs);statKey='';archiveCache={};await persistNow()}catch{}
     throw error;
    }
   });
  }finally{restoring=false}
  render();await refresh();
 }
 function hasPreviousBackup(){
  try{const raw=localStorage.getItem(PRE);if(!raw)return false;Records.validated(JSON.parse(raw),Date.now(),langs);return true}catch{return false}
 }
 async function reset(){
  if(dataBusy())throw Error('busy');
  resetting=true;
  achQueue=[];angelPending=false;
  try{
   storageGen++;
   const localTargets=[K,A,cache,'hitoiki-trial-v1','hitoiki-landscape-v1','hitoiki.auto-update','hitoiki.installed-edition','hitoiki.setupDone',PRE];
   const pattern=/^(hb-|hitoiki[._-](board|nickname|translation|consent|community))/i;
   // Three-state deletion check, same as app.js: 'deleted' only when
   // every target reads back absent; a storage exception is 'unknown'
   // and never counts as deleted.
   const deleteAll=async()=>{
    let unknown=false;
    for(const key of localTargets)try{localStorage.removeItem(key)}catch{unknown=true}
    let keys=[];try{keys=Object.keys(localStorage)}catch{unknown=true}
    for(const key of keys)if(pattern.test(key))try{localStorage.removeItem(key)}catch{unknown=true}
    return unknown;
   };
   const verifyDeleted=async()=>{
    try{
     for(const key of localTargets)if(localStorage.getItem(key)!=null)return 'remaining';
     for(const key of Object.keys(localStorage))if(pattern.test(key))return 'remaining';
     return 'deleted';
    }catch{return 'unknown'}
   };
   // Same lock discipline as app.js: the whole deletion (board erase,
   // record removal, verification — or the sandbox rewrite) runs as
   // one storage-queue operation while resetting stays set, and the
   // lock is only released in finally, after it completes. The
   // closing storageGen bump discards anything queued meanwhile.
   const state=await enqueueStorage(async()=>{
    if(sandbox){
     s=Records.fresh(Date.now(),s.lang);statKey='';archiveCache={};
     await persistNow();
     storageGen++;
     return 'sandbox';
    }
    await api('/api/board',{op:'erase'});
    let unknown=await deleteAll();
    let result=await verifyDeleted();
    if(result==='remaining'){unknown=(await deleteAll())||unknown;result=await verifyDeleted()}
    storageGen++;
    return unknown&&result==='deleted'?'unknown':result;
   });
   if(state==='sandbox'){render();return}
   if(state!=='deleted'){
    // Unconfirmed deletion: keep the current data; finally releases
    // the lock after this notification and render.
    notify(t('backup'));
    render();
    return;
   }
   s=Records.fresh(Date.now(),detect());needsSetup=true;statKey='';archiveCache={};showSetup();
  }finally{resetting=false}
 }
 function lockedRecord(action){
  if(sandbox||!navigator.locks)return action();
  return navigator.locks.request(K,async()=>{
    const stored=read(K,null);
    if(stored){s=stored;statKey='';archiveCache={}}
    return action()
  }).catch(()=>notify(t('backup')))
 }
 async function setOwnerPlan(id,data={}){
  if(remote.ownerTrialToken)await api('/api/admin/action',{op:'test',section:'test',id,data},{'X-CSRF-Token':remote.ownerTrialToken});
  else if(remote.ownerDevice)await api('/api/owner-test',{id,data});
  else throw Error('Owner authentication required');
  await refresh();
  return test().plan||'free';
 }
 function context(){return {s,stats:snapshot(),lang:s.lang,t,money,api,dialog,close,notify,rerender:render,save,config:conf(),paid:paid(),plan:paid()?test().plan:'free',setOwnerPlan:remote.ownerTrialToken||remote.ownerDevice?setOwnerPlan:null,linkOwnerDevice:location.hostname==='hitoiki-trial-lab.lavishpepper4.chatgpt.site'?async code=>{await api('/api/owner-device',{code});await refresh()}:null,ownerDevice:hasRemote&&remote.ownerDevice===true,sceneURL:scene(),smoke:()=>lockedRecord(smoke),undo:()=>lockedRecord(undo),setGoal:g=>lockedRecord(()=>setGoal(g)),appliedAds:eligibleAds,shared:afterShare,days:Math.floor(snapshot().seconds/86400),screenshot:()=>Life.screenshot(context()),rewardScreenshot:()=>Life.rewardScreenshot(context()),changeSettings,backup,restore,reset,restorePrevious,hasPreviousBackup}}
 function adEligible(kind){const c=conf(),tt=test();if(needsSetup||paid()||c.adsPaused||c.testMode===false||!countryMatches(c.adCountry))return false;
  const at=new Date(),installed=new Date(s.first);
  const calendar=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());
  const day=Number(tt.day)||1+Math.floor((calendar(at)-calendar(installed))/Records.DAY);
  return kind==='banner'?c.banner!==false&&c.bannerAds!==false&&day>=(c.bannerDay??1):kind==='launch'?c.launch!==false&&c.startupAds!==false&&day>=(c.launchDay??c.startupDay??8):c.returnAd!==false&&c.returnAds!==false&&day>=(c.returnDay??8)
 }
 function maybeAd(kind){
  if(!hasRemote||!adEligible(kind)||sheet.open)return;
  const now=Date.now(),day=new Date(now).toLocaleDateString('en-CA'),a=sandbox?sandbox.adHistory:read(A,{}),c=conf();
  if(now-(a.last||0)<60000*(c.minIntervalMinutes??120)||(day===a.day?a.n:0)>=(c.dailyCap??2))return;
  const history={last:now,day,n:(a.day===day?a.n:0)+1};
  if(sandbox){sandbox.adHistory=history;save()}else localStorage.setItem(A,JSON.stringify(history));
  dialog(t('ad'),'<div class="trialAd"></div>');$('#fields div').textContent=t('bannerTest')
 }
 function returnedFromShare(){
  if(!shareReturnPending||document.hidden)return;
  shareReturnPending=false;shareLeft=false;
  clearTimeout(adTimer);adTimer=setTimeout(()=>{if(!adEligible('return'))return;if(sheet.open)close();maybeAd('return')},150)
 }
 function afterShare(method){
  shareReturnPending=true;
  if(method==='native')returnedFromShare();
  else shareLeft=document.hidden||!document.hasFocus();
 }
 window.addEventListener('blur',()=>{if(shareReturnPending)shareLeft=true});
 window.addEventListener('focus',()=>{if(shareLeft)returnedFromShare()});
 const iconPaths={home:'M3 10 12 3l9 7v11h-6v-7H9v7H3z',rewards:'M3 9h18v4H3z M5 13v8h14v-8 M12 8v13 M12 8C4 9 4 1 8 3q3 0 4 5c8 1 8-7 4-5q-3 0-4 5',board:'M3 4h18v13H9l-5 4v-4H3z',settings:'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.51a2 2 0 0 1 1-1.73l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',share:'M12 15V2m-5 5 5-5 5 5 M6 10H4v11h16V10h-2'};
 function ico(k){return '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+iconPaths[k]+'"/></svg>'}
 function render(){
  document.documentElement.lang=s.lang;
  const hideHeader=page==='board'||page==='rewards';
  $('.appHead').hidden=hideHeader;$('#app').style.gridTemplateRows=hideHeader?'minmax(0,1fr) auto auto':'';
  document.body.dataset.font=s.font==='arial'?'arial':'normal';main.dataset.page=page;const ctx=context();
  $('.title').textContent=t(page==='home'?'appName':page==='board'?'boardTitle':page);
  $('#brand').style.visibility=page==='home'?'visible':'hidden';const b=$('#share');b.style.visibility=page==='home'&&conf().sharing!==false&&conf().share!==false?'visible':'hidden';b.innerHTML=ico('share');b.setAttribute('aria-label',t('share'));b.onclick=()=>Life.share(context());
  const nav=$('.bottomNav');nav.replaceChildren();for(const k of Object.keys(iconPaths).slice(0,4)){const btn=document.createElement('button');btn.innerHTML=ico(k);const label=document.createElement('span');label.textContent=t(k);btn.append(label);if(page===k)btn.setAttribute('aria-current','page');btn.onclick=()=>{if(page!==k){page=k;render();if(k==='rewards'||Date.now()-lastRefresh>60000)refresh()}};nav.append(btn)}
  const ad=$('.adBanner');ad.hidden=!adEligible('banner');ad.textContent=t('bannerTest');
  if(page==='home'||page==='rewards')Life.render(main,page,ctx);else if(page==='settings')Settings.render(main,ctx);else Community.render(main,ctx);
  sceneKey=ctx.sceneURL;
 }
 function tick(){if(needsSetup||document.hidden||dataBusy())return;checkpoint();const ctx=context();if(sceneKey!==ctx.sceneURL&&page==='home')render();else if(page==='home'||page==='rewards')Life.tick(ctx);const today=new Date().toDateString();if(dayCheck&&today!==dayCheck)refresh();dayCheck=today}
 function showSetup(){
  document.documentElement.lang=s.lang;
  $('.title').textContent=t('appName');
  $('#share').hidden=true;
  Settings.onboard(main,{s,languagePreferences:navigator.languages,complete:async patch=>{
   await finishSetup(patch);$('#share').hidden=false;
  }});
 }
 window.addEventListener('storage',e=>{if(!sandbox&&e.key===K&&e.newValue){try{s=Records.validated(JSON.parse(e.newValue),Date.now(),langs);statKey='';render()}catch{}}});
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){if(shareReturnPending)shareLeft=true;return}
  if(shareLeft)returnedFromShare();
  tick();if(Date.now()-lastRefresh>2000)refresh()
 });
 window.addEventListener('online',refresh);
 if(needsSetup){
  showSetup();
 }else{
  try{save()}catch{notify(t('backup'))}
  render();refresh();
 }
 setInterval(tick,1000);
 // Service Worker is trial-only: the production app (index.html + app.js)
 // and the Android bundle run from bundled files and never register one.
 if('serviceWorker' in navigator)navigator.serviceWorker.register('/offline.js').catch(()=>{});
})();

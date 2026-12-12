'use strict';
(()=>{
 const K='hitoiki.records.2', A='hitoiki.ad.days', cache='hitoiki.public.config', $=s=>document.querySelector(s),main=$('#main'),sheet=$('#sheet');
 const langs=Object.keys(HLang.languages),detect=()=>HLang.detect(navigator.languages),read=(key,defaultValue)=>{try{return JSON.parse(localStorage.getItem(key))??defaultValue}catch{return defaultValue}};
 const saved=read(K,null),legacy=read('hitoiki-trial-v1',null);
 let needsSetup=!saved&&!(legacy?.v===1&&legacy.demo!==true&&Number.isFinite(legacy.start)&&legacy.rates?.length);
 let s=saved||Records.migrate(legacy,Date.now(),detect()),page='home',messageTimer,dayCheck='',opened=false,requestSeq=0,adTimer,hasRemote=false;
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
 function save(){
  archiveCache={};
  if(sandbox){sandbox.record=s;sessionStorage.setItem(sandboxKey,JSON.stringify(sandbox))}
  else {
   try{localStorage.setItem(K,JSON.stringify(s))}
   catch(error){const previous=read(K,null);if(previous){s=previous;statKey='';archiveCache={}}notify(t('backup')+' · '+(error.name||'Storage'));throw error}
  }
  statKey=''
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
   sandbox??={record:structuredClone(s),token:'',adHistory:{}};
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
  const next={...s,lang:patch.lang,currency:patch.currency,start:patch.start,rates:[{...patch.rate,at:patch.start}]};
  const completed=Records.validated(next,now,langs);
  localStorage.setItem(K,JSON.stringify(completed));
  s=completed;needsSetup=false;archiveCache={};statKey='';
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
  const pinned=paid()&&c.find(x=>x.id===s.pinned);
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
 async function changeSettings(patch){
  const oldLang=s.lang,now=Date.now(),next=structuredClone(s);
  for(const k of ['lang','currency','start','flags','pinned','favorites','font'])if(Object.hasOwn(patch,k))next[k]=patch[k];
  if(patch.rate){
   const firstEntry=Object.hasOwn(patch,'start')&&next.start<s.first&&s.rates.length===1&&s.start===s.first&&!s.smokes.length;
   if(firstEntry)next.rates=[{...patch.rate,at:next.start}];
   else next.rates.push({...patch.rate,at:now})
  }
  if(next.start>now)throw Error(t('startDate'));
  Records.validated(next,now,langs);s=next;save();render();if(s.lang!==oldLang)await refresh()
 }
 function setGoal(goal){const next={...s,goal};Records.validated(next,Date.now(),langs);s=next;save();render()}
 function smoke(){const n=Date.now();if(n<smokeLock||n-(s.smokes.at(-1)||0)<1500)return;smokeLock=n+1500;
  checkpoint();s.smokes.push(n);save();render()
 }
 function undo(){if(!s.smokes.length)return;const bad=s.smokes.pop();delete s.seen['best-'+bad];if(s.history)s.history=s.history.filter(e=>e.key!=='best-'+bad);smokeLock=0;save();render()}
 function checkpoint(){
  const st=snapshot();let dirty=false;
  function announce(key,kind,text){if(s.seen[key])return;s.seen[key]=true;dirty=true;
   const at=kind==='milestone'?st.earned[key.slice(7)]:kind==='best'?st.last+(st.priorBest+1)*1000:Date.now();
   (s.history||=[]).push({key,kind,at:Math.min(at,Date.now()),name:kind==='goal'?s.goal.name:''});
   if(s.flags[kind])achQueue.push(text)}
  const newAwards=st.trophies.filter(({key,at})=>at&&!s.earned[key]);
  for(const {key,at} of newAwards){s.earned[key]=at;dirty=true}
  for(const {key} of newAwards){
   if(key==='72m'&&!s.seen['trophy-'+key])angelPending=true;
   announce('trophy-'+key,'milestone',key==='72m'?Life.awardName(key,s.lang):Records.awardLabel(key,s.lang));
  }
  if(st.priorBest>0&&st.seconds>st.priorBest)announce('best-'+st.last,'best',t('bestReached'));
  if(s.goal&&st.progress>=100)announce('goal-'+s.goal.name+'-'+s.goal.amount,'goal',t('goalReached')+' · '+s.goal.name);
  if(dirty)save();
  if(angelPending&&!document.hidden&&!document.querySelector('dialog[open]')){
   angelPending=false;
   Life.celebrateAngel(context());
  }
  if(achQueue.length&&!document.hidden){const text=achQueue.splice(0).join(' · ');notify(text);if(typeof Notification!=='undefined'&&Notification.permission==='granted')try{new Notification(t('appName'),{body:text})}catch{}}
 }
 async function sha(data){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data))),n=>n.toString(16).padStart(2,'0')).join('')}
 async function backup(){checkpoint();const payload=JSON.stringify(s),file=new Blob([JSON.stringify({format:'hitoiki-local-2',checksum:await sha(payload),payload})],{type:'application/json'}),url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download='hitoiki-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}
 async function restore(file){if(file.size>5000000)throw Error(t('restore'));const b=JSON.parse(await file.text());if(b.format!=='hitoiki-local-2'||typeof b.payload!=='string'||b.checksum!==await sha(b.payload))throw Error(t('restore'));const next=Records.validated(JSON.parse(b.payload),Date.now(),langs);next.first=Math.min(next.first,s.first);s=next;save();render();await refresh()}
 async function reset(){if(sandbox){s=Records.fresh(Date.now(),s.lang);save();render();return}await api('/api/board',{op:'erase'});for(const key of [K,A,cache,'hitoiki-trial-v1','hitoiki-landscape-v1','hitoiki.auto-update','hitoiki.installed-edition'])localStorage.removeItem(key);for(const key of Object.keys(localStorage))if(/^(hb-|hitoiki[._-](board|nickname|translation|consent|community))/i.test(key))localStorage.removeItem(key);s=Records.fresh(Date.now(),detect());save();render()}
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
 function context(){return {s,stats:snapshot(),lang:s.lang,t,money,api,dialog,close,notify,rerender:render,save,config:conf(),paid:paid(),plan:paid()?test().plan:'free',setOwnerPlan:remote.ownerTrialToken||remote.ownerDevice?setOwnerPlan:null,linkOwnerDevice:location.hostname==='hitoiki-trial-lab.lavishpepper4.chatgpt.site'?async code=>{await api('/api/owner-device',{code});await refresh()}:null,ownerDevice:hasRemote&&remote.ownerDevice===true,sceneURL:scene(),smoke:()=>lockedRecord(smoke),undo:()=>lockedRecord(undo),setGoal:g=>lockedRecord(()=>setGoal(g)),appliedAds:eligibleAds,shared:afterShare,days:Math.floor(snapshot().seconds/86400),screenshot:()=>Life.screenshot(context()),rewardScreenshot:()=>Life.rewardScreenshot(context()),changeSettings,backup,restore,reset}}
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
  dialog(t('ad'),'<div class="trialAd"></div>');$('#fields div').textContent=t('banner')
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
  const ad=$('.adBanner');ad.hidden=!adEligible('banner');ad.textContent=t('banner');
  if(page==='home'||page==='rewards')Life.render(main,page,ctx);else if(page==='settings')Settings.render(main,ctx);else Community.render(main,ctx);
  sceneKey=ctx.sceneURL;
 }
 function tick(){if(needsSetup||document.hidden)return;checkpoint();const ctx=context();if(sceneKey!==ctx.sceneURL&&page==='home')render();else if(page==='home'||page==='rewards')Life.tick(ctx);const today=new Date().toDateString();if(dayCheck&&today!==dayCheck)refresh();dayCheck=today}
 window.addEventListener('storage',e=>{if(!sandbox&&e.key===K&&e.newValue){try{s=Records.validated(JSON.parse(e.newValue),Date.now(),langs);statKey='';render()}catch{}}});
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){if(shareReturnPending)shareLeft=true;return}
  if(shareLeft)returnedFromShare();
  tick();if(Date.now()-lastRefresh>2000)refresh()
 });
 window.addEventListener('online',refresh);
 if(needsSetup){
  document.documentElement.lang=s.lang;
  $('.title').textContent=t('appName');
  $('#share').hidden=true;
  Settings.onboard(main,{s,languagePreferences:navigator.languages,complete:async patch=>{
   await finishSetup(patch);$('#share').hidden=false;
  }});
 }else{
  try{save()}catch{notify(t('backup'))}
  render();refresh();
 }
 setInterval(tick,1000);
 if('serviceWorker' in navigator)navigator.serviceWorker.register('/offline.js').catch(()=>{});
})();

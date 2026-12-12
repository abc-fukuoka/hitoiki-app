'use strict';
(()=>{
 const K='hitoiki.records.2', A='hitoiki.ad.days', cache='hitoiki.public.config', $=s=>document.querySelector(s),main=$('#main'),sheet=$('#sheet');
 const langs=Object.keys(HLang.languages),detect=()=>HLang.detect(navigator.languages),read=(key,defaultValue)=>{try{return JSON.parse(localStorage.getItem(key))??defaultValue}catch{return defaultValue}};
 const saved=read(K,null),legacy=read('hitoiki-trial-v1',null);
 let needsSetup=!saved&&!(legacy?.v===1&&legacy.demo!==true&&Number.isFinite(legacy.start)&&legacy.rates?.length);
 let s=saved||Records.migrate(legacy,Date.now(),detect()),page='home',messageTimer,dayCheck='',opened=false;
 const basics=sceneNames.flatMap((name,i)=>['morning','day','evening','night'].map(phase=>{const id=String(i+1).padStart(3,'0')+'-'+phase;return {id,phase,name,url:'/scenes/'+id+'.webp'}}));
 let lastRefresh = 0, archiveCache = {}, angelPending = false;
 let autoId='',timePhase='',sceneKey='',smokeLock=0,clockStats,statKey='',achQueue=[];
 const SUPPORT_EMAIL='hitoiki@muse.ai';
 const cap=()=>globalThis.Capacitor?.Plugins||{};
 const paid=()=>true,conf=()=>({catalog:basics,notices:[],board:false,sharing:true,support:false});
 const t=(key,vars)=>HLang.t(s.lang,key,vars);
 const money=v=>new Intl.NumberFormat(s.lang,{style:'currency',currency:s.currency,maximumFractionDigits:s.currency==='JPY'?0:2}).format(v||0);
 function notify(txt){const a=$('#toast');a.textContent=txt;a.hidden=false;clearTimeout(messageTimer);messageTimer=setTimeout(()=>a.hidden=true,3500)}
 function save(){
  archiveCache={};
  try{localStorage.setItem(K,JSON.stringify(s))}
  catch(error){const previous=read(K,null);if(previous){s=previous;statKey='';archiveCache={}}notify(t('backup')+' · '+(error.name||'Storage'));throw error}
  try{cap().Preferences?.set({key:K,value:JSON.stringify(s)})}catch{}
  statKey=''
 }
 async function notifyNative(text){
  const ln=cap().LocalNotifications;
  if(ln){try{const perm=await ln.checkPermissions();if(perm.display!=='granted')return;await ln.schedule({notifications:[{id:Date.now()%2147483647,title:t('appName'),body:text,schedule:{at:new Date(Date.now()+1000)}}]})}catch{}return}
  if(typeof Notification!=='undefined'&&Notification.permission==='granted')try{new Notification(t('appName'),{body:text})}catch{}
 }
 async function requestNotifyPermission(){
  const ln=cap().LocalNotifications;
  if(ln){try{await ln.requestPermissions()}catch{}return}
  if(typeof Notification!=='undefined'&&Notification.permission==='default'){try{await Notification.requestPermission()}catch{}}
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
 async function api(){throw Error(t('networkError'))}
 async function refresh(){lastRefresh=Date.now();opened=true;render()}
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
 function eligibleAds(){return []}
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
  if(achQueue.length&&!document.hidden){const text=achQueue.splice(0).join(' · ');notify(text);notifyNative(text)}
 }
 async function sha(data){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data))),n=>n.toString(16).padStart(2,'0')).join('')}
 async function backup(){checkpoint();const payload=JSON.stringify(s),data=JSON.stringify({format:'hitoiki-local-2',checksum:await sha(payload),payload}),name='hitoiki-'+new Date().toISOString().slice(0,10)+'.json';const fs=cap().Filesystem,sh=cap().Share;if(fs&&sh){try{const written=await fs.writeFile({path:name,data,directory:'CACHE',encoding:'utf8'});await sh.share({title:t('backup'),files:[written.uri]});return}catch{}}const file=new Blob([data],{type:'application/json'}),url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}
 async function restore(file){if(file.size>5000000)throw Error(t('restore'));const b=JSON.parse(await file.text());if(b.format!=='hitoiki-local-2'||typeof b.payload!=='string'||b.checksum!==await sha(b.payload))throw Error(t('restore'));const next=Records.validated(JSON.parse(b.payload),Date.now(),langs);next.first=Math.min(next.first,s.first);s=next;save();render();await refresh()}
 async function reset(){for(const key of [K,A,cache,'hitoiki-trial-v1','hitoiki-landscape-v1','hitoiki.auto-update','hitoiki.installed-edition'])localStorage.removeItem(key);for(const key of Object.keys(localStorage))if(/^(hb-|hitoiki[._-](board|nickname|translation|consent|community))/i.test(key))localStorage.removeItem(key);try{await cap().Preferences?.remove({key:K})}catch{}s=Records.fresh(Date.now(),detect());needsSetup=true;statKey='';archiveCache={};save();showSetup()}
 function lockedRecord(action){
  if(!navigator.locks)return action();
  return navigator.locks.request(K,async()=>{
    const stored=read(K,null);
    if(stored){s=stored;statKey='';archiveCache={}}
    return action()
  }).catch(()=>notify(t('backup')))
 }
 function context(){return {s,stats:snapshot(),lang:s.lang,t,money,api,dialog,close,notify,rerender:render,save,config:conf(),paid:true,plan:'free',setOwnerPlan:null,linkOwnerDevice:null,ownerDevice:false,sceneURL:scene(),smoke:()=>lockedRecord(smoke),undo:()=>lockedRecord(undo),setGoal:g=>lockedRecord(()=>setGoal(g)),appliedAds:eligibleAds,shared:afterShare,days:Math.floor(snapshot().seconds/86400),screenshot:()=>Life.screenshot(context()),rewardScreenshot:()=>Life.rewardScreenshot(context()),changeSettings,backup,restore,reset,requestNotifyPermission,supportEmail:SUPPORT_EMAIL}}
 function adEligible(){return false}
 function afterShare(){}
 const iconPaths={home:'M3 10 12 3l9 7v11h-6v-7H9v7H3z',rewards:'M3 9h18v4H3z M5 13v8h14v-8 M12 8v13 M12 8C4 9 4 1 8 3q3 0 4 5c8 1 8-7 4-5q-3 0-4 5',board:'M3 4h18v13H9l-5 4v-4H3z',settings:'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.51a2 2 0 0 1 1-1.73l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',share:'M12 15V2m-5 5 5-5 5 5 M6 10H4v11h16V10h-2'};
 function ico(k){return '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+iconPaths[k]+'"/></svg>'}
 function render(){
  if(needsSetup){showSetup();return}
  document.documentElement.lang=s.lang;
  const hideHeader=page==='board'||page==='rewards';
  $('.appHead').hidden=hideHeader;$('#app').style.gridTemplateRows=hideHeader?'minmax(0,1fr) auto auto':'';
  document.body.dataset.font=s.font==='arial'?'arial':'normal';main.dataset.page=page;const ctx=context();
  $('.title').textContent=t(page==='home'?'appName':page==='board'?'boardTitle':page);
  $('#brand').style.visibility=page==='home'?'visible':'hidden';const b=$('#share');b.style.visibility=page==='home'&&conf().sharing!==false&&conf().share!==false?'visible':'hidden';b.innerHTML=ico('share');b.setAttribute('aria-label',t('share'));b.onclick=()=>Life.share(context());
  const nav=$('.bottomNav');nav.replaceChildren();for(const k of ['home','rewards','settings']){const btn=document.createElement('button');btn.innerHTML=ico(k);const label=document.createElement('span');label.textContent=t(k);btn.append(label);if(page===k)btn.setAttribute('aria-current','page');btn.onclick=()=>{if(page!==k){page=k;render();if(k==='rewards'||Date.now()-lastRefresh>60000)refresh()}};nav.append(btn)}
  const ad=$('.adBanner');ad.hidden=!adEligible('banner');ad.textContent=t('banner');
  if(page==='home'||page==='rewards')Life.render(main,page,ctx);else Settings.render(main,ctx);
  sceneKey=ctx.sceneURL;
 }
 function tick(){if(needsSetup||document.hidden)return;checkpoint();const ctx=context();if(sceneKey!==ctx.sceneURL&&page==='home')render();else if(page==='home'||page==='rewards')Life.tick(ctx);const today=new Date().toDateString();if(dayCheck&&today!==dayCheck)refresh();dayCheck=today}
 window.addEventListener('storage',e=>{if(e.key===K&&e.newValue){try{s=Records.validated(JSON.parse(e.newValue),Date.now(),langs);statKey='';render()}catch{}}});
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden)return;
  tick();if(Date.now()-lastRefresh>2000)refresh()
 });
 window.addEventListener('online',refresh);
 function showSetup(){
   document.documentElement.lang=s.lang;
   $('.title').textContent=t('appName');
   $('#share').hidden=true;
   Settings.onboard(main,{s,languagePreferences:navigator.languages,complete:async patch=>{
    await finishSetup(patch);$('#share').hidden=false;
   }});
 }
 async function boot(){
  if(!saved){try{const pref=await cap().Preferences?.get({key:K});if(pref?.value){const restored=Records.validated(JSON.parse(pref.value),Date.now(),langs);s=restored;needsSetup=false;localStorage.setItem(K,JSON.stringify(restored))}}catch{}}
  if(needsSetup){
   showSetup();
  }else{
   try{save()}catch{notify(t('backup'))}
   render();refresh();
  }
 }
 boot();
 setInterval(tick,1000);

})();

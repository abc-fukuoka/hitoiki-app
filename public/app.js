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
 const conf=()=>({catalog:basics,notices:[],board:false,sharing:true,support:true});
 const EK='hitoiki.entitlement';
 const storeCfg=()=>globalThis.HitoikiStoreConfig||{};
 let entitlement=(()=>{const e=read(EK,null);return e&&['monthly','lifetime'].includes(e.plan)?{plan:e.plan,expiresAt:Number(e.expiresAt)||0}:{plan:'free',expiresAt:0}})();
 const paid=()=>entitlement.plan==='lifetime'||(entitlement.plan==='monthly'&&entitlement.expiresAt>Date.now());
 const planOf=()=>paid()?entitlement.plan:'free';
 function setEntitlement(next){
  const clean={plan:['monthly','lifetime'].includes(next?.plan)?next.plan:'free',expiresAt:Number(next?.expiresAt)||0};
  const changed=clean.plan!==entitlement.plan||clean.expiresAt!==entitlement.expiresAt;
  entitlement=clean;
  try{localStorage.setItem(EK,JSON.stringify(clean))}catch{}
  try{cap().Preferences?.set({key:EK,value:JSON.stringify(clean)})}catch{}
  if(changed&&!needsSetup)render();
 }
 function billing(){
  const rc=cap().Purchases;
  const rcKey=(()=>{const k=storeCfg().revenueCatApiKey;if(typeof k==='string')return k;const platform=globalThis.Capacitor?.getPlatform?.()||'android';return k?.[platform]||''})();
  if(rc&&rcKey){
   const entId=storeCfg().entitlementId||'premium';
   const fromInfo=info=>{const e=info?.entitlements?.active?.[entId];if(!e)return{plan:'free',expiresAt:0};return{plan:String(e.productIdentifier||'').includes('lifetime')?'lifetime':'monthly',expiresAt:e.expirationDate?Date.parse(e.expirationDate)||0:0}};
   let productCache=null;
   async function fetchProducts(){const p=storeCfg().products||{};const ids=[p.monthly,p.lifetime,...(p.support||[])].filter(Boolean);const r=await rc.getProducts({productIdentifiers:ids});productCache=r.products||[];return productCache}
   return{
    async init(){await rc.configure({apiKey:rcKey})},
    async getEntitlement(){const r=await rc.getCustomerInfo();return fromInfo(r.customerInfo)},
    async getProducts(){const list=await fetchProducts();return list.map(x=>({id:x.identifier,priceText:x.priceString||'',price:x.price,currency:x.currencyCode}))},
    async purchase(productId){const list=productCache||await fetchProducts();const product=list.find(x=>x.identifier===productId);if(!product)throw Error('unavailable');const r=await rc.purchaseStoreProduct({product});return fromInfo(r.customerInfo)},
    async restore(){const r=await rc.restorePurchases();return fromInfo(r.customerInfo)}
   }
  }
  return cap().HitoikiBilling||null;
 }
 let billingReady=null;
 function billingInit(){if(!billingReady){const b=billing();billingReady=b?(async()=>{try{await b.init?.();setEntitlement(await b.getEntitlement())}catch{}})():Promise.resolve()}return billingReady}
 async function getProducts(){const b=billing();if(!b)return null;await billingInit();try{return await b.getProducts()}catch{return null}}
 async function purchase(productId){const b=billing();if(!b)throw Error('unavailable');await billingInit();const e=await b.purchase(productId);setEntitlement(e);return e}
 async function restorePurchases(){const b=billing();if(!b)throw Error('unavailable');await billingInit();const e=await b.restore();setEntitlement(e);return e}
 const ADCFG={bannerDay:1,launchDay:1,returnDay:1,minIntervalMinutes:1,dailyCap:999};
 let adsReady=null,shareReturnPending=false,shareReturnAt=0;
 function safeAreaBottom(){try{const probe=document.createElement('div');probe.style.cssText='position:fixed;bottom:0;height:env(safe-area-inset-bottom,0px);visibility:hidden';document.body.append(probe);const h=probe.offsetHeight||0;probe.remove();return h}catch{return 0}}
 function adsPlugin(){
  const admob=cap().AdMob;
  if(admob){
   const platform=globalThis.Capacitor?.getPlatform?.()||'android';
   const ids=(storeCfg().admob||{})[platform]||(storeCfg().admob||{}).android||{};
   return{
    async init(){
     await admob.initialize({initializeForTesting:!storeCfg().admobProduction});
     try{const info=await admob.requestConsentInfo();if(info?.isConsentFormAvailable&&info.status==='REQUIRED')await admob.showConsentForm()}catch{}
    },
    async showBanner(){await admob.showBanner({adId:ids.banner,adSize:'ADAPTIVE_BANNER',position:'BOTTOM_CENTER',margin:safeAreaBottom()})},
    async hideBanner(){try{await admob.removeBanner()}catch{try{await admob.hideBanner()}catch{}}},
    async showInterstitial(){await admob.prepareInterstitial({adId:ids.interstitial});await admob.showInterstitial();return true},
    async showPrivacyOptions(){await admob.showPrivacyOptionsForm()},
    async privacyOptionsRequired(){try{const info=await admob.requestConsentInfo();return info?.privacyOptionsRequirementStatus==='REQUIRED'}catch{return false}}
   }
  }
  return cap().HitoikiAds||null;
 }
 function adsInit(){if(!adsReady){const a=adsPlugin();adsReady=a?(async()=>{try{await a.init()}catch{}})():Promise.resolve()}return adsReady}
 function adDay(){const cal=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());return 1+Math.floor((cal(new Date())-cal(new Date(s.first)))/Records.DAY)}
 function adEligible(kind){if(needsSetup||paid()||!adsPlugin())return false;const day=adDay();return kind==='banner'?day>=ADCFG.bannerDay:kind==='launch'?day>=ADCFG.launchDay:day>=ADCFG.returnDay}
 async function maybeInterstitial(kind){
  if(!adEligible(kind)||sheet.open||document.hidden)return;
  const now=Date.now(),day=new Date(now).toLocaleDateString('en-CA'),a=read(A,{});
  if(now-(a.last||0)<60000*ADCFG.minIntervalMinutes||(day===a.day?a.n:0)>=ADCFG.dailyCap)return;
  const ads=adsPlugin();if(!ads)return;
  try{await adsInit();const shown=await ads.showInterstitial(kind);if(shown)localStorage.setItem(A,JSON.stringify({last:now,day,n:(a.day===day?a.n:0)+1}))}catch{}
 }
 function updateBanner(){
  const el=$('.adBanner');if(!el)return;
  const show=adEligible('banner');
  el.hidden=!show;el.textContent=show?t('banner'):'';
  const ads=adsPlugin();if(!ads)return;
  if(show)adsInit().then(()=>ads.showBanner()).catch(()=>{});
  else ads.hideBanner().catch(()=>{});
 }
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
  if(paid()&&s.pinned==='custom'&&s.pinnedPhoto)return s.pinnedPhoto;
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
 let affiliateItems=[];try{affiliateItems=JSON.parse(localStorage.getItem('hitoiki.affiliate')||'[]')}catch{}
 function eligibleAds(){return Array.isArray(affiliateItems)?affiliateItems:[]}
 async function loadAffiliate(){try{const r=await fetch('https://abc-fukuoka.github.io/affiliate.json',{cache:'no-store'});if(!r.ok)return;const j=await r.json();const items=Array.isArray(j)?j:(j.items||[]);affiliateItems=items.filter(a=>a&&a.id&&(a.url||a.affiliateURL));localStorage.setItem('hitoiki.affiliate',JSON.stringify(affiliateItems));if(page==='rewards')render()}catch{}}
 async function changeSettings(patch){
  const oldLang=s.lang,now=Date.now(),next=structuredClone(s);
  for(const k of ['lang','currency','start','flags','pinned','pinnedPhoto','favorites','font'])if(Object.hasOwn(patch,k))next[k]=patch[k];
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
 function context(){return {s,stats:snapshot(),lang:s.lang,t,money,api,dialog,close,notify,rerender:render,save,config:conf(),paid:paid(),plan:planOf(),entitlement:{...entitlement},setOwnerPlan:null,linkOwnerDevice:null,ownerDevice:false,sceneURL:scene(),smoke:()=>lockedRecord(smoke),undo:()=>lockedRecord(undo),setGoal:g=>lockedRecord(()=>setGoal(g)),appliedAds:eligibleAds,shared:afterShare,days:Math.floor(snapshot().seconds/86400),screenshot:()=>Life.screenshot(context()),rewardScreenshot:()=>Life.rewardScreenshot(context()),changeSettings,backup,restore,reset,requestNotifyPermission,supportEmail:SUPPORT_EMAIL,storeCfg:storeCfg(),billingAvailable:!!billing(),getProducts,purchase,restorePurchases,adsAvailable:!!adsPlugin(),showAdPrivacyOptions:async()=>{const a=adsPlugin();if(a)await a.showPrivacyOptions()},adPrivacyRequired:async()=>{const a=adsPlugin();return a?a.privacyOptionsRequired():false},_ad:{eligible:adEligible,maybe:maybeInterstitial,day:adDay}}}
 function afterShare(){shareReturnPending=true;shareReturnAt=Date.now()}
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
  updateBanner();
  if(page==='home'||page==='rewards')Life.render(main,page,ctx);else Settings.render(main,ctx);
  sceneKey=ctx.sceneURL;
 }
 function tick(){if(needsSetup||document.hidden)return;checkpoint();const ctx=context();if(sceneKey!==ctx.sceneURL&&page==='home')render();else if(page==='home'||page==='rewards')Life.tick(ctx);const today=new Date().toDateString();if(dayCheck&&today!==dayCheck)refresh();dayCheck=today}
 window.addEventListener('storage',e=>{if(e.key===K&&e.newValue){try{s=Records.validated(JSON.parse(e.newValue),Date.now(),langs);statKey='';render()}catch{}}});
 let hiddenAt=0;
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){hiddenAt=Date.now();return}
  tick();if(Date.now()-lastRefresh>2000)refresh();
  if(shareReturnPending&&Date.now()-shareReturnAt>3000){shareReturnPending=false;setTimeout(()=>maybeInterstitial('return'),400)}
  else if(hiddenAt&&Date.now()-hiddenAt>10000)setTimeout(()=>maybeInterstitial('launch'),400);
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
  if(!read(EK,null)){try{const pref=await cap().Preferences?.get({key:EK});if(pref?.value)setEntitlement(JSON.parse(pref.value))}catch{}}
  if(needsSetup){
   showSetup();
  }else{
   try{save()}catch{notify(t('backup'))}
   render();refresh();
   billingInit();loadAffiliate();
   setTimeout(()=>maybeInterstitial('launch'),1200);
  }
 }
 boot();
 setInterval(tick,1000);

})();

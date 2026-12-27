'use strict';
(()=>{
 const K='hitoiki.records.2', A='hitoiki.ad.days', cache='hitoiki.public.config', $=s=>document.querySelector(s),main=$('#main'),sheet=$('#sheet');
 const langs=Object.keys(HLang.languages),detect=()=>HLang.detect(navigator.languages),read=(key,defaultValue)=>{try{return JSON.parse(localStorage.getItem(key))??defaultValue}catch{return defaultValue}};
 const saved=read(K,null),legacy=read('hitoiki-trial-v1',null);
 const legacyValid=!!(legacy?.v===1&&legacy.demo!==true&&Number.isFinite(legacy.start)&&legacy.rates?.length);
 const wasSetupDone=(()=>{try{return localStorage.getItem('hitoiki.setupDone')==='1'}catch{return false}})();
 let localCandidate=null;try{if(saved)localCandidate=Records.validated(saved,Date.now(),langs)}catch{localCandidate=null}
 let needsSetup=!localCandidate&&!legacyValid;
 let s=localCandidate||(legacyValid?Records.migrate(legacy,Date.now(),detect()):Records.fresh(Date.now(),detect())),page='home',messageTimer,dayCheck='',opened=false;
 const basics=sceneNames.flatMap((name,i)=>['morning','day','evening','night'].map(phase=>{const id=String(i+1).padStart(3,'0')+'-'+phase;return {id,phase,name,url:'/scenes/'+id+'.webp'}}));
 let lastRefresh = 0, archiveCache = {}, angelPending = false;
 let autoId='',timePhase='',sceneKey='',smokeLock=0,clockStats,statKey='',achQueue=[];
 const SUPPORT_EMAIL='hitoiki@muse.ai';
 const cap=()=>globalThis.Capacitor?.Plugins||{};
 // Compatibility fallbacks for older WebViews (structuredClone /
 // Object.hasOwn / Array.prototype.at may be missing).
 const hasOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 const cloneData=v=>typeof structuredClone==='function'?structuredClone(v):JSON.parse(JSON.stringify(v));
 const lastItem=list=>list&&list.length?list[list.length-1]:undefined;
 const conf=()=>({catalog:basics,notices:[],board:false,sharing:true,support:true});
 const EK='hitoiki.entitlement';
 const storeCfg=()=>globalThis.HitoikiStoreConfig||{};
 // Monthly subscription and lifetime ownership are tracked independently;
 // when both are owned, lifetime takes precedence for display while the
 // monthly subscription stays visible for cancellation management.
 // Strict entitlement validation: a response must carry at least one
 // authoritative field with the right type (boolean lifetime /
 // monthlyActive, or a valid plan string). Empty objects and malformed
 // payloads throw so callers keep the 'unknown' state instead of
 // silently dropping the user to free.
 function cleanEntitlement(next){
  if(!next||typeof next!=='object'||Array.isArray(next))throw Error('invalid-entitlement');
  const hasLifetime=typeof next.lifetime==='boolean';
  const hasMonthly=typeof next.monthlyActive==='boolean';
  const hasPlan=typeof next.plan==='string'&&['free','monthly','lifetime'].includes(next.plan);
  if(!hasLifetime&&!hasMonthly&&!hasPlan)throw Error('invalid-entitlement');
  if(next.lifetime!=null&&!hasLifetime)throw Error('invalid-entitlement');
  if(next.monthlyActive!=null&&!hasMonthly)throw Error('invalid-entitlement');
  if(next.plan!=null&&!hasPlan)throw Error('invalid-entitlement');
  // Contradictory payloads (e.g. lifetime:true with plan:'free') are
  // rejected outright instead of being resolved by precedence.
  if(hasPlan&&hasLifetime&&(next.plan==='lifetime')!==next.lifetime)throw Error('invalid-entitlement');
  if(hasPlan&&hasMonthly&&next.monthlyActive&&next.plan==='free')throw Error('invalid-entitlement');
  if(hasPlan&&hasMonthly&&!next.monthlyActive&&next.plan==='monthly')throw Error('invalid-entitlement');
  const numField=v=>{if(v==null)return 0;const n=Number(v);if(!Number.isFinite(n)||n<0)throw Error('invalid-entitlement');return n};
  const lifetime=hasLifetime?next.lifetime:next.plan==='lifetime';
  const monthlyActive=hasMonthly?next.monthlyActive:next.plan==='monthly';
  const monthlyExpiresAt=next.monthlyExpiresAt!=null?numField(next.monthlyExpiresAt):(next.plan==='monthly'?numField(next.expiresAt):0);
  const plan=lifetime?'lifetime':monthlyActive?'monthly':'free';
  return{plan,lifetime,monthlyActive,monthlyExpiresAt,expiresAt:lifetime?0:monthlyExpiresAt,fetchedAt:numField(next.fetchedAt),lastTransactionId:typeof next.lastTransactionId==='string'?next.lastTransactionId:''};
 }
 // Product identifiers may arrive as "productId:basePlanId"; match on the
 // product part everywhere (price fetch, price display, purchase result).
 function matchProductId(pid,target){
  if(!pid||!target)return false;
  const id=String(pid);
  return id===target||id.split(':')[0]===target;
 }
 function normalizeProductId(pid){return String(pid||'').split(':')[0]}
 let entitlement;
 try{entitlement=cleanEntitlement(read(EK,null))}catch{entitlement={plan:'free',lifetime:false,monthlyActive:false,monthlyExpiresAt:0,expiresAt:0,fetchedAt:0,lastTransactionId:''}}
 // 'unknown' until a fetch succeeds this session; a failed fetch never
 // flips the state to free. Ads require the confirmed 'free' state.
 let entitlementState='unknown',entitlementGen=0,entitlementRetryTimer=null,lastEntitlementFetch=0;
 // The current native build must not grant premium from editable WebView caches.
 const storePaid=()=> (!cap().HitoikiInvite||storeConfirmed)&&(entitlement.lifetime||(entitlement.monthlyActive&&entitlement.monthlyExpiresAt>Date.now()));
 let storeConfirmed=false,inviteChecked=!globalThis.HitoikiInvite||!cap().HitoikiInvite;
 const invite=globalThis.HitoikiInvite?.create(cap().HitoikiInvite,status=>{
  if(status.status!=='checking')inviteChecked=true;
  confirmEntitlementState();
  if(!needsSetup&&!dataBusy())render();
 });
 const inviteNow=()=>invite?.snapshot()||{status:'unsupported',active:false,stored:false};
 const paid=()=>storePaid()||!!invite?.active();
 const planOf=()=>invite?.active()||storePaid()&&entitlement.lifetime?'lifetime':storePaid()?'monthly':'free';
 async function refreshInvite(){
  if(!invite||!cap().HitoikiInvite)return inviteNow();
  let result=await invite.refresh();
  if(result.status==='checking'&&!document.hidden)result=await invite.refresh();
  return result;
 }
 // The retry timer is owned here: a fresh refresh supersedes a pending
 // retry, an applied result makes it unnecessary, and reset / page
 // hide cancel it outright. Scheduling always goes through
 // scheduleEntitlementRetry so two retries can never stack up.
 function clearEntitlementRetry(){if(entitlementRetryTimer){clearTimeout(entitlementRetryTimer);entitlementRetryTimer=null}}
 function scheduleEntitlementRetry(){
  clearEntitlementRetry();
  entitlementRetryTimer=setTimeout(()=>{entitlementRetryTimer=null;if(!document.hidden)refreshEntitlement()},30000);
 }
 // Generation issuing lives only in this section: refreshEntitlement
 // takes the next generation for its fetch, and applyEntitlement
 // applies a purchase/restore result as the newest generation. No
 // caller touches entitlementGen directly.
 function nextEntitlementGen(){return ++entitlementGen}
 function applyEntitlement(next){return setEntitlement(next,nextEntitlementGen())}
 // Every asynchronous entitlement result carries the generation it was
 // issued under. A result older than the newest applied generation is
 // dropped here, so no async path (refresh, purchase, restore, late
 // bridge results) can overwrite fresher state with a stale response.
 // A null generation is the initial cached load at boot: it applies
 // without touching the generation or the fetched-at stamp.
 function setEntitlement(next,gen){
  if(gen!=null&&gen<entitlementGen)return false;
  const clean=cleanEntitlement(next);
  if(gen!=null){entitlementGen=gen;clean.fetchedAt=Date.now();clearEntitlementRetry()}
  const changed=clean.plan!==entitlement.plan||clean.lifetime!==entitlement.lifetime||clean.monthlyActive!==entitlement.monthlyActive||clean.monthlyExpiresAt!==entitlement.monthlyExpiresAt;
  entitlement=clean;
  try{localStorage.setItem(EK,JSON.stringify(clean))}catch{}
  try{cap().Preferences?.set({key:EK,value:JSON.stringify(clean)})}catch{}
  // Update the confirmed state before rendering. Otherwise a rewards
  // render triggered by a purchase still sees the previous ad eligibility.
  if(gen!=null)storeConfirmed=true;
  const stateChanged=gen!=null&&confirmEntitlementState();
  if((changed||stateChanged)&&!needsSetup&&!dataBusy())render();
  return true;
 }
 function confirmEntitlementState(){
  const next=invite?.active()?'paid':!storeConfirmed||!inviteChecked?'unknown':storePaid()?'paid':'free';
  if(entitlementState===next)return false;
  entitlementState=next;
  try{if(next==='free'){preloadAppOpen()}else{cancelAppOpenLoadRetry();closeAppOpenWindow()}updateBanner()}catch{}
  return true;
 }
 function billing(){
  const rc=cap().Purchases;
  const rcKey=(()=>{const k=storeCfg().revenueCatApiKey;if(typeof k==='string')return k;const platform=globalThis.Capacitor?.getPlatform?.()||'android';return k?.[platform]||''})();
  if(rc&&rcKey){
   const entId=storeCfg().entitlementId||'premium';
   const matchProduct=matchProductId;
   const fromInfo=info=>{
    // A missing/malformed customer info is a failed fetch, never a
    // free-plan entitlement.
    if(!info||typeof info!=='object'||Array.isArray(info))throw Error('invalid-entitlement');
    if(!info.entitlements||typeof info.entitlements!=='object')throw Error('invalid-entitlement');
    const p=storeCfg().products||{},subs=Array.isArray(info.activeSubscriptions)?info.activeSubscriptions:[],e=info.entitlements.active?.[entId];
    const monthlyActive=subs.some(id=>matchProduct(id,p.monthly))||matchProduct(e?.productIdentifier,p.monthly);
    const lifetime=matchProduct(e?.productIdentifier,p.lifetime);
    const expirations=info.allExpirationDates&&typeof info.allExpirationDates==='object'?info.allExpirationDates:{};
    let monthlyExpiresAt=0;
    for(const [id,when] of Object.entries(expirations))if(matchProduct(id,p.monthly))monthlyExpiresAt=Date.parse(when)||0;
    if(!monthlyExpiresAt&&matchProduct(e?.productIdentifier,p.monthly)&&e?.expirationDate)monthlyExpiresAt=Date.parse(e.expirationDate)||0;
    return{lifetime,monthlyActive,monthlyExpiresAt,lastTransactionId:typeof e?.latestPurchaseDate==='string'?e.latestPurchaseDate:''}
   };
   let productCache=null;
   async function fetchProducts(){const p=storeCfg().products||{},subs=[p.monthly].filter(Boolean),nons=[p.lifetime,...(p.support||[])].filter(Boolean);let list=[];if(subs.length){const r=await rc.getProducts({productIdentifiers:subs,type:'SUBSCRIPTION'});list=list.concat(r.products||[])}if(nons.length){const r=await rc.getProducts({productIdentifiers:nons,type:'NON_SUBSCRIPTION'});list=list.concat(r.products||[])}productCache=list;return productCache}
   return{
    async init(){await rc.configure({apiKey:rcKey})},
    async getEntitlement(){const r=await rc.getCustomerInfo();return fromInfo(r.customerInfo)},
    async getProducts(){const list=await fetchProducts();return list.map(x=>({id:x.identifier,priceText:x.priceString||'',price:x.price,currency:x.currencyCode}))},
    async purchase(productId,requestId){const list=productCache||await fetchProducts();const product=list.find(x=>matchProduct(x.identifier,productId));if(!product)throw Error('unavailable');const r=await rc.purchaseStoreProduct({product});const ent=fromInfo(r.customerInfo);ent.transactionId=r?.transaction?.transactionIdentifier||r?.transaction?.id||'';ent.productId=r?.productIdentifier||product.identifier||'';ent.state='completed';ent.requestId=requestId;return ent},
    async restore(requestId){const r=await rc.restorePurchases();const ent=fromInfo(r.customerInfo);ent.requestId=requestId;return ent}
   }
  }
  return cap().HitoikiBilling||null;
 }
 let billingReady=null,purchaseBusy=false,purchaseSeq=0,purchasePendingCheck=false;
 // Purchase request IDs combine the time, a per-session counter and
 // random bits, so an ID issued before an app restart can never
 // collide with one issued after it (late native results are judged
 // by ID, possibly across restarts of the confirmation flow).
 function nextPurchaseRequestId(){
  let rand='';
  try{const buf=new Uint8Array(6);crypto.getRandomValues(buf);rand=[...buf].map(b=>b.toString(16).padStart(2,'0')).join('')}catch{rand=Math.floor(Math.random()*1e12).toString(36)}
  return 'p'+Date.now().toString(36)+'-'+(++purchaseSeq)+'-'+rand;
 }
 // While a purchase/restore result is being confirmed, purchaseConfirm
 // holds the flow state; purchasePendingCheck mirrors it for the UI.
 // lastPurchaseOutcome records the settled determination so the plan
 // screen can judge support purchases (consumables) by their own
 // transaction instead of by entitlement.
 let purchaseConfirm=null,lastPurchaseOutcome=null;
 function billingInit(){if(!billingReady){const b=billing();if(!b){billingReady=Promise.resolve()}else billingReady=(async()=>{try{await b.init?.()}catch{billingReady=null;throw Error('billing-init-failed')}})()}return billingReady}
 // Generation guard: only the newest refresh may apply its result, so a
 // slow stale response can never overwrite a fresher one. Failures keep
 // the last confirmed state and retry with backoff; they never mark the
 // user as free.
 async function refreshEntitlement(){
  const b=billing();if(!b){storeConfirmed=true;confirmEntitlementState();return entitlement}
  // A new fetch supersedes any pending retry; a failure of this fetch
  // schedules a fresh one below. A successful apply clears it again
  // inside setEntitlement.
  clearEntitlementRetry();
  const gen=nextEntitlementGen();lastEntitlementFetch=Date.now();
  try{
   await billingInit();
   const next=await b.getEntitlement();
   setEntitlement(next,gen);
  }catch{
   if(gen===entitlementGen)scheduleEntitlementRetry();
  }
  return entitlement;
 }
 async function getProducts(){
  const b=billing();if(!b)return null;
  try{
   await billingInit();
   const list=await b.getProducts();
   if(!Array.isArray(list))return list;
   // Normalize identifiers once here (drop any ":basePlanId" suffix) so
   // price display and purchase matching all use the same product ID.
   return list.map(x=>x&&typeof x==='object'?{...x,id:normalizeProductId(x.id||x.identifier||x.productId||''),rawId:x.id||x.identifier||''}:x);
  }catch{return null}
 }
 function withTimeout(promise){return Promise.race([promise,new Promise((_,reject)=>setTimeout(()=>reject(Error('timeout')),120000))])}
 // A purchase/restore result is only ever judged when it carries the
 // request ID of the call that issued it. A missing, mismatched, or
 // wrongly-typed ID means the result cannot be attributed to this
 // purchase and must never count as success on any path.
 function validRequestId(e,requestId){
  if(!e||typeof e!=='object')return false;
  const id=e.requestId;
  if(typeof id!=='number'&&typeof id!=='string')return false;
  return String(id)===String(requestId);
 }
 // Support (consumable) purchases are judged per transaction: the result
 // must carry the matching request ID, a matching product ID, a
 // transaction ID, and an explicit completed state. Anything else is
 // unverified — never a success.
 function verifySupportResult(e,productId,requestId){
  if(!e||typeof e!=='object')throw Error('unverified');
  if(e.cancelled||e.state==='cancelled'||e.state==='canceled')throw Error('cancelled');
  if(!validRequestId(e,requestId))throw Error('unverified');
  const pid=e.productId||e.productIdentifier||'';
  if(!pid||!matchProductId(pid,productId))throw Error('unverified');
  const tx=e.transactionId||e.transactionIdentifier||'';
  if(!tx)throw Error('unverified');
  if(!e.state||!['completed','purchased','success','succeeded'].includes(String(e.state).toLowerCase()))throw Error('unverified');
  return String(tx);
 }
 function entitlementConfirms(kind,startedAt){
  if(entitlement.fetchedAt<startedAt-2000)return false;
  if(kind==='lifetime')return entitlement.lifetime;
  if(kind==='monthly')return entitlement.monthlyActive&&entitlement.monthlyExpiresAt>Date.now();
  return paid();
 }
 // Confirmation after a purchase/restore timeout (or an unconfirmed
 // immediate result). The verifying state is held until the outcome is
 // determined — a successful entitlement fetch alone never ends it:
 //  - monthly/lifetime: success when a post-start fetch confirms the
 //    entitlement; failure when the raw call settles as an error and a
 //    final fetch still does not confirm, or at the deadline.
 //  - support: success only from the raw call's verified transaction
 //    (including a late bridge result recorded by request ID); a
 //    timeout without that proof is a failure, never a success.
 //  - restore: settled when a post-start fetch succeeds (the plan may
 //    legitimately be free) or the raw call resolves validly.
 // New purchases are refused while a confirmation is running.
 let purchaseCheckTimer=null;
 // Purchases whose confirmation hit the 5-minute deadline keep a
 // per-request-ID watcher: a native result that arrives afterwards
 // (recorded by the bridge under its request ID, or a raw promise
 // settling late) is still judged, updates the entitlement, and
 // reaches the user as a toast. Watchers are keyed by request ID,
 // so a later purchase never overwrites an earlier one's sink.
 let latePurchaseWatchers=new Map();
 async function processLatePurchaseResult(watcher,settled){
  if(!settled.ok)return; // determined failure: already reported at the deadline
  const e=settled.value;
  if(!validRequestId(e,watcher.requestId))return;
  if(watcher.kind==='support'){
   let tx;try{tx=verifySupportResult(e,watcher.productId,watcher.requestId)}catch{return}
   await refreshEntitlement();
   lastPurchaseOutcome={kind:'support',productId:watcher.productId,status:'success',transactionId:tx,at:Date.now()};
   notify(t('supportThanks'));if(!needsSetup)render();return;
  }
  try{applyEntitlement(e)}catch{return}
  await refreshEntitlement();
  if(watcher.kind==='restore'){
   lastPurchaseOutcome={kind:'restore',productId:'',status:'success',transactionId:'',at:Date.now()};
   notify(t(paid()?'restoreDone':'restoreNone'));
  }else{
   if(!entitlementConfirms(watcher.kind,watcher.startedAt))return;
   lastPurchaseOutcome={kind:watcher.kind,productId:watcher.productId,status:'success',transactionId:'',at:Date.now()};
   notify(t('purchaseThanks'));
  }
  if(!needsSetup)render();
 }
 function settleLateWatcher(state,settled){
  const watcher=latePurchaseWatchers.get(state.requestId);
  if(!watcher)return;
  latePurchaseWatchers.delete(state.requestId);
  processLatePurchaseResult(watcher,settled).catch(()=>{});
 }
 function checkLatePurchaseWatchers(){
  if(!latePurchaseWatchers.size)return;
  const now=Date.now();
  for(const [requestId,watcher] of [...latePurchaseWatchers]){
   if(now>watcher.expiresAt){latePurchaseWatchers.delete(requestId);continue}
   let r=null;
   try{const map=globalThis.__hitoikiPurchaseResults;r=map&&map[requestId];if(r)delete map[requestId]}catch{}
   if(r)settleLateWatcher(watcher,r.error?{ok:false,error:Error(String(r.error))}:{ok:true,value:r});
  }
 }
 function startPurchaseConfirmation(flow){
  purchasePendingCheck=true;
  const state={...flow,rawSettled:null,deadline:flow.startedAt+5*60*1000};
  purchaseConfirm=state;
  if(purchaseCheckTimer)clearTimeout(purchaseCheckTimer);
  const finish=(outcome,watchLate)=>{
   if(purchaseConfirm!==state)return;
   purchaseConfirm=null;purchasePendingCheck=false;
   if(purchaseCheckTimer){clearTimeout(purchaseCheckTimer);purchaseCheckTimer=null}
   lastPurchaseOutcome={kind:state.kind,productId:state.productId||'',status:outcome.status,transactionId:outcome.transactionId||'',at:Date.now()};
   if(watchLate)latePurchaseWatchers.set(state.requestId,{kind:state.kind,productId:state.productId||'',requestId:state.requestId,startedAt:state.startedAt,expiresAt:Date.now()+24*60*60*1000});
   if(!needsSetup)render();
  };
  const lateBridgeResult=()=>{
   try{const map=globalThis.__hitoikiPurchaseResults;const r=map&&map[state.requestId];if(r){delete map[state.requestId];return r}}catch{}
   return null;
  };
  const evaluate=async(final)=>{
   if(purchaseConfirm!==state)return;
   const late=lateBridgeResult();
   if(late&&!state.rawSettled)state.rawSettled=late.error?{ok:false,error:Error(String(late.error))}:{ok:true,value:late};
   const raw=state.rawSettled;
   if(raw&&raw.ok){
    const e=raw.value;
    if(!validRequestId(e,state.requestId)){
     // Unattributable result: never a success. Support purchases have
     // no other proof and fail here; plan purchases and restores keep
     // verifying against entitlement fetches until the deadline.
     if(state.kind==='support'){finish({status:e&&(e.cancelled||e.state==='cancelled'||e.state==='canceled')?'cancelled':'failed'});return}
    }else if(state.kind==='support'){
     try{const tx=verifySupportResult(e,state.productId,state.requestId);await refreshEntitlement();finish({status:'success',transactionId:tx});return}
     catch(error){finish({status:error?.message==='cancelled'?'cancelled':'failed'});return}
    }else{
     let applied=false;
     try{applied=applyEntitlement(e)}catch{}
     if(state.kind==='restore'&&applied){finish({status:'success'});return}
     if(state.kind!=='restore'&&entitlementConfirms(state.kind,state.startedAt)){finish({status:'success'});return}
    }
   }
   if(state.kind!=='support'&&state.kind!=='restore'&&entitlementConfirms(state.kind,state.startedAt)){finish({status:'success'});return}
   // A restore settles on a fetch that completed during this
   // confirmation — a fetch from before the restore started cannot
   // prove what the restore synced.
   if(state.kind==='restore'&&state.refreshed&&entitlementState!=='unknown'){finish({status:'success'});return}
   if(raw&&!raw.ok){
    const msg=String(raw.error?.message||'');
    if(msg!=='timeout'){
     // The raw call determined an error; one final fetch decides
     // whether the purchase still went through (plan purchases only).
     if(state.kind==='monthly'||state.kind==='lifetime'){
      await refreshEntitlement();
      if(entitlementConfirms(state.kind,state.startedAt)){finish({status:'success'});return}
     }
     finish({status:/cancel/i.test(msg)?'cancelled':'failed'});return;
    }
   }
   if(final){finish({status:'failed'},true);return}
   if(purchaseCheckTimer)clearTimeout(purchaseCheckTimer);
   purchaseCheckTimer=setTimeout(step,8000);
  };
  const step=async()=>{
   if(purchaseConfirm!==state)return;
   const before=entitlement;
   await refreshEntitlement();
   // refreshEntitlement returns the cached object on failure. Only a
   // successfully applied response can confirm this restore attempt.
   state.refreshed=entitlement!==before;
   await evaluate(Date.now()>=state.deadline);
  };
  if(state.rawPromise){
   state.rawPromise.then(
    value=>{if(!state.rawSettled)state.rawSettled={ok:true,value};if(purchaseConfirm===state)evaluate(false);else settleLateWatcher(state,{ok:true,value})},
    error=>{if(!state.rawSettled)state.rawSettled={ok:false,error};if(purchaseConfirm===state)evaluate(false);else settleLateWatcher(state,{ok:false,error})}
   );
  }
  // The first confirmation poll waits a few seconds instead of firing
  // a network fetch immediately: the raw call settling (handled above)
  // is new information, but an instant poll right after a timeout
  // only wastes a request, especially while offline.
  purchaseCheckTimer=setTimeout(step,3000);
 }
 async function purchase(productId){
  if(purchaseBusy||purchaseConfirm)throw Error('busy');
  const b=billing();if(!b)throw Error('unavailable');
  purchaseBusy=true;updateBanner();
  const requestId=nextPurchaseRequestId();
  const startedAt=Date.now();
  const p=storeCfg().products||{};
  const kind=productId===p.lifetime?'lifetime':productId===p.monthly?'monthly':(p.support||[]).includes(productId)?'support':'monthly';
  try{
   await billingInit();
   const raw=b.purchase(productId,requestId);
   let e;
   try{e=await withTimeout(raw)}
   catch(error){
    if(error?.message==='timeout'){
     // A timeout is neither success nor failure: stay in the
     // verifying state until the outcome is determined, and report
     // that state to the caller as a result instead of an exception.
     startPurchaseConfirmation({kind,productId,requestId,startedAt,rawPromise:raw});
     return {status:'verifying',kind,productId};
    }
    throw error;
   }
   if(!validRequestId(e,requestId)){
    // The result cannot be attributed to this purchase. Support
    // purchases fail outright; plan purchases keep verifying against
    // entitlement fetches, which are independent proof.
    if(kind==='support')throw Error('unverified');
    startPurchaseConfirmation({kind,productId,requestId,startedAt,rawPromise:Promise.resolve(e)});
    return {status:'verifying',kind,productId};
   }
   if(kind==='support'){
    const tx=verifySupportResult(e,productId,requestId);
    await refreshEntitlement();
    lastPurchaseOutcome={kind,productId,status:'success',transactionId:tx,at:Date.now()};
    return {...entitlement,supportVerified:true,transactionId:tx,productId};
   }
   applyEntitlement(e);
   if(!entitlementConfirms(kind,startedAt)){
    await refreshEntitlement();
    if(!entitlementConfirms(kind,startedAt)){
     startPurchaseConfirmation({kind,productId,requestId,startedAt,rawPromise:Promise.resolve(e)});
     return {status:'verifying',kind,productId};
    }
   }
   lastPurchaseOutcome={kind,productId,status:'success',transactionId:'',at:Date.now()};
   return entitlement;
  }finally{purchaseBusy=false;updateBanner()}
 }
 async function restorePurchases(){
  if(purchaseBusy||purchaseConfirm)throw Error('busy');
  const b=billing();if(!b)throw Error('unavailable');
  purchaseBusy=true;updateBanner();
  const requestId=nextPurchaseRequestId();
  const startedAt=Date.now();
  try{
   await billingInit();
   const raw=b.restore(requestId);
   let e;
   try{e=await withTimeout(raw)}
   catch(error){
    if(error?.message==='timeout'){
     startPurchaseConfirmation({kind:'restore',productId:'',requestId,startedAt,rawPromise:raw});
     return {status:'verifying',kind:'restore',productId:''};
    }
    throw error;
   }
   if(!validRequestId(e,requestId)){
    // Same rule as purchases: an unattributable restore result is
    // not a success; verification continues against fresh fetches.
    startPurchaseConfirmation({kind:'restore',productId:'',requestId,startedAt,rawPromise:Promise.resolve(e)});
    return {status:'verifying',kind:'restore',productId:''};
   }
   applyEntitlement(e);
   lastPurchaseOutcome={kind:'restore',productId:'',status:'success',transactionId:'',at:Date.now()};
   return entitlement;
  }finally{purchaseBusy=false;updateBanner()}
 }
 const ADCFG={bannerDay:1,launchDay:1,returnDay:1,minIntervalMinutes:3,dailyCap:999};
 let adsReady=null,shareReturnPending=false,shareReturnAt=0,consentOk=false,adShowing=false,bannerShown=false,lastBannerMargin=0,visibleSeconds=0,videoShown=false,videoAttempting=false,videoAttempts=0;
 // The 1-minute video becomes eligible after 60 visible seconds but is
 // only shown at a natural break (navigation, returning home, closing a
 // dialog, finishing a share). App Open ads are preloaded and shown
 // only when ready inside the launch window (see below).
 let videoReady=false,appOpenReady=false,appOpenPreloading=false;
// App Open load state for the settings debug line: a device
// screenshot must show whether the launch ad was ready, still
// loading, or failed (and why), instead of a bare ready/none.
let appOpenState='idle',appOpenError='',appOpenErrorMessage='',appOpenLoadedAt=0;
const APPOPEN_EXPIRY_MS=4*60*60*1000;
function hasFreshAppOpen(){if(appOpenReady&&(Date.now()<appOpenLoadedAt||Date.now()-appOpenLoadedAt>=APPOPEN_EXPIRY_MS)){appOpenReady=false;appOpenLoadedAt=0;appOpenState='idle';appOpenError='expired'}return appOpenReady}
// Last show failure, kept separately: a failed show is followed by
// a fresh preload, which would otherwise overwrite the reason
// before anyone can read it on the debug line.
let appOpenShowError='',appOpenShowErrorMessage='',appOpenLastLoadError='',appOpenLastLoadErrorMessage='',appOpenPresentationId=null,appOpenLastShownAt=0,appOpenBlock='';
// Launch-ad window: the App Open ad may be shown after boot for
// up to 8 seconds, but only while the user has not interacted
// yet. A load that finishes after the old 2.5s boot wait (the
// common case on real networks) still counts; any tap/keypress
// closes the window so the ad never pops over active use.
const LAUNCH_AD_WINDOW_MS=8000;
let launchStartedAt=0,launchWindowOpen=false,launchAdAttempted=false,userInteracted=false,lastUserInteractionAt=0;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function launchWindowActive(){return launchWindowOpen&&!userInteracted&&Date.now()-launchStartedAt<=LAUNCH_AD_WINDOW_MS}
// The ad decision keeps its existing deadline and interaction guard.
// Home renders immediately; this window does not create a title screen.
let appOpenWindow=null,appOpenWindowTimer=null,appOpenWindowDeadline=0;
function closeAppOpenWindow(){
 if(appOpenWindowTimer!==null)clearTimeout(appOpenWindowTimer);appOpenWindowTimer=null;
 if(appOpenWindow){appOpenWindow=null;try{updateBanner()}catch{}}
}
function openAppOpenWindow(deadline){
 if(Date.now()>=deadline)return false;
 closeAppOpenWindow();
 appOpenWindow={deadline};appOpenWindowDeadline=deadline;
 appOpenWindowTimer=setTimeout(closeAppOpenWindow,Math.max(0,deadline-Date.now()));
 updateBanner();return true;
}
function noteUserInteraction(){userInteracted=true;lastUserInteractionAt=Date.now();closeAppOpenWindow()}
function appOpenWindowActive(){return !!appOpenWindow&&Date.now()<appOpenWindowDeadline}
function launchMayStart(){const a=read(A,{});return wasSetupDone&&!!adsPlugin()&&!needsSetup&&!paid()&&!purchaseBusy&&!document.hidden&&!document.querySelector('dialog[open]')&&!dataBusy()&&Date.now()-(a.last||0)>=60000*ADCFG.minIntervalMinutes}
window.addEventListener('pointerdown',noteUserInteraction,{capture:true,passive:true});
window.addEventListener('touchstart',noteUserInteraction,{capture:true,passive:true});
window.addEventListener('keydown',noteUserInteraction,{capture:true});
 function safeAreaBottom(){try{const probe=document.createElement('div');probe.style.cssText='position:fixed;bottom:0;height:env(safe-area-inset-bottom,0px);visibility:hidden';document.body.append(probe);const h=probe.offsetHeight||0;probe.remove();return h}catch{return 0}}
 // The banner is below the navigation, flush with the native bottom.
 function bannerBottomMargin(){return globalThis.Capacitor?.getPlatform?.()==='ios'?-safeAreaBottom():0} // iOS plugin anchors to safe area; negative margin puts banner flush with physical bottom
 let bannerSizePlugin=null,bannerSizePending=null;
 async function installBannerSizeListener(admob){
  if(typeof admob.addListener!=='function')return;
  if(bannerSizePlugin===admob)return bannerSizePending;
  bannerSizePlugin=admob;
  bannerSizePending=(async()=>{
   try{await admob.addListener('bannerAdSizeChanged',size=>{
    const height=size?.height;
    if(typeof height!=='number'||!Number.isFinite(height)||height<0||height>1000||(height>0&&height<30))return;
    const spacer=$('.adBanner');if(spacer){spacer.style.height=Math.ceil(height)+'px';spacer.style.minHeight=Math.ceil(height)+'px'}
   })}catch{bannerSizePlugin=null}
  })();
  return bannerSizePending;
 }
 // App Open load/show results from the native side are dispatched
 // by request ID (window.__hitoikiAppOpenLoad(loaded, requestId,
 // code, message) / window.__hitoikiAppOpen(shown, requestId,
 // code, message)), so a slow result from an earlier attempt can
 // never settle a later one. Readiness is only ever the native
 // load callback confirming success — the presence of a show API
 // never counts as loaded. Failures carry the SDK error code
 // (no-fill=3, invalid request=1, network=2; -1 for native-side
 // failures) so the debug line shows load-error:3 instead of a
 // bare false. A callback without a code (older native builds)
 // still settles as callback-false.
 const appOpenLoadCallbacks=new Map(),appOpenShowCallbacks=new Map();
 function installAppOpenDispatchers(){
  globalThis.__hitoikiAppOpenLoad=(loaded,rid,code,message)=>{const cb=appOpenLoadCallbacks.get(String(rid));if(cb){appOpenLoadCallbacks.delete(String(rid));cb(loaded===true||loaded==='true',code,message)}};
  globalThis.__hitoikiAppOpen=(shown,rid,code,message)=>{const cb=appOpenShowCallbacks.get(String(rid));if(cb){appOpenShowCallbacks.delete(String(rid));cb(shown===true||shown==='true',code,message)}};
  globalThis.__hitoikiAppOpenDismissed=rid=>{if(String(rid)===appOpenPresentationId){appOpenPresentationId=null;updateBanner()}};
 }
 function appOpenNativeCallDetailed(invoke,callbacks,prefix,timeoutMs){
  const errKind=prefix&&prefix.includes('load')?'load-error':'show-error';
  return new Promise(resolve=>{
   const rid=prefix+'-'+Date.now().toString(36)+'-'+Math.floor(Math.random()*1e9).toString(36);
   const timer=setTimeout(()=>{callbacks.delete(rid);resolve({ok:false,reason:'timeout',code:null,message:''})},timeoutMs);
   callbacks.set(rid,(v,code,message)=>{
    clearTimeout(timer);
    if(v===true)return resolve({ok:true,reason:'',code:0,message:''});
    const n=Number(code),hasCode=code!==undefined&&code!==null&&code!==''&&Number.isFinite(n);
    resolve({ok:false,reason:hasCode?`${errKind}:${n}`:'callback-false',code:hasCode?n:null,message:typeof message==='string'?message.slice(0,240):''});
   });
   try{const r=invoke(rid);if(r&&typeof r.catch==='function')r.catch(e=>{callbacks.delete(rid);clearTimeout(timer);resolve({ok:false,reason:'exception',code:null,message:String(e?.message||e||'').slice(0,240)})})}
   catch(e){callbacks.delete(rid);clearTimeout(timer);resolve({ok:false,reason:'exception',code:null,message:String(e?.message||e||'').slice(0,240)})}
  });
 }
 function appOpenNativeCall(invoke,callbacks,prefix,timeoutMs){
  return appOpenNativeCallDetailed(invoke,callbacks,prefix,timeoutMs).then(r=>r.ok);
 }
 // UMP consent gate. Ads may be requested only when the consent
 // state allows it (canRequestAds, or OBTAINED / NOT_REQUIRED when
 // the plugin does not report canRequestAds). A transient consent
 // info failure (network, UNKNOWN status) is retried once before
 // giving up for this attempt; adsInit resets on failure so a
 // later render retries again. A REQUIRED state that remains
 // after the form keeps ads blocked.
 function consentOkFromInfo(info){
  if(typeof info?.canRequestAds==='boolean')return info.canRequestAds;
  return info?.status==='OBTAINED'||info?.status==='NOT_REQUIRED';
 }
 // Crash guards: a marker is stored right before a native step
 // that could kill the process (UMP consent form, App Open show)
 // and cleared when the step returns. If the process died during
 // the step, the marker survives and the step is skipped for 24h,
 // so the app always opens and only that ad step stays off.
 // The marker carries the version/build that wrote it: a marker
 // from another build never guards this one, so updating the app
 // always retries the step instead of inheriting a previous
 // build's crash. Legacy markers (a bare timestamp from before
 // versioning) count as another build's.
 const FORM_MARK='hitoiki.consentFormPending',APPOPEN_MARK='hitoiki.appOpenPending';
 const FALLBACK_BUILD_ID='dev';
 let appVersionId=null,appVersionPromise=null;
 function syncBuildId(){const b=storeCfg().buildId;return typeof b==='string'&&b?b:FALLBACK_BUILD_ID}
 // The version identity for crash markers: the generated build ID,
 // else the native versionCode from Capacitor's App plugin,
 // else a constant (web/tests). Resolved once and cached;
 // gating paths await it so a marker is never judged against
 // a provisional identity.
 function ensureAppVersion(){
  if(appVersionId)return Promise.resolve(appVersionId);
  // A versionCode may remain 4 for multiple local builds. Prefer the
  // generated build identity so a previous build's marker cannot linger.
  const buildId=storeCfg().buildId;if(typeof buildId==='string'&&buildId)return Promise.resolve(appVersionId=buildId);
  if(!appVersionPromise){
   appVersionPromise=(async()=>{
    try{
     const app=cap().App;
     if(app&&typeof app.getInfo==='function'){
      const info=await Promise.race([app.getInfo(),sleep(2000).then(()=>null)]);
      const id=info&&(info.build??info.version);
      if(id!==undefined&&id!==null&&String(id))return appVersionId=String(id);
     }
    }catch{}
    return appVersionId=syncBuildId();
   })();
  }
  return appVersionPromise;
 }
 ensureAppVersion();
 function currentVersionId(){return appVersionId||syncBuildId()}
 function readCrashMark(key){
  try{
   const raw=localStorage.getItem(key);if(!raw)return null;
   try{const m=JSON.parse(raw);if(m&&typeof m==='object'&&+m.t)return{t:+m.t,v:m.v===undefined||m.v===null?'':String(m.v)}}catch{}
   const t=+raw;return t?{t,v:''}:null;
  }catch{return null}
 }
 function crashGuardActive(key){
  const m=readCrashMark(key);if(!m)return false;
  if(m.v!==currentVersionId()){if(appVersionId)clearCrashMark(key);return false}
  if(Date.now()-m.t>=86400000){clearCrashMark(key);return false}
  return true;
 }
 function formCrashGuardActive(){return crashGuardActive(FORM_MARK)}
 function appOpenCrashGuardActive(){return crashGuardActive(APPOPEN_MARK)}
 async function setCrashMark(key){await ensureAppVersion();try{localStorage.setItem(key,JSON.stringify({t:Date.now(),v:currentVersionId()}))}catch{}}
 function clearCrashMark(key){try{localStorage.removeItem(key)}catch{}}
 async function fetchConsentOk(admob){
  for(let attempt=0;attempt<2;attempt++){
   try{
    let info=await admob.requestConsentInfo();
    if(info?.isConsentFormAvailable&&info.status==='REQUIRED'){
     await ensureAppVersion();
     if(formCrashGuardActive())return false;
     await setCrashMark(FORM_MARK);
     try{await admob.showConsentForm()}finally{clearCrashMark(FORM_MARK)}
     info=await admob.requestConsentInfo();
    }
    if(info?.status==='UNKNOWN'&&attempt===0){await new Promise(r=>setTimeout(r,300));continue}
    return consentOkFromInfo(info);
   }catch{
    if(attempt===0){await new Promise(r=>setTimeout(r,300));continue}
    return false;
   }
  }
  return false;
 }
 function adsPlugin(){
  const admob=cap().AdMob;
  if(admob){
   const platform=globalThis.Capacitor?.getPlatform?.()||'android';
   const ids=(storeCfg().admob||{})[platform]||(storeCfg().admob||{}).android||{};
   return{
    async init(){
     // Subscribe before showing a native adaptive banner. A fixed HTML
     // spacer can otherwise leave taller ads covering the navigation.
     await installBannerSizeListener(admob);
     await admob.initialize({initializeForTesting:!storeCfg().admobProduction});
     consentOk=await fetchConsentOk(admob);
    },
    async showBanner(){if(!consentOk)return;await admob.showBanner({adId:ids.banner,adSize:'ADAPTIVE_BANNER',position:'BOTTOM_CENTER',margin:bannerBottomMargin()})},
    async hideBanner(){try{await admob.removeBanner()}catch{try{await admob.hideBanner()}catch{}}},
    async showInterstitial(kind,beforeShow){if(!consentOk)return false;await admob.prepareInterstitial({adId:kind==='video'?(ids.interstitialVideo||ids.interstitial):ids.interstitial});if(beforeShow&&!beforeShow())return false;await admob.showInterstitial();return true},
    // App Open goes through the custom native plugin when present
    // (Android shipping build): real SDK load/show with request-ID
    // callbacks. The community plugin's App Open methods are the
    // fallback only on non-Android platforms, with a loaded check.
    async preloadAppOpen(){
     if(!consentOk)return {ok:false,reason:'no-consent'};
     if(!ids.appOpen)return {ok:false,reason:'no-unit'};
     if(!/^ca-app-pub-\d+\/\d+$/.test(ids.appOpen))return {ok:false,reason:'invalid-unit',message:'Expected an App Open ad unit ID, not an app ID'};
     if(storeCfg().admobProduction&&ids.appOpen.startsWith('ca-app-pub-3940256099942544/'))return {ok:false,reason:'test-unit-in-production'};
     const native=cap().HitoikiAppOpen;
     if(native&&typeof native.preloadAppOpenWithRequest==='function'){
      installAppOpenDispatchers();
      return appOpenNativeCallDetailed(rid=>native.preloadAppOpenWithRequest({adId:ids.appOpen,requestId:rid}),appOpenLoadCallbacks,'appopen-load',45000);
     }
     if(platform==='android'&&storeCfg().admobProduction)return {ok:false,reason:'native-plugin-unavailable',message:'HitoikiAppOpen plugin not registered or missing preload method'};
     if(typeof admob.loadAppOpen!=='function'||typeof admob.showAppOpen!=='function')return {ok:false,reason:'unsupported'};
     try{await admob.loadAppOpen({adId:ids.appOpen})}catch(e){return {ok:false,reason:typeof e?.code==='number'?`load-error:${e.code}`:'load-error',message:String(e?.message||'').slice(0,120)}}
     const loaded=await admob.isAppOpenLoaded();return loaded?.value===true?{ok:true,reason:''}:{ok:false,reason:'not-loaded'};
    },
    async showAppOpen(beforeShow,deadlineMs){
     if(!consentOk||!ids.appOpen)return false;
     await ensureAppVersion();
     if(appOpenCrashGuardActive()){appOpenState='failed';appOpenError='appopen-guard';return false}
     const native=cap().HitoikiAppOpen;
     if(native&&typeof native.showAppOpenWithRequest==='function'){
      installAppOpenDispatchers();
      if(beforeShow&&!beforeShow())return false;
      await setCrashMark(APPOPEN_MARK);
      try{
       if(beforeShow&&!beforeShow())return false;
       if(typeof native.isAppOpenLoaded==='function'&&(await native.isAppOpenLoaded())?.value!==true){appOpenShowError='show-error:not-loaded';return false}
       if(beforeShow&&!beforeShow())return false;
       let thisPresentation=null;
       const r=await appOpenNativeCallDetailed(rid=>{thisPresentation=rid;if(typeof native.isAppOpenShowing==='function')appOpenPresentationId=rid;return native.showAppOpenWithRequest({requestId:rid,deadlineMs:String(deadlineMs)})},appOpenShowCallbacks,'appopen',30000);
       if(!r.ok&&appOpenPresentationId===thisPresentation)appOpenPresentationId=null;
       // Keep the show failure reason for the debug line; the
       // preload that follows a failed show must not erase it.
       appOpenShowError=r.ok?'':r.reason;appOpenShowErrorMessage=r.ok?'':(r.message||'');
       return r.ok;
      }
      finally{clearCrashMark(APPOPEN_MARK)}
     }
     if(platform==='android'&&storeCfg().admobProduction){appOpenShowError='native-plugin-unavailable';return false}
     if(typeof admob.showAppOpen!=='function')return false;
     if(typeof admob.isAppOpenLoaded==='function'){const loaded=await admob.isAppOpenLoaded();if(loaded?.value!==true){appOpenShowError='show-error:not-loaded';return false}}
     if(beforeShow&&!beforeShow())return false;
     await setCrashMark(APPOPEN_MARK);
     try{if(beforeShow&&!beforeShow())return false;await admob.showAppOpen();appOpenShowError='';appOpenShowErrorMessage='';return true}
     catch{appOpenShowError='show-error:exception';appOpenShowErrorMessage='';return false}
     finally{clearCrashMark(APPOPEN_MARK)}
    },
    async showPrivacyOptions(){await admob.showPrivacyOptionsForm()},
    async privacyOptionsRequired(){try{const info=await admob.requestConsentInfo();return info?.privacyOptionsRequirementStatus==='REQUIRED'}catch{return false}}
   }
  }
  const bridge=cap().HitoikiAds;
  if(bridge)return{
   async init(){await bridge.init?.();consentOk=typeof bridge.canRequestAds==='function'?bridge.canRequestAds()===true:false},
   async showBanner(){await bridge.showBanner?.()},
   async hideBanner(){await bridge.hideBanner?.()},
   async showInterstitial(kind,beforeShow){if(beforeShow&&!beforeShow())return false;return bridge.showInterstitial(kind)},
   async preloadAppOpen(){if(typeof bridge.preloadAppOpen!=='function')return {ok:false,reason:'unsupported'};const r=await bridge.preloadAppOpen();return r===true?{ok:true,reason:''}:r&&typeof r==='object'?r:{ok:false,reason:'bridge-load-failed'}},
   async showAppOpen(beforeShow){if(typeof bridge.showAppOpen!=='function')return false;if(beforeShow&&!beforeShow())return false;const r=await bridge.showAppOpen();if(r&&typeof r==='object'){appOpenShowError=r.ok?'':r.reason;appOpenShowErrorMessage=r.ok?'':(r.message||'');return r.ok===true}return r===true},
   async showPrivacyOptions(){await bridge.showPrivacyOptions?.()},
   async privacyOptionsRequired(){return bridge.privacyOptionsRequired?bridge.privacyOptionsRequired():false}
  };
  return null;
 }
 function adsInit(){if(!adsReady){const a=adsPlugin();adsReady=a?(async()=>{try{await a.init()}catch{consentOk=false;adsReady=null}})():(consentOk=false,Promise.resolve())}return adsReady}
 // Re-confirm the native ad-request permission right before loading ads;
 // a completed bridge init alone never counts as consent.
 function refreshConsent(){const bridge=cap().HitoikiAds;if(bridge&&typeof bridge.canRequestAds==='function'){try{consentOk=bridge.canRequestAds()===true}catch{consentOk=false}}return consentOk}
 function adDay(){const cal=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());return 1+Math.floor((cal(new Date())-cal(new Date(s.first)))/Records.DAY)}
 function adEligible(kind){if(needsSetup||entitlementState!=='free'||paid()||purchaseBusy||!adsPlugin())return false;const day=adDay();return kind==='banner'?day>=ADCFG.bannerDay:kind==='launch'?day>=ADCFG.launchDay:day>=ADCFG.returnDay}
 async function maybeInterstitial(kind,opts={}){
  if(needsSetup||dataBusy()||entitlementState!=='free'||paid()||purchaseBusy||document.hidden||document.querySelector('dialog[open]')||adShowing||appOpenPresentationId||!adsPlugin())return false;
  if(!adEligible(kind))return false;
  const a=read(A,{}),now=Date.now();
  if(now-(a.last||0)<60000*ADCFG.minIntervalMinutes||(new Date(now).toLocaleDateString('en-CA')===a.day?a.n:0)>=ADCFG.dailyCap){if(kind==='launch')appOpenBlock='cooldown';return false}
  adShowing=true;
  try{
   await adsInit();refreshConsent();
   if(!consentOk||needsSetup||entitlementState!=='free'||paid()||purchaseBusy||document.hidden||document.querySelector('dialog[open]'))return false;
   const ads=adsPlugin();if(!ads)return false;
   const beforeShow=()=>!needsSetup&&!dataBusy()&&consentOk&&entitlementState==='free'&&!paid()&&!purchaseBusy&&!document.hidden&&!document.querySelector('dialog[open]')&&(kind!=='launch'||appOpenWindowActive()&&(opts.background?lastUserInteractionAt<=(opts.returnedAt||0):launchWindowActive()));
   let shown=false;
   if(kind==='launch'){
    // Launch uses preloaded App Open ads only; a regular
    // interstitial is never substituted. The initial launch may
    // show while the launch window is open (load finished within
    // 8s of boot and the user has not interacted yet); a
    // background return may show only if the user has not
    // interacted since coming back. Once the user is active, a
    // late preload is never popped over the UI.
    if(!appOpenWindowActive()||!wasSetupDone||(!opts.background&&!launchWindowActive())){appOpenBlock=!appOpenWindowActive()?'window-closed':!wasSetupDone?'setup':'window-closed';return false}
    if(opts.background&&lastUserInteractionAt>(opts.returnedAt||0)){appOpenBlock='interacted';return false}
    if(!hasFreshAppOpen()){appOpenBlock='not-ready';return false}
    appOpenBlock='';
    appOpenReady=false;appOpenLoadedAt=0;appOpenState='idle';appOpenError='';appOpenErrorMessage='';
    if(ads.showAppOpen){try{shown=await ads.showAppOpen(beforeShow,appOpenWindowDeadline)}catch{shown=false}}
    preloadAppOpen();
   }else{
    shown=await ads.showInterstitial(kind,beforeShow);
   }
   if(shown){const at=Date.now(),day=new Date(at).toLocaleDateString('en-CA');if(kind==='launch')appOpenLastShownAt=at;try{localStorage.setItem(A,JSON.stringify({last:at,day,n:(a.day===day?a.n:0)+1}))}catch{}return true}
   return false;
  }catch{return false}finally{adShowing=false}
 }
 let appOpenPreloadPromise=null;
 // Returns the in-flight preload promise so callers (boot) can await
 // actual completion before judging readiness, instead of polling a
 // flag that may flip after the decision point.
 let appOpenConsentRetries=0,appOpenRetryTimer=null;
 // Background load retry: a failed preload (no-fill, network,
 // timeout) retries while the app stays open, starting at 60s and
 // backing off as failures continue, so a later launch/return can
 // still show the ad. A success stops the retry and resets the
 // backoff. Permanent failures (no unit, unsupported, crash
 // guard) never retry; consent failures keep their own retry.
 let appOpenLoadFailures=0,appOpenLoadRetryTimer=null,appOpenRetryDelayMs=0;
 const APPOPEN_RETRY_BASE_MS=60000,APPOPEN_RETRY_MAX_MS=300000;
 function appOpenRetryable(reason){
  if(!reason)return false;
  const googleDomain=!appOpenErrorMessage.includes(':')||appOpenErrorMessage.startsWith('com.google.android.gms.ads:');
  if(googleDomain&&['load-error:1','load-error:8','load-error:11'].includes(reason)||reason==='load-error:-1'&&appOpenErrorMessage==='invalid-args-or-unit')return false;
  return reason.startsWith('load-error')||reason==='timeout'||reason==='exception'||reason==='callback-false'||reason==='not-loaded'||reason==='bridge-load-failed'||reason==='load-failed';
 }
 function cancelAppOpenLoadRetry(){clearTimeout(appOpenLoadRetryTimer);appOpenLoadRetryTimer=null;appOpenRetryDelayMs=0}
 function scheduleAppOpenLoadRetry(reason){
  cancelAppOpenLoadRetry();
  if(appOpenReady||!appOpenRetryable(reason))return;
  appOpenLoadFailures++;
  appOpenRetryDelayMs=Math.min(APPOPEN_RETRY_BASE_MS*Math.pow(2,Math.min(appOpenLoadFailures-1,3)),APPOPEN_RETRY_MAX_MS);
  appOpenLoadRetryTimer=setTimeout(()=>{appOpenLoadRetryTimer=null;appOpenRetryDelayMs=0;if(!document.hidden)preloadAppOpen()},appOpenRetryDelayMs);
 }
 function preloadAppOpen(){
  if(needsSetup||entitlementState!=='free'||paid()||purchaseBusy)return Promise.resolve(false);
  if(hasFreshAppOpen()){appOpenState='ready';return Promise.resolve(true)}
  if(appOpenLoadRetryTimer!==null)return Promise.resolve(false);
  if(['no-unit','invalid-unit','test-unit-in-production','unsupported','native-plugin-unavailable','appopen-guard'].includes(appOpenError)||appOpenError.startsWith('load-error:')&&!appOpenRetryable(appOpenError))return Promise.resolve(false);
  if(appOpenPreloading&&appOpenPreloadPromise)return appOpenPreloadPromise;
  const ads=adsPlugin();
  if(!ads||typeof ads.preloadAppOpen!=='function'){appOpenState='failed';appOpenError='unsupported';return Promise.resolve(false)}
  // A fresh attempt supersedes any pending background retry.
  cancelAppOpenLoadRetry();
  appOpenPreloading=true;appOpenState='loading';appOpenError='';appOpenErrorMessage='';
  appOpenPreloadPromise=adsInit().then(async()=>{
   refreshConsent();
   let result={ok:false,reason:'no-consent'};
   if(consentOk){
    appOpenConsentRetries=0;
    await ensureAppVersion();
    // While this build's crash guard is active the ad can never
    // show, so skip the load and say why on the debug line.
    if(appOpenCrashGuardActive())result={ok:false,reason:'appopen-guard'};
    else{
     try{const r=await ads.preloadAppOpen();result=r===true?{ok:true,reason:''}:(r&&typeof r==='object'?r:{ok:false,reason:'load-failed'})}
     catch{result={ok:false,reason:'exception'}}
    }
   }
   appOpenReady=result.ok===true;
   appOpenLoadedAt=appOpenReady?Date.now():0;
   appOpenState=appOpenReady?'ready':'failed';
   appOpenError=appOpenReady?'':(result.reason||'load-failed');
   appOpenErrorMessage=appOpenReady?'':(result.message||'');
   appOpenPreloading=false;
   if(appOpenReady){appOpenLoadFailures=0;cancelAppOpenLoadRetry()}
   else{appOpenLastLoadError=appOpenError;appOpenLastLoadErrorMessage=appOpenErrorMessage;scheduleAppOpenLoadRetry(appOpenError)}
   // Consent can land after the first init attempt (slow UMP
   // fetch, form completed late). Force a fresh init and retry
   // the preload a few times so the load reliably starts once
   // consent is confirmed, instead of giving up for the session.
   if(!consentOk&&appOpenConsentRetries<3){
    appOpenConsentRetries++;adsReady=null;
    clearTimeout(appOpenRetryTimer);
    // The consent retry must not be blocked by a pending load-retry
    // timer: consent arriving is exactly when the load should start.
    cancelAppOpenLoadRetry();
    appOpenRetryTimer=setTimeout(()=>{cancelAppOpenLoadRetry();adsReady=null;preloadAppOpen()},1500);
   }
   return appOpenReady;
  }).catch(()=>{appOpenPreloading=false;appOpenReady=false;appOpenState='failed';appOpenError='exception';appOpenErrorMessage='';appOpenLastLoadError='exception';appOpenLastLoadErrorMessage='';scheduleAppOpenLoadRetry('exception');return false});
  return appOpenPreloadPromise;
 }
 // Initial launch: wait for the preload (and the entitlement
 // fetch that gates ads) inside the 8s window, then show once if
 // the ad is ready and the user still has not interacted.
 // Home remains visible during the decision; interaction closes the window.
 async function scheduleLaunchAd(){
  if(launchAdAttempted)return;launchAdAttempted=true;
  launchWindowOpen=true;
  const deadline=launchStartedAt+LAUNCH_AD_WINDOW_MS;
  const windowToken=appOpenWindow;
  try{
   if(!appOpenWindowActive())return;
   // Start the load immediately, in parallel with the entitlement
   // fetch: waiting for the fetch first eats into the short
   // launch window and the ad lands after it closes.
   preloadAppOpen();
   await Promise.race([Promise.all([refreshEntitlement(),refreshInvite()]),sleep(Math.max(0,deadline-Date.now()))]);
   // Keep waiting inside the window: consent or the load itself
   // can land a few seconds in, and a single early attempt would
   // miss an ad that becomes ready before the deadline.
   while(Date.now()<deadline&&!userInteracted&&!document.hidden&&appOpenWindowActive()){
    if(entitlementState!=='free')return;
    if(hasFreshAppOpen()){await maybeInterstitial('launch');return}
    if(appOpenPreloading){await Promise.race([appOpenPreloadPromise,sleep(500)]);continue}
    // A crash guard or a broken unit cannot recover inside this
    // window; finish the ad decision and keep home available.
    if(['appopen-guard','no-unit','invalid-unit','test-unit-in-production','unsupported','native-plugin-unavailable'].includes(appOpenError))return;
    if(appOpenState==='failed')await sleep(Math.min(1000,Math.max(0,deadline-Date.now())));
    if(Date.now()>=deadline||userInteracted||document.hidden||!appOpenWindowActive())break;
    const ok=await Promise.race([preloadAppOpen(),sleep(Math.max(0,deadline-Date.now()))]);
    if(ok)continue;
    if(Date.now()>=deadline)break;
    await sleep(Math.min(1000,Math.max(0,deadline-Date.now())));
   }
  }finally{launchWindowOpen=false;if(appOpenWindow===windowToken)closeAppOpenWindow()}
 }
 // Warm returns use the same short window and interaction guard, without a cover.
 async function scheduleBackgroundAppOpen(returnedAt){
  const deadline=returnedAt+5000;
  const windowToken=appOpenWindow;
  try{
   if(!appOpenWindowActive()||document.hidden||lastUserInteractionAt>returnedAt)return;
   // A cached free entitlement is enough to proceed; waiting for
   // a slow network refresh would eat the whole return window.
   if(entitlementState==='free'){refreshEntitlement();refreshInvite()}
   else await Promise.race([Promise.all([refreshEntitlement(),refreshInvite()]),sleep(Math.max(0,deadline-Date.now()))]);
   if(entitlementState!=='free'||!appOpenWindowActive())return;
   const ok=await Promise.race([preloadAppOpen(),sleep(Math.max(0,deadline-Date.now())).then(()=>false)]);
   if(ok&&appOpenWindowActive()&&lastUserInteractionAt<=returnedAt)await maybeInterstitial('launch',{background:true,returnedAt});
  }finally{if(appOpenWindow===windowToken)closeAppOpenWindow()}
 }
 // A natural break in the user's flow: navigation, returning home,
 // closing a dialog, or coming back from a share. The 1-minute video
 // and the post-share interstitial are shown only here.
 function naturalBreak(source){
  if(videoReady&&!videoShown){tryVideoAd();return}
  if(source==='share')maybeInterstitial('return');
 }
 function updateBanner(){
  const el=$('.adBanner');if(!el)return;
  const show=adEligible('banner')&&!appOpenWindowActive()&&!appOpenPresentationId;
  // Reserve the banner space whenever the banner is eligible, even
  // while an App Open decision keeps the native banner hidden: toggling the
  // placeholder would shift the whole screen up when the banner
  // appears after the decision finishes.
  // This element reserves space for the native banner. Text here remains
  // visible behind transparent/unfilled parts of the SDK view.
  el.hidden=!adEligible('banner');el.textContent='';el.setAttribute('aria-hidden','true');
  const ads=adsPlugin();if(!ads)return;
  if(show){
   // Reposition an existing banner if the native margin changes.
   if(bannerShown&&Math.abs(bannerBottomMargin()-lastBannerMargin)>2){bannerShown=false;ads.hideBanner().catch(()=>{})}
   if(bannerShown)return;
   adsInit().then(async()=>{refreshConsent();if(adEligible('banner')&&!appOpenWindowActive()&&!appOpenPresentationId&&consentOk&&!bannerShown){bannerShown=true;lastBannerMargin=bannerBottomMargin();try{await ads.showBanner();if(!adEligible('banner')||paid()||appOpenWindowActive()||appOpenPresentationId){bannerShown=false;ads.hideBanner().catch(()=>{})}}catch{bannerShown=false}}}).catch(()=>{bannerShown=false});
  }else if(bannerShown){bannerShown=false;ads.hideBanner().catch(()=>{})}
 }
 const t=(key,vars)=>HLang.t(s.lang,key,vars);
 const money=v=>new Intl.NumberFormat(s.lang,{style:'currency',currency:s.currency,maximumFractionDigits:s.currency==='JPY'?0:2}).format(v||0);
 function notify(txt){const a=$('#toast');a.textContent=txt;a.hidden=false;clearTimeout(messageTimer);messageTimer=setTimeout(()=>a.hidden=true,3500)}
 // One serialized queue for every durable write (save / delete / restore),
 // so a pending save can never resurrect data after a delete or restore.
 // Bumping storageGen discards queued saves from before a reset/restore.
 // While resetting/restoring is set (from the moment the operation
 // starts), record updates, saves and notification scheduling all stop;
 // only the operation's own verified writes go through persistNow().
 let prefSavePending=false,storageChain=Promise.resolve(),storageGen=0;
 let resetting=false,restoring=false;
 function dataBusy(){return resetting||restoring}
 function enqueueStorage(op){storageChain=storageChain.then(op,op);return storageChain}
 function queuePrefSave(){
  // Never enqueue a preferences save while a reset/restore owns the
  // data: it would run after the deletion and resurrect the records.
  // The operation's own persistNow() performs the verified write.
  if(dataBusy())return Promise.resolve();
  prefSavePending=true;
  const gen=storageGen;
  return enqueueStorage(async()=>{
   if(gen!==storageGen)return;
   const pref=cap().Preferences;if(!pref){prefSavePending=false;return}
   const value=JSON.stringify(s);
   for(let attempt=0;attempt<3;attempt++){
    if(gen!==storageGen)return;
    try{await pref.set({key:K,value});prefSavePending=false;return}catch{if(attempt<2)await new Promise(r=>setTimeout(r,500))}
   }
   prefSavePending=true;
  });
 }
 function writeNow(){
  archiveCache={};
  s.updatedAt=Date.now();
  try{localStorage.setItem(K,JSON.stringify(s))}
  catch(error){const previous=read(K,null);if(previous){s=previous;statKey='';archiveCache={}}notify(t('backup')+' · '+(error.name||'Storage'));throw error}
  statKey='';
  queuePrefSave();
 }
 function save(){
  if(dataBusy())return;
  writeNow();
 }
 // Durable write used by restore: localStorage plus a Preferences write
 // that is read back and verified before the restore counts as done.
 async function persistNow(){
  archiveCache={};
  s.updatedAt=Date.now();
  const value=JSON.stringify(s);
  localStorage.setItem(K,value);
  statKey='';
  const pref=cap().Preferences;
  if(pref){
   await pref.set({key:K,value});
   const back=await pref.get({key:K});
   if(back?.value!==value)throw Error('persist-failed');
   prefSavePending=false;
  }
 }
 // Notification IDs are stable per award so a scheduled notification and
 // an immediate one for the same achievement can never both fire: the
 // scheduled copy is cancelled before the immediate one is posted.
 const NSCHED='hitoiki.notif.scheduled';
 const NOTIF_IDS={best:2001,goal:2002};
 function notifIdFor(kind,key){if(kind==='best')return NOTIF_IDS.best;if(kind==='goal')return NOTIF_IDS.goal;const bare=String(key||'').replace(/^trophy-/,'');const i=Records.milestones.indexOf(bare);return i>=0?1000+i:1500}
 function scheduledMap(){const v=read(NSCHED,{});return v&&typeof v==='object'?v:{}}
 function storeScheduledMap(map){try{localStorage.setItem(NSCHED,JSON.stringify(map))}catch{}}
 // Every notification operation (schedule / cancel / immediate post /
 // delivered sync) runs through one queue so they can never interleave.
 let notifChain=Promise.resolve();
 function enqueueNotif(op){notifChain=notifChain.then(op,op);return notifChain}
 // One chain for the whole achievement pipeline (delivered-sync →
 // judgement → announcement → schedule rebuild), declared here so
 // scheduleAchievements and checkpoint share it.
 let checkpointChain=Promise.resolve();
 // Cancels are confirmed: map entries are only dropped for IDs whose
 // cancellation succeeded, so a failed cancel is retried on the next
 // rebuild instead of being forgotten.
 // Native pending IDs, or null when the pending list cannot be
 // read. The pending list is the confirmation source for both
 // schedule and cancel: "the call resolved" alone never proves
 // the native side registered or removed anything.
 async function nativePendingIds(ln){
  if(!ln||typeof ln.getPending!=='function')return null;
  try{
   const r=await ln.getPending();
   const list=Array.isArray(r)?r:r?.notifications;
   if(!Array.isArray(list))return null;
   return new Set(list.map(n=>Number(n&&typeof n==='object'?n.id:n)).filter(Number.isFinite));
  }catch{return null}
 }
 async function cancelScheduledNotificationsNow(ids){
  const ln=cap().LocalNotifications;const map=scheduledMap();
  let targets=ids||Object.keys(map).map(Number);
  // Cancelling everything also covers native pending IDs missing
  // from the map (e.g. registered by a schedule whose confirmation
  // was lost), so no orphan can survive a rebuild or a reset.
  if(!ids){
   const pending=await nativePendingIds(ln);
   if(pending)targets=[...new Set([...targets,...pending])];
  }
  if(!targets.length)return true;
  // A cancel only counts when the native side confirms it. With no
  // notification plugin (or no cancel API) there is nothing that
  // could confirm, so pending targets are a failure, not a success.
  if(!ln||typeof ln.cancel!=='function')return false;
  let ok=true;
  try{await ln.cancel({notifications:targets.map(id=>({id}))})}catch{ok=false}
  if(ok){
   // Confirm against the native pending list: every target must
   // actually be gone. An unreadable pending list cannot confirm
   // the cancel, so it is a failure the caller retries later.
   const pending=await nativePendingIds(ln);
   if(!pending||targets.some(id=>pending.has(Number(id))))ok=false;
  }
  if(ok){for(const id of targets)delete map[id];storeScheduledMap(map)}
  return ok;
 }
 function cancelScheduledNotifications(ids){return enqueueNotif(()=>cancelScheduledNotificationsNow(ids))}
 async function notifyNativeNow(text,kind,key){
  const ln=cap().LocalNotifications;
  const id=kind?notifIdFor(kind,key):Date.now()%2147483647;
  if(ln){
   try{
    const perm=await ln.checkPermissions();if(perm.display!=='granted')return;
    // Post the immediate notification only after the scheduled copy
    // is confirmed cancelled; if the cancel cannot be confirmed the
    // scheduled one may still fire, and posting now would double-
    // notify. The next rebuild retries the cancel.
    if(kind&&!await cancelScheduledNotificationsNow([id]))return;
    await ln.schedule({notifications:[{id,title:t('appName'),body:text,schedule:{at:new Date(Date.now()+1000)}}]});
   }catch{}
   return;
  }
  if(typeof Notification!=='undefined'&&Notification.permission==='granted')try{new Notification(t('appName'),{body:text})}catch{}
 }
 function notifyNative(text,kind,key){return enqueueNotif(()=>notifyNativeNow(text,kind,key))}
 // The native side records every notification it actually delivered.
 // On boot/return, delivered scheduled notifications are folded into
 // seen/history here so checkpoint never announces them a second time.
 // Three outcomes, kept distinct: 'success' (the native record was
 // read; the list may legitimately be empty), 'unavailable' (no
 // native record exists to read), and 'error' (the read failed or
 // was malformed). Unavailable/error are never folded into an empty
 // list: "cannot tell" must not look like "nothing was delivered".
 async function fetchDeliveredNotifications(){
  const ln=cap().LocalNotifications;
  if(!ln||typeof ln.getDeliveredNotifications!=='function')return {status:'unavailable',list:[]};
  try{
   const r=await ln.getDeliveredNotifications();
   const list=Array.isArray(r)?r:r?.notifications;
   if(!Array.isArray(list))return {status:'error',list:[]};
   return {status:'success',list:list.map(n=>({id:Number(n.id),at:Number(n.at)||Date.now()})).filter(n=>Number.isFinite(n.id))};
  }catch{return {status:'error',list:[]}}
 }
 function applyDeliveredNotification(id,st,schedAt){
  if(id>=1000&&id<1000+Records.milestones.length){
   const key=Records.milestones[id-1000],sk='trophy-'+key;
   if(st.earned[key]&&!s.seen[sk]){s.seen[sk]=true;(s.history||=[]).push({key:sk,kind:'milestone',at:st.earned[key],name:''});if(key==='72m')angelPending=true;return true}
  }else if(id===NOTIF_IDS.best){
   const sk='best-'+st.streakStart;
   if(st.priorBest>0&&st.bestStreakSeconds>st.priorBest&&!s.seen[sk]){s.seen[sk]=true;(s.history||=[]).push({key:sk,kind:'best',at:st.bestStreakStart+(st.priorBest+1)*1000,name:''});return true}
  }else if(id===NOTIF_IDS.goal){
   // The history time is the moment the savings actually crossed the
   // goal, never the moment the app noticed the delivery.
   if(s.goal&&st.progress>=100){const sk='goal-'+s.goal.name+'-'+s.goal.amount;if(!s.seen[sk]){s.seen[sk]=true;(s.history||=[]).push({key:sk,kind:'goal',at:Records.goalReachedAt(s,Date.now())??schedAt??Date.now(),name:s.goal.name});return true}}
  }
  return false;
 }
 // Resolves 'ok' when announcements may proceed (nothing past due,
 // or the delivered record was read and folded in) and 'hold' when
 // past-due notifications exist but their delivery cannot be
 // confirmed — checkpoint then defers its announcements to a later
 // round instead of risking a duplicate.
 function syncDeliveredNotifications(){
  return enqueueNotif(async()=>{
   if(dataBusy()||needsSetup)return 'ok';
   const map=scheduledMap();
   // Nothing can have been delivered before its scheduled time, so
   // skip the native fetch while every entry is still in the future.
   if(!Object.values(map).some(at=>at<=Date.now()))return 'ok';
   const sRef=s;
   const fetched=await fetchDeliveredNotifications();
   if(fetched.status!=='success')return 'hold';
   if(dataBusy()||s!==sRef)return 'hold';
   const delivered=fetched.list;
   if(!delivered.length)return 'ok';
   let changed=false;
   const st=snapshot();
   for(const d of delivered){
    const schedAt=map[d.id];
    if(schedAt==null)continue;
    if(d.at<schedAt-120000)continue; // an older cycle's delivery
    delete map[d.id];changed=true;
    if(applyDeliveredNotification(d.id,st,schedAt))changed=true;
   }
   if(changed){storeScheduledMap(map);save()}
   return 'ok';
  });
 }
 async function requestNotifyPermission(){
  const ln=cap().LocalNotifications;
  if(ln){try{await ln.requestPermissions()}catch{}return}
  if(typeof Notification!=='undefined'&&Notification.permission==='default'){try{await Notification.requestPermission()}catch{}}
 }
 // Earned awards are never scheduled. All upcoming milestones, the next
 // self-best and the goal forecast are scheduled with stable IDs, and
 // the whole set is rebuilt on every data change (serialized through
 // the notification queue; cancels are confirmed before rescheduling).
 // The rebuild joins the checkpoint chain behind a delivered-sync, so
 // the order is always sync → achievement judgement → announcement →
 // schedule rebuild: a rebuild can never run ahead of the sync and
 // reschedule an award the OS already delivered.
 function scheduleAchievements(){
  const run=checkpointChain.then(async()=>{
   // A held sync also holds the rebuild: rebuilding cancels every
   // scheduled notification and rewrites the map, which would erase
   // the past-due entries the next sync still needs to confirm.
   if(await syncDeliveredNotifications()==='hold')return;
   await enqueueNotif(scheduleAchievementsNow);
  });
  checkpointChain=run.catch(()=>{});
  return run;
 }
 async function scheduleAchievementsNow(){
  if(dataBusy())return;
  try{
   const ln=cap().LocalNotifications;if(!ln)return;
   const perm=await ln.checkPermissions();if(perm.display!=='granted')return;
   // A reset/restore may have started while the permission check was
   // in flight; scheduling now would resurrect notifications the
   // reset is about to cancel (its cancel is queued behind this op,
   // but stop here instead of relying on that ordering alone).
   if(dataBusy())return;
   // If cancellation cannot be confirmed, abort the rebuild: old
   // notifications may still be pending, and scheduling on top of
   // them could double-notify. The next rebuild retries the cancel.
   if(!await cancelScheduledNotificationsNow())return;
   const now=Date.now(),st=snapshot(),awards=Records.nextAwards(s,now)||[],notifications=[];
   for(const award of awards){
    if(!(award.at>now))continue;
    if(award.kind==='milestone'){
     if(!s.flags.milestone||st.earned[award.key])continue;
     notifications.push({id:notifIdFor('milestone',award.key),title:t('appName'),body:Records.awardLabel(award.key,s.lang),schedule:{at:new Date(award.at)}});
    }else if(award.kind==='best'){
     if(!s.flags.best)continue;
     notifications.push({id:NOTIF_IDS.best,title:t('appName'),body:t('bestReached'),schedule:{at:new Date(award.at)}});
    }else if(award.kind==='goal'){
     if(!s.flags.goal||!s.goal)continue;
     notifications.push({id:NOTIF_IDS.goal,title:t('appName'),body:t('goalReached')+' · '+s.goal.name,schedule:{at:new Date(award.at)}});
    }
   }
   if(notifications.length){
    // Only IDs confirmed as registered go into the map. The
    // schedule result is cross-checked against the native pending
    // list: an ID the native side does not actually hold is a
    // partial failure, never a map entry delivered-sync would
    // wait on. A rejected schedule may still carry the IDs that
    // did register (bridge partial failure); those are confirmed
    // the same way when the pending list can be read.
    let registered=[];
    try{
     const result=await ln.schedule({notifications});
     registered=Array.isArray(result?.notifications)?result.notifications.map(n=>n.id):notifications.map(n=>n.id);
    }catch(error){
     registered=Array.isArray(error?.scheduled)?error.scheduled.map(n=>n&&typeof n==='object'?n.id:n):[];
    }
    const pending=await nativePendingIds(ln);
    if(pending)registered=registered.filter(id=>pending.has(Number(id)));
    else registered=[];
    const done=new Set(registered.map(Number));
    const map={};
    for(const n of notifications)if(done.has(Number(n.id)))map[n.id]=+n.schedule.at;
    storeScheduledMap(map);
   }
  }catch{}
 }
 async function finishSetup(patch){
  const now=Date.now();
  const next={...s,lang:patch.lang,currency:patch.currency,start:patch.start,historyFirst:patch.start,rates:[{...patch.rate,at:patch.start,currency:patch.currency,fxFromPrev:1}]};
  const completed=Records.validated(next,now,langs);
  const previous=s;
  s=completed;archiveCache={};statKey='';
  // Keep the wizard open if the very first durable save fails.
  try{save()}catch(error){s=previous;statKey='';archiveCache={};throw error}
  needsSetup=false;page='home';
  try{localStorage.setItem('hitoiki.setupDone','1')}catch{}
  render();await refresh();
  billingInit();loadAffiliate();await requestNotifyPermission();scheduleAchievements();preloadAppOpen();
 }
 function dialog(title,html){$('#sheet h2').textContent=title;$('#fields').innerHTML=html;$('#dismiss').setAttribute('aria-label',t('close'));if(!sheet.open){sheet.tabIndex=-1;sheet.showModal();sheet.focus?.({preventScroll:true})}}
 function close(){sheet.close()}
 $('#dismiss').onclick=close;
 sheet.addEventListener?.('close',()=>naturalBreak('dialog'));
 async function api(){throw Error(t('networkError'))}
 async function refresh(){lastRefresh=Date.now();opened=true;if(needsSetup)return;render();if(page==='rewards')refreshAppsPromos()}
 function scene(){
  const c=conf().catalog,h=new Date().getHours(),phase=h<5||h>=19?'night':h<10?'morning':h<16?'day':'evening';
  const bgMode=s.bgMode||(s.pinned==='custom'?'photo':s.pinned?'scene':'auto');
  if(paid()&&bgMode==='photo'&&s.pinnedPhoto)return s.pinnedPhoto;
  const pinned=paid()&&bgMode==='scene'&&c.find(x=>x.id===(s.pinnedScene||s.pinned));
  if(pinned)return pinned.url;
  if(phase!==timePhase||!c.some(x=>x.id===autoId)){const pool=c.filter(x=>x.phase===phase);const list=pool.length?pool:c;autoId=list[Math.floor(Math.random()*list.length)]?.id;timePhase=phase}
  return c.find(x=>x.id===autoId)?.url||''
 }
 function snapshot(){
  const now=Date.now(),key=Math.floor(now/1000)+':'+s.lang;
  if(statKey!==key){clockStats=Records.stats(s,now,archiveCache);statKey=key}
  return clockStats
 }
 // Validate cached and downloaded ads identically. A bad row must not
 // prevent the goal and recommendations from rendering.
 function normalizeAffiliate(payload){
  const rows=Array.isArray(payload)?payload:payload?.items;
  if(!Array.isArray(rows)||rows.length>500)throw Error('invalid-affiliate');
  const result=[],seen=new Set();
  for(const row of rows){
   if(!row||typeof row!=='object'||Array.isArray(row)||row.enabled===false)continue;
   const id=(typeof row.id==='string'||typeof row.id==='number')?String(row.id).trim():'';
   const url=promoURL(row.url)||promoURL(row.affiliateURL)||promoURL(row.affiliateUrl);
   if(!id||id.length>160||!url||seen.has(id))continue;
   seen.add(id);
   const clean={id,url};
   // Keep only the scalar fields actually consumed by Life. In particular,
   // arbitrary objects from corrupted JSON must never reach DOM coercion.
   for(const key of ['title','productName','product','description','format','buttonText','button','priceSource']){
    if(typeof row[key]==='string')clean[key]=row[key].slice(0,1000);
   }
   if(typeof row.currency==='string'&&/^[A-Z]{3}$/.test(row.currency))clean.currency=row.currency;
   if(typeof row.price==='number'&&Number.isFinite(row.price)||typeof row.price==='string'&&row.price.length<=80)clean.price=row.price;
   for(const key of ['image','imageURL','imageUrl']){
    const value=row[key];
    if(typeof value==='string'&&(promoURL(value)||value.length<2200000&&/^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(value)))clean[key]=value;
   }
   result.push(clean);
  }
  return result;
 }
 let affiliateItems=[];try{affiliateItems=normalizeAffiliate(read('hitoiki.affiliate',[]))}catch{}
 function eligibleAds(){return affiliateItems}
 async function loadAffiliate(){
  const generation=appsPromoGeneration;
  try{
   const r=await fetch('https://apps-abc.com/affiliate.json',{cache:'no-store'});
   if(!r.ok)return;
   const items=normalizeAffiliate(await r.json());
   if(generation!==appsPromoGeneration||dataBusy()||needsSetup)return;
   const changed=JSON.stringify(affiliateItems)!==JSON.stringify(items);
   affiliateItems=items;
   try{localStorage.setItem('hitoiki.affiliate',JSON.stringify(items))}catch{}
   if(changed&&page==='rewards')render();
  }catch{}
 }
 const APPS_PROMO_URL='https://apps-abc.com/apps-promo.json';
 const APPS_PROMO_CACHE='hitoiki.apps-promo';
 const APPS_PROMO_PACKAGE='jp.abc.hitoiki';
 const APPS_PROMO_DEFAULT=[{name:'PhotoClean',label:'写真整理アプリ',package:'jp.abc.phototidy',storeUrl:'https://play.google.com/store/apps/details?id=jp.abc.phototidy',iosStoreUrl:'',iconUrl:'https://apps-abc.com/phototidy-icon.png'}];
 const APPS_PROMO_REFRESH_MS=60000,APPS_PROMO_TIMEOUT_MS=5000,APPS_PROMO_MAX_BYTES=262144;
 function promoURL(value){
  if(typeof value!=='string'||value.length>2048)return '';
  try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:''}catch{return ''}
 }
 function normalizeAppsPromos(payload){
  if(!payload||!Array.isArray(payload.apps)||payload.apps.length>200)throw Error('invalid-apps-promo');
  const items=[],seen=new Set();
  for(const row of payload.apps){
   if(!row||typeof row!=='object'||Array.isArray(row)||row.enabled===false)continue;
   const name=typeof row.name==='string'?row.name.trim().slice(0,80):'';
   const storeUrl=promoURL(row.storeUrl),iconUrl=promoURL(row.iconUrl);
   // iPhone opens the App Store, Android opens Google Play. An empty
   // iosStoreUrl means not yet published on the App Store.
   let iosStoreUrl=promoURL(row.iosStoreUrl);
   if(iosStoreUrl&&new URL(iosStoreUrl).hostname!=='apps.apple.com')iosStoreUrl='';
   const packageName=typeof row.package==='string'?row.package.trim().slice(0,160):'';
   if(!name||(!storeUrl&&!iosStoreUrl))continue;
   const store=storeUrl?new URL(storeUrl):null;
   if(packageName===APPS_PROMO_PACKAGE||store&&store.hostname==='play.google.com'&&store.pathname==='/store/apps/details'&&store.searchParams.get('id')===APPS_PROMO_PACKAGE)continue;
   const key=packageName||storeUrl;
   if(seen.has(key))continue;seen.add(key);
   const label=typeof row.label==='string'?row.label.trim().slice(0,200):'';
   items.push({name,label,package:packageName,storeUrl,iosStoreUrl,iconUrl});
  }
  return items;
 }
 function initialAppsPromos(){
  try{
   const cached=read(APPS_PROMO_CACHE,null);
   if(cached?.version===1&&cached.source===APPS_PROMO_URL)return normalizeAppsPromos(cached);
  }catch{}
  return normalizeAppsPromos({apps:APPS_PROMO_DEFAULT});
 }
 let appsPromoItems=initialAppsPromos(),appsPromoAttemptAt=0,appsPromoPending=null,appsPromoGeneration=0,appsPromoAbort=null;
 const appsPromos=()=>appsPromoItems.map(row=>({...row}));
 function refreshAppsPromos(force=false){
  if(dataBusy()||needsSetup)return Promise.resolve(appsPromos());
  if(appsPromoPending)return appsPromoPending;
  const elapsed=Date.now()-appsPromoAttemptAt;
  if(!force&&appsPromoAttemptAt&&elapsed>=0&&elapsed<APPS_PROMO_REFRESH_MS)return Promise.resolve(appsPromos());
  appsPromoAttemptAt=Date.now();
  const generation=appsPromoGeneration;
  let timer=null,controller=null;
  try{if(typeof AbortController==='function')controller=new AbortController()}catch{}
  appsPromoAbort=controller;
  const request=(async()=>{
   try{
    const network=(async()=>{
     const response=await fetch(APPS_PROMO_URL,{cache:'no-store',...(controller?{signal:controller.signal}:{})});
     if(!response.ok)throw Error('apps-promo-unavailable');
     const body=await response.text();
     if(body.length>APPS_PROMO_MAX_BYTES||new TextEncoder().encode(body).length>APPS_PROMO_MAX_BYTES)throw Error('apps-promo-too-large');
     return normalizeAppsPromos(JSON.parse(body));
    })();
    const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller?.abort();reject(Error('apps-promo-timeout'))},APPS_PROMO_TIMEOUT_MS)});
    const items=await Promise.race([network,timeout]);
    if(generation!==appsPromoGeneration||dataBusy())return appsPromos();
    const changed=JSON.stringify(appsPromoItems)!==JSON.stringify(items);
    appsPromoItems=items;
    // An empty server list is intentional and must remain empty offline.
    try{localStorage.setItem(APPS_PROMO_CACHE,JSON.stringify({version:1,source:APPS_PROMO_URL,apps:items}))}catch{}
    if(changed&&page==='rewards'&&!needsSetup)render();
   }catch{/* Keep the last valid list, or the bundled PhotoClean fallback. */}
   finally{if(timer!==null)clearTimeout(timer);if(appsPromoAbort===controller)appsPromoAbort=null}
   return appsPromos();
  })();
  appsPromoPending=request;
  request.finally(()=>{if(appsPromoPending===request)appsPromoPending=null});
  return request;
 }
 async function changeSettings(patch){
  if(dataBusy())throw Error('busy');
  if(cap().HitoikiInvite&&!paid()&&['pinned','pinnedPhoto','pinnedScene','bgMode','favorites'].some(k=>hasOwn(patch,k)&&JSON.stringify(patch[k])!==JSON.stringify(s[k])))throw Error('premium-required');
  const oldLang=s.lang,now=Date.now(),next=cloneData(s);
  for(const k of ['lang','currency','start','flags','pinned','pinnedPhoto','pinnedScene','bgMode','favorites','font'])if(hasOwn(patch,k))next[k]=patch[k];
  const currencyChanged=hasOwn(patch,'currency')&&patch.currency!==s.currency;
  if(currencyChanged){
   // A currency change must arrive with the new pack price (and the new
   // goal amount when a goal exists) so savings segments can be converted
   // with the pack-price ratio instead of adding unlike currencies.
   const rate=patch.rate;
   if(!rate||rate.currency!==patch.currency||!(rate.fxFromPrev>0)||!(rate.price>0))throw Error(t('currency'));
   if(s.goal&&!(patch.goalAmount>0))throw Error(t('goalAmount'));
   // A clock rollback can leave an existing future-dated segment.
   // Keep the history ordered; conversion still targets the newest currency.
   next.rates.push({...rate,at:Math.max(now,lastItem(next.rates).at)});
   if(next.goal)next.goal={...next.goal,amount:patch.goalAmount,currency:patch.currency};
  }else if(patch.rate){
   // The record-settings dialog edits the smoking assumptions
   // themselves, so a correction replaces the current rate's
   // values in place and savings for the whole segment (from the
   // quit start for the initial rate) are recalculated. Appending
   // a new rate at "now" would leave a mistaken initial setting
   // in force for the entire past, which is what users correcting
   // a migration entry hit. Currency changes keep the append
   // behavior above so converted segments stay separate.
   const lastIndex=next.rates.length-1;
   if(next.rates.every(r=>(r.currency||next.currency)===next.currency)){
    // One currency throughout: the correction is the assumption
    // for the whole history, so collapse any segments left by
    // earlier append-style edits into a single rate from the
    // quit start. Replacing only the last segment would leave
    // the mistaken values in force for the earlier period.
    next.rates=[{...patch.rate,at:next.start,currency:next.currency,fxFromPrev:1}];
   }else{
    // Correct every period to the entered current-currency assumption.
    // Multiplying old prices by one ratio preserves mistakes in earlier
    // same-currency edits. Instead, work backwards through the recorded
    // conversion factors so every period has the same equivalent price.
    let price=patch.rate.price;
    for(let i=lastIndex;i>=0;i--){
     const r=next.rates[i];
     next.rates[i]={...r,daily:patch.rate.daily,pack:patch.rate.pack,price};
     if(i)price/=r.fxFromPrev||1;
    }
   }
  }
  if(hasOwn(patch,'start')&&next.start>now)throw Error(t('startDate'));
  // The history origin only ever moves earlier, so repeated start-date
  // changes cannot shrink the all-time best.
  next.historyFirst=Math.min(Number.isFinite(s.historyFirst)?s.historyFirst:s.first,s.first,next.start);
  Records.applyBestCorrection(next,patch,now);
  s=Records.validated(next,now,langs);save();render();if(s.lang!==oldLang)await refresh();scheduleAchievements()
 }
 function setGoal(goal){if(dataBusy())throw Error('busy');const next={...s,goal:goal?{...goal,currency:s.currency}:goal};Records.validated(next,Date.now(),langs);s=next;save();render();scheduleAchievements()}
 function smoke(){if(dataBusy())return;const n=Date.now();if(n<smokeLock||n-(lastItem(s.smokes)||0)<1500)return;smokeLock=n+1500;
  checkpoint();s.smokes.push(n);save();render();scheduleAchievements()
 }
 function undo(){
  if(dataBusy()||!s.smokes.length)return;
  s.smokes.pop();
  // Rebuild earned/seen/history from the remaining smoking history so the
  // achievement state is exactly what the history implies.
  const rebuilt=Records.rebuildAchievements(s,Date.now());
  s.earned=rebuilt.earned;s.seen=rebuilt.seen;s.history=rebuilt.history;
  smokeLock=0;save();render();scheduleAchievements();
 }
 // Checkpoint runs are serialized behind the delivered-notification
 // sync: the stats snapshot is captured synchronously (so smoke()
 // still judges the streak that is about to end), but announcements
 // are only applied after OS-delivered scheduled notifications have
 // been folded into seen/history. An award the OS already notified
 // therefore never gets a second, immediate notification.
 function checkpoint(){
  if(dataBusy())return checkpointChain;
  const st=snapshot(),sRef=s;
  checkpointChain=checkpointChain.then(async()=>{
   // When delivery of past-due notifications cannot be confirmed,
   // hold this round's announcements: seen/history stay untouched
   // and the next checkpoint retries, so nothing is announced twice
   // and nothing is lost.
   if(await syncDeliveredNotifications()==='hold')return;
   checkpointApply(st,sRef);
  }).catch(()=>{});
  return checkpointChain;
 }
 function checkpointApply(st,sRef){
  if(dataBusy()||needsSetup||s!==sRef)return;
  let dirty=false;
  function announce(key,kind,text,at){if(s.seen[key])return;s.seen[key]=true;dirty=true;
   (s.history||=[]).push({key,kind,at:Math.min(at,Date.now()),name:kind==='goal'?s.goal.name:''});
   if(s.flags[kind])achQueue.push({text,kind,key})}
  const newAwards=st.trophies.filter(({key,at})=>at&&!s.earned[key]);
  for(const {key,at} of newAwards){s.earned[key]=at;dirty=true}
  for(const {key,at} of newAwards){
   if(key==='72m'&&!s.seen['trophy-'+key])angelPending=true;
   announce('trophy-'+key,'milestone',key==='72m'?Life.awardName(key,s.lang):Records.awardLabel(key,s.lang),at);
  }
  // Best keys and the firing condition both use the smoke-based
  // streak start. If an undo merged streaks after the snapshot was
  // captured, judge the merged streak instead of the vanished one.
  const fresh=snapshot();
  const bestSt=fresh.streakStart<st.streakStart?fresh:st;
  const bestKey='best-'+bestSt.streakStart;
  // Accept the legacy key (max(s.start, streak start)) as already seen.
  if(!s.seen[bestKey]&&s.seen['best-'+bestSt.last]){s.seen[bestKey]=true;dirty=true}
  if(bestSt.priorBest>0&&bestSt.bestStreakSeconds>bestSt.priorBest)announce(bestKey,'best',t('bestReached'),bestSt.bestStreakStart+(bestSt.priorBest+1)*1000);
  if(s.goal&&st.progress>=100)announce('goal-'+s.goal.name+'-'+s.goal.amount,'goal',t('goalReached')+' · '+s.goal.name,Records.goalReachedAt(s,Date.now())??Date.now());
  if(dirty)save();
  if(angelPending&&!document.hidden&&!document.querySelector('dialog[open]')){
   angelPending=false;
   Life.celebrateAngel(context());
  }
  if(achQueue.length&&!document.hidden){const items=achQueue.splice(0);notify(items.map(i=>i.text).join(' · '));for(const item of items)notifyNative(item.text,item.kind,item.key)}
 }
 // SHA-256 with a pure-JS fallback for WebViews without crypto.subtle
 // (non-secure contexts), so backup checksums work everywhere and stay
 // identical to the native digest.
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
 const MAX_BACKUP_BYTES=20000000,PRE='hitoiki.prerestore';
 // The pre-restore snapshot lives in Preferences (native storage), not in
 // localStorage, so a large record set cannot exhaust the WebView quota.
 // localStorage is only a small fallback. If the snapshot cannot be stored
 // and verified, the restore is aborted instead of overwriting blindly.
 let prefPreviousKnown=false;
 async function stashPrevious(value){
  const current=value??JSON.stringify(s);
  const pref=cap().Preferences;
  if(pref){
   await pref.set({key:PRE,value:current});
   const back=await pref.get({key:PRE});
   if(back?.value!==current)throw Error('stash-failed');
   prefPreviousKnown=true;
   try{localStorage.removeItem(PRE)}catch{}
   return;
  }
  if(current.length>1500000)throw Error('stash-failed');
  localStorage.setItem(PRE,current);
  if(localStorage.getItem(PRE)!==current)throw Error('stash-failed');
 }
 async function readPrevious(){
  try{const pref=await cap().Preferences?.get({key:PRE});if(pref?.value)return pref.value}catch{}
  try{return localStorage.getItem(PRE)}catch{return null}
 }
 async function backup(){if(dataBusy())throw Error('busy');await checkpoint();const payload=JSON.stringify(s),data=JSON.stringify({format:'hitoiki-local-2',checksum:await sha(payload),payload});if(new TextEncoder().encode(data).length>MAX_BACKUP_BYTES)throw Error(t('backupTooLarge'));const name='hitoiki-'+new Date().toISOString().slice(0,10)+'.json';const fs=cap().Filesystem,sh=cap().Share;if(fs&&sh){try{const written=await fs.writeFile({path:name,data,directory:'CACHE',encoding:'utf8'});await sh.share({title:t('backup'),files:[written.uri]});return}catch{}}const file=new Blob([data],{type:'application/json'}),url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}
 // Restore reproduces the backup faithfully, including its `first` (first-use
 // date). Taking min(backup.first, current.first) would splice an earlier
 // first-use date from a different dataset onto the restored history and
 // fabricate a longer pre-history streak (inflated best/trophies via
 // effectiveFirst), so the backup's own `first` is used as-is.
 async function restore(file){
  if(dataBusy())throw Error('busy');
  restoring=true;
  try{
   if(file.size>MAX_BACKUP_BYTES)throw Error(t('restore'));
   const b=JSON.parse(await file.text());
   if(b.format!=='hitoiki-local-2'||typeof b.payload!=='string'||b.checksum!==await sha(b.payload))throw Error(t('restore'));
   const next=Records.validated(JSON.parse(b.payload),Date.now(),langs);
   await enqueueStorage(async()=>{
    storageGen++;
    await stashPrevious();
    s=next;needsSetup=false;statKey='';archiveCache={};
    try{localStorage.setItem('hitoiki.setupDone','1')}catch{}
    try{
     // The restore only counts as done once the Preferences write is
     // confirmed by reading it back.
     await persistNow();
    }catch(error){
     // Roll back to the stashed data so a failed persist never leaves
     // half-restored state behind.
     try{const prev=await readPrevious();if(prev){s=Records.validated(JSON.parse(prev),Date.now(),langs);statKey='';archiveCache={};await persistNow()}}catch{}
     throw error;
    }
   });
  }finally{restoring=false}
  render();await refresh();scheduleAchievements();
 }
 // Undoing a restore swaps the current data with the stashed snapshot
 // instead of overwriting either side: the snapshot slot ends up
 // holding the data that was current before the swap, so the user can
 // swap back again. The swap only applies after the new snapshot has
 // been written and read back intact.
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
  render();scheduleAchievements();
 }
 function hasPreviousBackup(){
  if(prefPreviousKnown)return true;
  try{const raw=localStorage.getItem(PRE);if(!raw)return false;Records.validated(JSON.parse(raw),Date.now(),langs);return true}catch{return false}
 }
 async function probePreviousBackup(){
  try{const raw=await readPrevious();if(!raw){prefPreviousKnown=false;return}Records.validated(JSON.parse(raw),Date.now(),langs);prefPreviousKnown=true}catch{prefPreviousKnown=false}
 }
 async function reset(){
  if(dataBusy())throw Error('busy');
  resetting=true;
  appsPromoGeneration++;appsPromoAbort?.abort();appsPromoAbort=null;appsPromoPending=null;
  achQueue=[];angelPending=false;
  clearEntitlementRetry();
  try{
   storageGen++;prefSavePending=false;
   const localTargets=[K,A,cache,'hitoiki.affiliate',APPS_PROMO_CACHE,'hitoiki-trial-v1','hitoiki-landscape-v1','hitoiki.auto-update','hitoiki.installed-edition','hitoiki.setupDone',PRE,NSCHED];
   const pattern=/^(hb-|hitoiki[._-](board|nickname|translation|consent|community))/i;
   // Deletion is judged in three states: 'deleted' (every target
   // reads back absent), 'remaining' (something is still there), and
   // 'unknown' (a storage operation threw, so absence cannot be
   // proven). Exceptions are never swallowed into a success: only
   // 'deleted' proceeds to setup.
   const deleteAll=async()=>{
    let unknown=false;
    for(const key of localTargets)try{localStorage.removeItem(key)}catch{unknown=true}
    let keys=[];try{keys=Object.keys(localStorage)}catch{unknown=true}
    for(const key of keys)if(pattern.test(key))try{localStorage.removeItem(key)}catch{unknown=true}
    const pref=cap().Preferences;
    if(pref){
     try{await pref.remove({key:K})}catch{unknown=true}
     try{await pref.remove({key:PRE})}catch{unknown=true}
    }
    return unknown;
   };
   const verifyDeleted=async()=>{
    try{
     for(const key of localTargets)if(localStorage.getItem(key)!=null)return 'remaining';
     for(const key of Object.keys(localStorage))if(pattern.test(key))return 'remaining';
    }catch{return 'unknown'}
    const pref=cap().Preferences;
    if(pref){
     try{const check=await pref.get({key:K});if(check?.value)return 'remaining'}catch{return 'unknown'}
     try{const check=await pref.get({key:PRE});if(check?.value)return 'remaining'}catch{return 'unknown'}
    }
    return 'deleted';
   };
   // The whole deletion — notification cancel, record removal and
   // verification — runs as one storage-queue operation while
   // resetting stays set, so no save or notification work can slip
   // in between the cancel and the deletion, and the lock is only
   // released (in finally) after every step has completed. The
   // closing storageGen bump also discards anything that was queued
   // during the reset window.
   const deleteState=await enqueueStorage(async()=>{
    // If scheduled notifications cannot be confirmed cancelled,
    // the deletion must not complete: leftover notifications would
    // fire for records that no longer exist. Abort as 'unknown'
    // (data stays, no setup) and let a later reset retry.
    if(!await cancelScheduledNotifications()){storageGen++;prefSavePending=false;return 'unknown'}
    let unknown=await deleteAll();
    let result=await verifyDeleted();
    if(result==='remaining'){unknown=(await deleteAll())||unknown;result=await verifyDeleted()}
    storageGen++;prefSavePending=false;
    return unknown&&result==='deleted'?'unknown':result;
   });
   if(deleteState!=='deleted'){
    // Deletion is unconfirmed ('remaining' or 'unknown'): stay on
    // the current data and never present setup over records that
    // may still exist. The lock is released by finally, after the
    // notification and render below, so nothing writes in between.
    notify(t('deleteFailed'));
    render();
    return false;
   }
   prefPreviousKnown=false;affiliateItems=[];appsPromoItems=normalizeAppsPromos({apps:APPS_PROMO_DEFAULT});appsPromoAttemptAt=0;
   s=Records.fresh(Date.now(),detect());needsSetup=true;statKey='';archiveCache={};visibleSeconds=0;videoShown=false;videoReady=false;videoAttempts=0;updateBanner();showSetup();
   return true;
  }finally{resetting=false}
 }
 function lockedRecord(action){
  const run=async()=>{
   if(navigator.locks){await navigator.locks.request(K,async()=>{const stored=read(K,null);if(stored){s=stored;statKey='';archiveCache={}}return action()})}
   else await action();
  };
  return run().catch(error=>{notify(t('backup'));throw error});
 }
 function context(){return {s,stats:snapshot(),lang:s.lang,t,money,api,dialog,close,notify,rerender:render,save,config:conf(),paid:paid(),paidNow:paid,plan:planOf(),entitlement:{...entitlement},entitlementState,inviteNow,activateInvite:code=>invite?invite.activate(code):Promise.resolve({status:'unsupported'}),removeInvite:()=>invite?invite.remove():Promise.resolve({status:'unsupported'}),refreshInvite,purchaseVerifying:()=>purchasePendingCheck,purchaseKind:()=>purchaseConfirm?purchaseConfirm.kind:null,purchaseOutcome:()=>lastPurchaseOutcome?{...lastPurchaseOutcome}:null,naturalBreak,entitlementNow:()=>({...entitlement}),setOwnerPlan:null,linkOwnerDevice:null,ownerDevice:false,sceneURL:scene(),smoke:()=>lockedRecord(smoke).catch(()=>{}),undo:()=>lockedRecord(undo).catch(()=>{}),setGoal:g=>lockedRecord(()=>setGoal(g)),appliedAds:eligibleAds,shared:afterShare,days:Math.floor(snapshot().seconds/86400),screenshot:()=>Life.screenshot(context()),rewardScreenshot:()=>Life.rewardScreenshot(context()),changeSettings,appsPromos,refreshAppsPromos,backup,restore,reset,requestNotifyPermission,supportEmail:SUPPORT_EMAIL,storeCfg:storeCfg(),billingAvailable:!!billing(),getProducts,purchase,restorePurchases,refreshEntitlement,restorePrevious,hasPreviousBackup,adsAvailable:!!adsPlugin(),adDebug:()=>({consentOk,appOpenReady,appOpenState,appOpenError,appOpenErrorMessage,appOpenLastLoadError,appOpenLastLoadErrorMessage,appOpenLastShownAt,appOpenShowError,appOpenShowErrorMessage,appOpenBlock,appOpenRetryDelayMs,formGuard:formCrashGuardActive(),appOpenGuard:appOpenCrashGuardActive(),appVersion:currentVersionId()}),showAdPrivacyOptions:async()=>{const a=adsPlugin();if(a)await a.showPrivacyOptions()},adPrivacyRequired:async()=>{const a=adsPlugin();return a?a.privacyOptionsRequired():false},_ad:{eligible:adEligible,maybe:maybeInterstitial,day:adDay}}}
 function afterShare(){shareReturnPending=true;shareReturnAt=Date.now()}
 const iconPaths={home:'M3 10 12 3l9 7v11h-6v-7H9v7H3z',rewards:'M3 9h18v4H3z M5 13v8h14v-8 M12 8v13 M12 8C4 9 4 1 8 3q3 0 4 5c8 1 8-7 4-5q-3 0-4 5',board:'M3 4h18v13H9l-5 4v-4H3z',settings:'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.51a2 2 0 0 1 1-1.73l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',share:'M12 15V2m-5 5 5-5 5 5 M6 10H4v11h16V10h-2'};
 function ico(k){return '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+iconPaths[k]+'"/></svg>'}
 function render(){
  if(needsSetup){showSetup();return}
  document.documentElement.lang=s.lang;
  const hideHeader=page==='board'||page==='rewards';
  $('.appHead').hidden=hideHeader;
  document.body.dataset.font=s.font==='arial'?'arial':'normal';main.dataset.page=page;const ctx=context();
  $('.title').textContent=t(page==='home'?'appName':page==='board'?'boardTitle':page);
  $('#brand').style.visibility=page==='home'?'visible':'hidden';const b=$('#share');b.style.visibility=page==='home'&&conf().sharing!==false&&conf().share!==false?'visible':'hidden';b.innerHTML=ico('share');b.setAttribute('aria-label',t('share'));b.onclick=()=>Life.share(context());
  const nav=$('.bottomNav');nav.hidden=false;nav.replaceChildren();for(const k of ['home','rewards','settings']){const btn=document.createElement('button');btn.innerHTML=ico(k);const label=document.createElement('span');label.textContent=t(k);btn.append(label);if(page===k)btn.setAttribute('aria-current','page');btn.onclick=()=>{if(page!==k){page=k;render();if(k==='rewards'||Date.now()-lastRefresh>60000)refresh();naturalBreak('nav')}};nav.append(btn)}
  updateBanner();
  if(page==='home'||page==='rewards')Life.render(main,page,ctx);else Settings.render(main,ctx);
  sceneKey=ctx.sceneURL;
 }
 const VIDEO_MAX_ATTEMPTS=5;
 // Called only from naturalBreak(): after 60 visible seconds the video
 // is eligible, but it is shown at a break in the flow, never mid-task.
 // A cooldown miss keeps it eligible for the next break; repeated load
 // failures give up for this session.
 async function tryVideoAd(){
  if(!videoReady||videoShown||videoAttempting)return;
  videoAttempting=true;
  try{
   const shown=await maybeInterstitial('video');
   // Re-arm after a successful display. The shared persisted cooldown
   // still requires three minutes between all full-screen ads.
   if(shown){visibleSeconds=0;videoAttempts=0;videoReady=false;return}
   // Paid/setup exclusions are temporary; do not disable the rest of
   // this session if the user later becomes eligible again.
   if(paid()||needsSetup||entitlementState==='paid'){videoReady=false;return}
   const a=read(A,{}),remain=(a.last||0)+60000*ADCFG.minIntervalMinutes-Date.now();
   if(remain>0)return; // cooldown: stay eligible for the next break
   if(++videoAttempts>=VIDEO_MAX_ATTEMPTS){videoShown=true;videoReady=false}
  }catch{
   if(++videoAttempts>=VIDEO_MAX_ATTEMPTS){videoShown=true;videoReady=false}
  }finally{videoAttempting=false}
 }
 function tick(){if(needsSetup||document.hidden||dataBusy())return;invite?.tick();checkLatePurchaseWatchers();visibleSeconds++;if(Date.now()-lastEntitlementFetch>=600000)refreshEntitlement();if(visibleSeconds>=60&&!videoShown)videoReady=true;checkpoint();const ctx=context();if(sceneKey!==ctx.sceneURL&&page==='home')render();else if(page==='home'||page==='rewards')Life.tick(ctx);const today=new Date().toDateString();if(dayCheck&&today!==dayCheck)refresh();dayCheck=today}
 window.addEventListener('storage',e=>{if(e.key===K&&e.newValue){try{s=Records.validated(JSON.parse(e.newValue),Date.now(),langs);statKey='';render()}catch{}}});
 let hiddenAt=0;
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){if(inviteNow().stored){inviteChecked=false;invite?.suspend();confirmEntitlementState()}hiddenAt=Date.now();closeAppOpenWindow();clearEntitlementRetry();if(prefSavePending)queuePrefSave();preloadAppOpen();return}
  refreshInvite();
  const returnedAt=Date.now();
  if(appOpenPresentationId&&typeof cap().HitoikiAppOpen?.isAppOpenShowing==='function'){
   const rid=appOpenPresentationId;
   cap().HitoikiAppOpen.isAppOpenShowing().then(result=>{if(result?.value===false&&appOpenPresentationId===rid){appOpenPresentationId=null;updateBanner()}}).catch(()=>{});
  }
  const shareReturn=shareReturnPending&&returnedAt-shareReturnAt>3000;
  const warmReturn=!shareReturn&&hiddenAt&&returnedAt-hiddenAt>10000;
  const warmWindow=warmReturn&&launchMayStart()&&!adShowing&&openAppOpenWindow(returnedAt+5000);
  // Start the ad decision window before notification/network work.
  // The home UI stays available throughout.
  if(warmWindow)scheduleBackgroundAppOpen(returnedAt);
  // Sync delivered notifications before tick/checkpoint as before.
  syncDeliveredNotifications().then(()=>{
   tick();if(!warmWindow)refreshEntitlement();scheduleAchievements();if(Date.now()-lastRefresh>2000)refresh();
   if(shareReturn){shareReturnPending=false;setTimeout(()=>naturalBreak('share'),400)}
   else if(warmReturn&&!warmWindow)preloadAppOpen();
  });
 });
 window.addEventListener('offline',()=>{if(inviteNow().stored){invite?.suspend();refreshInvite()}});
 window.addEventListener('online',()=>{refreshInvite();refresh();refreshEntitlement().then(()=>preloadAppOpen())});
 function showSetup(){
   document.documentElement.lang=s.lang;
   $('.title').textContent=t('appName');
   $('#share').hidden=true;
   $('.bottomNav').hidden=true;
   $('.appHead').hidden=false;
   Settings.onboard(main,{s,languagePreferences:navigator.languages,complete:async patch=>{
    await finishSetup(patch);$('#share').hidden=false;
   }});
 }
 async function boot(){
  // The startup deadline is measured from boot. Request ads only after
  // the user's free entitlement and consent are confirmed.
  launchStartedAt=Date.now();
  let prefValid=null;
  try{const pref=await cap().Preferences?.get({key:K});if(pref?.value){try{prefValid=Records.validated(JSON.parse(pref.value),Date.now(),langs)}catch{}}}catch{}
  if(localCandidate&&prefValid)s=(Number(prefValid.updatedAt)||0)>(Number(localCandidate.updatedAt)||0)?prefValid:localCandidate;
  else if(localCandidate||prefValid)s=localCandidate||prefValid;
  if(localCandidate||prefValid)needsSetup=false;
  else if(legacyValid){s=Records.migrate(legacy,Date.now(),detect());needsSetup=false}
  else{s=Records.fresh(Date.now(),detect());needsSetup=true}
  if(!needsSetup){try{localStorage.setItem('hitoiki.setupDone','1')}catch{}}
  if(!read(EK,null)){try{const pref=await cap().Preferences?.get({key:EK});if(pref?.value)setEntitlement(JSON.parse(pref.value))}catch{}}
  probePreviousBackup();
  refreshInvite();
  if(needsSetup){
   showSetup();refreshEntitlement();
  }else{
   if(launchMayStart()&&!userInteracted)openAppOpenWindow(launchStartedAt+LAUNCH_AD_WINDOW_MS);
   try{save()}catch{notify(t('backup'))}
   // Render home immediately. Only SDK App Open ads can appear inside
   // the unchanged initial window; any interaction cancels that window.
   // Late loads remain cached for a later eligible opportunity.
   render();refresh();
   loadAffiliate();
   if(appOpenWindowActive())scheduleLaunchAd();else refreshEntitlement();
   await syncDeliveredNotifications();
   scheduleAchievements();
  }
 }
 boot();
 setInterval(tick,1000);

})();

'use strict';
/* Invitation entitlement never enters records, backups, store entitlement or
 * WebView storage. A native Keystore-protected preimage is rechecked online. */
(()=>{
 const APP='jp.abc.hitoiki', MAX=262144, LEASE=60000;
 const normalize=value=>typeof value==='string'?value.trim().toUpperCase():'';
 const validCode=value=>/^MUSE-[A-F0-9]{32}$/.test(value);
 const date=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value?Date.parse(value):NaN;
 async function hash(code){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code))),x=>x.toString(16).padStart(2,'0')).join('')}
 function registry(raw){
  if(typeof raw!=='string'||raw.length>MAX||new TextEncoder().encode(raw).length>MAX)throw Error('registry');
  const doc=JSON.parse(raw);
  if(!doc||doc.schemaVersion!==1||doc.algorithm!=='SHA-256'||!Array.isArray(doc.codes)||doc.codes.length>1000)throw Error('registry');
  const ids=new Set(), hashes=new Set();
  for(const r of doc.codes){
   if(!r||typeof r.id!=='string'||!r.id||r.id.length>80||ids.has(r.id)||typeof r.hash!=='string'||! /^[a-f0-9]{64}$/.test(r.hash)||hashes.has(r.hash)||typeof r.enabled!=='boolean'||!Array.isArray(r.apps)||!r.apps.length||r.apps.some(a=>typeof a!=='string'||! /^[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+$/.test(a))||!['lifetime','fixed'].includes(r.type)||!Number.isFinite(date(r.issuedAt))||(r.type==='lifetime'?r.expiresAt!==null:!Number.isFinite(date(r.expiresAt))||date(r.expiresAt)<=date(r.issuedAt)))throw Error('registry');
   ids.add(r.id);hashes.add(r.hash);
  }
  return doc.codes;
 }
 async function evaluate(code,raw,now,app=APP){
  if(!validCode(code))return {status:'invalid'};
  if(!Number.isSafeInteger(now)||now<=0)throw Error('server-time');
  const digest=await hash(code),r=registry(raw).find(r=>r.hash===digest&&r.apps.includes(app));
  if(!r)return {status:'invalid'};
  if(!r.enabled)return {status:'stopped'};
  if(now<date(r.issuedAt))return {status:'invalid'};
  const until=r.type==='fixed'?date(r.expiresAt):0;
  if(until&&now>=until)return {status:'expired',expiresAt:until};
  return {status:'active',type:r.type,expiresAt:until,leaseMs:Math.min(LEASE,until?until-now:LEASE)};
 }
 function create(plugin,changed=()=>{},clock=()=>performance.now()){
  let state={status:plugin?'checking':'unsupported'},deadline=0,nextPoll=0,stored=false,pending=null,epoch=0;
  const active=()=>state.status==='active'&&clock()<deadline;
  const snapshot=()=>({...state,status:state.status==='active'&&!active()?'checking':state.status,active:active(),stored});
  function update(next,start=clock()){
   if(next.status==='active'){
    deadline=start+next.leaseMs;
    if(clock()>=deadline)next={status:'checking'};
   }else deadline=0;
   const before=state;
   state=next;
   if(before.status!==next.status||before.type!==next.type||before.expiresAt!==next.expiresAt)changed(snapshot());
  }
  const timeout=(p,ms=11000)=>new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('timeout')),ms);
   Promise.resolve(p).then(v=>{clearTimeout(timer);resolve(v)},e=>{clearTimeout(timer);reject(e)});
  });
  async function verify(code){
   const start=clock();
   const res=await timeout(plugin.readRegistry());
   const next=await evaluate(code,res?.json,res?.serverTime);
   return {next,start};
  }
  function enqueue(fn){
   if(pending)return pending;
   const mine=epoch;
   pending=Promise.resolve().then(()=>fn(mine)).finally(()=>{pending=null});
   return pending;
  }
  function refresh(){
   if(!plugin)return Promise.resolve(snapshot());
   return enqueue(async mine=>{
    try{
     const saved=await timeout(plugin.loadCode());
     if(mine!==epoch)return snapshot();
     if(!saved||typeof saved.code!=='string')throw Error('storage');
     stored=!!saved.code;
     if(!stored){update({status:'none'});return snapshot()}
     const {next,start}=await verify(saved.code);
     if(mine===epoch)update(next,start);
    }catch{if(mine===epoch)update({status:'unavailable'})}
    finally{nextPoll=clock()+45000}
    return snapshot();
   });
  }
  async function activate(value){
   const code=normalize(value);
   if(!validCode(code))return {status:'invalid'};
   if(!plugin)return {status:'unsupported'};
   while(pending)await pending;
   return enqueue(async mine=>{
    try{
     const {next,start}=await verify(code);
     if(mine!==epoch)return {status:'unavailable'};
     if(next.status!=='active')return next;
     const write=await timeout(plugin.storeCode({code}));
     if(write?.ok!==true)throw Error('storage');
     if(mine!==epoch)return {status:'unavailable'};
     stored=true;update(next,start);nextPoll=clock()+45000;
     return snapshot();
    }catch{return {status:'unavailable'}}
   });
  }
  async function remove(){
   if(!plugin)return {status:'unsupported'};
   while(pending)await pending;
   return enqueue(async()=>{
    try{const r=await timeout(plugin.clearCode());if(r?.ok!==true)throw Error('storage');stored=false;update({status:'none'});return snapshot()}catch{return {status:'unavailable'}}
   });
  }
  function suspend(){
   epoch++; if(state.status==='active')update({status:'checking'});
   nextPoll=0;
  }
  function tick(){
   if(state.status==='active'&&!active()){
    // If the fixed deadline was the lease limit, mark it expired now;
    // otherwise the lease needs renewal. Never wait another poll cycle.
    const expired=state.type==='fixed'&&state.leaseMs<LEASE;
    update(expired?{status:'expired',expiresAt:state.expiresAt}:{status:'checking'});nextPoll=0;
   }
   if((stored||state.status==='unavailable'||state.status==='checking')&&clock()>=nextPoll&&!pending)refresh();
  }
  return {active,snapshot,refresh,activate,remove,suspend,tick};
 }
 globalThis.HitoikiInvite=Object.freeze({normalize,validCode,hash,registry,evaluate,create});
})();

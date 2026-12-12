import {admobSettings} from './admob-settings.js';
import {applyRakutenPrices} from './rakuten-price.js';
import {enterSpace,labStatus,setLabLimit} from './lab-space.js';
import {linkedOwner,linkOwner,manageOwnerDevices} from './owner-device.js';
import {auth} from './auth.js';
import {admin,publicData,ownerAffiliate,ownerAffiliateImage,testDevice} from './operations.js';
import {reserveBudget,applyBudget,settleBudget,trackBudgetDB} from './budget.js';
import {forum} from './forum-server.js';
import adminHTML from './admin.html?raw';
import names from './scenes.json';
const baseScenes=names.flatMap((name,i)=>['morning','day','evening','night'].map(phase=>{const id=String(i+1).padStart(3,'0')+'-'+phase;return {id,name,phase,url:'/scenes/'+id+'.webp'}}));
const json=(data,status=200)=>{const body=JSON.stringify(data);return new Response(body,{status,headers:{'Content-Type':'application/json; charset=utf-8','Content-Length':String(new TextEncoder().encode(body).length),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})};
async function digest(text){const a=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return Array.from(new Uint8Array(a),b=>b.toString(16).padStart(2,'0')).join('')}
const LANG=['ja','en','ko','zh-CN','zh-TW','th','vi','id','es','fr','de','pt'];
async function parse(req,max){
  if(Number(req.headers.get('content-length')||0)>max)throw Object.assign(Error('Request too large'),{status:413});
  const stream=req.body?.getReader();if(!stream)return {};
  const dec=new TextDecoder();let size=0,text='';
  while(true){const {value,done}=await stream.read();if(done)break;size+=value.length;if(size>max){await stream.cancel();throw Object.assign(Error('Request too large'),{status:413})}text+=dec.decode(value,{stream:true})}
  text+=dec.decode();
  return req.headers.get('content-type')?.includes('application/x-www-form-urlencoded')?Object.fromEntries(new URLSearchParams(text)):JSON.parse(text||'{}')
}
export async function dispatch(req,env,lab=false){
  const url=new URL(req.url),path=url.pathname;
  if(/^\/(editions|play|edition-media)\//.test(path))return Response.redirect(url.origin+'/',302);
  if(path!=='/operator'&&path!=='/operator/'&&!path.startsWith('/api/'))return null;
  const method=req.method;
  if(!['GET','POST'].includes(method))return json({error:'Method unavailable'},405);
  if(method==='POST'&&req.headers.get('origin')!==url.origin)return json({error:'Origin rejected'},403);
  const raw=req.headers.get('cookie')?.match(/(?:^|;\s*)hitoiki_device=([a-f0-9]{64})(?:;|$)/)?.[1];
  const token=raw||[...crypto.getRandomValues(new Uint8Array(32))].map(b=>b.toString(16).padStart(2,'0')).join('');
  const uid=await digest(token),meter=env.DB,now=Date.now(),day=new Date(now+9*3600000).toISOString().slice(0,10);
  let db=meter;
  const region=req.cf?.country||req.headers.get('cf-ipcountry')||'';
  const country=/^[A-Z]{2}$/.test(region)?region:'unknown';
  const lang=LANG.includes(url.searchParams.get('lang'))?url.searchParams.get('lang'):'en';
  const ctx={db,now,json,uid,country,lang,baseScenes,adminHTML,ownerPath:lab?'/operator?owner=1':'/operator',ownerHash:env.OWNER_EMAIL_SHA256||''};
  let reservation;async function finish(res){if(!raw){res=new Response(res.body,res);res.headers.append('Set-Cookie','hitoiki_device='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=31536000')}return reservation?await settleBudget(meter,reservation,res):res}
  try{
    const trialAdmin=path==='/api/admin/trial'||path==='/api/admin/admob';
    const isAdmin=path.startsWith('/api/admin/')||path==='/operator'||path==='/operator/';
    const labOwner=lab&&/^[a-f0-9]{64}$/i.test(ctx.ownerHash)&&(
      (path==='/operator'||path==='/operator/')&&url.searchParams.get('owner')==='1'||
      isAdmin&&req.headers.get('cookie')?.includes('__Host-hitoiki_owner='));
    if(labOwner){
      const credentials=method==='POST'&&(path==='/operator'||path==='/operator/')?await parse(req,4096):null;
      const rejected=await auth(req,env,path,credentials,ctx);
      if(rejected)return finish(rejected);
      const body=method==='POST'?await parse(req,24000000):{};
      reservation=await reserveBudget(meter,{path,method,body},now);
      ctx.db=trackBudgetDB(meter,reservation);
      if(path==='/api/admin/admob')return finish(await admobSettings(ctx,method==='GET'?null:body));
      if(trialAdmin){
        if(method==='GET')return finish(json(await labStatus(ctx.db)));
        if(body.op==='capacity')return finish(await setLabLimit(ctx.db,body.limit)?json(await labStatus(ctx.db)):json({error:'試用人数を確認してください。'},400));
        return finish(await manageOwnerDevices(ctx,body));
      }
      return finish(await admin(req,env,path,body,ctx)??json({error:'Unavailable'},404));
    }
    if(trialAdmin)return finish(json({error:'オーナー認証が必要です。'},403));
    if(!lab&&isAdmin&&path.startsWith('/api/admin/')&&path!=='/api/admin/logout'){const rejected=await auth(req,env,path,{},ctx);if(rejected)return finish(rejected)}
    if(lab&&isAdmin&&path.startsWith('/api/admin/')&&!raw)return json({error:'Open the trial management page first'},428);
    if(lab&&method==='POST'&&!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'JSON required'},415);
    const body=method==='POST'?await parse(req,isAdmin?24000000:220000):{};
    reservation=await reserveBudget(meter,{path,method,body},now);
    if(lab&&['/operator','/operator/'].includes(path)){
      if(method!=='GET')return finish(json({error:'Method unavailable'},405));
      return finish(new Response(adminHTML,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private,no-store','X-Robots-Tag':'noindex,nofollow','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"frame-ancestors 'self'"}}))
    }
    // The authenticated owner's preview uses the same data as owner administration.
    if(lab&&!isAdmin&&ctx.ownerHash&&req.headers.get('cookie')?.includes('__Host-hitoiki_owner=')&&req.headers.get('oai-authenticated-user-id')){
      const probe=new Request(url.origin+'/api/admin/state',{headers:req.headers});
      ctx.ownerPreview=(await auth(probe,env,'/api/admin/state',{},ctx))===null;
    }
    if(lab&&!isAdmin){
      const tracked={...ctx,db:trackBudgetDB(meter,reservation)};
      if(path==='/api/owner-device'&&method==='POST')return finish(await linkOwner(req,tracked,body));
      ctx.ownerDevice=await linkedOwner(req,tracked);
      ctx.ownerPreview ||= ctx.ownerDevice;
    }
    if(lab&&method==='GET'&&path==='/api/affiliate'){
      const data=await ownerAffiliate(trackBudgetDB(meter,reservation),ctx);
      const ads=await applyRakutenPrices(data.ads,trackBudgetDB(meter,reservation),env,url.origin,now);
      return finish(json({...data,ads,country}));
    }
    if(lab&&method==='GET'&&path.startsWith('/api/affiliate-image/')){
      const row=await ownerAffiliateImage(trackBudgetDB(meter,reservation),path.slice('/api/affiliate-image/'.length),now);
      return finish(row?new Response(new Uint8Array(row.bytes),{headers:{'Content-Type':row.mime,'Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff'}}):json({error:'Image unavailable'},404));
    }
    if(lab&&!ctx.ownerPreview)db=await enterSpace(meter,uid,now);
    ctx.db=trackBudgetDB(db,reservation);
    if(lab&&isAdmin&&body.op==='restore'&&body.section==='backup'&&new TextEncoder().encode(JSON.stringify(body.data||{})).length>12*1024*1024)return finish(json({error:'試用環境の復元容量を超えています'},413));
    if(isAdmin){
      if(!lab&&(!path.startsWith('/api/admin/')||path==='/api/admin/logout')){const gate=await auth(req,env,path==='/operator/'?'/operator':path,body,ctx);if(gate)return finish(gate)}
      return finish(await admin(req,env,path,body,ctx)??json({error:'Unavailable'},404))
    }
    if(path.startsWith('/api/image/')){const row=await db.prepare('SELECT mime,bytes FROM media WHERE id=?').bind(path.slice(11)).first();return row?new Response(new Uint8Array(row.bytes),{headers:{'Content-Type':row.mime,'Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff'}}):json({error:'Image unavailable'},404)}
    ctx.testAllowed=lab;
    if(!lab&&req.headers.get('cookie')?.includes('__Host-hitoiki_owner=')&&req.headers.get('oai-authenticated-user-id')){
      const ownerCheck=new Request(url.origin+'/api/admin/state',{headers:req.headers});
      ctx.testAllowed=(await auth(ownerCheck,env,'/api/admin/state',{},ctx))===null
    }
    const data=await publicData(ctx);ctx.config=data.config=applyBudget(data.config,reservation);
    let publishedAdIds=new Set();
    if(lab&&!ctx.ownerPreview&&data.config.affiliate&&!data.config.maintenance&&(path==='/api/session'||path==='/api/ad-event')){
      const published=await ownerAffiliate(trackBudgetDB(meter,reservation),{...ctx,country:data.test?.country||country,lang:data.test?.language||lang});
      if(!published.enabled)data.ads=[];
      else {
        publishedAdIds=new Set(published.ads.map(ad=>ad.id));
        data.ads=[...published.ads,...data.ads.filter(ad=>!publishedAdIds.has(ad.id))];
      }
    }
    if(!ctx.testAllowed)delete data.test;
    if(ctx.config.maintenance)Object.assign(ctx.config,{board:false,posts:false,comments:false,images:false,translation:false,purchases:false,support:false,affiliate:false,launch:false,returnAd:false,banner:false});
    if(ctx.config.maintenance)data.ads=[];
    if(lab&&path==='/api/owner-test'&&method==='POST'){
      if(!ctx.ownerDevice)return finish(json({error:'オーナー端末の登録が必要です。'},403));
      if(!['free','monthly','lifetime','restore','day1','day8','shareReturn','reset','support'].includes(body.id))return finish(json({error:'試用項目を確認してください。'},400));
      try{return finish(json({ok:true,test:await testDevice(ctx,body.id,body.data||{})}))}
      catch(error){return finish(json({error:error.message},400))}
    }
    if(path==='/api/session'&&method==='GET'){
      const agent=req.headers.get('user-agent')||'',os=/Android/i.test(agent)?'Android':/iPhone|iPad|iPod/i.test(agent)?'iOS':/Windows/i.test(agent)?'Windows':/Mac/i.test(agent)?'macOS':/Linux/i.test(agent)?'Linux':'unknown';
      if(!ctx.ownerPreview)await db.batch([db.prepare("INSERT INTO visitors(id,first,last,country,lang,os) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET last=excluded.last,country=excluded.country,lang=excluded.lang,os=excluded.os").bind(uid,now,now,country,lang,os),db.prepare('INSERT OR IGNORE INTO days(uid,day) VALUES(?,?)').bind(uid,day)]);
      if(!['monthly','lifetime'].includes(data.test?.plan))data.ads=await applyRakutenPrices(data.ads,trackBudgetDB(meter,reservation),env,url.origin,now);
      return finish(json({...data,country,...(ctx.ownerDevice?{ownerDevice:true}:{}),...(ctx.ownerTrialToken?{ownerTrialToken:ctx.ownerTrialToken}:{})}))
    }
    if(path==='/api/ad-event'&&method==='POST'){
      if(!['click','view'].includes(body.kind)||!data.ads?.some(a=>a.id===body.id)||['monthly','lifetime'].includes(data.test?.plan))return finish(json({error:'Unavailable'},400));
      const adDB=publishedAdIds.has(body.id)?trackBudgetDB(meter,reservation):ctx.db;
      await adDB.prepare('INSERT INTO ad_hits(id,kind,country,day) VALUES(?,?,?,?) ON CONFLICT(id,kind,country,day) DO UPDATE SET n=n+1').bind(body.id,body.kind,data.test?.country||country,day).run();
      return finish(json({ok:true}))
    }
    if(path==='/api/board'&&method==='POST'&&body.op!=='erase'){
      const trusted=!lab&&req.headers.get('oai-authenticated-user-id');
      if(trusted){const key=await digest('board-account:'+trusted);
        const restricted=await ctx.db.prepare('SELECT 1 AS blocked FROM board_principals b JOIN forum_people p ON p.uid=b.uid WHERE b.principal=? AND p.until_ms>? LIMIT 1').bind(key,now).first();
        if(restricted)return finish(json({error:'Posting privileges suspended.'},403));
        if(body.op==='consent')await ctx.db.prepare('INSERT OR IGNORE INTO board_principals(uid,principal) VALUES(?,?)').bind(uid,key).run()
      }
    }
    if(path==='/api/board'&&body.op==='erase'){const result=await forum(req,env,path,body,ctx);if(result.ok)await db.batch([db.prepare('DELETE FROM visitors WHERE id=?').bind(uid),db.prepare('DELETE FROM days WHERE uid=?').bind(uid),...(lab?[]:[db.prepare('DELETE FROM board_principals WHERE uid=? AND NOT EXISTS (SELECT 1 FROM forum_people WHERE uid=? AND until_ms>?)').bind(uid,uid,now)])]);return finish(result)}
    return finish(await forum(req,env,path,body,ctx)??json({error:'Unavailable'},404))
  }catch(e){console.error('hitoiki endpoint',path,e.name,e.status||500);
    if(!e.status||e.status>=500){
      const kind=path.startsWith('/api/ad-event')?'ad_error':path.startsWith('/api/board')?'board_error':'service_error';
      try{await db.prepare('INSERT INTO owner_auth_audit(at,kind,detail) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM owner_auth_audit WHERE kind=? AND at>?)').bind(now,kind,String(e.status||503),kind,now-3600000).run()}catch{}
    }
    return finish(json({error:e.status?e.message:'Service temporarily unavailable'},e.status||503))}
}

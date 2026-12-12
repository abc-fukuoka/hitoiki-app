import {mkdir,mkdtemp,readFile,writeFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {createHash,createHmac} from 'node:crypto';
import assert from 'node:assert/strict';
const checkout=fileURLToPath(new URL('../',import.meta.url));
const assets=join(checkout,'tests','schema');
const read=path=>readFile(path,'utf8');
const get=async file=>{try{return await read(join(checkout,'worker',file))}catch{return read(join(assets,file))}};
const scratch=await mkdtemp(join(tmpdir(),'hitoiki-api-'));
const store=new DatabaseSync(':memory:');
const owner='integration@example.test', ownerHash=createHash('sha256').update(owner).digest('hex');
const origin='https://trial.integration.test';
let pass=0;
function check(name,fn){return Promise.resolve().then(fn).then(()=>{pass++;console.log('PASS',name)})}
const db={
 prepare(text){
  const native=store.prepare(text);
  function bound(args){
   args=args.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v);
   return {bind:(...v)=>bound(v),first:async col=>{const r=native.get(...args);if(r)for(const [k,v] of Object.entries(r))if(v instanceof Uint8Array)r[k]=Array.from(v);return col?r?.[col]??null:r||null},all:async()=>({success:true,results:native.all(...args)}),
    run:async()=>{const r=native.run(...args);return {success:true,meta:{changes:r.changes,last_row_id:r.lastInsertRowid}}},
    exec:()=>native.columns().length?{success:true,results:native.all(...args)}:{success:true,meta:native.run(...args)}}
  } return bound([])
 },
 async batch(statements){store.exec('BEGIN');try{const values=statements.map(q=>q.exec());store.exec('COMMIT');return values}catch(e){store.exec('ROLLBACK');throw e}}
};
function totp(secret) {
 const bits=Array.from(secret,c=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5,'0')).join('');
 const key=Buffer.from(bits.match(/.{8}/g).map(s=>parseInt(s,2))), counter=Buffer.alloc(8);
 counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
 const digest=createHmac('sha1',key).update(counter).digest();
 return String((digest.readUInt32BE(digest[19]&15)&0x7fffffff)%1000000).padStart(6,'0');
}
try{
 await writeFile(join(scratch,'package.json'),'{"type":"module"}');
 const awaitedAdmin=await get('admin.html');
 const files=['trial.js','operations.js','auth.js','forum-server.js','moderation.js','budget.js','lab-space.js','rakuten-price.js','owner-device.js','admob-settings.js'];
 for(const f of files){
  let src=await get(f);
  src=src.replace(/import (\w+) from ['"]([^'"]+)\?raw['"];/g,(all,n,path)=>'const '+n+'=__RAW_'+n+'__;');
  if(src.includes('__RAW_adminHTML__'))src=src.replace('__RAW_adminHTML__',()=>JSON.stringify(''+awaitedAdmin));
  if(f==='lab-space.js')src=src.replace("import tables from './lab-tables.json';",'const tables='+await get('lab-tables.json')+';');
  if(f==='trial.js'){
   src=src.replace(/ownerHash:'[a-f0-9]{64}'/,"ownerHash:'"+ownerHash+"'").replace(/import names from '.\/scenes.json';/,'const names='+await get('scenes.json')+';');
  }
  await writeFile(join(scratch,f),src)
 }
 const migrationDir=join(checkout,'drizzle'), migrations=(await readdir(migrationDir)).filter(n=>n.endsWith('.sql')).sort();
 if(migrations.length>1 && !process.env.QA_RAW_SCHEMA){for(const f of migrations)store.exec(await read(join(migrationDir,f)));}
 else{for(const f of ['core.sql','auth.sql','forum.sql','operations.sql','budget.sql'])store.exec(await get(f))}
 if(process.env.QA_JST_BOUNDARY)Date.now=()=>Date.parse('2026-12-08T17:45:00Z');
 const {dispatch}=await import(pathToFileURL(join(scratch,'trial.js')));
 const env={DB:db,OWNER_EMAIL_SHA256:ownerHash};
 function device(identity={},country,lab=false){
  let jar={},csrf='';
  return {get csrf(){return csrf},set csrf(v){csrf=v},async req(path,payload,headers={}){
   const method=payload===undefined?'GET':'POST',form=payload instanceof URLSearchParams;
   const h={...identity,Origin:origin,'User-Agent':country==='JP'?'Mozilla Android':'Mozilla iPhone',cookie:Object.entries(jar).map(([k,v])=>k+'='+v).join('; '),...headers};
   if(method==='POST'){h['Content-Type']=form?'application/x-www-form-urlencoded':'application/json';if(csrf&&!('X-CSRF-Token' in headers))h['X-CSRF-Token']=csrf}
   const req=new Request(origin+path,{method,headers:h,...(method==='POST'?{body:form?payload.toString():JSON.stringify(payload)}:{})});
   if(country)Object.defineProperty(req,'cf',{value:{country}});
   const res=await dispatch(req,env,lab || path.includes('owner=1'));
   for(const line of res.headers.getSetCookie()){const c=line.split(';')[0],i=c.indexOf('=');jar[c.slice(0,i)]=c.slice(i+1)}
   const rawBytes=new Uint8Array(await res.clone().arrayBuffer()); const body=await res.text(), value=res.headers.get('content-type')?.includes('application/json')?JSON.parse(body):body;
   return {status:res.status,value,rawBytes,jar:{...jar},headers:res.headers};
  }}
 }
 const a=device({},'JP'), b=device({},'US'), op=device({'oai-authenticated-user-id':'owner-fixture','oai-authenticated-user-email':owner});
 const state=async()=>{const res=await op.req('/api/admin/state');assert.equal(res.status,200,JSON.stringify(res.value));return res.value};
 const action=(section,opName,data,id='')=>op.req('/api/admin/action',{op:opName,section,id,data});
 await check('separate owner boundary; platform owner plus live TOTP required',async()=>{
  assert.equal((await a.req('/api/admin/state')).status,403);
  assert.equal((await op.req('/api/admin/state')).status,401);
  const setup=await op.req('/operator'), secret=setup.value.match(/<code>([A-Z2-7]+)<\/code>/)[1];
  assert.equal(setup.headers.get('referrer-policy'),'same-origin');
  const denied=await op.req('/operator',new URLSearchParams({code:totp(secret)}),{Origin:'https://other.test'});
  assert.equal(denied.status,403);
  const out=await op.req('/operator',new URLSearchParams({nonce:setup.jar.__Host_hitoiki_form||setup.jar['__Host-hitoiki_form'],code:totp(secret)}));
  assert.equal(out.status,303,JSON.stringify(out.value));
  const page=await op.req('/operator');op.csrf=page.value.match(/name="csrf-token" content="([a-f0-9]{64})"/)[1];
  assert.equal((await op.req('/api/admin/action',{op:'save',section:'config',data:{}},{'X-CSRF-Token':'invalid'})).status,403);
  await state()
 });
 await check('session counts two browser devices; same-device refresh deduplicated; no seeded metrics',async()=>{
  const r=await a.req('/api/session?lang=ja');assert.equal(r.status,200,JSON.stringify(r.value));
  await a.req('/api/session?lang=ja');await b.req('/api/session?lang=en');
  assert.equal(store.prepare('SELECT COUNT(*) AS n FROM visitors').get().n,2);
  assert.equal(store.prepare('SELECT COUNT(*) AS n FROM days').get().n,2);
  assert.equal(store.prepare('SELECT COUNT(*) AS n FROM visitors WHERE country=? AND os=? AND lang=?').get('JP','Android','ja').n,1)
 });
 await check('device ownership, cross-device reading, posting limits',async()=>{
  const payload={op:'post',nick:'A',body:'Taking this one day at a time.',lang:'en'};
  assert.equal((await a.req('/api/board',payload)).status,403);
  assert.equal((await a.req('/api/board',{op:'consent'})).status,200);
  assert.equal((await b.req('/api/board',{op:'consent'})).status,200);
  const post=await a.req('/api/board',payload);assert.equal(post.status,201,JSON.stringify(post.value));
  assert.equal((await a.req('/api/board',payload)).status,429);
  const read=await b.req('/api/board');assert.equal(read.value.items[0].owned,false);
  assert.equal((await b.req('/api/board',{op:'edit',id:post.value.id,body:'Unauthorized',nick:'B'})).status,403)
 });
 await check('emergency switch reflected immediately and restorable; session still usable',async()=>{
  const paused=await action('config','save',{board:false},'emergency');assert.equal(paused.status,200,JSON.stringify(paused.value));
  assert.equal((await b.req('/api/session?lang=en')).value.config.board,false);
  assert.equal((await a.req('/api/board')).status,503);
  assert.equal((await action('config','save',{board:true},'emergency')).status,200);
  assert.equal((await b.req('/api/board')).status,200)
 });
 await check('unavailable media returns 404; raw bodies limited; ad fraud IDs rejected',async()=>{
  assert.equal((await b.req('/api/image/not-existing')).status,404);
  assert.equal((await b.req('/api/board',{op:'post',body:'x'.repeat(225000)})).status,413);
  assert.equal((await b.req('/api/ad-event',{id:'missing',kind:'click'})).status,400);
  assert.equal((await b.req('/api/board',{op:'consent'},{Origin:'https://other.test'})).status,403)
 });
 await check('country and language ad eligibility, recorded views/clicks, no remote service calls',async()=>{
  const adData={title:'Test reward',url:'https://example.org/gift',country:'JP',language:'ja',enabled:true};
  assert.equal((await action('ads','save',adData)).status,200);
  const jp=await a.req('/api/session?lang=ja'), us=await b.req('/api/session?lang=ja');
  assert.ok(jp.value.plans.some(p=>p.kind==='monthly'&&p.price===100));assert.ok(jp.value.plans.some(p=>p.kind==='lifetime'&&p.price===500));
  assert.deepEqual(jp.value.plans.filter(p=>p.kind==='support').map(p=>p.price).sort((a,b)=>a-b),[100,300,500,1000,3000,5000]);
  assert.equal(jp.value.ads.length,1);assert.equal(us.value.ads.length,0);
  assert.equal((await a.req('/api/session?lang=en')).value.ads.length,0);
  const id=jp.value.ads[0].id;
  for(const kind of ['view','click'])assert.equal((await a.req('/api/ad-event?lang=ja',{id,kind})).status,200);
  assert.equal((await b.req('/api/ad-event?lang=ja',{id,kind:'click'})).status,400);
  const st=await state();assert.equal(st.stats.totalUsers,2);assert.equal(st.stats.todayUsers,2);assert.equal(st.stats.newToday,2);assert.equal(st.stats.hits.length,2);
  assert.equal((await action('ads','remove',{},id)).status,200);
  assert.equal((await a.req('/api/session?lang=ja')).value.ads.length,0)
 });
 await check('default catalog 175×4; uploaded original bytes, duplicate prevention, deletion and fallback',async()=>{
  const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jh2sAAAAASUVORK5CYII=';
  const base=(await a.req('/api/session?lang=ja')).value.catalog;
  assert.equal(base.length,700);
  const data={name:'試験用',time:'day',image,enabled:true};
  const added=await action('backgrounds','save',data);assert.equal(added.status,200,JSON.stringify(added.value));
  const plus=(await b.req('/api/session')).value.catalog;assert.equal(plus.length,701);
  const found=plus.find(s=>s.name==='試験用');assert.ok(found.url.startsWith('/api/image/'));
  const media=await a.req(found.url);assert.equal(media.status,200);assert.equal(media.headers.get('Content-Type'),'image/png');assert.deepEqual(Buffer.from(media.rawBytes),Buffer.from(image.split(',')[1],'base64'));
  assert.ok((await action('backgrounds','save',data)).status>=400);
  assert.equal((await action('backgrounds','remove',{},found.id)).status,200);
  const after=(await a.req('/api/session')).value.catalog;assert.deepEqual(after,base)
 });
 await check('quota simulation blocks only chosen operator device; no testing by public visitors',async()=>{
  const test=await action('test','test',{},'quotaLimit');assert.equal(test.status,200,JSON.stringify(test.value));
  assert.equal((await op.req('/api/session')).value.config.board,false);
  assert.equal((await b.req('/api/session')).value.config.board,true);
  assert.equal((await b.req('/api/admin/action',{section:'test',op:'test',id:'lifetime',data:{}})).status,403);
  assert.equal((await action('test','test',{},'reset')).status,200)
 });
 await check('loginless lab is private to each tester, including content, actions and backup',async()=>{
  const x=device({},'JP',true), y=device({},'JP',true);
  assert.equal((await x.req('/operator')).status,200);assert.equal((await y.req('/operator')).status,200);
  const xx=await x.req('/api/admin/state');assert.equal(xx.status,200,JSON.stringify(xx.value));assert.equal(xx.value.backgrounds.length,700);assert.equal(xx.value.inquiries.length,0);
  const put=(client,body)=>client.req('/api/admin/action',body);
  const ad={op:'save',section:'ads',data:{title:'lab-only',url:'https://example.org',enabled:true}};
  assert.equal((await put(x,ad)).status,200);
  assert.equal((await x.req('/api/session')).value.ads.length,1);
  assert.equal((await y.req('/api/session')).value.ads.length,0);
  assert.equal((await x.req('/api/board',{op:'consent'})).status,200);
  assert.equal((await x.req('/api/board',{op:'post',nick:'Demo',body:'A sandbox post.',lang:'en'})).status,201);
  assert.equal((await y.req('/api/board')).value.items.length,0);
  assert.equal((await x.req('/api/admin/state')).value.posts.length,1);
  assert.equal((await x.req('/api/admin/action',{...ad},{Origin:'https://other.test'})).status,403);
  assert.equal((await y.req('/api/admin/backup')).value.data.forum_posts.length,0);
  assert.equal((await put(x,{op:'test',id:'lifetime',section:'test',data:{}})).status,200);
  assert.equal((await x.req('/api/session')).value.test.plan,'lifetime');
  assert.equal((await y.req('/api/session')).value.test.plan,undefined);
  assert.equal((await state()).ads.length,0);
 });
 await check('a full trial rejects new visitors and authenticated owner can create and edit ads',async()=>{
  for(let i=1;i<=16;i++)store.prepare('INSERT OR IGNORE INTO lab_spaces(slot,visitor,touched) VALUES(?,?,?)').run(i,'fixture-'+i,Date.now());
  const newcomer=device({},'JP',true);
  assert.equal((await newcomer.req('/api/board')).status,200);
  assert.equal((await newcomer.req('/api/board',{op:'consent'})).status,200);
  const post=await newcomer.req('/api/board',{op:'post',nick:'Newcomer',body:'Trial capacity check',lang:'en'});
  assert.equal(post.status,201);
  const postId=post.value.id;
  assert.equal((await newcomer.req('/api/board?parent='+postId)).status,200);
  for(let i=17;i<=32;i++)store.prepare('INSERT OR IGNORE INTO lab_spaces(slot,visitor,touched) VALUES(?,?,?)').run(i,'fixture-'+i,Date.now());
  const full=store.prepare('SELECT slot,visitor FROM lab_spaces ORDER BY slot').all();
  const guest=device({},'JP',true);
  assert.equal((await guest.req('/api/session')).status,503);
  assert.equal((await guest.req('/operator?owner=1')).status,401);
  const ownerPage=await op.req('/operator?owner=1');
  assert.equal(ownerPage.status,200);
  assert.match(ownerPage.value,/csrf-token/);
  const csrf=op.csrf;
  const raw=op.req.bind(op);
  const data={title:'Owner trial reward',url:'https://example.org/reward',enabled:true,country:'JP',language:'ja',
   image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgQIAqLxheAAAAABJRU5ErkJggg=='};
  // Route the existing authenticated test identity through the trial owner path.
  const admin=(path,body)=>raw(path+'?owner=1',body,{'X-CSRF-Token':csrf});
  const ids={mode:'test',androidApp:'ca-app-pub-3940256099942544~3347511713',androidBanner:'ca-app-pub-3940256099942544/9214589741',androidLaunch:'',androidReturn:'',iosApp:'',iosBanner:'',iosLaunch:'',iosReturn:''};
  assert.equal((await guest.req('/api/admin/admob',ids)).status,403);
  assert.equal((await admin('/api/admin/admob',{...ids,androidApp:ids.androidBanner})).status,400);
  assert.equal((await admin('/api/admin/admob',ids)).value.settings.androidApp,ids.androidApp);
  assert.equal((await admin('/api/admin/admob',{...ids,mode:'production',androidApp:''})).value.connected,false);
  assert.equal((await admin('/api/admin/admob')).value.settings.androidApp,undefined);
  const trial=await admin('/api/admin/trial');
  assert.deepEqual(trial.value,{used:32,limitNow:32,maximum:32});
  assert.equal((await guest.req('/api/admin/trial',{op:'issue'})).status,403);
  assert.equal((await admin('/api/admin/trial',{op:'capacity',limit:33})).status,400);
  assert.equal((await admin('/api/admin/trial',{op:'capacity',limit:31})).value.limitNow,31);
  assert.equal((await newcomer.req('/api/board')).status,200);
  const {value:{code}}=await admin('/api/admin/trial',{op:'issue'});
  const linked=await guest.req('/api/owner-device',{code});
  assert.equal(linked.status,200);
  assert.match(linked.headers.getSetCookie().join(' '),/Secure; HttpOnly; SameSite=Strict/);
  const fresh=device({},'JP',true);
  assert.equal((await fresh.req('/api/owner-device',{code})).status,400);
  assert.equal((await fresh.req('/api/board',undefined,{cookie:'__Host-hitoiki_trial_owner='+linked.jar['__Host-hitoiki_trial_owner']})).status,503);
  const resumed=device({},'JP',true);
  assert.equal((await resumed.req('/api/board',undefined,{cookie:Object.entries(linked.jar).map(([k,v])=>k+'='+v).join('; ')})).status,200);
  assert.equal((await guest.req('/api/admin/trial')).status,403);
  assert.equal((await guest.req('/api/session')).value.ownerDevice,true);
  assert.equal((await guest.req('/api/owner-test',{id:'lifetime'})).status,200);
  assert.equal((await guest.req('/api/session')).value.test.plan,'lifetime');
  assert.equal((await admin('/api/admin/trial',{op:'revoke'})).status,200);
  assert.equal((await guest.req('/api/board')).status,503);
  assert.equal((await admin('/api/admin/trial',{op:'capacity',limit:32})).status,200);
  const created=await admin('/api/admin/action',{op:'save',section:'ads',data});
  assert.equal(created.status,200,JSON.stringify(created.value));
  const edited=await admin('/api/admin/action',{op:'save',section:'ads',id:created.value.id,data:{...data,title:'Updated reward'}});
  assert.equal(edited.status,200);
  const ownerState=await admin('/api/admin/state');
  assert.equal(ownerState.value.ads.find(a=>a.id===created.value.id).title,'Updated reward');
  const preview=await raw('/api/session?owner=1&lang=ja',undefined,{'cf-ipcountry':'JP'});
  assert.equal(preview.status,200);
  assert.equal(preview.value.ads.find(a=>a.id===created.value.id).title,'Updated reward');
  assert.ok(preview.value.ownerTrialToken);
  const publicSession=()=>newcomer.req('/api/session?lang=ja');
  const ad=(await publicSession()).value.ads.find(a=>a.id===created.value.id);
  assert.equal(ad.title,'Updated reward');
  const fullGuestAds=await guest.req('/api/affiliate?lang=ja');
  assert.equal(fullGuestAds.status,200);
  assert.equal(fullGuestAds.value.ads.find(a=>a.id===ad.id).title,'Updated reward');
  assert.match(ad.image,/^\/api\/affiliate-image\//);
  assert.equal((await newcomer.req(ad.image)).status,200);
  assert.equal((await newcomer.req('/api/session?lang=en')).value.ads.length,0);
  assert.equal((await newcomer.req('/api/ad-event?lang=ja',{id:ad.id,kind:'view'})).status,200);
  const change=async(op,id,fields={})=>admin('/api/admin/action',{op,section:'ads',id,data:fields});
  assert.equal((await change('toggle',ad.id,{enabled:false})).status,200);
  assert.ok(!(await publicSession()).value.ads.some(a=>a.id===ad.id));
  assert.equal((await newcomer.req(ad.image)).status,404);
  assert.equal((await change('toggle',ad.id,{enabled:true})).status,200);
  assert.ok((await publicSession()).value.ads.some(a=>a.id===ad.id));
  assert.equal((await change('remove',ad.id)).status,200);
  assert.ok(!(await publicSession()).value.ads.some(a=>a.id===ad.id));
  for(const plan of ['monthly','lifetime','free']){
   const changed=await admin('/api/admin/action',{op:'test',section:'test',id:plan,data:{}});
   assert.equal(changed.status,200);
   assert.equal((await raw('/api/session?owner=1')).value.test.plan,plan);
  }
  assert.deepEqual(store.prepare('SELECT slot,visitor FROM lab_spaces ORDER BY slot').all(),full);
 });
 console.log('All passed:',pass);
}finally{store.close();await rm(scratch,{recursive:true,force:true})}

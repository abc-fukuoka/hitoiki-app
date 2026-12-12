import {budgetState} from './budget.js';
import {forumState,forumAction,forumQuota} from './forum-server.js';
const sections={ads:['title','url','service','product','description','price','currency','image','imageUrl','button','country','language','minSavings','start','end','priority','format','mode','enabled'],backgrounds:['name','country','region','time','phase','image','priority','enabled'],plans:['name','kind','price','currency','enabled'],notices:['title','body','start','end','country','language','fixed','enabled'],translations:['key','language','text'],revenues:['date','service','country','clickCountry','ad','product','kind','status','amount','currency','rate','rateDate','fee','quantity']};
const settings={board:true,posts:true,comments:true,images:true,translation:true,share:true,banner:true,launch:true,returnAd:true,affiliate:true,purchases:true,support:true,launchDay:8,returnDay:8,bannerDay:1,minIntervalMinutes:120,dailyCap:2,adCountry:'',testMode:true,maintenance:false,postIntervalSec:10,postsPerHour:20};
const flags={newPosts:'posts',sharing:'share',startupAds:'launch',returnAds:'returnAd',bannerAds:'banner',startupDay:'launchDay',minInterval:'minIntervalMinutes',postInterval:'postIntervalSec',postLimit:'postsPerHour'};
const nums=new Set(['minSavings','price','priority','amount','rate','fee','quantity']);
const cleanConfig=data=>Object.fromEntries(Object.keys(data).flatMap(k=>{const key=flags[k]||k,v=data[k];if(!(key in settings))throw Error('不明な設定項目です');if(typeof v!==typeof settings[key]||typeof v==='number'&&(!Number.isSafeInteger(v)||v<0||v>1000000)||typeof v==='string'&&v.length>128)throw Error('設定値が不正です');return [[key,v]]}));
const stmt=(db,q,...p)=>p.length?db.prepare(q).bind(...p):db.prepare(q);
const all=async(db,q,...p)=>(await stmt(db,q,...p).all()).results||[];
const first=(db,q,...p)=>stmt(db,q,...p).first();
const query=(db,q,...p)=>stmt(db,q,...p).run();
const unpack=r=>r?JSON.parse(r.data):null;
const item=(db,s,id)=>first(db,'SELECT data FROM ops_items WHERE section=? AND id=?',s,String(id)).then(unpack);
const put=(db,s,id,d)=>stmt(db,'INSERT INTO ops_items(section,id,data) VALUES (?,?,?) ON CONFLICT(section,id) DO UPDATE SET data=excluded.data',s,String(id),JSON.stringify(d));
const audit=(ctx,op,sec,id,before=null,after=null)=>stmt(ctx.db,'INSERT INTO ops_audit(at,op,section,target,previous,after) VALUES(?,?,?,?,?,?)',ctx.now,op,sec,String(id??''),before===null?null:JSON.stringify(before),after===null?null:JSON.stringify(after));
const normalizeLang=v=>({'zh-Hans':'zh-CN','zh-Hant':'zh-TW'}[v]||v);
const validId=v=>typeof v==='string'&&v.length>0&&v.length<=130&&!/[\x00-\x1f]/.test(v);
const checkedURL=v=>{try{const u=new URL(v);if(u.protocol!=='https:'||u.username||u.password)throw Error();return u.href}catch{throw Error('有効な HTTPS URL を指定してください')}};
function publicationTime(value){
 return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value)?value+'+09:00':value;
}
const adWindow=(r,now)=>r.enabled!==false&&(!r.start||Date.parse(publicationTime(r.start))<=now)&&(!r.end||Date.parse(publicationTime(r.end))>now);
const enabled=(r,ctx)=>adWindow(r,ctx.now)&&(!r.country||r.country==='*'||r.country.toUpperCase()===String(ctx.country||'unknown').toUpperCase())&&(!r.language||r.language==='*'||normalizeLang(r.language)===normalizeLang(ctx.lang));
const MEDIA_CAP=12*1024*1024, DB_CAP=16*1024*1024;
function catalog(base,overrides){const map=new Map((base||[]).map(r=>[String(r.id),r]));for(let r of overrides){const orig=map.get(String(r.id));map.set(String(r.id),{...orig,...r,phase:r.time||r.phase||orig?.phase,url:r.image||orig?.url})}return [...map.values()].filter(r=>!r.deleted).sort((a,b)=>(a.priority??0)-(b.priority??0))}
function groups(items){const g={};for(let r of items)(g[r.section]??=[]).push({...JSON.parse(r.data),id:r.id});return g}
async function seedPlans(db){
 if(await first(db,"SELECT name FROM ops_init WHERE name='plans-v1'"))return;
 const defaults=[['monthly','月額版','monthly',100],['lifetime','買い切り版','lifetime',500],...[100,300,500,1000,3000,5000].map(v=>['support-'+v,v+'円の支援','support',v])];
 const seeds=defaults.map(([id,name,kind,price])=>stmt(db,"INSERT OR IGNORE INTO ops_items(section,id,data) SELECT 'plans',?,? WHERE NOT EXISTS(SELECT 1 FROM ops_init WHERE name='plans-v1')",id,JSON.stringify({name,kind,price,currency:'JPY',enabled:true,builtin:true})));
 await db.batch([...seeds,stmt(db,"INSERT OR IGNORE INTO ops_init(name) VALUES('plans-v1')")]);
}
async function settingsFor(db){return {...settings,...await item(db,'config','current')}}
export async function ownerAffiliate(db,ctx){
 const config=await settingsFor(db);
 if(config.maintenance||!config.affiliate)return {enabled:false,ads:[]};
 const rows=groups(await all(db,"SELECT * FROM ops_items WHERE section='ads'")).ads||[];
 return {enabled:true,ads:rows.filter(r=>enabled(r,ctx)).map(r=>({
  ...affiliateView(r),
  image:r.image?.startsWith('/api/image/')?r.image.replace('/api/image/','/api/affiliate-image/'):r.image
 }))};
}
export async function ownerAffiliateImage(db,id,now){
 if(!/^[a-f0-9]{64}$/.test(id))return null;
 const config=await settingsFor(db);
 if(config.maintenance||!config.affiliate)return null;
 const rows=await all(db,"SELECT data FROM ops_items WHERE section='ads' AND json_extract(data,'$.image')=? AND coalesce(json_extract(data,'$.enabled'),1)=1",'/api/image/'+id);
 if(!rows.some(r=>adWindow(JSON.parse(r.data),now)))return null;
 return first(db,'SELECT mime,bytes FROM media WHERE id=?',id);
}
function affiliateView(r){
 return {...r,...(r.start?{start:publicationTime(r.start)}:{}),...(r.end?{end:publicationTime(r.end)}:{})};
}
export async function publicData(ctx){
 await seedPlans(ctx.db);
 const g=groups(await all(ctx.db,"SELECT * FROM ops_items WHERE section IN ('ads','backgrounds','plans','notices','translations','config')")),config={...settings,...(g.config||[])[0]};delete config.id;
 const test=ctx.uid&&ctx.testAllowed!==false?unpack(await first(ctx.db,'SELECT data FROM ops_device WHERE uid=?',ctx.uid))||{}:{};
 const env={...ctx,lang:test.language||ctx.lang,country:test.country||ctx.country},permitted=r=>enabled(r,env);
 const warnings=Math.max(Number(test.quota)||0,(await forumQuota(ctx.db))/DB_CAP*100);if(warnings>=80)config.images=false;if(warnings>=90)config.translation=false;if(warnings>=95)config.posts=false;if(warnings>=100)config.board=false;
 if(config.maintenance)for(const key of ['board','posts','comments','images','translation','share','banner','launch','returnAd','affiliate','purchases','support'])config[key]=false;
 const ads=config.affiliate?(g.ads||[]).filter(permitted).map(affiliateView).sort((a,b)=>(b.priority||0)-(a.priority||0)):[],notices=(g.notices||[]).filter(permitted).sort((a,b)=>Number(!!b.fixed)-Number(!!a.fixed));
 return {config,ads,notices,plans:(g.plans||[]).filter(r=>r.enabled!==false),catalog:catalog(ctx.baseScenes,g.backgrounds||[]).filter(r=>r.enabled!==false),translations:(g.translations||[]).filter(r=>normalizeLang(r.language)===normalizeLang(env.lang)),test};
}
async function statsFor(ctx){
 const db=ctx.db,day=new Date(ctx.now+9*3600000).toISOString().slice(0,10),month=day.slice(0,7)+'-01';
 const [s,trend,regions,langs,systems,hits,visitors,media,bytes,authAudit,opsAudit]=await Promise.all([
 first(db,'SELECT count(*) totalUsers, sum(CASE WHEN date(first/1000,\'unixepoch\',\'+9 hours\')=? THEN 1 ELSE 0 END) newToday, (SELECT count(DISTINCT uid) FROM days WHERE day=?) todayUsers, (SELECT count(DISTINCT uid) FROM days WHERE day>=?) monthUsers FROM visitors',day,day,month),
 all(db,'SELECT day, count(DISTINCT uid) AS n FROM days GROUP BY day ORDER BY day DESC LIMIT 366'),
 all(db,"SELECT country,count(*) n FROM visitors GROUP BY country ORDER BY n DESC"),all(db,'SELECT lang,count(*) n FROM visitors GROUP BY lang ORDER BY n DESC'),all(db,'SELECT os,count(*) n FROM visitors GROUP BY os ORDER BY n DESC'),
 all(db,'SELECT id,kind,country,sum(n) n FROM ad_hits GROUP BY id,kind,country'),all(db,'SELECT id,first,last,country,lang,os,plan FROM visitors ORDER BY last DESC LIMIT 3000'),
 first(db,'SELECT coalesce(sum(size),0) bytes FROM media'),forumQuota(db),all(db,'SELECT at,kind,detail FROM owner_auth_audit ORDER BY id DESC LIMIT 100'),all(db,'SELECT * FROM ops_audit ORDER BY id DESC LIMIT 250')]);
 return {stats:{...s,newToday:s.newToday||0,serverCost:null,paidUsers:null,trend,regions,langs,systems,hits},visitors,usage:{databaseBytes:bytes,databaseBudget:DB_CAP,imageBytes:media.bytes,imageBudget:MEDIA_CAP,usagePercent:Math.round(Math.max(bytes/DB_CAP,media.bytes/MEDIA_CAP)*100),bandwidth:'取得不可',monthlyCostJPY:'請求情報は未接続',database:'接続中',translation:'端末内',store:'未接続'},audit:opsAudit,events:authAudit};
}
async function analytics(ctx,period){
 const time=new Date(ctx.now+9*3600000),to=time.toISOString().slice(0,10);time.setUTCHours(0,0,0,0);
 if(period==='week')time.setUTCDate(time.getUTCDate()-(time.getUTCDay()+6)%7);else if(period==='month')time.setUTCDate(1);else if(period==='year')time.setUTCMonth(0,1);else if(period==='all')time.setTime(0);
 const from=time.toISOString().slice(0,10),begin=time.getTime()-9*3600000,span=Math.max(86400000,ctx.now-begin+1),db=ctx.db;
 const activity='WITH active AS (SELECT DISTINCT uid FROM days WHERE day BETWEEN ? AND ?) ';
 const [countries,languages,os,trend,retention,hits,previous,regionalRetention]=await Promise.all([
 all(db,activity+`SELECT v.country,COUNT(*) active, SUM(CASE WHEN v.first>=? THEN 1 ELSE 0 END) newUsers,SUM(CASE WHEN v.first<? THEN 1 ELSE 0 END) repeatUsers FROM visitors v JOIN active a ON a.uid=v.id GROUP BY v.country ORDER BY active DESC`,from,to,begin,begin),
 all(db,activity+'SELECT lang label,count(*) n FROM visitors v JOIN active a ON v.id=a.uid GROUP BY lang ORDER BY n DESC',from,to),
 all(db,activity+'SELECT os label,count(*) n FROM visitors v JOIN active a ON v.id=a.uid GROUP BY os ORDER BY n DESC',from,to),
 all(db,'SELECT day label,count(DISTINCT uid) n FROM days WHERE day BETWEEN ? AND ? GROUP BY day ORDER BY day DESC LIMIT 366',from,to),
 first(db,'SELECT count(*) cohort,coalesce(sum(CASE WHEN EXISTS (SELECT 1 FROM days d WHERE d.uid=v.id AND d.day BETWEEN ? AND ?) THEN 1 ELSE 0 END),0) returned FROM visitors v WHERE first BETWEEN ? AND ?',from,to,begin-span,begin-1),
 all(db,'SELECT id,country,kind,sum(n) n FROM ad_hits WHERE day BETWEEN ? AND ? GROUP BY id,country,kind ORDER BY n DESC',from,to),all(db,'SELECT country,count(*) n FROM visitors WHERE first>=? AND first<? GROUP BY country',begin-span,begin),all(db,'SELECT country,count(*) cohort,coalesce(sum(CASE WHEN EXISTS (SELECT 1 FROM days d WHERE d.uid=v.id AND d.day BETWEEN ? AND ?) THEN 1 ELSE 0 END),0) returned FROM visitors v WHERE first>=? AND first<? GROUP BY country',from,to,begin-span,begin)]);
 return {countries:countries.map(r=>{let p=previous.find(x=>x.country===r.country)?.n||0;const cohort=regionalRetention.find(x=>x.country===r.country);return {...r,retention:period==='all'||!cohort?.cohort?null:cohort.returned/cohort.cohort*100,growth:period==='all'||!p?null:(r.newUsers-p)/p*100}}),languages,os,trend,retention:period==='all'?null:retention,hits,from,to}
}
async function dashboard(ctx){await seedPlans(ctx.db);const [misc,fs,items,daily]=await Promise.all([statsFor(ctx),forumState(ctx.db,ctx.filters||{}),all(ctx.db,"SELECT * FROM ops_items WHERE section NOT IN ('trial-owner','trial-capacity','admob-private')"),budgetState(ctx.db,ctx.now)]);misc.usage.daily=daily;misc.testSupport=await first(ctx.db,"SELECT count(*) n,coalesce(sum(json_extract(after,'$.amount')),0) amount FROM ops_audit WHERE op='testSupport' AND section='test'");let g=groups(items),config={...settings,...(g.config||[])[0]};for(let [alias,k] of Object.entries(flags))config[alias]=config[k];let users=new Map(misc.visitors.map(v=>[v.id,{...v,createdAt:v.first,lastSeen:v.last,language:v.lang}]));for(const r of fs.users||[])users.set(r.uid,{...users.get(r.uid),...r,id:r.uid,nicknames:(fs.nicknames||[]).filter(n=>n.uid===r.uid)});return {...g,...misc,config,users:[...users.values()],posts:(fs.posts||[]).map(r=>({...r,userId:r.uid,nickname:r.nick,language:r.lang})),words:(fs.words||[]).map(r=>({...r,word:r.term,language:r.lang,enabled:!!r.enabled})),reports:fs.reports||[],inquiries:fs.contacts||[],forumCounts:fs.counts,next:fs.next,ads:g.ads||[],backgrounds:catalog(ctx.baseScenes,g.backgrounds||[]),plans:g.plans||[],notices:g.notices||[],revenues:g.revenues||[],translations:g.translations||[],bootstrap:false}}
function validate(section,data){if(!data||typeof data!=='object'||Array.isArray(data))throw Error('データ形式を確認してください');let d={};for(let k of sections[section]){let v=data[k];if(v===undefined||v===null||v==='')continue;if(['enabled','fixed'].includes(k)){if(typeof v!=='boolean')throw Error('公開状態が不正です')}else if(nums.has(k)){v=Number(v);if(!Number.isFinite(v)||Math.abs(v)>1e13||(['price','rate','minSavings','quantity'].includes(k)&&v<0))throw Error('数値を確認してください')}else if(typeof v!=='string'||v.length>(k==='image'?2200000:5000))throw Error('文字数が上限を超えています');else if(['url','imageUrl'].includes(k))v=checkedURL(v);else if(['start','end','date','rateDate'].includes(k)&&!Number.isFinite(Date.parse(v)))throw Error('日付を確認してください');d[k]=v}
 if(d.start&&d.end&&Date.parse(d.start)>=Date.parse(d.end))throw Error('掲載期間を確認してください');
 const required={ads:['title','url'],backgrounds:['name'],plans:['name','kind'],notices:['title'],translations:['key','text','language'],revenues:['service','currency','amount']};
 if(required[section].some(k=>d[k]===undefined||d[k]===''))throw Error('必須項目を入力してください');return d}
async function addMedia(ctx,d){if(!d.image)return [];if(/^\/api\/image\/[a-f0-9]{64}$/.test(d.image)){if(!await first(ctx.db,'SELECT id FROM media WHERE id=?',d.image.split('/').pop()))throw Error('画像が見つかりません');return []}const m=/^data:image\/(webp|jpeg|png);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(d.image);if(!m)throw Error('画像形式が不正です');const b=Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0)),sig=String.fromCharCode(...b.slice(0,12));if(!(m[1]==='webp'&&sig.startsWith('RIFF')&&sig.slice(8)==='WEBP'||m[1]==='png'&&sig.startsWith('\x89PNG\r\n\x1a\n')||m[1]==='jpeg'&&b[0]===255&&b[1]===216&&b[2]===255))throw Error('画像の内容が不正です');const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),n=>n.toString(16).padStart(2,'0')).join('');d.image='/api/image/'+id;const used=await first(ctx.db,'SELECT coalesce(sum(size),0) n FROM media');if(used.n+b.length>=MEDIA_CAP*.8||await forumQuota(ctx.db)+b.length>=DB_CAP*.8)throw Error('試用容量の80％に達するため画像を追加できません');return [stmt(ctx.db,'INSERT OR IGNORE INTO media(id,mime,bytes,size) VALUES(?,?,?,?)',id,'image/'+m[1],b.buffer,b.length)]}
const scenarios=new Set('free monthly lifetime restore support day1 day8 shareReturn trophy notification quota80 quota90 quotaLimit reset language country refund expire cancel'.split(' '));
export async function testDevice(ctx,id,d){if(!ctx.uid||!scenarios.has(id))throw Error('無効な試用シナリオです');let t=unpack(await first(ctx.db,'SELECT data FROM ops_device WHERE uid=?',ctx.uid))||{};t={...t,scenario:id,at:ctx.now};if(id==='reset')t={};else if(['free','monthly','lifetime'].includes(id)){t.plan=id;t.receipt=id}else if(id==='restore')t.plan=t.receipt||'free';else if(['refund','expire'].includes(id)){t.plan='free';t.receipt='free'}else if(id==='cancel')t.cancelled=true;else if(['day1','day8'].includes(id))t.day=id==='day8'?8:1;else if(id.startsWith('quota'))t.quota=id==='quotaLimit'?100:Number(id.slice(5));else if(id==='country'||id==='language'){if(!/^[a-zA-Z-]{2,12}$/.test(d.value))throw Error('地域・言語を指定してください');t[id]=d.value}else if(id==='support'){
 const amount=Number(d.amount),requestId=String(d.requestId||'');
 if(!Number.isSafeInteger(amount)||amount<1||!/^[a-zA-Z0-9-]{12,80}$/.test(requestId))throw Error('支援金額を選択してください');
 const config=await settingsFor(ctx.db);
 if(!config.support||config.maintenance)throw Error('運営支援は現在停止中です');
 const exists=await first(ctx.db,"SELECT id FROM ops_items WHERE section='plans' AND json_extract(data,'$.kind')='support' AND json_extract(data,'$.price')=? AND json_extract(data,'$.currency')='JPY' AND coalesce(json_extract(data,'$.enabled'),1)=1",amount);
 if(!exists)throw Error('現在掲載中の支援金額を選択してください');
 t.support=true;t.supportAmount=amount;t.supportCurrency='JPY';t.requestId=requestId;
 const record=JSON.stringify({amount,currency:'JPY',simulation:true});
 await ctx.db.batch([stmt(ctx.db,"INSERT INTO ops_audit(at,op,section,target,after) SELECT ?,'testSupport','test',?,? WHERE NOT EXISTS(SELECT 1 FROM ops_audit WHERE op='testSupport' AND section='test' AND target=?)",ctx.now,requestId,record,requestId),stmt(ctx.db,'INSERT INTO ops_device VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET data=excluded.data',ctx.uid,JSON.stringify(t))]);
 return t;
 }else t[id]=true;await ctx.db.batch([stmt(ctx.db,'INSERT INTO ops_device VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET data=excluded.data',ctx.uid,JSON.stringify(t)),audit(ctx,'test','test',id)]);return t}
async function forumChange(ctx,op,sec,id,d){let f;if(sec==='words')f=op==='remove'?{op:'deleteWord',id}:{op:'saveWord',id:id||undefined,lang:d.language,term:d.word,enabled:d.enabled};else if(sec==='users'&&op==='suspend')f=d.kind==='release'?{op:'unsuspend',uid:id}:{op:'suspend',uid:id,until:d.kind==='permanent'?null:Date.parse(d.until)};else if(sec==='posts'&&op==='remove')f={op:'deletePost',id};else if(op==='resolve'&&['reports','inquiries'].includes(sec))f={op:sec==='reports'?'resolveReport':'resolveContact',id,note:d.note||''};else throw Error('管理操作が不正です');if(sec==='words'&&op==='toggle'){let w=await first(ctx.db,'SELECT lang,term FROM forum_words WHERE id=?',id);if(!w)throw Error('対象の語句がありません');f={...f,...w}}await forumAction(ctx.db,f,ctx.now);await audit(ctx,op,sec,id,null,{...d,image:undefined}).run()}
async function saveItem(ctx,op,sec,id,d){let before=id?await item(ctx.db,sec,id):null,base=sec==='backgrounds'?(ctx.baseScenes||[]).find(r=>String(r.id)===String(id)):null;let previous=before||(base?{name:base.name,phase:base.phase,enabled:true}:null);if(id&&!previous&&op!=='save')throw Error('対象がありません');let key=String(id||crypto.randomUUID()),value,updates=[];
 if(op==='remove'){if(base)value={deleted:true};else updates.push(stmt(ctx.db,'DELETE FROM ops_items WHERE section=? AND id=?',sec,key))}
 else if(op==='toggle'||op==='order')value={...previous,...(op==='toggle'?{enabled:d.enabled===true}:{priority:Number(d.priority)||0})};
 else if(op==='duplicate'){if(!previous)throw Error('対象がありません');key=crypto.randomUUID();value={...previous,title:(previous.title||'')+'（複製）',enabled:false};before=null}
 else if(op==='save'||op==='preview'){value=validate(sec,d);if(base&&!value.image&&value.phase==null)value.phase=base.phase;if(op==='preview')return value;updates=await addMedia(ctx,value);if(sec==='backgrounds'&&!base&&!value.image)throw Error('背景画像を選択してください');if(sec==='backgrounds'&&value.image){let duplicate=await first(ctx.db,"SELECT id FROM ops_items WHERE section='backgrounds' AND json_extract(data,'$.image')=? AND id<>?",value.image,key);if(duplicate)throw Error('同じ背景画像が登録されています')}}
 else throw Error('管理操作が不正です');if(value)updates.push(put(ctx.db,sec,key,value));updates.push(audit(ctx,op,sec,key,before,value));await ctx.db.batch(updates);return {id:key}}
async function importRevenue(ctx,rows){
 if(!Array.isArray(rows)||rows.length<1||rows.length>1000)throw Error('1回に1〜1000件のCSV行を取り込めます');
 const occurrences=new Map(),unique=new Set(),writes=[];
 for(const row of rows){
  const data=validate('revenues',row),canonical=JSON.stringify(data);
  let id=row.id;
  if(id&&!validId(id))throw Error('CSVの識別子が不正です');
  if(!id){const occurrence=(occurrences.get(canonical)||0)+1;occurrences.set(canonical,occurrence);
   const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical+'#'+occurrence));
   id='csv-'+Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');}
  if(unique.has(id))throw Error('同じIDの行が複数あります');unique.add(id);writes.push({id,data:canonical});
 }
 const batch=[];
 // Chunk on UTF-8 bytes to stay below D1 statement/parameter size limits.
 let chunk=[],size=0;const encode=new TextEncoder();
 const flush=()=>{if(!chunk.length)return;batch.push(stmt(ctx.db,"INSERT INTO ops_items(section,id,data) SELECT 'revenues',json_extract(value,'$.id'),json_extract(value,'$.data') FROM json_each(?) WHERE 1 ON CONFLICT(section,id) DO UPDATE SET data=excluded.data WHERE data<>excluded.data",JSON.stringify(chunk)));chunk=[];size=0;};
 for(const row of writes){const bytes=encode.encode(JSON.stringify(row)).length;if(bytes>80000)throw Error('CSVの1行が大きすぎます');if(size+bytes>80000)flush();chunk.push(row);size+=bytes}
 flush();batch.push(audit(ctx,'import','revenues','csv',null,{rows:writes.length}));
 await ctx.db.batch(batch);return {count:writes.length};
}
async function change(ctx,body){const {op,section:sec,id:raw,data:d={}}=body||{},id=String(raw??'');if(id&&!validId(id))throw Error('識別子が不正です');if(op==='import'&&sec==='revenues')return importRevenue(ctx,d.rows);if(op==='test'&&sec==='test')return testDevice(ctx,id,d);if(op==='restore'&&sec==='backup')return restore(ctx,d);if(op==='restore'&&sec==='audit'){let a=await first(ctx.db,'SELECT * FROM ops_audit WHERE id=?',id);if(!a||!(a.section==='config'||Object.hasOwn(sections,a.section)))throw Error('この操作は復元できません');let now=await item(ctx.db,a.section,a.target);if(JSON.stringify(now)!==(a.after||'null'))throw Error('後続の編集があります。最新の変更から復元してください');let prev=a.previous?JSON.parse(a.previous):null;await ctx.db.batch([prev?put(ctx.db,a.section,a.target,prev):stmt(ctx.db,'DELETE FROM ops_items WHERE section=? AND id=?',a.section,a.target),audit(ctx,'restore',a.section,a.target,now,prev)]);return {}}
 if(sec==='config'&&op==='save'){let old=await item(ctx.db,'config','current'),data={...old,...cleanConfig(d)};await ctx.db.batch([put(ctx.db,'config','current',data),audit(ctx,op,sec,'current',old,data)]);return {}}
 if(['posts','users','reports','inquiries','words'].includes(sec)){await forumChange(ctx,op,sec,id,d);return {}}
 if(!Object.hasOwn(sections,sec))throw Error('管理対象が不正です');return saveItem(ctx,op,sec,id,d)}
const tables={visitors:['id','first','last','country','lang','os','plan'],days:['uid','day'],ad_hits:['id','kind','country','day','n'],ops_items:['section','id','data'],forum_people:['uid','consent','until_ms','created'],forum_posts:['id','uid','parent','body','nick','lang','days','image','created','edited','signature','badge'],forum_likes:['post','uid','active'],forum_blocks:['uid','other'],forum_reports:['id','post','uid','reason','created','resolved','note'],forum_contacts:['id','uid','type','body','created','resolved','note'],forum_words:['id','lang','term','enabled'],forum_events:['id','uid','created','signature'],forum_nicks:['id','uid','nick','created']};
const encode=b=>{let s='',a=new Uint8Array(b);for(let i=0;i<a.length;i+=16384)s+=String.fromCharCode(...a.subarray(i,i+16384));return btoa(s)};
async function backupData(ctx){let result={};for(const k of Object.keys(tables))result[k]=await all(ctx.db,'SELECT '+tables[k].join(',')+' FROM '+k+(k==='ops_items'?" WHERE section NOT IN ('trial-owner','trial-capacity','admob-private')":''));result.media=(await all(ctx.db,'SELECT * FROM media')).map(r=>({id:r.id,mime:r.mime,size:r.size,base64:encode(r.bytes)}));return {format:'hitoiki-admin-2',data:result,auditExport:await all(ctx.db,'SELECT * FROM ops_audit ORDER BY id'),accessLog:await all(ctx.db,'SELECT at,kind,detail FROM owner_auth_audit ORDER BY id')}}
async function restore(ctx,data){if(!data||typeof data!=='object'||!Array.isArray(data.media)||Object.keys(tables).some(k=>!Array.isArray(data[k])))throw Error('管理バックアップの形式が異なります');let bytes=data.media.reduce((sum,r)=>sum+Number(r.size),0);if(!Number.isSafeInteger(bytes)||bytes>MEDIA_CAP*.8)throw Error('画像容量が上限を超えています');let ops=[],mediaKeys=new Set();for(let m of data.media){const bytes=Uint8Array.from(atob(m.base64),c=>c.charCodeAt(0));const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');if(bytes.length!==m.size||digest!==m.id||!['image/png','image/webp','image/jpeg'].includes(m.mime)||mediaKeys.has(m.id))throw Error('画像データが破損しています');mediaKeys.add(m.id);ops.push(stmt(ctx.db,'INSERT INTO media VALUES(?,?,?,?)',m.id,m.mime,bytes.buffer,m.size))}
 for(let r of data.ops_items){if(!Object.hasOwn(sections,r.section)&&r.section!=='config'||!validId(r.id))throw Error('管理データが不正です');let d=JSON.parse(r.data);if(r.section==='config'){if(r.id!=='current')throw Error('設定IDが不正です');cleanConfig(d)}else if(r.section==='backgrounds'&&(ctx.baseScenes||[]).some(b=>String(b.id)===r.id)&&d.deleted===true){}else{let valid=validate(r.section,d);if(valid.image&&!mediaKeys.has(valid.image.split('/').pop()))throw Error('バックアップ画像が不足しています')}}
 let writes=[...Object.keys(tables).reverse().map(k=>stmt(ctx.db,'DELETE FROM '+k+(k==='ops_items'?" WHERE section NOT IN ('trial-owner','trial-capacity','admob-private')":''))),stmt(ctx.db,'DELETE FROM media'),...ops];for(let [k,columns] of Object.entries(tables)){if(['forum_nicks','forum_events'].includes(k))writes.push(stmt(ctx.db,'DELETE FROM '+k));let list=data[k];for(let i=0;i<list.length;i+=100){let chunk=list.slice(i,i+100);if(chunk.some(r=>!r||typeof r!=='object'||columns.some(c=>!Object.hasOwn(r,c))))throw Error('バックアップに欠けている項目があります');writes.push(stmt(ctx.db,'INSERT INTO '+k+'('+columns.join(',')+') SELECT '+columns.map(c=>"json_extract(value,'$."+c+"')").join(',')+' FROM json_each(?)',JSON.stringify(chunk)))}}writes.push(audit(ctx,'restore','backup','all'));await ctx.db.batch(writes);return {}}
// Router must authorize every /api/admin/** request with auth() before invoking this handler.
export async function admin(req,env,path,body,ctx){if(!path.startsWith('/api/admin/'))return null;const ctx2={...ctx,now:Number(typeof ctx.now==='function'?ctx.now():ctx.now??Date.now())};try{
 if(req.method==='GET'&&path==='/api/admin/state')return ctx.json(await dashboard(ctx2));
 if(req.method==='GET'&&path==='/api/admin/analytics')return ctx.json(await analytics(ctx2,new URL(req.url).searchParams.get('period')||'month'));
 if(req.method==='GET'&&path==='/api/admin/forum')return ctx.json(await forumState(ctx.db,Object.fromEntries(new URL(req.url).searchParams)));
 if(req.method==='GET'&&path==='/api/admin/backup')return ctx.json(await backupData(ctx2));
 if(req.method==='POST'&&path==='/api/admin/action')return ctx.json({ok:true,...await change(ctx2,body)});
 return ctx.json({error:'管理機能が見つかりません'},404);
 }catch(e){return ctx.json({error:e.message||'管理操作に失敗しました'},e.status||400)}}

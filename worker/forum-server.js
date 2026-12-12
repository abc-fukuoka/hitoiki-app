import { matches, seedWords } from './moderation.js';
import {databaseBytes} from './budget.js';

const stmt = (db, sql, ...args) => db.prepare(sql).bind(...args);
const first = (db, sql, ...args) => stmt(db,sql,...args).first();
const rows = async (db, sql, ...args) => (await stmt(db,sql,...args).all()).results;
const run = (db, sql, ...args) => stmt(db,sql,...args).run();
const locales = new Set(['ja','en','ko','zh-CN','zh-TW','zh-Hans','zh-Hant','th','vi','id','es','fr','de','pt']);
const clean = (value, max) => typeof value === 'string' && value.trim().length <= max ? value.trim() : '';
const number = value => typeof value === 'number' || typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : NaN;
const positive = (value) => Number.isSafeInteger(number(value)) && number(value)>0 ? number(value) : 0;
const clamp = (value, min, max, fallback) => Number.isFinite(Number(value)) && value!=null ? Math.min(max,Math.max(min,Math.floor(value))) : fallback;
const visible = 'NOT EXISTS(SELECT 1 FROM forum_blocks b WHERE b.uid=? AND b.other=p.uid)';
function fail(message,status=400) { throw Object.assign(new Error(message),{status}); }
function strictImage(value) {
  if (!value) return null;
  if (typeof value !== 'string' || value.length>180000 || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(value))
    fail('JPEG image limit exceeded or invalid image.',413);
  return value;
}
function spam(value) {
  const text=value.normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu,'');
  return /(?:https?|javascript|data|ftp)\s*:|www\s*\.|\b[a-z0-9][-a-z0-9]*(?:\s*\.\s*[a-z0-9-]+)*\s*\.\s*(?:com|net|org|xyz|top|site|click|link|ru|zip|app|io)\b/i.test(text);
}
function requireQuota(usage,threshold) {
  if (usage >= threshold) fail('Storage limit reached. Please try later.',503);
}
export const forumQuota=databaseBytes;

export async function seedForum(db) {
  if(await first(db,"SELECT 1 AS done FROM forum_settings WHERE key='seed-v1'")) return;
  const chunks=[];
  for(let i=0;i<seedWords.length;i+=32){
    const data=seedWords.slice(i,i+32);
    // Each statement is gated inside the transaction to protect concurrent first runs.
    const values=data.map(()=>'(?,?)').join(',');
    chunks.push(stmt(db,'INSERT OR IGNORE INTO forum_words(lang,term) SELECT column1,column2 FROM (VALUES '+values+") WHERE NOT EXISTS(SELECT 1 FROM forum_settings WHERE key='seed-v1')",...data.flatMap(r=>[r.lang,r.term])));
  }
  chunks.push(stmt(db,"INSERT OR IGNORE INTO forum_settings(key,value) VALUES('seed-v1','1')"));
  await db.batch(chunks);
}
const dbCap = config => clamp(config.forumQuotaBytes ?? config.quotaBytes,1024,1_000_000_000,16*1024*1024);
async function names(db) { await seedForum(db); return rows(db,'SELECT term FROM forum_words WHERE enabled=1'); }
async function record(db,id,uid) {
  const item=await first(db,'SELECT p.id,p.uid,p.parent,p.created FROM forum_posts p WHERE p.id=? AND '+visible,id,uid);
  if (!item) fail('Post unavailable.',404);
  return item;
}

export async function forum(request, env, path, body, ctx) {
  const endpoint=path.split('?')[0];
  if (!['/api/board','/api/contact'].includes(endpoint)) return null;
  const {uid,config={},db,json}=ctx;
  const now=Number(ctx.now ?? Date.now());
  try {
    if (!uid) fail('Anonymous session required.',401);
    if (request.method!=='POST' && !(endpoint==='/api/board' && request.method==='GET')) fail('Method unavailable.',405);
    body=body??{};
    if (endpoint==='/api/board' && request.method==='POST' && body.op==='erase') {
      // Safeguard active bans; only the minimum restriction record survives erasure.
      const statements=['DELETE FROM forum_posts WHERE uid=?','DELETE FROM forum_nicks WHERE uid=?','DELETE FROM forum_likes WHERE uid=?','DELETE FROM forum_events WHERE uid=?','DELETE FROM forum_reports WHERE uid=?','DELETE FROM forum_contacts WHERE uid=?','DELETE FROM forum_blocks WHERE uid=? OR other=?','DELETE FROM forum_people WHERE uid=? AND until_ms<=?','UPDATE forum_people SET consent=0 WHERE uid=?'];
      await db.batch(statements.map((s,i)=>stmt(db,s,...(i===6?[uid,uid]:i===7?[uid,now]:[uid]))));
      return json({ok:true});
    }
    if(endpoint==='/api/contact'){
      const type=body.type==='bug'?'bug':'contact';
      const message=clean(body.body ?? body.message,3000);
      if (!message) fail('Enter a message (up to 3000 characters).');
      requireQuota(await forumQuota(db)/dbCap(config),.98);
      const saved=await run(db,'INSERT INTO forum_contacts(uid,type,body,created) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM forum_contacts WHERE uid=? AND created>?)<5 AND NOT EXISTS(SELECT 1 FROM forum_contacts WHERE uid=? AND created>? AND body=?)',uid,type,message,now,uid,now-86400000,uid,now-3600000,message);
      if (!saved.meta.changes) fail('Please wait before sending another message.',429);
      return json({ok:true},201);
    }
    if (config.board===false) fail('Board temporarily paused.',503);
    const level=await forumQuota(db)/dbCap(config);
    if (request.method==='GET') {
      requireQuota(level,1);
      const query=new URL(request.url).searchParams;
      const parent=positive(query.get('parent')) || null;
      if(parent) await record(db,parent,uid);
      const cursor=positive(query.get('cursor'))||Number.MAX_SAFE_INTEGER;
      const limit = Math.min(clamp(config.boardLimit,1,10,10),level>=.9 ? 3 : level>=.8 ? 5 : 10);
      const list=await rows(db,`SELECT p.id,p.parent,p.nick,p.body,p.days,p.badge,p.lang,p.image,p.created,p.edited,
        (p.uid=?) AS owned, EXISTS(SELECT 1 FROM forum_likes WHERE post=p.id AND active=1 AND uid=?) AS liked,
        (SELECT COUNT(*) FROM forum_likes WHERE post=p.id AND active=1) AS likes,
        (SELECT COUNT(*) FROM forum_posts c WHERE c.parent=p.id AND NOT EXISTS(SELECT 1 FROM forum_blocks b WHERE b.uid=? AND b.other=c.uid)) AS replies
        FROM forum_posts p WHERE p.parent IS ? AND p.id<? AND `+visible+' ORDER BY p.id DESC LIMIT ?',uid,uid,uid,parent,cursor,uid,limit+1);
      const items=list.slice(0,limit).map(x=>({...x,owned:!!x.owned,liked:!!x.liked}));
      return json({items,next:list.length>limit?String(items.at(-1).id):null});
    }
    const op=body.op;
    const person=await first(db,'SELECT consent,until_ms FROM forum_people WHERE uid=?',uid);
    if (person?.until_ms>now) fail('Posting privileges suspended.',403);
    if(op==='consent'){
      requireQuota(level,.98);
      await run(db,'INSERT INTO forum_people(uid,consent,created) VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET consent=excluded.consent WHERE forum_people.consent=0',uid,now,now);
      return json({ok:true});
    }
    if (['post','comment','edit'].includes(op)) {
      if (!person?.consent) fail('Please accept the board terms.',403);
      const current=op==='edit'?await record(db,positive(body.id),uid):null;
      if(current && current.uid!==uid) fail('Permission denied.',403);
      const parent=current ? current.parent : positive(body.parent)||null;
      if(!current&&(op==='comment'||body.parent!=null)&&!parent)fail('Invalid comment parent.');
      if (parent && !current) await record(db,parent,uid);
      if (parent ? config.comments===false : config.posts===false) fail('Posting temporarily paused.',503);
      const message=clean(body.body,1500),nick=clean(body.nick??'',40), lang=clean(body.lang,12)||'en';
      if(!message || (body.nick && !nick) || !locales.has(lang)) fail('Invalid post, nickname, or language.');
      const words=await names(db);
      if(matches(message,words)||matches(nick,words)||spam(message)||spam(nick)) fail('This content cannot be published.',422);
      const days=body.days==null?null:body.days;
      if(days!==null && (!Number.isSafeInteger(days)||days<0||days>100000)) fail('Invalid day count.');
      const badge=body.badge??null;
      if(badge!==null&&(typeof badge!=='string'||!/^(?:24h|3d|7d|14d|21d|1y|(?:[1-9]|10|11|24|36|48|60|72)m)$/.test(badge))) fail('Invalid trophy badge.');
      const image=strictImage(body.image);
      if(image && config.images===false) fail('Images temporarily paused.',503);
      requireQuota(level+(image?.length||0)/dbCap(config),image?.length ? .8 : .95);
      const signature=message.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\p{S}\p{Default_Ignorable_Code_Point}]/gu,'')||message;
      if(current) {
        await run(db,'UPDATE forum_posts SET body=?,nick=?,lang=?,days=?,badge=?,image=?,edited=?,signature=? WHERE id=? AND uid=?',message,nick,lang,days,badge,image,now,signature,current.id,uid);
        return json({ok:true,id:current.id});
      }
      const gap=clamp(config.postIntervalSec ?? config.postDelay,0,86400,10)*1000, max=clamp(config.postsPerHour,1,300,20);
      const saved=await run(db,`INSERT INTO forum_posts(uid,parent,body,nick,lang,days,badge,image,created,signature)
        SELECT ?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM forum_events WHERE uid=? AND (created>? OR (created>? AND signature=?)))
        AND (SELECT COUNT(*) FROM forum_events WHERE uid=? AND created>?)<? AND EXISTS(SELECT 1 FROM forum_people WHERE uid=? AND until_ms<=?) AND (? IS NULL OR EXISTS(SELECT 1 FROM forum_posts WHERE id=?))`,
        uid,parent,message,nick,lang,days,badge,image,now,signature,uid,now-gap,now-86400000,signature,uid,now-3600000,max,uid,now,parent,parent);
      if(!saved.meta.changes) fail('Duplicate post or posting limit reached.',429);
      return json({ok:true,id:saved.meta.last_row_id},201);
    }
    const item=await record(db,positive(body.id),uid);
    if(op==='delete') {
      if(item.uid!==uid) fail('Permission denied.',403);
      await run(db,'DELETE FROM forum_posts WHERE id=? AND uid=?',item.id,uid);
    } else if (op==='block') {
      requireQuota(level,.98);
      if(item.uid===uid) fail('Cannot block yourself.');
      await run(db,'INSERT OR IGNORE INTO forum_blocks(uid,other) VALUES(?,?)',uid,item.uid);
    } else if (op==='report') {
      requireQuota(level,.98);
      if(item.uid===uid) fail('Cannot report your own post.');
      const reason=clean(body.reason??'',500);
      if(body.reason&&!reason) fail('Invalid report text.');
      const saved=await run(db,'INSERT OR IGNORE INTO forum_reports(post,uid,reason,created) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM forum_reports WHERE uid=? AND created>?)<12',item.id,uid,reason,now,uid,now-3600000);
      if (!saved.meta.changes) fail('Report already received or rate limit reached.',429);
    } else if (op==='like') {
      requireQuota(level,.98);
      const result=await db.batch([stmt(db,'INSERT INTO forum_likes(post,uid) VALUES(?,?) ON CONFLICT(post,uid) DO UPDATE SET active=1-active',item.id,uid),
        stmt(db,'SELECT EXISTS(SELECT 1 FROM forum_likes WHERE post=? AND uid=? AND active=1) AS liked,COUNT(*) AS likes FROM forum_likes WHERE post=? AND active=1',item.id,uid,item.id)]);
      const counts=result[1].results[0];
      return json({liked:!!counts.liked,likes:counts.likes});
    } else fail('Unknown operation.');
    return json({ok:true});
  } catch (error) {
    if(!error.status) throw error;
    return json({error:error.message},error.status);
  }
}

// Only call these administrative functions after checking the owner's session.
export async function forumState(db,filter={}) {
  await seedForum(db);
  const search=clean(filter.search,180), user=clean(filter.uid,150), lang=clean(filter.lang,12);
  const cursor=positive(filter.cursor)||Number.MAX_SAFE_INTEGER;
  const [posts,reports,contacts,users,nicknames,words,counts]=await Promise.all([
    rows(db,`SELECT id,parent,uid,nick,body,lang,days,created,edited,image FROM forum_posts WHERE id<? AND (?='' OR uid=?) AND (?='' OR instr(lower(body),lower(?)) OR instr(lower(nick),lower(?)) OR instr(uid,?)) ORDER BY id DESC LIMIT 31`,cursor,user,user,search,search,search,search),
    rows(db,'SELECT r.*,p.nick AS authorNick,p.uid AS authorUid,p.body FROM forum_reports r LEFT JOIN forum_posts p ON r.post=p.id ORDER BY (r.resolved IS NOT NULL),r.id DESC LIMIT 200'),
    rows(db,'SELECT * FROM forum_contacts ORDER BY (resolved IS NOT NULL),id DESC LIMIT 200'),
    rows(db,"SELECT * FROM forum_people WHERE (?='' OR uid=?) AND (?='' OR instr(uid,?) OR EXISTS(SELECT 1 FROM forum_nicks n WHERE n.uid=forum_people.uid AND instr(lower(n.nick),lower(?)))) ORDER BY created DESC LIMIT 200",user,user,search,search,search),
    rows(db,"SELECT * FROM forum_nicks WHERE (?='' OR uid=?) AND (?='' OR instr(lower(nick),lower(?)) OR instr(uid,?)) ORDER BY id DESC LIMIT 200",user,user,search,search,search),
    rows(db,"SELECT * FROM forum_words WHERE (?='' OR lang=?) AND (?='' OR instr(lower(term),lower(?))) ORDER BY lang,term LIMIT 1500",lang,lang,search,search),
    first(db,`SELECT (SELECT COUNT(*) FROM forum_posts WHERE parent IS NULL) AS posts,(SELECT COUNT(*) FROM forum_posts WHERE parent IS NOT NULL) AS comments,
      (SELECT COUNT(*) FROM forum_reports WHERE resolved IS NULL) AS reports,(SELECT COUNT(*) FROM forum_contacts WHERE resolved IS NULL AND type='contact') AS contacts,
      (SELECT COUNT(*) FROM forum_contacts WHERE resolved IS NULL AND type='bug') AS bugs,(SELECT COUNT(*) FROM forum_people) AS users`)
  ]);
  const items=posts.slice(0,30);
  return {posts:items,reports,contacts,users,nicknames,words,counts,next:posts.length>30?String(items.at(-1).id):null};
}

export async function forumAction(db,input,now=Date.now()) {
  if(input.op==='saveWord'||input.op==='deleteWord') await seedForum(db);
  const id=positive(input.id),uid=clean(input.uid,150),note=clean(input.note??'',1000);
  let saved;
  switch(input.op) {
    case 'deletePost':
      saved=await run(db,'DELETE FROM forum_posts WHERE id=?',id); break;
    case 'suspend':
    case 'unsuspend': {
      const until=input.op==='unsuspend'?0:input.until==null||input.until===''?8640000000000000:Number(input.until);
      if(!uid||!Number.isSafeInteger(until)||(input.op==='suspend'&&until<=now)) fail('Invalid user or suspension expiry.');
      saved=await run(db,'UPDATE forum_people SET until_ms=? WHERE uid=?',until,uid);break;
    }
    case 'resolveReport':
      saved=await run(db,'UPDATE forum_reports SET resolved=?,note=? WHERE id=?',now,note,id);break;
    case 'resolveContact':
      saved=await run(db,'UPDATE forum_contacts SET resolved=?,note=? WHERE id=?',now,note,id);break;
    case 'saveWord': {
      const lang=clean(input.lang,12),term=clean(input.term,120),enabled=input.enabled===false||input.enabled===0?0:1;
      if(!locales.has(lang)||!term) fail('Invalid term or language.');
      const collision=await first(db,'SELECT id FROM forum_words WHERE lang=? AND term=? AND id<>?',lang,term,id);
      if(collision) fail('Term already exists.',409);
      saved=id ? await run(db,'UPDATE forum_words SET lang=?,term=?,enabled=? WHERE id=?',lang,term,enabled,id) : await run(db,'INSERT INTO forum_words(lang,term,enabled) VALUES(?,?,?)',lang,term,enabled);
      break;
    }
    case 'deleteWord':
      saved=await run(db,'DELETE FROM forum_words WHERE id=?',id);break;
    default: fail('Unknown moderation action.');
  }
  if(!saved.meta.changes) fail('Item not found.',404);
  return {ok:true,id:id||saved.meta.last_row_id};
}

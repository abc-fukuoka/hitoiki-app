const encoder = new TextEncoder();
const base32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const sessionCookie = '__Host-hitoiki_owner';
const formCookie = '__Host-hitoiki_form';
const securityHeaders = {
  'Cache-Control': 'no-store, private',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};
// A navigation POST needs its same-site Origin for the strict origin check.
const formHeaders = {
  'Content-Type': 'text/html; charset=utf-8',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"
};
const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const hash = async s => hex(await crypto.subtle.digest('SHA-256', encoder.encode(s)));
const get = (db, q, ...v) => db.prepare(q).bind(...v).first();
const run = (db, q, ...v) => db.prepare(q).bind(...v).run();
const changed = result => Number(result.meta?.changes ?? result.changes ?? 0) > 0;
function equal(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return !d;
}
function getCookie(req, name) {
  return (req.headers.get('Cookie') || '').split(';').map(s => s.trim()).find(s => s.startsWith(name+'='))?.slice(name.length+1) || '';
}
function cookie(name, value, seconds) {
  return name+'='+value+'; Path=/; Max-Age='+seconds+'; Secure; HttpOnly; SameSite=Strict';
}
function totpSecret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), n => base32[n & 31]).join('');
}
async function otp(secret, step) {
  let bits = '', buffer = new ArrayBuffer(8);
  for (const c of secret) bits += base32.indexOf(c).toString(2).padStart(5, '0');
  const raw = Uint8Array.from(bits.match(/.{8}/g), s => parseInt(s,2));
  const key = await crypto.subtle.importKey('raw', raw, {name:'HMAC',hash:'SHA-1'}, false, ['sign']);
  new DataView(buffer).setBigUint64(0, BigInt(step));
  const out = new Uint8Array(await crypto.subtle.sign('HMAC', key, buffer)), off = out[19] & 15;
  return String((new DataView(out.buffer).getUint32(off) & 0x7fffffff) % 1000000).padStart(6,'0');
}
const respond = (value, status, headers={}) => new Response(value, {status,headers:{...securityHeaders,...headers}});
const failure = (message,status) => respond(JSON.stringify({error:message}),status,{'Content-Type':'application/json; charset=utf-8'});
function form(secret, nonce, ownerPath, message='') {
  return '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>管理者認証｜ひと息貯金</title><style>:root{color-scheme:light}*{box-sizing:border-box}body{background:#f5f3ec;color:#314c41;font:16px/1.65 system-ui,sans-serif;margin:0;padding:clamp(18px,6vw,64px)}main{margin:5vh auto;max-width:480px;padding:26px;background:white;border-radius:20px}label,code,input,button{display:block;width:100%;margin:.6rem 0}code{overflow-wrap:anywhere;letter-spacing:.08em}input,button{padding:12px;font-size:1rem;border-radius:9px;border:1px solid #879990}button{background:#507362;color:#fff}h1{font-size:1.55rem}</style><main><h1>ひと息貯金 ADMIN</h1><h2>管理者の二段階認証</h2>' +
    (secret ? '<p>認証アプリで設定キーを手動入力してください。アカウント名は「ひと息貯金」、種類は時間ベース、6桁、30秒です。</p><code>'+secret+'</code>' : '<p>認証アプリに表示される6桁のコードを入力してください。</p>') +
    (message ? '<p role="alert">'+message+'</p>':'') +
    '<form method="post" action="'+ownerPath+'"><input type="hidden" name="nonce" value="'+nonce+'"><label>認証コード<input name="code" inputmode="numeric" autocomplete="one-time-code" required maxlength="6" pattern="[0-9]{6}" autofocus></label><button>認証する</button></form></main></html>';
}
async function audit(db, at, kind, detail='') {
  await run(db,'INSERT INTO owner_auth_audit(at,kind,detail) VALUES(?,?,?)',at,kind,detail);
  await run(db,'DELETE FROM owner_auth_audit WHERE id <= (SELECT MAX(id)-4000 FROM owner_auth_audit)');
}
export async function auth(req, env, path, body, ctx) {
  const ownerPath=ctx.ownerPath==='/operator?owner=1'?ctx.ownerPath:'/operator';
  const operator = path === '/operator' || path === '/operator/';
  if (!operator && path !== '/api/admin' && !path.startsWith('/api/admin/')) return null;
  const db=ctx.db, now=typeof ctx.now === 'function' ? Number(ctx.now()) : Number(ctx.now || Date.now());
  const email=(req.headers.get('oai-authenticated-user-email') || '').trim().toLowerCase();
  const id=(req.headers.get('oai-authenticated-user-id') || '').trim();
  if (!id || !email || !/^[a-f0-9]{64}$/i.test(ctx.ownerHash || '') || !equal(await hash(email),ctx.ownerHash.toLowerCase())) {
    // Coalesce forbidden requests within a minute to bound anonymous audit writes.
    await run(db,"INSERT INTO owner_auth_audit(at,kind,detail) SELECT ?, 'access_denied','' WHERE NOT EXISTS (SELECT 1 FROM owner_auth_audit WHERE kind='access_denied' AND at>=?)",now,now-60000);
    if (operator && req.method==='GET' && !id && !email) return respond('<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ひと息貯金 ADMIN</title><body style="background:#f5f3ec;color:#314c41;font:18px system-ui;padding:6vw"><h1>ひと息貯金 ADMIN</h1><a href="/signin-with-chatgpt?return_to='+encodeURIComponent(ownerPath)+'" target="_top">オーナーアカウントでログイン</a></body></html>',401,{'Content-Type':'text/html; charset=utf-8'});
    return failure('管理者本人のアカウントでアクセスしてください。',403);
  }
  const principal = await hash(id+'\x00'+email), origin=new URL(req.url).origin;
  const safe=req.method==='GET'||req.method==='HEAD';
  if (!safe && req.headers.get('Origin')!==origin) return failure('送信元を確認できません。',403);
  const token=getCookie(req,sessionCookie), tokenHash=/^[a-f0-9]{64}$/.test(token) ? await hash(token) : '';
  const session=tokenHash && await get(db,'SELECT * FROM owner_session WHERE token_hash=? AND principal=? AND expires>? AND seen>?',tokenHash,principal,now,now-30*60e3);
  if (session) {
    const csrf=await hash('csrf:'+token);
    ctx.ownerTrialToken=csrf;
    if (!safe && !equal(req.headers.get('X-CSRF-Token'),csrf)) return failure('再度管理ページを開いてください。',403);
    if (path==='/api/admin/logout') {
      if(req.method!=='POST') return failure('POSTが必要です。',405);
      await run(db,'DELETE FROM owner_session WHERE token_hash=?',tokenHash);
      await audit(db,now,'logout');
      return respond('{"ok":true}',200,{'Content-Type':'application/json','Set-Cookie':cookie(sessionCookie,'',0)});
    }
    if(now-session.seen>60000) await run(db,'UPDATE owner_session SET seen=? WHERE token_hash=?',now,tokenHash);
    if(!operator) return null;
    if(req.method!=='GET') return failure('GETが必要です。',405);
    let html=typeof ctx.adminHTML === 'function' ? await ctx.adminHTML() : ctx.adminHTML;
    if(html instanceof Response) html=await html.text();
    const bridge='<meta name="csrf-token" content="'+csrf+'"><script>(()=>{const original=window.fetch.bind(window);window.fetch=(input,init)=>{const r=new Request(input,init);if(new URL(r.url).origin===location.origin && new URL(r.url).pathname.startsWith("/api/admin/") && !["GET","HEAD"].includes(r.method)){const h=new Headers(r.headers);h.set("X-CSRF-Token",document.querySelector(\'meta[name="csrf-token"]\').content);return original(new Request(r,{headers:h}))}return original(r)}})()</script>';
    html=String(html);
    if(/<head[^>]*>/i.test(html))html=html.replace(/<head[^>]*>/i,m=>m+bridge);
    else html=bridge+html;
    return respond(html,200,{'Content-Type':'text/html; charset=utf-8'});
  }
  if(!operator) return failure('管理者の二段階認証が必要です。',401);
  if(!['GET','POST'].includes(req.method)) return failure('許可されていない操作です。',405);
  let record=await get(db,'SELECT * FROM owner_auth WHERE singleton=?',1);
  if(!record && req.method==='GET') {
    await run(db,'INSERT OR IGNORE INTO owner_auth(singleton,principal,secret,pending_at) VALUES(1,?,?,?)',principal,totpSecret(),now);
    record=await get(db,'SELECT * FROM owner_auth WHERE singleton=?',1);
  }
  if(!record || !equal(record.principal,principal)) return failure('所有者の識別情報を確認できません。',403);
  if(!record.enrolled && now-record.pending_at>600e3) {
    if(req.method==='POST') return failure('設定キーの期限が切れました。管理ページを再度開いてください。',410);
    await run(db,'UPDATE owner_auth SET secret=?,pending_at=? WHERE singleton=1 AND enrolled=0 AND pending_at=?',totpSecret(),now,record.pending_at);
    record=await get(db,'SELECT * FROM owner_auth WHERE singleton=?',1);
  }
  if(req.method==='GET') {
    const nonce=random();
    return respond(form(record.enrolled?'':record.secret,nonce,ownerPath),200,{...formHeaders,'Set-Cookie':cookie(formCookie,nonce,600)});
  }
  const data=body instanceof URLSearchParams || (typeof FormData!=='undefined' && body instanceof FormData) ? Object.fromEntries(body) : (typeof body==='string' ? Object.fromEntries(new URLSearchParams(body)) : body || Object.fromEntries(await req.formData()));
  const nonce=getCookie(req,formCookie);
  if(!/^[a-f0-9]{64}$/.test(nonce)||!equal(nonce,data.nonce)) return failure('認証フォームを開き直してください。',403);
  const allowed=await run(db,'UPDATE owner_auth SET attempts=CASE WHEN window_start<=? THEN 1 ELSE attempts+1 END, window_start=CASE WHEN window_start<=? THEN ? ELSE window_start END WHERE singleton=1 AND (window_start<=? OR attempts<6)',now-300e3,now-300e3,now,now-300e3);
  if(!changed(allowed)) return failure('試行回数の上限です。5分後に再度お試しください。',429);
  const step=Math.floor(now/30000); let match=-1;
  if(/^\d{6}$/.test(data.code || '')) for(const s of [step,step-1,step+1]) if(s>record.last_step && equal(await otp(record.secret,s),data.code)) {match=s;break;}
  if(match<0) {
    await audit(db,now,'invalid_or_reused_code');
    return respond(form(record.enrolled?'':record.secret,nonce,ownerPath,'コードを確認し、新しいコードでお試しください。'),401,formHeaders);
  }
  const claim=await run(db,'UPDATE owner_auth SET enrolled=1,last_step=?,attempts=0 WHERE singleton=1 AND principal=? AND secret=? AND last_step<?',match,principal,record.secret,match);
  if(!changed(claim)) return failure('使用済みの認証コードです。',401);
  const fresh=random();
  await run(db,'DELETE FROM owner_session WHERE principal=? OR expires<=?',principal,now);
  await run(db,'INSERT INTO owner_session(token_hash,principal,issued,seen,expires) VALUES(?,?,?,?,?)',await hash(fresh),principal,now,now,now+8*3600e3);
  await audit(db,now,record.enrolled?'login':'enrolled');
  return respond(null,303,{Location:ownerPath,'Set-Cookie':cookie(sessionCookie,fresh,8*3600)});
}

const section = 'trial-owner';
const cookieName = '__Host-hitoiki_trial_owner';
const lifetime = 365 * 86400;
const hashPattern = /^[a-f0-9]{64}$/;
const get = (db, sql, ...args) => db.prepare(sql).bind(...args);
const random = (bytes = 32) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, '0')).join('');
const hash = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), b => b.toString(16).padStart(2, '0')).join('');
const clearCodes = db => get(db, "DELETE FROM ops_items WHERE section=? AND id LIKE 'code:%'", section);
const readCookie = req => req.headers.get('cookie')?.match(/(?:^|;\s*)__Host-hitoiki_trial_owner=([a-f0-9]{64})(?:;|$)/)?.[1];

export async function linkedOwner(req, ctx) {
  const secret = readCookie(req);
  if (!secret || !hashPattern.test(ctx.ownerHash)) return false;
  return !!await get(ctx.db, 'SELECT 1 AS found FROM ops_items WHERE section=? AND id=? AND data=?',
    section, 'device:' + ctx.uid, await hash(ctx.ownerHash + ':' + secret)).first();
}

export async function linkOwner(req, ctx, body) {
  const code = typeof body.code === 'string' ? body.code.trim().toLowerCase() : '';
  if (!/^[a-f0-9]{32}$/.test(code) || !hashPattern.test(ctx.ownerHash)) return ctx.json({error:'コードが無効か、有効期限が切れています。'},400);
  const id = 'code:' + await hash(ctx.ownerHash + ':' + code);
  const secret = random();
  const [registered] = await ctx.db.batch([
    get(ctx.db, 'INSERT INTO ops_items(section,id,data) SELECT ?,?,? FROM ops_items WHERE section=? AND id=? AND CAST(data AS INTEGER)>? ON CONFLICT(section,id) DO UPDATE SET data=excluded.data',
      section, 'device:' + ctx.uid, await hash(ctx.ownerHash + ':' + secret), section, id, ctx.now),
    get(ctx.db, 'DELETE FROM ops_items WHERE section=? AND id=?', section, id)
  ]);
  if (!registered.meta?.changes) return ctx.json({error:'コードが無効か、有効期限が切れています。'},400);
  const res = ctx.json({ok:true});
  res.headers.append('Set-Cookie', cookieName+'='+secret+'; Path=/; Max-Age='+lifetime+'; Secure; HttpOnly; SameSite=Strict');
  return res;
}

export async function manageOwnerDevices(ctx, body) {
  if (body.op === 'issue') {
    const code = random(16), expires = ctx.now + 600000;
    await ctx.db.batch([clearCodes(ctx.db), get(ctx.db,'INSERT INTO ops_items(section,id,data) VALUES(?,?,?)',
      section, 'code:' + await hash(ctx.ownerHash + ':' + code), String(expires))]);
    return ctx.json({code,expires});
  }
  if (body.op === 'revoke') {
    await get(ctx.db, 'DELETE FROM ops_items WHERE section=?', section).run();
    return ctx.json({ok:true});
  }
  return ctx.json({error:'操作を確認してください。'},400);
}

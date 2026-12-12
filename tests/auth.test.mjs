import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHmac,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {auth} from '../worker/auth.js';
const base='https://operator.example.test';
function setup(){
  const sql=new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('./schema/auth.sql',import.meta.url),'utf8'));
  const db={prepare(q){const stmt=sql.prepare(q);return {bind(...v){return {first:()=>stmt.get(...v),run:()=>({meta:stmt.run(...v)})}}}}};
  const ctx={db,now:1800000000000,ownerHash:createHash('sha256').update('owner@example.test').digest('hex'),adminHTML:'<html><head></head><body>console</body></html>'};
  const user={'oai-authenticated-user-id':'owner-id','oai-authenticated-user-email':' Owner@example.test '};
  const request=(path,method='GET',headers={},data=null)=>auth(new Request(base+path,{method,headers:{Origin:base,...user,...headers}}),{},path,data,ctx);
  return {sql,ctx,request};
}
function code(secret,now){
  const bits=Array.from(secret,c=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5,'0')).join('');
  const key=Buffer.from(bits.match(/.{8}/g).map(s=>parseInt(s,2))),step=Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(now/30000)));
  const digest=createHmac('sha1',key).update(step).digest();
  return ((digest.readUInt32BE(digest[19]&15)&0x7fffffff)%1000000).toString().padStart(6,'0');
}
const cookie=r=>r.headers.get('set-cookie').split(';')[0];
test('only pinned platform owner can enroll, challenge, mutate, then revoke',async()=>{
 const {ctx,sql,request}=setup();
 assert.equal((await request('/api/admin/stats')).status,401);
 assert.equal((await request('/operator','GET',{'oai-authenticated-user-email':'another@example.test'})).status,403);
 assert.equal((await request('/operator','GET',{'oai-authenticated-user-id':''})).status,403);
 const init=await request('/operator'), form=await init.text(), firstCookie=cookie(init);
 const secret=form.match(/<code>([A-Z2-7]+)<\/code>/)[1], nonce=firstCookie.split('=')[1];
 const payload={nonce,code:code(secret,ctx.now)};
 assert.equal((await request('/operator','POST',{Cookie:firstCookie,Origin:'https://wrong.example'},payload)).status,403);
 assert.equal((await request('/operator','POST',{},payload)).status,403);
 const login=await request('/operator','POST',{Cookie:firstCookie},payload);
 assert.equal(login.status,303);
 const sid=cookie(login), screen=await (await request('/operator','GET',{Cookie:sid})).text();
 const csrf=screen.match(/name="csrf-token" content="([a-f0-9]{64})"/)[1];
 assert.equal((await request('/operator','POST',{Cookie:firstCookie},payload)).status,401);
 assert.equal((await request('/api/admin/settings','POST',{Cookie:sid})).status,403);
 assert.equal(await request('/api/admin/settings','POST',{Cookie:sid,'X-CSRF-Token':csrf}),null);
 assert.equal((await request('/api/admin/settings','GET',{Cookie:sid,'oai-authenticated-user-id':'someone-else'})).status,401);
 assert.equal((await request('/api/admin/logout','POST',{Cookie:sid,'X-CSRF-Token':csrf})).status,200);
 assert.equal((await request('/api/admin/stats','GET',{Cookie:sid})).status,401);
 assert.equal(sql.prepare("select count(*) as n from owner_auth_audit where kind='enrolled'").get().n,1);
 assert.equal((await (await request('/operator')).text()).includes('<code>'),false);
});
test('challenge rate limit and session inactivity cutoff',async()=>{
 const {ctx,request}=setup();
 const a=await request('/operator'), firstCookie=cookie(a), form=await a.text(), secret=form.match(/<code>([A-Z2-7]+)<\/code>/)[1], nonce=firstCookie.split('=')[1];
 for(let i=0;i<6;i++)assert.equal((await request('/operator','POST',{Cookie:firstCookie},{nonce,code:'invalid'})).status,401);
 assert.equal((await request('/operator','POST',{Cookie:firstCookie},{nonce,code:code(secret,ctx.now)})).status,429);
 ctx.now+=301000;
 const ok=await request('/operator','POST',{Cookie:firstCookie},{nonce,code:code(secret,ctx.now)});
 assert.equal(ok.status,303);
 ctx.now+=1800001;
 assert.equal((await request('/api/admin/stats','GET',{Cookie:cookie(ok)})).status,401);
});

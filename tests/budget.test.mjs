import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {databaseBytes,budgetState,budgetLimits,reserveBudget,applyBudget,settleBudget,trackBudgetDB} from '../worker/budget.js';
const sqlite=new DatabaseSync(':memory:');
sqlite.exec(readFileSync(new URL('./schema/budget.sql',import.meta.url),'utf8'));
const db={prepare(sql){const p=sqlite.prepare(sql);function bound(args){return {
 bind(...values){return bound(values);},first(){return p.get(...args);},
 all(){return {results:p.all(...args),meta:{rows_read:500,rows_written:0}};},
 run(){const r=p.run(...args);return {meta:{changes:r.changes}};}
};}return bound([]);}};
const now=Date.parse('2026-12-09T12:00Z'), day='2026-12-09';
assert.ok(await databaseBytes(db)>0);
assert.equal(await databaseBytes({prepare(){return {bind(){return {run:()=>({meta:{size_after:45678}})}}}}}),45678);
assert.equal((await budgetState(db,now)).percent,0);
const a=await reserveBudget(db,{path:'/api/board',method:'POST',body:{op:'post'}},now);
assert.equal(a.requests,1);
const metered=trackBudgetDB(db,a);
assert.equal(await metered.prepare('SELECT 12 AS n').first('n'),12);
assert.equal(a.actualReads,500);
const response=new Response('{}',{headers:{'content-length':'2'}});
await settleBudget(db,a,response);
assert.equal((await budgetState(db,now)).transfer,2);
assert.equal((await budgetState(db,now)).reads,503);
await settleBudget(db,a,response);
assert.equal((await budgetState(db,now)).transfer,2);
sqlite.prepare('UPDATE budget_days SET reads=? WHERE day=?').run(budgetLimits.reads*.81,day);
await assert.rejects(()=>reserveBudget(db,{path:'/api/board',method:'POST',body:{op:'post',image:'jpeg'}},now),e=>e.status===503);
let b=await reserveBudget(db,{path:'/api/config'},now);
assert.deepEqual(b.alerts,[80]);assert.equal(applyBudget({},b).boardLimit,5);
sqlite.prepare('UPDATE budget_days SET reads=? WHERE day=?').run(budgetLimits.reads*.91,day);
await assert.rejects(()=>reserveBudget(db,{path:'/api/board',method:'POST',body:{op:'post'}},now),e=>e.status===503);
b=await reserveBudget(db,{path:'/api/config'},now);
assert.deepEqual(b.alerts,[80,90]);assert.equal(applyBudget({},b).translation,false);
sqlite.prepare('UPDATE budget_days SET requests=? WHERE day=?').run(budgetLimits.requests-1,day);
const two=await Promise.allSettled([1,2].map(()=>reserveBudget(db,{path:'/api/admin/state'},now)));
assert.equal(two.filter(x=>x.status==='fulfilled').length,1);
assert.equal((await budgetState(db,now)).requests,budgetLimits.requests);
assert.equal((await reserveBudget(db,{path:'/api/config'},now+86400000)).requests,1);
console.log('Daily quota budgets: SQLite and D1 size metadata, reservation and row corrections, 80/90% alerts, image/post restrictions, cap race and UTC rollover passed.');

const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {browser}=require('./helpers/review-runtime.cjs');
const root=path.join(__dirname,'..');
const runtime=vm.createContext({crypto:require('node:crypto').webcrypto,TextEncoder,setTimeout,clearTimeout,performance});
for(const file of ['public/invite.js','invite-admin/admin.js'])vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),runtime);
const I=runtime.HitoikiInvite,A=runtime.InviteAdmin;
const CODE='MUSE-'+ 'AB'.repeat(16),OTHER='MUSE-'+'CD'.repeat(16),NOW=Date.parse('2026-12-22T10:00:00.000Z');
const app='jp.abc.hitoiki';
async function row(code=CODE,patch={}){return {id:'test-'+code.slice(-4),hash:await I.hash(code),enabled:true,apps:[app],type:'lifetime',issuedAt:new Date(NOW-1000).toISOString(),expiresAt:null,...patch}}
const doc=(...codes)=>JSON.stringify({schemaVersion:1,algorithm:'SHA-256',codes});
const fixed=ms=>({type:'fixed',expiresAt:new Date(ms).toISOString()});
test('canonical SHA-256, exact scope, lifetime, wrong code and public hash rejection',async()=>{
 const r=await row();const raw=doc(r);
 assert.equal(I.normalize('  '+CODE.toLowerCase()+'  '),CODE);
 assert.equal(r.hash,require('node:crypto').createHash('sha256').update(CODE).digest('hex'));
 assert.equal((await I.evaluate(CODE,raw,NOW)).status,'active');
 assert.equal((await I.evaluate(OTHER,raw,NOW)).status,'invalid');
 assert.equal((await I.evaluate(r.hash.toUpperCase(),raw,NOW)).status,'invalid');
 assert.equal((await I.evaluate(CODE,raw,NOW,'jp.abc.other')).status,'invalid');
 const common=doc({...r,apps:[app,'jp.abc.other']});
 assert.equal((await I.evaluate(CODE,common,NOW,'jp.abc.other')).status,'active');
});
test('expiry is exclusive and disabling/issued date applies immediately on recheck',async()=>{
 const r=await row(CODE,fixed(NOW+5000));
 assert.equal((await I.evaluate(CODE,doc(r),NOW)).leaseMs,5000);
 assert.equal((await I.evaluate(CODE,doc(r),NOW+5000)).status,'expired');
 assert.equal((await I.evaluate(CODE,doc({...r,enabled:false}),NOW)).status,'stopped');
 assert.equal((await I.evaluate(CODE,doc({...r,issuedAt:new Date(NOW+10).toISOString()}),NOW)).status,'invalid');
});
test('malformed registry, duplicates, invalid dates, unknown schema and oversized responses fail closed',async()=>{
 const r=await row();
 for(const raw of ['{','null',doc(r,r),doc({...r,type:'monthly'}),doc({...r,enabled:'true'}),doc({...r,apps:[]}),doc({...r,hash:'plaintext'}),doc({...r,type:'fixed',expiresAt:'2026-02-30T00:00:00.000Z'}),doc({...r,expiresAt:new Date(NOW).toISOString()}),JSON.stringify({schemaVersion:2,codes:[]}), ' '.repeat(262145)]){
  await assert.rejects(()=>I.evaluate(CODE,raw,NOW));
 }
 await assert.rejects(()=>I.evaluate(CODE,doc(r),NaN));
});
test('admin duration: days, calendar months (clamped), JST inclusive date and lifetime',()=>{
 assert.equal(A.expires('lifetime',0,'',NOW),null);
 assert.equal(A.expires('days',3,'',NOW),'2026-12-25T10:00:00.000Z');
 assert.equal(A.expires('months',1,'',Date.parse('2027-01-31T14:30:00Z')),'2027-02-28T14:30:00.000Z');
 assert.equal(A.expires('months',3,'',NOW),'2027-03-22T10:00:00.000Z');
 assert.equal(A.expires('date',0,'2026-12-22',NOW),'2026-12-22T15:00:00.000Z');
 assert.throws(()=>A.expires('days',0,'',NOW));assert.throws(()=>A.expires('date',0,'2026-12-21',NOW));
});
async function harness(patch={}){
 let code='',r=await row(CODE,patch),clock=0,server=NOW,offline=false,reads=0,failWrite=false;
 const plugin={loadCode:async()=>({code}),storeCode:async({code:c})=>{if(failWrite)throw Error('disk');code=c;return{ok:true}},clearCode:async()=>{code='';return{ok:true}},readRegistry:async()=>{reads++;if(offline)throw Error('network');return{json:doc(r),serverTime:server}}};
 const mgr=I.create(plugin,()=>{},()=>clock);
 return {plugin,mgr,get code(){return code},get reads(){return reads},advance(ms){clock+=ms;server+=ms},stop(){r.enabled=false},off(){offline=true},on(){offline=false},fail(){failWrite=true}};
}
test('no code does not fetch, save only verified preimage, wrong replacement preserves active grant, removal persists',async()=>{
 const h=await harness();assert.equal((await h.mgr.refresh()).status,'none');assert.equal(h.reads,0);
 assert.equal((await h.mgr.activate(OTHER)).status,'invalid');assert.equal(h.code,'');
 assert.equal((await h.mgr.activate(CODE)).status,'active');assert.equal(h.code,CODE);
 assert.equal((await h.mgr.activate(OTHER)).status,'invalid');assert.equal(h.mgr.active(),true);
 assert.equal((await h.mgr.remove()).status,'none');assert.equal(h.code,'');assert.equal(h.mgr.active(),false);
 assert.equal((await I.create(h.plugin).refresh()).status,'none');
});
test('expiry is monotonic, no grant from stored code until online; network fail invalidates grant, recovery and stop',async()=>{
 const h=await harness();assert.equal((await h.mgr.activate(CODE)).active,true);
 const fresh=I.create(h.plugin);assert.equal(fresh.active(),false);assert.equal((await fresh.refresh()).active,true);
 h.off();assert.equal((await h.mgr.refresh()).status,'unavailable');assert.equal(h.mgr.active(),false);
 h.on();assert.equal((await h.mgr.refresh()).active,true);
 h.stop();assert.equal((await h.mgr.refresh()).status,'stopped');assert.equal(h.mgr.active(),false);
 const temporary=await harness(fixed(NOW+5000));await temporary.mgr.activate(CODE);temporary.advance(5000);assert.equal(temporary.mgr.active(),false);
 assert.equal((await temporary.mgr.refresh()).status,'expired');
});
test('failed write never activates and offline launch cannot trust encrypted preimage alone',async()=>{
 const h=await harness();h.fail();assert.equal((await h.mgr.activate(CODE)).status,'unavailable');assert.equal(h.mgr.active(),false);
 const valid=await harness();await valid.mgr.activate(CODE);valid.off();
 const reboot=I.create(valid.plugin);assert.equal((await reboot.refresh()).status,'unavailable');assert.equal(reboot.active(),false);
});
test('app merge: invite grants paid, no purchase/backup cache pollution, revoke returns free and purchased lifetime survives',async()=>{
 let code='',enabled=true,bill={plan:'free'},server=NOW;
 const r=await row();
 const plugin={loadCode:async()=>({code}),storeCode:async o=>{code=o.code;return{ok:true}},clearCode:async()=>{code='';return{ok:true}},readRegistry:async()=>({json:doc({...r,enabled}),serverTime:server})};
 const a=await browser({now:NOW,daysAgo:5,capacitor:{Plugins:{HitoikiInvite:plugin,HitoikiBilling:{getEntitlement:async()=>bill}}}});
 assert.equal(a.app.ctx.paid,false);assert.equal(a.app.ctx.entitlementState,'free');
 await a.app.ctx.activateInvite(CODE);await a.sync();
 assert.equal(a.app.ctx.paid,true);assert.equal(a.app.ctx.plan,'lifetime');assert.equal(a.app.ctx.entitlementState,'paid');
 assert.equal(a.app.ctx.entitlement.lifetime,false);assert.equal(JSON.parse(a.local.getItem('hitoiki.entitlement')).plan,'free');
 assert.ok(!a.local.getItem('hitoiki.records.2').includes(CODE));
 enabled=false;await a.app.ctx.refreshInvite();await a.sync();
 assert.equal(a.app.ctx.paid,false);assert.equal(a.app.ctx.entitlementState,'free');
 bill={plan:'lifetime'};await a.app.ctx.refreshEntitlement();assert.equal(a.app.ctx.paid,true);
 enabled=true;await a.app.ctx.activateInvite(CODE);enabled=false;await a.app.ctx.refreshInvite();await a.sync();
 assert.equal(a.app.ctx.paid,true);assert.equal(a.app.ctx.entitlement.lifetime,true);
});
test('forged records and cached store plan do not grant paid on current native build before billing confirmation',async()=>{
 const h=await harness();
 const a=await browser({now:NOW,seed:l=>{l.setItem('hitoiki.entitlement',JSON.stringify({plan:'lifetime'}));const d=JSON.parse(l.getItem('hitoiki.records.2'));d.invite={active:true,code:CODE};l.setItem('hitoiki.records.2',JSON.stringify(d))},capacitor:{Plugins:{HitoikiInvite:h.plugin,HitoikiBilling:{getEntitlement:async()=>{throw Error('offline')}}}}});
 assert.equal(a.app.ctx.inviteNow().active,false);assert.equal(a.app.ctx.paid,false);assert.equal(a.app.ctx.plan,'free');
});
test('sample schema validates and sample cannot grant an invitation',async()=>{
 for(const file of ['invite-codes.example.json','invite-codes.schema-example.json']){const raw=fs.readFileSync(path.join(root,'invite-admin',file),'utf8');I.registry(raw);assert.notEqual((await I.evaluate(CODE,raw,NOW)).status,'active')}
});
test('valid backup with fabricated invite and entitlement is sanitized; restoring does not alter a real invitation',async()=>{
 const h=await harness();
 const a=await browser({now:NOW,daysAgo:5,capacitor:{Plugins:{HitoikiInvite:h.plugin,HitoikiBilling:{getEntitlement:async()=>({plan:'free'})}}}});
 const d=JSON.parse(a.local.getItem('hitoiki.records.2'));d.invite={code:CODE,status:'active',expiresAt:0};d.entitlement={plan:'lifetime'};
 const payload=JSON.stringify(d),data=JSON.stringify({format:'hitoiki-local-2',checksum:require('node:crypto').createHash('sha256').update(payload).digest('hex'),payload});
 await a.app.ctx.restore({size:data.length,text:async()=>data});await a.sync();
 assert.equal(a.app.ctx.paid,false);assert.equal(a.app.ctx.inviteNow().active,false);
 assert.ok(!JSON.parse(a.local.getItem('hitoiki.records.2')).invite);
 await a.app.ctx.activateInvite(CODE);await a.app.ctx.restore({size:data.length,text:async()=>data});await a.sync();
 assert.equal(a.app.ctx.paid,true);assert.equal(a.app.ctx.inviteNow().active,true);
});
test('stale in-flight verification after suspend cannot grant; fresh online check re-enables only valid code',async()=>{
 const h=await harness();await h.mgr.activate(CODE);
 let release;const real=h.plugin.readRegistry;h.plugin.readRegistry=()=>new Promise(r=>{release=r});
 const pending=h.mgr.refresh();while(!release)await new Promise(r=>setImmediate(r));
 h.mgr.suspend();assert.equal(h.mgr.active(),false);release(await real());await pending;
 assert.equal(h.mgr.active(),false);h.plugin.readRegistry=real;await h.mgr.refresh();assert.equal(h.mgr.active(),true);
});
test('invite makes all ad paths ineligible and expiry restores free eligibility without affecting monthly purchase',async()=>{
 let saved='',server=NOW,bill={plan:'free'},adsCalls=0;
 const r=await row(CODE,fixed(NOW+4000));
 const plugin={loadCode:async()=>({code:saved}),storeCode:async({code})=>{saved=code;return{ok:true}},clearCode:async()=>{saved='';return{ok:true}},readRegistry:async()=>({json:doc(r),serverTime:server})};
 const a=await browser({now:NOW,daysAgo:4,capacitor:{Plugins:{HitoikiInvite:plugin,HitoikiBilling:{getEntitlement:async()=>bill},HitoikiAds:{init:async()=>{},canRequestAds:()=>true,showBanner:async()=>{adsCalls++},hideBanner:async()=>{},showInterstitial:async()=>{adsCalls++;return true}}}}});
 assert.equal(a.app.ctx._ad.eligible('banner'),true);
 await a.app.ctx.activateInvite(CODE);await a.sync();
 for(const k of ['banner','launch','return','video'])assert.equal(a.app.ctx._ad.eligible(k),false,k);
 const before=adsCalls;assert.equal(await a.app.ctx._ad.maybe('video'),false);assert.equal(adsCalls,before);
 server+=4000;a.advance(4000);await a.app.ctx.refreshInvite();await a.sync();
 assert.equal(a.app.ctx.paid,false);assert.equal(a.app.ctx._ad.eligible('banner'),true);
 bill={plan:'monthly',monthlyActive:true,monthlyExpiresAt:NOW+100000};await a.app.ctx.refreshEntitlement();await a.sync();
 assert.equal(a.app.ctx.paid,true);assert.equal(a.app.ctx.plan,'monthly');assert.equal(a.app.ctx._ad.eligible('banner'),false);
});
test('automatic tick at fixed cutoff revokes local grant and fetches immediately',async()=>{
 const h=await harness(fixed(NOW+1500));await h.mgr.activate(CODE);const before=h.reads;
 h.advance(1500);h.mgr.tick();assert.equal(h.mgr.active(),false);
 await h.mgr.refresh();assert.equal(h.mgr.snapshot().status,'expired');assert.equal(h.reads,before+1);
});
test('stale paid screen cannot write premium background after expiry on the current native build',async()=>{
 const h=await harness(fixed(NOW+5000));
 const a=await browser({now:NOW,capacitor:{Plugins:{HitoikiInvite:h.plugin,HitoikiBilling:{getEntitlement:async()=>({plan:'free'})}}}});
 await a.app.ctx.activateInvite(CODE);const openContext=a.app.ctx;assert.equal(openContext.paid,true);
 h.advance(5000);a.advance(5000);await a.app.ctx.refreshInvite();await a.sync();
 assert.equal(openContext.paidNow(),false);await assert.rejects(()=>openContext.changeSettings({bgMode:'scene',pinnedScene:'001-day'}),/premium-required/);
});

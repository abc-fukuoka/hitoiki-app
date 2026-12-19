const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {browser}=require('./helpers/review-runtime.cjs');
const NOW=Date.UTC(2026,11,17,3);
test('adaptive banner sizes reserve their actual height before and after rotation',async()=>{
 let sizeChange,shown=0;const order=[];
 const ad={addListener:async(event,fn)=>{order.push(event);if(event==='bannerAdSizeChanged')sizeChange=fn;return {remove:async()=>{}}},
  initialize:async()=>{},requestConsentInfo:async()=>({status:'NOT_REQUIRED',canRequestAds:true}),
  showBanner:async()=>{order.push('show');shown++;assert.equal(typeof sizeChange,'function');sizeChange({width:768,height:90})},removeBanner:async()=>{},hideBanner:async()=>{}};
 const a=await browser({now:NOW,capacitor:{Plugins:{AdMob:ad,HitoikiBilling:{getEntitlement:async()=>({plan:'free',expiresAt:0})}}},seed:l=>l.setItem('hitoiki.setupDone','1')});
 await a.app.ctx.refreshEntitlement();await a.sync();
 assert.ok(shown>0);assert.equal(a.node('.adBanner').style.minHeight,'90px');
 sizeChange({width:844,height:50});assert.equal(a.node('.adBanner').style.minHeight,'50px');
 for(const height of [NaN,Infinity,-1,'90',100000]){sizeChange({height});assert.equal(a.node('.adBanner').style.minHeight,'50px')}
 sizeChange({height:0});assert.equal(a.node('.adBanner').style.minHeight,'0px');
 assert.equal(order[0],'bannerAdSizeChanged');
});
test('release prep maps existing Groovy version codes to the target and is idempotent',()=>{
 const source=fs.readFileSync('scripts/prepare-android.mjs','utf8'),block=source.slice(source.indexOf('// Bump versionCode'));
 const target=source.match(/versionCode (\d+)/)[1];
 for(const old of [1,6,7,99]){
  let content=`android { defaultConfig { versionCode ${old} } }`;
  const c={androidDir:'/test',join:(...p)=>p.join('/'),existsSync:()=>true,readFileSync:()=>content,writeFileSync:(_,s)=>content=s};
  vm.runInNewContext(block,c);assert.match(content,new RegExp('versionCode '+target+'\\b'));
  const first=content;vm.runInNewContext(block,{...c});assert.equal(content,first);
 }
});

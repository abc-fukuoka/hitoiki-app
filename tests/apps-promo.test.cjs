const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {browser}=require('./helpers/review-runtime.cjs');
const KEY='hitoiki.apps-promo',RECORD='hitoiki.records.2',URL='https://apps-abc.com/apps-promo.json';
const NOW=Date.UTC(2026,11,17,3);
const photo={name:'PhotoClean',label:'写真整理アプリ',package:'jp.abc.phototidy',storeUrl:'https://play.google.com/store/apps/details?id=jp.abc.phototidy',iconUrl:'https://apps-abc.com/phototidy-icon.png'};
const second={name:'Second test app',label:'Synthetic test data',package:'test.example.second',storeUrl:'https://example.test/second',iconUrl:''};
const response=(body,ok=true)=>({ok,text:async()=>typeof body==='string'?body:JSON.stringify(body)});
const fresh=()=>browser({now:NOW});
const names=a=>Array.from(a.app.ctx.appsPromos(),x=>x.name);

test('offline first use immediately offers PhotoClean',async()=>{
 const a=await fresh();assert.deepEqual(names(a),['PhotoClean']);
 await a.app.ctx.refreshAppsPromos(true);assert.deepEqual(names(a),['PhotoClean']);
});
test('the deployed JSON schema works and excludes this app',async()=>{
 const a=await fresh(),payload=JSON.parse(fs.readFileSync(path.join(__dirname,'../server/apps-promo.json'),'utf8'));
 a.runtime.fetch=async(url,options)=>{assert.equal(url,URL);assert.equal(options.cache,'no-store');return response(payload)};
 await a.app.ctx.refreshAppsPromos(true);assert.deepEqual(names(a),['PhotoClean']);
 assert.equal(a.app.ctx.appsPromos()[0].storeUrl,photo.storeUrl);
});
test('a changed server list adds and removes apps without a local code update',async()=>{
 const a=await fresh();let apps=[photo];a.runtime.fetch=async()=>response({apps});
 await a.app.ctx.refreshAppsPromos(true);assert.deepEqual(names(a),['PhotoClean']);
 apps=[photo,second];await a.app.ctx.refreshAppsPromos(true);assert.deepEqual(names(a),['PhotoClean','Second test app']);
 apps=[second];await a.app.ctx.refreshAppsPromos(true);assert.deepEqual(names(a),['Second test app']);
});
test('the last good list survives offline restart',async()=>{
 const a=await fresh();a.runtime.fetch=async()=>response({apps:[second]});await a.app.ctx.refreshAppsPromos(true);
 const saved=a.local.getItem(KEY);
 const b=await browser({now:NOW,seed:local=>local.setItem(KEY,saved)});
 await b.app.ctx.refreshAppsPromos(true);assert.deepEqual(names(b),['Second test app']);
});
test('an empty server list stays empty through offline restart',async()=>{
 const a=await fresh();a.runtime.fetch=async()=>response({apps:[]});await a.app.ctx.refreshAppsPromos(true);
 assert.deepEqual(names(a),[]);
 const b=await browser({now:NOW,seed:local=>local.setItem(KEY,a.local.getItem(KEY))});
 await b.app.ctx.refreshAppsPromos(true);assert.deepEqual(names(b),[]);
});
test('disabled apps, duplicate packages and this app are omitted',async()=>{
 const a=await fresh();a.runtime.fetch=async()=>response({apps:[photo,photo,{...second,enabled:false},
  {...photo,name:'Self',package:'jp.abc.hitoiki'},
  {...photo,name:'Self by URL',package:'',storeUrl:'https://play.google.com/store/apps/details?id=jp.abc.hitoiki'}]});
 await a.app.ctx.refreshAppsPromos(true);assert.deepEqual(names(a),['PhotoClean']);
});
test('unsafe links and malformed rows cannot reach recommendation links',async()=>{
 const a=await fresh();a.runtime.fetch=async()=>response({apps:[null,42,[],{},
  {...photo,name:'Bad 1',storeUrl:'javascript:alert(1)'},
  {...photo,name:'Bad 2',storeUrl:'http://example.test'},
  {...photo,name:'Bad 3',storeUrl:'https://user:password@example.test'},
  {...photo,name:'Bad 4',storeUrl:'data:text/html,test'},
  {...photo,iconUrl:'javascript:alert(1)'}]});
 await a.app.ctx.refreshAppsPromos(true);assert.deepEqual(names(a),['PhotoClean']);assert.equal(a.app.ctx.appsPromos()[0].iconUrl,'');
});
for(const [label,body,ok] of [['HTTP failure',{apps:[]},false],['invalid JSON','{not json',true],['wrong schema',{items:[second]},true],['too many items',{apps:Array.from({length:201},()=>second)},true],['large response',' '.repeat(262145),true],['large UTF-8 body','あ'.repeat(100000),true]])
test(`${label} retains the last valid list`,async()=>{
 const a=await fresh();a.runtime.fetch=async()=>response({apps:[second]});await a.app.ctx.refreshAppsPromos(true);const saved=a.local.getItem(KEY);
 a.runtime.fetch=async()=>response(body,ok);await a.app.ctx.refreshAppsPromos(true);
 assert.deepEqual(names(a),['Second test app']);assert.equal(a.local.getItem(KEY),saved);
});
test('requests are deduplicated and automatically throttled; explicit refresh bypasses the throttle',async()=>{
 const a=await fresh();let calls=0,release;
 a.runtime.fetch=async()=>{calls++;return new Promise(r=>{release=r})};
 const first=a.app.ctx.refreshAppsPromos(true),secondRequest=a.app.ctx.refreshAppsPromos(true);assert.equal(first,secondRequest);
 release(response({apps:[photo]}));await first;assert.equal(calls,1);
 await a.app.ctx.refreshAppsPromos();assert.equal(calls,1);
 a.runtime.fetch=async()=>{calls++;return response({apps:[second]})};
 await a.app.ctx.refreshAppsPromos(true);assert.equal(calls,2);assert.deepEqual(names(a),['Second test app']);
});
test('a pending server request times out without blocking the app',async()=>{
 const a=await fresh();a.runtime.fetch=()=>new Promise(()=>{});
 const request=a.app.ctx.refreshAppsPromos(true);assert.equal(a.app.page,'home');
 await a.fireTimer(5000);await request;assert.deepEqual(names(a),['PhotoClean']);
});
test('clock rollback does not lock the JSON refresh throttle',async()=>{
 const a=await fresh();let calls=0;a.runtime.fetch=async()=>{calls++;return response({apps:[photo]})};
 await a.app.ctx.refreshAppsPromos(true);a.advance(-86400000);await a.app.ctx.refreshAppsPromos();assert.equal(calls,2);
});
test('an old request cannot restore its cache after data reset',async()=>{
 const a=await fresh();let release;a.runtime.fetch=()=>new Promise(r=>{release=r});
 const pending=a.app.ctx.refreshAppsPromos(true);await a.app.ctx.reset();
 release(response({apps:[second]}));await pending;await a.sync();
 assert.equal(a.local.getItem(KEY),null);assert.deepEqual(names(a),['PhotoClean']);assert.equal(a.local.getItem(RECORD),null);
});
test('cache quota failure leaves live recommendations usable and personal records unchanged',async()=>{
 const a=await fresh(),before=a.local.getItem(RECORD),write=a.local.setItem;
 a.local.setItem=(key,value)=>{if(key===KEY)throw Error('quota');return write(key,value)};
 a.runtime.fetch=async()=>response({apps:[second]});await a.app.ctx.refreshAppsPromos(true);
 assert.deepEqual(names(a),['Second test app']);assert.equal(a.local.getItem(RECORD),before);
});
test('cached rows are validated, and consumers cannot mutate the saved list',async()=>{
 const a=await browser({now:NOW,seed:local=>local.setItem(KEY,JSON.stringify({version:1,source:URL,apps:[{...photo,storeUrl:'javascript:alert(1)'}]}))});
 assert.deepEqual(names(a),[]);
 const b=await fresh(),rows=b.app.ctx.appsPromos();rows[0].name='Changed';rows.push(second);assert.deepEqual(names(b),['PhotoClean']);
});
test('corrupt cache and a cache from another endpoint use the offline fallback',async()=>{
 for(const saved of ['{bad',JSON.stringify({version:1,source:'https://example.test',apps:[second]})]){
  const a=await browser({now:NOW,seed:local=>local.setItem(KEY,saved)});assert.deepEqual(names(a),['PhotoClean']);
 }
});
test('iOS store link is kept only for apps.apple.com, empty means unpublished',async()=>{
 const a=await fresh();
 a.runtime.fetch=async()=>response({apps:[
  {...photo,iosStoreUrl:'https://apps.apple.com/jp/app/id1234567890'},
  {...second,iosStoreUrl:'https://example.test/not-apple'}]});
 await a.app.ctx.refreshAppsPromos(true);
 const items=a.app.ctx.appsPromos();
 assert.equal(items[0].iosStoreUrl,'https://apps.apple.com/jp/app/id1234567890');
 assert.equal(items[1].iosStoreUrl,'');
 assert.equal(items[0].storeUrl,photo.storeUrl);
});

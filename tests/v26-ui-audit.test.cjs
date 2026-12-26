const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {browser,element}=require('./helpers/review-runtime.cjs');
const {element:settingsElement}=require('./helpers/settings-runtime.cjs');
const NOW=Date.UTC(2026,11,21,0),KEY='hitoiki.records.2',AFF='hitoiki.affiliate';
const photo={name:'PhotoClean',package:'jp.abc.phototidy',storeUrl:'https://play.google.com/store/apps/details?id=jp.abc.phototidy'};
const own={name:'New application',package:'test.example.new',storeUrl:'https://play.google.com/store/apps/details?id=test.example.new'};
const product={id:'product',title:'Product',price:2000,url:'https://example.test/buy'};
const other={id:'other',title:'Other',price:3000,affiliateUrl:'https://example.test/buy2'};
const duplicate={id:'own',title:'Own app',url:own.storeUrl+'&referrer=campaign'};
const walk=n=>n?[n,...(n.children||[]).filter(x=>!x.removed).flatMap(walk)]:[];
const has=(n,cls)=>walk(n).find(x=>x.className===cls);
const all=(n,cls)=>walk(n).filter(x=>x.className===cls);
const input=(n,type)=>walk(n).filter(x=>x.tag==='input'&&x.type===type);
const evt={preventDefault(){}};
const source=process.env.REVIEW_SOURCE||path.resolve(__dirname,'../public');
function views(a){
 const {document,runtime}=a,original=document.querySelector,roots=new Map();
 document.head=element();
 document.getElementById=id=>{
  if(!id.startsWith('life-sheet-'))return null;
  if(!roots.has(id)){const r=document.createElement('div');roots.set(id,r);a.node('#fields').replaceChildren(r)}
  return roots.get(id);
 };
 document.createElement=tag=>{
  const n=settingsElement(tag),events={},attributes={};
  Object.assign(n,{isConnected:true,hidden:false,files:[],attributes,events,classList:{add(){},remove(){},toggle(){}},getBoundingClientRect:()=>({width:400,height:400}),
    setAttribute(k,v){attributes[k]=String(v)},removeAttribute(k){delete attributes[k];delete this[k]},addEventListener(k,f){events[k]=f},
    close(){this.open=false;events.close?.()},click(){return this.onclick?.()},focus(){this.focused=true},add(o){this.append(o)},select(){}});
  if(tag==='select')Object.defineProperty(n,'options',{get:()=>n.children});
  if(tag==='canvas'){
   const g=new Proxy({measureText:s=>({width:String(s).length*8})},{get:(o,k)=>k in o?o[k]:()=>{}});
   n.getContext=()=>g;n.toDataURL=()=>'data:image/png;base64,AAAA';n.toBlob=f=>f(new Blob(['image'],{type:'image/png'}));
  }
  return n;
 };
 document.querySelector=k=>k==='dialog.ht-settings'||k==='dialog[open]'?(document.body.children.find(x=>x.open&&!x.removed)|| (k==='dialog[open]'&&a.node('#sheet').open?a.node('#sheet'):null)):original(k);
 runtime.Image=class{constructor(){this.complete=true;this.naturalWidth=0}};
 runtime.Option=function(text,value){return Object.assign(document.createElement('option'),{textContent:text,value})};
 runtime.location.href=runtime.location.origin+'/';
 runtime.navigator.clipboard={writeText:async text=>{a.copied=text}};
 runtime.window.open=(...args)=>{a.external=args};
 for(const f of ['settings.js','life.js'])vm.runInContext(fs.readFileSync(path.join(source,f),'utf8'),runtime);
 const L=runtime.window.Life,S=runtime.Settings;
 runtime.Life={...L,render:(host,page,ctx)=>{a.app.ctx=ctx;a.app.page=page;L.render(host,page,ctx)}};
 runtime.Settings={...S,onboard:(host,ctx)=>{a.app.setup=ctx;S.onboard(host,ctx)},render:(host,ctx)=>{a.app.ctx=ctx;a.app.page='settings';S.render(host,ctx)}};
 a.app.ctx?.rerender();
}
const records=a=>JSON.parse(a.local.getItem(KEY));
const go=async(a,i)=>{assert.ok(!a.node('.bottomNav').hidden);a.node('.bottomNav').children[i].onclick();await a.sync()};
const page=a=>a.node('#main');
const dialog=a=>a.document.body.children.find(x=>x.open&&!x.removed);
const t=(a,k)=>a.app.ctx.t(k);
async function choose(a,root,key){const b=walk(root).find(x=>x.tag==='button'&&(x.textContent===t(a,key)||x.children.some(y=>y.textContent===t(a,key))));assert.ok(b,key);await b.onclick();await a.sync();return b}
async function settings(a,key){await go(a,2);await choose(a,page(a),key);assert.ok(dialog(a),key);return dialog(a)}
async function start(options={}){
 const a=await browser({now:NOW,daysAgo:10,...options});views(a);return a;
}
const billing=fn=>({Plugins:{HitoikiBilling:{getEntitlement:fn}}});
const free=()=>Promise.resolve({plan:'free',expiresAt:0});
const paid=()=>Promise.resolve({plan:'lifetime',expiresAt:0});
const response=apps=>({ok:true,text:async()=>JSON.stringify({apps})});
const seed=local=>local.setItem(AFF,JSON.stringify([product,other,duplicate,{id:'photo',url:photo.storeUrl},null,{id:'bad',url:'javascript:alert(1)'}]));
test('direct rewards visit refreshes JSON, filters own apps by ID, and updates live carousel',async()=>{
 const a=await start({seed,capacitor:billing(free)});
 let calls=0;a.runtime.fetch=async url=>{assert.match(url,/apps-promo/);calls++;return response([photo,own])};
 await go(a,1);assert.equal(calls,1);
 assert.deepEqual(all(page(a),'appsPromoRow').map(x=>x.href),[photo.storeUrl,own.storeUrl]);
 assert.equal(all(page(a),'offerDot').length,2);
 const first=walk(page(a)).find(x=>x.tag==='a'&&x.rel.startsWith('sponsored')).href;
 const next=walk(page(a)).find(x=>x.attributes?.['aria-label']===t(a,'setupNext'));next.onclick();
 const second=walk(page(a)).find(x=>x.tag==='a'&&x.rel.startsWith('sponsored')).href;
 assert.notEqual(first,second);assert.ok([product.url,other.affiliateUrl].includes(second));
 const slot=has(page(a),'offerSlot');slot.events.touchstart({changedTouches:[{clientX:120,clientY:20}]});slot.events.touchend({changedTouches:[{clientX:30,clientY:20}]});
 assert.equal(walk(page(a)).find(x=>x.tag==='a'&&x.rel.startsWith('sponsored')).href,first);
 assert.ok(has(page(a),'offerGrid'));assert.ok(page(a).children[0].children.indexOf(has(page(a),'offerGrid'))<page(a).children[0].children.indexOf(has(page(a),'appsPromoSection')));
});
test('free/paid/unknown changes redraw rewards immediately without leaking PR to paid',async()=>{
 let status=null;
 const a=await start({seed,capacitor:billing(async()=>{if(!status)throw Error('offline');return status})});
 await go(a,1);assert.equal(has(page(a),'offerGrid'),undefined);assert.ok(has(page(a),'appsPromoSection'));
 status=await free();await a.app.ctx.refreshEntitlement();await a.sync();assert.ok(has(page(a),'offerGrid'));
 status=await paid();await a.app.ctx.refreshEntitlement();await a.sync();assert.equal(has(page(a),'offerGrid'),undefined);assert.ok(has(page(a),'appsPromoSection'));
 status=await free();await a.app.ctx.refreshEntitlement();await a.sync();assert.ok(has(page(a),'offerGrid'));
});
test('malformed cache cannot break the rewards page; lowercase affiliateUrl remains usable',async()=>{
 const a=await start({seed,capacitor:billing(free)});
 await go(a,1);assert.equal(a.app.ctx.appliedAds().length,4);assert.ok(has(page(a),'goalCard'));assert.ok(has(page(a),'appsPromoSection'));
});
test('affiliate response after successful reset cannot resurrect the deleted cache',async()=>{
 let release;
 const a=await start({fetch:url=>url.includes('affiliate.json')?new Promise(r=>{release=r}):Promise.reject(Error('offline'))});
 assert.equal(typeof release,'function');await a.app.ctx.reset();release({ok:true,json:async()=>[product]});await a.sync();
 assert.equal(a.local.getItem(AFF),null);assert.equal(a.local.getItem(KEY),null);
});
test('home smoke / undo / trophies and share text / save / native share handlers',async()=>{
 const media={saveImage:async x=>{assert.ok(x.image);a.savedImage=true},share:async x=>{assert.ok(x.text);a.sharedImage=x.image;return {completed:true}}};
 const a=await start({capacitor:{Plugins:{HitoikiMedia:media}}});
 const before=records(a).smokes.length;
 await choose(a,page(a),'smoke');assert.equal(records(a).smokes.length,before+1);
 await choose(a,page(a),'undo');assert.equal(records(a).smokes.length,before);
 await walk(page(a)).find(x=>x.textContent==='🏆 '+t(a,'trophies')).onclick();
 assert.ok(has(a.node('#fields'),'trophyList'));a.node('#dismiss').onclick();
 await a.node('#share').onclick();const root=a.node('#fields');
 await choose(a,root,'save');assert.equal(a.savedImage,true);
 const select=walk(root).find(x=>x.tag==='select');select.value='text';select.onchange();
 const msg=walk(root).find(x=>x.tag==='textarea');
 await choose(a,root,'anotherText');assert.ok(msg.value);
 await choose(a,root,'copy');assert.equal(a.copied,msg.value);
 await choose(a,root,'share');assert.equal(a.sharedImage,undefined);assert.equal(a.node('#sheet').open,false);
});
test('reward goal input, photo rejection and valid save; choose product prefills goal',async()=>{
 const a=await start({seed:local=>local.setItem(AFF,JSON.stringify([product,other])),capacitor:billing(free)});await go(a,1);
 await walk(page(a)).find(x=>x.textContent==='✎ '+t(a,'editGoal')).onclick();
 const form=walk(a.node('#fields')).find(x=>x.tag==='form');
 input(form,'text')[0].value='Travel';input(form,'number')[0].value='5000';
 const file=input(form,'file')[0];file.files=[{type:'application/pdf',size:10}];await file.onchange();
 assert.ok(walk(form).some(x=>String(x.textContent).includes('15 MB')));
 await form.onsubmit(evt);await a.sync();assert.equal(records(a).goal.name,'Travel');assert.equal(records(a).goal.amount,5000);
 await choose(a,page(a),'chooseGoal');
 const offerForm=walk(a.node('#fields')).find(x=>x.tag==='form');assert.ok(input(offerForm,'text')[0].value);assert.ok(Number(input(offerForm,'number')[0].value)>0);
 a.node('#dismiss').onclick();
});
test('settings language, record input, currency conversion, notification switches and info links',async()=>{
 const a=await start();
 let d=await settings(a,'language');walk(d).find(x=>x.tag==='select').value='en';await choose(a,d,'save');assert.equal(records(a).lang,'en');
 d=await settings(a,'recordSettings');let form=walk(d).find(x=>x.tag==='form'),nums=input(form,'number');nums[0].value='10';nums[1].value='800';nums[2].value='20';
 walk(form).find(x=>x.tag==='select').value='arial';await form.onsubmit(evt);await a.sync();assert.equal(records(a).rates[0].daily,10);assert.equal(records(a).font,'arial');assert.equal(a.app.ctx.stats.saved,4000);
 d=await settings(a,'currency');const select=walk(d).find(x=>x.tag==='select');select.value='USD';select.onchange();
 const save=walk(d).find(x=>x.textContent===t(a,'save'));assert.equal(save.disabled,true);
 const price=input(d,'number')[0];price.value='8';price.oninput();assert.equal(save.disabled,false);await save.onclick();await a.sync();assert.equal(records(a).currency,'USD');assert.equal(a.app.ctx.stats.saved,40);
 d=await settings(a,'notifications');for(const checkbox of input(d,'checkbox')){checkbox.checked=false;checkbox.onchange()}await choose(a,d,'save');assert.deepEqual(records(a).flags,{milestone:false,best:false,goal:false});
 for(const key of ['announcements','guide','terms','privacy','contact']){
  d=await settings(a,'helpInfo');await choose(a,d,key);d=dialog(a);assert.ok(d,key);
  if(key==='contact'){const txt=walk(d).find(x=>x.tag==='textarea');txt.value='Audit test';await choose(a,d,'send');assert.match(a.runtime.location.href,/mailto:.*Audit%20test/)}
  else d.close();
 }
});
test('reset from settings hides tabs, setup next/back survive online, completion returns home',async()=>{
 const a=await start();let d=await settings(a,'accountData');await choose(a,d,'deleteData');await choose(a,dialog(a),'delete');
 assert.equal(a.node('.bottomNav').hidden,true);assert.equal(page(a).dataset.page,'setup');assert.equal(a.local.getItem(KEY),null);
 let form=walk(page(a)).find(x=>x.tag==='form');await form.onsubmit(evt);
 form=walk(page(a)).find(x=>x.tag==='form');await form.onsubmit(evt);
 form=walk(page(a)).find(x=>x.tag==='form');assert.ok(input(form,'datetime-local').length);
 a.listeners.get('online')();await a.sync();assert.equal(walk(page(a)).find(x=>x.tag==='form'),form);
 await choose(a,form,'setupBack');form=walk(page(a)).find(x=>x.tag==='form');await form.onsubmit(evt);form=walk(page(a)).find(x=>x.tag==='form');
 await form.onsubmit(evt);await a.sync();assert.ok(records(a));assert.equal(a.app.page,'home');assert.equal(a.node('.bottomNav').hidden,false);
});
test('failed reset reports unconfirmed deletion and leaves confirmation open',async()=>{
 const a=await start();const remove=a.local.removeItem;
 a.local.removeItem=k=>{if(k===KEY)throw Error('blocked');return remove(k)};
 let d=await settings(a,'accountData');await choose(a,d,'deleteData');d=dialog(a);await choose(a,d,'delete');
 assert.equal(d.open,true);assert.ok(walk(d).some(n=>n.textContent===t(a,'deleteFailed')));assert.ok(a.local.getItem(KEY));assert.equal(a.node('.bottomNav').hidden,false);
});
test('first setup save failing does not mark setup complete or reveal tabs on online',async()=>{
 const a=await start();await a.app.ctx.reset();
 const original=a.local.setItem;a.local.setItem=(k,v)=>{if(k===KEY)throw Error('QuotaExceeded');return original(k,v)};
 for(let i=0;i<3;i++){const form=walk(page(a)).find(x=>x.tag==='form');await form.onsubmit(evt)}
 assert.equal(a.local.getItem(KEY),null);assert.equal(a.local.getItem('hitoiki.setupDone'),null);assert.equal(a.node('.bottomNav').hidden,true);
 a.listeners.get('online')();await a.sync();assert.equal(page(a).dataset.page,'setup');
 a.local.setItem=original;await walk(page(a)).find(x=>x.tag==='form').onsubmit(evt);await a.sync();assert.ok(records(a));assert.equal(a.app.page,'home');
});
test('background changes are gated for free; paid scene, favorite and photo controls save',async()=>{
 const f=await start({capacitor:billing(free)});
 let d=await settings(f,'background');let selects=walk(d).filter(n=>n.tag==='select');assert.ok(selects.every(n=>n.disabled));assert.equal(input(d,'file').length,0);
 await choose(f,d,'plan');assert.ok(dialog(f));dialog(f).close();
 const a=await start({capacitor:billing(paid)});
 d=await settings(a,'background');selects=walk(d).filter(n=>n.tag==='select');
 selects[0].value='scene';selects[0].onchange();selects[1].value='001-day';selects[1].onchange();
 const check=input(d,'checkbox')[0];check.checked=true;check.onchange();await choose(a,d,'save');
 assert.equal(records(a).bgMode,'scene');assert.equal(records(a).pinnedScene,'001-day');assert.deepEqual(records(a).favorites,['001-day']);
 d=await settings(a,'background');await choose(a,d,'favorites');d=dialog(a);assert.equal(walk(d).find(n=>n.tag==='select').value,'001-day');await choose(a,d,'save');
 d=await settings(a,'background');selects=walk(d).filter(n=>n.tag==='select');selects[0].value='photo';selects[0].onchange();await choose(a,d,'save');assert.equal(d.open,true);assert.ok(input(d,'file')[0].focused);
 const file=input(d,'file')[0];file.files=[{type:'application/pdf',size:10}];await file.onchange();assert.ok(walk(d).some(n=>String(n.textContent).includes('15 MB')));
 a.runtime.window.createImageBitmap=true;a.runtime.createImageBitmap=async()=>({width:16,height:16,close(){}});
 file.files=[new Blob(['image'],{type:'image/png'})];await file.onchange();await choose(a,d,'save');assert.equal(records(a).bgMode,'photo');assert.ok(records(a).pinnedPhoto.startsWith('data:image/'));
});
test('actual backup / invalid restore / valid restore / undo restore buttons',async()=>{
 let backup;
 const a=await start({capacitor:{Plugins:{Filesystem:{writeFile:async({data})=>{backup=data;return {uri:'file://backup.json'}}},Share:{share:async()=>{}}}}});
 let d=await settings(a,'accountData');await choose(a,d,'backup');assert.ok(backup);assert.equal(JSON.parse(backup).format,'hitoiki-local-2');
 await go(a,0);await choose(a,page(a),'smoke');assert.equal(records(a).smokes.length,1);
 d=await settings(a,'accountData');await choose(a,d,'restore');d=dialog(a);
 const file=input(d,'file')[0];await choose(a,d,'confirm');assert.ok(file.focused);
 file.files=[{size:3,text:async()=>'{x}'}];await choose(a,d,'confirm');assert.equal(d.open,true);assert.equal(records(a).smokes.length,1);
 file.files=[{size:backup.length,text:async()=>backup}];await choose(a,d,'confirm');assert.equal(records(a).smokes.length,0);
 d=await settings(a,'accountData');await choose(a,d,'undoRestore');await choose(a,dialog(a),'confirm');assert.equal(records(a).smokes.length,1);
});
test('plan actual menu renders terms, product IDs, support purchase, lifetime purchase and restore',async()=>{
 let current=await free(),purchases=[];
 const products=['hitoiki_monthly_100','hitoiki_lifetime_500','hitoiki_support_100','hitoiki_support_500','hitoiki_support_1000','hitoiki_support_10000'];
 const a=await start({capacitor:{Plugins:{HitoikiBilling:{getEntitlement:async()=>current,getProducts:async()=>products.map(id=>({id,priceText:'¥100'})),
  purchase:async(id,requestId)=>{purchases.push(id);if(id==='hitoiki_lifetime_500')current=await paid();return {...current,requestId,productId:id,state:'completed',transactionId:'test-transaction'}},
  restore:async requestId=>({...current,requestId})}}}});
 let d=await settings(a,'plan');
 assert.ok(walk(d).some(n=>n.textContent===t(a,'subAutoRenewNote')));assert.ok(walk(d).some(n=>n.textContent===t(a,'lifetimeOnceNote')));
 const buy=async id=>{const b=walk(d).find(n=>n.dataset.productId===id);assert.ok(b,id);assert.equal(b.disabled,false);await b.onclick();await a.sync()};
 await buy('hitoiki_support_100');assert.equal(purchases[0],'hitoiki_support_100');assert.equal(a.app.ctx.plan,'free');
 d=await settings(a,'plan');await buy('hitoiki_lifetime_500');assert.equal(a.app.ctx.plan,'lifetime');assert.deepEqual(purchases,['hitoiki_support_100','hitoiki_lifetime_500']);
 d=await settings(a,'plan');assert.equal(walk(d).some(n=>n.dataset.productId==='hitoiki_lifetime_500'),false);await choose(a,d,'restorePurchase');assert.equal(a.app.ctx.plan,'lifetime');
});

test('malformed affiliate scalar fields cannot crash the live view',async()=>{
 const a=await start({capacitor:billing(free),seed:l=>l.setItem(AFF,JSON.stringify([{...product,title:{toString:0},price:{toString:0},description:{toString:0},format:{toString:0},image:'javascript:alert(1)'}]))});
 await go(a,1);assert.ok(has(page(a),'goalCard'));assert.ok(has(page(a),'offerGrid'));assert.equal(a.app.ctx.appliedAds()[0].price,undefined);assert.equal(a.app.ctx.appliedAds()[0].image,undefined);
});
test('recommended apps: three per page, dots below for the rest',async()=>{
 const apps=Array.from({length:7},(_,i)=>({name:'App'+i,package:'test.example.app'+i,storeUrl:'https://play.google.com/store/apps/details?id=test.example.app'+i}));
 const a=await start({capacitor:billing(paid)});
 a.runtime.fetch=async()=>response(apps);
 await go(a,1);
 const pages=all(page(a),'appsPromoPage');
 assert.deepEqual(pages.map(p=>p.children.length),[3,3,1]);
 assert.equal(all(page(a),'appsPromoRow').length,7);
 const dots=all(page(a),'offerDot');
 assert.equal(dots.length,3);
 assert.equal(dots[0].attributes['aria-current'],'true');
 const list=has(page(a),'appsPromoList');list.clientWidth=300;list.scrollLeft=0;
 let scrolled=null;list.scrollTo=o=>{scrolled=o;list.scrollLeft=o.left};
 dots[2].onclick();assert.equal(scrolled.left,600);
 assert.equal(dots[2].attributes['aria-current'],'true');
 const css=fs.readFileSync(path.join(source,'app.css'),'utf8');
 assert.match(css,/\.appsPromoPage \{[^}]*grid-template-columns:repeat\(3/);
 assert.match(css,/\.appsPromoList \{[^}]*scroll-snap-type:x mandatory/);
});
test('recommended apps: three or fewer show no dots',async()=>{
 const a=await start({capacitor:billing(paid)});
 a.runtime.fetch=async()=>response([photo,own]);
 await go(a,1);
 assert.equal(all(page(a),'appsPromoPage').length,1);
 assert.equal(all(page(a),'offerDot').length,0);
});

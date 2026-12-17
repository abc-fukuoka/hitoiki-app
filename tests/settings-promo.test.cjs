const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {harness,walk}=require('./helpers/settings-runtime.cjs');
const photo={name:'PhotoClean',label:'写真整理アプリ',storeUrl:'https://play.google.com/store/apps/details?id=jp.abc.phototidy',iconUrl:'https://abc-fukuoka.github.io/phototidy-icon.png'};
test('settings show PhotoClean under Recommended apps, and the dialog uses the server link',async()=>{
 const a=harness({appsPromos:()=>[photo],refreshAppsPromos:async()=>[photo]});
 assert.ok(walk(a.host).some(n=>n.textContent==='PhotoClean ›'));
 await a.open('recommendedApps');const link=walk(a.body).find(n=>n.tag==='a');
 assert.equal(link.href,photo.storeUrl);assert.equal(link.target,'_blank');assert.equal(link.rel,'noopener noreferrer');
 assert.ok(walk(link).some(n=>n.textContent==='PhotoClean'));assert.ok(walk(link).some(n=>n.tag==='img'&&n.src===photo.iconUrl));
});
test('server updates replace the dialog list without rerendering personal input forms',async()=>{
 let items=[photo],rerenders=0;
 const a=harness({appsPromos:()=>items,refreshAppsPromos:async force=>{if(force)items=[{...photo,name:'Updated app'}];return items},rerender:()=>rerenders++});
 await a.open('recommendedApps');await a.sync();
 assert.ok(walk(a.body).some(n=>n.textContent==='Updated app'));assert.equal(rerenders,0);
});
test('recommendation rows work for both free and paid users',async()=>{
 for(const paid of [false,true]){
  const a=harness({paid,plan:paid?'lifetime':'free',appsPromos:()=>[photo]});await a.open('recommendedApps');
  assert.equal(walk(a.body).filter(n=>n.tag==='a').length,1);
 }
});
test('an empty server list displays the translated empty state',async()=>{
 const a=harness({appsPromos:()=>[]});await a.open('recommendedApps');
 assert.ok(walk(a.body).some(n=>n.textContent==='noRecommendedApps'));assert.equal(walk(a.body).filter(n=>n.tag==='a').length,0);
});
test('multiple apps remain inside the dialog rather than expanding settings',async()=>{
 const apps=Array.from({length:20},(_,i)=>({...photo,name:'Test app '+i}));
 const a=harness({appsPromos:()=>apps});assert.equal(a.host.children[0].children.length,4);
 await a.open('recommendedApps');assert.equal(walk(a.body).filter(n=>n.tag==='a').length,20);
});
test('server-provided app names are text, not HTML',async()=>{
 const name='<img src=x onerror=alert(1)>';
 const a=harness({appsPromos:()=>[{...photo,name}]});await a.open('recommendedApps');
 assert.ok(walk(a.body).some(n=>n.tag==='strong'&&n.textContent===name));assert.equal(walk(a.body).filter(n=>n.tag==='script').length,0);
});
test('all 12 supported languages include recommendation labels',()=>{
 const runtime=vm.createContext({Intl,navigator:{languages:['ja-JP']}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/i18n.js'),'utf8'),runtime);
 for(const lang of Object.keys(runtime.HLang.languages))for(const key of ['recommendedApps','recommendedAppsCount','noRecommendedApps','viewApp']){
  const text=runtime.HLang.t(lang,key,{count:3});assert.notEqual(text,key);assert.ok(text);assert.ok(!text.includes('{count}'));
 }
});

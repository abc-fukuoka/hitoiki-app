// Real Chromium UI audit. Requires Playwright and Chromium
// (PLAYWRIGHT_MODULE / CHROMIUM_PATH may override local defaults).
const {test}=require('node:test'),assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const ROOT=path.resolve(__dirname,'..'),CODE='MUSE-'+'A1'.repeat(16),TIMED='MUSE-'+'B2'.repeat(16);
const digest=c=>crypto.createHash('sha256').update(c).digest('hex');
const row=(code,over={})=>({id:'test-'+code.slice(-4),hash:digest(code),enabled:true,apps:['jp.abc.hitoiki'],type:'lifetime',issuedAt:'2026-01-01T00:00:00.000Z',expiresAt:null,...over});
const doc=codes=>({schemaVersion:1,algorithm:'SHA-256',codes});
const mime={'.js':'application/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.png':'image/png','.webp':'image/webp','.json':'application/json','.webmanifest':'application/manifest+json'};
async function environment(fn){
 const srv=http.createServer((req,res)=>{
  let route=new URL(req.url,'http://localhost').pathname;
  if(route==='/')route='/public/index.html';
  else if(route.startsWith('/invite-admin/')||route.startsWith('/public/')){}else route='/public'+route;
  const file=path.resolve(ROOT,'.'+route);
  if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return}
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
 });
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+srv.address().port;
 let browser;
 try{browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 await fn(browser,origin)}finally{if(browser)await browser.close();await new Promise(r=>srv.close(r))}
}
async function setup(page){
 for(let i=0;i<3;i++){await page.locator('main form button[type=submit]').click();if(i<2)await page.waitForTimeout(40)}
 await page.locator('.bottomNav button').first().waitFor();
}
const label=(p,key)=>p.evaluate(k=>HLang.t(document.documentElement.lang,k),key);
async function clickKey(p,key,root=p){await root.getByText(await label(p,key),{exact:true}).click()}
const dialog=p=>p.locator('dialog.ht-settings[open]');
async function menu(p,key){await clickKey(p,key,p.locator('main'));await dialog(p).waitFor()}
async function close(p){await dialog(p).getByRole('button',{name:await label(p,'close'),exact:true}).click()}
async function configure(p,registry){
 await p.route('https://**/*',r=>r.fulfill({status:200,contentType:'application/json',body: r.request().url().includes('apps-promo')?JSON.stringify({apps:[{name:'PhotoClean',package:'jp.abc.phototidy',storeUrl:'https://play.google.com/store/apps/details?id=jp.abc.phototidy'}]}):r.request().url().includes('affiliate')?JSON.stringify([{id:'test',title:'商品',url:'https://example.org',price:1000}]):'{}'}));
 await p.addInitScript(({registry})=>{
  // Native SDK double: the browser cannot access Android Keystore.
  let saved=sessionStorage.getItem('mock-native-code')||'';
  window.__mock={registry,now:Date.parse('2026-12-22T10:00:00.000Z'),online:true,bill:{plan:'free'},banner:0};
  const m=window.__mock;
  window.Capacitor={getPlatform:()=> 'android',Plugins:{
    HitoikiInvite:{loadCode:async()=>({code:saved}),storeCode:async({code})=>{saved=code;sessionStorage.setItem('mock-native-code',code);return{ok:true}},clearCode:async()=>{saved='';sessionStorage.removeItem('mock-native-code');return{ok:true}},readRegistry:async()=>{if(!m.online)throw Error('offline');return{json:JSON.stringify(m.registry),serverTime:m.now}}},
    HitoikiBilling:{getEntitlement:async()=>m.bill,getProducts:async()=>[{id:'hitoiki_lifetime_500',priceText:'¥500'}]},
    HitoikiAds:{init:async()=>{},canRequestAds:()=>true,showBanner:async()=>{m.banner++},hideBanner:async()=>{},preloadAppOpen:async()=>({ok:false,reason:'unsupported'})}
  }};
 },{registry});
}
test('Chromium: mobile onboarding, tabs, record, reward, setting dialogs, invite errors/activation/restart/stop/expiry/removal',async()=>environment(async(browser,origin)=>{
 const p=await browser.newPage({viewport:{width:390,height:844},locale:'ja-JP'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));await configure(p,doc([row(CODE),row(TIMED,{type:'fixed',expiresAt:'2026-12-22T10:01:00.000Z'})]));
 await p.goto(origin);await setup(p);
 const nav=p.locator('.bottomNav button');
 await clickKey(p,'smoke',p.locator('main'));await clickKey(p,'undo',p.locator('main'));
 await nav.nth(1).click();await p.locator('[data-page=rewards]').waitFor();
 await nav.nth(2).click();
 for(const key of ['language','currency','recordSettings','best','notifications','background','plan','accountData','helpInfo','recommendedApps']){
  await menu(p,key);assert.ok(await dialog(p).locator('button').count()>0,key);await close(p);
 }
 await menu(p,'inviteCode');
 const d=dialog(p),input=d.locator('input[type=password]'),submit=d.locator('button[type=submit]');
 await input.fill('WRONG');await submit.click();await d.getByText('無効なコードです。',{exact:true}).waitFor();
 await input.fill(CODE.toLowerCase());await submit.click();await d.getByText('一生広告なし（招待）',{exact:true}).first().waitFor();
 assert.equal(await p.locator('.adBanner').isVisible(),false);
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('hitoiki.entitlement')).plan),'free');
 await close(p);await nav.nth(1).click();assert.equal(await p.locator('.offerGrid').count(),0);
 // New WebView session: secure store double retains code; online registry is required.
 await p.reload();await p.locator('.bottomNav button').nth(2).click();await menu(p,'inviteCode');await dialog(p).getByText('一生広告なし（招待）',{exact:true}).waitFor();
 await p.evaluate(()=>window.__mock.registry.codes[0].enabled=false);
 await dialog(p).getByRole('button',{name:'再確認'}).click();await dialog(p).getByText('停止されたコードです。',{exact:true}).waitFor();
 await dialog(p).locator('input[type=password]').fill(TIMED);await dialog(p).locator('button[type=submit]').click();
 await dialog(p).getByText(/期限付き広告なし/).first().waitFor();
 await p.evaluate(()=>window.__mock.now+=61000);
 await dialog(p).getByRole('button',{name:'再確認'}).click();await dialog(p).getByText('有効期限が切れました。',{exact:true}).waitFor();
 await dialog(p).getByRole('button',{name:'招待コードを解除'}).click();await dialog(p).getByText('招待コード未適用',{exact:true}).waitFor();
 await close(p);assert.equal(await p.locator('body').evaluate(el=>el.scrollWidth<=window.innerWidth+1),true);
 assert.deepEqual(errors,[]);await p.close();
}));
test('Chromium: admin imports, lifetime/days/months/date issue, scope, stop/reactivate, export contains hashes only',async()=>environment(async(browser,origin)=>{
 const p=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});const errors=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 await p.goto(origin+'/invite-admin/index.html');await p.locator('#file').setInputFiles({name:'invite-codes.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc([])))});
 await p.locator('#fields').waitFor();await p.waitForFunction(()=>!document.querySelector('#fields').disabled);
 await p.locator('#apps').fill('jp.abc.hitoiki, jp.abc.phototidy');
 const codes=[];
 for(const type of ['lifetime','days','months','date']){
  await p.locator('#type').selectOption(type);
  if(type==='days'||type==='months')await p.locator('#amount').fill('3');
  if(type==='date')await p.locator('#end').fill('2099-12-31');
  await p.locator('button[type=submit]').click();
  await p.locator('#newCode').waitFor({state:'visible'});
  await p.waitForFunction(n=>document.querySelectorAll('#rows tr').length===n,codes.length+1);
  codes.push(await p.locator('#plain').textContent());
  await p.locator('#hide').click();
 }
 await p.locator('#rows tr').first().getByRole('button',{name:'停止',exact:true}).click();assert.match(await p.locator('#rows tr').first().textContent(),/停止中/);
 await p.locator('#rows tr').first().getByRole('button',{name:'再有効化'}).click();
 await p.locator('#rows tr').first().getByRole('button',{name:'停止',exact:true}).click();
 const [dl]=await Promise.all([p.waitForEvent('download'),p.locator('#save').click()]);
 const raw=fs.readFileSync(await dl.path(),'utf8'),out=JSON.parse(raw);
 assert.equal(out.codes.length,4);assert.equal(out.codes[0].enabled,false);assert.equal(out.codes[0].expiresAt,null);
 for(let i=0;i<4;i++){assert.equal(out.codes[i].hash,digest(codes[i]));assert.ok(!raw.includes(codes[i]));assert.equal(out.codes[i].apps.length,2)}
 assert.equal(out.codes[3].expiresAt,'2099-12-31T15:00:00.000Z');assert.deepEqual(errors,[]);await p.close();
}));
test('Chromium: tablet controls, best match, record settings, goal, trophies/share, notifications, help and backup/restore',async()=>environment(async(browser,origin)=>{
 const p=await browser.newPage({viewport:{width:800,height:1000},locale:'ja-JP',acceptDownloads:true}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));await configure(p,doc([row(CODE)]));await p.goto(origin);await setup(p);
 const nav=p.locator('.bottomNav button'),sheet=p.locator('#sheet');
 // Home section / footer ordering, trophy and share dialogs.
 assert.equal(await p.evaluate(()=>{const a=document.querySelector('.homeActions').getBoundingClientRect(),n=document.querySelector('.bottomNav').getBoundingClientRect(),b=document.querySelector('.adBanner').getBoundingClientRect();return a.bottom<=n.top+2&&(!b.height||n.bottom<=b.top+2)}),true);
 await p.locator('.homeActions button').nth(2).click();await sheet.locator('.trophyList').waitFor();await p.locator('#dismiss').click();
 await p.locator('#share').click();await sheet.locator('textarea').waitFor();
 const first=await sheet.locator('textarea').inputValue();await clickKey(p,'anotherText',sheet);assert.notEqual(await sheet.locator('textarea').inputValue(),first);
 await sheet.locator('select').selectOption('text');await sheet.locator('select').selectOption('image');await p.locator('#dismiss').click();
 await nav.nth(1).click();await p.locator('.goalCard').waitFor();
 await p.getByText('✎ '+await label(p,'editGoal'),{exact:true}).click();await sheet.locator('input[type=text]').fill('旅行');
 await sheet.locator('input[type=number]').fill('12345');await sheet.locator('input[type=file]').setInputFiles({name:'bad.pdf',mimeType:'application/pdf',buffer:Buffer.from('bad')});await sheet.getByText(/15 MB/).waitFor();
 await sheet.locator('button[type=submit]').click();await sheet.waitFor({state:'hidden'});assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('hitoiki.records.2')).goal.name),'旅行');
 await nav.nth(2).click();await menu(p,'best');const best=dialog(p);
 await best.locator('input[type=number]').nth(0).fill('3');await best.locator('input[type=number]').nth(1).fill('2');await best.locator('input[type=number]').nth(2).fill('1');await best.locator('button[type=submit]').click();await best.waitFor({state:'hidden'});
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('hitoiki.records.2')).bestOverride),3*86400+2*3600+60);
 await menu(p,'best');await clickKey(p,'bestMatchCurrent',dialog(p));await dialog(p).waitFor({state:'hidden'});
 await menu(p,'best');await clickKey(p,'bestRecalc',dialog(p));await dialog(p).waitFor({state:'hidden'});
 await menu(p,'recordSettings');let d=dialog(p);await d.locator('input[type=number]').nth(0).fill('15');await d.locator('input[type=number]').nth(1).fill('620');await d.locator('input[type=number]').nth(2).fill('20');await d.locator('select').selectOption('arial');await d.locator('button[type=submit]').click();await d.waitFor({state:'hidden'});
 await menu(p,'notifications');for(const s of await dialog(p).locator('input[type=checkbox]').all())await s.uncheck();await clickKey(p,'save',dialog(p));await dialog(p).waitFor({state:'hidden'});
 await menu(p,'language');await dialog(p).locator('select').selectOption('en');await clickKey(p,'save',dialog(p));await dialog(p).waitFor({state:'hidden'});
 await menu(p,'currency');await dialog(p).locator('select').selectOption('USD');await dialog(p).locator('input[type=number]').nth(0).fill('5');await dialog(p).locator('input[type=number]').nth(1).fill('100');await clickKey(p,'save',dialog(p));await dialog(p).waitFor({state:'hidden'});
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('hitoiki.records.2')).currency),'USD');
 for(const key of ['announcements','guide','terms','privacy','contact']){await menu(p,'helpInfo');await clickKey(p,key,dialog(p));await dialog(p).waitFor();await close(p)}
 await menu(p,'accountData');const [dl]=await Promise.all([p.waitForEvent('download'),clickKey(p,'backup',dialog(p))]);const bytes=fs.readFileSync(await dl.path());assert.equal(JSON.parse(bytes).format,'hitoiki-local-2');
 await clickKey(p,'restore',dialog(p));await dialog(p).locator('input[type=file]').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:bytes});await clickKey(p,'confirm',dialog(p));await dialog(p).waitFor({state:'hidden'});
 await menu(p,'accountData');await clickKey(p,'undoRestore',dialog(p));await clickKey(p,'confirm',dialog(p));await dialog(p).waitFor({state:'hidden'});
 assert.deepEqual(errors,[]);await p.close();
}));
test('Chromium: automatic short expiry updates an open invitation dialog and blocks stale premium settings',async()=>environment(async(browser,origin)=>{
 const p=await browser.newPage({viewport:{width:390,height:844},locale:'ja-JP'});await configure(p,doc([row(TIMED,{type:'fixed',expiresAt:'2026-12-22T10:00:02.000Z'})]));
 await p.goto(origin);await setup(p);await p.locator('.bottomNav button').nth(2).click();await menu(p,'inviteCode');
 await dialog(p).locator('input[type=password]').fill(TIMED);await dialog(p).locator('button[type=submit]').click();await dialog(p).getByText(/期限付き広告なし/).first().waitFor();
 await p.evaluate(()=>{window.__mock.now+=3000});await dialog(p).getByText('有効期限が切れました。',{exact:true}).waitFor({timeout:6500});
 await close(p);await menu(p,'background');assert.equal(await dialog(p).locator('select').first().isDisabled(),true);await close(p);await p.close();
}));

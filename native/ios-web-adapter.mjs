import fs from 'node:fs';
const p='web/app.js';let s=fs.readFileSync(p,'utf8');
function replace(old,next){if(!s.includes(old))throw Error('missing adapter anchor: '+old.slice(0,80));s=s.replace(old,next)}
replace('  return cap().HitoikiBilling||null;',`  const ios=cap().HitoikiIOSBilling;
  if(ios)return {init:()=>ios.initializeBilling(),getEntitlement:()=>ios.getEntitlement(),getProducts:async()=> (await ios.getProducts()).products,purchase:(productId,requestId)=>ios.purchase({productId,requestId}),restore:requestId=>ios.restore({requestId})};
  return cap().HitoikiBilling||null;`);
replace('     const native=cap().HitoikiAppOpen;\n     if(native&&typeof native.preloadAppOpenWithRequest',`     if(platform==='ios'&&cap().HitoikiIOSOpen){try{await cap().HitoikiIOSOpen.preload({adId:ids.appOpen});return {ok:true,reason:''}}catch(e){return {ok:false,reason:'load-error',message:String(e?.message||'')}}}
     const native=cap().HitoikiAppOpen;
     if(native&&typeof native.preloadAppOpenWithRequest`);
replace('     const native=cap().HitoikiAppOpen;\n     if(native&&typeof native.showAppOpenWithRequest',`     if(platform==='ios'&&cap().HitoikiIOSOpen){if(beforeShow&&!beforeShow())return false;try{if(!(await cap().HitoikiIOSOpen.isLoaded()).value)return false;if(beforeShow&&!beforeShow())return false;await cap().HitoikiIOSOpen.presentAd({deadlineMs});return true}catch{return false}}
     const native=cap().HitoikiAppOpen;
     if(native&&typeof native.showAppOpenWithRequest`);
fs.writeFileSync(p,s);

const fields={appId:'ADMOB_IOS_APP_ID',banner:'ADMOB_IOS_BANNER_ID',interstitial:'ADMOB_IOS_INTERSTITIAL_ID',interstitialVideo:'ADMOB_IOS_VIDEO_INTERSTITIAL_ID',appOpen:'ADMOB_IOS_APP_OPEN_ID'};
const values=Object.fromEntries(Object.entries(fields).map(([field,env])=>[field,process.env[env]||'']));
if(Object.values(values).some(Boolean)){
  for(const [field,value] of Object.entries(values)){
    if(!(field==='appId'?/^ca-app-pub-\d+~\d+$/:/^ca-app-pub-\d+\/\d+$/).test(value)||value.startsWith('ca-app-pub-3940256099942544'))throw Error('Missing / invalid production iOS AdMob '+field);
  }
  fs.appendFileSync('web/store-config.js','\nObject.assign(globalThis.HitoikiStoreConfig.admob.ios,'+JSON.stringify(values)+');globalThis.HitoikiStoreConfig.admobProduction=true;\n');
}

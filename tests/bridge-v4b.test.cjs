const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function loadBridge(native){
 const window={};
 const runtime=vm.createContext({window,console,setTimeout,clearTimeout,Promise,JSON,Error,String,Date});
 window.HitoikiAndroid=native;
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/android-bridge.js'),'utf8'),runtime);
 return {window,runtime};
}
const baseNative={
 share:()=>'{}',saveImage:()=>'{}',
 prefsGet:()=>null,prefsSet(){},prefsRemove(){},
 notifyPermissionStatus:()=>'granted',requestNotifyPermission:()=>'granted',notify(){},
 writeCacheFile:()=>'{"uri":"x"}',shareFiles(){}
};

test('bridge purchase: stale result with another requestId is ignored',async()=>{
 const native={...baseNative,
  billingEntitlement:()=>'{"plan":"free"}',
  billingProducts:()=>'[]',
  billingPurchaseWithRequest(productId,requestId){
   // Simulate a late callback from an earlier purchase arriving first.
   setTimeout(()=>{
    globalThis.__cb && globalThis.__cb();
   },0);
   this._rid=requestId;
  }
 };
 const {window}=loadBridge(native);
 const billing=window.Capacitor.Plugins.HitoikiBilling;
 const pending=billing.purchase('hitoiki_lifetime_500',42);
 // Stale result for request 7 must not settle request 42.
 window.__hitoikiPurchase.resolve('{"plan":"lifetime","requestId":7}',7);
 let settled=false;
 pending.then(()=>{settled=true},()=>{settled=true});
 await new Promise(r=>setTimeout(r,20));
 assert.equal(settled,false,'stale result ignored');
 window.__hitoikiPurchase.resolve('{"plan":"lifetime","requestId":42}',42);
 const result=await pending;
 assert.equal(result.plan,'lifetime','matching result settles the purchase');
});

test('bridge restore: missing native restore is an explicit failure',async()=>{
 const native={...baseNative,billingEntitlement:()=>'{"plan":"free"}',billingProducts:()=>'[]',billingPurchase(){}};
 const {window}=loadBridge(native);
 await assert.rejects(window.Capacitor.Plugins.HitoikiBilling.restore(),/restore-unavailable/);
});

test('bridge billing: malformed JSON is a failure, not a free plan',async()=>{
 const native={...baseNative,billingEntitlement:()=>'not-json',billingProducts:()=>'[]',billingPurchase(){},billingRestore:()=>'{"error":"store-down"}'};
 const {window}=loadBridge(native);
 await assert.rejects(window.Capacitor.Plugins.HitoikiBilling.getEntitlement(),/invalid-response/);
 await assert.rejects(window.Capacitor.Plugins.HitoikiBilling.restore(),/store-down/);
});

test('bridge ads: consent requires the native canRequestAds state',async()=>{
 const noConsent={...baseNative,adsInit(){},adsShowBanner(){},adsHideBanner(){},adsShowInterstitial(){},adsShowPrivacyOptions(){},adsPrivacyRequired:()=>'false'};
 const a=loadBridge(noConsent);
 assert.equal(a.window.Capacitor.Plugins.HitoikiAds.canRequestAds(),false,'init alone is not consent');
 const consent={...noConsent,adsCanRequestAds:()=>'true'};
 const b=loadBridge(consent);
 assert.equal(b.window.Capacitor.Plugins.HitoikiAds.canRequestAds(),true);
});

test('bridge notifications: future schedule without notifyAt fails loudly',async()=>{
 const {window}=loadBridge({...baseNative});
 const ln=window.Capacitor.Plugins.LocalNotifications;
 await assert.rejects(
  ln.schedule({notifications:[{id:1001,title:'t',body:'b',schedule:{at:new Date(Date.now()+3600000)}}]}),
  /notifyAt unavailable/);
 const withAt=loadBridge({...baseNative,notifyAt:()=>'true'});
 const ok=await withAt.window.Capacitor.Plugins.LocalNotifications.schedule({notifications:[{id:1001,title:'t',body:'b',schedule:{at:new Date(Date.now()+3600000)}}]});
 assert.equal(JSON.stringify(ok.notifications),'[{"id":1001}]','scheduled ids are reported back');
});

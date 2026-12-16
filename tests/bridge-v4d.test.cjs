const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function loadBridge(native){
 const window={};
 const runtime=vm.createContext({window,console,setTimeout,clearTimeout,Promise,JSON,Error,String,Date,Math});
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

test('bridge purchase: request ID is mandatory',async()=>{
 let called=false;
 const native={...baseNative,
  billingEntitlement:()=>'{"plan":"free"}',
  billingProducts:()=>'[]',
  billingPurchaseWithRequest(){called=true},
  billingPurchase(){called=true}
 };
 const {window}=loadBridge(native);
 const billing=window.Capacitor.Plugins.HitoikiBilling;
 await assert.rejects(billing.purchase('hitoiki_lifetime_500'),/missing-request-id/);
 await assert.rejects(billing.purchase('hitoiki_lifetime_500',''),/missing-request-id/);
 assert.equal(called,false,'native purchase is never started without a request ID');
});

test('bridge purchase: results without a request ID are not processed',async()=>{
 const native={...baseNative,
  billingEntitlement:()=>'{"plan":"free"}',
  billingProducts:()=>'[]',
  billingPurchaseWithRequest(){}
 };
 const {window}=loadBridge(native);
 const billing=window.Capacitor.Plugins.HitoikiBilling;
 const pending=billing.purchase('hitoiki_lifetime_500',42);
 let settled=false;
 pending.then(()=>{settled=true},()=>{settled=true});
 // No request ID argument and none inside the payload: ignored.
 window.__hitoikiPurchase.resolve('{"plan":"lifetime"}');
 window.__hitoikiPurchase.reject(new Error('boom'));
 await new Promise(r=>setTimeout(r,20));
 assert.equal(settled,false,'ID-less results never settle the purchase');
 window.__hitoikiPurchase.resolve('{"plan":"lifetime"}',42);
 const result=await pending;
 assert.equal(result.plan,'lifetime');
});

test('bridge purchase: mismatched results are recorded by request ID for late judging',async()=>{
 const native={...baseNative,
  billingEntitlement:()=>'{"plan":"free"}',
  billingProducts:()=>'[]',
  billingPurchaseWithRequest(){}
 };
 const {window}=loadBridge(native);
 const billing=window.Capacitor.Plugins.HitoikiBilling;
 const pending=billing.purchase('hitoiki_support_100',5);
 window.__hitoikiPurchase.resolve('{"productId":"hitoiki_support_100","transactionId":"tx9","state":"completed","requestId":9}',9);
 assert.equal(window.__hitoikiPurchaseResults['9'].transactionId,'tx9','late result kept under its own request ID');
 window.__hitoikiPurchase.resolve('{"productId":"hitoiki_support_100","transactionId":"tx5","state":"completed"}',5);
 const result=await pending;
 assert.equal(result.transactionId,'tx5');
});

test('bridge ads: callbacks must carry the ad request ID',async()=>{
 let capturedRid=null;
 const native={...baseNative,
  adsInit(){},adsCanRequestAds:()=>'true',adsShowBanner(){},adsHideBanner(){},
  adsShowInterstitialWithRequest(kind,rid){capturedRid=rid},
  adsShowInterstitial(){},
  adsShowPrivacyOptions(){},adsPrivacyRequired:()=>'false'
 };
 const {window}=loadBridge(native);
 const ads=window.Capacitor.Plugins.HitoikiAds;
 const pending=ads.showInterstitial('video');
 assert.ok(capturedRid,'native received the ad request ID');
 let settled=false;
 pending.then(()=>{settled=true});
 window.__hitoikiAd(true);
 window.__hitoikiAd(true,'someone-else');
 await new Promise(r=>setTimeout(r,20));
 assert.equal(settled,false,'ID-less or mismatched ad callbacks are ignored');
 window.__hitoikiAd(true,capturedRid);
 assert.equal(await pending,true);
});

test('bridge notifications: unconfirmed cancel rejects, delivered list is exposed',async()=>{
 const failing=loadBridge({...baseNative,notifyCancel:()=>'false'});
 await assert.rejects(
  failing.window.Capacitor.Plugins.LocalNotifications.cancel({notifications:[{id:1001}]}),
  /notify cancel failed/);
 const ok=loadBridge({...baseNative,notifyCancel:()=>'true',notifySent:()=>'[{"id":1001,"at":123}]'});
 await ok.window.Capacitor.Plugins.LocalNotifications.cancel({notifications:[{id:1001}]});
 const delivered=await ok.window.Capacitor.Plugins.LocalNotifications.getDeliveredNotifications();
 assert.equal(JSON.stringify(delivered.notifications),'[{"id":1001,"at":123}]');
});

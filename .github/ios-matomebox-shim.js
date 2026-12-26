// iOS bridge for MatomeBox: implements window.Native with on-device storage.
(function(){
 if(window.Native) return;
 var K={s:'mb_state_v1',u:'mb_ui_v1',m:'mb_meta_v1'};
 function load(k,d){try{var v=localStorage.getItem(k);return v?JSON.parse(v):d;}catch(e){return d;}}
 function store(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}
 var state=load(K.s,{folders:[],links:[]}); if(!Array.isArray(state.folders))state.folders=[]; if(!Array.isArray(state.links))state.links=[];
 var ui=load(K.u,{}), meta=load(K.m,{automatic:true});
 function saveState(){store(K.s,state);}
 function ok(x){return Object.assign({ok:true},x||{});}
 function catalog(){try{var x=new XMLHttpRequest();x.open('GET','sources.json',false);x.send();return JSON.parse(x.responseText);}catch(e){return[];}}
 function promo(){var apps=[];try{var x=new XMLHttpRequest();x.open('GET','apps-promo.json',false);x.send();apps=(JSON.parse(x.responseText).apps||[]).filter(function(a){return a.package!=='jp.abc.matomebox';});}catch(e){}
   // refresh from server in background for next launch
   try{fetch('https://apps-abc.com/apps-promo.json').then(function(r){return r.json();}).then(function(d){store('mb_promo',d);}).catch(function(){});}catch(e){}
   var cached=load('mb_promo',null); if(cached&&Array.isArray(cached.apps))apps=cached.apps.filter(function(a){return a.package!=='jp.abc.matomebox';});
   try{fetch('https://apps-abc.com/matomesave-affiliate.json').then(function(r){return r.json();}).then(function(d){store('mb_aff',d);}).catch(function(){});}catch(e){}
   var aff=load('mb_aff',{}); var rows=Array.isArray(aff)?aff:(aff.items||aff.affiliate||[]);
   apps=apps.map(function(a){return Object.assign({},a,{url:a.url||a.storeUrl||'',image:a.image||a.iconUrl||''});});return {ok:true,apps:apps,recommended:apps,affiliate:rows};}
 function invite(){return load('mb_invite',{ok:true,adFree:false});}
 var methods={
  bootstrap:function(){return ok({folders:state.folders,links:state.links,ui:ui,invite:invite(),nativeAds:false});},
  state:function(){return ok({folders:state.folders,links:state.links});},
  appCatalog:function(){return ok({catalog:catalog()});},
  persist:function(d){ui=d||{};store(K.u,ui);return ok();},
  save:function(d){var dup=state.links.find(function(r){return !r.deleted&&r.url===d.url&&r.id!==d.id;});if(dup&&!d.id)return{ok:false,duplicate:dup.id};
    if(d.id){var i=state.links.findIndex(function(r){return r.id===d.id;});if(i>=0)state.links[i]=Object.assign({},state.links[i],d);}else{state.links.unshift(Object.assign({},d,{id:'l'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),created:Date.now(),deleted:false}));}
    saveState();return ok();},
  addFolder:function(d){var id='f'+Date.now().toString(36);state.folders.push({id:id,name:String(d.name||'').trim()});saveState();return ok({id:id});},
  renameFolder:function(d){var f=state.folders.find(function(x){return x.id===d.id;});if(f)f.name=String(d.name||'').trim();saveState();return ok();},
  deleteFolder:function(d){state.folders=state.folders.filter(function(x){return x.id!==d.id;});state.links.forEach(function(r){if(r.folder===d.id)r.folder='';});saveState();return ok();},
  trash:function(d){state.links.forEach(function(r){if(r.id===d.id)r.deleted=true;});saveState();return ok();},
  trashMany:function(d){var ids=d.ids||[];state.links.forEach(function(r){if(ids.includes(r.id))r.deleted=true;});saveState();return ok();},
  restore:function(d){state.links.forEach(function(r){if(r.id===d.id)r.deleted=false;});saveState();return ok();},
  emptyTrash:function(){state.links=state.links.filter(function(r){return !r.deleted;});saveState();return ok();},
  open:function(d){if(d.url)window.open(d.url,'_blank');return ok();},
  share:function(d){if(navigator.share)navigator.share({url:d.url}).catch(function(){});else if(navigator.clipboard)navigator.clipboard.writeText(d.url||'');return ok();},
  appShare:function(){var t='いろんなアプリの「あとで見たい」を、共有ボタンから「まとめ箱」に保存。SNSも通販も、まとめて整理できます。無料です';if(navigator.share)navigator.share({text:t}).catch(function(){});return ok();},
  copy:function(d){if(navigator.clipboard)navigator.clipboard.writeText(d.text||d.url||'');return ok();},
  clipboard:function(){return ok({url:window.__mbClipboardUrl||'',title:''});},
  extract:function(d){var m=String(d.text||'').match(/https?:\/\/[^\s]+/);return ok({url:m?m[0]:''});},
  preview:function(d){
    var url=d.url,req=d.request,doneFlag=false;
    function done(r){if(doneFlag)return;doneFlag=true;try{window.NativeEvents({type:'preview',data:Object.assign({request:req,url:url},r)});}catch(e){}}
    function dec(x){var e=document.createElement('textarea');e.innerHTML=x||'';return e.value.trim();}
    function parse(html,finalUrl){
      function meta(prop){var m=html.match(new RegExp('<meta[^>]+(?:property|name)=["\']'+prop+'["\'][^>]*content=["\']([^"\']*)["\']','i'))||html.match(new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']'+prop+'["\']','i'));return m?m[1]:'';}
      var title=dec(meta('og:title')||meta('twitter:title')||((html.match(/<title[^>]*>([^<]*)<\/title>/i)||[])[1]||''));
      var image=dec(meta('og:image')||meta('twitter:image')||'');
      var desc=dec(meta('og:description')||meta('description')||'');
      if(image&&!/^https?:/.test(image)){try{image=new URL(image,finalUrl||url).href;}catch(e){}}
      if(title||image){done({ok:true,title:title,image:image,description:desc,resolved:finalUrl||url});return true;}
      return false;
    }
    function microlink(){
      fetch('https://api.microlink.io/?url='+encodeURIComponent(url)).then(function(r){return r.json();}).then(function(j){
        var m=(j&&j.data)||{};var img=(m.image&&m.image.url)||'';
        if(m.title||img)done({ok:true,title:m.title||'',image:img,description:m.description||'',resolved:m.url||url});
        else done({ok:false});
      }).catch(function(){done({ok:false});});
    }
    function viaFetch(){
      fetch(url,{headers:{'Accept':'text/html'}}).then(function(r){return r.text().then(function(h){if(!parse(h,r.url))microlink();});}).catch(microlink);
    }
    if(/youtube\.com|youtu\.be/.test(url)){
      fetch('https://noembed.com/embed?url='+encodeURIComponent(url)).then(function(r){return r.json();}).then(function(j){
        var vid=(url.match(/[?&]v=([\w-]{6,})/)||url.match(/youtu\.be\/([\w-]{6,})/)||[])[1]||'';var thumb=j.thumbnail_url||(vid?'https://i.ytimg.com/vi/'+vid+'/hqdefault.jpg':'');if(j.title||thumb)done({ok:true,title:j.title||'',image:thumb,description:'',resolved:url});else microlink();
      }).catch(function(){var vid=(url.match(/[?&]v=([\w-]{6,})/)||url.match(/youtu\.be\/([\w-]{6,})/)||[])[1]||'';if(vid)done({ok:true,title:'',image:'https://i.ytimg.com/vi/'+vid+'/hqdefault.jpg',description:'',resolved:url});else microlink();});
      return ok();
    }
    var http=window.Capacitor&&window.Capacitor.Plugins&&window.Capacitor.Plugins.CapacitorHttp;
    if(http&&(http.get||http.request)){
      var call=http.get?http.get({url:url,headers:{'User-Agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15','Accept':'text/html'}})
                       :http.request({method:'GET',url:url,headers:{'Accept':'text/html'}});
      Promise.resolve(call).then(function(r){
        var data=(r&&r.data!=null)?(typeof r.data==='string'?r.data:JSON.stringify(r.data)):'';
        if(!data||!parse(data,(r&&r.url)||url))viaFetch();
      }).catch(viaFetch);
    } else viaFetch();
    setTimeout(function(){if(!doneFlag)microlink();},12000);
    return ok();
  },
  refreshMetadata:function(){return ok();},
  photo:function(){return{ok:false};},
  capturePick:function(){return{ok:false};},captureDiscard:function(){return ok();},
  metadataSettings:function(){return ok({automatic:meta.automatic!==false,externalX:!!meta.externalX});},
  setAutoMetadata:function(d){meta.automatic=!!d.enabled;store(K.m,meta);return ok();},
  setExternalX:function(d){meta.externalX=!!d.enabled;store(K.m,meta);return ok();},
  billingState:function(){return ok({owned:false,monthlyActive:false,available:false});},
  billingRefresh:function(){return ok();},billingRestore:function(){return{ok:false,error:'購入は準備中です'};},
  billingBuy:function(){return{ok:false,error:'購入は準備中です'};},billingMonthlyBuy:function(){return{ok:false,error:'購入は準備中です'};},
  billingManage:function(){return ok();},
  supportState:function(){return ok({available:false,items:[]});},supportBuy:function(){return{ok:false,error:'支援の受付は準備中です'};},
  inviteState:function(){return invite();},inviteRefresh:function(){return ok();},
  inviteApply:function(){return{ok:false,error:'招待コードを確認できませんでした'};},
  inviteClear:function(){store('mb_invite',{ok:true,adFree:false});return ok();},
  promoState:function(){return promo();},promoRefresh:function(){promo();return ok();},
  feedback:function(){window.location.href='mailto:hitoiki@muse.ai?subject='+encodeURIComponent('まとめ箱 ご意見・ご要望');return ok();},
  feedbackCopy:function(){return ok();},
  adPrivacy:function(){return ok();},ackShare:function(){return ok();},background:function(){return ok();}
 };
 var lastClip='';
 function readClip(){
   if(!navigator.clipboard||!navigator.clipboard.readText)return;
   navigator.clipboard.readText().then(function(t){
     var m=String(t||'').match(/https?:\/\/[^\s]+/); if(!m)return;
     var url=m[0]; window.__mbClipboardUrl=url;
     if(url===lastClip)return; lastClip=url;
     var input=document.getElementById('url'), editor=document.getElementById('editor');
     if(input&&editor&&!editor.classList.contains('hidden')&&!input.value){
       input.value=url; input.dispatchEvent(new Event('input',{bubbles:true}));
     }
   }).catch(function(){});
 }
 document.addEventListener('visibilitychange',function(){if(!document.hidden)readClip();});
 window.addEventListener('focus',readClip);
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',readClip);else readClip();
 window.Native={call:function(method,json){var d={};try{d=JSON.parse(json||'{}');}catch(e){}
   var fn=methods[method]; var r=fn?fn(d):{ok:false,error:'未対応の操作です'};
   return JSON.stringify(r);}};
})();

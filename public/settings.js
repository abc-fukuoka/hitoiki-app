(() => {
  'use strict';
  const languages = ['ja','en','ko','zh-CN','zh-TW','th','vi','id','es','fr','de','pt'];
  const names = ['日本語','English','한국어','简体中文','繁體中文','ไทย','Tiếng Việt','Bahasa Indonesia','Español','Français','Deutsch','Português'];
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function field(title,input) {
    const label = el('label','field',title);
    label.append(input); return label;
  }
  function option(value,title,selected) {
    const out = el('option','',title); out.value = value; out.selected = !!selected; return out;
  }
  function localTime(ms) {
    const value = new Date(ms);
    return new Date(value.getTime()-value.getTimezoneOffset()*60000).toISOString().slice(0,16);
  }
  function control(text,fn,cls = '') {
    const button = el('button',cls,text);
    button.type = 'button';
    button.onclick = async () => {
      if (button.disabled) return;
      button.disabled = true;
      try { await fn(); } finally {button.disabled = false;}
    };
    return button;
  }
  function quitInputs(form,t,startAt,rate){
    const start=el('input');start.type='datetime-local';start.required=true;start.max=localTime(Date.now());start.value=localTime(startAt);
    form.append(field(t('startDate'),start));
    const values={};
    for(const [key,prop,min,max,step] of [['daily','daily',0.01,1000,'any'],['packPrice','price',0.000001,100000000,'any'],['packCount','pack',1,1000,'1']]){
      const input=el('input');input.type='number';input.required=true;
      input.min=String(min);input.max=String(max);input.step=step;input.value=rate[prop];
      values[prop]=input;form.append(field(t(key),input));
    }
    return {start,readRate:()=>Object.fromEntries(Object.entries(values).map(([key,input])=>[key,input.valueAsNumber]))};
  }
  function supportedCurrencies(){
    try{return Intl.supportedValuesOf('currency')}catch{return ['JPY','USD','EUR','GBP','KRW','CNY','TWD','THB','VND','IDR','BRL','CAD','AUD','NZD','MXN','SGD','MYR']}
  }
  function currencyFromLocale(preferences){
    const codes={JP:'JPY',US:'USD',GB:'GBP',KR:'KRW',CN:'CNY',TW:'TWD',HK:'HKD',TH:'THB',VN:'VND',ID:'IDR',BR:'BRL',CA:'CAD',AU:'AUD',NZ:'NZD',MX:'MXN',SG:'SGD',MY:'MYR',CH:'CHF',IN:'INR',AR:'ARS',CL:'CLP',CO:'COP',PE:'PEN',ES:'EUR',FR:'EUR',DE:'EUR',PT:'EUR',IT:'EUR',IE:'EUR',AT:'EUR',BE:'EUR',NL:'EUR'};
    for(const value of preferences||[]){
      try{const code=codes[new Intl.Locale(value).maximize().region];if(code)return code}catch{}
    }
    return 'JPY';
  }
  function onboard(host,{s,languagePreferences,complete}){
    const draft={lang:s.lang,currency:currencyFromLocale(languagePreferences),start:s.start,rate:s.rates.at(-1)};
    let step=0;
    function show(){
      const t=key=>HLang.t(draft.lang,key);
      document.documentElement.lang=draft.lang;
      host.dataset.page='setup';
      const form=el('form','card stack initialSetup');
      form.append(el('h2','',t(['language','currency','recordSettings'][step])));
      const status=el('p','settingsStatus');status.setAttribute('role','status');
      const select=el('select');
      if(step===0){
        languages.forEach((lang,i)=>select.append(option(lang,names[i],lang===draft.lang)));
        select.onchange=()=>{draft.lang=select.value;show()};
        form.append(field(t('language'),select));
      }else if(step===1){
        for(const code of supportedCurrencies())select.append(option(code,code,code===draft.currency));
        form.append(field(t('currency'),select));
      }
      const quit=step===2?quitInputs(form,t,draft.start,draft.rate):null;
      const submit=el('button','primary',t(step===2?'save':'setupNext'));submit.type='submit';
      const actions=el('div','actions');
      if(step>0)actions.append(control(t('setupBack'),()=>{step--;show()},'soft'));
      actions.append(submit);form.append(actions,status);host.replaceChildren(form);
      form.onsubmit=async event=>{
        event.preventDefault();
        if(!form.reportValidity()||submit.disabled)return;
        if(step===0)draft.lang=select.value;
        if(step===1)draft.currency=select.value;
        if(step<2){step++;show();return}
        draft.start=new Date(quit.start.value).getTime();draft.rate=quit.readRate();
        submit.disabled=true;
        try{await complete(draft)}catch{status.textContent=t('invalidInput');submit.disabled=false}
      };
    }
    show();
  }
  function render(host,ctx) {
    const {t,s} = ctx;
    function errorText(error,action) {
      const msg = String(error?.message || '');
      if (/wait|429|limit reached/i.test(msg)) return t('requestLimited');
      if (/quota|storage|space/i.test(msg)) return t('storageFull');
      if (action==='restore') return t('invalidBackup');
      if (action==='recordSettings' || /invalid|range|format|date|value|number|start/i.test(msg)) return t('invalidInput');
      return t('networkError');
    }
    const container = el('section','settings');
    host.replaceChildren(container);
    function dialog(key) {
      document.querySelector('dialog.ht-settings')?.close();
      const node = el('dialog','ht-settings');
      const sheet = el('div','sheet');
      const heading = el('header','sheetHead');
      const fields = el('div','stack');
      const message = el('p','settingsStatus'); message.setAttribute('role','status');
      const close = () => node.close();
      const exit = control('×',close,'iconBtn'); exit.setAttribute('aria-label',t('close'));
      heading.append(el('h2','',t(key)),exit); sheet.append(heading,fields,message); node.append(sheet);
      node.addEventListener('close',()=>node.remove(),{once:true}); document.body.append(node); node.showModal();
      function act(label,fn,cls='primary') {
        const b = control(t(label),async () => {
          try { await fn(); } catch(e) {message.textContent = errorText(e,key);}
        },cls); fields.append(b); return b;
      }
      async function save(patch) {
        await ctx.changeSettings(patch); close(); ctx.rerender?.();
      }
      return {fields,node,message,act,close,save};
    }
    function menuRow(key,fn,icon,value='') {
      const row = control('',fn,'menuRow');
      const symbol = el('b','settingSymbol',icon); symbol.setAttribute('aria-hidden','true');
      row.append(symbol,el('span','',t(key)),el('small','',value ? value+' ›' : '›')); return row;
    }
    const group = () => {const g = el('section','menuGroup card');container.append(g);return g;};
    function language() {
      const d = dialog('language');
      const select = el('select');
      languages.forEach((lang,i)=>select.append(option(lang,names[i],lang===ctx.lang)));
      d.fields.append(field(t('language'),select));
      d.act('save',()=>d.save({lang:select.value}));
    }
    function currency() {
      const d = dialog('currency');
      const select = el('select');
      let codes = ['JPY','USD','EUR','GBP','KRW','CNY','TWD','HKD','THB','VND','IDR','BRL','CAD','AUD','NZD','MXN','CHF','SGD','MYR'];
      try { const all = Intl.supportedValuesOf('currency'); if (all.length) codes=all; } catch {}
      if (!codes.includes(s.currency)) codes.push(s.currency);
      let currencyNames;
      try {currencyNames = new Intl.DisplayNames([ctx.lang],{type:'currency'});} catch {}
      codes.forEach(code=>select.append(option(code,[code,currencyNames?.of(code)].filter(Boolean).join(' · '),code===s.currency)));
      d.fields.append(field(t('currency'),select));d.act('save',()=>d.save({currency:select.value}));
    }
    function records() {
      const d = dialog('recordSettings');
      const form = el('form','stack');
      const oldRate=s.rates.at(-1);
      const {start,readRate}=quitInputs(form,t,s.start,oldRate);
      const submit = el('button','primary',t('save'));submit.type='submit';
      const font=el('select');
      font.append(option('normal',t('numberFontDefault'),s.font!=='arial'),option('arial','Arial',s.font==='arial'));
      form.append(field(t('numberFont'),font),submit);d.fields.append(form);
      form.onsubmit = async e => {
        e.preventDefault(); if (submit.disabled || !form.reportValidity()) return;
        const patch = {font:font.value};
        if(start.value !== localTime(s.start)) patch.start = new Date(start.value).getTime();
        const rate=readRate();
        if (Object.keys(rate).some(k=>oldRate[k]!==rate[k])) patch.rate=rate;
        submit.disabled=true;
        try{await d.save(patch);}catch(error){d.message.textContent=errorText(error,'recordSettings');}finally{submit.disabled=false;}
      };
    }
    function alerts() {
      const d = dialog('notifications');const flags = {...s.flags};
      for (const [key,prop] of [['milestoneNotice','milestone'],['bestNotice','best'],['goalNotice','goal']]) {
        const input = el('input');input.type='checkbox';input.checked=flags[prop]!==false;input.setAttribute('role','switch');
        input.onchange=()=>{flags[prop]=input.checked;};
        const label = el('label','menuRow',t(key));input.style.marginInlineStart='auto';label.append(input);d.fields.append(label);
      }
      d.act('save',async () => {
        if (Object.values(flags).some(Boolean)) {
          try { await ctx.requestNotifyPermission?.(); } catch {}
        }
        await d.save({flags});
      });
    }
    function scenery(favoritesOnly=false) {
      const d = dialog(favoritesOnly?'favorites':'background');
      const catalog = Array.isArray(ctx.config?.catalog) ? ctx.config.catalog : [];
      const fav = new Set(s.favorites || []);
      const select = el('select');
      const auto = String(s.pinned || '');
      const byId = new Map(catalog.map(x=>[String(x.id),x]));
      function load(selectId) {
        select.replaceChildren(option('',t('automaticBackground'),!selectId));
        for (const x of catalog) if(!favoritesOnly || fav.has(x.id)) {
          const hour={morning:8,day:13,evening:18,night:23}[x.phase];
          const phase=hour===undefined ? x.phase : new Intl.DateTimeFormat(ctx.lang,{dayPeriod:'long'}).format(new Date(2000,0,1,hour));
          const title = [x.name || x.id,phase].filter(Boolean).join(' · ');
          select.append(option(String(x.id),title,String(x.id)===selectId));
        }
      }
      const preview = el('img');preview.style.cssText='max-height:24dvh;width:100%;object-fit:contain'; preview.alt='';
      const check = el('input');check.type='checkbox';
      function change() {
        const item = byId.get(select.value);
        check.checked = !!item && fav.has(item.id);check.disabled=!item;
        let path = item?.url;
        if (!path && item && typeof ctx.sceneURL==='function') path=ctx.sceneURL(item.id);
        preview.hidden=!path;
        if(path) preview.src=path; else preview.removeAttribute('src');
      }
      check.onchange=()=>{const item=byId.get(select.value);if(item) {if(check.checked)fav.add(item.id);else fav.delete(item.id);}};
      select.onchange=change;load(auto);change();
      const mark=el('label','menuRow',t('favorites'));check.style.marginInlineStart='auto';mark.append(check);
      d.fields.append(field(t('background'),select),preview,mark);
      let customPhoto=s.pinnedPhoto||'';
      const file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';
      const fileField=field(t('ownPhoto'),file);
      if(ctx.paid)d.fields.append(fileField);
      file.onchange=async()=>{
        const f=file.files[0];if(!f)return;
        try{
          if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>15*1024*1024)throw new Error('JPG / PNG / WebP · 15 MB');
          const image=new Image(),url=URL.createObjectURL(f);
          try{image.src=url;await image.decode();const cv=document.createElement('canvas');const k=Math.min(1,1080/Math.max(image.naturalWidth,image.naturalHeight));cv.width=Math.max(1,Math.round(image.naturalWidth*k));cv.height=Math.max(1,Math.round(image.naturalHeight*k));cv.getContext('2d').drawImage(image,0,0,cv.width,cv.height);let q=.85,data;do{data=cv.toDataURL('image/jpeg',q);q-=.12}while(data.length>900000&&q>=.3);customPhoto=data;preview.hidden=false;preview.src=data;select.value='';}finally{URL.revokeObjectURL(url)}
        }catch(e){d.message.textContent=e.message}
      };
      if(!ctx.paid){
        select.disabled=true;
        d.fields.append(el('p','',t('paidBackground')));
        d.act('plan',()=>plan(),'menuRow');
      }
      d.act('save',()=>d.save({pinned:ctx.paid?(customPhoto&&!select.value?'custom':(byId.get(select.value)?.id || '')):'',pinnedPhoto:ctx.paid?customPhoto:'',favorites:[...fav]}));
      if(!favoritesOnly)d.act('favorites',()=>scenery(true),'menuRow');
    }
    function yen(n){
      return ctx.lang==='ja'?new Intl.NumberFormat('ja-JP').format(n)+'円'
        : new Intl.NumberFormat(ctx.lang,{style:'currency',currency:'JPY'}).format(n);
    }
    function data() {
      const d = dialog('accountData');
      d.act('backup',async ()=>{await ctx.backup();},'menuRow');
      d.act('restore',()=>{
        const r=dialog('restore');const input=el('input');input.type='file';input.accept='.json,application/json';
        r.fields.append(el('p','',t('restoreConfirm')),field(t('restore'),input));
        r.act('confirm',async()=>{if(!input.files.length){input.focus();return;}await ctx.restore(input.files[0]);r.close();ctx.rerender?.();});
      },'menuRow');
      d.act('deleteData',()=>{
        const r=dialog('deleteData');r.fields.append(el('p','',t('deleteDataConfirm')));
        r.act('delete',async()=>{await ctx.reset();r.close();ctx.rerender?.();});
      },'menuRow');
    }
    function contact(){
      const d=dialog('contact');const kind=el('select'),text=el('textarea');
      kind.append(option('contact',t('contact'),true),option('bug',t('bugReport'),false));
      text.maxLength=2000; text.required=true;
      d.fields.append(field(t('contact'),kind),field(t('postText'),text));
      d.act('send',async()=>{if(!text.value.trim()){text.focus();return;}if(!ctx.supportEmail){d.message.textContent=t('networkError');return;}const subject=encodeURIComponent(t(kind.value==='bug'?'bugReport':'contact')+' · '+t('appName'));location.href='mailto:'+ctx.supportEmail+'?subject='+subject+'&body='+encodeURIComponent(text.value.trim());d.close();});
    }
    function help(){
      const d=dialog('helpInfo');
      d.fields.append(menuRow('announcements',()=>{
        const x=dialog('announcements'),notices=ctx.config?.notices || [];
        if(!notices.length) x.fields.append(el('p','',t('noAnnouncements')));
        for(const notice of notices){
          const article=el('article','card stack');article.style.padding='.75rem';
          article.append(el('h3','',notice.title));if(notice.body){const text=el('p','',notice.body);text.style.whiteSpace='pre-wrap';text.style.overflowWrap='anywhere';article.append(text);}
          x.fields.append(article);
        }
      },'ⓘ'));
      for(const [key,body] of [['guide','guideBody'],['terms','termsBody'],['privacy','privacyBody']]){
        d.fields.append(menuRow(key,()=>{const x=dialog(key);x.fields.append(el('p','',t(body)));},'›'));
      }
      d.fields.append(menuRow('contact',contact,'✉'));
    }
    function planLabel(){
      if(ctx.plan==='lifetime')return t('lifetime');
      if(ctx.plan==='monthly')return t('monthly');
      return t('free');
    }
    function plan(){
      const d=dialog('plan');
      const cfg=ctx.storeCfg||{};
      const products=cfg.products||{};
      const status=el('p','');
      const dateText=ms=>new Intl.DateTimeFormat(ctx.lang,{dateStyle:'medium'}).format(new Date(ms));
      function showStatus(){
        let text=t('currentPlan')+': '+planLabel();
        if(ctx.plan==='monthly'&&ctx.entitlement?.expiresAt)text+=' · '+t('planUntil',{date:dateText(ctx.entitlement.expiresAt)});
        status.textContent=text;
      }
      showStatus();
      d.fields.append(status,el('p','',t('planBenefits')));
      const list=el('div','stack');d.fields.append(list);
      const fallback={};
      fallback[products.monthly]=yen(100)+' / '+t('monthly');
      fallback[products.lifetime]=yen(600)+' · '+t('oneTime');
      (products.support||[]).forEach((id,i)=>{fallback[id]=yen([100,300,500,1000,3000,5000,10000][i]||0)});
      function priceOf(list,id){const p=(list||[]).find(x=>x.id===id);return p?.priceText||fallback[id]||''}
      function buyRow(label,id,thanksKey){
        const row=control('',async()=>{
          try{
            await ctx.purchase(id);
            ctx.notify?.(t(thanksKey));
            d.close();
            ctx.rerender?.();
          }catch(e){
            const msg=String(e?.message||'');
            d.message.textContent=/cancel/i.test(msg)?'':(msg==='unavailable'?t('storeUnavailable'):t('purchaseFailed'));
          }
        },'menuRow');
        row.append(el('span','',label),el('small','',priceOf(found,id)+' ›'));
        return row;
      }
      let found=null;
      function build(){
        list.replaceChildren();
        if(ctx.plan==='free'){list.append(buyRow(t('monthly'),products.monthly,'purchaseThanks'))}
        if(ctx.plan!=='lifetime'){list.append(buyRow(t('lifetime'),products.lifetime,'purchaseThanks'))}
        const supportIds=(products.support||[]).filter((id,i)=>[0,2,3,6].includes(i));
        if(supportIds.length){
          list.append(el('p','',t('supportText')));
          const row=el('div','');row.style.cssText='display:flex;gap:8px;flex-wrap:wrap';
          for(const id of supportIds){
            const b=el('button','soft',priceOf(found,id));
            b.type='button';b.style.flex='1';
            b.onclick=async()=>{try{await ctx.purchase(id);ctx.notify?.(t('supportThanks'));d.close();ctx.rerender?.()}catch(e){const msg=String(e?.message||'');d.message.textContent=/cancel/i.test(msg)?'':(msg==='unavailable'?t('storeUnavailable'):t('purchaseFailed'))}};
            row.append(b);
          }
          list.append(row);
        }
      }
      build();
      if(ctx.billingAvailable&&ctx.getProducts){
        ctx.getProducts().then(list2=>{found=list2;build()}).catch(()=>{});
      }
      d.act('restorePurchase',async()=>{
        try{
          const e=await ctx.restorePurchases();
          ctx.notify?.((e&&e.plan!=='free')?t('restoreDone'):t('restoreNone'));
          d.close();
          ctx.rerender?.();
        }catch(e){d.message.textContent=t('storeUnavailable')}
      },'menuRow');
      if(ctx.plan==='monthly'){
        d.act('manageSubscription',()=>{
          const platform=globalThis.Capacitor?.getPlatform?.();
          const url=platform==='ios'?'https://apps.apple.com/account/subscriptions':'https://play.google.com/store/account/subscriptions';
          window.open(url,'_blank');
        },'menuRow');
      }
    }
    const locale=group();locale.append(menuRow('language',language,'🌐',names[languages.indexOf(ctx.lang)]),menuRow('currency',currency,'¤',s.currency));
    const record=group();record.append(menuRow('recordSettings',records,'◷'),menuRow('notifications',alerts,'♧'),menuRow('background',()=>scenery(false),'▧'));
    const planGroup=group();planGroup.append(menuRow('plan',plan,'♛',planLabel()));
    const other=group();other.append(menuRow('accountData',data,'⇅'),menuRow('helpInfo',help,'ⓘ'));
    if(ctx.adsAvailable&&!ctx.paid){
      const privacyRow=menuRow('adPrivacy',async()=>{try{await ctx.showAdPrivacyOptions()}catch{}},'🛡');
      privacyRow.hidden=true;other.append(privacyRow);
      ctx.adPrivacyRequired?.().then(req=>{privacyRow.hidden=!req}).catch(()=>{});
    }
  }
  globalThis.Settings = {render,onboard};
})();

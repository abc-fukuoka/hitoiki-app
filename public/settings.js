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
  function lastOf(list){return list&&list.length?list[list.length-1]:undefined}
  // Outcome timestamp of the last purchase/restore completion toast,
  // so a confirmation observed by two dialog instances (closed and
  // reopened) still notifies the user exactly once.
  let toastedOutcomeAt=0;
  // Purchase/restore verification polling is module-scoped, not
  // per-dialog: reopening the plan dialog while an earlier observer
  // is still polling must replace that observer, never run two
  // intervals against two dialog instances at once.
  let verifyTimer=null;
  function stopVerifyTimer(){if(verifyTimer){clearInterval(verifyTimer);verifyTimer=null}}
  const MAX_PIXELS=40000000,MAX_SIDE=12000;
  function loadImageFile(file){
    return new Promise((resolve,reject)=>{
      const image=new Image(),url=URL.createObjectURL(file);
      image.onload=()=>resolve({image,url});
      image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('image'))};
      image.src=url;
      if(image.complete&&image.naturalWidth)resolve({image,url});
    });
  }
  // Read pixel dimensions from the file header (PNG/JPEG/WebP) without
  // decoding the image, so oversized images are rejected before any
  // full-size decode allocates memory. Returns null when unknown.
  async function readImageSize(file){
    try{
      const head=new Uint8Array(await file.slice(0,65536).arrayBuffer());
      const u32be=o=>((head[o]<<24)|(head[o+1]<<16)|(head[o+2]<<8)|head[o+3])>>>0;
      const u16be=o=>(head[o]<<8)|head[o+1];
      if(head.length>=24&&head[0]===0x89&&head[1]===0x50&&head[2]===0x4e&&head[3]===0x47){
        return{width:u32be(16),height:u32be(20)};
      }
      if(head.length>=4&&head[0]===0xff&&head[1]===0xd8){
        let o=2;
        while(o+9<head.length){
          if(head[o]!==0xff){o++;continue}
          const marker=head[o+1];
          if(marker>=0xc0&&marker<=0xcf&&marker!==0xc4&&marker!==0xc8&&marker!==0xcc){
            return{width:u16be(o+7),height:u16be(o+5)};
          }
          const len=u16be(o+2);
          if(len<2)break;
          o+=2+len;
        }
        return null;
      }
      if(head.length>=30&&head[0]===0x52&&head[1]===0x49&&head[2]===0x46&&head[3]===0x46&&head[8]===0x57&&head[9]===0x45&&head[10]===0x42&&head[11]===0x50){
        const kind=String.fromCharCode(head[12],head[13],head[14],head[15]);
        if(kind==='VP8X')return{width:1+(head[24]|(head[25]<<8)|(head[26]<<16)),height:1+(head[27]|(head[28]<<8)|(head[29]<<16))};
        if(kind==='VP8L')return{width:1+(((head[22]&0x3f)<<8)|head[21]),height:1+(((head[24]&0x0f)<<10)|((head[23])<<2)|((head[22]&0xc0)>>6))};
        if(kind==='VP8 ')return{width:(head[26]|(head[27]<<8))&0x3fff,height:(head[28]|(head[29]<<8))&0x3fff};
      }
    }catch{}
    return null;
  }
  // Decode with a pixel-count guard: dimensions are checked from the
  // header before decoding; oversized images are rejected outright.
  async function scaledCanvas(file,maxSide){
    const headerSize=await readImageSize(file);
    if(headerSize&&(!headerSize.width||!headerSize.height||headerSize.width*headerSize.height>MAX_PIXELS||Math.max(headerSize.width,headerSize.height)>MAX_SIDE))throw new Error('imageTooLarge');
    let source=null,width=0,height=0,closeSource=null;
    if(window.createImageBitmap){
      try{
        const bmp=await createImageBitmap(file);
        source=bmp;width=bmp.width;height=bmp.height;
        closeSource=()=>{try{bmp.close()}catch{}};
      }catch{}
    }
    if(source&&(width*height>MAX_PIXELS||Math.max(width,height)>MAX_SIDE)){
      const k=maxSide/Math.max(width,height);
      try{
        const resized=await createImageBitmap(file,{resizeWidth:Math.max(1,Math.round(width*k)),resizeHeight:Math.max(1,Math.round(height*k)),resizeQuality:'high'});
        closeSource();source=resized;width=resized.width;height=resized.height;
        closeSource=()=>{try{resized.close()}catch{}};
      }catch{closeSource();throw new Error('imageTooLarge')}
    }
    const canvas=document.createElement('canvas');
    if(!source){
      const loaded=await loadImageFile(file);
      try{
        width=loaded.image.naturalWidth;height=loaded.image.naturalHeight;
        if(!width||!height)throw new Error('image');
        if(width*height>MAX_PIXELS||Math.max(width,height)>MAX_SIDE)throw new Error('imageTooLarge');
        source=loaded.image;
        const k=Math.min(1,maxSide/Math.max(width,height));
        canvas.width=Math.max(1,Math.round(width*k));canvas.height=Math.max(1,Math.round(height*k));
        canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
        return canvas;
      }finally{URL.revokeObjectURL(loaded.url)}
    }
    const k=Math.min(1,maxSide/Math.max(width,height));
    canvas.width=Math.max(1,Math.round(width*k));canvas.height=Math.max(1,Math.round(height*k));
    canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
    closeSource();
    return canvas;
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
    return {start,readRate:()=>{const out={};for(const key of Object.keys(values))out[key]=values[key].valueAsNumber;return out}};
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
    const draft={lang:s.lang,currency:currencyFromLocale(languagePreferences),start:s.start,rate:lastOf(s.rates)};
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
      node.addEventListener('close',()=>{node.remove();ctx.naturalBreak?.('dialog')},{once:true}); node.tabIndex=-1; document.body.append(node); node.showModal(); node.focus?.({preventScroll:true});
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
    const readPromos=()=>typeof ctx.appsPromos==='function'?ctx.appsPromos():[];
    let recommendedRow=null;
    function promoSummary(items){return items.length===1?items[0].name:items.length?t('recommendedAppsCount',{count:items.length}):''}
    function updatePromoSummary(items=readPromos()){
      if(!recommendedRow)return;
      const value=promoSummary(items),small=recommendedRow.children[recommendedRow.children.length-1];
      small.textContent=value?value+' ›':'›';small.title=value;
    }
    function recommendations(){
      const d=dialog('recommendedApps'),list=el('div','appsPromoList');d.fields.append(list);
      const draw=(items=readPromos())=>{
        if(!d.node.open)return;
        list.replaceChildren();
        if(!items.length)list.append(el('p','muted',t('noRecommendedApps')));
        const promoPlatform=globalThis.Capacitor?.getPlatform?.()||'android';
        for(const app of items){
          const url=promoPlatform==='ios'?app.iosStoreUrl:app.storeUrl;
          const link=url?el('a','appsPromoRow'):el('div','appsPromoRow appsPromoUnpublished');
          if(url){link.href=url;link.target='_blank';link.rel='noopener noreferrer';
            link.setAttribute('aria-label',t('viewApp')+' · '+app.name);}
          else link.setAttribute('aria-label',app.name+' · '+t('storeUnpublished'));
          if(app.iconUrl){
            const icon=el('img');icon.src=app.iconUrl;icon.alt='';icon.loading='lazy';icon.referrerPolicy='no-referrer';
            icon.addEventListener('error',()=>icon.remove(),{once:true});link.append(icon);
          }
          const text=el('span');text.append(el('strong','',app.name));
          if(app.label)text.append(el('small','',app.label));
          if(!url)text.append(el('small','appsPromoUnpublishedLabel',(promoPlatform==='ios'?'App Store ':'Google Play ')+t('storeUnpublished')));
          link.append(text);list.append(link);
        }
        updatePromoSummary(items);
      };
      draw();
      const refresh=async()=>{
        if(typeof ctx.refreshAppsPromos==='function')await ctx.refreshAppsPromos(true);
        draw();
      };
      d.act('retry',refresh,'soft');
      refresh().catch(()=>{});
    }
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
      const oldRate=lastOf(s.rates)||{daily:20,price:600,pack:20};
      const extra=el('div','stack');extra.hidden=true;
      const priceInput=el('input');priceInput.type='number';priceInput.required=true;
      priceInput.min='0.000001';priceInput.max='100000000';priceInput.step='any';
      extra.append(field(t('newPackPrice'),priceInput));
      let goalInput=null;
      if(s.goal&&s.goal.amount>0){
        goalInput=el('input');goalInput.type='number';goalInput.required=true;
        goalInput.min='0.000001';goalInput.max='1000000000000';goalInput.step='any';
        extra.append(field(t('newGoalAmount'),goalInput));
      }
      const fxNote=el('p','');fxNote.setAttribute('role','status');extra.append(fxNote);
      d.fields.append(field(t('currency'),select),el('p','',t('currencyChangeNote')),el('p','',t('currencyConversionNote')),extra);
      const saveBtn=d.act('save',async()=>{
        if(select.value===s.currency){await d.save({currency:select.value});return}
        const price=priceInput.valueAsNumber;
        const patch={currency:select.value,rate:{daily:oldRate.daily,price:price,pack:oldRate.pack,currency:select.value,fxFromPrev:price/oldRate.price}};
        if(goalInput)patch.goalAmount=goalInput.valueAsNumber;
        await d.save(patch);
      });
      function validate(){
        const changed=select.value!==s.currency;
        extra.hidden=!changed;
        if(!changed){saveBtn.disabled=false;return}
        const price=priceInput.valueAsNumber;
        const priceOk=Number.isFinite(price)&&price>0&&price<=100000000&&oldRate.price>0;
        const goalValue=goalInput?goalInput.valueAsNumber:0;
        const goalOk=!goalInput||(Number.isFinite(goalValue)&&goalValue>0&&goalValue<=1000000000000);
        saveBtn.disabled=!(priceOk&&goalOk);
        fxNote.textContent=priceOk?t('fxRateNote',{from:s.currency,to:select.value,rate:new Intl.NumberFormat(ctx.lang,{maximumSignificantDigits:4}).format(price/oldRate.price)}):'';
      }
      select.onchange=validate;priceInput.oninput=validate;if(goalInput)goalInput.oninput=validate;validate();
    }
    function records() {
      const d = dialog('recordSettings');
      const form = el('form','stack');
      const oldRate=lastOf(s.rates);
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
        // Saving this form confirms the assumptions for the whole period.
        // Submit even unchanged values to repair older appended segments.
        patch.rate={...rate,currency:s.currency,fxFromPrev:1};
        submit.disabled=true;
        try{await d.save(patch);}catch(error){d.message.textContent=errorText(error,'recordSettings');}finally{submit.disabled=false;}
      };
    }

    function bestEdit() {
      const d = dialog('best');
      const cur = Math.max(0, Math.floor(ctx.stats?.best || 0));
      d.fields.append(el('p','muted',t('bestEditNote')));
      const num=(v,max)=>{const i=el('input');i.type='number';i.min='0';i.max=String(max);i.step='1';i.value=String(v);i.required=true;return i};
      const days=num(Math.floor(cur/86400),36500),hours=num(Math.floor(cur%86400/3600),23),mins=num(Math.floor(cur%3600/60),59);
      const form=el('form','stack');
      form.append(field(t('days'),days),field(t('hours'),hours),field(t('minutes'),mins));
      const submit=el('button','primary',t('save'));submit.type='submit';form.append(submit);
      d.fields.append(form);
      form.onsubmit=async e=>{e.preventDefault();if(!form.reportValidity())return;
        const total=days.valueAsNumber*86400+hours.valueAsNumber*3600+mins.valueAsNumber*60;
        if(!Number.isFinite(total)||total<0)return;
        submit.disabled=true;
        try{await d.save({bestOverride:total})}catch(error){d.message.textContent=errorText(error,'best')}finally{submit.disabled=false}
      };
      d.act('bestRecalc',async()=>{await d.save({bestOverride:null})},'soft');
      // Send an action, not a snapshot captured when settings was rendered.
      d.act('bestMatchCurrent',async()=>{await d.save({bestMatchCurrent:true})},'soft');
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
      const byId = new Map(catalog.map(x=>[String(x.id),x]));
      let customPhoto=s.pinnedPhoto||'';
      let pinnedScene=String(s.pinnedScene||(s.pinned&&s.pinned!=='custom'?s.pinned:'')||'');
      if(!byId.has(pinnedScene)){
        const first=catalog.find(x=>!favoritesOnly||fav.has(x.id));
        pinnedScene=first?String(first.id):'';
      }
      let mode=favoritesOnly?'scene':(s.bgMode==='photo'||s.bgMode==='scene'||s.bgMode==='auto'?s.bgMode:(s.pinned==='custom'&&customPhoto?'photo':(pinnedScene&&(s.pinned||s.pinnedScene)?'scene':'auto')));
      if(mode==='photo'&&!customPhoto)mode=pinnedScene?'scene':'auto';
      if(mode==='scene'&&!pinnedScene&&!favoritesOnly)mode='auto';
      const modeSelect=el('select');
      modeSelect.append(option('auto',t('automaticBackground'),mode==='auto'),option('scene',t('fixedScene'),mode==='scene'),option('photo',t('ownPhoto'),mode==='photo'));
      const modeField=field(t('background'),modeSelect);
      const select = el('select');
      function load(selectId) {
        select.replaceChildren();
        for (const x of catalog) if(!favoritesOnly || fav.has(x.id)) {
          const hour={morning:8,day:13,evening:18,night:23}[x.phase];
          const phase=hour===undefined ? x.phase : new Intl.DateTimeFormat(ctx.lang,{dayPeriod:'long'}).format(new Date(2000,0,1,hour));
          const title = [x.name || x.id,phase].filter(Boolean).join(' · ');
          select.append(option(String(x.id),title,String(x.id)===selectId));
        }
        if(selectId&&byId.has(selectId))select.value=selectId;
      }
      const sceneField=field(t('fixedScene'),select);
      const preview = el('img');preview.style.cssText='max-height:24dvh;width:100%;object-fit:contain'; preview.alt='';
      const check = el('input');check.type='checkbox';
      const mark=el('label','menuRow',t('favorites'));check.style.marginInlineStart='auto';mark.append(check);
      const file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';
      const fileField=field(t('ownPhoto'),file);
      function scenePath(item){
        let path=item?.url;
        if(!path&&item&&typeof ctx.sceneURL==='function')path=ctx.sceneURL(item.id);
        return path||'';
      }
      function update(){
        sceneField.hidden=mode!=='scene';
        mark.hidden=mode!=='scene';
        fileField.hidden=mode!=='photo';
        if(mode==='scene'){
          const item=byId.get(select.value);
          pinnedScene=item?String(item.id):pinnedScene;
          check.checked=!!item&&fav.has(item.id);check.disabled=!item||!ctx.paid;
          const path=scenePath(item);
          preview.hidden=!path;
          if(path)preview.src=path;else preview.removeAttribute('src');
        }else if(mode==='photo'){
          preview.hidden=!customPhoto;
          if(customPhoto)preview.src=customPhoto;else preview.removeAttribute('src');
        }else{
          preview.hidden=true;preview.removeAttribute('src');
        }
      }
      check.onchange=()=>{const item=byId.get(select.value);if(item) {if(check.checked)fav.add(item.id);else fav.delete(item.id);}};
      select.onchange=update;load(pinnedScene);
      modeSelect.onchange=()=>{mode=modeSelect.value;update()};
      if(!favoritesOnly)d.fields.append(modeField);
      d.fields.append(sceneField,preview,mark);
      if(ctx.paid)d.fields.append(fileField);
      update();
      let saveBtn=null,photoJob=0;
      file.onchange=async()=>{
        const f=file.files[0];if(!f)return;
        const job=++photoJob;
        if(saveBtn)saveBtn.disabled=true;
        d.message.textContent='';
        try{
          if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>15*1024*1024)throw new Error('JPG / PNG / WebP · 15 MB');
          const cv=await scaledCanvas(f,1080);
          let q=.85,data;do{data=cv.toDataURL('image/jpeg',q);q-=.12}while(data.length>900000&&q>=.3);
          if(job!==photoJob)return;
          customPhoto=data;mode='photo';modeSelect.value='photo';update();
        }catch(e){if(job===photoJob)d.message.textContent=e.message==='imageTooLarge'?t('imageTooLarge'):e.message}
        finally{if(job===photoJob&&saveBtn)saveBtn.disabled=false}
      };
      if(!ctx.paid){
        modeSelect.disabled=true;select.disabled=true;check.disabled=true;
        d.fields.append(el('p','',t('paidBackground')));
        d.act('plan',()=>plan(),'menuRow');
      }
      saveBtn=d.act('save',async()=>{
        if(ctx.paid&&ctx.paidNow&&!ctx.paidNow()){d.message.textContent=t('paidBackground');return}
        if(!ctx.paid){
          // Free plan: keep the registered photo and background choice untouched.
          await d.save({pinned:s.pinned,pinnedPhoto:s.pinnedPhoto||'',favorites:[...fav]});
          return;
        }
        if(mode==='photo'&&!customPhoto){d.message.textContent=t('ownPhoto');file.focus();return}
        if(mode==='scene'&&!byId.has(pinnedScene)){d.message.textContent=t('invalidInput');return}
        await d.save({
          bgMode:mode,
          pinnedScene:pinnedScene||'',
          pinnedPhoto:customPhoto,
          pinned:mode==='photo'?'custom':mode==='scene'?pinnedScene:'',
          favorites:[...fav]
        });
      });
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
        r.act('delete',async()=>{if(await ctx.reset()===false){r.message.textContent=t('deleteFailed');return}r.close();ctx.rerender?.();});
      },'menuRow');
      if(ctx.hasPreviousBackup?.()){
        d.act('undoRestore',()=>{
          const r=dialog('undoRestore');r.fields.append(el('p','',t('restoreConfirm')));
          r.act('confirm',async()=>{await ctx.restorePrevious();ctx.notify?.(t('undoRestoreDone'));r.close();ctx.rerender?.();});
        },'menuRow');
      }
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
    function inviteLabel(value){
      if(value?.active||value?.status==='active'){
        if(value.type==='fixed')return t('inviteUntil',{date:new Intl.DateTimeFormat(ctx.lang,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value.expiresAt))});
        return t('inviteLifetime');
      }
      return t('invite_'+(value?.status||'none'));
    }
    function invitation(){
      const d=dialog('inviteCode'),status=el('p','settingsStatus');
      status.setAttribute('role','status');
      const show=()=>{const next=inviteLabel(ctx.inviteNow?.());if(status.textContent!==next){if(d.message.textContent===status.textContent)d.message.textContent='';status.textContent=next}};
      const input=el('input');input.type='password';input.autocomplete='off';input.spellcheck=false;input.maxLength=64;
      input.placeholder='ABC-…';input.setAttribute('aria-label',t('inviteCode'));
      const form=el('form','stack');form.append(field(t('inviteCode'),input));
      const submit=el('button','primary',t('inviteApply'));submit.type='submit';form.append(submit);
      const refresh=control(t('inviteCheck'),async()=>{submit.disabled=true;try{await ctx.refreshInvite?.();show();buttons()}finally{submit.disabled=false}},'soft');
      const remove=control(t('inviteRemove'),async()=>{
        submit.disabled=true;refresh.disabled=true;
        try{const r=await ctx.removeInvite?.();if(r?.status==='unavailable')d.message.textContent=inviteLabel(r);else{d.message.textContent='';show();remove.hidden=true}}finally{submit.disabled=false;refresh.disabled=false}
      },'soft');
      function buttons(){remove.hidden=!(ctx.inviteNow?.().stored||ctx.inviteNow?.().status==='unavailable')}
      show();buttons();
      form.onsubmit=async e=>{
        e.preventDefault();if(submit.disabled)return;
        submit.disabled=refresh.disabled=remove.disabled=true;
        d.message.textContent=t('invite_checking');
        const code=input.value;
        input.value='';
        try{
          const r=await ctx.activateInvite?.(code)||{status:'unsupported'};
          show();d.message.textContent=r.status==='active'?'':inviteLabel(r);buttons();
        }catch{d.message.textContent=t('invite_unavailable')}
        finally{submit.disabled=refresh.disabled=remove.disabled=false}
      };
      const unsupported=ctx.inviteNow?.().status==='unsupported';
      if(unsupported){input.disabled=submit.disabled=refresh.disabled=true}
      d.fields.append(status,form,refresh,remove,el('p','',t('inviteHelp')));
      if(!unsupported){const timer=setInterval(()=>{if(d.node.open){show();buttons()}else clearInterval(timer)},1000);d.node.addEventListener('close',()=>clearInterval(timer),{once:true})}
    }
    function planLabel(){
      if(ctx.inviteNow?.().active&&!ctx.entitlement?.lifetime)return t('inviteCode');
      if(ctx.plan==='lifetime')return t('lifetime');
      if(ctx.plan==='monthly')return t('monthly');
      return t('free');
    }
    function plan(){
      const d=dialog('plan');
      const cfg=ctx.storeCfg||{};
      const products=cfg.products||{};
      const local={plan:ctx.plan||'free',entitlement:ctx.entitlement||{}};
      const status=el('p','');
      const dateText=ms=>new Intl.DateTimeFormat(ctx.lang,{dateStyle:'medium'}).format(new Date(ms));
      const monthlyActive=()=>!!local.entitlement?.monthlyActive;
      function localPlanLabel(){
        if(ctx.inviteNow?.().active&&!local.entitlement?.lifetime)return t('inviteCode');
        if(local.plan==='lifetime')return t('lifetime');
        if(local.plan==='monthly')return t('monthly');
        return t('free');
      }
      function showStatus(){
        let text=t('currentPlan')+': '+localPlanLabel();
        const until=local.entitlement?.monthlyExpiresAt||local.entitlement?.expiresAt;
        if(monthlyActive()&&until)text+=' · '+t('planUntil',{date:dateText(until)});
        if(ctx.inviteNow?.().active)text+=' · '+inviteLabel(ctx.inviteNow());
        status.textContent=text;
      }
      showStatus();
      d.fields.append(status,el('p','',t('planBenefits')));
      const list=el('div','stack');d.fields.append(list);
      const manageSlot=el('div','stack');
      let found=null,productsState='loading',busy=false,restoreBtn=null;
      const purchaseButtons=[];
      function priceOf(id){
        // Match on the product part so base-plan-suffixed identifiers
        // ("productId:basePlanId") resolve the same way everywhere.
        const p=(found||[]).find(x=>x.id===id||String(x.id||'').split(':')[0]===id);
        return p?.priceText||'';
      }
      function priceLabel(id){
        const price=priceOf(id);
        if(price)return price;
        return productsState==='loading'?t('loading'):t('storeUnavailable');
      }
      function applyBusy(){
        // While a purchase result is being confirmed, every purchase
        // and restore control stays disabled until it is determined.
        const verifying=!!ctx.purchaseVerifying?.();
        for(const b of purchaseButtons)b.disabled=busy||verifying||!priceOf(b.dataset.productId);
        if(restoreBtn)restoreBtn.disabled=busy||verifying;
      }
      function setBusy(v){busy=v;applyBusy()}
      function applyEntitlement(ent){
        if(!ent)return;
        local.plan=ctx.inviteNow?.().active?'lifetime':ent.plan||local.plan;
        local.entitlement=ent;
        showStatus();build();renderManage();
      }
      function purchaseError(e){
        const msg=String(e?.message||'');
        d.message.textContent=/cancel/i.test(msg)?'':(msg==='unavailable'?t('storeUnavailable'):t('purchaseFailed'));
      }
      function confirmedFor(ent,id){
        // Support purchases are consumables: only the settled purchase
        // outcome (verified transaction) counts as success — an
        // entitlement fetch can never prove them.
        if(id&&(products.support||[]).includes(id)){
          const outcome=ctx.purchaseOutcome?.();
          return !!outcome&&outcome.status==='success'&&outcome.productId===id;
        }
        if(!ent)return false;
        if(id===products.lifetime)return !!ent.lifetime;
        if(id===products.monthly)return !!ent.lifetime||(!!ent.monthlyActive&&(ent.monthlyExpiresAt||0)>Date.now());
        if(id)return true;
        const outcome=ctx.purchaseOutcome?.();
        if(outcome)return outcome.status==='success';
        return !!ent.plan&&ent.plan!=='free';
      }
      // A purchase timeout is not a failure yet: app.js keeps verifying
      // against fresh entitlement fetches. Show the verifying state and
      // settle here once that check finishes — confirmed means success.
      // Observation continues even after the dialog closes: a purchase
      // that confirms later still reaches the user as a toast (once,
      // with the thanks text matching the purchase kind).
      function toastOutcomeOnce(text){
        const outcome=ctx.purchaseOutcome?.();
        const key=outcome?outcome.at:0;
        if(key&&key===toastedOutcomeAt)return;
        toastedOutcomeAt=key;
        ctx.notify?.(text);
      }
      function observePurchase(id,thanksKey){
        d.message.textContent=t('purchaseVerifying');
        setBusy(true);
        stopVerifyTimer();
        verifyTimer=setInterval(()=>{
          if(ctx.purchaseVerifying?.())return;
          stopVerifyTimer();
          const ent=ctx.entitlementNow?.()||local.entitlement;
          const outcome=ctx.purchaseOutcome?.();
          if(confirmedFor(ent,id)){
            applyEntitlement(ent);
            toastOutcomeOnce(t(outcome&&outcome.kind==='support'?'supportThanks':thanksKey));
            if(d.fields.isConnected){d.close();ctx.rerender?.()}
            else setBusy(false);
          }else if(d.fields.isConnected){
            d.message.textContent=t('purchaseFailed');
            setBusy(false);
          }else if(!outcome||outcome.status!=='cancelled'){
            toastOutcomeOnce(t('purchaseFailed'));
          }
        },2000);
      }
      function observeRestore(){
        d.message.textContent=t('purchaseVerifying');
        setBusy(true);
        stopVerifyTimer();
        verifyTimer=setInterval(()=>{
          if(ctx.purchaseVerifying?.())return;
          stopVerifyTimer();
          const ent=ctx.entitlementNow?.()||local.entitlement;
          applyEntitlement(ent);
          const outcome=ctx.purchaseOutcome?.();
          if(outcome&&outcome.kind==='restore'&&outcome.status==='success'){
            toastOutcomeOnce((ent&&ent.plan!=='free')?t('restoreDone'):t('restoreNone'));
            if(d.fields.isConnected){d.close();ctx.rerender?.()}else setBusy(false);
          }else if(d.fields.isConnected){
            d.message.textContent=t('storeUnavailable');
            setBusy(false);
          }else{
            toastOutcomeOnce(t('storeUnavailable'));
          }
        },2000);
      }
      async function doPurchase(id,thanksKey){
        if(busy||!priceOf(id))return;
        setBusy(true);
        try{
          // ctx.purchase returns the settled entitlement; no second
          // refresh here (it already refreshed internally when needed).
          // A timeout comes back as a 'verifying' result, not an error:
          // observe the confirmation until it settles.
          const result=await ctx.purchase(id);
          if(result?.status==='verifying'){observePurchase(id,thanksKey);return}
          if(result===false||result?.ok===false||result?.cancelled){
            if(!result?.cancelled)d.message.textContent=t('purchaseFailed');
            setBusy(false);
            return;
          }
          if((products.support||[]).includes(id)&&result?.supportVerified!==true){
            d.message.textContent=t('purchaseFailed');
            setBusy(false);
            return;
          }
          const ent=result&&result.plan?result:null;
          if(ent)applyEntitlement(ent);
          ctx.notify?.(t(thanksKey));
          d.close();
          ctx.rerender?.();
        }catch(e){
          purchaseError(e);
          setBusy(false);
        }
      }
      function buyRow(label,id,thanksKey,noteKey){
        const row=el('button','menuRow');row.type='button';row.dataset.productId=id;
        const lab=el('span');
        lab.append(el('span','',label));
        if(noteKey){const note=el('small','',t(noteKey));note.style.cssText='display:block;font-size:.78em;opacity:.75';lab.append(note)}
        row.append(lab,el('small','',priceLabel(id)+' ›'));
        row.onclick=()=>doPurchase(id,thanksKey);
        purchaseButtons.push(row);
        return row;
      }
      function build(){
        purchaseButtons.length=0;
        list.replaceChildren();
        if(productsState==='failed'&&ctx.getProducts){
          const retry=el('button','soft',t('retry'));retry.type='button';
          retry.onclick=()=>loadProducts();
          list.append(el('p','',t('storeConnectFailed')),retry);
        }
        if(local.plan==='free'){list.append(buyRow(t('monthly'),products.monthly,'purchaseThanks','subAutoRenewNote'))}
        if(local.plan!=='lifetime'){
          if(monthlyActive())list.append(el('p','',t('monthlyStaysNote')));
          list.append(buyRow(t('lifetime'),products.lifetime,'purchaseThanks','lifetimeOnceNote'));
        }
        const supportIds=(products.support||[]).filter((id,i)=>[0,2,3,6].includes(i));
        if(supportIds.length){
          list.append(el('p','',t('supportText')),el('p','',t('supportOnceNote')));
          const row=el('div','');row.style.cssText='display:flex;gap:8px;flex-wrap:wrap';
          for(const id of supportIds){
            const b=el('button','soft',priceLabel(id));
            b.type='button';b.style.flex='1';b.dataset.productId=id;
            b.onclick=()=>doPurchase(id,'supportThanks');
            purchaseButtons.push(b);
            row.append(b);
          }
          list.append(row);
        }
        applyBusy();
      }
      function renderManage(){
        manageSlot.replaceChildren();
        // Judge from the latest entitlement state held here (local),
        // not the ctx snapshot taken when the dialog opened, so a
        // purchase, expiry or refund during the session is reflected.
        // Show for every paid user so a lingering monthly subscription
        // always keeps its cancellation route, whatever the current plan.
        if(local.plan==='free'&&!monthlyActive()||ctx.inviteNow?.().active&&!monthlyActive()&&!local.entitlement?.lifetime)return;
        const b=control(t('manageSubscription'),()=>{
          const platform=globalThis.Capacitor?.getPlatform?.();
          const url=platform==='ios'?'https://apps.apple.com/account/subscriptions':'https://play.google.com/store/account/subscriptions';
          window.open(url,'_blank','noopener,noreferrer');
        },'menuRow');
        manageSlot.append(b);
      }
      function loadProducts(){
        productsState='loading';build();
        if(!ctx.billingAvailable||!ctx.getProducts){productsState='failed';build();return}
        ctx.getProducts().then(list2=>{
          // A null/empty result means the store could not be reached;
          // surface it as a failure with a retry instead of blank rows.
          if(!Array.isArray(list2)||!list2.length){productsState='failed'}
          else{found=list2;productsState='ready'}
          build();
        }).catch(()=>{productsState='failed';build()});
      }
      loadProducts();
      restoreBtn=d.act('restorePurchase',async()=>{
        if(busy)return;
        setBusy(true);
        try{
          const e=await ctx.restorePurchases();
          if(e?.status==='verifying'){observeRestore();return}
          if(e)applyEntitlement(e);
          ctx.notify?.((e&&e.plan!=='free')?t('restoreDone'):t('restoreNone'));
          d.close();
          ctx.rerender?.();
        }catch(e){
          d.message.textContent=t('storeUnavailable');
          setBusy(false);
        }
      },'menuRow');
      d.fields.append(manageSlot);
      renderManage();
      ctx.refreshEntitlement?.().then(ent=>applyEntitlement(ent)).catch(()=>{});
      if(ctx.inviteNow?.().stored){const signature=()=>{const v=ctx.inviteNow();return [v.active,v.status,v.type,v.expiresAt].join('|')};let previous=signature();const timer=setInterval(()=>{if(!d.node.open){clearInterval(timer);return}const next=signature();if(next!==previous){previous=next;applyEntitlement(ctx.entitlementNow?.()||local.entitlement)}},1000);d.node.addEventListener('close',()=>clearInterval(timer),{once:true})}
      if(ctx.purchaseVerifying?.()){if(ctx.purchaseKind?.()==='restore')observeRestore();else observePurchase(null,'purchaseThanks')}
    }
    const locale=group();locale.append(menuRow('language',language,'🌐',names[languages.indexOf(ctx.lang)]),menuRow('currency',currency,'¤',s.currency));
    const record=group();record.append(menuRow('recordSettings',records,'◷'),menuRow('best',bestEdit,'♛'),menuRow('notifications',alerts,'♧'),menuRow('background',()=>scenery(false),'▧'));
    const planGroup=group();planGroup.append(menuRow('plan',plan,'♛',planLabel()));
    if(ctx.inviteNow)planGroup.append(menuRow('inviteCode',invitation,'✉',ctx.inviteNow().active?t('inviteActive'):''));
    const other=group();
    recommendedRow=menuRow('recommendedApps',recommendations,'▦',promoSummary(readPromos()));
    recommendedRow.className+=' recommendedAppsRow';updatePromoSummary();
    other.append(menuRow('accountData',data,'⇅'),menuRow('helpInfo',help,'ⓘ'),recommendedRow);
    if(typeof ctx.refreshAppsPromos==='function')ctx.refreshAppsPromos().then(()=>updatePromoSummary()).catch(()=>{});
    if(ctx.adsAvailable&&!ctx.paid){
      const privacyRow=menuRow('adPrivacy',async()=>{try{await ctx.showAdPrivacyOptions()}catch{}},'🛡');
      privacyRow.hidden=true;other.append(privacyRow);
      ctx.adPrivacyRequired?.().then(req=>{privacyRow.hidden=!req}).catch(()=>{});
      if(ctx.storeCfg?.debugAds===true){
      // Small ad-state line for support: consent gate and crash
      // guards, so a screenshot shows why ads are or are not up.
      const dbg=document.createElement('div');
      dbg.style.cssText='font-size:11px;opacity:.55;padding:6px 14px 10px';
      const paint=()=>{const d=ctx.adDebug?.()||{};const ao=d.appOpenState||(d.appOpenReady?'ready':'none');const msg=d.appOpenErrorMessage?` - ${String(d.appOpenErrorMessage).slice(0,48)}`:'';const showErr=d.appOpenShowError?` show=failed(${d.appOpenShowError}${d.appOpenShowErrorMessage?` - ${String(d.appOpenShowErrorMessage).slice(0,48)}`:''})`:'';dbg.textContent=`Ads: consent=${d.consentOk?'ok':'blocked'} formGuard=${d.formGuard?'on':'off'} appOpen=${ao}${d.appOpenError?`(${d.appOpenError}${msg})`:''}${showErr}${d.appOpenBlock?` block=${d.appOpenBlock}`:''} appOpenGuard=${d.appOpenGuard?'on':'off'} build=${d.appVersion||'?'}`};
      paint();other.append(dbg);
      setTimeout(paint,1500);setTimeout(paint,4000);setTimeout(paint,15000);
      }
    }
  }
  globalThis.Settings = {render,onboard};
})();

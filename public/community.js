/* Community board. Only explicitly submitted content leaves the device. */
(() => {
  'use strict';
  const views = new WeakMap();
  const store = {
    get(key, fallback) {
      try { return JSON.parse(localStorage.getItem('hitoiki.board.' + key)) ?? fallback; }
      catch { return fallback; }
    },
    set(key, value) { try { localStorage.setItem('hitoiki.board.' + key, JSON.stringify(value)); } catch {} }
  };
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function button(title, action, cls = '') {
    const node = el('button', cls, title);
    node.type = 'button';
    node.onclick = async () => {
      if (node.disabled) return;
      node.disabled = true;
      try { await action(node); } finally { node.disabled = false; }
    };
    return node;
  }
  const css = `
    .ht-board{height:100%;min-height:0;display:flex;flex-direction:column;text-align:start;color:#29463e}
    .ht-board h2,.ht-board p{margin:0}.ht-board .boardTop{display:flex;align-items:center;justify-content:space-between;gap:.5rem}
    .ht-board .boardTop h2{font-size:clamp(18px,4.5vw,27px)}.ht-board .boardTagline{font-size:.9rem;color:#626d66;margin:.25rem 0 .65rem}
    .ht-board .boardList{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:.55rem;padding:1px 2px .4rem}
    .ht-board .post{background:#fff;color:#25312c;border-radius:14px;padding:.8rem;text-align:start;box-shadow:0 1px 3px #2342;display:grid;gap:.55rem}
    .ht-board .postHeader{display:flex;align-items:center;gap:.55rem}.ht-board .postHeader>div:nth-child(2){min-width:0;flex:1;overflow-wrap:anywhere}
    .ht-board .postByline{display:flex;align-items:center;gap:4px;min-height:36px}
    .ht-board .postByline strong{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .ht-board button.postAward{display:grid;place-items:center;flex:none;width:36px;height:36px;padding:0}
    .ht-board .avatar{width:2.45rem;height:2.45rem;display:grid;place-items:center;border-radius:50%;background:#e5ece4;color:#517768;font-weight:700}
    .ht-board .post small{color:#527167}.ht-board .postBody{white-space:pre-wrap;overflow-wrap:anywhere;color:#29352e;line-height:1.55}
    .ht-board button,.ht-board-dialog button{cursor:pointer;color:#42685a;font:inherit;border:1px solid transparent;border-radius:.5rem;background:transparent;padding:.3rem .45rem;box-shadow:none}
    .ht-board button:disabled,.ht-board-dialog button:disabled{opacity:.55}.ht-board .boardPrimary,.ht-board-dialog .boardPrimary{background:#52776a;color:#fff;padding:.4rem .85rem}
    .ht-board .postActions{display:flex;align-items:center;gap:.65rem;flex-wrap:wrap;border-top:1px solid #dce4da}
    .ht-board .translateBtn{justify-self:start}.ht-board .post img,.ht-board-dialog img{max-width:100%;max-height:15rem;object-fit:contain;border-radius:.6rem}
    .ht-board .postStatus,.ht-board-dialog .err{color:#954633;font-size:.9rem}.ht-board .boardBack{text-align:start;align-self:start}
    .ht-board-dialog{color-scheme:light;border:1px solid #d9dfd5;background:#fffdf6;color:#293d32;border-radius:16px;padding:1.1rem;max-width:min(94vw,28rem);width:24rem;box-sizing:border-box;max-height:90dvh;overflow:auto}
    .ht-board-dialog::backdrop{background:#112a2266}.ht-board-dialog h3{margin:.1rem 0 .75rem}.ht-board-dialog .fields{display:grid;gap:.65rem}
    .ht-board-dialog label{display:grid;gap:.2rem;font-size:.92rem}.ht-board-dialog label.check{display:flex;align-items:center;gap:.45rem}
    .ht-board-dialog input:not([type=checkbox]),.ht-board-dialog textarea{width:100%;box-sizing:border-box;font:inherit;font-size:16px;border:1px solid #b9c7b8;border-radius:.5rem;background:white;color:#24382d;padding:.45rem}
    .ht-board-dialog textarea{min-height:5rem;resize:vertical}.ht-board-dialog .dialogActions{margin-top:.8rem;display:flex;justify-content:flex-end;gap:.4rem}
    .ht-board-dialog details{font-size:.85rem}.ht-board .boardEmpty{padding:1rem;background:#fff;border-radius:.75rem}
  `;
  function addStyle() {
    if (document.getElementById('ht-board-style')) return;
    const style = el('style', '', css);
    style.id = 'ht-board-style';
    document.head.append(style);
  }
  function imageURL(raw) {
    if (typeof raw !== 'string') return '';
    if (/^data:image\/(png|jpeg|webp);base64,[a-z\d+/=]+$/i.test(raw)) return raw;
    try {
      const url = new URL(raw, location.href);
      if (raw && url.origin === location.origin && /https?:/.test(url.protocol)) return url.href;
    } catch {}
    return '';
  }
  async function compress(raw) {
    const src = imageURL(raw);
    if (!src) throw Error();
    const img = new Image();
    img.src = src;
    await img.decode();
    const ratio = Math.min(1, 900 / Math.max(img.width,img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * ratio));
    canvas.height = Math.max(1, Math.round(img.height * ratio));
    const context = canvas.getContext('2d');
    context.fillStyle = '#faf7ec';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(img,0,0,canvas.width,canvas.height);
    let jpeg = canvas.toDataURL('image/jpeg', .74);
    for (let quality=.64; jpeg.length>180000 && quality>=.32; quality-=.1) jpeg=canvas.toDataURL('image/jpeg',quality);
    if (jpeg.length<=180000) return jpeg;
    const small = document.createElement('canvas');
    small.width=Math.max(1,Math.round(canvas.width*.6));small.height=Math.max(1,Math.round(canvas.height*.6));
    small.getContext('2d').drawImage(canvas,0,0,small.width,small.height);
    jpeg=small.toDataURL('image/jpeg',.55);
    if (jpeg.length>180000) throw new Error('JPEG image limit');
    return jpeg;
  }
  function modal(title, cancel) {
    const node = el('dialog','ht-board-dialog');
    const fields = el('div','fields');
    const err = el('div','err');
    err.setAttribute('role','status');
    const actions = el('div','dialogActions');
    const close = () => { node.close(); };
    actions.append(button(cancel, close));
    node.append(el('h3','',title),fields,err,actions);
    node.addEventListener('close',() => node.remove(),{once:true});
    document.body.append(node);
    node.tabIndex=-1; node.showModal(); node.focus?.({preventScroll:true});
    return {fields,err,actions,close};
  }
  function labeled(text, field, checkbox = false) {
    const label = el('label',checkbox ? 'check' : '');
    if (checkbox) label.append(field,document.createTextNode(text));
    else label.append(document.createTextNode(text), field);
    return label;
  }
  function checked(value) {
    const field = el('input');
    field.type = 'checkbox'; field.checked = !!value;
    return field;
  }
  async function render(host, ctx) {
    addStyle();
    const t = ctx.t;
    const root = el('section','ht-board board');
    const old=views.get(host);
    const stack=old?.root.parentNode===host?old.stack:[];
    host.replaceChildren(root);
    const token = {root,stack,reload};
    views.set(host,token);
    const live = () => views.get(host) === token && root.parentNode === host;
    const call = (body) => ctx.api('/api/board',body);
    const header = el('header','boardTop');
    const list = el('div','boardList');
    list.tabIndex = 0;
    const sub = el('p','boardTagline',t('boardTagline'));
    const mainHeading = el('h2','',t('boardTitle'));
    let next, sequence = 0, entries = [], paging = false;
    const parent = () => stack[stack.length-1]?.id || '';
    function failure(error) {
      const msg = String(error?.message || '');
      if (/content cannot|moderation/i.test(msg)) return t('moderationRejected');
      if (/suspended/i.test(msg)) return t('suspended');
      if (/temporarily paused/i.test(msg)) return t('boardClosed');
      if (/試用枠が満員/.test(msg)) return msg;
      if (/storage limit|image limit|quota/i.test(msg)) return t('storageFull');
      if (/duplicate|wait|rate limit|posting limit|429/i.test(msg)) return t('requestLimited');
      if (/permission|unavailable|cannot block|cannot report/i.test(msg)) return t('permissionDenied');
      if (/terms/i.test(msg)) return t('boardTermsConsent');
      if (/invalid|enter a message/i.test(msg)) return t('invalidInput');
      return t('networkError');
    }
    const back = button('‹ ' + t('back'),async () => { stack.pop(); await reload(); },'boardBack');
    const create = button('+ ' + t('post'),() => compose(null,parent()),'boardPrimary');
    header.append(mainHeading,create);
    root.append(header,sub,back,list);
    async function reload() {
      if (!live()) return;
      entries = []; next = ''; ++sequence; paging = false;
      create.textContent = '+ ' + t(stack.length ? 'reply' : 'post');
      back.hidden = !stack.length;
      list.replaceChildren();
      list.scrollTop = 0;
      if (stack.length) list.append(card(stack[stack.length-1],true));
      await page();
    }
    async function page() {
      if (!live() || paging) return;
      paging = true;
      const seen = sequence;
      list.querySelector('.boardMore')?.remove();
      const loading = el('small','boardLoading',t('loading'));
      list.append(loading);
      try {
        const query = new URLSearchParams();
        if (parent()) query.set('parent',parent());
        if (next) query.set('cursor',next);
        const data = await ctx.api('/api/board' + (query.size ? '?' + query : ''));
        if (!live() || seen !== sequence) return;
        for (const item of data.items || []) {
          if (!entries.some(x => x.id === item.id)) { entries.push(item); list.append(card(item)); }
        }
        next = data.next;
        if (!entries.length) list.append(el('p','boardEmpty', t('boardEmpty')));
        if (next) list.append(button(t('more'),page,'boardMore'));
      } catch (error) {
        if (live() && seen === sequence) {
          list.append(el('p','postStatus',failure(error)),button(t('more'),reload,'boardMore'));
        }
      } finally { loading.remove(); if (sequence === seen) paging = false; }
    }
    function compose(item, pid) {
      const targetId=pid===''||pid==null?null:Number(pid);
      const writingComment=!item&&pid!==''&&pid!=null;
      const dialog = modal(t(item ? 'edit' : pid ? 'reply' : 'post'),t('cancel'));
      const nick = el('input'); nick.maxLength = 40;
      nick.value = item ? item.nick || '' : store.get('nick','');
      nick.placeholder = t('anonymous');
      const body = el('textarea'); body.maxLength = 1500; body.value = item?.body || '';
      const show = checked(item ? item.days != null : store.get('showDays',false));
      const consent = checked(store.get('consent',false));
      const terms = el('details');
      terms.append(el('summary','',t('terms')),el('p','',t('boardTermsBody')));
      dialog.fields.append(labeled(t('nickname'),nick),labeled(t('postText'),body),labeled(t('showDays'),show,true));
      const badgePicker=el('select');
      const earned=ctx.stats?.trophies.filter(award=>award.at).map(award=>award.key)||[];
      for(const [key,label] of [['auto',t('badgeAuto')],['none',t('badgeNone')],...earned.map(key=>[key,Life.awardName(key,ctx.lang)+' · '+Records.awardLabel(key,ctx.lang)])]){
        const option=el('option','',label);option.value=key;badgePicker.append(option);
      }
      const preferred=store.get('badgePreference','auto');
      badgePicker.value=earned.includes(preferred)||preferred==='none'?preferred:'auto';
      const badgeValue=()=>badgePicker.value==='auto'?(earned.length?earned[earned.length-1]:null):earned.includes(badgePicker.value)?badgePicker.value:null;
      const badgePreview=el('span');
      function previewBadge(){
        const key=badgeValue();badgePreview.replaceChildren(...(key?[Life.awardIcon(key,ctx.lang)]:[]));
        show.disabled=!!key;
      }
      badgePicker.onchange=previewBadge;previewBadge();
      if(earned.length)dialog.fields.append(labeled(t('trophies'),badgePicker),badgePreview);
      let image = item?.image || '';
      const holder = el('div');
      function refreshPhoto() {
        holder.replaceChildren();
        if (image) {
          const img = el('img'); img.src = imageURL(image); img.alt = t('attachedImage');
          holder.append(img,button(t('removeImage'),() => { image = ''; refreshPhoto(); }));
        } else if (ctx.config?.images !== false) {
          for(const [label,capture] of [['attachHome',ctx.screenshot],['attachReward',ctx.rewardScreenshot]]){
            if(!capture)continue;
            holder.append(button(t(label),async()=>{
              for(const b of holder.querySelectorAll('button'))b.disabled=true;
              save.disabled=true;
              dialog.err.textContent='';
              try{image=await compress(await capture())}
              catch{dialog.err.textContent=t('networkError')}
              finally{save.disabled=false;refreshPhoto()}
            }));
          }
        }
      }
      refreshPhoto();
      dialog.fields.append(holder,terms,labeled(t('boardTermsConsent'),consent,true));
      const save=button(t('save'),async () => {
        if (!body.value.trim()) { body.focus(); return; }
        if (!consent.checked) { consent.focus(); dialog.err.textContent = t('boardTermsConsent'); return; }
        try {
          const badge=badgeValue(),days=!badge&&show.checked?Math.max(0,Math.floor(ctx.days||0)):null;
          await call({op:'consent'});
          if(writingComment&&(!Number.isSafeInteger(targetId)||targetId<=0))throw Error('Invalid comment parent');
          await call({op:item?'edit':writingComment?'comment':'post',id:item?.id,parent:targetId,body:body.value.trim(),nick:nick.value.trim(),days,badge,lang:ctx.lang,image:image || null});
          store.set('badgePreference',badgePicker.value); store.set('nick',nick.value.trim()); store.set('showDays',show.checked); store.set('consent',true);
          if (item && stack[stack.length-1]?.id === item.id) Object.assign(item,{body:body.value.trim(),nick:nick.value.trim(),image,badge,days,lang:ctx.lang});
          dialog.close(); await views.get(host)?.reload();
        } catch (error) { dialog.err.textContent = failure(error); }
      },'boardPrimary');
      dialog.actions.append(save);
    }
    function options(item) {
      const dialog = modal(t('moreActions'),t('close'));
      function confirmAction(op) {
        dialog.close();
        const d = modal(t(op),t('cancel'));
        const reason = el('textarea');
        if (op === 'report') { reason.maxLength = 500; d.fields.append(labeled(t('reportReason'),reason)); }
        else d.fields.append(el('p','',t(op === 'block' ? 'blockConfirm':'deleteConfirm')));
        d.actions.append(button(t('confirm'),async () => {
          try {
            await call({op,id:item.id,reason:reason.value.trim()});
            if (stack.some(x => x.id === item.id) && op !== 'report') stack.length = 0;
            d.close(); await reload();
          } catch (error) { d.err.textContent = failure(error); }
        },'boardPrimary'));
      }
      if (item.owned) dialog.fields.append(button(t('edit'),() => {dialog.close();compose(item,item.parent || '');}),button(t('delete'),() => confirmAction('delete')));
      else dialog.fields.append(button(t('report'),() => confirmAction('report')),button(t('block'),() => confirmAction('block')));
    }
    function card(item, isParent = false) {
      const card = el('article','post');
      const row = el('header','postHeader');
      const nick = item.nick || t('anonymous');
      const who = el('div');
      const byline=el('div','postByline');
      byline.append(el('strong','',nick));who.append(byline);
      const badge=Records.displayAward(item.badge);
      if(badge){
        const name=Life.awardName(badge,ctx.lang);
        const duration=Records.awardLabel(badge,ctx.lang);
        const control=button('',()=>{
          const detail=modal(name,t('close'));
          detail.fields.append(Life.awardIcon(badge,ctx.lang,132),el('strong','',duration));
        },'postAward');
        control.setAttribute('aria-label',name+' · '+duration);
        control.append(Life.awardIcon(badge,ctx.lang));
        byline.append(control);
      } else if(item.days!=null)who.append(el('small','',Intl.NumberFormat(ctx.lang).format(item.days)+' '+t('days')));
      const opts = button('•••',() => options(item)); opts.setAttribute('aria-label',t('moreActions'));
      row.append(el('div','avatar',Array.from(nick)[0]),who,opts);
      const body = el('p','postBody',item.body);
      body.dir = 'auto';
      const status = el('small','postStatus'); status.setAttribute('role','status');
      const tr = button(t('translate'),async (b) => {
        if (b.dataset.translated) { delete b.dataset.translated; body.textContent = item.body; b.textContent = t('translate'); return; }
        const cache = store.get('translations',[]);
        const key = [item.id,ctx.lang,item.lang,item.body];
        const cached = Array.isArray(cache) && cache.find(x => JSON.stringify(x.key) === JSON.stringify(key));
        let result = cached?.result;
        try {
          if (ctx.config?.translation === false) { status.textContent = t('translateUnavailable'); return; }
          let source = item.lang;
          if (!result && globalThis.LanguageDetector) {
            // Prefer an already installed detector. Downloads are reserved for explicitly requested translation packs.
            let detector;
            try {
              if (await LanguageDetector.availability() === 'available') {
                detector = await LanguageDetector.create();
                const [best] = await detector.detect(item.body);
                if (best && best.detectedLanguage!=='und' && best.confidence >= .75) source=best.detectedLanguage;
              }
            } catch {} finally { detector?.destroy?.(); }
          }
          if (!result && source === ctx.lang) result = item.body;
          if (!result) {
            const options = {sourceLanguage:source,targetLanguage:ctx.lang};
            const api = globalThis.Translator;
            if (!api || !source) { status.textContent = t('translateUnavailable'); return; }
            const availability = await api.availability(options);
            if (availability !== 'available' && navigator.onLine === false) {status.textContent=t('translateOffline');return;}
            if (availability === 'unavailable') { status.textContent = t('translateUnavailable'); return; }
            status.textContent = t(availability === 'available' ? 'loading':'translateDownload');
            const translator = await api.create(options);
            try { result = await translator.translate(item.body); } finally {translator.destroy?.();}
            store.set('translations',[{key,result},...(Array.isArray(cache) ? cache.slice(0,59) : [])]);
          }
          body.textContent = result; status.textContent = ''; b.dataset.translated = '1'; b.textContent = t('original');
        } catch { status.textContent = t('translateFailed'); }
      },'translateBtn');
      const actions = el('footer','postActions');
      function likeText() { return (item.liked ? '♥ ' : '♡ ') + Number(item.likes || 0).toLocaleString(ctx.lang); }
      const like = button(likeText(),async () => {
        try {
          const response = await call({op:'like',id:item.id});
          item.liked = response?.liked ?? !item.liked;
          item.likes = response?.likes ?? Math.max(0,(item.likes || 0)+(item.liked ? 1 : -1));
          like.textContent = likeText(); like.setAttribute('aria-pressed',String(!!item.liked));
        } catch (error) { status.textContent = failure(error); }
      });
      like.setAttribute('aria-label',t('cheer')); like.setAttribute('aria-pressed',String(!!item.liked));
      actions.append(like);
      if (isParent) actions.append(button(t('reply'),() => compose(null,item.id)));
      else actions.append(button(t('comment')+' '+Number(item.replies || 0).toLocaleString(ctx.lang),async () => { stack.push(item); await reload(); }));
      card.append(row,body);
      const url = imageURL(item.image);
      if (url) { const img = el('img'); img.src = url; img.alt = t('attachedImage'); img.loading = 'lazy'; card.append(img); }
      card.append(tr,status,actions);
      return card;
    }
    if (ctx.config?.board === false) { root.replaceChildren(el('p','boardEmpty',t('boardClosed'))); return; }
    await reload();
  }
  globalThis.Community = {render};
})();

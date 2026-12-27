/* Visible record and exported record share one canvas. All times in seconds. */
(() => {
  'use strict';
  const el=(tag,cls,txt)=>Object.assign(document.createElement(tag),{className:cls||'',textContent:txt??''});
  const button=(label,fn,cls='secondary')=>{const b=el('button',cls,label);b.type='button';b.onclick=fn;return b};
  const tr=(c,k)=>c.t(k);
  const fmt=(c,n,d=0)=>new Intl.NumberFormat(c.lang,{maximumFractionDigits:d}).format(Number(n)||0);
  let active,observer,liveCanvas,panel,accessible;
  let homeSize={w:420,h:410};
  let images=new Map(),lastPaint='',mountedPage='',paintId=0;
  const displayedAds=new Set();
  function style(){
    if(document.getElementById('life-layout'))return;
    const sheet=el('style');sheet.id='life-layout';
    sheet.textContent=`
      .homeActions button{overflow-wrap:anywhere}
      .angelCelebration{justify-items:center;text-align:center;padding:12px;background:radial-gradient(ellipse at center,#fff2c6,#fffaf0 70%);color:#315845}
      .angelCelebration strong{font-size:1.4rem}
      .angelCelebration .awardIcon{max-width:100%;animation:angel-reveal .85s ease-out both}
      @keyframes angel-reveal{from{opacity:0;transform:scale(.76);filter:brightness(1.5)}to{opacity:1;transform:scale(1);filter:none}}
      @media(prefers-reduced-motion:reduce){.angelCelebration .awardIcon{animation:none}}
      .offer a{min-width:0;display:block;color:inherit;text-decoration:none}
      .offer strong,.offer .offerDescription{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
      .offer .offerDescription{font-size:.77rem}
      .offer .soft{min-height:25px;padding:3px 5px;font-size:.75rem}
      .offer[data-format=banner] img{height:clamp(36px,10dvh,96px);object-fit:contain}
      .offer[data-format=text] .offerDescription{white-space:normal;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}
      .rewards .goalCard p{margin:0}.offerGrid{align-items:start}
      @media(max-height:680px){
        .rewards{gap:5px}.rewards .goalCard,.rewards .balance{padding:7px 11px}
        .rewards .goalCard{gap:2px}.rewards .goalCard .soft{min-height:26px;font-size:.78rem;padding:2px 8px}
        .rewards .goalCard img{max-height:45px}.rewards .offer img{max-height:120px}
        .rewards .balance .value{font-size:clamp(24px,5dvh,35px)}
      }
      @media(max-height:500px) and (orientation:landscape){
        .rewards{display:grid;grid-template-columns:.8fr 1.2fr;grid-template-rows:auto;align-content:start}
        .rewards .balance,.rewards .goalCard{min-height:0;align-self:start}
        .rewards .goalCard{font-size:12px;gap:1px}.rewards .goalCard img{max-height:45px}
        .rewards .goalCard .between{gap:4px}
        .rewards .offerGrid,.rewards .appsPromoSection{grid-column:1/-1}
        .rewards .offer{grid-template-columns:auto minmax(0,1fr) auto;align-items:center}
        .rewards .offer img{max-height:30px}.rewards .offerDescription,.rewards .offerPriceSource{display:none}
        .rewards .offer a{font-size:12px}.rewards .offer .num{font-size:12px}
      }
    `;document.head.append(sheet);
  }
  function safeURL(raw,image=false){
    if(!raw)return '';
    if(image&&/^data:image\/(jpeg|png|webp);base64,[a-z\d+/=]+$/i.test(raw))return raw;
    try{const u=new URL(raw,location.href);return (u.protocol==='https:'||u.origin===location.origin)?u.href:''}catch{return ''}
  }
  function fit(g,label,x,y,max,size,color='#19382c',weight=650,align='center',family='system-ui,sans-serif'){
    label=String(label??'');g.textAlign=align;g.textBaseline='middle';g.fillStyle=color;
    g.font=weight+' '+size+'px '+family;let w=g.measureText(label).width;
    if(w>max)g.font=weight+' '+Math.max(8,size*max/w)+'px '+family;
    g.fillText(label,x,y,max);
  }
  function numberText(g,value,x,y,width,height,color='#173a2c'){
    fit(g,String(value),x,y,width,height,color,750,'center',document.body.dataset.font==='arial'?'Arial,sans-serif':'system-ui,sans-serif');
  }
  function rr(g,x,y,w,h,r){
    r=Math.max(0,Math.min(r,w/2,h/2));
    g.beginPath();
    if(typeof g.roundRect==='function'){g.roundRect(x,y,w,h,r);return}
    g.moveTo(x+r,y);
    g.lineTo(x+w-r,y);g.arcTo(x+w,y,x+w,y+r,r);
    g.lineTo(x+w,y+h-r);g.arcTo(x+w,y+h,x+w-r,y+h,r);
    g.lineTo(x+r,y+h);g.arcTo(x,y+h,x,y+h-r,r);
    g.lineTo(x,y+r);g.arcTo(x,y,x+r,y,r);
    g.closePath();
  }
  function round(g,x,y,w,h,r,fill,stroke){
    rr(g,x,y,w,h,r);g.fillStyle=fill;g.fill();
    if(stroke){g.strokeStyle=stroke;g.lineWidth=1;g.stroke()}
  }
  function pad2(n){return ('0'+n).slice(-2)}
  function decodeImage(image){
    if(image.complete&&image.naturalWidth)return Promise.resolve();
    if(typeof image.decode==='function')return image.decode();
    return new Promise((resolve,reject)=>{
      image.addEventListener('load',()=>resolve(),{once:true});
      image.addEventListener('error',()=>reject(new Error('image')),{once:true});
      if(image.complete&&image.naturalWidth)resolve();
    });
  }
  function period(c,seconds){
    let s=Math.max(0,Math.floor(seconds||0));
    return [[Math.floor(s/86400),'days'],[Math.floor(s/3600)%24,'hours'],[Math.floor(s/60)%60,'minutes']].map(([n,k])=>fmt(c,n)+' '+tr(c,k)).join(' ');
  }
  function source(c){
    const v=typeof c.sceneURL==='function'?c.sceneURL():c.sceneURL;
    if(v&&/^blob:/.test(v))return v;
    // A bundled catalog may use large verified image data URLs.
    return safeURL(v,true);
  }
  function getImage(url){
    if(!url)return null;
    if(!images.has(url)){
      const i=new Image();if(/^https:/.test(url)&&!url.startsWith(location.origin))i.crossOrigin='anonymous';i.onload=()=>{lastPaint='';if(active&&liveCanvas?.isConnected)tick(active)};i.onerror=()=>{};
      images.set(url,i);i.src=url;
      if(images.size>4)images.delete(images.keys().next().value);
    }return images.get(url);
  }
  function vals(c){
    const s=c.stats;
    return [
      ['saved',c.money(s.saved)],['avoided',fmt(c,s.count)],
      ['average',fmt(c,s.average,1)],['reduction',s.reductionReady===false?tr(c,'calculating'):fmt(c,s.reduction,1)+'%'],['today',fmt(c,s.today)],
      ['total',fmt(c,s.total)],['progress',fmt(c,s.progress,1)+'%']
    ];
  }
  function draw(canvas,c,img,width,height){
    const ratio=Math.min(2.5,window.devicePixelRatio||1.5);
    const px=Math.round(width*ratio),py=Math.round(height*ratio);if(canvas.width!==px||canvas.height!==py){canvas.width=px;canvas.height=py}
    const g=canvas.getContext('2d');if(!g)return;
    // Keep proportions on tablets and use extra width only for text/card spacing.
    const w=480,h=Math.max(330,Math.min(610,height/width*w));g.setTransform(px/w,0,0,py/h,0,0);
    const hero=h*.46,cell=h*.21,gap=6;
    g.clearRect(0,0,w,h);
    g.save();rr(g,6,1,467,hero-7,16);g.clip();
    g.fillStyle='#758a8b';g.fillRect(0,0,w,hero);
    if(img?.complete&&img.naturalWidth){const z=Math.max(w/img.naturalWidth,hero/img.naturalHeight),sw=w/z,sh=hero/z;
      g.drawImage(img,(img.naturalWidth-sw)/2,(img.naturalHeight-sh)/2,sw,sh,0,0,w,hero);
    }
    g.restore();
    const s=c.stats,sec=Math.max(0,Math.floor(s.seconds)),days=Math.floor(sec/86400);
    g.shadowColor='rgba(15,35,36,.88)';g.shadowBlur=6;
    fit(g,'―  '+tr(c,'streak')+'  ―',w/2,hero*.10,w-40,18,'#fff');
    const daylight=String(days),daySize=Math.min(hero*.40,92);numberText(g,daylight,w/2,hero*.36,w*.43,daySize,'#fff');
    g.font='750 '+daySize+'px '+(document.body.dataset.font==='arial'?'Arial,sans-serif':'system-ui,sans-serif');
    const dayW=Math.min(w*.43,g.measureText(daylight).width);
    fit(g,tr(c,'days'),w/2+dayW/2+16,hero*.42,54,20,'#fff');
    const clock=[Math.floor(sec/3600)%24,Math.floor(sec/60)%60,sec%60].map(pad2).join(':');
    numberText(g,clock,240,hero*.62,230,Math.min(hero*.16,35),'#fff');
    fit(g,'♛  '+tr(c,'best')+'  '+period(c,s.best),240,hero*.848,378,16,'#fff',750);
    g.shadowBlur=0;
    const v=vals(c);
    const drawMetric=(x,y,ww,hh,k,label,major)=>{
      if(major){
        round(g,x,y,ww,hh,15,'#fffcf5','#d5cfbe');
        const cx=x+ww/2,cy=y+hh*.16,sz=Math.min(13,hh*.11);
        g.save();g.translate(cx,cy);g.scale(sz/12,sz/12);g.strokeStyle='#46734e';g.lineWidth=1.8;
        if(k==='saved'){
          g.beginPath();
          g.moveTo(-10,-4);g.bezierCurveTo(-7,-8,-3,-8,1,-7);
          g.lineTo(5,-11);g.lineTo(6,-6);g.quadraticCurveTo(10,-5,11,-2);
          g.lineTo(14,-2);g.lineTo(14,4);g.lineTo(10,4);
          g.quadraticCurveTo(9,7,6,8);g.lineTo(6,11);g.lineTo(3,11);g.lineTo(2,9);
          g.lineTo(-4,9);g.lineTo(-5,11);g.lineTo(-8,11);g.lineTo(-8,7);
          g.bezierCurveTo(-12,5,-14,0,-10,-4);g.closePath();g.stroke();
          g.beginPath();g.moveTo(-11,1);g.bezierCurveTo(-17,2,-17,-6,-13,-4);g.stroke();
          g.beginPath();g.moveTo(-6,-5);g.lineTo(-2,-5);g.stroke();
          g.beginPath();g.arc(7,-2,1,0,Math.PI*2);g.fillStyle='#46734e';g.fill();
        }else{
          g.beginPath();g.arc(0,0,12,0,Math.PI*2);g.stroke();
          g.strokeRect(-7,1,13,3.5);
          g.beginPath();g.moveTo(-3,1);g.lineTo(-3,4.5);
          g.moveTo(6,-1);g.bezierCurveTo(10,-4,3,-4,7,-8);
          g.moveTo(-8.5,-8.5);g.lineTo(8.5,8.5);g.stroke();
        }g.restore();
      }
      fit(g,tr(c,k),x+ww/2,y+hh*(major?.43:.27),ww-14,major?17:14,'#345242',650);
      numberText(g,label,x+ww/2,y+hh*(major?.75:.71),ww-14,Math.min(hh*(major?.32:.35),major?44:29));
    };
    for(let i=0;i<2;i++)drawMetric(6+i*236,hero+2,231,cell,...v[i],true);
    const miniY=hero+cell+gap,miniH=h-miniY-4;
    round(g,6,miniY,467,miniH,15,'#fffcf5','#d5cfbe');
    for(let i=0;i<5;i++){
      const first=i<3,cols=first?3:2,ww=467/cols,x=6+(first?i:i-3)*ww,y=miniY+(first?0:miniH/2);
      drawMetric(x,y,ww,miniH/2,...v[i+2],false);
      if(i!==0&&i!==3){g.fillStyle='#e0dbce';g.fillRect(x,y+4,1,miniH/2-8)}
    }
    g.fillStyle='#e0dbce';g.fillRect(15,miniY+miniH/2,449,1);
    g.setTransform(1,0,0,1,0,0);
  }
  function tick(c){
    active=c;
    if(mountedPage==='rewards'){updateReward(c);return}
    if(!liveCanvas?.isConnected)return;
    const rect=panel.getBoundingClientRect(),w=rect.width||420,h=rect.height||410;
    homeSize={w,h};
    const url=source(c),img=getImage(url);
    const key=[Math.floor(c.stats.seconds),c.stats.best,c.stats.saved,c.stats.total,c.stats.progress,c.s.currency,c.lang,w,h,img?.complete,document.body.dataset.font].join('/');
    if(lastPaint===key)return;
    lastPaint=key;draw(liveCanvas,c,img,w,h);
    accessible.textContent=tr(c,'streak')+' '+period(c,c.stats.seconds)+', '+tr(c,'best')+' '+period(c,c.stats.best)+', '+vals(c).map(([k,v])=>tr(c,k)+' '+v).join(', ');
  }
  function snap(c){
    const cv=document.createElement('canvas');
    if(mountedPage==='home'&&liveCanvas?.isConnected&&liveCanvas.width){
      tick(c);cv.width=liveCanvas.width;cv.height=liveCanvas.height;cv.getContext('2d').drawImage(liveCanvas,0,0);
    }else{draw(cv,c,getImage(source(c)),homeSize.w,homeSize.h)}
    return cv;
  }
  async function screenshot(c){
    if(mountedPage==='home'&&liveCanvas?.isConnected)return snap(c).toDataURL('image/png');
    const frozen={...c,s:{...c.s},stats:{...c.stats}},image=getImage(source(c)),size={...homeSize};
    if(image&&!image.complete){try{await decodeImage(image)}catch{/* Use the visible ivory fallback. */}}
    const cv=document.createElement('canvas');draw(cv,frozen,image,size.w,size.h);
    return cv.toDataURL('image/png');
  }
  function sheet(c,title){
    const id='life-sheet-'+(++paintId);
    c.dialog(title,'<div class="stack" id="'+id+'"></div>');
    return document.getElementById(id);
  }
  function mountedHome(host,c){
    const page=el('section','home');Object.assign(page.style,{display:'flex',flexDirection:'column',height:'100%',minHeight:'0',gap:'6px'});
    panel=el('div','recordPanel');Object.assign(panel.style,{flex:'1 1 0',minHeight:'0',position:'relative',borderRadius:'18px',overflow:'hidden'});
    liveCanvas=el('canvas','recordCanvas');Object.assign(liveCanvas.style,{display:'block',width:'100%',height:'100%'});liveCanvas.setAttribute('aria-hidden','true');
    accessible=el('div','recordDescription');Object.assign(accessible.style,{position:'absolute',width:'1px',height:'1px',overflow:'hidden',clipPath:'inset(50%)'});
    panel.append(liveCanvas,accessible);
    const actions=el('div','homeActions');Object.assign(actions.style,{display:'grid',gridTemplateColumns:'1.6fr 1fr 1fr',flex:'0 0 auto'});
    actions.append(button(tr(c,'smoke'),()=>active.smoke(),'primary'),button(tr(c,'undo'),()=>active.undo()),button('🏆 '+tr(c,'trophies'),()=>trophies(active)));
    for(const b of actions.children){b.style.border='1px solid #a9b5a5';b.style.minWidth='0'}
    page.append(panel,actions);host.replaceChildren(page);lastPaint='';tick(c);
    if(window.ResizeObserver){observer=new ResizeObserver(()=>active&&mountedPage==='home'&&tick(active));observer.observe(panel)}
  }
  function awardName(key,lang){
    const rank=Records.milestones.indexOf(key);
    const names=lang==='ja'
      ? ['ブロンズメダル','シルバーメダル','ゴールドメダル','ゴールドトロフィー','プラチナトロフィー','ダイヤモンドトロフィー','オーロラトロフィー','ロイヤルクラウントロフィー','エンジェル']
      : ['Bronze Medal','Silver Medal','Gold Medal','Gold Trophy','Platinum Trophy','Diamond Trophy','Aurora Trophy','Royal Crown Trophy','Angel'];
    return names[rank<5?0:rank<11?1:rank<16?2:rank-13];
  }
  function awardIcon(key,lang,size=32,earned=true){
    const icon=el('img','awardIcon');
    icon.src='/awards/'+key+'.webp';
    icon.alt=awardName(key,lang)+' · '+Records.awardLabel(key,lang);
    icon.width=size;icon.height=size;icon.decoding='async';
    icon.style.cssText='vertical-align:middle;object-fit:contain;flex:none;'+(earned?'':'filter:grayscale(1);opacity:.32');
    return icon;
  }
  function celebrateAngel(c){
    style();
    const root=sheet(c,tr(c,'hallOfFame'));if(!root)return;
    root.classList.add('angelCelebration');
    const name=el('strong','',awardName('72m',c.lang));
    root.append(awardIcon('72m',c.lang,216),name,el('p','',Records.awardLabel('72m',c.lang)));
  }
  function trophies(c){
    const root=sheet(c,tr(c,'trophies'));if(!root)return;
    const list=el('div','trophyList');list.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;max-height:55dvh;overflow-y:auto;overscroll-behavior:contain';
    for(const award of c.stats.trophies){
      if(award.key==='72m'&&!award.at)continue;
      const v={at:award.at,name:awardName(award.key,c.lang),duration:Records.awardLabel(award.key,c.lang)};
      const card=el('div','goalCard');card.style.cssText='text-align:center;padding:10px;min-width:0;background:#fffaf0';
      card.append(awardIcon(award.key,c.lang,84,!!v.at),el('strong','',v.duration),el('small','',v.name));
      if(v.at){const date=el('small','',new Intl.DateTimeFormat(c.lang,{dateStyle:'medium',timeStyle:'short'}).format(new Date(v.at)));date.style.display='block';card.append(date);if(c.config?.sharing!==false&&c.config?.share!==false)card.append(button(tr(c,'share'),()=>share(c,v.name+' · '+v.duration,award.key)))}
      list.append(card);
    }root.append(list);
    const history=(c.s.history||[]).filter(e=>e.kind==='best'||e.kind==='goal').slice().reverse();
    if(history.length){
      const more=el('details');more.append(el('summary','',tr(c,'best')+' · '+tr(c,'goal')));
      for(const e of history){
        const date=new Intl.DateTimeFormat(c.lang,{dateStyle:'medium',timeStyle:'short'}).format(e.at);
        more.append(el('p','',date+' · '+(e.kind==='best'?tr(c,'bestReached'):tr(c,'goalReached')+' · '+e.name)))
      }
      root.append(more)
    }
  }
  function phrase(c,kind,index,trophy){
    const lines=window.HLang?.phrases?.(c.lang,kind)||[];
    const dict={days:fmt(c,Math.floor(c.stats.seconds/86400)),saved:c.money(c.stats.saved),goal:c.s.goal?.name||tr(c,'goal'),best:period(c,c.stats.best),reduction:c.stats.reductionReady===false?tr(c,'calculating'):new Intl.NumberFormat(c.lang,{style:'percent',maximumFractionDigits:1}).format((c.stats.reduction||0)/100),trophy:trophy||'',avoided:fmt(c,c.stats.count)};
    const row=lines[index%Math.max(1,lines.length)]||tr(c,'streak')+' '+dict.days+' '+tr(c,'days');
    const text=String(row).replace(/\{(\w+)\}/g,(m,k)=>dict[k]??m);
    return text+'\n'+tr(c,'appName')+' #ひと息貯金'+(safeURL(c.config?.downloadURL)?'\n'+safeURL(c.config.downloadURL):'');
  }
  async function awardSnapshot(c,key,label){
    const canvas=el('canvas');canvas.width=640;canvas.height=640;
    const g=canvas.getContext('2d'),image=awardIcon(key,c.lang,400);
    // A failed decode (missing file, unsupported format) must not
    // lose the whole snapshot: only draw the icon when it actually
    // decoded, and fall back to a drawn medallion otherwise — the
    // same complete/naturalWidth guard draw() uses for scene art.
    try{await decodeImage(image)}catch{/* Fall through to the medallion. */}
    g.fillStyle='#fcf9f0';g.fillRect(0,0,640,640);
    if(image.complete&&image.naturalWidth){
      g.drawImage(image,120,35,400,400);
    }else{
      g.beginPath();g.arc(320,235,150,0,Math.PI*2);g.fillStyle='#f3d98b';g.fill();g.lineWidth=6;g.strokeStyle='#c9a227';g.stroke();
      g.beginPath();g.arc(320,235,118,0,Math.PI*2);g.lineWidth=2;g.stroke();
      fit(g,'♛',320,215,200,110,'#8a6d1d',750);
      fit(g,awardName(key,c.lang),320,300,260,30,'#8a6d1d',700);
    }
    fit(g,tr(c,'appName'),320,485,520,30);
    fit(g,label,320,549,560,27);
    return canvas;
  }
  async function share(c,trophy,awardKey){
    if(c.config?.sharing===false||c.config?.share===false||c.config?.flags?.share===false||c.config?.flags?.sns===false)return;
    let frozen;
    try{frozen=awardKey?await awardSnapshot(c,awardKey,trophy):snap(c)}
    catch{c.notify?.(tr(c,'imageFailed'));return}
    // Pad to story size 9:16 (1080x1920) full-screen, contain so nothing crops.
    try{const pad=document.createElement('canvas');pad.width=1080;pad.height=1920;const pg=pad.getContext('2d');pg.fillStyle='#fcf9f0';pg.fillRect(0,0,1080,1920);const sc=Math.min(1080/frozen.width,1920/frozen.height);const dw=frozen.width*sc,dh=frozen.height*sc;pg.drawImage(frozen,(1080-dw)/2,(1920-dh)/2,dw,dh);frozen=pad}catch{}
    const root=sheet(c,tr(c,'share'));if(!root)return;
    const frozenCtx={...c,s:{...c.s},stats:{...c.stats}};
    let kind=trophy?'trophy':c.s.goal&&c.stats.progress>=100?'goal':(c.stats.priorBest>0&&c.stats.seconds>=c.stats.priorBest)?'best':c.stats.total>0&&c.stats.reductionReady&&c.stats.reduction>0?'reduction':c.stats.saved>0?'savings':'streak';
    let index=Math.floor(Math.random()*6);const opts=el('select');opts.setAttribute('aria-label',tr(c,'share'));
    for(const [k,n] of [['image','shareImage'],['text','shareText']])opts.add(new Option(tr(c,n),k));
    const preview=el('img');preview.alt=tr(c,'preview');preview.style.cssText='width:100%;max-height:32dvh;object-fit:contain;border-radius:12px';
    let blob=null,file=null;
    try{preview.src=frozen.toDataURL('image/png');frozen.toBlob(b=>{blob=b;if(b){try{file=new File([b],'hitoiki.png',{type:'image/png'})}catch{file=null}}},'image/png')}catch{opts.options[0].disabled=true;opts.value='text'}
    const msg=el('textarea');msg.rows=3;msg.setAttribute('aria-label',tr(c,'shareText'));msg.value=phrase(frozenCtx,kind,index,trophy);
    const links=el('div','actions');
    const nativeMedia=globalThis.hitoikiNative||globalThis.Capacitor?.Plugins?.HitoikiMedia;
    const isIOS=globalThis.Capacitor?.getPlatform?.()==='ios';
    let imageSaved=false;
    const dl=button(tr(c,nativeMedia||isIOS?'save':'download'),async()=>{
      if(isIOS&&typeof nativeMedia?.saveImage!=='function'){dl.textContent='⚠ '+tr(c,'imagePluginUnavailable');c.notify?.(tr(c,'imagePluginUnavailable'));return}
      if(!nativeMedia){const a=el('a');a.href=preview.src;a.download='hitoiki.png';a.click();return}
      if(dl.disabled||imageSaved)return;
      dl.disabled=true;
      if(isIOS)dl.textContent=tr(c,'save')+'…';
      try{
        // iOS only: a 1080x1920 PNG data URL can be several MB across
        // the Capacitor bridge. JPEG keeps the same story size with a
        // much smaller payload. Android keeps the existing PNG path.
        const image=isIOS?frozen.toDataURL('image/jpeg',0.92):preview.src;
        await nativeMedia.saveImage({image});
        imageSaved=isIOS;
        dl.textContent='✓ '+tr(c,'imageSaved');
        c.notify?.(tr(c,'imageSaved'));
        if(!isIOS)setTimeout(()=>{dl.textContent=tr(c,'save')},3000);
      }catch(e){
        const message=String(e?.message||e||'');
        const errorKey=!isIOS?(message==='photoPermission'?'imagePermission':'imageFailed')
          :message==='photoPermissionRestricted'?'imagePermissionRestricted'
          :message==='photoPermissionDeniedSettingsFailed'?'imagePermissionSettingsFailed'
          :message.startsWith('photoPermission')?'imagePermission'
          :/not implemented|plugin.*unavailable|HitoikiMedia/i.test(message)?'imagePluginUnavailable':'imageFailed';
        // The toast can sit behind this sheet, so on iOS the button
        // itself carries the result. While Photos permission is off,
        // every save press shows this guidance again (and the native
        // side opens Settings); once permitted it never appears.
        if(isIOS)dl.textContent='⚠ '+tr(c,errorKey);
        c.notify?.(tr(c,errorKey));
      }
      finally{dl.disabled=imageSaved}
    });
    const copy=button(tr(c,'copy'),async()=>{try{await navigator.clipboard.writeText(msg.value);copy.textContent='✓ '+tr(c,'copy')}catch{msg.focus();msg.select();document.execCommand('copy')}});
    const post=button(tr(c,'share'),async()=>{
      if(post.disabled)return;
      const addingImage=opts.value==='image';
      if(nativeMedia){
        post.disabled=true;
        try{
          const result=await nativeMedia.share({text:msg.value,...(addingImage?{image:isIOS?frozen.toDataURL('image/jpeg',0.92):preview.src}:{})});
          if(result?.completed){c.close();c.shared?.('native')}
        }catch(e){if(e.name!=='AbortError')c.notify?.(tr(c,'shareUnavailable'))}
        finally{post.disabled=false}
        return;
      }
      if(!navigator.share||addingImage&&(!file||!navigator.canShare?.({files:[file]}))){
        if(addingImage)c.notify?.(tr(c,'shareUnavailable'));
        else copy.click();
        return;
      }
      try{await navigator.share(addingImage?{text:msg.value,files:[file]}:{text:msg.value});c.close();c.shared?.('native')}catch(e){if(e.name!=='AbortError')c.notify?.(tr(c,'shareUnavailable'))}
    },'primary');
    for(const [label,base] of [['X','https://twitter.com/intent/tweet?text='],['LINE','https://line.me/R/share?text='],['Threads','https://www.threads.net/intent/post?text=']]){
      links.append(button(label,()=>{c.shared?.('external');window.open(base+encodeURIComponent(msg.value),'_blank','noopener,noreferrer');c.close()}))
    }
    const adjust=()=>{preview.hidden=dl.hidden=opts.value!=='image';links.hidden=!!nativeMedia||opts.value==='image'};opts.onchange=adjust;adjust();
    root.append(opts,preview,msg,button(tr(c,'anotherText'),()=>{index++;msg.value=phrase(frozenCtx,kind,index,trophy)}),post,dl,copy,links);
  }
  const MAX_PIXELS=40000000,MAX_SIDE=12000;
  // Read pixel dimensions from the file header (PNG/JPEG/WebP) without
  // decoding, so oversized images are rejected before a full decode.
  async function readImageSize(file){
    try{
      const head=new Uint8Array(await file.slice(0,65536).arrayBuffer());
      const u32be=o=>((head[o]<<24)|(head[o+1]<<16)|(head[o+2]<<8)|head[o+3])>>>0;
      const u16be=o=>(head[o]<<8)|head[o+1];
      if(head.length>=24&&head[0]===0x89&&head[1]===0x50&&head[2]===0x4e&&head[3]===0x47)return{width:u32be(16),height:u32be(20)};
      if(head.length>=4&&head[0]===0xff&&head[1]===0xd8){
        let o=2;
        while(o+9<head.length){
          if(head[o]!==0xff){o++;continue}
          const marker=head[o+1];
          if(marker>=0xc0&&marker<=0xcf&&marker!==0xc4&&marker!==0xc8&&marker!==0xcc)return{width:u16be(o+7),height:u16be(o+5)};
          const len=u16be(o+2);if(len<2)break;o+=2+len;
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
    const cv=document.createElement('canvas');
    if(!source){
      const image=new Image(),url=URL.createObjectURL(file);
      try{
        image.src=url;await decodeImage(image);
        width=image.naturalWidth;height=image.naturalHeight;
        if(!width||!height)throw new Error('image');
        if(width*height>MAX_PIXELS||Math.max(width,height)>MAX_SIDE)throw new Error('imageTooLarge');
        const k=Math.min(1,maxSide/Math.max(width,height));
        cv.width=Math.max(1,Math.round(width*k));cv.height=Math.max(1,Math.round(height*k));
        cv.getContext('2d').drawImage(image,0,0,cv.width,cv.height);
        return cv;
      }finally{URL.revokeObjectURL(url)}
    }
    const k=Math.min(1,maxSide/Math.max(width,height));
    cv.width=Math.max(1,Math.round(width*k));cv.height=Math.max(1,Math.round(height*k));
    cv.getContext('2d').drawImage(source,0,0,cv.width,cv.height);
    closeSource();
    return cv;
  }
  async function compress(file){
    if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024)throw new Error('JPG / PNG / WebP · 15 MB');
    const cv=await scaledCanvas(file,720);
    const g=cv.getContext('2d');
    const out=document.createElement('canvas');out.width=cv.width;out.height=cv.height;
    const og=out.getContext('2d');og.fillStyle='#fff';og.fillRect(0,0,out.width,out.height);og.drawImage(cv,0,0);
    let quality=.84,data;do{data=out.toDataURL('image/jpeg',quality);quality-=.12}while(data.length>215000&&quality>=.3);
    return data;
  }
  function editGoal(c,proposed){
    const initial=proposed||c.s.goal||{},root=sheet(c,tr(c,'editGoal'));if(!root)return;
    const form=el('form','stack');
    const input=(k,type,value)=>{const l=el('label','field',tr(c,k)),n=el('input');n.type=type;n.value=value??'';l.append(n);form.append(l);return n};
    const name=input('goalName','text',initial.name);name.required=true;name.maxLength=80;
    const amount=input('goalAmount','number',initial.amount);amount.step='any';amount.min='0.000001';amount.max='1000000000000';amount.required=true;
    let photo=safeURL(initial.photo,true),generation=0;
    const file=input('goalPhoto','file');file.accept='image/png,image/jpeg,image/webp';
    const preview=el('img');preview.style.cssText='max-width:100%;max-height:110px;object-fit:contain';preview.alt=tr(c,'goalPhoto');
    const remove=button(tr(c,'removePhoto'),()=>{generation++;photo='';file.value='';showPhoto();save.disabled=false});
    function showPhoto(){preview.hidden=remove.hidden=!photo;if(photo)preview.src=photo;else preview.removeAttribute('src')}
    const save=el('button','primary',tr(c,'save'));save.type='submit';
    const error=el('small','muted');error.setAttribute('role','alert');
    file.onchange=async()=>{if(!file.files[0])return;const job=++generation;save.disabled=true;error.textContent='';try{const next=await compress(file.files[0]);if(job===generation){photo=next;showPhoto()}}catch(e){if(job===generation)error.textContent=e.message==='imageTooLarge'?tr(c,'imageTooLarge'):e.message}finally{if(job===generation)save.disabled=false}};
    form.onsubmit=async e=>{e.preventDefault();if(!form.reportValidity()||save.disabled)return;const n=name.value.trim();if(!n){name.focus();return}save.disabled=true;
      try{await c.setGoal({name:n,amount:Number(amount.value),photo});c.close();c.rerender?.()}catch(e){error.textContent=e.message;save.disabled=false}};
    showPhoto();form.append(preview,remove,error,save);root.append(form);
  }
  let rewardLive;
  function updateReward(c,r=rewardLive){
    if(!r)return;
    const g=c.s.goal,s=c.stats;if(r.balance)r.balance.textContent=c.money(s.saved);
    if(!g||!r.pct)return;
    const prog=Math.max(0,Number(s.progress)||0),current=Math.max(0,s.saved);
    const goalAmount=Number.isFinite(s.goalAmount)&&s.goalAmount>0?s.goalAmount:g.amount;
    r.achieved.textContent=tr(c,'currentAmount')+'  '+c.money(current);
    r.pct.textContent=fmt(c,prog,1)+'%';r.bar.style.width=Math.min(100,prog)+'%';
    r.track.setAttribute('aria-valuenow',String(Math.min(100,prog)));
    // Remaining uses the unclamped balance so a deficit adds to the
    // amount still needed, matching the forecast in Records.nextAwards.
    // Displayed savings stay clamped at zero.
    const rawBalance=Number.isFinite(s.savedRaw)?s.savedRaw:current;
    r.left.textContent=tr(c,'remaining')+'  '+c.money(Math.max(0,goalAmount-rawBalance));
  }
  // Match the configured apps by trusted destination, not ad labels.
  // Store identities ignore campaign query parameters / locale paths.
  const OWN_PACKAGES=['jp.abc.phototidy','jp.abc.hitoiki'];
  const OWN_APPLE_IDS=[];
  function promoIdentity(raw){
    if(!raw)return '';
    let u;
    try{u=new URL(raw)}catch{return ''}
    if(u.protocol!=='https:'||u.username||u.password)return '';
    if(u.hostname==='play.google.com'&&u.pathname==='/store/apps/details'){
      const id=u.searchParams.get('id');if(id)return 'play:'+id;
    }
    if(u.hostname==='apps.apple.com'){
      const m=u.pathname.match(/\/id(\d+)(?:[/?#]|$)/);
      if(m)return 'apple:'+m[1];
    }
    u.hash='';return u.href;
  }
  function isOwnAppPromo(a,promos){
    if(!a)return false;
    const identity=promoIdentity(a.url||a.affiliateURL||a.affiliateUrl);
    if(!identity)return false;
    if(OWN_PACKAGES.some(id=>identity==='play:'+id)||OWN_APPLE_IDS.some(id=>identity==='apple:'+id))return true;
    return promos.some(app=>app&&(promoIdentity(app.storeUrl)===identity||promoIdentity(app.iosStoreUrl)===identity||
      (app.package&&identity==='play:'+app.package)));
  }
  function advert(c,a){
    const url=safeURL(a.url||a.affiliateURL||a.affiliateUrl);if(!url||!a.id)return null;
    const ad=el('article','offer'),link=el('a');ad.dataset.format=a.format||'card';link.href=url;link.target='_blank';link.rel='sponsored noopener noreferrer';
    const imageURL=safeURL(a.image||a.imageURL||a.imageUrl,true);
    if(imageURL&&a.format!=='text'){const img=el('img');img.alt='';img.loading='lazy';img.src=imageURL;link.append(img)}
    const title=el('strong','',a.title||a.productName||a.product);title.title=title.textContent;link.append(title);
    if(a.description){const desc=el('small','offerDescription',a.description);desc.title=a.description;link.append(desc)}
    if((a.price!=null&&a.price!=='')||a.priceSource==='rakuten'){
      const priceRow=el('div','offerPriceRow');
      if(a.price!=null&&a.price!==''){let text;try{text=new Intl.NumberFormat(c.lang,{style:'currency',currency:a.currency||c.s.currency}).format(a.price)}catch{text=String(a.price)}priceRow.append(el('div','num',text))}
      if(a.priceSource==='rakuten')priceRow.append(el('small','offerPriceSource',tr(c,a.price==null?'rakutenCheckPrice':'rakutenPrice')));
      link.append(priceRow);
    }
    ad.append(el('span','pr','PR'),link);
    link.onclick=()=>{Promise.resolve(c.api('/api/ad-event',{id:a.id,kind:'click'})).catch(()=>{})};
    ad.append(button(tr(c,'chooseGoal'),()=>editGoal(active,{name:a.productName||a.product||a.title,amount:(!a.currency||a.currency===c.s.currency)?a.price:'',photo:imageURL.startsWith('data:')?imageURL:''}), 'soft'));
    const key=(c.config?.test?.scenario?'test/':'live/')+String(a.id);
    if(!displayedAds.has(key)){displayedAds.add(key);Promise.resolve(c.api('/api/ad-event',{id:a.id,kind:'view'})).catch(()=>displayedAds.delete(key))}
    return ad;
  }
  let selectedOffer='',promoPage=0;
  function offersCarousel(c,items){
    const list=items.filter(a=>a&&a.id&&safeURL(a.url||a.affiliateURL||a.affiliateUrl));
    if(!list.length)return null;
    const root=el('section','offerGrid'),slot=el('div','offerSlot');
    root.append(slot);
    const many=list.length>1,dots=[];
    const previousIndex=list.findIndex(a=>a.id===selectedOffer);
    let index=previousIndex>=0?previousIndex:Math.floor(Math.random()*list.length);
    function show(i){
      index=(i+list.length)%list.length;selectedOffer=list[index].id;
      slot.replaceChildren(advert(c,list[index]));
      dots.forEach((dot,n)=>dot.setAttribute('aria-current',n===index?'true':'false'));
    }
    if(many){
      const controls=el('div','offerControls'),positions=el('div','offerDots');
      const previous=button('‹',()=>show(index-1),'soft'),next=button('›',()=>show(index+1),'soft');
      previous.setAttribute('aria-label',tr(c,'setupBack'));next.setAttribute('aria-label',tr(c,'setupNext'));
      list.forEach((_,i)=>{const dot=button('',()=>show(i),'offerDot');dot.setAttribute('aria-label',(i+1)+' / '+list.length);dots.push(dot);positions.append(dot)});
      controls.append(previous,positions,next);root.append(controls);
      let start,swipedAt=0;
      slot.addEventListener('touchstart',event=>{
        const touch=event.changedTouches[0];start=touch?{x:touch.clientX,y:touch.clientY}:null;
      },{passive:true});
      slot.addEventListener('touchend',event=>{
        const touch=event.changedTouches[0];if(!start||!touch)return;
        const dx=touch.clientX-start.x,dy=touch.clientY-start.y;start=null;
        if(Math.abs(dx)<35||Math.abs(dx)<=Math.abs(dy))return;
        swipedAt=Date.now();show(index+(dx<0?1:-1));
      },{passive:true});
      slot.addEventListener('click',event=>{
        if(Date.now()-swipedAt<320){event.preventDefault();event.stopImmediatePropagation()}
      },true);
    }
    show(index);return root;
  }
  function mountedRewards(host,c,capture=false){
    const page=el('section','rewards');const goal=el('section','goalCard'),header=el('div','between');
    header.append(el('h2','',tr(c,'goal')));if(!capture)header.append(button('✎ '+tr(c,'editGoal'),()=>editGoal(active),'soft'));
    goal.append(header);const fields={};let g=c.s.goal;
    if(g&&g.amount>0){
      const content=el('div','rewardGoalContent'),details=el('div','rewardGoalDetails');
      const title=el('h3','',g.name);title.style.cssText='white-space:nowrap;overflow:hidden;text-overflow:ellipsis';title.title=g.name;details.append(title);
      const photo=safeURL(g.photo,true);if(photo){const img=el('img');img.alt=g.name;img.src=photo;content.classList.add('hasPhoto');content.append(img)}
      details.append(el('p','',tr(c,'goalAmount')+'  '+c.money(Number.isFinite(c.stats.goalAmount)&&c.stats.goalAmount>0?c.stats.goalAmount:g.amount)));
      const achieved=el('p'),pct=el('strong','num'),bar=el('i'),track=el('div','progress'),left=el('p');
      track.setAttribute('role','progressbar');track.setAttribute('aria-label',tr(c,'progress'));track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','100');track.append(bar);
      const row=el('div','between');row.append(achieved,pct);details.append(row,track,left);content.append(details);goal.append(content);Object.assign(fields,{achieved,pct,bar,track,left});
    }page.append(goal);
    if(!capture){
      // PR (affiliate products) and おすすめアプリ (our own apps) are
      // separate sections: PR first, recommended apps below it.
      // Affiliate ads appear only for confirmed free users, and our
      // own app promos never mix into the PR carousel.
      const rawPromos=typeof c.appsPromos==='function'?c.appsPromos():[];
      const promos=Array.isArray(rawPromos)?rawPromos.filter(Boolean):[];
      if(c.entitlementState==='free'&&!c.paid){
        const rows=typeof c.appliedAds==='function'?c.appliedAds():[];
        const ads=Array.isArray(rows)?rows.filter(a=>a&&!isOwnAppPromo(a,promos)):[];
        if(Array.isArray(ads)&&ads.length){
          const carousel=offersCarousel(c,ads);if(carousel)page.append(carousel);
        }
      }
      if(Array.isArray(promos)&&promos.length){
        const section=el('section','appsPromoSection');
        section.append(el('h2','',tr(c,'recommendedApps')));
        const list=el('div','appsPromoList'),cards=[];
        const promoPlatform=globalThis.Capacitor?.getPlatform?.()||'android';
        for(const app of promos){
          // Android -> Google Play, iPhone -> App Store. Empty link for
          // this platform means unpublished there: show it, do not open.
          const url=safeURL(promoPlatform==='ios'?app.iosStoreUrl:app.storeUrl);
          const link=url?el('a','appsPromoRow'):el('div','appsPromoRow appsPromoUnpublished');
          if(url){link.href=url;link.target='_blank';link.rel='noopener noreferrer';
            link.setAttribute('aria-label',tr(c,'viewApp')+' · '+app.name);}
          else link.setAttribute('aria-label',app.name+' · '+tr(c,'storeUnpublished'));
          const iconURL=safeURL(app.iconUrl,true);
          if(iconURL){
            const icon=el('img');icon.alt='';icon.loading='lazy';icon.referrerPolicy='no-referrer';icon.src=iconURL;
            icon.addEventListener('error',()=>icon.remove(),{once:true});link.append(icon);
          }
          const text=el('span');text.append(el('strong','',app.name));
          if(app.label)text.append(el('small','',app.label));
          if(!url)text.append(el('small','appsPromoUnpublishedLabel',(promoPlatform==='ios'?'App Store ':'Google Play ')+tr(c,'storeUnpublished')));
          link.append(text);cards.push(link);
        }
        if(cards.length){
          // Three icon-size cards per page; the 4th onward slides in
          // from the right, with PR-style dots below.
          const pages=[];
          for(let i=0;i<cards.length;i+=3){
            const pageEl=el('div','appsPromoPage');
            pageEl.append(...cards.slice(i,i+3));list.append(pageEl);pages.push(pageEl);
          }
          section.append(list);
          if(pages.length>1){
            const controls=el('div','offerControls appsPromoControls'),positions=el('div','offerDots'),dots=[];
            let current=Math.min(promoPage,pages.length-1);
            const mark=()=>dots.forEach((dot,n)=>dot.setAttribute('aria-current',n===current?'true':'false'));
            const go=i=>{
              current=(i+pages.length)%pages.length;promoPage=current;mark();
              list.scrollTo({left:current*list.clientWidth,behavior:'smooth'});
            };
            const previous=button('‹',()=>go(current-1),'soft'),next=button('›',()=>go(current+1),'soft');
            previous.setAttribute('aria-label',tr(c,'setupBack'));next.setAttribute('aria-label',tr(c,'setupNext'));
            pages.forEach((_,i)=>{const dot=button('',()=>go(i),'offerDot');dot.setAttribute('aria-label',(i+1)+' / '+pages.length);dots.push(dot);positions.append(dot)});
            controls.append(previous,positions,next);section.append(controls);mark();
            let ticking=false;
            list.addEventListener('scroll',()=>{
              if(ticking||!list.clientWidth)return;ticking=true;
              requestAnimationFrame(()=>{ticking=false;
                const i=Math.max(0,Math.min(pages.length-1,Math.round(list.scrollLeft/list.clientWidth)));
                if(i!==current){current=i;promoPage=i;mark()}
              });
            },{passive:true});
            let start,swipedAt=0;
            list.addEventListener('touchstart',event=>{
              const touch=event.changedTouches[0];start=touch?{x:touch.clientX,y:touch.clientY}:null;
            },{passive:true});
            list.addEventListener('touchend',event=>{
              const touch=event.changedTouches[0];if(!start||!touch)return;
              const dx=touch.clientX-start.x,dy=touch.clientY-start.y;start=null;
              if(Math.abs(dx)>=35&&Math.abs(dx)>Math.abs(dy))swipedAt=Date.now();
            },{passive:true});
            list.addEventListener('click',event=>{
              if(Date.now()-swipedAt<320){event.preventDefault();event.stopImmediatePropagation()}
            },true);
            if(current)requestAnimationFrame(()=>{list.scrollLeft=current*list.clientWidth});
          }
          page.append(section);
        }
      }
    }
    host.replaceChildren(page);if(!capture)rewardLive=fields;updateReward(c,fields);
  }
  async function rewardScreenshot(c){
    const {default:paint}=await import('/vendor/html2canvas.js');
    style();
    const frame=el('div'),heading=el('header','appHead'),content=el('div');
    frame.setAttribute('aria-hidden','true');
    frame.style.cssText='position:fixed;top:0;left:-10000px;background:#faf6ed;padding:0 var(--gutter) var(--gutter);pointer-events:none';
    const appEl=document.querySelector('#app');
    frame.style.width=(appEl?appEl.getBoundingClientRect().width:window.innerWidth)+'px';
    heading.style.justifyContent='center';
    heading.append(el('h1','title',tr(c,'rewards')));
    frame.append(heading,content);
    document.body.append(frame);
    try{
      mountedRewards(content,c,true);
      content.firstChild.style.height='auto';
      await Promise.all(Array.from(content.querySelectorAll('img'),img=>decodeImage(img).catch(()=>{})));
      const canvas=await paint(frame,{backgroundColor:'#faf6ed',scale:2,logging:false,
        ignoreElements:node=>node.id==='app'||node.tagName==='DIALOG'});
      return canvas.toDataURL('image/png');
    }finally{frame.remove()}
  }
  function render(host,page,c){
    style();observer?.disconnect();observer=null;active=c;liveCanvas=null;lastPaint='';
    if(page!==mountedPage){displayedAds.clear()}
    rewardLive=null;mountedPage=page;
    if(page==='home'){selectedOffer='';mountedHome(host,c);}else if(page==='rewards'||page==='reward'){mountedPage='rewards';mountedRewards(host,c)}
  }
  window.Life={awardName,awardIcon,celebrateAngel,render,tick,screenshot,rewardScreenshot,share,trophies,editGoal};
})();

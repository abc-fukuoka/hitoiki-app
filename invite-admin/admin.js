'use strict';
(()=>{
 const $=id=>document.getElementById(id),empty=()=>({schemaVersion:1,algorithm:'SHA-256',codes:[]});
 const jst=9*3600000,day=86400000;
 function expires(type,amount,end,now){
  if(type==='lifetime')return null;
  if(type==='date'){
   if(!/^\d{4}-\d\d-\d\d$/.test(end))throw Error('有効期限を指定してください。');
   const start=Date.parse(end+'T00:00:00.000Z');
   if(!Number.isFinite(start)||new Date(start).toISOString().slice(0,10)!==end)throw Error('有効期限が正しくありません。');
   const result=start-jst+day;if(result<=now)throw Error('有効期限は未来の日付にしてください。');
   return new Date(result).toISOString();
  }
  if(!['days','months'].includes(type)||!Number.isInteger(amount)||amount<1||amount>(type==='days'?3650:120))throw Error('期間を正しく入力してください。');
  if(type==='days')return new Date(now+amount*day).toISOString();
  const d=new Date(now+jst),original=d.getUTCDate();
  d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+amount);
  const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
  d.setUTCDate(Math.min(original,last));return new Date(d.getTime()-jst).toISOString();
 }
 globalThis.InviteAdmin=Object.freeze({expires});
 if(typeof document==='undefined')return;
 let data=null,dirty=false,busy=false;
 const status=v=>{$('status').textContent=v};
 const showDate=ms=>new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'medium',timeStyle:'short'}).format(new Date(ms));
 function hide(){ $('plain').textContent='';$('newCode').hidden=true }
 function setBusy(value){busy=value;$('fields').disabled=value||!data;$('save').disabled=value||!data;$('load').disabled=$('file').disabled=$('empty').disabled=value}
 function render(){
  $('rows').replaceChildren();
  for(const r of data?.codes||[]){
   const tr=document.createElement('tr');
   const expired=r.type==='fixed'&&Date.parse(r.expiresAt)<=Date.now();
   for(const value of [r.id+' / '+r.hash.slice(0,10)+'…',r.apps.join(', '),r.type==='lifetime'?'期限なし':showDate(r.expiresAt),!r.enabled?'停止中':expired?'期限切れ':'有効']){
    const td=document.createElement('td');td.textContent=value;tr.append(td);
   }
   const cell=document.createElement('td'),button=document.createElement('button');
   button.textContent=r.enabled?'停止':'再有効化';button.disabled=!r.enabled&&expired;
   button.onclick=()=>{if(busy)return;r.enabled=!r.enabled;dirty=true;render();status('変更済み。書き出して会社サイトに公開してください。')};
   cell.append(button);tr.append(cell);$('rows').append(tr);
  }
  setBusy(busy);
 }
 function replace(raw){
  HitoikiInvite.registry(raw);
  // Only schema fields are copied. Unknown fields (including any accidental
  // plaintext metadata) are never written to a public registry.
  const doc=JSON.parse(raw);data={...empty(),codes:doc.codes.map(r=>({id:r.id,hash:r.hash,enabled:r.enabled,apps:r.apps,type:r.type,issuedAt:r.issuedAt,expiresAt:r.expiresAt}))};
  dirty=false;hide();render();status(data.codes.length+'件読み込みました。');
 }
 const confirmDiscard=()=>!dirty||window.confirm('未公開の変更を破棄しますか？');
 $('load').onclick=async()=>{
  if(busy||!confirmDiscard())return;
  setBusy(true);try{
   const res=await fetch('https://abc-fukuoka.github.io/invite-codes.json?v='+crypto.randomUUID(),{cache:'no-store',signal:AbortSignal.timeout(10000),credentials:'omit',redirect:'error'});
   if(!res.ok)throw Error('会社サイトのJSONが取得できません。');
   replace(await res.text());
  }catch(e){status('読み込み失敗：'+e.message)}finally{setBusy(false)}
 };
 $('file').onchange=async()=>{
  const f=$('file').files[0];if(!f||busy||!confirmDiscard()){$('file').value='';return}
  setBusy(true);try{if(f.size>262144)throw Error('JSONが大きすぎます。');replace(await f.text())}catch(e){status('読み込み失敗：'+e.message)}finally{setBusy(false);$('file').value=''}
 };
 $('empty').onclick=()=>{if(busy||!confirmDiscard()||!window.confirm('既存の公開一覧がない初回のみ使用してください。空の一覧を作成しますか？'))return;replace(JSON.stringify(empty()));dirty=true};
 function preview(){
  const type=$('type').value;$('duration').hidden=!['days','months'].includes(type);$('endbox').hidden=type!=='date';
  $('amountLabel').textContent=type==='days'?'日数':'月数';$('amount').max=type==='days'?'3650':'120';
  $('amount').required=!$('duration').hidden;$('end').required=!$('endbox').hidden;
  try{const end=expires(type,Number($('amount').value),$('end').value,Date.now());$('preview').textContent=end?'発行から '+showDate(end)+' まで（終了時刻は含まない）':'期限なし・停止するまで有効'}catch{$('preview').textContent='有効期限を入力してください。'}
 }
 for(const id of ['type','amount','end'])$(id).addEventListener('input',preview);
 $('form').onsubmit=async e=>{
  e.preventDefault();if(!data||busy)return;
  setBusy(true);try{
   const apps=[...new Set($('apps').value.trim().split(/[,\s]+/).filter(Boolean))];
   if(!apps.length||apps.some(a=>! /^[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+$/.test(a)))throw Error('アプリIDが正しくありません。');
   if(data.codes.length>=1000)throw Error('上限1000件に達しました。');
   const now=Date.now(),end=expires($('type').value,Number($('amount').value),$('end').value,now);
   const code='MUSE-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
   const r={id:crypto.randomUUID(),hash:await HitoikiInvite.hash(code),enabled:true,apps,type:end?'fixed':'lifetime',issuedAt:new Date(now).toISOString(),expiresAt:end};
   const next={...data,codes:[...data.codes,r]};HitoikiInvite.registry(JSON.stringify(next));data=next;dirty=true;
   $('plain').textContent=code;$('newCode').hidden=false;render();status('コードを発行しました。書き出して会社サイトに公開してください。');
  }catch(e){status('発行失敗：'+e.message)}finally{setBusy(false)}
 };
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('plain').textContent);status('コードをコピーしました。')}catch{status('コードを選択して手動でコピーしてください。')}};
 $('hide').onclick=hide;
 $('save').onclick=()=>{
  if(!data||busy)return;
  try{
   const raw=JSON.stringify(data,null,2)+'\n';HitoikiInvite.registry(raw);
   const url=URL.createObjectURL(new Blob([raw],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='invite-codes.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
   status('書き出しました。会社サイトの invite-codes.json を更新してください（公開は未実施）。');
  }catch(e){status('書き出し失敗：'+e.message)}
 };
 window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
 preview();
})();

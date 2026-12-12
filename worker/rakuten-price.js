const endpoint='https://openapi.rakuten.co.jp/ichibams/api/IchibaItem/Search/20260701';
const refreshMs=60*60*1000;
const validCode=/^[a-z0-9_-]+:[a-z0-9_-]+$/i;

export function rakutenItemCode(link){
 try{
  let url=new URL(link);
  if(url.protocol!=='https:')return null;
  if(url.hostname==='hb.afl.rakuten.co.jp')url=new URL(url.searchParams.get('pc'));
  if(url.protocol!=='https:'||url.hostname!=='item.rakuten.co.jp')return null;
  const [,shop,item]=url.pathname.match(/^\/([^/]+)\/([^/]+)\/?$/)||[];
  const code=shop+':'+item;
  return shop&&code.length<=130&&validCode.test(code)?code:null;
 }catch{return null}
}

async function currentPrice(db,env,origin,code,now){
 const record=await db.prepare('SELECT price,checked_at,next_attempt FROM rakuten_prices WHERE item_code=?').bind(code).first();
 if(record&&record.next_attempt>now)return record.checked_at>now-refreshMs?record.price:null;
 const claim=await db.prepare(`INSERT INTO rakuten_prices(item_code,next_attempt) VALUES(?,?)
    ON CONFLICT(item_code) DO UPDATE SET next_attempt=excluded.next_attempt WHERE rakuten_prices.next_attempt<=?
    RETURNING item_code`).bind(code,now+refreshMs,now).first();
 if(!claim)return null;
 const url=new URL(endpoint);
 url.search=new URLSearchParams({applicationId:env.RAKUTEN_APPLICATION_ID,itemCode:code,formatVersion:'2',elements:'itemCode,itemPrice,availability',hits:'1'}).toString();
 try{
  const response=await fetch(url,{headers:{accessKey:env.RAKUTEN_ACCESS_KEY,Origin:origin,Referer:origin+'/'},redirect:'error',signal:AbortSignal.timeout(2500)});
  if(!response.ok)return null;
  const data=await response.json();
  const item=(data.items||[]).map(row=>row.item||row).find(row=>row.itemCode===code&&Number(row.availability)===1);
  const price=item?.itemPrice;
  if(!Number.isSafeInteger(price)||price<=0)return null;
  await db.prepare('UPDATE rakuten_prices SET price=?,checked_at=? WHERE item_code=?').bind(price,now,code).run();
  return price;
 }catch{return null}
}

export async function applyRakutenPrices(ads,db,env,origin,now){
 if(!env.RAKUTEN_APPLICATION_ID||!env.RAKUTEN_ACCESS_KEY)return ads;
 const refreshed=new Map();
 return Promise.all(ads.map(async ad=>{
  const code=rakutenItemCode(ad.url);
  if(!code)return ad;
  if(!refreshed.has(code)){
   if(refreshed.size>=3)return {...ad,price:null,priceSource:'rakuten'};
   refreshed.set(code,currentPrice(db,env,origin,code,now).catch(()=>null));
  }
  return {...ad,price:await refreshed.get(code),currency:'JPY',priceSource:'rakuten'};
 }));
}

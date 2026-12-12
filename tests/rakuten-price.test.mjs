import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {applyRakutenPrices,rakutenItemCode} from '../worker/rakuten-price.js';

test('Rakuten price uses the exact affiliate listing and caches successful lookups',async t=>{
 const direct='https://item.rakuten.co.jp/sample/switch2/';
 const affiliate='https://hb.afl.rakuten.co.jp/ichiba/click?pc='+encodeURIComponent(direct);
 assert.equal(rakutenItemCode(affiliate),'sample:switch2');
 assert.equal(rakutenItemCode('https://evil.test/?pc='+encodeURIComponent(direct)),null);
 const store=new DatabaseSync(':memory:');t.after(()=>store.close());
 store.exec(readFileSync(new URL('../drizzle/0005_rakuten_prices.sql',import.meta.url),'utf8'));
 const db={prepare(sql){return {bind(...args){const statement=store.prepare(sql);return {first:()=>statement.get(...args),run:()=>statement.run(...args)}}}}};
 let calls=0;
 t.mock.method(globalThis,'fetch',async (url,opts)=>{
  calls++;
  assert.equal(url.searchParams.get('itemCode'),'sample:switch2');
  assert.equal(opts.headers.accessKey,'test-key');
  return Response.json({items:[{itemCode:'sample:switch2',itemPrice:59480,availability:1}]});
 });
 const ad={url:affiliate,price:60000,currency:'JPY'};
 const now=Date.now(),env={RAKUTEN_APPLICATION_ID:'test-id',RAKUTEN_ACCESS_KEY:'test-key'};
 assert.deepEqual(await applyRakutenPrices([ad],db,{},'https://example.test',now),[ad]);
 for(const at of [now,now+1000]){
  assert.deepEqual(await applyRakutenPrices([ad],db,env,'https://example.test',at),[{...ad,price:59480,priceSource:'rakuten'}]);
 }
 assert.equal(calls,1);
});

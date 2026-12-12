// Local trial ceilings, shared across all visitors to this instance. These conservative
// reservations do not measure an account's unrelated projects, CDN traffic or billing.
export const budgetLimits = Object.freeze({
  requests: 10000, reads: 1500000, writes: 40000, transfer: 256 * 1024 * 1024
});
const dimensions=Object.keys(budgetLimits);
const dayKey = now => new Date(now).toISOString().slice(0,10);
const databaseRecord=(db,sql,...args)=>db.prepare(sql).bind(...args);
const quotaError=()=>Object.assign(new Error('Daily trial capacity reached. The local smoking record remains available.'),{status:503});
function describe(row={},limits=budgetLimits) {
  const totals = Object.fromEntries(dimensions.map(key=>[key,Number(row[key]||0)]));
  const percent=Math.max(...dimensions.map(key=>totals[key]/limits[key]*100));
  const highest=Math.max(row.warning||0,percent>=90?90:percent>=80?80:0);
  return {...totals,date:row.day,limits:{...limits},percent:Math.round(percent*100)/100,
    alerts:highest>=90?[80,90]:highest>=80?[80]:[],estimated:true};
}
export async function budgetState(db,now=Date.now()) {
  const day=dayKey(now);
  return describe(await databaseRecord(db,'SELECT * FROM budget_days WHERE day=?',day).first()||{day});
}

export async function databaseBytes(db) {
  // size_after is included by D1 on run(). Local SQLite adapters can read PRAGMAs.
  const result=await databaseRecord(db,'SELECT 1').run();
  const size=result.meta?.size_after;
  if(Number.isSafeInteger(size)&&size>=0) return size;
  const row=await databaseRecord(db,'SELECT (SELECT page_count FROM pragma_page_count())*(SELECT page_size FROM pragma_page_size()) AS bytes').first();
  if(!Number.isSafeInteger(row?.bytes)||row.bytes<0) throw Error('Database size unavailable.');
  return row.bytes;
}

function allocation(endpoint,method,body) {
  const op=body?.op, admin=endpoint.startsWith('/api/admin')||endpoint.startsWith('/ops/');
  let reads=40,writes=6,transfer=24*1024;
  if(admin){reads=1200;writes=method==='GET'?6:36;transfer=1024*1024;}
  else if(endpoint==='/api/board'){
    const listing=method==='GET';
    reads=listing?380:['post','comment','edit'].includes(op)?320:60;
    writes=listing?5:op==='erase'?60:16;
    transfer=listing?1820*1024:2048;
  } else if(endpoint.includes('media')||endpoint.includes('image')) {
    reads=20;writes=4;transfer=1024*1024;
  }
  const image=!!body?.image || [body?.data?.image,body?.data?.bytes,body?.value?.image].some(v=>typeof v==='string' && v.startsWith('data:'));
  const posting=endpoint==='/api/board'&&(['post','comment','edit'].includes(op));
  const ceiling = image ? 0.8 : posting ? 0.9 : endpoint==='/api/board' && op!=='erase' ? 0.98 : admin || op==='erase' ? 1 : 0.99;
  return {requests:1,reads,writes,transfer,ceiling};
}

export async function reserveBudget(db,{path,method='GET',body=null},now=Date.now()) {
  const day=dayKey(now), endpoint=String(path).split('?')[0], cost=allocation(endpoint,method.toUpperCase(),body);
  // One write statement serializes the limit check with the reservation.
  const max=dimensions.map(k=>Math.floor(budgetLimits[k]*cost.ceiling));
  const totals=dimensions.map((k,i)=>`(budget_days.${k}+excluded.${k})/(${budgetLimits[k]}*1.0)`);
  const fraction='MAX('+totals.join(',')+')';
  const record=await databaseRecord(db,`INSERT INTO budget_days(day,requests,reads,writes,transfer) VALUES(?,?,?,?,?)
     ON CONFLICT(day) DO UPDATE SET requests=requests+excluded.requests,reads=reads+excluded.reads,
       writes=writes+excluded.writes,transfer=transfer+excluded.transfer,
       warning=MAX(warning,CASE WHEN ${fraction}>=0.9 THEN 90 WHEN ${fraction}>=0.8 THEN 80 ELSE 0 END)
     WHERE ${dimensions.map(k=>`budget_days.${k}+excluded.${k}<=?`).join(' AND ')}
     RETURNING *`,day,...dimensions.map(k=>cost[k]),...max).first();
  if(!record) throw quotaError();
  return {...describe(record),reservedTransfer:cost.transfer,reservedReads:cost.reads,reservedWrites:cost.writes,actualReads:0,actualWrites:0};
}

export function applyBudget(config={},snapshot) {
  const result={...config};
  if(!snapshot) return result;
  if(snapshot.percent>=80){result.images=false;result.backgroundUploads=false;result.boardLimit=5;}
  if(snapshot.percent>=90){result.translation=false;result.posts=false;result.comments=false;result.boardLimit=3;}
  if(snapshot.percent>=98) result.board=false;
  return result;
}

// D1 returns rows_read and rows_written for all()/run()/batch(). first() normally
// discards metadata, so use its equivalent first result after all() for these requests.
export function trackBudgetDB(db,reservation) {
  const originals=new WeakMap();
  function observe(result) {
    reservation.actualReads+=Number(result?.meta?.rows_read)||0;
    reservation.actualWrites+=Number(result?.meta?.rows_written)||0;
    return result;
  }
  function wrap(statement) {
    const proxy={
      bind(...values){return wrap(statement.bind(...values));},
      async first(column){
        const r=observe(await statement.all()).results?.[0];
        if(r==null) return null;
        return column==null?r:r[column];
      },
      async all(){return observe(await statement.all());},
      async run(){return observe(await statement.run());}
    };
    originals.set(proxy,statement);
    return proxy;
  }
  return {
    prepare(sql){return wrap(db.prepare(sql));},
    async batch(statements){return (await db.batch(statements.map(s=>originals.get(s)||s))).map(observe);}
  };
}
export async function settleBudget(db,reservation,response) {
  if(!reservation||reservation.settled) return response;
  reservation.settled=true;
  // Retain the estimated transfer for streaming responses without a length header.
  const header=response.headers.get('content-length');
  const length=header!==null && /^\d+$/.test(header) ? Number(header) : NaN;
  const transfer=Number.isSafeInteger(length)?length-reservation.reservedTransfer:0;
  const reads=Math.max(0,reservation.actualReads+3-reservation.reservedReads);
  const writes=Math.max(0,reservation.actualWrites+3-reservation.reservedWrites);
  if(transfer||reads||writes) await databaseRecord(db,'UPDATE budget_days SET transfer=MAX(0,transfer+?),reads=reads+?,writes=writes+? WHERE day=?',transfer,reads,writes,reservation.date).run();
  return response;
}

import tables from './lab-tables.json';

// Each slot has its own tables and triggers, created by the lab-only migration.
// Only server-owned SQL identifiers are rewritten. Data travels as bound parameters.
const names=tables.join('|');
const reference=new RegExp('\\b(FROM|JOIN|INTO|UPDATE|REFERENCES)\\s+('+names+')\\b','gi');
const qualifier=new RegExp('\\b('+names+')(?=\\.)','g');
export const LAB_CAPACITY=32;
const idleLimit=30*86400000;
export function partition(db,slot){
  if(!Number.isInteger(slot)||slot<1||slot>LAB_CAPACITY)throw Error('Invalid test space');
  const prefix='s'+slot+'_';
  return {
    prepare(sql){
      const scoped=sql.replace(reference,(_,keyword,name)=>keyword+' '+prefix+name).replace(qualifier,(_,name)=>prefix+name);
      return db.prepare(scoped)
    },
    batch:statements=>db.batch(statements)
  }
}
const capExpression="COALESCE((SELECT CAST(data AS INTEGER) FROM ops_items WHERE section='trial-capacity' AND id='current'),"+LAB_CAPACITY+")";
export async function labStatus(db){
  return db.prepare('SELECT (SELECT COUNT(*) FROM lab_spaces) AS used,'+capExpression+' AS limitNow,'+LAB_CAPACITY+' AS maximum').first();
}
export async function setLabLimit(db,limit){
  if(!Number.isInteger(limit)||limit<0||limit>LAB_CAPACITY)return false;
  await db.prepare("INSERT INTO ops_items(section,id,data) VALUES('trial-capacity','current',?) ON CONFLICT(section,id) DO UPDATE SET data=excluded.data").bind(String(limit)).run();
  return true;
}
export async function enterSpace(db,visitor,now){
  const saved=await db.prepare('UPDATE lab_spaces SET touched=? WHERE visitor=? RETURNING slot').bind(now,visitor).first();
  if(saved)return partition(db,saved.slot);
  const newSlot=await db.prepare(`WITH RECURSIVE slots(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM slots WHERE n<${LAB_CAPACITY})
    INSERT OR IGNORE INTO lab_spaces(slot,visitor,touched)
    SELECT n,?,? FROM slots WHERE (SELECT COUNT(*) FROM lab_spaces)<${capExpression} AND NOT EXISTS(SELECT 1 FROM lab_spaces WHERE slot=n) ORDER BY n LIMIT 1 RETURNING slot`).bind(visitor,now).first();
  if(newSlot)return partition(db,newSlot.slot);
  const simultaneous=await db.prepare('SELECT slot FROM lab_spaces WHERE visitor=?').bind(visitor).first();
  if(simultaneous)return partition(db,simultaneous.slot);
  const cutoff=now-idleLimit;
  const {used,limitNow}=await labStatus(db);
  const expired=await db.prepare('SELECT slot,visitor FROM lab_spaces WHERE touched<? ORDER BY touched LIMIT 1').bind(cutoff).first();
  if(expired&&used<=limitNow&&limitNow>0){
    const scoped=partition(db,expired.slot), guard=' WHERE EXISTS(SELECT 1 FROM lab_spaces WHERE slot=? AND visitor=? AND touched<?) AND (SELECT COUNT(*) FROM lab_spaces)<='+capExpression+' AND '+capExpression+'>0';
    const statements=[...tables].reverse().map(name=>scoped.prepare('DELETE FROM '+name+guard).bind(expired.slot,expired.visitor,cutoff));
    statements.push(db.prepare('UPDATE lab_spaces SET visitor=?,touched=? WHERE slot=? AND visitor=? AND touched<? AND (SELECT COUNT(*) FROM lab_spaces)<='+capExpression+' AND '+capExpression+'>0').bind(visitor,now,expired.slot,expired.visitor,cutoff));
    const result=await db.batch(statements);
    if(result.at(-1).meta.changes)return scoped
  }
  throw Object.assign(Error('試用枠が満員です。端末内の禁煙記録は引き続き使えます。'),{status:503})
}

'use strict';
const Records=(()=>{
  const DAY=86400000, weeks=[1,3,7,14,21];
  const milestones=['24h','3d','7d','14d','21d',...Array.from({length:11},(_,i)=>(i+1)+'m'),'1y','24m','36m','48m','60m','72m'];
  const legacyKey=/^(?:24h|3d|7d|14d|21d|1y|(?:[1-9][0-9]{0,2}|1[01][0-9]{2}|1200)m)$/;
  function displayAward(key){
    if(milestones.includes(key))return key;
    if(typeof key!=='string'||!legacyKey.test(key))return null;
    const months=parseInt(key,10);
    return milestones[Math.min(21,15+Math.floor(months/12))]??null;
  }
  function awardLabel(key,lang){
    const early={'24h':[24,'hour'],'3d':[3,'day'],'7d':[1,'week'],'14d':[2,'week'],'21d':[3,'week']};
    const months=key==='1y'?12:parseInt(key,10);
    const [value,unit]=early[key]||(months%12===0?[months/12,'year']:[months,'month']);
    return new Intl.NumberFormat(lang,{style:'unit',unit,unitDisplay:'long'}).format(value);
  }
  function fresh(now,lang){return {schema:2,start:now,first:now,lang,currency:'JPY',rates:[{at:now,daily:20,price:600,pack:20}],smokes:[],goal:null,flags:{milestone:true,best:true,goal:true},earned:{},seen:{},history:[],favorites:[],pinned:null,pinnedPhoto:'',font:'normal'}}
  function threshold(at,index){
    if(index<weeks.length)return at+weeks[index]*DAY;
    const key=milestones[index],months=key==='1y'?12:parseInt(key,10);
    const d=new Date(at),day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+months);const end=new Date(d);end.setMonth(end.getMonth()+1,0);d.setDate(Math.min(day,end.getDate()));return +d
  }
  // First index whose timestamp exceeds the cutoff. Smoking and rate histories are ordered.
  function through(rows, cutoff, isRate = false) {
    let lo = 0, hi = rows.length;
    while (lo < hi) {
      const mid = lo + Math.floor((hi - lo) / 2);
      if ((isRate ? rows[mid].at : rows[mid]) <= cutoff) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  function addAwards(earned, start, stop) {
    if (stop - start < DAY) return;
    for (let i = 0; i < milestones.length; i++) {
      const key = milestones[i];
      // A later streak cannot improve an already archived earlier award.
      if (earned[key] <= start) continue;
      const at = threshold(start, i);
      if (at > stop) break;
      earned[key] = Math.min(earned[key] ?? Infinity, at);
    }
  }
  function archive(s, first, end, activeRate) {
    let expected = 0, expectedCost = 0, cost = 0, best = 0, last = s.start;
    for (let i = 0; i < activeRate; i++) {
      const r = s.rates[i];
      const span = Math.max(0, s.rates[i + 1].at - Math.max(s.start, i ? r.at : s.start));
      const quantity = span / DAY * r.daily;
      expected += quantity;
      expectedCost += quantity * r.price / r.pack;
    }
    const earned = {};
    let rateIndex = 0;
    for (let i = first; i < end; i++) {
      const at = s.smokes[i];
      while (s.rates[rateIndex + 1]?.at <= at) rateIndex++;
      const rate = s.rates[rateIndex];
      cost += rate.price / rate.pack;
      best = Math.max(best, at - last);
      addAwards(earned, last, at);
      last = at;
    }
    return {first, end, activeRate, expected, expectedCost, cost, earned, last, best};
  }
  // Callers may reuse a cache for unchanged histories between timer ticks. Reset it on writes.
  function stats(s, now, cache) {
    const first = through(s.smokes, s.start - 1);
    const end = Math.max(first, through(s.smokes, now));
    const activeRate = Math.max(0, through(s.rates, now, true) - 1);
    let a = cache?.archive;
    if (!a || cache.state !== s || a.first !== first || a.end !== end || a.activeRate !== activeRate) {
      a = archive(s, first, end, activeRate);
      if (cache) { cache.state = s; cache.archive = a; }
    }
    const rate = s.rates[activeRate];
    const span = Math.max(0, now - Math.max(s.start, activeRate ? rate.at : s.start));
    const quantity = span / DAY * rate.daily;
    const expected = a.expected + quantity;
    const value = a.expectedCost + quantity * rate.price / rate.pack - a.cost;
    const seconds = Math.floor(Math.max(0, now - a.last) / 1000);
    const priorBest = Math.floor(a.best / 1000);
    const saved = Math.max(0, Math.floor(value * 100 + 0.00001) / 100);
    const earned = {...s.earned};
    // Keep old dates in backups and recover selected milestones from the historical streak.
    for (const [key, at] of Object.entries(s.earned)) {
      if (!legacyKey.test(key) || milestones.includes(key)) continue;
      const months = parseInt(key, 10);
      if (months <= 12) continue;
      const cap=milestones.indexOf(displayAward(key));
      for (let i=0;i<=cap;i++) earned[milestones[i]] ??= at;
    }
    for (const [key, at] of Object.entries(a.earned)) earned[key] = Math.min(earned[key] ?? Infinity, at);
    addAwards(earned, a.last, now);
    const day = new Date(now); day.setHours(0, 0, 0, 0);
    const total = end - first;
    return {
      seconds, best: Math.max(priorBest, seconds), priorBest, toBest: Math.max(0, priorBest - seconds),
      saved, count: Math.max(0, Math.floor(expected - total + 1e-8)),
      average: now > s.start ? total * DAY / (now - s.start) : 0,
      reduction: expected ? 100 * (expected - total) / expected : 0,
      today: Math.max(0, end - Math.max(first, through(s.smokes, +day - 1))), total,
      progress: s.goal ? Math.max(0, saved / s.goal.amount * 100) : 0,
      trophies: milestones.map(key => ({key, at: earned[key] ?? null})), earned, last: a.last
    };
  }
  const validDate=(n,now)=>Number.isSafeInteger(n)&&n>=0&&n<=now;
  function validated(input,now,langs){
    const s=input,ok=(v)=>{if(!v)throw Error('Invalid backup')},bounded=(v,max)=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=max;
    ok(s?.schema===2&&validDate(s.start,now)&&validDate(s.first,now)&&langs.includes(s.lang)&&/^[A-Z]{3}$/.test(s.currency));
    ok(Array.isArray(s.rates)&&s.rates.length>0&&s.rates.length<=10000&&s.rates.every((r,i)=>validDate(r.at,now)&&(!i||r.at>=s.rates[i-1].at)&&bounded(r.daily,1000)&&bounded(r.price,1e8)&&bounded(r.pack,1000)));
    ok(Array.isArray(s.smokes)&&s.smokes.length<=500000&&s.smokes.every((t,i)=>validDate(t,now)&&(!i||t>s.smokes[i-1])));
    ok(s.goal==null||(typeof s.goal.name==='string'&&s.goal.name.trim()&&s.goal.name.length<=160&&bounded(s.goal.amount,1e15)&&(!s.goal.photo||(/^data:image\/(?:jpeg|webp|png);base64,[a-z0-9+/=]+$/i.test(s.goal.photo)&&s.goal.photo.length<2200000))));
    ok(s.flags&&['milestone','best','goal'].every(k=>typeof s.flags[k]==='boolean'));
    ok(Array.isArray(s.favorites)&&s.favorites.length<6000&&s.favorites.every(v=>typeof v==='string'&&v.length<100));
    ok(Object.entries(s.earned||{}).every(([k,v])=>legacyKey.test(k)&&validDate(v,now)));
    ok(Object.entries(s.seen||{}).every(([k,v])=>/^(best|goal|trophy)-.{1,250}$/u.test(k)&&v===true));
    if(s.history!==undefined)ok(Array.isArray(s.history)&&s.history.length<=500000&&s.history.every(e=>e&&['milestone','goal','best'].includes(e.kind)&&typeof e.key==='string'&&e.key.length<=260&&validDate(e.at,now)&&(!e.name||typeof e.name==='string'&&e.name.length<=160)));
    const base=fresh(s.start,s.lang);
    for(const k of Object.keys(base))if(Object.hasOwn(s,k))base[k]=s[k];
    if(typeof base.pinned!=='string')base.pinned=null;
    if(typeof base.pinnedPhoto!=='string'||!/^data:image\/(?:jpeg|webp|png);base64,[a-z0-9+/=]+$/i.test(base.pinnedPhoto)||base.pinnedPhoto.length>=2200000)base.pinnedPhoto='';
    return base
  }
  function migrate(old,now,lang){const s=fresh(now,lang);if(old?.v===1&&old.demo!==true&&Number.isFinite(old.start)&&old.rates?.length){s.start=old.start;s.rates=old.rates;s.smokes=[...new Set(old.smokes||[])].sort((a,b)=>a-b);const g=old.goals?.find(x=>x.at==null);if(g)s.goal={name:g.name,amount:g.cost,photo:''}}return s}
  return {DAY,milestones,awardLabel,displayAward,fresh,stats,validated,migrate}
})();if(typeof module!=='undefined')module.exports=Records;

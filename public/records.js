'use strict';
const Records=(()=>{
  const hasOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const DAY=86400000, weeks=[1,3,7,14,21];
  const milestones=['24h','3d','7d','14d','21d',...Array.from({length:11},(_,i)=>(i+1)+'m'),'1y','24m','36m','48m','60m','72m'];
  const legacyKey=/^(?:24h|3d|7d|14d|21d|1y|(?:[1-9][0-9]{0,2}|1[01][0-9]{2}|1200)m)$/;
  // Earned keys are validated against the milestones list itself (the source
  // of truth for what stats() awards), plus legacy month keys from old
  // backups. Keeping this derived from `milestones` prevents a hand-written
  // pattern from drifting out of sync and rejecting long-term trophies
  // (24m/36m/48m/60m/72m) on backup restore when milestones change.
  const earnedKey=(k)=>milestones.includes(k)||legacyKey.test(k);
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
  const currencyCode=/^[A-Z]{3}$/;
  function rateCurrency(s,r){return r&&currencyCode.test(r.currency)?r.currency:(currencyCode.test(s?.currency)?s.currency:'JPY')}
  function rateFx(r){const fx=r?.fxFromPrev;return Number.isFinite(fx)&&fx>0?Math.min(fx,1e12):1}
  // Suffix products converting each segment's amounts into s.currency:
  // segment i is multiplied by fxFromPrev of every later segment up to
  // the newest one. Converting all the way to the newest segment (not
  // just the segment active at `now`) keeps amounts in s.currency even
  // when the device clock was moved backwards and a future-dated rate
  // segment exists, so the displayed currency never mismatches amounts.
  function conversionFactors(s){
    const last=s.rates.length-1;
    const f=new Array(last+1).fill(1);
    for(let i=last-1;i>=0;i--){f[i]=f[i+1]*rateFx(s.rates[i+1]);if(!Number.isFinite(f[i]))f[i]=1e308}
    return f
  }
  function goalAmountInCurrent(s,factors){
    if(!s.goal)return 0;
    const goalCurr=currencyCode.test(s.goal.currency)?s.goal.currency:s.currency;
    if(goalCurr===s.currency)return s.goal.amount;
    for(let k=s.rates.length-1;k>=0;k--)if(rateCurrency(s,s.rates[k])===goalCurr)return s.goal.amount*factors[k];
    return s.goal.amount
  }
  function effectiveFirstOf(s){
    const hf=Number.isFinite(s.historyFirst)?s.historyFirst:(Number.isFinite(s.first)?s.first:s.start);
    return Math.min(hf,s.start)
  }
  function ratesSignature(s,activeRate){
    let sig=String(s.currency)+'|'+activeRate+'|'+s.bestOverride+'|'+s.bestOverrideAt+'|'+s.bestMatchStart+'|';
    // Include every segment (future ones too): conversion factors run to
    // the newest segment, so a future rate change must bust the cache.
    for(let i=0;i<s.rates.length;i++){const r=s.rates[i];sig+=[r.at,r.daily,r.price,r.pack,rateCurrency(s,r),rateFx(r)].join(',')+';'}
    return sig
  }
  function fresh(now,lang){return {schema:2,start:now,first:now,historyFirst:now,updatedAt:now,lang,currency:'JPY',rates:[{at:now,daily:20,price:600,pack:20,currency:'JPY',fxFromPrev:1}],smokes:[],goal:null,flags:{milestone:true,best:true,goal:true},earned:{},seen:{},history:[],favorites:[],pinned:null,pinnedPhoto:'',bgMode:'auto',pinnedScene:null,font:'normal',bestOverride:null,bestOverrideAt:null,bestMatchStart:null}}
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
  // v4 spec change: best/priorBest/total/earned cover the full history from
  // effectiveFirst (= min(historyFirst, start)) so changing the quit start
  // date keeps past records. seconds/saved/count/expected/today/average/
  // reduction stay based on s.start. Streaks are segmented by the smoking
  // history only: s.start never splits a streak, so moving the start date
  // later cannot shrink the all-time best (the gap before s.start is part
  // of the current streak, not a completed one). priorBest is the longest
  // completed streak (ending at a smoke); streakStart is when the current
  // smoke-delimited streak began. `last` (max(s.start, streakStart)) only
  // drives the displayed current-streak seconds. Money is computed per
  // currency segment and converted into s.currency via the fxFromPrev
  // suffix products, so unlike currencies are never added directly;
  // expected (count) is currency-free.
  // A "match current" correction adopts the displayed streak origin, not
  // the older all-history origin. Keep it for that streak (including when
  // it later finishes or is merged by undo), without altering raw history,
  // savings, or trophies. Ordinary manual corrections have no such cutoff.
  function bestStartOf(s,from){
    return Number.isFinite(s.bestOverride)&&s.bestOverride>=0&&Number.isSafeInteger(s.bestMatchStart)&&s.bestMatchStart>=0
      ?Math.max(from,s.bestMatchStart):from;
  }
  function applyBestCorrection(next,patch,now){
    if(patch.bestMatchCurrent===true){
      const st=stats(next,now);
      next.bestOverride=st.seconds;
      next.bestOverrideAt=now;
      next.bestMatchStart=next.start;
    }else if(hasOwn(patch,'bestOverride')){
      next.bestOverride=patch.bestOverride;
      next.bestOverrideAt=patch.bestOverride==null?null:now;
      next.bestMatchStart=null;
    }else if(hasOwn(patch,'start')&&Number.isSafeInteger(next.bestMatchStart)){
      // An explicitly earlier start may extend current progress; a later
      // start must not make an already corrected best shrink.
      next.bestMatchStart=Math.min(next.bestMatchStart,next.start);
    }
  }
  function archive(s, histFirst, first, end, activeRate, effectiveFirst, factors, sig) {
    let expected = 0, expectedCost = 0, cost = 0, best = 0, prev = effectiveFirst;
    const manual=Number.isFinite(s.bestOverride)&&s.bestOverride>=0;
    const correctedAt=Number.isSafeInteger(s.bestOverrideAt)?s.bestOverrideAt:(s.updatedAt??0);
    let correctedBest=manual?Math.floor(s.bestOverride):0;
    for (let i = 0; i < activeRate; i++) {
      const r = s.rates[i];
      const span = Math.max(0, s.rates[i + 1].at - Math.max(s.start, i ? r.at : s.start));
      const quantity = span / DAY * r.daily;
      expected += quantity;
      expectedCost += quantity * r.price / r.pack * factors[i];
    }
    const earned = {};
    let rateIndex = 0;
    for (let i = histFirst; i < end; i++) {
      const at = s.smokes[i];
      while (s.rates[rateIndex + 1]?.at <= at) rateIndex++;
      if (i >= first) cost += s.rates[rateIndex].price / s.rates[rateIndex].pack * factors[rateIndex];
      best = Math.max(best, at - prev);
      if(manual&&at>correctedAt)correctedBest=Math.max(correctedBest,Math.floor(Math.max(0,at-bestStartOf(s,prev))/1000));
      addAwards(earned, prev, at);
      prev = at;
    }
    const streakStart = prev;
    const last = Math.max(s.start, streakStart);
    return {histFirst, first, end, activeRate, effectiveFirst, start: s.start, sig, expected, expectedCost, cost, earned, last, streakStart, best, correctedBest};
  }
  // Callers may reuse a cache for unchanged histories between timer ticks. Reset it on writes.
  function stats(s, now, cache) {
    const effectiveFirst = effectiveFirstOf(s);
    // A clock rollback may put both the edited start and stored smokes
    // ahead of now. Never extend the observed history into the future.
    const end = through(s.smokes, now);
    const histFirst = Math.min(end, through(s.smokes, effectiveFirst - 1));
    const first = Math.min(end, through(s.smokes, s.start - 1));
    const activeRate = Math.max(0, through(s.rates, now, true) - 1);
    const factors = conversionFactors(s);
    const sig = ratesSignature(s, activeRate);
    let a = cache?.archive;
    if (!a || cache.state !== s || a.histFirst !== histFirst || a.first !== first || a.end !== end || a.activeRate !== activeRate || a.effectiveFirst !== effectiveFirst || a.start !== s.start || a.sig !== sig) {
      a = archive(s, histFirst, first, end, activeRate, effectiveFirst, factors, sig);
      if (cache) { cache.state = s; cache.archive = a; }
    }
    const rate = s.rates[activeRate];
    const span = Math.max(0, now - Math.max(s.start, activeRate ? rate.at : s.start));
    const quantity = span / DAY * rate.daily;
    const expected = a.expected + quantity;
    const value = a.expectedCost + quantity * rate.price / rate.pack * factors[activeRate] - a.cost;
    const seconds = Math.floor(Math.max(0, now - a.last) / 1000);
    const streakSeconds = Math.floor(Math.max(0, now - a.streakStart) / 1000);
    const bestStreakStart=bestStartOf(s,a.streakStart);
    const bestStreakSeconds=Math.floor(Math.max(0,now-bestStreakStart)/1000);
    const priorBest = Number.isFinite(s.bestOverride)&&s.bestOverride>=0?a.correctedBest:Math.floor(a.best / 1000);
    // savedRaw keeps the unclamped (possibly negative) savings for goal
    // forecasts; saved is the display value clamped at zero.
    const savedRaw = Math.floor(value * 100 + 0.00001) / 100;
    const saved = Math.max(0, savedRaw);
    const stored = s.earned && typeof s.earned === 'object' && !Array.isArray(s.earned) ? s.earned : {};
    const earned = {...stored};
    // Keep old dates in backups and recover selected milestones from the historical streak.
    for (const [key, at] of Object.entries(stored)) {
      if (!legacyKey.test(key) || milestones.includes(key)) continue;
      const months = parseInt(key, 10);
      if (months <= 12) continue;
      const cap=milestones.indexOf(displayAward(key));
      for (let i=0;i<=cap;i++) earned[milestones[i]] ??= at;
    }
    for (const [key, at] of Object.entries(a.earned)) earned[key] = Math.min(earned[key] ?? Infinity, at);
    addAwards(earned, a.streakStart, now);
    const day = new Date(now); day.setHours(0, 0, 0, 0);
    const total = end - histFirst, totalSinceStart = end - first;
    const goalAmount = goalAmountInCurrent(s, factors);
    return {
      seconds, streakSeconds, streakStart: a.streakStart, bestStreakStart, bestStreakSeconds,
      best: Math.max(priorBest, bestStreakSeconds), priorBest, toBest: Math.max(0, priorBest - bestStreakSeconds),
      saved, savedRaw, currency: s.currency, goalAmount,
      count: Math.max(0, Math.floor(expected - totalSinceStart + 1e-8)),
      average: now > s.start ? totalSinceStart * DAY / (now - s.start) : 0,
      reduction: expected ? 100 * (expected - totalSinceStart) / expected : 0,
      reductionReady: now - s.start >= DAY && expected >= 1,
      today: Math.max(0, end - Math.max(first, through(s.smokes, +day - 1))), total,
      progress: s.goal && goalAmount > 0 ? Math.max(0, saved / goalAmount * 100) : 0,
      trophies: milestones.map(key => ({key, at: earned[key] ?? null})), earned, last: a.last
    };
  }
  function nextAwards(s, now) {
    const st = stats(s, now), out = [];
    // Schedule every future milestone, not just the next few: the whole
    // set is rebuilt on each data change, so distant awards stay covered
    // even if the app is not opened for a long time.
    for (let i = 0; i < milestones.length; i++) {
      const key = milestones[i];
      if (st.earned[key] != null) continue;
      const at = threshold(st.streakStart, i);
      if (at > now) out.push({kind: 'milestone', key, at});
    }
    if (st.priorBest > 0 && st.bestStreakSeconds <= st.priorBest &&
        !s.seen?.['best-'+st.streakStart] && !s.seen?.['best-'+st.last])
      out.push({kind: 'best', key: 'best', at: st.bestStreakStart + (st.priorBest + 1) * 1000});
    if (s.goal && st.progress < 100) {
      // With a rolled-back clock, accrual cannot begin before the
      // stored quit start. Forecast using the rate active at that time.
      const forecastStart = Math.max(now, s.start);
      const activeRate = Math.max(0, through(s.rates, forecastStart, true) - 1);
      const rate = s.rates[activeRate];
      const factors = conversionFactors(s);
      const dailySavings = rate ? rate.daily * rate.price / rate.pack * factors[activeRate] : 0;
      if (dailySavings > 0) {
        // Forecast from the unclamped savings: with negative savings the
        // remaining amount must include the deficit, not start from zero.
        const remaining = goalAmountInCurrent(s, factors) - st.savedRaw;
        if (remaining > 0) {
          const at = forecastStart + Math.ceil(remaining / dailySavings * DAY);
          if (at > now) out.push({kind: 'goal', key: 'goal', at});
        }
      }
    }
    return out.filter(x => x.at > now);
  }
  // Earliest time at which the unclamped savings reached the goal
  // amount, or null when it has not. The savings value is piecewise
  // linear (accrual per rate segment, downward jumps at smokes), so
  // the crossing is found by walking segments and smokes in order.
  // History entries use this actual achievement time instead of the
  // moment the app happened to notice it.
  function goalReachedAt(s, now) {
    if (!s.goal) return null;
    const factors = conversionFactors(s);
    const goal = goalAmountInCurrent(s, factors);
    if (!(goal > 0)) return null;
    const first = through(s.smokes, s.start - 1);
    const end = Math.max(first, through(s.smokes, now));
    const unitAt = (time) => {
      let ri = 0;
      while (s.rates[ri + 1]?.at <= time) ri++;
      return s.rates[ri].price / s.rates[ri].pack * factors[ri];
    };
    let t = s.start, value = 0, si = first;
    while (si < end && s.smokes[si] <= t) { value -= unitAt(s.smokes[si]); si++; }
    if (value >= goal) return t;
    let ri = 0;
    while (s.rates[ri + 1]?.at <= t) ri++;
    while (t < now) {
      const segEnd = s.rates[ri + 1]?.at ?? Infinity;
      const nextSmoke = si < end ? s.smokes[si] : Infinity;
      const nextT = Math.min(segEnd, nextSmoke, now);
      const slope = s.rates[ri].daily * s.rates[ri].price / s.rates[ri].pack * factors[ri] / DAY;
      if (slope > 0 && value < goal) {
        const cross = t + (goal - value) / slope;
        if (cross <= nextT) return Math.floor(cross);
      }
      value += slope * (nextT - t);
      t = nextT;
      if (t === nextSmoke && si < end) { value -= unitAt(t); si++; }
      while (s.rates[ri + 1]?.at <= t) ri++;
    }
    return value >= goal ? t : null;
  }
  // Streaks are delimited by the smoking history only. s.start is a
  // display/money anchor and never splits a streak.
  function streakSegments(s, now) {
    const effectiveFirst = effectiveFirstOf(s);
    const end = through(s.smokes, now);
    const histFirst = Math.min(end, through(s.smokes, effectiveFirst - 1));
    const segments = [];
    let prev = effectiveFirst;
    for (let i = histFirst; i < end; i++) {
      const at = s.smokes[i];
      segments.push({from: prev, to: at, current: false});
      prev = at;
    }
    segments.push({from: prev, to: now, current: true});
    return segments;
  }
  // Rebuild earned/seen/history from the smoking history (used after undo).
  // Earned (acquired) and seen (notified) are tracked separately: earned
  // matches stats() (including preserved legacy trophies), while seen only
  // carries over entries that are still valid — trophy-<key> for trophies
  // that were already notified and are still earned, best-<segment start>
  // for streaks that beat the previous best and were already notified,
  // and goal entries preserved from s. A trophy that becomes earned again
  // through an undo therefore stays unseen until checkpoint announces it.
  // Best keys use the streak segment's own start timestamp (smoke-based),
  // never s.start, so each period is identified independently.
  // s itself is not modified.
  function rebuildAchievements(s, now) {
    const earned = {...stats(s, now).earned};
    const seen = {}, history = [];
    const prevSeen = s.seen && typeof s.seen === 'object' && !Array.isArray(s.seen) ? s.seen : {};
    const trophyOrder = (key) => {
      const bare = String(key).replace(/^trophy-/, '');
      const i = milestones.indexOf(bare);
      return i >= 0 ? i : 100 + (parseInt(bare, 10) || 0);
    };
    for (const [key, at] of Object.entries(earned)) {
      if (!Number.isFinite(at)) continue;
      const seenKey = 'trophy-' + key;
      if (prevSeen[seenKey]) {
        seen[seenKey] = true;
        history.push({key: seenKey, kind: 'milestone', at, name: ''});
      }
    }
    let bestBeforeMs = 0;
    const manual=Number.isFinite(s.bestOverride)&&s.bestOverride>=0;
    const correctedAt=Number.isSafeInteger(s.bestOverrideAt)?s.bestOverrideAt:(s.updatedAt??0);
    let correctedBestMs=manual?Math.floor(s.bestOverride)*1000:0;
    // Matching again can raise the correction threshold in a streak that
    // has already sent a best notification. Undo must not erase a real,
    // earlier notification for the same surviving streak merely because
    // it hasn't crossed the new threshold yet.
    const previousBestHistory=new Map();
    if(manual&&Number.isSafeInteger(s.bestMatchStart)&&Array.isArray(s.history))
      for(const e of s.history)if(e?.kind==='best')previousBestHistory.set(e.key,e);
    for (const seg of streakSegments(s, now)) {
      const rawDuration=seg.to-seg.from;
      const corrected=manual&&(seg.current||seg.to>correctedAt);
      const bestFrom=corrected?bestStartOf(s,seg.from):seg.from;
      const duration=Math.max(0,seg.to-bestFrom);
      const key='best-'+seg.from,legacy='best-'+Math.max(s.start,seg.from);
      const old=corrected?(previousBestHistory.get(key)||previousBestHistory.get(legacy)):null;
      const retained=!!(old&&(prevSeen[key]||prevSeen[legacy])&&Number.isFinite(old.at)&&old.at>=seg.from&&old.at<=seg.to&&old.at<=now);
      if(retained){seen[key]=true;history.push({key,kind:'best',at:old.at,name:''})}
      if (duration > 0) {
        const thresholdMs=corrected?correctedBestMs:bestBeforeMs;
        if (!retained&&thresholdMs > 0) {
          const prevSec = Math.floor(thresholdMs / 1000);
          if (Math.floor(duration / 1000) > prevSec) {
            const at = bestFrom + (prevSec + 1) * 1000;
            if (at <= seg.to && at <= now) {
              // Accept the legacy key shape (max(s.start, segment start))
              // so already-notified bests are not announced again.
              if (prevSeen[key] || prevSeen[legacy]) {
                seen[key] = true;
                history.push({key, kind: 'best', at, name: ''});
              }
            }
          }
        }
        if(manual&&seg.to>correctedAt)correctedBestMs=Math.max(correctedBestMs,duration);
      }
      bestBeforeMs=Math.max(bestBeforeMs,rawDuration);
    }
    for (const key of Object.keys(prevSeen)) if (key.startsWith('goal-')) seen[key] = true;
    if (Array.isArray(s.history)) {
      for (const e of s.history) if (e && e.kind === 'goal') history.push({...e});
    }
    const kindRank = {milestone: 0, best: 1, goal: 2};
    history.sort((a, b) => a.at - b.at || (kindRank[a.kind] ?? 3) - (kindRank[b.kind] ?? 3) || trophyOrder(a.key) - trophyOrder(b.key) || String(a.key).localeCompare(String(b.key)));
    return {earned, seen, history};
  }
  const validDate=(n,now)=>Number.isSafeInteger(n)&&n>=0&&n<=now;
  function validated(input,now,langs){
    const s=input,ok=(v)=>{if(!v)throw Error('Invalid backup')},bounded=(v,max)=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=max,isObj=(v)=>!!v&&typeof v==='object'&&!Array.isArray(v);
    // A device clock that was moved backwards leaves timestamps ahead of
    // `now`; accept them by validating against the newest timestamp in the
    // data, but reject anything implausibly far ahead (over 100 years).
    let dataMax=now;
    const consider=(v)=>{if(Number.isSafeInteger(v)&&v>=0&&v>dataMax)dataMax=v};
    if(isObj(s)){
      consider(s.start);consider(s.first);consider(s.historyFirst);consider(s.updatedAt);consider(s.bestOverrideAt);consider(s.bestMatchStart);
      if(Array.isArray(s.rates))for(const r of s.rates)consider(r?.at);
      if(Array.isArray(s.smokes))for(const t of s.smokes)consider(t);
      if(isObj(s.earned))for(const v of Object.values(s.earned))consider(v);
      if(Array.isArray(s.history))for(const e of s.history)consider(e?.at);
    }
    const limitDate=new Date(now);limitDate.setFullYear(limitDate.getFullYear()+100);
    ok(dataMax<=+limitDate);
    const effectiveNow=Math.max(now,dataMax);
    ok(s?.schema===2&&validDate(s.start,effectiveNow)&&validDate(s.first,effectiveNow)&&langs.includes(s.lang)&&currencyCode.test(s.currency));
    ok(s.historyFirst==null||validDate(s.historyFirst,effectiveNow));
    ok(Array.isArray(s.rates)&&s.rates.length>0&&s.rates.length<=10000&&s.rates.every((r,i)=>validDate(r.at,effectiveNow)&&(!i||r.at>=s.rates[i-1].at)&&bounded(r.daily,1000)&&bounded(r.price,1e8)&&bounded(r.pack,1000)&&(r.currency==null||currencyCode.test(r.currency))&&(r.fxFromPrev==null||bounded(r.fxFromPrev,1e12))));
    ok(Array.isArray(s.smokes)&&s.smokes.length<=500000&&s.smokes.every((t,i)=>validDate(t,effectiveNow)&&(!i||t>s.smokes[i-1])));
    ok(s.goal==null||(typeof s.goal.name==='string'&&s.goal.name.trim()&&s.goal.name.length<=160&&bounded(s.goal.amount,1e15)&&(s.goal.currency==null||currencyCode.test(s.goal.currency))&&(!s.goal.photo||(/^data:image\/(?:jpeg|webp|png);base64,[a-z0-9+/=]+$/i.test(s.goal.photo)&&s.goal.photo.length<2200000))));
    ok(s.flags&&['milestone','best','goal'].every(k=>typeof s.flags[k]==='boolean'));
    ok(Array.isArray(s.favorites)&&s.favorites.length<6000&&s.favorites.every(v=>typeof v==='string'&&v.length<100));
    ok(Object.entries(isObj(s.earned)?s.earned:{}).every(([k,v])=>earnedKey(k)&&validDate(v,effectiveNow)));
    ok(Object.entries(isObj(s.seen)?s.seen:{}).every(([k,v])=>/^(best|goal|trophy)-.{1,250}$/u.test(k)&&v===true));
    if(Array.isArray(s.history))ok(s.history.length<=500000&&s.history.every(e=>e&&['milestone','goal','best'].includes(e.kind)&&typeof e.key==='string'&&e.key.length<=260&&validDate(e.at,effectiveNow)&&(!e.name||typeof e.name==='string'&&e.name.length<=160)));
    const base=fresh(s.start,s.lang);
    for(const k of Object.keys(base))if(hasOwn(s,k))base[k]=s[k];
    // Currency segments: fill missing currency/fx as a migration so older
    // backups gain explicit segment currencies (current currency, fx 1).
    base.rates=base.rates.map(r=>({...r,currency:currencyCode.test(r.currency)?r.currency:base.currency,fxFromPrev:bounded(r.fxFromPrev,1e12)?r.fxFromPrev:1}));
    if(base.goal)base.goal={...base.goal,currency:currencyCode.test(base.goal.currency)?base.goal.currency:base.currency};
    // fresh(s.start) seeds historyFirst/bgMode, so missing fields must be
    // detected on the input, not on base.
    if(s.historyFirst==null||!Number.isFinite(base.historyFirst))base.historyFirst=Math.min(base.first,base.start);
    if(typeof base.pinned!=='string')base.pinned=null;
    // Background 3-state migration from the legacy pinned fields; pinned and
    // pinnedPhoto are kept for compatibility.
    if(!['auto','scene','photo'].includes(s.bgMode)){
      if(base.pinned==='custom'){base.bgMode='photo';base.pinnedScene=null}
      else if(typeof base.pinned==='string'){base.bgMode='scene';base.pinnedScene=base.pinned}
      else{base.bgMode='auto';base.pinnedScene=null}
    }else if(typeof base.pinnedScene!=='string'){
      base.pinnedScene=base.bgMode==='scene'&&typeof base.pinned==='string'&&base.pinned!=='custom'?base.pinned:null;
    }
    if(typeof base.pinnedPhoto!=='string'||!/^data:image\/(?:jpeg|webp|png);base64,[a-z0-9+/=]+$/i.test(base.pinnedPhoto)||base.pinnedPhoto.length>=2200000)base.pinnedPhoto='';
    base.bestOverride=Number.isFinite(base.bestOverride)&&base.bestOverride>=0&&base.bestOverride<=3155760000?Math.floor(base.bestOverride):null;
    // Freeze the correction boundary once, including older backups.
    // Later saves must not move it and hide genuinely newer records.
    base.bestOverrideAt=base.bestOverride==null?null:validDate(s.bestOverrideAt,effectiveNow)?s.bestOverrideAt:validDate(s.updatedAt,effectiveNow)?s.updatedAt:now;
    base.bestMatchStart=base.bestOverride!=null&&validDate(s.bestMatchStart,effectiveNow)?s.bestMatchStart:null;
    if(!isObj(base.earned))base.earned={};
    if(!isObj(base.seen))base.seen={};
    if(!Array.isArray(base.history))base.history=[];
    base.updatedAt=Number.isFinite(s.updatedAt)?s.updatedAt:0;
    return base
  }
  function migrate(old,now,lang){const s=fresh(now,lang);if(old?.v===1&&old.demo!==true&&Number.isFinite(old.start)&&old.rates?.length){s.start=old.start;s.historyFirst=Math.min(s.first,s.start);s.rates=old.rates.map(r=>r&&typeof r==='object'&&!Array.isArray(r)?{...r,currency:currencyCode.test(r.currency)?r.currency:s.currency,fxFromPrev:Number.isFinite(r.fxFromPrev)&&r.fxFromPrev>0&&r.fxFromPrev<=1e12?r.fxFromPrev:1}:r);s.smokes=[...new Set(old.smokes||[])].sort((a,b)=>a-b);const g=old.goals?.find(x=>x.at==null);if(g)s.goal={name:g.name,amount:g.cost,photo:''}}return s}
  return {DAY,milestones,awardLabel,displayAward,fresh,stats,applyBestCorrection,nextAwards,goalReachedAt,rebuildAchievements,validated,migrate}
})();if(typeof module!=='undefined')module.exports=Records;

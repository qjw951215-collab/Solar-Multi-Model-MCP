// Pure dashboard state helpers. The live poll is metadata-only; it never
// fabricates an event or writes a model answer or prompt.
const compareNewest=(a,b)=>b.started_at-a.started_at||String(b.id).localeCompare(String(a.id));
const rank=e=>["success","error","blocked","interrupted","unknown"].includes(e.state)?2:e.state==="running"?1:0;
const newer=(a,b)=>!b||a.updated_at>b.updated_at||a.updated_at===b.updated_at&&rank(a)>=rank(b);
const matching=(event,models)=>models.some(m=>m.tool+"_ask"===event.tool&&m.model===event.model&&m.provider===event.provider);
const identical=(a,b)=>a===b||!!a&&!!b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);
const stableArray=(prev,next)=>prev&&prev.length===next.length&&prev.every((e,i)=>e===next[i])?prev:next;
const stableEventList=(prev=[],next=[])=>{
 const old=new Map(prev.map(e=>[e.id,e]));
 return stableArray(prev,next.map(e=>identical(old.get(e.id),e)?old.get(e.id):e));
};
export function mergeEvents(base=[],updates=[],limit=160){
 const map=new Map(base.map(e=>[e.id,e]));
 for(const e of updates)if(newer(e,map.get(e.id))&&!identical(e,map.get(e.id)))map.set(e.id,e);
 return stableArray(base,[...map.values()].sort(compareNewest).slice(0,limit));
}
export function mergeLatest(base=[],updates=[],models=[]){
 const all=mergeEvents(base,updates,Infinity).filter(e=>matching(e,models)),seen=new Set();
 return stableArray(base,all.filter(e=>seen.has(e.tool)?false:(seen.add(e.tool),true)));
}
export function mergeMonitorSnapshot(previous,next){
 const partial=next.view==="live"&&!Array.isArray(next.models);
 if(!previous&&partial)return null; // bootstrap from a summary first
 const stale=previous&&next.serverTime<previous.serverTime;
 const models=partial||stale?previous.models:next.models;
 const activeEvents=stale?previous.activeEvents:stableEventList(previous?.activeEvents,next.activeEvents);
 const recentCompleted=stale||identical(previous?.recentCompleted,next.recentCompleted)?previous?.recentCompleted:next.recentCompleted;
 const lastClient=stale?previous.lastClient:next.lastClient;
 const incoming=[...(next.events??[]),...(next.latest??[]),...(next.activeEvents??[]),...(next.recentCompleted?[next.recentCompleted]:[])];
 // A real completion between polls is represented in recentCompleted even if
 // the request was too short to observe any active frame.
 const history=partial?previous.historyIncluded!==false:next.historyIncluded!==false;
 const historyBase=partial?previous.events:stale?previous.events:next.events;
 const events=stableEventList(previous?.events,mergeEvents(historyBase,partial?next.events:stale?next.events:[],history?160:40));
 const latest=stableEventList(previous?.latest,mergeLatest(partial||stale?previous?.latest??[]:[],incoming,models));
 if(partial)return {...previous,liveHealthRevision:stale?previous.liveHealthRevision:next.healthRevision??previous.liveHealthRevision,events,latest,activeEvents,recentCompleted,lastClient,serverTime:Math.max(previous.serverTime,next.serverTime)};
 return {...(stale?previous:next),liveHealthRevision:stale?previous.liveHealthRevision:next.healthRevision,historyIncluded:history,events,latest,activeEvents,recentCompleted,lastClient,serverTime:Math.max(previous?.serverTime??0,next.serverTime)};
}
// Real active attempts are authoritative even if the current effective route
// points at another provider, or the attempt is an owner/admin verification.
// Keep the current model orbit constrained by exact provider matching below.
export function actualActiveAttempts(snapshot){
 if(!snapshot)return [];
 const rows=snapshot.activeEvents??snapshot.latest??[];
 return rows.filter(e=>e.dispatched===1&&e.state==="running");
}
export function observedActive(snapshot){
 if(!snapshot)return [];
 const rows=snapshot.activeEvents??snapshot.latest??[];
 return rows.filter(e=>e.dispatched===1&&e.state==="running"&&matching(e,snapshot.models??[]));
}
const matchingProof=(model,proof,source)=>proof?.source===source&&proof.provider_id===model.provider_id&&proof.model===model.model;
export function actualModelVerification(model){return matchingProof(model,model.actualVerification,'actual_provider_success')&&model.health?.last_status==='ok'&&model.actualVerification.verified_at===model.health.updated_at}
export function historicalModelVerification(model){return matchingProof(model,model.historicalVerification,'managed_provider_probe')&&model.historicalVerification.verified_at===null&&!model.catalogOnly&&!model.health?.last_status&&!model.health?.updated_at&&model.legacyHealth?.last_status==='ok'}
// A newer unattributed failure is not evidence of this provider's failure, but
// it makes an older historical receipt insufficient to claim recovery.
export function modelVerificationFloor(model){const h=model.health??{},legacy=model.legacyHealth;return h.updated_at??(legacy?.last_status&&legacy.last_status!=='ok'?legacy.updated_at??0:0)}
// Display freshness only: age is never a model deadline or dispatch restriction.
export const verificationAgeMs=24*60*60*1000;
export const verificationStale=(at,now)=>Number.isFinite(now)&&Number.isFinite(at)&&at>0&&now-at>=verificationAgeMs;
export function modelDisplayState(model,event,now){

 if(event&&(event.tool!==model.tool+"_ask"||event.provider!==model.provider||event.model!==model.model))event=null;
 const fixed={disabled_by_owner:"已关闭",disabled_by_tier:"未启用",cooldown:"冷却中",budget_exhausted:"预算不足",budget_unavailable:"预算未知",not_confirmed:"待确认",unconfigured:"未配置"};
 if(fixed[model.state])return fixed[model.state];
 if(event?.state==="checking")return "检查额度";
 if(event?.state==="running")return "调用中";
 if(!model.configured)return "未配置";
 // The dispatcher-ready flag isn't liveness. Expose uncertainty explicitly.
 const eventCurrent=event&&(event.updated_at??0)>=modelVerificationFloor(model);
 if(eventCurrent&&event.state==="success"&&event.dispatched===1&&(!model.catalogOnly||actualModelVerification(model)))return verificationStale(event.updated_at,now)?"历史成功 · 待核对":"已验证可用";
 if(eventCurrent&&["error","blocked"].includes(event.state))return "上次失败/拦截 · 待验证";
 if(eventCurrent&&["interrupted","unknown"].includes(event.state))return "上次结果未知 · 待核对";
 if(model.health?.last_status==="ok"&&(!model.catalogOnly||actualModelVerification(model)))return verificationStale(model.health.updated_at,now)?"历史成功 · 待核对":"已验证可用";
 if(model.health?.last_status&&model.health.last_status!=="ok"||model.health?.consecutive_failures>0)return "上次失败 · 待验证";
 if(historicalModelVerification(model))return "历史实测 · 时间未知";
 return "已就绪 · 未实测";
}
export const summaryInterval=45000;
export const liveInterval=hot=>hot?1800:4000;

// Fast tab switches reuse the in-memory snapshot; history remains a separate full
// fetch. Live tabs still observe short real calls at the established cadence.
// A live observation can invalidate the cached authoritative model state.
export function monitorNeedsSummary(snapshot){
 return typeof snapshot?.healthRevision==="string"&&typeof snapshot.liveHealthRevision==="string"&&snapshot.healthRevision!==snapshot.liveHealthRevision;
}
export function pollMode(snapshot,view,age,liveTab){
 if(!snapshot||monitorNeedsSummary(snapshot)||age>=summaryInterval||view==="history"&&snapshot.historyIncluded!==true)return "summary";
 return liveTab?"live":"idle";
}
export const QUOTA_INTERVAL=120000;
export const QUOTA_SNAPSHOT_INTERVAL=10000;
// Fast reads carry only official snapshots into the current full view. Keep
// verified free live quota and the full-read cache age; reject older observations.
export function mergeQuotaOfficialSnapshots(current,incoming,{newerOnly=false}={}){
 if(!current||!Array.isArray(current.providers)||!Array.isArray(incoming?.providers))return current;
 const rows=new Map(incoming.providers.map(q=>[q.id,q.officialSnapshot]));
 let changed=false;
 const providers=current.providers.map(q=>{
  const next=rows.get(q.id),prev=q.officialSnapshot;
  if(!next||!Number.isFinite(next.checkedAt)||prev&&next.checkedAt<prev.checkedAt)return q;
  if(prev&&next.checkedAt===prev.checkedAt&&(newerOnly||next.stale===prev.stale))return q;
  changed=true;return {...q,officialSnapshot:next};
 });
 return changed?{...current,providers}:current;
}

export const quotaCacheFresh=(value,now)=>{
 if(!value||!Number.isFinite(value.receivedAt)||now-value.receivedAt<0||now-value.receivedAt>=QUOTA_INTERVAL)return false;
 const serverNow=quotaClock(value.serverTime,value.receivedAt,now);
 return [0,28800000].every(offset=>Math.floor((serverNow+offset)/86400000)===Math.floor((value.serverTime+offset)/86400000));
};
export const quotaClock=(serverTime,receivedAt,now)=>serverTime+Math.max(0,now-receivedAt);

// The server timestamp is displayed by a separate footer subscription.
// Idle polls only invalidate the dashboard when visible data or a time
// boundary actually changes. Never suppress new calls or completion expiry.
export function dashboardChanged(before,after){
 if(!before||!after)return true;
 if(before.events!==after.events||before.latest!==after.latest||before.activeEvents!==after.activeEvents||before.recentCompleted!==after.recentCompleted||before.lastClient!==after.lastClient||before.models!==after.models)return true;
 const recent=(s)=>{const e=s.recentCompleted??s.events?.find(e=>e.dispatched===1&&["success","error"].includes(e.state));return !!e&&s.serverTime>=e.updated_at&&s.serverTime-e.updated_at<9000};
 if(recent(before)!==recent(after))return true;
 const day=86400000,beijing=28800000;
 if(Math.floor((before.serverTime+beijing)/day)!==Math.floor((after.serverTime+beijing)/day))return true;
 // The rolling 24-hour history filter can age out a row without a new event.
 return !!after.events?.some(e=>(e.started_at>=before.serverTime-day)!==(e.started_at>=after.serverTime-day));
}

export function createMonitorClock(){
 let value=0;const listeners=new Set();
 return {get:()=>value,subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener)},set(next){if(value===next)return;value=next;for(const fn of listeners)fn()}};
}

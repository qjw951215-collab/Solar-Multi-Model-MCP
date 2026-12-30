import {sfWait} from "./siliconflow.mjs";
import {reportedCompletionMetadata} from "./paid-chat.mjs";
import {migratedModelIds,aggregatorId} from "./verified-providers.mjs";
// Existing TEXT keys allow additive provider-scoped health without destructive
// migration. Older logical rows for migratable models remain historical and
// cannot reliably identify the vendor that generated them.
const migratable=new Set(migratedModelIds);
export function providerHealthKey(id,provider){
 return provider&&(aggregatorId(provider)||migratable.has(id))?id+"@"+provider:id;
}
export function routeHealthFor(health,id,provider){
 return health?.[providerHealthKey(id,provider)]??{};
}
export function legacyRouteHealth(health,id,provider){
 return providerHealthKey(id,provider)!==id&&health?.[id]?health[id]:undefined;
}
// Shared SQLite/D1 health state. Only fixed route identifiers, status codes and timestamps.
export async function readRouteHealth(db){
 if(!db)return {};
 const rows=await db.prepare("SELECT route_id,consecutive_failures,last_status,last_error_code,cooldown_until,updated_at FROM route_health").bind().all();
 return Object.fromEntries((rows.results??[]).map(r=>[r.route_id,r]));
}
export function classifyOutcome(status,success){
 if(success)return "ok";
 if(status===429)return "rate_limited";
 if(status===401||status===403)return "auth_error";
 if(status===404)return "not_found";
 if(status===null||status>=500||status===200)return "upstream_error";
 return "request_error";
}
export async function recordRouteOutcome(db,id,status,success,now=Date.now(),retrySeconds=0){
 if(!db)return;
 const label=classifyOutcome(status,success);
 if(label==="ok"){
  // Already-in-flight success cannot cancel a concurrent upstream cooldown.
  await db.prepare("INSERT INTO route_health(route_id,consecutive_failures,last_status,last_error_code,cooldown_until,updated_at) VALUES(?,0,'ok',NULL,0,?) ON CONFLICT(route_id) DO UPDATE SET consecutive_failures=0,last_status='ok',last_error_code=NULL,cooldown_until=0,updated_at=excluded.updated_at WHERE route_health.cooldown_until<=?").bind(id,now,now).run();
  return;
 }
 const delay=label==="rate_limited"?Math.max(600000,retrySeconds*1000):label==="auth_error"?21600000:label==="not_found"?86400000:0;
 const threshold=label==="upstream_error"?1800000:0;
 // Atomic increment in SQL, not a read/modify/write in JS. Concurrent failed calls
 // don't lose increments or shorten a still-active longer cooldown.
 await db.prepare(`INSERT INTO route_health(route_id,consecutive_failures,last_status,last_error_code,cooldown_until,updated_at)
 VALUES(?,1,?,?,?,?) ON CONFLICT(route_id) DO UPDATE SET
 consecutive_failures=route_health.consecutive_failures+1,
 last_status=excluded.last_status,last_error_code=excluded.last_error_code,
 cooldown_until=max(route_health.cooldown_until,excluded.cooldown_until,
 CASE WHEN ? > 0 AND route_health.consecutive_failures+1>=3 THEN excluded.updated_at+? ELSE 0 END),
 updated_at=excluded.updated_at`).bind(id,label,status,delay?now+delay:0,now,threshold,threshold).run();
}
export async function executeWithHealth(db,id,fetcher,run,blocked,clientSignal){
 if(db){
  let health;
  try{health=(await readRouteHealth(db))[id]}catch{return blocked("路由健康存储不可用；未发起外部请求。")}
  const remaining=Math.ceil(((health?.cooldown_until??0)-Date.now())/1000);
  if(remaining>0)return blocked("route_cooldown: "+health.last_status+"；剩余 "+remaining+" 秒。"+(health.last_status==="auth_error"?"请检查 API Key 和免费确认项。":"未发起外部请求。"));
 }
 let retrySeconds=0,status=null,dispatched=false,upstreamFailure=false;
 const observe=async(input,init)=>{
  const url=typeof input==="string"?input:input instanceof URL?input.href:input?.url;
  const counting=typeof url==="string"&&/^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/[^/]+:countTokens$/.test(url);
  const inference=(init?.method??input?.method??"GET").toUpperCase()==="POST"&&!counting;
  if(inference)dispatched=true;
  try{
   const r=await fetcher(input,init);
   if(r.status===429&&r.headers?.get)retrySeconds=Math.max(retrySeconds,sfWait(r.headers));
   if(inference||!r.ok)status=r.status;
   if(!r.ok)upstreamFailure=true;
   return r;
  }catch(e){upstreamFailure=true;status=null;throw e;}
 };
 const result=await run(observe);
 if(db&&(dispatched||upstreamFailure)){
  let success=false;
  // Partial replies are recorded by the monitor but do not establish full model health.
  if(dispatched&&status===200&&reportedCompletionMetadata(result)?.truncated===true)return result;
  try{const r=await result.clone().json();success=dispatched&&result.ok&&!r.error&&!!r.result&&!r.result?.isError}catch{}
  // A client disconnect is not evidence of a failing model. Preserve prior health
  // unless a valid success or definitive upstream error was independently received.
  if(clientSignal?.aborted&&!success&&(status===null||status===200))return result;
  try{await recordRouteOutcome(db,id,status,success,Date.now(),retrySeconds)}catch{
   // No retry or fallback. Existing response is returned; future calls fail closed if storage unavailable.
  }
 }
 return result;
}


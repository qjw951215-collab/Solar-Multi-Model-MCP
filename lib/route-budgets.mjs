// Local, conservative per-route daily guards. These are not provider balances.
// Only route IDs, UTC dates, counters and limits are stored.
import {nativeOutput,sfOutputTokens,aggregatorOutputTokens,estimateNativeOutput} from "./output-policy.mjs";
import {INTERNAL_MEDIA_RESERVE} from "./siri-media.mjs";
import {isClaude,claudeOutputTokens,INTERNAL_CLAUDE_RESERVE} from "./claude.mjs";
import {reportedCompletionMetadata} from "./paid-chat.mjs";
import {routes,extraFreeModels,outputLimit} from "./config-schema.mjs";
import {readSF,sfBudgetCanFit} from "./siliconflow.mjs";
export const utcDay=(now=Date.now())=>new Date(now).toISOString().slice(0,10);
export function defaultsFor(route){
 if(route.provider==="siliconflow")return {maxCalls:null,maxTokens:null};
 return route.tier==="stable"?{maxCalls:20,maxTokens:50000}:route.tier==="flaky"?{maxCalls:10,maxTokens:30000}:{maxCalls:5,maxTokens:20000};
}
export function reservedTokens(route,prompt,env={}){
 const model=extraFreeModels[route.id];
 const cap=isClaude(route.id)?claudeOutputTokens(route.id):model?.amd?(model.amdMax??(route.id==="amd_glm_53_flash"?2048:1024)):model?.nim?(model.nimMax??2048):model?.google?(model.thinking?2048:1024):route.provider==="openrouter"?1536:1024;
 // UTF-8 bytes plus framing allowance are conservative for text; actual
 // provider/tokenizer accounting can differ. Retain reservation if unknown.
 if(nativeOutput(env)){
  const tokens=route.provider==="siliconflow"?estimateNativeOutput(sfOutputTokens(env,route.id,prompt),cap)+32768:["aihubmix","tacklekey"].includes(route.provider)?estimateNativeOutput(aggregatorOutputTokens(env,route.id,cap),cap):estimateNativeOutput(null,cap);
  return new TextEncoder().encode(prompt).length+128+tokens+(env[INTERNAL_MEDIA_RESERVE]??0);
 }
 return new TextEncoder().encode(prompt).length+128+outputLimit(env,Number.isSafeInteger(env[INTERNAL_CLAUDE_RESERVE])?Math.max(cap,env[INTERNAL_CLAUDE_RESERVE]):cap)+(Number.isSafeInteger(env[INTERNAL_MEDIA_RESERVE])?Math.max(0,env[INTERNAL_MEDIA_RESERVE]):0);
}
// Status reads use the same local ledger as atomic paid dispatch. No provider call.
export async function readSharedPaidBudget(env){
 if(env.SILICONFLOW_PAID_CONFIRMED!=="true")return undefined;
 if(!env.DB)return {available:false};
 try{
  const usage=await readSF(env.DB);
  if(env.SOLAR_LOCAL_QUOTAS==="off")return {...usage,available:true,unlimited:true,dayLeft:null,monthLeft:null};
  return {available:true,...usage};
 }catch{return {available:false};}
}
export function canRouteFit(route,status,prompt="x",env={}){
 if(!status?.ready)return false;
 const b=status.budget;
 if(b?.exhausted||Number.isFinite(b?.callsRemaining)&&b.callsRemaining<1||Number.isFinite(b?.tokensRemaining)&&b.tokensRemaining<reservedTokens(route,prompt,env))return false;
 if(status.paid&&!["aihubmix","tacklekey"].includes(status.provider_id)&&!sfBudgetCanFit(route.id,prompt,outputLimit(env,1024),status.sharedPaidBudget))return false;
 return true;
}
function status(route,row,limit,day,usageOnly){
 if(usageOnly)return {utcDay:day,calls:row?.calls??0,tokens:row?.accounted_tokens??0,
  unlimited:true,usageOnly:true,maxCalls:null,maxTokens:null,callsRemaining:null,tokensRemaining:null,exhausted:false,warning:false};
 const defaults=defaultsFor(route),maxCalls=limit?.max_calls??defaults.maxCalls,maxTokens=limit?.max_tokens??defaults.maxTokens;
 const calls=row?.calls??0,tokens=row?.accounted_tokens??0;
 if(maxCalls===null&&maxTokens===null)return {utcDay:day,maxCalls,maxTokens,calls,tokens,callsRemaining:null,tokensRemaining:null,unlimited:true,exhausted:false,warning:false};
 const callsRemaining=Math.max(0,maxCalls-calls),tokensRemaining=Math.max(0,maxTokens-tokens);
 const exhausted=callsRemaining===0||tokensRemaining<reservedTokens(route,"x");
 return {utcDay:day,maxCalls,maxTokens,calls,tokens,callsRemaining,tokensRemaining,exhausted,warning:exhausted||callsRemaining<=Math.max(1,Math.ceil(maxCalls*.2))||tokensRemaining<=maxTokens*.2};
}
export async function readRouteBudgets(db,now=Date.now(),env={}){
 const usageOnly=env.SOLAR_LOCAL_QUOTAS==="off";
 const day=utcDay(now);let limits={},usage={};
 if(db){
  const [a,b]=await Promise.all([usageOnly?{}:db.prepare("SELECT route_id,max_calls,max_tokens FROM route_budget_limits").bind().all(),db.prepare("SELECT route_id,calls,accounted_tokens FROM route_daily_usage WHERE utc_day=?").bind(day).all()]);
  limits=Object.fromEntries((a.results??[]).map(r=>[r.route_id,r]));usage=Object.fromEntries((b.results??[]).map(r=>[r.route_id,r]));
 }
 return Object.fromEntries(Object.values(routes).map(r=>[r.id,status(r,usage[r.id],limits[r.id],day,usageOnly)]));
}
export async function updateRouteBudget(env,args){
 if(env.SOLAR_LOCAL_QUOTAS==="off")return {ok:false,reason:"usage_only"};
 if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).some(k=>!["route_id","max_calls","max_tokens"].includes(k))||!Object.hasOwn(routes,args.route_id)||!Number.isInteger(args.max_calls)||args.max_calls<1||args.max_calls>1000||!Number.isInteger(args.max_tokens)||args.max_tokens<1||args.max_tokens>2000000)return {ok:false,reason:"invalid_budget"};
 if(!env.DB)return {ok:false,reason:"storage_unavailable"};
 try{
  await env.DB.prepare("INSERT INTO route_budget_limits(route_id,max_calls,max_tokens,updated_at) VALUES(?,?,?,?) ON CONFLICT(route_id) DO UPDATE SET max_calls=excluded.max_calls,max_tokens=excluded.max_tokens,updated_at=excluded.updated_at").bind(args.route_id,args.max_calls,args.max_tokens,Date.now()).run();
  return {ok:true,route_id:args.route_id};
 }catch{return {ok:false,reason:"storage_unavailable"}}
}
const countChanges=r=>Number(r?.meta?.changes??r?.changes??0);
export async function reserveBudget(db,route,prompt,env,now=Date.now()){
 const day=utcDay(now),tokens=reservedTokens(route,prompt,env),{maxCalls,maxTokens}=defaultsFor(route),id=route.id;
 // Record usage without consulting defaults or saved quotas. No data migration:
 // returning to quota mode restores the original limits with current usage.
 if(env.SOLAR_LOCAL_QUOTAS==="off"){
  const r=await db.prepare(`INSERT INTO route_daily_usage(utc_day,route_id,calls,accounted_tokens)
   VALUES(?,?,1,?) ON CONFLICT(utc_day,route_id) DO UPDATE SET
   calls=route_daily_usage.calls+1,accounted_tokens=route_daily_usage.accounted_tokens+excluded.accounted_tokens`)
   .bind(day,id,tokens).run();
  if(countChanges(r)!==1)throw Error("usage recording failed");
  return {day,id,tokens};
 }
 // When there is no owner override, a NULL default makes the SQL
 // comparison unbounded. Owner edits still apply inside the same write.
 // A single atomic conditional write; no stale read/modify/write race. Limits
 // are checked in the same statement as the reservation, including edits.
 const r=await db.prepare(`INSERT INTO route_daily_usage(utc_day,route_id,calls,accounted_tokens)
 SELECT ?,?,1,? WHERE
 COALESCE((SELECT max_calls FROM route_budget_limits WHERE route_id=?),?,1)>=1
 AND COALESCE((SELECT max_tokens FROM route_budget_limits WHERE route_id=?),?,?)>=?
 ON CONFLICT(utc_day,route_id) DO UPDATE SET calls=route_daily_usage.calls+1,
 accounted_tokens=route_daily_usage.accounted_tokens+excluded.accounted_tokens
 WHERE route_daily_usage.calls+1<=COALESCE((SELECT max_calls FROM route_budget_limits WHERE route_id=?),?,route_daily_usage.calls+1)
 AND route_daily_usage.accounted_tokens+excluded.accounted_tokens<=COALESCE((SELECT max_tokens FROM route_budget_limits WHERE route_id=?),?,route_daily_usage.accounted_tokens+excluded.accounted_tokens)`).bind(day,id,tokens,id,maxCalls,id,maxTokens,tokens,tokens,id,maxCalls,id,maxTokens).run();
 return countChanges(r)===1?{day,id,tokens}:null;
}
export async function settleBudget(db,ticket,dispatched,usage,definiteRefusal=false){
 if(!ticket)return;
 // SiliconFlow explicitly declined the request. The health record still
 // enforces upstream cooldowns and the monitor still records the attempt.
 if(!dispatched||(definiteRefusal&&routes[ticket.id]?.provider==="siliconflow")){
  await db.prepare("UPDATE route_daily_usage SET calls=max(0,calls-1),accounted_tokens=max(0,accounted_tokens-?) WHERE utc_day=? AND route_id=?").bind(ticket.tokens,ticket.day,ticket.id).run();
  return;
 }
 if(definiteRefusal){
  // Known upstream refusal: keep the attempt count, release only unused
  // estimated tokens. Unknown outcomes or timeouts retain the reservation.
  await db.prepare("UPDATE route_daily_usage SET accounted_tokens=max(0,accounted_tokens-?) WHERE utc_day=? AND route_id=?").bind(ticket.tokens,ticket.day,ticket.id).run();
  return;
 }
 const a=usage?.inputTokens,b=usage?.outputTokens,total=usage?.totalTokens;
 const split=Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=0&&b>=0&&Number.isSafeInteger(a+b)?a+b:null;
 const authoritative=Number.isSafeInteger(total)&&total>=0&&total>=(Number.isSafeInteger(a)&&a>=0?a:0)&&total>=(Number.isSafeInteger(b)&&b>=0?b:0)?total:null;
 if(split===null&&authoritative===null)return; // ambiguous: retain reservation
 // Provider total includes thinking and avoids counting those tokens twice.
 // If a valid split is larger, conservatively retain that measurement instead.
 const count=Math.min(10000000,Math.max(split??0,authoritative??0));
 await db.prepare("UPDATE route_daily_usage SET accounted_tokens=max(0,accounted_tokens+?) WHERE utc_day=? AND route_id=?").bind(count-ticket.tokens,ticket.day,ticket.id).run();
}
export async function executeWithBudget(env,route,prompt,fetcher,run,blocked){
 if(!env.DB)return run(fetcher); // adapter-only unit tests; production transport requires DB
 let ticket;
 try{ticket=await reserveBudget(env.DB,route,prompt,env)}catch{return blocked("本地每日预算存储不可用；未发起外部请求。")}
 if(!ticket)return blocked("budget_exhausted: 本地每日模型调用数或 Token 预算不足（UTC 00:00 重置）；未发起外部请求。请在模型详情查看预算。");
 let dispatched=false,usage=null,posts=0,refusals=0;
 const tracked=async(input,init)=>{
  const inference=(init?.method??input?.method??"GET").toUpperCase()==="POST";
  if(inference){dispatched=true;posts++;}
  const response=await fetcher(input,init);
  if(inference&&[401,402,403,404,429].includes(response.status))refusals++;
  return response;
 };
 try{
  const result=await run(tracked);
  const reported=reportedCompletionMetadata(result);
  if(reported)usage=reported.usage;
  else try{const rpc=await result.clone().json();if(result.ok&&!rpc.error&&!rpc.result?.isError)usage=JSON.parse(rpc.result?.content?.[0]?.text??"{}").usage??null}catch{}
  return result;
 }finally{
  try{await settleBudget(env.DB,ticket,dispatched,usage,posts>0&&refusals===posts)}catch{/* Keep reservation on failed settlement, never retry or bypass. */}
  try{await env.DB.prepare("DELETE FROM route_daily_usage WHERE utc_day < ?").bind(utcDay(Date.now()-7*86400000)).run()}catch{/* Retention clean-up never creates external calls. */}
 }
}

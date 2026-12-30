import {claude,claudeIds} from './claude.mjs';
import {deferOfficialBalances,refreshOfficialBalances} from './official-balance-sync.mjs';
import {readOfficialQuotaSnapshots} from "./official-quota-snapshots.mjs";
import {readSFBalance} from "./sf-balance.mjs";
import {readDialoguePreference,dialogueSummary} from "./dialogue-preferences.mjs";
import {readSiriPreference,siriSelectable} from "./siri-preferences.mjs";
import {isDuplicate,effectiveTaskRoutes} from "./selection.mjs";
import {modelMaker} from "./model-makers.mjs";
import {siriVoiceCandidates} from "./siri-voice.mjs";
import {mcp,parseMcpBody} from "./gemini-mcp.mjs";
import {clientFamily,safeClientFamily} from "./client-display.mjs";
import {extraFreeModels, routeStatuses, legacyToolsEnabled} from "./config-schema.mjs";
import {loadRoutePreferences} from "./route-preferences.mjs";
import {readRouteBudgets,readSharedPaidBudget} from "./route-budgets.mjs";
import {readRouteHealth} from "./route-health.mjs";

import {hubModels} from './aihubmix.mjs';
import {tackleBackup} from './tacklekey.mjs';
import {failures,reportedCompletionMetadata} from './paid-chat.mjs';
import {providerQuotas} from "./quotas.mjs";

export const HISTORY_DAYS=7;
const DAY=86_400_000;
const fields="id,tool,model,provider,state,started_at,updated_at,dispatched,duration_ms,input_tokens,output_tokens,cost_usd,http_status,error_code";
const basic={gemini:{label:"Gemini 3.5 Flash-Lite",short:"Gemini",provider:"Google AI Studio",group:"direct"},doubao:{label:"豆包 Coze-2.2 Turbo",short:"豆包",provider:"火山方舟",group:"direct"},deepseek:{label:"DeepSeek V4.1 Flash",short:"DeepSeek",provider:"AMD Radeon Cloud",group:"direct"}};
const shortcuts={orca_deepseek:"DeepSeek 1214",gemini_helium:"Gemini Helium",gemini_hydrogen:"Gemini Hydrogen",amd_qwen4:"Qwen4 35B",amd_qwen_flash:"Qwen Flash",amd_mimo:"MiMo 2.6",amd_hy:"混元 4.1",amd_muse:"Muse 30B",cf_llama4:"Llama 4",cf_granite:"Granite 4",nim_minimax_m31:"MiniMax M3.1 Flash NIM",nim_step5:"Step 5 Preview NIM",nim_inkling_small:"Inkling 2 Small NIM",nim_inkling_mini:"Inkling 2 Mini NIM",nim_bolt:"Bolt E4B",nim_ultra:"Ultra NIM",nim_lightning:"Lightning NIM",nim_super_vl:"Super VL NIM",nim_nano_omni:"Nano Omni NIM",cf_llama_33:"Llama 70B",cf_mistral_small:"Mistral 24B",cf_qwen_coder:"Qwen Coder",nemotron_ultra:"Ultra",nemotron_lightning:"Lightning",nemotron_super_vl:"Super VL",nemotron_nano_omni:"Nano Omni",glm_53:"GLM 5.3",amd_glm_53_flash:"GLM 5.3 Flash",gemma_4:"Gemma 31B",gemma_26:"Gemma 26B",intellect_4:"Intellect 4",particle_1:"Particle 1",flint_11:"Flint 1.1",liquid_lfm3:"LFM3",glm_47_flash:"GLM 4.7",qwen_38:"Qwen 3.8",gpt_oss_120b:"OSS 120B",gpt_oss_20b:"OSS 20B"};
export function monitorModels(env,health={},budgets={},sharedPaidBudget){
  const statuses=routeStatuses(env,health,Date.now(),budgets,sharedPaidBudget);
  const descriptors={...basic,...Object.fromEntries(claudeIds.filter(id=>statuses[id].paid).map(id=>[id,{label:claude[id][0],short:claude[id][0].slice(7),group:"router"}])),...Object.fromEntries(Object.entries(extraFreeModels).map(([tool,m])=>[tool,{label:m.label,short:shortcuts[tool]??m.label,provider:m.siliconflow?"SiliconFlow":m.orca?"OrcaRouter":m.nim?"NVIDIA NIM":m.amd?"AMD Radeon Cloud":m.google?"Google AI Studio":m.zai?"Z.ai":m.groq?"Groq":m.cloudflare?"Cloudflare Workers AI":"OpenRouter",group:m.siliconflow||m.nim||m.amd||m.google||m.zai||m.groq||m.cloudflare?"direct":"router"}]))};
  return Object.entries(descriptors).filter(([id])=>!isDuplicate(id,env)&&(env.SOLAR_PAID_ONLY!=="true"||statuses[id].paid===true)).map(([tool,m])=>({tool,model:statuses[tool].model,maker:modelMaker(tool),...m,...(["aihubmix","tacklekey"].includes(statuses[tool].provider_id)?{provider:statuses[tool].provider,group:"router",label:m.label.replace(/ · (?:NIM|OrcaRouter|硅基流动|AMD)$/,"")}:{}),configured:statuses[tool].ready===true,keyConfigured:statuses[tool].configured===true,tier:statuses[tool].tier,state:statuses[tool].state,ownerEnabled:statuses[tool].ownerEnabled,enabledByTier:statuses[tool].enabledByTier,tierOptIn:statuses[tool].tierOptIn,siriSelectable:siriSelectable(tool,env),catalogOnly:statuses[tool].catalogOnly===true,paid:statuses[tool].paid===true,health:statuses[tool].health,budget:statuses[tool].budget,sharedPaidBudget:statuses[tool].sharedPaidBudget}));
}
async function scopeOf(request){
  const actor=request.headers.get("x-solar-verified-owner");
  if(!actor)return null;
  // One-way scope to keep separate viewers' metadata isolated, even if sharing changes.
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("mcp-monitor-v1:"+actor));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}
export function beijingDayStart(now){return Math.floor((now+8*3600000)/DAY)*DAY-8*3600000}
export async function resetMonitorFailures(request,env,args,now=Date.now()){
 const scope=await scopeOf(request);
 if(!scope)return {ok:false,reason:"authentication_required"};
 if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).length!==1||args.confirm!==true)return {ok:false,reason:"invalid_reset"};
 try{
  await env.DB.prepare("INSERT INTO monitor_failure_reset(scope,reset_at) VALUES(?,?) ON CONFLICT(scope) DO UPDATE SET reset_at=max(reset_at,excluded.reset_at)").bind(scope,now).run();
  return {ok:true,resetAt:now};
 }catch{return {ok:false,reason:"storage_unavailable"}}
}
const noStore={"Cache-Control":"no-store, private","Vary":"Cookie, Authorization"};
function response(data,status=200){return Response.json(data,{status,headers:noStore});}
function safeNumeric(v,integer=false){
  return typeof v==="number"&&Number.isFinite(v)&&v>=0&&(!integer||Number.isSafeInteger(v))?v:null;
}
function isInference(input,init){
  try{
    const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url);
    if((init?.method??input?.method??"GET").toUpperCase()!=="POST")return false;
    return (url.hostname==="integrate.api.nvidia.com"&&url.pathname==="/v1/chat/completions")||
      (url.hostname==="api.orcarouter.ai"&&url.pathname==="/v1/chat/completions")||
      (url.hostname==="openrouter.ai"&&url.pathname==="/api/v1/chat/completions")||
      (url.hostname==="generativelanguage.googleapis.com"&&/^\/v1beta\/models\/[^/]+:generateContent$/.test(url.pathname))||
      (url.hostname==="developer.amd.com.cn"&&url.pathname==="/radeon/api/v1/chat/completions")||
      (url.hostname==="ark.cn-beijing.volces.com"&&url.pathname==="/api/v3/responses")||
      (url.hostname==="api.z.ai"&&url.pathname==="/api/paas/v4/chat/completions")||
      (url.hostname==="api.siliconflow.cn"&&url.pathname==="/v1/chat/completions")||
      (url.hostname==="aihubmix.com"&&url.pathname==="/gemini/v1beta/models/gemini-3.5-flash-lite:generateContent")||
      (["aihubmix.com","api.tacklekey.com"].includes(url.hostname)&&url.pathname==="/v1/chat/completions")||
      (url.hostname==="api.groq.com"&&url.pathname==="/openai/v1/chat/completions")||
      (url.hostname==="api.cloudflare.com"&&/^\/client\/v4\/accounts\/[a-f0-9]{32}\/ai\/run\/@cf\/[a-z0-9-]+\/[a-z0-9.-]+$/i.test(url.pathname));
  }catch{return false;}
}
async function quiet(action){try{return await action();}catch{return null;}}
function errorCode(dispatched,httpStatus,failed,budgetBlocked,diagnostic,precheckStatus,precheckNetwork){
  if(budgetBlocked)return "BUDGET_EXHAUSTED";
  if(!dispatched)return precheckStatus!==null?"PRECHECK_HTTP_"+precheckStatus:precheckNetwork?"PRECHECK_NETWORK_ERROR":"PRECHECK_BLOCKED";
  if(httpStatus&&httpStatus>=400)return "HTTP_"+httpStatus;
  return failed?(diagnostic??"NO_VALID_RESPONSE"):null;
}

/** Wrap only actual, explicitly named MCP model tools. Monitoring never performs inference. */
export async function monitoredMcp(request,env,fetcher=fetch,handler=mcp,reportedClient="other",defer,balanceFetcher=fetcher){
  if(request.method!=="POST")return handler(request,env,fetcher);
  // Both production transports require persistent health state. Missing binding
  // must not silently route around the circuit breaker (unit adapter tests can
  // still exercise mcp directly without the monitored transport).
  if(!env.DB)return handler(request,{...env,DB:{prepare(){throw Error("health storage unavailable")}}},fetcher);
  const scope=await scopeOf(request);
  if(!scope)return handler(request,env,fetcher);
  try{env=await loadRoutePreferences(env)}catch{return Response.json({jsonrpc:"2.0",id:null,error:{code:-32000,message:"Route preference storage unavailable"}},{status:503,headers:noStore})}
  // Read only authenticated MCP handshake metadata; never persist request content.
  let family=safeClientFamily(reportedClient);
  const parsed=handler===mcp?await parseMcpBody(request,env):undefined;
  try{
    const body=parsed?.body;
    if(!body)throw Error("No parsed handshake");
    if(family==="other")family=clientFamily(body.method==="initialize"?body.params?.clientInfo?.name:body.params?._meta?.["io.modelcontextprotocol/clientInfo"]?.name);
    if(body.method==="initialize"||family!=="other"&&["tools/list","tools/call"].includes(body.method)){
      const now=Date.now();
      await quiet(()=>env.DB.batch([
        env.DB.prepare("DELETE FROM mcp_client_display WHERE updated_at < ?").bind(now-HISTORY_DAYS*DAY),
        env.DB.prepare("INSERT INTO mcp_client_display(scope,event_id,family,updated_at) VALUES(?,'last',?,?) ON CONFLICT(scope,event_id) DO UPDATE SET family=excluded.family,updated_at=excluded.updated_at WHERE excluded.updated_at>=mcp_client_display.updated_at").bind(scope,family,now)
      ]));
    }
  }catch{}
  // Each resolved route (including members of cross_check) gets its own observation.
  const providers=new Set();
  try{return await handler(request,env,fetcher,(route,run)=>observeRoute(route,run,env,fetcher,scope,family,providers,request.signal),parsed)}
  finally{deferOfficialBalances(defer,env,providers,balanceFetcher)}
}
async function observeRoute(route,run,env,fetcher,scope,family,providers,clientSignal){
  const model=monitorModels(env).find(x=>x.tool===route.id);
  const name=route.id+"_ask";
  const id=crypto.randomUUID(),started=Date.now();
  let dispatched=false,httpStatus=null,precheckStatus=null,precheckNetwork=false;
  const db=env.DB;
  const inserted=await quiet(()=>db.batch([
    db.prepare("DELETE FROM mcp_invocations WHERE started_at < ?").bind(started-HISTORY_DAYS*DAY),
    db.prepare("INSERT INTO mcp_invocations (id,scope,tool,model,provider,state,started_at,updated_at,dispatched) VALUES(?,?,?,?,?,'checking',?,?,0)").bind(id,scope,name,model.model,model.provider,started,started)
  ]));
  if(inserted)await quiet(()=>db.batch([db.prepare("DELETE FROM mcp_client_display WHERE updated_at < ?").bind(started-HISTORY_DAYS*DAY),db.prepare("INSERT INTO mcp_client_display(scope,event_id,family,updated_at) VALUES(?,?,?,?)").bind(scope,id,family,started)]));
  const observeFetch=async(input,init)=>{
    const real=isInference(input,init);
    if(real){
      // Only actual dispatched network calls, including billable failures/fallbacks.
      const host=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url).hostname;
      if(host==='aihubmix.com')providers.add('aihubmix');
      if(host==='api.tacklekey.com')providers.add('tacklekey');
      if(host==='api.siliconflow.cn')providers.add('siliconflow');
      if(model.provider==='TackleKey'&&input==='https://aihubmix.com/v1/chat/completions'){
        // Preserve the actual billed provider in the invocation history.
        if(inserted)await quiet(()=>db.prepare("UPDATE mcp_invocations SET provider=?,model=? WHERE id=? AND scope=?").bind('AIHubMix',hubModels[route.id],id,scope).run());
      }
      if(model.provider==='AIHubMix'&&input==='https://api.tacklekey.com/v1/chat/completions'&&tackleBackup[route.id]){
        if(inserted)await quiet(()=>db.prepare("UPDATE mcp_invocations SET provider=?,model=? WHERE id=? AND scope=?").bind('TackleKey',tackleBackup[route.id],id,scope).run());
      }
      httpStatus=null;
      dispatched=true;
      if(inserted)await quiet(()=>db.prepare("UPDATE mcp_invocations SET state='running',dispatched=1,updated_at=? WHERE id=? AND scope=?").bind(Date.now(),id,scope).run());
    }
    try{
      const res=await fetcher(input,init);
      if(real)httpStatus=res.status;
      else if(!res.ok&&Number.isInteger(res.status)&&res.status>=300&&res.status<=599)precheckStatus=res.status;
      return res;
    }catch(e){if(!real)precheckNetwork=true;throw e;}
  };
  // Metadata heartbeat only, independent of upstream traffic; stop it before terminal writes.
  let heartbeatPending=null;
  const heartbeat=inserted?setInterval(()=>{
    if(heartbeatPending)return;
    heartbeatPending=quiet(()=>db.prepare("UPDATE mcp_invocations SET updated_at=? WHERE id=? AND scope=? AND state IN ('checking','running')").bind(Date.now(),id,scope).run()).finally(()=>{heartbeatPending=null});
  },30000):null;
  let result,failed=true,usage=null,budgetBlocked=false,diagnostic=null;
  try{
    result=await run(observeFetch);
    // Parse only structured usage metadata from the MCP result, never write response text.
    try{
      const value=await result.clone().json();
      failed=!!(value.error||value.result?.isError||value.result==null||result.status>=400);
      budgetBlocked=!!value.result?.isError&&typeof value.result?.content?.[0]?.text==="string"&&value.result.content[0].text.startsWith("budget_exhausted:");
      if(failed&&route.id.startsWith("nim_")&&typeof value.result?.content?.[0]?.text==="string"){
        const match=value.result.content[0].text.match(/ NIM_DIAGNOSTIC=(MISSING_BODY|READ_ERROR|INVALID_JSON|UPSTREAM_ERROR|WRONG_MODEL|UNEXPECTED_CHOICE|TOOL_CALL|SIZE_LIMIT|MISSING_DONE|MISSING_MODEL|EMPTY_ANSWER|UNSUPPORTED_FINISH)$/);
        if(match)diagnostic="NIM_"+match[1];
      }
      if(failed&&['AIHubMix','TackleKey','SiliconFlow'].includes(model.provider)){
        const code=value.result?.content?.[0]?.text?.match(/ SOLAR_DIAGNOSTIC=([A-Z_]+)(?: Trace-ID=[0-9a-f-]{36})?$/)?.[1];
        if(Object.hasOwn(failures,code))diagnostic='CHAT_'+code;
      }
      const reported=reportedCompletionMetadata(result);
      if(dispatched&&reported){
        usage=reported.usage;
        if(reported.truncated){if(!failed)diagnostic="CHAT_OUTPUT_TRUNCATED";failed=true;}
      }else if(!failed&&dispatched){const data=JSON.parse(value.result.content?.[0]?.text??"{}");usage=data.usage??null;}
    }catch{failed=true;}
    return result;
  }finally{
    if(heartbeat!==null)clearInterval(heartbeat);
    if(heartbeatPending)await heartbeatPending;
    if(inserted){
      const unknown=dispatched&&failed&&clientSignal?.aborted&&(httpStatus===null||httpStatus===200)&&!usage;
      const now=Date.now(),state=unknown?"unknown":!dispatched?"blocked":failed?"error":"success";
      await quiet(()=>db.prepare("UPDATE mcp_invocations SET state=?, updated_at=?, dispatched=?, duration_ms=?, input_tokens=?, output_tokens=?, cost_usd=?, http_status=?, error_code=? WHERE id=? AND scope=?").bind(state,now,dispatched?1:0,Math.max(0,now-started),safeNumeric(usage?.inputTokens,true),safeNumeric(usage?.outputTokens,true),safeNumeric(usage?.costUSD),safeNumeric(dispatched?httpStatus:precheckStatus,true),unknown?"CLIENT_CANCELLED_UNKNOWN":errorCode(dispatched,httpStatus,failed,budgetBlocked,diagnostic,precheckStatus,precheckNetwork),id,scope).run());
    }
  }
}

const ACTIVE_WINDOW=120000;
// Absence of a heartbeat means the final outcome is unknown, not failure.
// Every provider can stay active indefinitely while heartbeat writes succeed.
const LIVE_EVENTS_LIMIT=40;
function activeQuery(db,scope,now){
 return db.prepare("SELECT "+fields+" FROM mcp_invocations WHERE scope=? AND state='running' AND dispatched=1 AND updated_at>=? ORDER BY updated_at DESC,id DESC LIMIT 160").bind(scope,now-ACTIVE_WINDOW);
}
function recentQuery(db,scope,cutoff){
 return db.prepare("SELECT "+fields+" FROM mcp_invocations WHERE scope=? AND state IN ('success','error') AND dispatched=1 AND updated_at>=? ORDER BY updated_at DESC,id DESC LIMIT 1").bind(scope,cutoff);
}
function latestQuery(db,scope,cutoff,models){
 // 1 bounded index lookup per current route. Avoid sorting the entire 7-day history.
 const ids=models.map(m=>m.tool+"_ask");
 return db.prepare("SELECT "+fields+" FROM mcp_invocations WHERE scope=? AND id IN (SELECT (SELECT i.id FROM mcp_invocations i WHERE i.scope=? AND i.tool=t.tool AND i.started_at>=? ORDER BY i.started_at DESC,i.id DESC LIMIT 1) FROM (SELECT column1 AS tool FROM (VALUES "+ids.map(()=>"(?)").join(",")+")) t)").bind(scope,scope,cutoff,...ids);
}
async function clientMetadata(db,scope,cutoff,events){
 // Exact indexed key lookups; old installations may not have this optional table.
 const ids=[...new Set(["last",...events.map(e=>e.id)])], map=new Map();
 const pending=[];
 for(let i=0;i<ids.length;i+=80){
   const chunk=ids.slice(i,i+80);
   pending.push(quiet(()=>db.prepare("SELECT event_id,family FROM mcp_client_display WHERE scope=? AND updated_at>=? AND event_id IN ("+chunk.map(()=>"?").join(",")+")").bind(scope,cutoff,...chunk).all()));
 }
 for(const rows of await Promise.all(pending))for(const r of rows?.results??[])map.set(r.event_id,safeClientFamily(r.family));
 return map;
}
function normalizedEvent(row,now,clients){
 const unknown=(row.state==="checking"||row.state==="running")&&row.updated_at<now-ACTIVE_WINDOW;
 return {...row,...(unknown?{state:"unknown",error_code:"NO_FINAL_EVENT"}:{}),client_family:clients.get(row.id)??"other"};
}
// Stable revision of current health metadata, including deletions and changes
// that share a timestamp. No provider credentials, prompts or model responses.
async function healthRevision(health){
 const rows=Object.keys(health).sort().map(id=>{const h=health[id];return [id,h.updated_at,h.consecutive_failures,h.last_status,h.last_error_code,h.cooldown_until]});
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(rows)));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
async function liveSnapshot(db,scope,now,cutoff){
 // Frequent foreground polling: indexed active/recent/changed metadata ONLY.
 // No provider settings, decryption, model configuration, quota or stats scans.
 const [[active,completed,changed],health]=await Promise.all([db.batch([
   activeQuery(db,scope,now), recentQuery(db,scope,cutoff),
   db.prepare("SELECT "+fields+" FROM mcp_invocations WHERE scope=? AND updated_at>=? ORDER BY updated_at DESC,id DESC LIMIT "+LIVE_EVENTS_LIMIT).bind(scope,now-ACTIVE_WINDOW)
 ]),readRouteHealth(db)]);
 const a=active.results??[],c=completed.results??[],e=changed.results??[];
 const clients=await clientMetadata(db,scope,cutoff,[...a,...c,...e]);
 const decorate=r=>normalizedEvent(r,now,clients);
 return {view:"live",healthRevision:await healthRevision(health),activeEvents:a.map(decorate),recentCompleted:c[0]?decorate(c[0]):null,events:e.map(decorate),lastClient:clients.get("last")??null,serverTime:now};
}

/** Owner-private, per-user scoped. Polling never reads prompts or calls a model. */
export async function monitorSnapshot(request,env){
  if(request.method!=="GET")return response({error:"method_not_allowed"},405);
  const scope=await scopeOf(request);
  if(!scope)return response({error:"authentication_required"},401);
  const now=Date.now(),cutoff=now-HISTORY_DAYS*DAY,day=now-DAY,view=new URL(request.url).searchParams.get("view");
  if(view==="live"){
    if(!env.DB)return response({error:"storage_unavailable",serverTime:now},503);
    try{return response(await liveSnapshot(env.DB,scope,now,cutoff))}catch{return response({error:"storage_unavailable",serverTime:now},503)}
  }
  // Default remains the full legacy snapshot. The dashboard explicitly asks
  // for a lightweight summary or full history on demand.
  const includeHistory=view!=="summary";
  let models;
  if(!env.DB)return response({error:"storage_unavailable",models:monitorModels(env),serverTime:now},503);
  try{
    // Preferences, health and local ledgers are independent reads. None of
    // these calls reaches a model; don't serialize their database latency.
    // The selected tool IDs depend only on the provider configuration, not
    // on preferences, health or local counters. Start the history/statistics
    // batch in parallel with those other reads, then join at a single barrier.
    const selectedTools=[...Object.keys(basic),...Object.keys(extraFreeModels),...claudeIds].filter(id=>!isDuplicate(id,env)).map(tool=>({tool}));
    const todayStart=beijingDayStart(now);
    const [preferred,health,budgets,paidBudget,[rows,latest,stats,active,completed,today,failure],sfBalance,siri,dialogue]=await Promise.all([
      loadRoutePreferences(env),readRouteHealth(env.DB),readRouteBudgets(env.DB,now,env),readSharedPaidBudget(env),Promise.resolve().then(()=>env.DB.batch([
      env.DB.prepare("SELECT "+fields+" FROM mcp_invocations WHERE scope=? AND started_at>=? ORDER BY started_at DESC,id DESC LIMIT "+(includeHistory?160:12)).bind(scope,cutoff),
      view===null?env.DB.prepare("SELECT "+fields+" FROM (SELECT "+fields+", row_number() OVER (PARTITION BY tool ORDER BY started_at DESC,id DESC) AS rn FROM mcp_invocations WHERE scope=? AND started_at>=?) WHERE rn=1").bind(scope,cutoff):latestQuery(env.DB,scope,cutoff,selectedTools),
      env.DB.prepare("SELECT count(*) AS attempts, COALESCE(sum(dispatched),0) AS calls, COALESCE(sum(CASE WHEN state='success' THEN 1 ELSE 0 END),0) AS success, COALESCE(sum(CASE WHEN state='error' THEN 1 ELSE 0 END),0) AS errors, COALESCE(sum(CASE WHEN state='blocked' THEN 1 ELSE 0 END),0) AS blocked, COALESCE(sum(input_tokens),0) AS inputTokens, COALESCE(sum(output_tokens),0) AS outputTokens, count(input_tokens) AS inputReported, count(output_tokens) AS outputReported, sum(cost_usd) AS knownCostUSD, count(cost_usd) AS costReported FROM mcp_invocations WHERE scope=? AND started_at>=?").bind(scope,day),
      activeQuery(env.DB,scope,now),recentQuery(env.DB,scope,cutoff),
      env.DB.prepare("SELECT count(*) AS attempts, COALESCE(sum(dispatched),0) AS calls, COALESCE(sum(CASE WHEN state='success' THEN 1 ELSE 0 END),0) AS success, COALESCE(sum(CASE WHEN state='error' THEN 1 ELSE 0 END),0) AS errors, COALESCE(sum(CASE WHEN state='blocked' THEN 1 ELSE 0 END),0) AS blocked, COALESCE(sum(input_tokens),0) AS inputTokens, COALESCE(sum(output_tokens),0) AS outputTokens, count(input_tokens) AS inputReported, count(output_tokens) AS outputReported, sum(cost_usd) AS knownCostUSD, count(cost_usd) AS costReported FROM mcp_invocations WHERE scope=? AND started_at>=?").bind(scope,todayStart),
      env.DB.prepare("SELECT max(?, COALESCE((SELECT reset_at+1 FROM monitor_failure_reset WHERE scope=?),0)) AS since, (SELECT count(*) FROM mcp_invocations WHERE scope=? AND state='error' AND updated_at>=max(?,COALESCE((SELECT reset_at+1 FROM monitor_failure_reset WHERE scope=?),0))) AS count").bind(todayStart,scope,scope,todayStart,scope)
    ])),quiet(()=>readSFBalance(env,now)),quiet(()=>readSiriPreference(env)),quiet(()=>readDialoguePreference(env))]);
    env=preferred;models=monitorModels(env,health,budgets,paidBudget);
    const e=rows.results??[],l=latest.results??[],a=active.results??[],c=completed.results??[];
    const clients=await clientMetadata(env.DB,scope,cutoff,[...e,...l,...a,...c]);
    const decorate=r=>normalizedEvent(r,now,clients);
    const {available,...siliconflow}=paidBudget?.available===true?paidBudget:{};
    const routeState=routeStatuses(env,health,now,budgets,paidBudget);
    const tasks=effectiveTaskRoutes(routeState,now,env);
    const siriQuick=siri?siriVoiceCandidates(routeState,undefined,"你好",{...env,SIRI_UI_PREFERENCE:siri},{count:1}).at(-1)??null:null;
    return response({view:includeHistory?"history":"summary",historyIncluded:includeHistory,healthRevision:await healthRevision(health),siliconflow:available===true?siliconflow:undefined,siliconflowBudgetAvailable:paidBudget?.available,sfBalance,models,tasks,events:e.map(decorate),latest:l.map(decorate),activeEvents:a.map(decorate),recentCompleted:c[0]?decorate(c[0]):null,lastClient:clients.get("last")??null,stats:stats.results?.[0]??{},todayStats:today.results?.[0]??{},failureStats:{...failure.results?.[0],dayStart:todayStart,nextReset:todayStart+DAY},serverTime:now,historyDays:HISTORY_DAYS,settings:{legacyTools:legacyToolsEnabled(env),siri,siriQuick,dialogue:dialogueSummary(dialogue,routeState,env,now)}});
  }catch{return response({error:"storage_unavailable",models:models??monitorModels(env),serverTime:now},503);}
}

/** Read-only account allowance plus local observed recent token usage. */
export async function quotaSnapshot(request,env,fetcher=fetch){
  if(request.method!=="GET")return response({error:"method_not_allowed"},405);
  const scope=await scopeOf(request);
  if(!scope)return response({error:"authentication_required"},401);
  const now=Date.now(),quick=new URL(request.url).searchParams.get("view")==="quick";
  const [providers,rows,official]=await Promise.all([
    readSharedPaidBudget(env).then(paidBudget=>providerQuotas(env,fetcher,paidBudget,{probeLive:!quick})),
    quiet(()=>env.DB.prepare("SELECT provider, sum(input_tokens) AS inputTokens, sum(output_tokens) AS outputTokens, count(*) AS calls FROM mcp_invocations WHERE scope=? AND started_at>=? AND dispatched=1 GROUP BY provider").bind(scope,now-DAY).all()),
    quiet(async()=>{if(!quick)await refreshOfficialBalances(env,undefined,fetcher);return readOfficialQuotaSnapshots(env,Date.now())})
  ]);
  // Observed usage is incomplete in case of unreported, failed or outside-MCP calls.
  const local=rows?.results??null;
  return response({providers:providers.map(p=>({...p,officialSnapshot:official?.[p.id]??null,local24h:local===null?null:local.find(r=>r.provider===p.provider)??{calls:0,inputTokens:null,outputTokens:null}})),serverTime:now,...(quick?{view:"quick"}:{})});
}

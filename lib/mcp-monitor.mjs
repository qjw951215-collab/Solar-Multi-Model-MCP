import {readSF} from "./siliconflow.mjs";
import {mcp} from "./gemini-mcp.mjs";
import {clientFamily,safeClientFamily} from "./client-display.mjs";
import {modelsStatus, extraFreeModels, routeStatuses, legacyToolsEnabled} from "./config-schema.mjs";
import {loadRoutePreferences} from "./route-preferences.mjs";
import {readRouteBudgets} from "./route-budgets.mjs";
import {readRouteHealth} from "./route-health.mjs";

import {providerQuotas} from "./quotas.mjs";

export const HISTORY_DAYS=7;
const DAY=86_400_000;
const fields="id,tool,model,provider,state,started_at,updated_at,dispatched,duration_ms,input_tokens,output_tokens,cost_usd,http_status,error_code";
const basic={gemini:{label:"Gemini 3.5 Flash-Lite",short:"Gemini",provider:"Google AI Studio",group:"direct"},doubao:{label:"豆包 Coze-2.2 Turbo",short:"豆包",provider:"火山方舟",group:"direct"},deepseek:{label:"DeepSeek V4.1 Flash",short:"DeepSeek",provider:"AMD Radeon Cloud",group:"direct"}};
const shortcuts={orca_deepseek:"DeepSeek 1214",gemini_helium:"Gemini Helium",gemini_hydrogen:"Gemini Hydrogen",amd_qwen4:"Qwen4 35B",amd_qwen_flash:"Qwen Flash",amd_mimo:"MiMo 2.6",amd_hy:"混元 4.1",amd_muse:"Muse 30B",cf_llama4:"Llama 4",cf_granite:"Granite 4",nim_minimax_m31:"MiniMax M3.1 Flash NIM",nim_step5:"Step 5 Preview NIM",nim_inkling_small:"Inkling 2 Small NIM",nim_inkling_mini:"Inkling 2 Mini NIM",nim_bolt:"Bolt E4B",nim_ultra:"Ultra NIM",nim_lightning:"Lightning NIM",nim_super_vl:"Super VL NIM",nim_nano_omni:"Nano Omni NIM",cf_llama_33:"Llama 70B",cf_mistral_small:"Mistral 24B",cf_qwen_coder:"Qwen Coder",nemotron_ultra:"Ultra",nemotron_lightning:"Lightning",nemotron_super_vl:"Super VL",nemotron_nano_omni:"Nano Omni",glm_53:"GLM 5.3",amd_glm_53_flash:"GLM 5.3 Flash",gemma_4:"Gemma 31B",gemma_26:"Gemma 26B",intellect_4:"Intellect 4",particle_1:"Particle 1",flint_11:"Flint 1.1",liquid_lfm3:"LFM3",glm_47_flash:"GLM 4.7",qwen_38:"Qwen 3.8",gpt_oss_120b:"OSS 120B",gpt_oss_20b:"OSS 20B"};
export function monitorModels(env,health={},budgets={}){
  const statuses=routeStatuses(env,health,Date.now(),budgets);
  const descriptors={...basic,...Object.fromEntries(Object.entries(extraFreeModels).map(([tool,m])=>[tool,{label:m.label,short:shortcuts[tool]??m.label,provider:m.siliconflow?"SiliconFlow":m.orca?"OrcaRouter":m.nim?"NVIDIA NIM":m.amd?"AMD Radeon Cloud":m.google?"Google AI Studio":m.zai?"Z.ai":m.groq?"Groq":m.cloudflare?"Cloudflare Workers AI":"OpenRouter",group:m.siliconflow||m.nim||m.amd||m.google||m.zai||m.groq||m.cloudflare?"direct":"router"}]))};
  return Object.entries(descriptors).map(([tool,m])=>({tool,model:statuses[tool].model,...m,configured:statuses[tool].ready===true,keyConfigured:statuses[tool].configured===true,tier:statuses[tool].tier,state:statuses[tool].state,ownerEnabled:statuses[tool].ownerEnabled,enabledByTier:statuses[tool].enabledByTier,tierOptIn:statuses[tool].tierOptIn,health:statuses[tool].health,budget:statuses[tool].budget}));
}
async function scopeOf(request){
  const actor=request.headers.get("x-solar-verified-owner");
  if(!actor)return null;
  // One-way scope to keep separate viewers' metadata isolated, even if sharing changes.
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("mcp-monitor-v1:"+actor));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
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
      (url.hostname==="api.groq.com"&&url.pathname==="/openai/v1/chat/completions")||
      (url.hostname==="api.cloudflare.com"&&/^\/client\/v4\/accounts\/[a-f0-9]{32}\/ai\/run\/@cf\/[a-z0-9-]+\/[a-z0-9.-]+$/i.test(url.pathname));
  }catch{return false;}
}
async function quiet(action){try{return await action();}catch{return null;}}
function errorCode(dispatched,httpStatus,failed,budgetBlocked,diagnostic){
  if(budgetBlocked)return "BUDGET_EXHAUSTED";
  if(!dispatched)return "PRECHECK_BLOCKED";
  if(httpStatus&&httpStatus>=400)return "HTTP_"+httpStatus;
  return failed?(diagnostic??"NO_VALID_RESPONSE"):null;
}

/** Wrap only actual, explicitly named MCP model tools. Monitoring never performs inference. */
export async function monitoredMcp(request,env,fetcher=fetch,handler=mcp,reportedClient="other"){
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
  try{
    const body=await request.clone().json();
    if(family==="other"&&body.method==="initialize")family=clientFamily(body.params?.clientInfo?.name);
    if(body.method==="initialize"||family!=="other"&&["tools/list","tools/call"].includes(body.method)){
      const now=Date.now();
      await quiet(()=>env.DB.batch([
        env.DB.prepare("DELETE FROM mcp_client_display WHERE updated_at < ?").bind(now-HISTORY_DAYS*DAY),
        env.DB.prepare("INSERT INTO mcp_client_display(scope,event_id,family,updated_at) VALUES(?,'last',?,?) ON CONFLICT(scope,event_id) DO UPDATE SET family=excluded.family,updated_at=excluded.updated_at WHERE excluded.updated_at>=mcp_client_display.updated_at").bind(scope,family,now)
      ]));
    }
  }catch{}
  // Each resolved route (including members of cross_check) gets its own observation.
  return handler(request,env,fetcher,(route,run)=>observeRoute(route,run,env,fetcher,scope,family));
}
async function observeRoute(route,run,env,fetcher,scope,family){
  const model=monitorModels(env).find(x=>x.tool===route.id);
  const name=route.id+"_ask";
  const id=crypto.randomUUID(),started=Date.now();
  let dispatched=false,httpStatus=null;
  const db=env.DB;
  const inserted=await quiet(()=>db.batch([
    db.prepare("DELETE FROM mcp_invocations WHERE started_at < ?").bind(started-HISTORY_DAYS*DAY),
    db.prepare("INSERT INTO mcp_invocations (id,scope,tool,model,provider,state,started_at,updated_at,dispatched) VALUES(?,?,?,?,?,'checking',?,?,0)").bind(id,scope,name,model.model,model.provider,started,started)
  ]));
  if(inserted)await quiet(()=>db.batch([db.prepare("DELETE FROM mcp_client_display WHERE updated_at < ?").bind(started-HISTORY_DAYS*DAY),db.prepare("INSERT INTO mcp_client_display(scope,event_id,family,updated_at) VALUES(?,?,?,?)").bind(scope,id,family,started)]));
  const observeFetch=async(input,init)=>{
    const real=isInference(input,init);
    if(real){
      dispatched=true;
      if(inserted)await quiet(()=>db.prepare("UPDATE mcp_invocations SET state='running',dispatched=1,updated_at=? WHERE id=? AND scope=?").bind(Date.now(),id,scope).run());
    }
    const res=await fetcher(input,init);
    if(real)httpStatus=res.status;
    return res;
  };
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
      if(!failed&&dispatched){const data=JSON.parse(value.result.content?.[0]?.text??"{}");usage=data.usage??null;}
    }catch{failed=true;}
    return result;
  }finally{
    if(inserted){
      const now=Date.now(),state=!dispatched?"blocked":failed?"error":"success";
      await quiet(()=>db.prepare("UPDATE mcp_invocations SET state=?, updated_at=?, dispatched=?, duration_ms=?, input_tokens=?, output_tokens=?, cost_usd=?, http_status=?, error_code=? WHERE id=? AND scope=?").bind(state,now,dispatched?1:0,Math.max(0,now-started),safeNumeric(usage?.inputTokens,true),safeNumeric(usage?.outputTokens,true),safeNumeric(usage?.costUSD),safeNumeric(httpStatus,true),errorCode(dispatched,httpStatus,failed,budgetBlocked,diagnostic),id,scope).run());
    }
  }
}

/** Owner-private, per-user scoped. Polling never reads prompts or calls a model. */
export async function monitorSnapshot(request,env){
  if(request.method!=="GET")return response({error:"method_not_allowed"},405);
  const scope=await scopeOf(request);
  if(!scope)return response({error:"authentication_required"},401);
  const now=Date.now();
  let models=monitorModels(env);
  if(!env.DB)return response({error:"storage_unavailable",models,serverTime:now},503);
  const cutoff=now-HISTORY_DAYS*DAY,day=now-DAY;
  try{
    env=await loadRoutePreferences(env);
    const [health,budgets]=await Promise.all([readRouteHealth(env.DB),readRouteBudgets(env.DB)]);
    models=monitorModels(env,health,budgets);
    const [rows,latest,stats]=await env.DB.batch([
      env.DB.prepare("SELECT "+fields+" FROM mcp_invocations WHERE scope=? AND started_at>=? ORDER BY started_at DESC LIMIT 160").bind(scope,cutoff),
      env.DB.prepare("SELECT "+fields+" FROM (SELECT "+fields+", row_number() OVER (PARTITION BY tool ORDER BY started_at DESC,id DESC) AS rn FROM mcp_invocations WHERE scope=? AND started_at>=?) WHERE rn=1").bind(scope,cutoff),
      env.DB.prepare("SELECT count(*) AS attempts, COALESCE(sum(dispatched),0) AS calls, COALESCE(sum(CASE WHEN state='success' THEN 1 ELSE 0 END),0) AS success, COALESCE(sum(CASE WHEN state='error' THEN 1 ELSE 0 END),0) AS errors, COALESCE(sum(CASE WHEN state='blocked' THEN 1 ELSE 0 END),0) AS blocked, COALESCE(sum(input_tokens),0) AS inputTokens, COALESCE(sum(output_tokens),0) AS outputTokens, count(input_tokens) AS inputReported, count(output_tokens) AS outputReported, sum(cost_usd) AS knownCostUSD, count(cost_usd) AS costReported FROM mcp_invocations WHERE scope=? AND started_at>=?").bind(scope,day)
    ]);
    // A terminated worker may leave a transient row; only show it as active within 2 minutes.
    const normalize=row=>((row.state==="checking"||row.state==="running")&&row.updated_at<now-120000)?{...row,state:"interrupted",error_code:"NO_FINAL_EVENT"}:row;
    // Optional metadata table makes a rolling upgrade safe: older deployments still work.
    const clients=await quiet(()=>env.DB.prepare("SELECT event_id,family FROM mcp_client_display WHERE scope=? AND updated_at>=? ORDER BY CASE WHEN event_id='last' THEN 0 ELSE 1 END,updated_at DESC LIMIT 201").bind(scope,cutoff).all());
    const familyById=new Map((clients?.results??[]).map(r=>[r.event_id,safeClientFamily(r.family)]));
    const decorate=r=>({...normalize(r),client_family:familyById.get(r.id)??"other"});
    const siliconflow=env.SILICONFLOW_PAID_CONFIRMED==="true"?await quiet(()=>readSF(env.DB)):undefined;
    return response({siliconflow,models,events:(rows.results??[]).map(decorate),latest:(latest.results??[]).map(decorate),lastClient:familyById.get("last")??null,stats:stats.results?.[0]??{},serverTime:now,historyDays:HISTORY_DAYS,settings:{legacyTools:legacyToolsEnabled(env)}});
  }catch{return response({error:"storage_unavailable",models,serverTime:now},503);}
}

/** Read-only account allowance plus local observed recent token usage. */
export async function quotaSnapshot(request,env,fetcher=fetch){
  if(request.method!=="GET")return response({error:"method_not_allowed"},405);
  const scope=await scopeOf(request);
  if(!scope)return response({error:"authentication_required"},401);
  const now=Date.now();
  const [providers,rows]=await Promise.all([
    providerQuotas(env,fetcher),
    quiet(()=>env.DB.prepare("SELECT provider, sum(input_tokens) AS inputTokens, sum(output_tokens) AS outputTokens, count(*) AS calls FROM mcp_invocations WHERE scope=? AND started_at>=? AND dispatched=1 GROUP BY provider").bind(scope,now-DAY).all())
  ]);
  // Observed usage is incomplete in case of unreported, failed or outside-MCP calls.
  const local=rows?.results??null;
  return response({providers:providers.map(p=>({...p,local24h:local===null?null:local.find(r=>r.provider===p.provider)??{calls:0,inputTokens:null,outputTokens:null}})),serverTime:now});
}

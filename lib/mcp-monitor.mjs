import {loadSFSkillConfirmation} from "./sf-skill-confirmation.mjs";
import {isSFSkill} from "./sf-skills.mjs";
import {MANAGED_PROVIDER_PROBE_REVISION} from './verified-providers.mjs';
import {claude,claudeIds} from './claude.mjs';
import {deferOfficialBalances,refreshOfficialBalances} from './official-balance-sync.mjs';
import {readOfficialQuotaSnapshots} from "./official-quota-snapshots.mjs";
import {readSFBalance} from "./sf-balance.mjs";
import {readDialoguePreference,dialogueSummary} from "./dialogue-preferences.mjs";
import {readSiriSettings,siriSelectable} from "./siri-preferences.mjs";
import {isDuplicate,effectiveTaskRoutes} from "./selection.mjs";
import {modelMaker} from "./model-makers.mjs";
import {siriVoiceCandidates} from "./siri-voice.mjs";
import {mcp,parseMcpBody,toolRecoveryInfo} from "./gemini-mcp.mjs";
import {clientFamily,safeClientFamily} from "./client-display.mjs";
import {extraFreeModels, routes, routeStatuses, legacyToolsEnabled} from "./config-schema.mjs";
import {loadRoutePreferences} from "./route-preferences.mjs";
import {readRouteBudgets,readSharedPaidBudget} from "./route-budgets.mjs";
import {readRouteHealth} from "./route-health.mjs";

import {hubModels} from './aihubmix.mjs';
import {tackleBackup,tackleModels} from './tacklekey.mjs';
import {paidSF,freeSF} from './siliconflow.mjs';
import {failures,reportedCompletionMetadata,recordCompletionMetadata} from './paid-chat.mjs';
import {providerQuotas} from "./quotas.mjs";

export const HISTORY_DAYS=7;
const DAY=86_400_000;
const fields="id,tool,model,provider,state,started_at,updated_at,dispatched,duration_ms,input_tokens,output_tokens,cost_usd,http_status,error_code";
const basic={gemini:{label:"Gemini 3.5 Flash-Lite",short:"Gemini",provider:"Google AI Studio",group:"direct"},doubao:{label:"豆包 Coze-2.2 Turbo",short:"豆包",provider:"火山方舟",group:"direct"},deepseek:{label:"DeepSeek V4.1 Flash",short:"DeepSeek",provider:"AMD Radeon Cloud",group:"direct"}};
const shortcuts={orca_deepseek:"DeepSeek 1214",gemini_helium:"Gemini Helium",gemini_hydrogen:"Gemini Hydrogen",amd_qwen4:"Qwen4 35B",amd_qwen_flash:"Qwen Flash",amd_mimo:"MiMo 2.6",amd_hy:"混元 4.1",amd_muse:"Muse 30B",cf_llama4:"Llama 4",cf_granite:"Granite 4",nim_minimax_m31:"MiniMax M3.1 Flash NIM",nim_step5:"Step 5 Preview NIM",nim_inkling_small:"Inkling 2 Small NIM",nim_inkling_mini:"Inkling 2 Mini NIM",nim_bolt:"Bolt E4B",nim_ultra:"Ultra NIM",nim_lightning:"Lightning NIM",nim_super_vl:"Super VL NIM",nim_nano_omni:"Nano Omni NIM",cf_llama_33:"Llama 70B",cf_mistral_small:"Mistral 24B",cf_qwen_coder:"Qwen Coder",nemotron_ultra:"Ultra",nemotron_lightning:"Lightning",nemotron_super_vl:"Super VL",nemotron_nano_omni:"Nano Omni",glm_53:"GLM 5.3",amd_glm_53_flash:"GLM 5.3 Flash",gemma_4:"Gemma 31B",gemma_26:"Gemma 26B",intellect_4:"Intellect 4",particle_1:"Particle 1",flint_11:"Flint 1.1",liquid_lfm3:"LFM3",glm_47_flash:"GLM 4.7",qwen_38:"Qwen 3.8",gpt_oss_120b:"OSS 120B",gpt_oss_20b:"OSS 20B"};
export function monitorModels(env,health={},budgets={},sharedPaidBudget){
  const statuses=routeStatuses(env,health,Date.now(),budgets,sharedPaidBudget);
  const descriptors={...basic,...Object.fromEntries(claudeIds.filter(id=>statuses[id].paid).map(id=>[id,{label:claude[id][0],short:claude[id][0].slice(7),group:"router"}])),...Object.fromEntries(Object.entries(extraFreeModels).map(([tool,m])=>[tool,{label:m.label,short:shortcuts[tool]??m.label,provider:m.siliconflow?"SiliconFlow":m.orca?"OrcaRouter":m.nim?"NVIDIA NIM":m.amd?"AMD Radeon Cloud":m.google?"Google AI Studio":m.zai?"Z.ai":m.groq?"Groq":m.cloudflare?"Cloudflare Workers AI":"OpenRouter",group:m.siliconflow||m.nim||m.amd||m.google||m.zai||m.groq||m.cloudflare?"direct":"router"}]))};
  return Object.entries(descriptors).filter(([id])=>!isDuplicate(id,env)&&(env.SOLAR_PAID_ONLY!=="true"||statuses[id].paid===true)).map(([tool,m])=>({tool,provider_id:statuses[tool].provider_id,model:statuses[tool].model,maker:modelMaker(tool),...m,...(["aihubmix","tacklekey"].includes(statuses[tool].provider_id)?{provider:statuses[tool].provider,group:"router",label:m.label.replace(/ · (?:NIM|OrcaRouter|硅基流动|AMD)$/,"")}:{}),configured:statuses[tool].ready===true,keyConfigured:statuses[tool].configured===true,tier:statuses[tool].tier,state:statuses[tool].state,ownerEnabled:statuses[tool].ownerEnabled,enabledByTier:statuses[tool].enabledByTier,tierOptIn:statuses[tool].tierOptIn,siriSelectable:siriSelectable(tool,env),catalogOnly:statuses[tool].catalogOnly===true,paid:statuses[tool].paid===true,health:statuses[tool].health,budget:statuses[tool].budget,sharedPaidBudget:statuses[tool].sharedPaidBudget,...(statuses[tool].primary?{primary:statuses[tool].primary}:{}),...(statuses[tool].fallback?{fallback:statuses[tool].fallback}:{}),...(statuses[tool].legacyHealth?{legacyHealth:statuses[tool].legacyHealth}:{}),...(statuses[tool].actualVerification?{actualVerification:statuses[tool].actualVerification}:{}),...(statuses[tool].historicalVerification?{historicalVerification:statuses[tool].historicalVerification}:{})}));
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
export function isInference(input,init){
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
      (url.hostname==="api.siliconflow.cn"&&["/v1/chat/completions","/v1/images/generations"].includes(url.pathname))||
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
  if(httpStatus===403&&["PROVIDER_REGION_RESTRICTED","PROVIDER_QUOTA_REFUSAL","PROVIDER_IP_RESTRICTED","PROVIDER_MODEL_RESTRICTED","PROVIDER_GROUP_RESTRICTED","PROVIDER_ACCOUNT_VERIFICATION"].includes(diagnostic))return diagnostic;
   if(httpStatus&&httpStatus>=400)return "HTTP_"+httpStatus;
  return failed?(diagnostic??"NO_VALID_RESPONSE"):null;
}

/** Wrap only actual, explicitly named MCP model tools. Monitoring never performs inference. */
export async function monitoredMcp(request,env,fetcher=fetch,handler=mcp,reportedClient="other",defer,balanceFetcher=fetcher){
  if(request.method!=="POST")return handler(request,env,fetcher);
  // Both production transports require persistent health state. Missing binding
  // must not silently route around the circuit breaker (unit adapter tests can
  // still exercise mcp directly without the monitored transport).
  if(!env.DB)return handler(request,{...await loadSFSkillConfirmation(env),DB:{prepare(){throw Error("health storage unavailable")}}},fetcher);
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
  // Only specialist discovery, explicit calls and tool-status requests access
  // independent confirmation storage. Normal chat inference is unchanged.
  const method=parsed?.body?.method,name=parsed?.body?.params?.name;
  if(method==="tools/list"||method==="tools/call"&&(isSFSkill(name)||name==="models_status"&&parsed.body.params?.arguments?.include_tools===true))env=await loadSFSkillConfirmation(env);
  // Each resolved route (including members of cross_check) gets its own observation.
  const providers=new Set();
  try{return await handler(request,{...env,SOLAR_ASYNC_CLIENT:family},fetcher,(route,run)=>observeRoute(route,run,env,fetcher,scope,family,providers,request.signal),parsed)}
  finally{deferOfficialBalances(defer,env,providers,balanceFetcher)}
}
// Provider/model identity comes solely from the route catalog and exact
// allowed endpoint, never from user prompts, request JSON or upstream bodies.
function attemptIdentity(route,model,host){
  if(host==="aihubmix.com"&&Object.hasOwn(hubModels,route.id))return {provider:"AIHubMix",model:hubModels[route.id]};
  const tackle=tackleModels[route.id]??tackleBackup[route.id];
  if(host==="api.tacklekey.com"&&tackle)return {provider:"TackleKey",model:tackle};
  const sf=paidSF[route.id]?.[0]??freeSF[route.id];
  if(host==="api.siliconflow.cn"&&sf)return {provider:"SiliconFlow",model:sf};
  return {provider:model.provider,model:model.model};
}
async function observeRoute(route,run,env,fetcher,scope,family,providers,clientSignal,options={}){
  const model=options.model??monitorModels(env).find(x=>x.tool===route.id)??{model:route.model,provider:route.provider};
  const name=route.id+(options.probe?"_probe":"_ask");
  const baseId=crypto.randomUUID();
  let id=baseId,started=Date.now(),sequence=0,identity={provider:model.provider,model:model.model};
  let dispatched=false,httpStatus=null,precheckStatus=null,precheckNetwork=false;
  const db=env.DB;
  let inserted=await quiet(()=>db.batch([
    db.prepare("DELETE FROM mcp_invocations WHERE started_at < ?").bind(started-HISTORY_DAYS*DAY),
    db.prepare("INSERT INTO mcp_invocations (id,scope,tool,model,provider,state,started_at,updated_at,dispatched) VALUES(?,?,?,?,?,'checking',?,?,0)").bind(id,scope,name,identity.model,identity.provider,started,started)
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
      const nextIdentity=attemptIdentity(route,model,host),now=Date.now();
      if(dispatched){
        // A same-model backup is a distinct, actual provider POST. Preserve
        // the prior HTTP refusal and never transfer the backup's receipt to it.
        // If there is no definitive HTTP outcome, mark it unknown, not success.
        // Derived suffix gives deterministic ordering even within one ms.
        const previous={id,started,httpStatus,inserted};
        id=baseId+"-"+String(++sequence).padStart(6,"0");
        started=now;
        const known=Number.isInteger(previous.httpStatus)&&previous.httpStatus>=400&&previous.httpStatus<=599;
        if(heartbeatPending)await heartbeatPending;
        inserted=await quiet(()=>db.batch([
          ...(previous.inserted?[db.prepare("UPDATE mcp_invocations SET state=?,updated_at=?,duration_ms=?,http_status=?,error_code=? WHERE id=? AND scope=?").bind(known?"error":"unknown",now,Math.max(0,now-previous.started),safeNumeric(previous.httpStatus,true),known?"HTTP_"+previous.httpStatus:"ATTEMPT_OUTCOME_UNKNOWN",previous.id,scope)]:[]),
          db.prepare("INSERT INTO mcp_invocations (id,scope,tool,model,provider,state,started_at,updated_at,dispatched) VALUES(?,?,?,?,?,'running',?,?,1)").bind(id,scope,name,nextIdentity.model,nextIdentity.provider,started,started),
          db.prepare("INSERT INTO mcp_client_display(scope,event_id,family,updated_at) VALUES(?,?,?,?)").bind(scope,id,family,started)
        ]));
        precheckStatus=null;precheckNetwork=false;
      }else if(inserted)await quiet(()=>db.prepare("UPDATE mcp_invocations SET state='running',dispatched=1,updated_at=?,provider=?,model=? WHERE id=? AND scope=?").bind(now,nextIdentity.provider,nextIdentity.model,id,scope).run());
      identity=nextIdentity;
      httpStatus=null;
      dispatched=true;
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
    if(heartbeatPending||!inserted)return;
    const activeId=id;
    heartbeatPending=quiet(()=>db.prepare("UPDATE mcp_invocations SET updated_at=? WHERE id=? AND scope=? AND state IN ('checking','running')").bind(Date.now(),activeId,scope).run()).finally(()=>{heartbeatPending=null});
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
      if(failed){
        const code=value.result?.content?.[0]?.text?.match(/ SOLAR_DIAGNOSTIC=([A-Z_]+)(?: Trace-ID=[0-9a-f-]{36})?$/)?.[1];
        if(Object.hasOwn(failures,code))diagnostic='CHAT_'+code;
      }
      const reported=reportedCompletionMetadata(result);
      if(dispatched&&reported){
        usage=reported.usage;
        if(reported.refusalCode)diagnostic=reported.refusalCode;
        if(reported.truncated){if(!failed)diagnostic="CHAT_OUTPUT_TRUNCATED";failed=true;}
      }else if(!failed&&dispatched){const data=JSON.parse(value.result.content?.[0]?.text??"{}");usage=data.usage??null;}
    }catch{failed=true;}
    return result;
  }finally{
    if(heartbeat!==null)clearInterval(heartbeat);
    if(heartbeatPending)await heartbeatPending;
    if(inserted){
      const probeUnknown=options.probe&&options.outcome?.()==="unknown";
      const clientUnknown=clientSignal?.aborted&&(httpStatus===null||httpStatus===200)&&!usage;
      const transportUnknown=dispatched&&failed&&(httpStatus===null||httpStatus===408||httpStatus>=500||["CHAT_TIMEOUT","CHAT_NETWORK","CHAT_STREAM_INCOMPLETE"].includes(diagnostic));
      const unknown=dispatched&&failed&&(probeUnknown||clientUnknown||transportUnknown);
      // Trusted per-attempt transport outcome for the workflow caller. Do
      // not infer network state from vendor/model-generated prose.
      if(result instanceof Response)recordCompletionMetadata(result,{...reportedCompletionMetadata(result),attemptOutcome:!dispatched?"not_dispatched":unknown?"unknown":failed?"failed":"completed"});
      const now=Date.now(),state=unknown?"unknown":!dispatched?"blocked":failed?"error":"success";
      await quiet(()=>db.prepare("UPDATE mcp_invocations SET state=?, updated_at=?, dispatched=?, duration_ms=?, input_tokens=?, output_tokens=?, cost_usd=?, http_status=?, error_code=? WHERE id=? AND scope=?").bind(state,now,dispatched?1:0,Math.max(0,now-started),safeNumeric(usage?.inputTokens,true),safeNumeric(usage?.outputTokens,true),safeNumeric(usage?.costUSD),safeNumeric(dispatched?httpStatus:precheckStatus,true),unknown?(probeUnknown?"PROBE_OUTCOME_UNKNOWN":clientUnknown?"CLIENT_CANCELLED_UNKNOWN":errorCode(dispatched,httpStatus,failed,budgetBlocked,diagnostic,precheckStatus,precheckNetwork)??"ATTEMPT_OUTCOME_UNKNOWN"):errorCode(dispatched,httpStatus,failed,budgetBlocked,diagnostic,precheckStatus,precheckNetwork),id,scope).run());
    }
  }
}

// Explicit owner/admin verification is a real upstream attempt, distinct
// from normal conversation history and latest logical-route state. Reuse the
// same observer but store a _probe tool label, never prompt or synthetic answer.
// The caller has already authenticated the owner and validated allowed IDs.
export async function monitoredProviderProbe(env,{owner,provider,routeId,fetcher=fetch,run,verify,defer,balanceFetcher=fetch,clientSignal}){
  const map=provider==="tacklekey"?tackleModels:provider==="aihubmix"?hubModels:null;
  if(!map||!Object.hasOwn(map,routeId)||typeof owner!=="string"||!owner||typeof run!=="function"||typeof verify!=="function")
    throw Error("Invalid provider verification");
  const scope=await scopeOf(new Request("https://local.invalid/monitor",{headers:{"x-solar-verified-owner":owner}}));
  const label=provider==="tacklekey"?"TackleKey":"AIHubMix";
  const route={id:routeId,provider,model:map[routeId]};
  let result,outcome="unknown";
  const providers=new Set();
  try{
    await observeRoute(route,async observedFetch=>{
      result=await run(observedFetch);
      outcome=verify(result);
      if(!["verified","failed","truncated","unknown"].includes(outcome))outcome="unknown";
      const knownCode=typeof result?.error==="string"?result.error.match(/ SOLAR_DIAGNOSTIC=([A-Z_]+)$/)?.[1]:null;
      const truncated=outcome==="truncated";
      const code=Object.hasOwn(failures,knownCode)?knownCode:truncated?"OUTPUT_TRUNCATED":null;
      const isError=outcome!=="verified";
      // Only trusted numeric usage and allowlisted diagnostic are transferred
      // to the general metadata recorder; never pass the actual reply text.
      const raw=isError?(code?"后台验证未通过 SOLAR_DIAGNOSTIC="+code:"后台验证未通过"):"{}";
      const summary=Response.json({result:{isError,content:[{text:raw}]}});
      if(result?.usage||truncated)recordCompletionMetadata(summary,{usage:result?.usage??null,truncated});
      return summary;
    },env,fetcher,scope,"solar",providers,clientSignal,{probe:true,model:{model:route.model,provider:label},outcome:()=>outcome});
    return result;
  }finally{deferOfficialBalances(defer,env,providers,balanceFetcher)}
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
 // Bounded indexed lookup per exact logical-route/provider/model combination.
 // Include catalog-pinned primary/backup identities; one logical route may now
 // have two real attempts, and a newer backup cannot hide the latest primary.
 // json_each keeps D1 bind count bounded even with 50+ logical route IDs.
 const entries=[],seen=new Set();
 for(const m of models){
   const identities=[{provider:m.provider,model:m.model}];
   const tackle=tackleModels[m.tool]??tackleBackup[m.tool];
   if(tackle)identities.push({provider:"TackleKey",model:tackle});
   if(Object.hasOwn(hubModels,m.tool))identities.push({provider:"AIHubMix",model:hubModels[m.tool]});
   for(const current of identities){
     const value=[m.tool+"_ask",current.provider,current.model],key=JSON.stringify(value);
     if(!seen.has(key)){seen.add(key);entries.push(value)}
   }
 }
 return db.prepare("SELECT "+fields+" FROM mcp_invocations WHERE scope=? AND id IN (SELECT (SELECT i.id FROM mcp_invocations i WHERE i.scope=? AND i.tool=json_extract(t.value,'$[0]') AND i.provider=json_extract(t.value,'$[1]') AND i.model=json_extract(t.value,'$[2]') AND i.started_at>=? ORDER BY i.started_at DESC,i.id DESC LIMIT 1) FROM json_each(?) t)").bind(scope,scope,cutoff,JSON.stringify(entries));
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
 return {...row,...(unknown?{state:"unknown",error_code:"NO_FINAL_EVENT"}:{}),billing_uncertain:row.dispatched===1&&(unknown||row.state==="unknown"||row.state==="interrupted"||row.state==="error"&&(row.http_status==null||row.http_status>=500||row.http_status===200&&row.input_tokens==null&&row.output_tokens==null)),client_family:row.tool.endsWith("_probe")?"admin_probe":clients.get(row.id)??"other"};
}
// Bounded, owner-scoped invocation metadata for the private native admin RPC.
// No provider/model strings, IDs, prompts, replies, client names or raw errors.
export async function readNativeInvocationHistory(env,owner,now=Date.now()){
 const source="local_invocation_metadata",windowDays=HISTORY_DAYS;
 if(!env.DB||typeof owner!=="string"||!owner)return {source,windowDays,available:false,events:[]};
 try{
  const scope=await scopeOf(new Request("https://local.invalid/monitor",{headers:{"x-solar-verified-owner":owner}}));
  const {results=[]}=await env.DB.prepare("SELECT tool,state,started_at,updated_at,dispatched,duration_ms,input_tokens,output_tokens,cost_usd,http_status FROM mcp_invocations WHERE scope=? AND started_at>=? AND started_at<=? ORDER BY started_at DESC,id DESC LIMIT 25").bind(scope,now-HISTORY_DAYS*DAY,now).all();
  const events=results.map(r=>{
   const route=typeof r.tool==="string"&&r.tool.match(/^([a-zA-Z0-9_-]{1,80})_(ask|probe)$/),routeId=route&&Object.hasOwn(routes,route[1])?route[1]:null;
   const kind=route?.[2]==="probe"?"probe":"inference";
   const startedAt=safeNumeric(r.started_at,true),updatedAt=Number.isSafeInteger(r.updated_at)&&startedAt!==null&&r.updated_at>=startedAt&&r.updated_at<=now?r.updated_at:null;
   const stale=(r.state==="checking"||r.state==="running")&&(updatedAt===null||updatedAt<now-ACTIVE_WINDOW);
   const state=stale?"unknown":["checking","running","success","error","blocked","unknown","interrupted"].includes(r.state)?r.state:"unknown";
   const dispatched=r.dispatched===1;
   const httpStatus=Number.isSafeInteger(r.http_status)&&r.http_status>=100&&r.http_status<=599?r.http_status:null;
   const inputTokens=safeNumeric(r.input_tokens,true),outputTokens=safeNumeric(r.output_tokens,true);
   return {routeId,kind,state,startedAt,updatedAt,dispatched,
    durationMs:safeNumeric(r.duration_ms,true),inputTokens,outputTokens,costUSD:safeNumeric(r.cost_usd),httpStatus,
    billingUncertain:dispatched&&(state==="unknown"||state==="interrupted"||state==="error"&&(httpStatus===null||httpStatus>=500||httpStatus===200&&inputTokens===null&&outputTokens===null))};
  });
  return {source,windowDays,available:true,events};
 }catch{return {source,windowDays,available:false,events:[]}}
}
// Stable revision of current health metadata, including deletions and changes
// that share a timestamp. No provider credentials, prompts or model responses.
async function providerRevision(db){
 try{const rows=await db.prepare("SELECT provider,updated_at FROM solar_provider_settings WHERE provider IN ('aihubmix','tacklekey') ORDER BY provider").bind().all();return (rows.results??[]).map(r=>[r.provider,r.updated_at])}catch(e){if(String(e?.message??e).includes('no such table: solar_provider_settings'))return [];throw e}
}
async function healthRevision(health,providers=[]){
 const rows=Object.keys(health).sort().map(id=>{const h=health[id];return [id,h.updated_at,h.consecutive_failures,h.last_status,h.last_error_code,h.cooldown_until]});
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([rows,providers])));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
async function liveSnapshot(db,scope,now,cutoff){
 // Frequent foreground polling: indexed active/recent/changed metadata ONLY.
 // Only provider-settings revision metadata, never ciphertext/decryption,
 // model configuration, quota or stats scans.
 const [[active,completed,changed],health,providers]=await Promise.all([db.batch([
   activeQuery(db,scope,now), recentQuery(db,scope,cutoff),
   db.prepare("SELECT "+fields+" FROM mcp_invocations WHERE scope=? AND updated_at>=? ORDER BY updated_at DESC,id DESC LIMIT "+LIVE_EVENTS_LIMIT).bind(scope,now-ACTIVE_WINDOW)
 ]),readRouteHealth(db),providerRevision(db)]);
 const a=active.results??[],c=completed.results??[],e=changed.results??[];
 const clients=await clientMetadata(db,scope,cutoff,[...a,...c,...e]);
 const decorate=r=>normalizedEvent(r,now,clients);
 return {view:"live",healthRevision:await healthRevision(health,providers),activeEvents:a.map(decorate),recentCompleted:c[0]?decorate(c[0]):null,events:e.map(decorate),lastClient:clients.get("last")??null,serverTime:now};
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
    const selectedTools=monitorModels(env);
    const todayStart=beijingDayStart(now);
    const [preferred,health,budgets,paidBudget,[rows,latest,stats,active,completed,today,failure],sfBalance,siri,dialogue,providers]=await Promise.all([
      loadRoutePreferences(env),readRouteHealth(env.DB),readRouteBudgets(env.DB,now,env),readSharedPaidBudget(env),Promise.resolve().then(()=>env.DB.batch([
      env.DB.prepare("SELECT "+fields+" FROM mcp_invocations WHERE scope=? AND started_at>=? ORDER BY started_at DESC,id DESC LIMIT "+(includeHistory?160:12)).bind(scope,cutoff),
      view===null?env.DB.prepare("SELECT "+fields+" FROM (SELECT "+fields+", row_number() OVER (PARTITION BY tool,provider,model ORDER BY started_at DESC,id DESC) AS rn FROM mcp_invocations WHERE scope=? AND started_at>=?) WHERE rn=1").bind(scope,cutoff):latestQuery(env.DB,scope,cutoff,selectedTools),
      env.DB.prepare("SELECT count(*) AS attempts, COALESCE(sum(dispatched),0) AS calls, COALESCE(sum(CASE WHEN state='success' THEN 1 ELSE 0 END),0) AS success, COALESCE(sum(CASE WHEN state='error' THEN 1 ELSE 0 END),0) AS errors, COALESCE(sum(CASE WHEN state='blocked' THEN 1 ELSE 0 END),0) AS blocked, COALESCE(sum(input_tokens),0) AS inputTokens, COALESCE(sum(output_tokens),0) AS outputTokens, count(input_tokens) AS inputReported, count(output_tokens) AS outputReported, sum(cost_usd) AS knownCostUSD, count(cost_usd) AS costReported FROM mcp_invocations WHERE scope=? AND started_at>=?").bind(scope,day),
      activeQuery(env.DB,scope,now),recentQuery(env.DB,scope,cutoff),
      env.DB.prepare("SELECT count(*) AS attempts, COALESCE(sum(dispatched),0) AS calls, COALESCE(sum(CASE WHEN state='success' THEN 1 ELSE 0 END),0) AS success, COALESCE(sum(CASE WHEN state='error' THEN 1 ELSE 0 END),0) AS errors, COALESCE(sum(CASE WHEN state='blocked' THEN 1 ELSE 0 END),0) AS blocked, COALESCE(sum(input_tokens),0) AS inputTokens, COALESCE(sum(output_tokens),0) AS outputTokens, count(input_tokens) AS inputReported, count(output_tokens) AS outputReported, sum(cost_usd) AS knownCostUSD, count(cost_usd) AS costReported FROM mcp_invocations WHERE scope=? AND started_at>=?").bind(scope,todayStart),
      env.DB.prepare("SELECT max(?, COALESCE((SELECT reset_at+1 FROM monitor_failure_reset WHERE scope=?),0)) AS since, (SELECT count(*) FROM mcp_invocations WHERE scope=? AND state='error' AND updated_at>=max(?,COALESCE((SELECT reset_at+1 FROM monitor_failure_reset WHERE scope=?),0))) AS count").bind(todayStart,scope,scope,todayStart,scope)
    ])),quiet(()=>readSFBalance(env,now)),quiet(()=>readSiriSettings(env)),quiet(()=>readDialoguePreference(env)),providerRevision(env.DB)]);
    env=preferred;models=monitorModels(env,health,budgets,paidBudget);
    const e=rows.results??[],l=latest.results??[],a=active.results??[],c=completed.results??[];
    const clients=await clientMetadata(env.DB,scope,cutoff,[...e,...l,...a,...c]);
    const decorate=r=>normalizedEvent(r,now,clients);
    const {available,...siliconflow}=paidBudget?.available===true?paidBudget:{};
    const routeState=routeStatuses(env,health,now,budgets,paidBudget);
    const tasks=effectiveTaskRoutes(routeState,now,env);
    const siriQuick=siri?siriVoiceCandidates(routeState,undefined,"你好",{...env,SIRI_UI_PREFERENCE:siri},{count:1}).at(-1)??null:null;
    env=await loadSFSkillConfirmation(env);
    return response({view:includeHistory?"history":"summary",historyIncluded:includeHistory,healthRevision:await healthRevision(health,env[MANAGED_PROVIDER_PROBE_REVISION]??providers),siliconflow:available===true?siliconflow:undefined,siliconflowBudgetAvailable:paidBudget?.available,sfBalance,models,tasks,events:e.map(decorate),latest:l.map(decorate),activeEvents:a.map(decorate),recentCompleted:c[0]?decorate(c[0]):null,lastClient:clients.get("last")??null,stats:stats.results?.[0]??{},todayStats:today.results?.[0]??{},failureStats:{...failure.results?.[0],dayStart:todayStart,nextReset:todayStart+DAY},serverTime:now,historyDays:HISTORY_DAYS,settings:{legacyTools:legacyToolsEnabled(env),serviceTools:toolRecoveryInfo(env),siri:siri?{...siri.complex,quick:siri.quick,complex:siri.complex,native:siri.native}:null,siriQuick,dialogue:dialogueSummary(dialogue,routeState,env,now)}});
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

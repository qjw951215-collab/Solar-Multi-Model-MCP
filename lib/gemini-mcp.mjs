import {isSFSkill,availableSFSkills,callSFSkill} from "./sf-skills.mjs";
import {imageGenerationTool,imageGenerationEnabled,validateImageGeneration,generateImage} from "./image-generation.mjs";
import {asyncEnabled,asyncTools,asyncImageTool,isAsyncTool,asyncTool,INTERNAL_ASYNC_CONTROL} from "./async-jobs.mjs";
import {claude,claudeIds,isClaude,claudeOutputTokens,tackleClaudeOutputTokens,INTERNAL_CLAUDE_RESERVE} from './claude.mjs';
import {canFailover,recordCompletionMetadata,reportedCompletionMetadata,requestFailure,httpFailure,failed,chatUsage,compatibleChoice,completedText} from './paid-chat.mjs';
import {paidTransport} from './config-schema.mjs';
import {hubActive,hubModels,hubChat,hubPaid} from './aihubmix.mjs';
import {tackleActive,tackleModels,tackleChat,tackleBackup} from './tacklekey.mjs';
import {migratedActive,migratedRoute,migratedModelIds,aggregatorId} from './verified-providers.mjs';
import {isDuplicate,preferSF,preferredRoute,preferredChoices,paidFailoverPlan,healthRank,effectiveProviderRoute} from "./selection.mjs";
import {rejectSF,sfLimit,holdSF,settleSF,freeSF,paidSF} from "./siliconflow.mjs";
import {sfRequest,sfResponseDetailed,sfDocumentedMediaTypes,sfMediaContent} from "./siliconflow-transport.mjs";
import {nimChat} from "./nim-transport.mjs";
import {isZeroPrice,openRouterFreeChat} from "./openrouter-transport.mjs";
import {amdCatalog} from "./amd-catalog.mjs";
import {googleChat,googleMediaCount} from "./google-transport.mjs";
import {INTERNAL_DIALOGUE_PREFERENCE,dialogueSelectable} from "./dialogue-preferences.mjs";
import {INTERNAL_SIRI_REQUEST,INTERNAL_SIRI_MEDIA,INTERNAL_MEDIA_RESERVE,allowedMediaRoute,cloudflareImageReserve,mediaOrder,parseSiriMedia,sfExplicitImageRoute} from "./siri-media.mjs";
import {workflowTool,validWorkflowArguments,planWorkflow,executeWorkflow} from "./model-workflow.mjs";
import {maxMcpBody, maxPromptChars, readBoundedJson, MAX_CROSS_CHECK_MODELS, mapBounded} from "./request-limits.mjs";
import {MODEL, ARK_MODEL, DEEPSEEK, extraFreeModels, validAMDKey, validNVIDIAKey, extraStatus, configStatus, modelsStatus, routes, enabledTiers, legacyToolsEnabled, routeAvailability, routeStatuses, resolveRoute, validPrompt, outputLimit} from "./config-schema.mjs";
import {nativeOutput,sfOutputTokens,aggregatorOutputTokens,directOutputTokens,estimateNativeOutput,optionalTokens,nativeGeminiMax} from "./output-policy.mjs";
import {readRouteBudgets,executeWithBudget,readSharedPaidBudget,canRouteFit} from "./route-budgets.mjs";
import {readRouteHealth,executeWithHealth,providerHealthKey} from "./route-health.mjs";
export {extraFreeModels, validAMDKey, validNVIDIAKey, configStatus, modelsStatus};
// This capability is minted only by trusted in-process owner diagnostic/voice handlers.
// No HTTP header, JSON argument, or string environment variable can supply this Symbol.
export const INTERNAL_PAID_DISPATCH=Symbol("solar-internal-paid-dispatch");
export const INTERNAL_VOICE_AUTO=Symbol("solar-internal-voice-auto");
export const INTERNAL_XT_VOICE=Symbol("solar-internal-xt-voice-hint");
export const INTERNAL_BACKUP_ONLY=Symbol("solar-internal-backup-only");
const NAMED_PAID_ROUTE=Symbol("solar-named-paid-route");
const AMD_ENDPOINT = "https://developer.amd.com.cn/radeon/api/v1/chat/completions";
const promptSchema={type:"object",properties:{prompt:{type:"string",minLength:1,maxLength:4000000}},required:["prompt"],additionalProperties:false};
const legacyTools = [
  {name:"models_status",description:"检查所有模型的配置和启用状态，不访问外部 API；状态不代表实时可用。",inputSchema:{type:"object",properties:{},additionalProperties:false}},
  {name:"deepseek_ask",description:"通过 AMD Radeon Cloud Token Factory 固定调用 DeepSeek V4.1 Flash。仅限本人非生产开发、学习及评估；须经用户同意，严禁个人、机密或其他敏感信息。免费日额度耗尽即停止，不回退、不重试。",inputSchema:promptSchema},
  {name:"doubao_ask",description:"通过火山方舟 Coze-2.2-Turbo（豆包系列）分析问题，仅在所有者确认安心体验模式或预留免费额度的 40 万 Token 累计硬限额后启用；不使用联网插件、知识库或显式缓存。须经用户同意，不发送敏感信息。",inputSchema:promptSchema},
  {name:"gemini_status", description:"检查Gemini MCP 服务配置状态，不调用 Google、不消耗 Gemini API 额度。",inputSchema:{type:"object",properties:{},additionalProperties:false}},
  {name:"gemini_ask",description:"经用户同意后，将指定问题发送到 Google Gemini Flash-Lite，获取独立分析。不要发送密码、API 密钥、代理凭据或敏感个人信息。仅在免费项目确认启用后可用。",inputSchema:{type:"object",properties:{prompt:{type:"string",minLength:1,maxLength:4000000}},required:["prompt"],additionalProperties:false}}
  ,{name:"free_models_status",description:"读取当前 OpenRouter 零美元密钥限额、每日免费请求余额、已配置模型的实时免费目录；不调用任何生成模型，不发送问题。配额或目录不可用时不猜测。",inputSchema:{type:"object",properties:{},additionalProperties:false}}
  ,...Object.entries(extraFreeModels).map(([name,model])=>({name:name+"_ask",description:model.paid?"按量付费，仅经明确授权调用 "+model.label+"，禁止提交敏感信息。":"通过 "+(model.siliconflow?"硅基流动":model.orca?"OrcaRouter 免费模型":model.nim?"NVIDIA NIM 官方开发免费接口":model.amd?"AMD Radeon Cloud Token Factory":model.google?"Google AI Studio":model.zai?"智谱官方 API":model.groq?"Groq 免费层":model.cloudflare?"Cloudflare Workers AI 免费层":"OpenRouter")+" 调用 "+model.label+" 的固定免费版，"+model.purpose+"。仅在用户同意后发送非敏感问题；禁止付费、联网插件、自动切换和重试。"+(model.nim?" 仅本人非生产开发、原型评估；不能公开共享服务，禁止个人或机密信息。":model.amd?" 仅本人非生产开发、学习及评估；不能共享服务，严禁个人或机密数据。":model.nvidia?" NVIDIA 免费接口可能记录请求，严禁隐私或机密数据。":""),inputSchema:promptSchema}))
];
const coreTools=[
 {name:"ask_model",description:"启用硅基流动或 AIHubMix / TackleKey 优先时，自动选模和未指定 provider 的旧同款编号可按量计费。paid:sf_deepseek 点名付费。先用 models_status 取 route_id；明确指定 provider_id 则必须匹配实际供应商，否则不调用。可指定已验证的同型号 AIHubMix 付费备线。可选通过 media 和 allow_media 显式提交用户授权的单个非敏感附件。严禁发送个人、机密资料或密钥。自动模式先使用硅基流动或 TackleKey，明确拒绝后换另一主力供应商，最后才使用 AIHubMix；每家最多一次。指定模型仅可切换已验证同型号备线；超时、5xx 或未知计费状态不自动重发。长文本、复杂代码或长推理优先使用 submit_model_job：在首次发起前确认用户明确授权费用和短期加密存储并生成稳定 request_id；提交后只轮询同一任务并读取结果，断线或提交确认丢失按原 request_id 查询。非敏感任务适用，不把未知同步调用自动转为后台重发。",inputSchema:{type:"object",properties:{model:{type:"string",minLength:1,maxLength:200},provider:{type:"string",minLength:1,maxLength:100},prompt:promptSchema.properties.prompt,media:{type:"object",properties:{mime_type:{type:"string",enum:["image/jpeg","image/png","application/pdf","audio/mpeg","audio/mp4","audio/wav","video/mp4"]},data:{type:"string",description:"用户明确授权的单个非敏感附件，Base64 原始内容；仅发送已验证支持该格式的线路。"}},required:["mime_type","data"],additionalProperties:false},allow_media:{type:"boolean",description:"仅在用户明确授权把该非敏感附件发送给指定模型时为 true。"}},required:["model","prompt"],additionalProperties:false}},
 {name:"cross_check",description:"经用户明确同意，并发调用不同已启用模型。默认优先两家不同供应商；用户可指定更多不同模型，包括同一 API 供应商的不同模型。可能按量计费，不提交敏感信息。",inputSchema:{type:"object",properties:{prompt:promptSchema.properties.prompt,targets:{type:"array",items:{type:"string"},minItems:2,maxItems:MAX_CROSS_CHECK_MODELS},max_models:{type:"integer",minimum:2,maximum:MAX_CROSS_CHECK_MODELS,default:2}},required:["prompt"],additionalProperties:false}},
 {name:"models_status",description:"只读路由配置、分级、冷却及配额说明；不发起外部请求。include_disabled=true 显示全部路由。",inputSchema:{type:"object",properties:{include_disabled:{type:"boolean"},include_tools:{type:"boolean",description:"返回当前服务实际公开的工具名和恢复能力，仅本地读取。"}},additionalProperties:false}},
 workflowTool
];
// One authoritative tool catalogue for public discovery and opt-in diagnostics.
const annotateTool=t=>t.annotations?t:{...t,annotations:t.name==="models_status"?{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true}};
export function availableMcpTools(env){
 const hasImage=imageGenerationEnabled(env),hasAsync=asyncEnabled(env);
 return [...coreTools,...availableSFSkills(env),...(hasImage?[imageGenerationTool]:[]),...(hasAsync?[...asyncTools,...(hasImage?[asyncImageTool]:[])]:[]),...(legacyToolsEnabled(env)?legacyTools.filter(t=>!isDuplicate(t.name.slice(0,-4),env)&&t.name.endsWith("_ask")&&!extraFreeModels[t.name.slice(0,-4)]?.paid&&routeAvailability(env,routes[t.name.slice(0,-4)]).ownerEnabled).map(t=>migratedActive(env,t.name.slice(0,-4))?{...t,description:"固定同型号聚合线路；可能按量付费。禁止敏感资料、不自动充值。"}:t):[])].map(annotateTool);
}
export function toolRecoveryInfo(env){
 const names=availableMcpTools(env).map(t=>t.name);
 return {tools:names,model_job:names.includes("submit_model_job"),workflow_job:names.includes("submit_workflow_job"),image_job:names.includes("submit_image_job"),sync_recovery:"同步调用超时后结果/计费可能未知；不自动重发。",async_recovery:"首次提交前明确授权费用及短期加密存储；提交后保留 job_id 查询状态/结果，提交确认丢失时用原 request_id 直接查询状态或结果；勿新建或重发付费任务。",scope:"当前服务工具目录，客户端缓存的目录可能不同；非实时模型探测"};
}
const amdModelId = value => typeof value==="string"?value.trim().toLowerCase().replace(/^(?:self-dploy|radeon|deepseek-ai|google|z-ai|zai-org|qwen|xiaomi|tencent|meta)\//,""):"";
function amdCatalogEntry(list,model){
  if(!Array.isArray(list))return undefined;
  const id=amdModelId(model), aliases=model==="Hy4.1-flash"?[id,"hy4-flash"]:[id];
  return list.find(m=>aliases.includes(amdModelId(m?.id)));
}
const amdPointsNumber = value => (typeof value==="number"||typeof value==="string"&&value.trim()!=="")&&Number.isFinite(Number(value))&&Number(value)>=0?Number(value):null;
export async function amdQuotaStatus(env,fetcher){
  try{
    // AMD explicitly documents _usd-named fields as nonmonetary daily Token Factory points.
    const r=await fetcher("https://developer.amd.com.cn/radeon/api/v1/usage?include_recent=false",{headers:{Authorization:"Bearer "+env.AMD_API_KEY.trim()},signal:AbortSignal.timeout(10000),redirect:"manual"});
    if(!r.ok)return {httpStatus:r.status,verified:false};
    const d=await r.json(),limit=amdPointsNumber(d.daily_cost_limit_usd),remaining=amdPointsNumber(d.daily_cost_remaining_usd),used=amdPointsNumber(d.daily_cost_used_usd);
    return {httpStatus:r.status,verified:limit!==null&&limit>0&&remaining!==null&&remaining<=limit&&used!==null&&d.daily_reset_timezone==="Asia/Shanghai",limitPoints:limit,remainingPoints:remaining,usedPoints:used,todayTokens:Number.isSafeInteger(d.today?.total_tokens)&&d.today.total_tokens>=0?d.today.total_tokens:null,resetZone:d.daily_reset_timezone==="Asia/Shanghai"?"Asia/Shanghai":null};
  }catch{return {verified:false};}
}
function amdCatalogEvidence(list,model){
  const e=amdCatalogEntry(list,model),a=e?.architecture;
  return {model,listed:!!e,exactId:e?.id===model,freeFlag:e?.free===true?true:e?.free===false?false:null,inputText:Array.isArray(a?.input_modalities)?a.input_modalities.includes("text"):null,outputText:Array.isArray(a?.output_modalities)?a.output_modalities.includes("text"):null};
}
async function amdCatalogStatus(env,fetcher){
  if(!validAMDKey(env.AMD_API_KEY)||env.AMD_FREE_TIER_CONFIRMED!=="true")return {configured:false};
  try{
    const {httpStatus,list}=await amdCatalog(env.AMD_API_KEY,fetcher,{cacheEnabled:!!env.DB});
    if(httpStatus!==200)return {httpStatus};
    return {httpStatus,count:Array.isArray(list)?list.length:null,freeCount:Array.isArray(list)?list.filter(m=>m?.free===true).length:null,entries:[DEEPSEEK,...Object.values(extraFreeModels).filter(m=>m.amd).map(m=>m.model)].map(model=>amdCatalogEvidence(list,model)),quota:await amdQuotaStatus(env,fetcher)};
  }catch{return {error:"catalog_unavailable"};}
}
async function amdModel(model,request,body,env,id,fetcher) {
  if(!request.headers.get("x-solar-verified-owner")) return rpc(id,content("需要已通过验证的部署者身份",true));
  if(!validAMDKey(env.AMD_API_KEY)||env.AMD_FREE_TIER_CONFIRMED!=="true") return rpc(id,content("AMD Token Factory 密钥或个人免费开发测试条款尚未确认；未发起外部请求。",true));
  const prompt=body.params.arguments?.prompt;
  if(typeof prompt!=="string"||!prompt.trim()||prompt.length>maxPromptChars(env)) return rpc(id,content("请输入非敏感测试问题，不超过本部署的请求容量",true));
  const config=Object.values(extraFreeModels).find(m=>m.amd&&m.model===model);
  const officialReportedIds=new Set();
  const native=nativeOutput(env);
  const legacyMax=config?.amdMax??(model==="GLM-5.3-Flash"?2048:1024);
  const maxTokens=directOutputTokens(env,legacyMax);
  try {
    // New AMD routes check current exact model catalog + daily points hard cap.
    // Catalog free=false is observed even for existing zero-dollar AMD routes;
    // official Token Factory terms and /usage docs distinguish points from money.
    if(config?.amdEffort){
      const {httpStatus,list}=await amdCatalog(env.AMD_API_KEY,fetcher,{cacheEnabled:!!env.DB});
      if(httpStatus!==200)return rpc(id,content("无法核实 AMD 免费模型目录（HTTP "+httpStatus+"）；未调用模型。",true));
      const evidence=amdCatalogEvidence(list,model);
      if(!evidence.listed||evidence.inputText!==true||evidence.outputText!==true)return rpc(id,content("AMD 指定文本模型未在官方目录确认；未调用模型。目录状态："+JSON.stringify(evidence),true));
      const entry=amdCatalogEntry(list,model),promptPts=amdPointsNumber(entry?.pricing?.prompt),completionPts=amdPointsNumber(entry?.pricing?.completion);
      // Accept an alternate reported name only if it is explicitly mapped to the
      // exact requested entry by the live AMD catalog's providers.externalId.
      for(const prov of Array.isArray(entry?.providers)?entry.providers:[]){
        const alias=prov?.externalId;
        if(typeof alias==="string"&&alias.length<=160&&/^[a-z0-9_.:/-]+$/i.test(alias)&&!alias.includes(env.AMD_API_KEY.trim())&&!/\b(?:rc|sk|pk|key|token)[-_]/i.test(alias))officialReportedIds.add(amdModelId(alias));
      }
      if(evidence.freeFlag!==true&&(promptPts===null||completionPts===null))return rpc(id,content("AMD 目录点数价格未能确认；未发起推理。",true));
      const quota=await amdQuotaStatus(env,fetcher);
      // In private native mode AMD still enforces its official daily points.
      // Check the input and minimum generation for admission, without inventing
      // a model maximum from the points price. Upstream stops at actual limits.
      const requiredPts=(promptPts??0)*new TextEncoder().encode(prompt).length+(completionPts??0)*(maxTokens??1);
      if(!quota.verified||quota.remainingPoints<=0||quota.remainingPoints<requiredPts)return rpc(id,content("AMD 每日免费点数未知或不足；未发起推理。",true));
    }
    const res=await fetcher(AMD_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.AMD_API_KEY.trim()},
      body:JSON.stringify({model,messages:[{role:"user",content:prompt}],...optionalTokens("max_tokens",maxTokens),...(native?{}:config?.amdEffort?{reasoning_effort:config.amdEffort}:model===DEEPSEEK?{reasoning_effort:"none"}:model==="GLM-5.3-Flash"?{reasoning_effort:"low"}:{}),stream:false}),redirect:"manual"});
    if(!res.ok)return rpc(id,content("AMD Token Factory HTTP "+res.status+"；可能是密钥、每日额度或模型不可用；未自动重试或切换。",true));
    const data=await res.json(),answer=data.choices?.[0]?.message?.content;
    // Accept only the requested model and its documented revision alias, case-insensitive.
    // Report sanitized schema diagnostics without disclosing the upstream body or credentials.
    const reported=typeof data.model==="string"?data.model.trim():"";
    // AMD live response for this pinned endpoint uses self-dploy/DeepSeek-V4.1-Flash.
    const normalized=reported.toLowerCase().replace(/^(?:deepseek-ai|self-dploy)\//,"");
    const matches=model===DEEPSEEK?["deepseek-v4.1-flash","deepseek-v4.1-flash-1214"].includes(normalized):normalized.replace(/^(?:amd|google|z-ai|zai-org|qwen|xiaomi|tencent|meta)\//,"")===model.toLowerCase()||(model==="Hy4.1-flash"&&normalized.toLowerCase()==="hy4-flash");
    if(data.error)return rpc(id,content("AMD 返回接口错误对象（HTTP 200）；未重试。",true));
    if(!matches&&(!amdModelId(reported)||!officialReportedIds.has(amdModelId(reported)))){
      // Only reveal model-shaped public identifiers containing the requested family name;
      // any string that includes the secret or resembles a credential stays redacted.
      const safeName=reported.length<=160&&/^[a-z0-9_.:/ -]+$/i.test(reported)&&/deepseek|gemma|glm|qwen|mimo|hy4|muse/i.test(reported)&&!reported.includes(env.AMD_API_KEY.trim())&&!/\b(?:rc|sk|pk|key|token)[-_]/i.test(reported)?reported:reported?"其他或未知标识（"+(reported.includes("/")?"含路径":"无路径")+"）":"缺失";
      return rpc(id,content("AMD 返回模型标识不符合预期："+safeName+"；文本"+(typeof answer==="string"&&answer.trim()?"存在":"为空")+"；未重试。",true));
    }
    const result=compatibleChoice(data,"AMD Radeon Cloud",()=>true,{costUSD:0});
    return completionRpc(id,result,{provider:"AMD Radeon Cloud",model,reportedModel:reported});
  }catch{return rpc(id,content("AMD 连接失败或超时；未自动重试或切换。",true));}
}
async function otherModel(name,request,body,env,id,fetcher) {
  if(!request.headers.get("x-solar-verified-owner")) return rpc(id,content("需要已通过验证的部署者身份",true));
  const status=modelsStatus(env).doubao;
  if(!status.ready) return rpc(id,content("模型尚未完成密钥与免费额度确认；未发起外部请求。",true));
  const prompt=body.params.arguments?.prompt;
  if(typeof prompt!=="string"||!prompt.trim()||prompt.length>maxPromptChars(env)) return rpc(id,content("请输入问题，不超过本部署的请求容量",true));
  try {
    const url="https://ark.cn-beijing.volces.com/api/v3/responses";
    const key=env.ARK_API_KEY;
    const payload={model:ARK_MODEL,input:[{role:"user",content:[{type:"input_text",text:prompt}]}],...optionalTokens("max_output_tokens",directOutputTokens(env,1024)),stream:false,store:false,caching:{type:"disabled"},tools:[]};
    const res=await fetcher(url,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+key.trim()},body:JSON.stringify(payload),redirect:"manual"});
    if(!res.ok) return rpc(id,content("模型接口返回 HTTP "+res.status+"；可能是权限、额度或模型不可用。未自动重试或切换模型。",true));
    const data=await res.json();
    if(!data||data.error)return rpc(id,content(failed("火山方舟","API_ERROR").error,true));
    if(data.model!=null&&data.model!==ARK_MODEL)return rpc(id,content(failed("火山方舟","WRONG_MODEL").error,true));
    const answer=data.output?.filter(item=>item.type==="message"&&item.role==="assistant").flatMap(item=>item.content??[]).filter(part=>part.type==="output_text"&&typeof part.text==="string").map(part=>part.text).join("\n");
    const usage=chatUsage({prompt_tokens:data.usage?.input_tokens,completion_tokens:data.usage?.output_tokens,total_tokens:data.usage?.total_tokens});
    const reason=data.incomplete_details?.reason;
    const finish=data.status==="completed"?"stop":data.status==="incomplete"&&reason==="max_output_tokens"?"length":data.status;
    const result=completedText("火山方舟",{answer,usage,finish,filtered:reason==="content_filter",unsupported:Array.isArray(data.output)&&data.output.some(x=>x?.type==="function_call"||x?.type==="mcp_call")});
    return completionRpc(id,result,{provider:status.provider,model:status.model});
  } catch {return rpc(id,content("连接失败或超时；未自动重试。",true));}
}
async function extraModel(name,request,body,env,id,fetcher) {
  if(!request.headers.get("x-solar-verified-owner")) return rpc(id,content("需要已通过验证的部署者身份",true));
  const model=extraFreeModels[name];
  const ready=model&&extraStatus(env,model).ready;
  if(model?.amd)return amdModel(model.model,request,body,env,id,fetcher);
  if(!model||!ready) return rpc(id,content("模型未完成免费额度或条款确认；未请求外部 API。",true));
  const prompt=body.params.arguments?.prompt;
  if(typeof prompt!=="string"||!prompt.trim()||prompt.length>maxPromptChars(env)) return rpc(id,content("请输入问题，不超过本部署的请求容量",true));
  try {
    if(model.siliconflow) {
      if(model.model!==(model.paid?paidSF[name]?.[0]:freeSF[name]))return rpc(id,content("非许可型号",true));
      const media=env[INTERNAL_SIRI_MEDIA],mediaReserve=media?env[INTERNAL_MEDIA_RESERVE]??cloudflareImageReserve:0;
      // Validate exact route + media before creating a paid reservation.
      if(media)try{sfMediaContent(model.model,prompt,media)}catch{return rpc(id,content("指定硅基流动模型不支持该附件或媒体格式无效；未发起请求。",true));}
      const cap=sfOutputTokens(env,name,prompt,mediaReserve),native=nativeOutput(env);
      const estimate=estimateNativeOutput(cap,1024)+(native?32768:0)+mediaReserve;
      const ticket=model.paid?await holdSF(env.DB,name,prompt,estimate,Date.now(),env.SOLAR_LOCAL_QUOTAS==="off"||env[NAMED_PAID_ROUTE]===name):null;
      if(model.paid&&!ticket)return rpc(id,content("budget_exhausted: 硅基流动预算不足或存储不可用",true));
      const traceId=crypto.randomUUID();
      const diagnostic=message=>message+" Trace-ID="+traceId;
      const {url,init}=sfRequest(model.model,prompt,env.SILICONFLOW_API_KEY,cap,traceId,request.signal,native,media);
      let res;
      try{res=await fetcher(url,init)}catch(e){return rpc(id,content(diagnostic(requestFailure("SiliconFlow",e).error),true));}
      if(ticket&&[401,402,403,404,429].includes(res.status)){
        await rejectSF(env.DB,ticket).catch(()=>{}); // accounting failures retain the hold
      }
      if(res.status===429){
        const refusal=rpc(id,content(diagnostic(await sfLimit(res)),true));
        safeFailoverResponses.add(refusal);
        return refusal;
      }
      if(!res.ok){
        const detail=await httpFailure("SiliconFlow",res);
        const refusal=rpc(id,content(diagnostic(detail.error),true));
        if(detail.refusalCode)recordCompletionMetadata(refusal,{refusalCode:detail.refusalCode});
        if(canFailover(res.status))safeFailoverResponses.add(refusal);
        return refusal;
      }
      const data=await sfResponseDetailed(res,model.model,{native});
      // Only complete, matching upstream responses carry actual usage. Errors
      // without confirmed usage keep their reservation; never replay a charge.
      if(ticket&&data.usage)await settleSF(env.DB,ticket,data.usage).catch(()=>{});
      const usage={inputTokens:data.usage?.prompt_tokens??null,outputTokens:data.usage?.completion_tokens??null};
      const response=data.error?rpc(id,content(diagnostic(data.error),true)):rpc(id,content({provider:"SiliconFlow",model:model.model,answer:data.answer,usage,...(data.truncated?{truncated:true,warning:"输出达到上限，以下正文不完整；未自动重试。"}:{})}));
      if(data.usage||data.truncated)recordCompletionMetadata(response,{usage,truncated:data.truncated===true});
      return response;
    }
    if(model.orca) {
      // Only the public anonymous catalog is read, and the owner's key must be
      // restricted to this exact -free model in an unfunded account. Never use a router alias.
      const cat=await fetcher("https://api.orcarouter.ai/v1/models",{signal:AbortSignal.timeout(10000),redirect:"manual"});
      if(!cat.ok)return rpc(id,content("无法核实 OrcaRouter 免费目录（HTTP "+cat.status+"）；未调用模型。",true));
      const list=(await cat.json()).data;
      const entry=Array.isArray(list)&&list.find(m=>m?.id===model.model),pricing=entry?.pricing;
      if(!model.model.endsWith("-free")||!pricing||Object.keys(pricing).length!==1||!Object.hasOwn(pricing,"request")||!((typeof pricing.request==="number"||typeof pricing.request==="string"&&pricing.request.trim()!=="")&&Number(pricing.request)===0))
        return rpc(id,content("OrcaRouter 指定免费模型不在零价目录；未调用模型。",true));
      const res=await fetcher("https://api.orcarouter.ai/v1/chat/completions",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.ORCAROUTER_API_KEY.trim(),"X-OrcaRouter-Include-Cost":"true"},body:JSON.stringify({model:model.model,messages:[{role:"user",content:prompt}],...optionalTokens("max_tokens",directOutputTokens(env,1024)),stream:false}),redirect:"manual"});
      if(!res.ok)return rpc(id,content("OrcaRouter 免费模型 HTTP "+res.status+"；可能限流、额度、输入长度或资格限制；未重试或切换。",true));
      const data=await res.json(),answer=data.choices?.[0]?.message?.content;
      // The free alias shadows exactly these weights. Some upstreams echo the
      // base model, not the gateway alias; accept only this exact identity
      // when Orca explicitly reports zero cost. No arbitrary IDs or fallback.
      const ids=new Set([model.model,model.model.replace(/-free$/,""),model.model.split("/").at(-1),model.model.split("/").at(-1).replace(/-free$/,"")]);
      const cost=data.usage?.cost_usd;
      const zeroCost=(typeof cost==="number"||typeof cost==="string"&&cost.trim()!=="")&&Number(cost)===0;
      const fallback=res.headers.get("X-Orca-Fallback-Level"),fallbackModel=res.headers.get("X-Orca-Fallback-Model");
      if(data.error||!ids.has(data.model)||!zeroCost||fallbackModel||(fallback!==null&&fallback!=="0")||data.usage?.cost!=null&&Number(data.usage.cost)!==0)
        return rpc(id,content("OrcaRouter 未返回指定零价模型的有效文本及零费用证明；未重试。",true));
      return completionRpc(id,compatibleChoice(data,"OrcaRouter",reported=>ids.has(reported),{costUSD:0}),{provider:"OrcaRouter 免费模型",model:model.model});
    }
    if(model.nim) {
      const result=await nimChat({name,model,key:env.NVIDIA_API_KEY,prompt,maxTokens:directOutputTokens(env,model.nimMax??2048),native:nativeOutput(env),fetcher});
      return completionRpc(id,result,{provider:"NVIDIA NIM",model:model.model});
    }
    if(model.cloudflare) {
      const url="https://api.cloudflare.com/client/v4/accounts/"+env.CLOUDFLARE_ACCOUNT_ID.trim()+"/ai/run/"+model.model;
      const media=env[INTERNAL_SIRI_MEDIA];
      const input=media?[{type:"text",text:prompt},{type:"image_url",image_url:{url:"data:"+media.mimeType+";base64,"+media.data}}]:prompt;
      const payload={messages:[{role:"user",content:input}],stream:false,...optionalTokens("max_tokens",directOutputTokens(env,1024))};
      const res=await fetcher(url,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.CLOUDFLARE_API_TOKEN.trim()},body:JSON.stringify(payload),redirect:"manual"});
      if(!res.ok)return rpc(id,content("Cloudflare Workers AI HTTP "+res.status+"；免费额度、权限或模型不可用；未重试或转付费。",true));
      const data=await res.json(),result=data?.result;
      if(data?.success!==true||!result)return rpc(id,content("Cloudflare 未返回成功结果；未重试。",true));
      if(result.model!=null&&result.model!==model.model)return rpc(id,content(failed("Cloudflare","WRONG_MODEL").error,true));
      const choice=result.choices?.[0],answer=choice?.message?.content??result.response;
      const completed=completedText("Cloudflare",{answer,finish:choice?.finish_reason??result.finish_reason,usage:chatUsage(result.usage),reasoning:!!choice?.message?.reasoning_content,filtered:!!choice?.message?.refusal,unsupported:!!(choice?.message?.tool_calls||choice?.message?.function_call)||Array.isArray(result.choices)&&result.choices.length!==1});
      return completionRpc(id,completed,{provider:"Cloudflare Workers AI",model:model.model});
    }
    if(model.zai||model.groq) {
      const url=model.zai?"https://api.z.ai/api/paas/v4/chat/completions":"https://api.groq.com/openai/v1/chat/completions";
      const key=model.zai?env.ZAI_API_KEY:env.GROQ_API_KEY;
      const payload={model:model.model,messages:[{role:"user",content:prompt}],stream:false,...optionalTokens(model.groq?"max_completion_tokens":"max_tokens",directOutputTokens(env,1024))};
      const res=await fetcher(url,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+key.trim()},body:JSON.stringify(payload),redirect:"manual"});
      if(!res.ok) return rpc(id,content((model.zai?"Z.ai":"Groq")+" 免费 API HTTP "+res.status+"；未自动重试或切换。",true));
      const data=await res.json(),provider=model.zai?"Z.ai 官方免费模型":"Groq 免费层";
      return completionRpc(id,compatibleChoice(data,provider,reported=>reported===model.model,{allowMissingModel:true}),{provider,model:model.model});
    }
    if(model.google) {
      const result=await googleChat({model:model.model,key:env.GEMINI_API_KEY,prompt,maxTokens:directOutputTokens(env,model.thinking?2048:1024),thinkingLevel:nativeOutput(env)?undefined:model.thinking??"MINIMAL",fetcher});
      return completionRpc(id,result,{provider:"Google AI Studio 免费项目",model:model.model});
    }
    const result=await openRouterFreeChat({model:model.model,key:env.OPENROUTER_API_KEY,prompt,maxTokens:directOutputTokens(env,1536),fetcher});
    return completionRpc(id,result,{provider:"OpenRouter 免费模型",model:model.model});
  } catch {return rpc(id,content("免费验证或模型连接失败；未自动重试。",true));}
}
async function freeModelsStatus(request,env,id,fetcher) {
  if(!request.headers.get("x-solar-verified-owner")) return rpc(id,content("需要已通过验证的部署者身份",true));
  if(!env.OPENROUTER_API_KEY||env.OPENROUTER_EXPANDED_FREE_CONFIRMED!=="true") return rpc(id,content("尚未启用免费模型",true));
  try {
    const keyResponse=await fetcher("https://openrouter.ai/api/v1/key",{headers:{Authorization:"Bearer "+env.OPENROUTER_API_KEY.trim()},signal:AbortSignal.timeout(10000),redirect:"manual"});
    if(!keyResponse.ok) return rpc(id,content("无法查询 OpenRouter 限额（HTTP "+keyResponse.status+"）",true));
    const k=(await keyResponse.json()).data;
    const catalogResponse=await fetcher("https://openrouter.ai/api/v1/models",{signal:AbortSignal.timeout(10000),redirect:"manual"});
    if(!catalogResponse.ok) return rpc(id,content("无法读取免费目录（HTTP "+catalogResponse.status+"）",true));
    const catalog=(await catalogResponse.json()).data;
    const visible=Object.entries(extraFreeModels).filter(([k])=>!isDuplicate(k,env)).map(([,m])=>m);
    const requested=visible.filter(m=>!m.siliconflow&&!m.orca&&!m.nim&&!m.amd&&!m.google&&!m.zai&&!m.groq&&!m.cloudflare);
    const listed=requested.map(m=>({model:m.model,listedFree:Array.isArray(catalog)&&catalog.some(item=>item.id===m.model&&isZeroPrice(item.pricing))}));
    return rpc(id,content({zeroDollarLimit:k?.limit===0&&k?.limit_remaining===0,usageUSD:typeof k?.usage==="number"?k.usage:null,dailyFreeRequests:k?.free_model_daily_requests?{used:k.free_model_daily_requests.used??null,limit:k.free_model_daily_requests.limit??null,remaining:k.free_model_daily_requests.remaining??null}:null,listed,amdCatalog:await amdCatalogStatus(env,fetcher),nvidiaDirect:visible.filter(m=>m.nim).map(m=>extraStatus(env,m)),amdDirect:preferSF(env)?undefined:modelsStatus(env).deepseek,amdModels:[...(preferSF(env)?[]:[modelsStatus(env).deepseek]),...visible.filter(m=>m.amd).map(m=>extraStatus(env,m))],googleDirect:Object.values(extraFreeModels).filter(m=>m.google).map(m=>m.model),otherDirect:visible.filter(m=>m.zai||m.groq||m.cloudflare).map(m=>({model:m.model,provider:m.cloudflare?"Cloudflare Workers AI":m.zai?"Z.ai":"Groq"})),notice:"目录仅代表价格与挂牌状态，不代表实际推理可用；不会自动调用、重试或付费。"}));
  } catch{return rpc(id,content("免费目录或限额查询失败；未调用模型。",true));}
}
const content=(v,isError=false)=>({content:[{type:"text",text:typeof v==="string"?v:JSON.stringify(v)}],...(isError?{isError:true}:{})});
function completionRpc(id,result,identity={}){
 const response=result.error?rpc(id,content(result.error,true)):rpc(id,content({...identity,...result,...(result.truncated?{warning:"输出达到上限，以下正文不完整；未自动重试。"}:{})}));
 if(result.usage||result.truncated||result.refusalCode)recordCompletionMetadata(response,{usage:result.usage,truncated:result.truncated===true,refusalCode:result.refusalCode});
 return response;
}
const safeFailoverResponses=new WeakSet();
export const isDefinitivePaidRejection=response=>safeFailoverResponses.has(response);
const rpc=(id,result)=>Response.json({jsonrpc:"2.0",id,result},{headers:{"Cache-Control":"no-store"}});
const error=(id,code,message,data)=>Response.json({jsonrpc:"2.0",id,error:{code,message,...(data===undefined?{}:{data})}},{headers:{"Cache-Control":"no-store"}});
const modernVersion="2026-07-28",legacyVersions=["2024-11-05","2025-03-26","2025-06-18","2025-11-25"];
const allVersions=[modernVersion,...legacyVersions];
const objectValue=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const protocolKey="io.modelcontextprotocol/protocolVersion";
const capabilitiesKey="io.modelcontextprotocol/clientCapabilities";
const serverInfo={name:"SolarOS",version:"2.3.0"};
// The modern protocol is stateless; never store client metadata or use it for authorization.
// Existing older clients may omit all MCP transport headers; explicit contradictory modern headers are rejected.
function protocolMode(request,body,id){
 const meta=body.params?._meta;
 const version=meta?.[protocolKey],header=request.headers.get("MCP-Protocol-Version");
 if(version!==undefined&&typeof version!=="string")return {error:error(id,-32602,"Invalid protocol version")};
 if((version!==undefined&&!allVersions.includes(version))||(header!==null&&!allVersions.includes(header)))return {error:error(id,-32022,"Unsupported protocol version",{supportedVersions:allVersions})};
 if(version!==undefined&&header!==null&&header!==version)return {error:error(id,-32020,"Protocol version header does not match request")};
 const modern=body.method==="server/discover"||version===modernVersion||header===modernVersion;
 if(modern&&body.method!=="server/discover"){
  if(version!==modernVersion||!objectValue(meta)||!objectValue(meta[capabilitiesKey]))return {error:error(id,-32602,"Modern MCP requests require protocol version and client capabilities")};
  const method=request.headers.get("Mcp-Method"),name=request.headers.get("Mcp-Name");
  if((method!==null&&method!==body.method)||(name!==null&&name!==body.params?.name))return {error:error(id,-32020,"MCP header does not match request")};
 }
 return {modern};
}
async function modernResult(response,method){
 if(!response.headers.get("content-type")?.includes("application/json"))return response;
 const value=await response.json();
 if(value.result&&objectValue(value.result)){
  value.result={...value.result,resultType:"complete",_meta:{"io.modelcontextprotocol/serverInfo":serverInfo},
   ...(["server/discover","tools/list"].includes(method)?{ttlMs:0,cacheScope:"private"}:{})};
 }
 return Response.json(value,{status:response.status,headers:response.headers});
}
export async function parseMcpBody(request,env){
  try{return {body:await readBoundedJson(request,maxMcpBody(env))};}
  catch(e){return {failure:e?.code==="BODY_TOO_LARGE"?"BODY_TOO_LARGE":"INVALID_JSON"};}
}
export async function mcp(request,env,fetcher=fetch,observe,parsed) {
  if(request.method!=="POST") return new Response("MCP endpoint: POST only",{status:405,headers:{Allow:"POST"}});
  const {body,failure}=parsed??await parseMcpBody(request,env);
  if(failure==="BODY_TOO_LARGE")return Response.json({jsonrpc:"2.0",id:null,error:{code:-32600,message:"Request exceeds safe transport byte capacity; no provider request sent"}},{status:413,headers:{"Cache-Control":"no-store"}});
  if(failure)return error(null,-32700,"Invalid JSON");
  if(!objectValue(body)||body.jsonrpc!=="2.0"||typeof body.method!=="string") return error(null,-32600,"Invalid request");
  // A JSON-RPC notification never dispatches a tool, consumes quota or gets a response body.
  if(!Object.hasOwn(body,"id"))return new Response(null,{status:202});
  const id=body.id;
  if(!(typeof id==="string"||typeof id==="number"&&Number.isFinite(id)))return error(null,-32600,"Invalid request ID");
  const mode=protocolMode(request,body,id);
  if(mode.error)return mode.error;
  const response=await handleMcpRequest(request,body,env,fetcher,observe,id);
  return mode.modern?modernResult(response,body.method):response;
}
async function handleMcpRequest(request,body,env,fetcher,observe,id){
  if(body.method==="server/discover") return rpc(id,{supportedVersions:[modernVersion],capabilities:{tools:{}}});
  if(body.method==="initialize") return rpc(id,{protocolVersion:legacyVersions.includes(body.params?.protocolVersion)?body.params.protocolVersion:"2025-11-25",capabilities:{tools:{}},serverInfo});
  if(body.method==="notifications/initialized") return new Response(null,{status:202});
  if(body.method==="ping") return rpc(id,{});
  if(body.method==="tools/list") return rpc(id,{tools:availableMcpTools(env)});
  if(body.method!=="tools/call") return error(id,-32601,"Method not found");
  const name=body.params?.name,args=body.params?.arguments===undefined?{}:body.params.arguments;
  if(!request.headers.get("x-solar-verified-owner"))return rpc(id,content("需要已通过验证的部署者身份",true));
  if(!args||typeof args!=="object"||Array.isArray(args))return error(id,-32602,"Invalid arguments");
  if(isAsyncTool(name)){try{const result=await asyncTool(env,request.headers.get("x-solar-verified-owner"),name,args,env.SOLAR_ASYNC_CLIENT??"other");return rpc(id,content(result,!!result.error))}catch{return rpc(id,content("Background job storage unavailable; no automatic retry.",true))}}
  if(isSFSkill(name)){const result=await callSFSkill(name,args,env,fetcher,request.signal);return rpc(id,content(result,!result.ok));}
  const keysAllowed=(allowed)=>Object.keys(args).every(k=>allowed.includes(k));
  if(name==="generate_image"){
    if(!imageGenerationEnabled(env))return rpc(id,content({ok:false,code:"IMAGE_PROVIDER_NOT_AUTHORIZED"},true));
    const payload=validateImageGeneration(args,env);
    if(!payload)return error(id,-32602,"Invalid image generation arguments or missing explicit paid/media permission; no provider request sent");
    const route={id:"sf_image_generation",model:payload.model,provider:"SiliconFlow"};
    const run=async f=>{
      const control=env[INTERNAL_ASYNC_CONTROL];
      if(control?.kind==='image'&&!await control.admit())return rpc(id,content({ok:false,code:'IMAGE_JOB_NOT_ADMITTED'},true));
      const result=await generateImage(payload,env,f,request.signal);
      if(control?.kind==='image')await control.settled();
      return rpc(id,content(result,!result.ok))
    };
    return observe?observe(route,run):run(fetcher);
  }

  if(name==="model_workflow"){
    if(!validWorkflowArguments(args)||!validPrompt(args.prompt,env))return error(id,-32602,"Invalid model_workflow arguments; see tools/list");
    let statuses;
    try{
      const [health,budgets,shared]=await Promise.all([readRouteHealth(env.DB),readRouteBudgets(env.DB,Date.now(),env),readSharedPaidBudget(env)]);
      statuses=routeStatuses(env,health,Date.now(),budgets,shared);
    }catch{return rpc(id,content({ok:false,code:"ROUTE_STATUS_UNAVAILABLE"},true))}
    const auto=preferredChoices(statuses,Date.now(),args.prompt,env);
    const candidates=[];
    for(const [key,s] of Object.entries(statuses)){
      if(!s.ownerEnabled||s.catalogOnly||isDuplicate(key,env))continue;
      for(const p of s.primary?[s.primary,s.fallback].filter(Boolean):[s]){
        const route={...routes[key],provider:p.provider_id,model:p.model};
        if(!p.ready||p.verified===false||!canRouteFit(route,{...s,...p},args.prompt,env))continue;
        candidates.push({route_id:key,provider_id:p.provider_id,model:p.model,ready:true,health:p.health,paid:s.paid===true,automatic:auto.some(r=>r.id===key&&r.provider===p.provider_id&&r.model===p.model)});
      }
    }
    if(args.mode==="plan"){
      const plan=planWorkflow(args,candidates);
      return rpc(id,content(plan,!plan.ok));
    }
    const result=await executeWorkflow(args,candidates,{signal:request.signal,control:env[INTERNAL_ASYNC_CONTROL],validPrompt:p=>validPrompt(p,env),dispatch:async(step,prompt)=>{
      const candidate=candidates.find(c=>c.route_id===step.route_id&&c.provider_id===step.provider_id&&c.model===step.model);
      if(!candidate)return {status:"error"};
      const route={...routes[step.route_id],provider:step.provider_id,model:step.model};
      const callEnv=candidate.paid&&step.provider_id==="siliconflow"?{...env,[NAMED_PAID_ROUTE]:step.route_id}:env;
      const response=await invokeRoute(route,request,callEnv,id,prompt,fetcher,observe,undefined,null,step.provider_id);
      const result=(await response.json()).result;
      const meta=reportedCompletionMetadata(response);
      if(result?.isError){
        const message=result?.content?.[0]?.text??"";
        const status=meta?.truncated||/SOLAR_DIAGNOSTIC=(?:OUTPUT_LIMIT|OUTPUT_TRUNCATED)\b/.test(message)?"partial":
          meta?.attemptOutcome==="unknown"||/SOLAR_DIAGNOSTIC=(?:TIMEOUT|NETWORK|STREAM_INCOMPLETE)\b|HTTP 5\d\d|连接失败|请求未完成|超时/.test(message)?"unknown":"error";
        return {status,usage:meta?.usage};
      }
      const payload=JSON.parse(result?.content?.[0]?.text??"null");
      if(payload?.truncated)return {status:"partial",usage:payload.usage};
      return {status:"ok",answer:payload?.answer,usage:payload?.usage};
    }});
    return rpc(id,content(result,!result.ok&&result.status!=="partial"));
  }
  if(name==="models_status"){
    if(!keysAllowed(["include_disabled","include_tools"])||args.include_disabled!==undefined&&typeof args.include_disabled!=="boolean"||args.include_tools!==undefined&&typeof args.include_tools!=="boolean")return error(id,-32602,"Invalid models_status arguments");
    let health={},budgets={};try{[health,budgets]=await Promise.all([readRouteHealth(env.DB),readRouteBudgets(env.DB,Date.now(),env)])}catch{return rpc(id,content("路由健康存储不可用；未发起外部请求。",true))}
    const sharedPaidBudget=await readSharedPaidBudget(env);
    const assessedAt=Date.now();
    const all=routeStatuses(env,health,assessedAt,budgets,sharedPaidBudget,{namedMcp:true});
    for(const entry of Object.values(all)){
      // Never reinterpret ready as an upstream availability or billing probe.
      const h=entry.health??{},rank=healthRank(entry,assessedAt);
      entry.readiness_basis="configuration_and_local_guards_only";
      entry.health_assessment=entry.state==="cooldown"?"cooldown":h.last_status==="ok"?(h.updated_at&&assessedAt-h.updated_at<86400000?"historical_success_recent":"historical_success_stale"):h.last_status||h.consecutive_failures>0?(rank===2?"historical_failure_recovery_eligible":"historical_failure"):"not_observed";
    }
    // Media availability is evaluated with the same provider-specific
    // capability gates as dispatch; text readiness alone proves nothing.
    const imageEnv={...env,[INTERNAL_SIRI_MEDIA]:{image:true},[INTERNAL_MEDIA_RESERVE]:cloudflareImageReserve};
    const imageStatuses=routeStatuses(imageEnv,health,Date.now(),budgets,sharedPaidBudget);
    for(const id of mediaOrder(env.SOLAR_PAID_ONLY==="true",true)){
      const s=imageStatuses[id];
      if(s?.ready&&!s.catalogOnly&&healthRank(s)<=1&&canRouteFit(routes[id],s,"x",imageEnv)){
        const supported=id==="gemini"?["image","pdf","audio","video"]:["image"];
        all[id].siriMediaTypes=supported;
        all[id].supportedMediaTypes=supported;
        all[id].siriMediaProvider=s.provider_id;
        all[id].mediaProvider=s.provider_id;
      }
    }
    for(const [id,entry] of Object.entries(all)){
      const supported=sfDocumentedMediaTypes(paidSF[id]?.[0]);
      if(supported.length&&entry.provider_id==="siliconflow") {
        entry.documentedMediaTypes=supported;entry.documentedMediaProvider="siliconflow";entry.documentedMediaLiveVerified=false;
      }
    }
    if(preferSF(env))for(const entry of Object.values(all)){
      if(isDuplicate(entry.route_id,env)){delete all[entry.route_id];continue}
      if(entry.paid){entry.autoPaidEnabled=true;entry.requiresExplicitPayment=false}
    }
    return rpc(id,content({...Object.fromEntries(Object.entries(all).filter(([,v])=>(env.SOLAR_PAID_ONLY!=="true"||v.paid===true)&&(args.include_disabled===true||v.ownerEnabled))),liveApiProbe:false,...(args.include_tools===true?{service_tools:toolRecoveryInfo(env)}:{})}));
  }
  if(legacyToolsEnabled(env)&&name==="gemini_status")return rpc(id,content(configStatus(env)));
  if(env.SOLAR_PAID_ONLY!=="true"&&legacyToolsEnabled(env)&&name==="free_models_status")return freeModelsStatus(request,env,id,fetcher);
  // The caller must explicitly consent to sending the attachment. The trusted
  // in-process marker is created here only after validation; no media falls back.
  if(name==="ask_model"&&(Object.hasOwn(args,"media")||Object.hasOwn(args,"allow_media"))){
    if(args.allow_media!==true||!Object.hasOwn(args,"media")||env[INTERNAL_SIRI_MEDIA])return error(id,-32602,"Explicit consent and one supported non-sensitive attachment are required");
    const parsedMedia=parseSiriMedia(args.media,env);
    if(!parsedMedia)return error(id,-32602,"Unsupported media, invalid format, or safe transport capacity exceeded; no provider request sent");
    env={...env,[INTERNAL_SIRI_MEDIA]:parsedMedia,[INTERNAL_MEDIA_RESERVE]:cloudflareImageReserve};
  }
  const sfFirst=preferSF(env)&&!env[INTERNAL_SIRI_MEDIA];
  const resolve=(model,provider)=>{
    if(typeof model!=="string")return null;
    if(typeof provider==="string")provider=provider.trim().toLowerCase();
    if(provider===undefined){
      const id=claudeIds.find(k=>claude[k].includes(model));
      if(id&&migratedActive(env,id))return routes[id];
    }
    if(aggregatorId(provider)||provider===undefined){const ids=migratedModelIds.filter(id=>{const r=migratedRoute(routes[id],env);return migratedActive(env,id)&&(!provider||r.provider===provider)&&(id===model||r.model.toLowerCase()===model.toLowerCase())});if(ids.length===1)return routes[ids[0]];if(aggregatorId(provider))return null;}
    return resolveRoute(model,provider)??(sfFirst&&provider===undefined?resolveRoute(model,"siliconflow"):null);
  };
  const choose=route=>migratedRoute(sfFirst?preferredRoute(route,env):route,env);
  const invoke=async(route,prompt,crossCheck,automatic=false,autoChain=false)=>{
    if(extraFreeModels[route.id]?.paid&&env[INTERNAL_PAID_DISPATCH]!==true&&!(automatic&&sfFirst)&&!(env[INTERNAL_SIRI_MEDIA]&&preferSF(env)&&sfExplicitImageRoute(route.id,env[INTERNAL_SIRI_MEDIA])))return rpc(id,content("paid_authorization_required: 未发送请求。仅在用户明确同意按量付费且无本地金额上限时使用 paid: 加付费线路编号。",true));
    const recovery=!env[INTERNAL_DIALOGUE_PREFERENCE]&&!env[INTERNAL_SIRI_MEDIA]&&env.SOLAR_PAID_ONLY==="true"&&name==="ask_model"&&!env.INTERNAL_SMOKE_MAX_TOKENS;
    const pinned=typeof args.provider==="string"?route.provider:route.provider==="aihubmix"&&route.model===hubModels[route.id]?"aihubmix":undefined;
    return invokeRoute(pinned?route:migratedRoute(route,env),request,env,id,prompt,fetcher,observe,crossCheck,recovery?(autoChain?"auto-chain":args.provider===undefined?"same-model":"pinned"):null,pinned);
  };
  if(name==="ask_model"){
    if(!keysAllowed(["provider","model","prompt","media","allow_media"])||!validPrompt(args.prompt,env))return error(id,-32602,"Invalid ask_model arguments");
    if((args.model==="auto"&&args.provider===undefined)||env[INTERNAL_DIALOGUE_PREFERENCE]?.mode==="fixed"){
      let choices;
      try{
        const [health,budgets]=await Promise.all([readRouteHealth(env.DB),readRouteBudgets(env.DB,Date.now(),env)]);
        const now=Date.now(),media=env[INTERNAL_SIRI_MEDIA];
        const pref=env[INTERNAL_DIALOGUE_PREFERENCE];
        const statuses=routeStatuses(env,health,now,budgets,sfFirst||pref?await readSharedPaidBudget(env):undefined);
        if(pref?.mode==="fixed"&&dialogueSelectable(pref.model,statuses,env,args.prompt,media,now))return invoke(effectiveProviderRoute(routes[pref.model],statuses,env),args.prompt,undefined,true);
        if(pref?.mode==="fixed"&&!pref.fallback)return rpc(id,content("APP 指定模型暂不可用或不支持文件类型；未发起请求。",true));
        if(media){
          // The entire image is dispatched once, never to a second provider.
          // Preselect by verified capability, current health and local budget.
          const paidOnly=env.SOLAR_PAID_ONLY==="true",reserveEnv={...env,[INTERNAL_MEDIA_RESERVE]:cloudflareImageReserve};
          choices=mediaOrder(paidOnly,media.image).map(id=>routes[id]).filter(r=>{
            const s=statuses[r.id];
            return allowedMediaRoute(r.id,media,paidOnly)&&s?.ready&&!s.catalogOnly&&healthRank(s,now)<=1&&canRouteFit(r,s,args.prompt,reserveEnv)&&(!paidOnly||s.paid===true);
          }).map(r=>effectiveProviderRoute(r,statuses,env)).sort((a,b)=>Number(a.provider==="aihubmix")-Number(b.provider==="aihubmix"));
        }else choices=preferredChoices(statuses,now,args.prompt,env,env[INTERNAL_XT_VOICE]?{xtVoice:true}:env[INTERNAL_VOICE_AUTO]?{voice:true,quick:true}:{});
        if(pref?.mode==="fixed")choices=choices.filter(r=>dialogueSelectable(r.id,statuses,env,args.prompt,media,now));

      }catch{return rpc(id,content("无法检查线路健康和预算，未发送请求。",true))}
      if(env[INTERNAL_BACKUP_ONLY])choices=choices.filter(r=>r.provider==="aihubmix");
      if(!choices.length)return rpc(id,content("暂无健康的主力或备用线路。",true));
      if(env[INTERNAL_DIALOGUE_PREFERENCE]||env.SOLAR_PAID_ONLY!=="true"||env.INTERNAL_SMOKE_MAX_TOKENS||env[INTERNAL_SIRI_MEDIA])return invoke(choices[0],args.prompt,undefined,true);
      const plan=paidFailoverPlan(choices);
      let last;
      // Each provider dispatch is separately monitored and health-accounted.
      // A successful response or uncertain charge terminates the chain.
      for(const route of plan){
        if(request.signal.aborted)return last??rpc(id,content("客户端已取消，未发起外部请求。",true));
        last=await invoke(route,args.prompt,undefined,true,true);
        if(!safeFailoverResponses.has(last))return last;
      }
      return last??rpc(id,content("暂无健康的主力或备用线路。",true));
    }
    // Explicit paid calls still require an exact allowlisted ID.
    if(typeof args.model==="string"&&args.model.startsWith("paid:")){
      const key=args.model.slice(5);
      if(!Object.hasOwn(paidSF,key)||(args.provider!==undefined&&args.provider!=="siliconflow")||(env[INTERNAL_SIRI_MEDIA]&&!sfExplicitImageRoute(key,env[INTERNAL_SIRI_MEDIA])))
        return error(id,-32602,"Expected paid: followed by a SiliconFlow paid route_id");
      if(env.SILICONFLOW_PAID_CONFIRMED!=="true"||!env.DB)
        return rpc(id,content("paid_authorization_required: 需启用硅基流动付费并连接用量记录库。",true));
      if(migratedRoute(routes[key],env).provider!=="siliconflow")return error(id,-32602,"This route has migrated to a different provider; explicitly select the actual provider from models_status; no request sent");
      return invokeRoute(routes[key],request,{...env,[NAMED_PAID_ROUTE]:key},id,args.prompt,fetcher,observe,undefined,"pinned","siliconflow");
    }
    // Any exact verified AIHubMix route can be pinned even while TackleKey
    // is primary. Never substitute a free alias, unverified backup, or
    // a different provider. The existing verified free route still uses its
    // zero-price preflight when AIHubMix is its selected transport.
    const given=typeof args.provider==="string"?args.provider.trim().toLowerCase():undefined;
    if(given==="aihubmix"&&typeof args.model==="string"){
      const requested=args.model.trim();
      const ids=Object.keys(hubModels).filter(key=>key===requested.toLowerCase()||hubModels[key]===requested||isClaude(key)&&claude[key][1]===requested);
      if(ids.length!==1)return error(id,-32602,"Unknown or ambiguous AIHubMix model; use an exact route_id");
      const key=ids[0],primary=migratedRoute(routes[key],env);
      if(!hubActive(env,key)||env.AIHUBMIX_VERIFIED_IDS?.includes(key)!==true||primary.provider!=="aihubmix"&&!hubPaid(key)||env[INTERNAL_SIRI_MEDIA]&&!allowedMediaRoute(key,env[INTERNAL_SIRI_MEDIA],env.SOLAR_PAID_ONLY==="true"))
        return rpc(id,content("AIHubMix 指定线路尚未通过验证或不支持媒体；未发起请求。",true));
      const backup={...routes[key],provider:"aihubmix",model:hubModels[key]};
      return invokeRoute(backup,request,env,id,args.prompt,fetcher,observe,undefined,"pinned","aihubmix");
    }
    const route=resolve(args.model,args.provider);
    if(!route)return error(id,-32602,"Unknown or ambiguous model/provider; use route_id from models_status");
    const actual=choose(route);
    if(given!==undefined&&(aggregatorId(given)?actual.provider!==given:actual.provider!==route.provider||actual.id!==route.id))return error(id,-32602,"The specified provider differs from the current authorized route; use its actual provider_id from models_status; no request sent");
    if(actual.id!==route.id&&(env.SOLAR_PAID_ONLY==="true"?env.ROUTE_PREFERENCES?.[route.id]?.enabled===false:!routeAvailability(env,route).ownerEnabled))return rpc(id,content("原线路已关闭或未启用。",true));
    return invoke(actual,args.prompt,undefined,sfFirst&&actual.provider==="siliconflow");
  }
  if(name==="cross_check"){
    const max=args.max_models===undefined?(Array.isArray(args.targets)?args.targets.length:2):args.max_models;
    if(!keysAllowed(["prompt","targets","max_models"])||!validPrompt(args.prompt,env)||!Number.isInteger(max)||max<2||max>MAX_CROSS_CHECK_MODELS||args.targets!==undefined&&(!Array.isArray(args.targets)||args.targets.length<2||args.targets.length>max||args.targets.some(x=>typeof x!=="string")))return error(id,-32602,"Invalid cross_check arguments; specify at least two distinct enabled models");
    let health={},budgets={};try{[health,budgets]=await Promise.all([readRouteHealth(env.DB),readRouteBudgets(env.DB,Date.now(),env)])}catch{return rpc(id,content("路由健康存储不可用；未发起外部请求。",true))}
    const available=routeStatuses(env,health,Date.now(),budgets,sfFirst?await readSharedPaidBudget(env):undefined),selected=[];
    // A same-model alias never creates a duplicate paid request. Different
    // models from one provider remain distinct, if explicitly selected.
    const sameModel=(a,b)=>a.id===b.id||a.model.toLowerCase()===b.model.toLowerCase();
    if(args.targets){
      for(const target of args.targets){
        const original=resolve(target);
        if(!original)return error(id,-32602,"Unknown target route; use models_status");
        const route=effectiveProviderRoute(choose(original),available,env),origStatus=available[original.id];
        if(!route||!origStatus||(env.SOLAR_PAID_ONLY==="true"&&original.id!==route.id?env.ROUTE_PREFERENCES?.[original.id]?.enabled===false:!origStatus.ownerEnabled)||!canRouteFit(route,available[route.id],args.prompt,env)||selected.some(r=>sameModel(r,route)))return error(id,-32602,"Targets must be distinct, ready and owner-enabled model routes");
        selected.push(route);
      }
    }else {
      const choices=preferredChoices(available,Date.now(),args.prompt,env);
      const append=(route,diverse)=>{if(selected.length<max&&available[route.id]?.ready&&!selected.some(r=>sameModel(r,route)||diverse&&r.provider===route.provider))selected.push(route)};
      for(const route of choices)append(route,true);
      // Explicit max_models can request more independent models than providers.
      if(args.max_models!==undefined)for(const route of choices)append(route,false);
    }
    if(selected.length<2)return rpc(id,content("至少需要两个已配置、已启用、未冷却的模型；未发起外部请求。",true));
    const results=await mapBounded(selected,4,async route=>{
      const started=Date.now();
      try{
        const r=await invoke(route,args.prompt,true,true),data=(await r.json()).result;
        const raw=data?.content?.[0]?.text??"";
        const partial=data?.isError?null:JSON.parse(raw);
        return {route_id:route.id,provider:route.provider,model:route.model,status:data?.isError?"error":partial?.truncated?"partial":"ok",duration_ms:Date.now()-started,...(data?.isError?{error:raw}:{answer:partial.answer,...(partial.truncated?{truncated:true,warning:"输出达到上限；以下正文不完整。"}:{})})};
      }catch{return {route_id:route.id,provider:route.provider,model:route.model,status:"error",duration_ms:Date.now()-started,error:"调用失败；未重试。"}}
    });
    return rpc(id,content({results},results.every(x=>x.status==="error")));
  }
  if(legacyToolsEnabled(env)&&typeof name==="string"&&name.endsWith("_ask")&&Object.hasOwn(routes,name.slice(0,-4))){
    if(!keysAllowed(["prompt"])||!validPrompt(args.prompt,env))return error(id,-32602,"Invalid prompt");
    const route=routes[name.slice(0,-4)];
    if(!routeAvailability(env,route).ownerEnabled)return rpc(id,content("原线路已关闭。",true));
    return invoke(choose(route),args.prompt,undefined,choose(route)!==route);
  }
  return rpc(id,content("未知工具或未启用旧工具兼容开关",true));
}
async function invokeRoute(route,request,env,id,prompt,fetcher,observe,crossCheck,recovery,pinnedProvider){
  if(env.SOLAR_PAID_ONLY==="true"&&!paidTransport(env,route.id))
    return rpc(id,content("该型号没有已验证的付费线路，未发起请求。",true));
  const run=async(baseFetch)=>{
    // Honor cancellation from the actual client without imposing a clock-based generation deadline.
    const observedFetch=(url,init={})=>baseFetch(url,{...init,signal:init.signal?AbortSignal.any([request.signal,init.signal]):request.signal});
    const availability=routeAvailability(env,route);
    if(!availability.ownerEnabled)return rpc(id,content(availability.disabledByOwner?"disabled_by_owner: "+route.id:"disabled_by_tier: "+route.tier,true));
    if(!modelsStatus(env)[route.id].ready)return rpc(id,content("模型尚未完成密钥或免费确认；未发起外部请求。",true));
    const media=env[INTERNAL_SIRI_MEDIA];
    if(media&&!allowedMediaRoute(route.id,media,env.SOLAR_PAID_ONLY==="true"))return rpc(id,content("该线路不支持指定媒体。",true));
    const blocked=reason=>{
      const response=rpc(id,content(reason,true));
      // A cooldown appearing after selection did not dispatch this route.
      // Only existing authorized automatic recovery can continue; pinned
      // routes still return the same refusal without changing supplier.
      if(reason.startsWith("route_cooldown:"))safeFailoverResponses.add(response);
      return response;
    };
    if(request.signal.aborted)return blocked("客户端已取消，未发起外部请求。");
    // Aggregator attempts individually own health: the logical request may
    // safely advance to a different provider after a definite refusal.
    const aggregated=aggregatorId(pinnedProvider)||(!pinnedProvider&&migratedActive(env,route.id));
    const guardedRun=async checkedFetch=>{
      const longText=!crossCheck&&!env[INTERNAL_SIRI_REQUEST]&&!media&&!env.INTERNAL_SMOKE_MAX_TOKENS;
      let callEnv=longText&&isClaude(route.id)&&pinnedProvider!=="aihubmix"&&tackleActive(env,route.id)?{...env,[INTERNAL_CLAUDE_RESERVE]:tackleClaudeOutputTokens(env,route.id)}:env;
      if(media){
        // No inference or media dispatch when the LOCAL ledger is unavailable.
        if(!env.DB)return blocked("媒体预算存储不可用；未发起外部请求。");
        let initial;
        try{initial=(await readRouteBudgets(env.DB,Date.now(),env))[route.id]}catch{return blocked("媒体预算存储不可用；未发起外部请求。")}
        if(!canRouteFit(route,{ready:true,budget:initial},prompt,env))return blocked("budget_exhausted: 媒体预算不足。");
        let reserve=cloudflareImageReserve;
        if(env.SOLAR_PAID_ONLY==="true"||env.SOLAR_LOCAL_QUOTAS==="off"||sfExplicitImageRoute(route.id,media)){
          reserve=media.image?cloudflareImageReserve:1048576; // Do not send the file to an external token-count endpoint.
        }else if(route.id==="gemini"){
          try{
            const counted=await googleMediaCount({model:MODEL,key:env.GEMINI_API_KEY,prompt,media,fetcher:checkedFetch});
            if(counted.error)return blocked(counted.error);
            reserve=counted.reserve;
          }catch{return blocked("媒体 Token 预检失败；未调用模型。")}
        }
        callEnv={...env,[INTERNAL_MEDIA_RESERVE]:reserve};
      }
      return executeWithBudget(callEnv,route,prompt,checkedFetch,budgetFetch=>dispatchRoute(route.id,request,{params:{arguments:{prompt}}},callEnv,id,budgetFetch,recovery,pinnedProvider,!crossCheck&&!env[INTERNAL_SIRI_REQUEST]&&!env[INTERNAL_SIRI_MEDIA]&&!env.INTERNAL_SMOKE_MAX_TOKENS),blocked);
    };
    return aggregated?guardedRun(observedFetch):executeWithHealth(env.DB,providerHealthKey(route.id,route.provider),observedFetch,guardedRun,blocked,request.signal);
  };
  return observe?observe(route,run):run(fetcher);
}
async function dispatchRoute(name,request,body,env,id,fetcher,recovery,pinnedProvider,allowLongText=false){
  const tackle=pinnedProvider!=="aihubmix"&&tackleActive(env,name),hub=pinnedProvider!=="tacklekey"&&hubActive(env,name);
  if(tackle||hub){
    if(!request.headers.get("x-solar-verified-owner"))return rpc(id,content("需要已通过验证的部署者身份",true));
    const native=nativeOutput(env);
    const opts={id:name,prompt:body.params.arguments.prompt,maxTokens:aggregatorOutputTokens(env,name,isClaude(name)?claudeOutputTokens(name):1024),native,fetcher,media:env[INTERNAL_SIRI_MEDIA]};
    const call=async useTackle=>{
      const provider=useTackle?"tacklekey":"aihubmix";
      const blocked=reason=>{
        const response=rpc(id,content(reason,true));
        // A local cooldown has not dispatched inference. Auto/same-model
        // recovery may continue to a different eligible supplier, not retry this one.
        if(reason.startsWith("route_cooldown:"))safeFailoverResponses.add(response);
        return response;
      };
      return executeWithHealth(env.DB,providerHealthKey(name,provider),fetcher,async checkedFetch=>{
        let result;
        if(opts.media&&name==="gemini"&&!useTackle){
          try{
            result=await googleChat({...opts,fetcher:checkedFetch,paidHub:true,key:env.AIHUBMIX_API_KEY,model:hubModels.gemini,thinkingLevel:native?undefined:"MINIMAL"});
          }catch{return rpc(id,content("AIHubMix 媒体请求未完成，未重试。",true))}
        }else{
          const longClaude=allowLongText&&isClaude(name);
          result=useTackle?await tackleChat({...opts,fetcher:checkedFetch,key:env.TACKLEKEY_API_KEY,maxTokens:!native&&longClaude?tackleClaudeOutputTokens(env,name):opts.maxTokens,stream:(longClaude||native&&isClaude(name))&&env.TACKLEKEY_CLAUDE_STREAM!=="false"}):await hubChat({...opts,fetcher:checkedFetch,key:env.AIHUBMIX_API_KEY});
        }
        result={...result,provider:useTackle?"TackleKey":"AIHubMix",model:useTackle?(tackleModels[name]??tackleBackup[name]):hubModels[name]};
        const response=completionRpc(id,result);
        if(result.error&&canFailover(result.httpStatus))safeFailoverResponses.add(response);
        return response;
      },blocked,request.signal);
    };
    // Keep Gemini media on its existing allowed transport. All other named
    // requests honour the provider pin; no provider is invoked during cooldown.
    const firstUsesTackle=tackle&&!(opts.media&&name==="gemini"&&hub);
    const first=await call(firstUsesTackle);
    // Each attempt records its own actual provider. A successful standby
    // response cannot clear the first supplier's cooldown or failure history.
    const verifiedHub=env.AIHUBMIX_VERIFIED_IDS?.includes(name)===true;
    return !request.signal.aborted&&recovery==="same-model"&&firstUsesTackle&&hub&&hubPaid(name)&&verifiedHub&&safeFailoverResponses.has(first)
      ?await call(false):first;
  }
  if(name==="deepseek")return amdModel(DEEPSEEK,request,body,env,id,fetcher);
  if(name==="doubao")return otherModel(name,request,body,env,id,fetcher);
  if(Object.hasOwn(extraFreeModels,name))return extraModel(name,request,body,env,id,fetcher);
  // The transport authenticates access and injects a trusted owner identity.
  if(!request.headers.get("x-solar-verified-owner")) return rpc(id,content("需要已通过验证的部署者身份",true));
  if(!configStatus(env).ready) return rpc(id,content("Gemini 尚未启用：请安全配置 GEMINI_API_KEY，并确认项目未绑定计费后启用 GEMINI_FREE_TIER_CONFIRMED。未发起 Google 请求。",true));
  const prompt=body.params.arguments?.prompt;
  if(typeof prompt!=="string"||!prompt.trim()||prompt.length>maxPromptChars(env)) return rpc(id,content("请输入问题，不超过本部署的请求容量",true));
  try {
    const result=await googleChat({model:MODEL,key:env.GEMINI_API_KEY,prompt,maxTokens:directOutputTokens(env,1024,nativeGeminiMax),thinkingLevel:nativeOutput(env)?undefined:"MINIMAL",fetcher,media:env[INTERNAL_SIRI_MEDIA]});
    return completionRpc(id,result,{model:MODEL});
  } catch {return rpc(id,content("Gemini 连接失败或超时；未自动重试。",true));}
}

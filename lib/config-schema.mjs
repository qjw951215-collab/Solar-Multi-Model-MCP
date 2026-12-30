import {claude,claudeIds,isClaude} from './claude.mjs';
import {DEFAULT_PROMPT_CHARS,maxPromptChars,MAX_CROSS_CHECK_MODELS} from "./request-limits.mjs";
import {hubActive,hubModels,hubPaid} from './aihubmix.mjs';
import {tackleActive,tackleModels} from './tacklekey.mjs';
import {migratedActive,migratedProvider,actualProviderVerification,historicalProviderVerification} from './verified-providers.mjs';
import {routeHealthFor,legacyRouteHealth} from "./route-health.mjs";
import {freeSF,paidRoutes,sfBudgetCanFit} from "./siliconflow.mjs";
export const validSiliconFlowKey = value => typeof value==="string" && /^(?:sk-[a-zA-Z0-9_-]{12,509}|[a-zA-Z0-9_-]{51})$/.test(value);
export const MODEL = "gemini-3.5-flash-lite";
export const MAX_PROMPT = DEFAULT_PROMPT_CHARS;
export const ARK_MODEL = "coze-2-2-turbo-261215";
export const DEEPSEEK = "DeepSeek-V4.1-Flash";
export const validAMDKey = key => typeof key==="string" && /^rc-[!-~]{9,509}$/.test(key.trim());
export const validNVIDIAKey = key => typeof key==="string" && /^nvapi-[!-~]{12,506}$/.test(key.trim());
export const extraFreeModels = Object.freeze({
  gemini_helium: {tier:"experimental",model:"gemini-helium",label:"Google Gemini Helium",purpose:"复杂日常分析、代码与长任务",google:true,thinking:"LOW"},
  gemini_hydrogen: {tier:"experimental",model:"gemini-4-hydrogen",label:"Google Gemini Hydrogen",purpose:"高效通用问答与编程",google:true,thinking:"LOW"},
  amd_qwen4: {tier:"flaky",model:"Qwen4-35B-A3B",label:"通义千问 Qwen4 35B A3B",purpose:"中文长文本、代码与推理",amd:true,amdEffort:"none"},
  amd_qwen_flash: {tier:"flaky",model:"Qwen3.8-Flash-Next",label:"通义千问 Qwen3.8 Flash Next",purpose:"快速中文与日常任务",amd:true,amdEffort:"none"},
  amd_mimo: {tier:"flaky",model:"MiMo-V2.6-Flash",label:"小米 MiMo V2.6 Flash",purpose:"复杂分析与编程",amd:true,amdEffort:"low",amdMax:4096},
  amd_hy: {tier:"flaky",model:"Hy4.1-flash",label:"腾讯混元 Hy4.1 Flash",purpose:"中文理解与问答",amd:true,amdEffort:"none"},
  amd_muse: {tier:"flaky",model:"Muse-Glimmer-1.5-30B",label:"Meta Muse Glimmer 1.5 30B",purpose:"长文本推理与跨语言分析",amd:true,amdEffort:"low",amdMax:4096},
  cf_llama4: {tier:"experimental",model:"@cf/meta/llama-4-scout-17b-16e-instruct",label:"Meta Llama 4 Scout",purpose:"多语言文本分析与理解",cloudflare:true},
  cf_granite: {tier:"experimental",model:"@cf/ibm-granite/granite-4.0-h-micro",label:"IBM Granite 4.0 H Micro",purpose:"轻量结构化信息提取与指令执行",cloudflare:true},
  cf_llama_33: {tier:"stable",model:"@cf/meta/llama-3.3-70b-instruct-fp8-fast",label:"Meta Llama 3.3 70B",purpose:"通用问答与多语言文本分析",cloudflare:true},
  cf_mistral_small: {tier:"flaky",model:"@cf/mistralai/mistral-small-3.1-24b-instruct",label:"Mistral Small 3.1 24B",purpose:"通用长文本与多语言分析",cloudflare:true},
  cf_qwen_coder: {tier:"flaky",model:"@cf/qwen/qwen2.5-coder-32b-instruct",label:"Qwen 2.5 Coder 32B",purpose:"代码生成、技术分析与调试",cloudflare:true},
  nemotron_ultra: {tier:"experimental",model:"nvidia/nemotron-3-ultra-550b-a55b:free",label:"NVIDIA Nemotron 3 Ultra",purpose:"复杂文本推理",nvidia:true},
  nemotron_lightning: {tier:"flaky",model:"nvidia/nemotron-3.5-lightning:free",label:"NVIDIA Nemotron 3.5 Lightning",purpose:"快速日常问答",nvidia:true},
  nemotron_super_vl: {tier:"flaky",model:"nvidia/nemotron-3.5-super-vl:free",label:"NVIDIA Nemotron 3.5 Super VL",purpose:"多模态模型；此 MCP 接口仅接收文本",nvidia:true},
  nim_minimax_m31: {tier:"experimental",model:"minimaxai/minimax-m3.1-flash",label:"MiniMax M3.1 Flash · NIM",purpose:"代码和通用问答（仅文本）",nim:true,nimStream:true,nimMax:4096,standardChat:true},
  nim_step5: {tier:"experimental",model:"stepfun-ai/step-5-preview",label:"Step 5 Preview · NIM",purpose:"文本推理（仅文本）",nim:true,nimStream:true,nimMax:4096,standardChat:true},
  nim_inkling_small: {tier:"experimental",model:"thinkingmachines/inkling-2-small",label:"Inkling 2 Small · NIM",purpose:"通用文本理解（仅文本）",nim:true,nimStream:true,nimReasoning:"low",standardChat:true},
  nim_inkling_mini: {tier:"experimental",model:"thinkingmachines/inkling-2-mini",label:"Inkling 2 Mini · NIM",purpose:"简短文本问答（仅文本）",nim:true,standardChat:true},
  nim_bolt: {tier:"stable",model:"nvidia/nemotron-3.5-bolt-e4b",label:"NVIDIA Nemotron 3.5 Bolt E4B · NIM",purpose:"小型快速对话与推理",nim:true,nimStream:true,nimRequestModel:"stg/nvidia/nemotron-3.5-bolt-e4b"},
  nim_ultra: {tier:"experimental",model:"nvidia/nemotron-3-ultra-550b-a55b",label:"NVIDIA Nemotron 3 Ultra · NIM",purpose:"复杂推理；官方直连独立入口",nim:true},
  nim_lightning: {tier:"flaky",model:"nvidia/nemotron-3.5-lightning-30b-a3b",label:"NVIDIA Nemotron 3.5 Lightning · NIM",purpose:"高吞吐日常问答；官方直连独立入口",nim:true},
  nim_super_vl: {tier:"experimental",model:"nvidia/nemotron-3.5-super-vl-120b-a12b",label:"NVIDIA Nemotron 3.5 Super VL · NIM",purpose:"多模态推理；本 MCP 仅接收文本",nim:true,nimStream:true,nimReasoning:"none"},
  nim_nano_omni: {tier:"experimental",model:"nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",label:"NVIDIA Nemotron 3 Nano Omni · NIM",purpose:"多模态推理；本 MCP 仅接收文本",nim:true},
  glm_53: {tier:"experimental",model:"z-ai/glm-5.3:free",label:"智谱 GLM 5.3",purpose:"中文、代码与复杂分析"},
  gemma_4: {tier:"flaky",model:"Gemma-4-31B-IT",label:"Google Gemma 4 31B",purpose:"通用文本分析",amd:true},
  amd_glm_53_flash: {tier:"flaky",model:"GLM-5.3-Flash",label:"智谱 GLM 5.3 Flash",purpose:"GLM 5.3 的快速独立版本，不是完整 GLM 5.3",amd:true},
  gemma_26: {tier:"flaky",model:"gemma-4-26b-a4b-it",label:"Google Gemma 4 26B",purpose:"轻量快速文本分析",google:true},
  intellect_4: {tier:"flaky",model:"prime-intellect/intellect-4:free",label:"Prime Intellect INTELLECT-4",purpose:"基于 DeepSeek 的开源长任务推理"},
  particle_1: {tier:"experimental",model:"particle-ai/particle-1:free",label:"Particle AI Particle-1",purpose:"基于 DeepSeek V4.1 Flash 的高效编码模型"},
  flint_11: {tier:"flaky",model:"recursive/flint-v1.1:free",label:"Recursive Flint 1.1",purpose:"代码、调试与技术分析"},
  liquid_lfm3: {tier:"flaky",model:"liquid/lfm-3-1.7b:free",label:"LiquidAI LFM3",purpose:"轻量文本问答"},
  nemotron_nano_omni: {tier:"flaky",model:"nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",label:"NVIDIA Nemotron 3 Nano Omni",purpose:"多模态模型；此 MCP 仅接收文本",nvidia:true},
  glm_47_flash: {tier:"flaky",model:"@cf/zai-org/glm-4.7-flash",label:"智谱 GLM 4.7 Flash",purpose:"中文、编程与通用分析",cloudflare:true},
  ...paidRoutes,
  sf_hunyuan_mt: {tier:"experimental",model:freeSF.sf_hunyuan_mt,label:"混元翻译 7B · 硅基流动",purpose:"翻译专用，请在问题中注明目标语言",siliconflow:true},
  sf_glm_z1: {tier:"experimental",model:freeSF.sf_glm_z1,label:"GLM Z1 9B · 硅基流动",purpose:"轻量推理与数学核对",siliconflow:true},
  sf_qwen3_8b: {tier:"stable",model:freeSF.sf_qwen3_8b,label:"Qwen3 8B · 硅基流动",purpose:"中文短答与交叉核对",siliconflow:true},
  qwen_38: {tier:"stable",model:"qwen/qwen3.8-27b",label:"Qwen 3.8 27B",purpose:"通义千问；快速中文与编程分析",groq:true},
  gpt_oss_120b: {tier:"flaky",model:"openai/gpt-oss-120b",label:"GPT-OSS 120B",purpose:"开源推理模型，使用 Groq 独立免费额度，不调用 OpenAI GPT API",groq:true},
  orca_deepseek: {tier:"flaky",model:"deepseek/deepseek-v4.1-flash-1214-free",label:"DeepSeek V4.1 Flash 1214 · OrcaRouter",purpose:"个人日常问答；固定免费入口，容量及提示词上限可变",orca:true},
  gpt_oss_20b: {tier:"stable",model:"openai/gpt-oss-20b",label:"GPT-OSS 20B",purpose:"轻量快速开源推理，使用 Groq 独立免费额度",groq:true}
});
export function extraStatus(env,model) {
  if(model.siliconflow){
    const configured=validSiliconFlowKey(env.SILICONFLOW_API_KEY);
    const enabled=env.SILICONFLOW_FREE_CONFIRMED==="true"&&(!model.paid||env.SILICONFLOW_PAID_CONFIRMED==="true");
    return {configured,enabled,ready:configured&&enabled,model:model.model,provider:"SiliconFlow",liveApiProbe:false,paid:!!model.paid,protection:model.paid?env.SOLAR_LOCAL_QUOTAS==="off"?"本地仅记录用量，MCP 点名、Siri 付费备用与后台测试均按量计费，无本地上限。":"仅在用户明确授权本次付费时，用 paid: 加线路编号点名。MCP 点名按量计费，无本地金额上限。后台测试和语音备用仍受保护。":"只使用指定免费型号，无付费回退"};
  }
  if(model.orca){const configured=typeof env.ORCAROUTER_API_KEY==="string"&&env.ORCAROUTER_API_KEY.trim().length>10,enabled=env.ORCAROUTER_FREE_TIER_CONFIRMED==="true";return {configured,enabled,ready:configured&&enabled,model:model.model,provider:"OrcaRouter 免费模型",liveApiProbe:false,protection:"账号零美元余额、无付费方式且密钥仅允许固定 -free 型号；实时确认公开零价目录，不回退、不重试"};}
  if(model.nim){const configured=validNVIDIAKey(env.NVIDIA_API_KEY),enabled=env.NVIDIA_DIRECT_FREE_CONFIRMED==="true";return {configured,enabled,ready:configured&&enabled,model:model.model,provider:"NVIDIA NIM",liveApiProbe:false,protection:"仅 NVIDIA 免费 Developer Program 原型开发与评估；不使用生产或付费服务，有限流，禁止回退和自动重试"};}
  if(model.amd){const configured=validAMDKey(env.AMD_API_KEY),enabled=env.AMD_FREE_TIER_CONFIRMED==="true";return {configured,enabled,ready:configured&&enabled,model:model.model,provider:"AMD Radeon Cloud",liveApiProbe:false,protection:"每日免费点数，仅本人非生产开发测试；不共享、不回退、不重试"};}

  if(model.cloudflare){const configured=typeof env.CLOUDFLARE_API_TOKEN==="string"&&env.CLOUDFLARE_API_TOKEN.trim().length>20&&typeof env.CLOUDFLARE_ACCOUNT_ID==="string"&&/^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID.trim()),enabled=env.CLOUDFLARE_FREE_TIER_CONFIRMED==="true";return {configured,enabled,ready:configured&&enabled,model:model.model,provider:"Cloudflare Workers AI",liveApiProbe:false,protection:"仅 Workers Free 当前账户确认；共享每日 10000 Neurons，耗尽即停止，禁止付费、AI Gateway 或重试"};}

  if(model.zai||model.groq){const key=model.zai?env.ZAI_API_KEY:env.GROQ_API_KEY,configured=typeof key==="string"&&key.trim().length>10,enabled=(model.zai?env.ZAI_FREE_TIER_CONFIRMED:env.GROQ_FREE_TIER_CONFIRMED)==="true";return {configured,enabled,ready:configured&&enabled,model:model.model,provider:model.zai?"Z.ai 官方免费模型":"Groq 免费层",liveApiProbe:false,protection:model.zai?"固定官网免费 GLM-4.7-Flash；不充值、不联网":"仅使用已核实 Free 计划；不可升级、绑定支付方式；固定模型，不使用付费工具"};}
  if(model.google){const g=configStatus(env);return {configured:g.configured,enabled:g.enabled,ready:g.ready,model:model.model,provider:"Google AI Studio 免费项目",liveApiProbe:false,protection:"固定 Google 免费层模型、不联网、不自动切换"};}
  const configured=typeof env.OPENROUTER_API_KEY==="string"&&env.OPENROUTER_API_KEY.trim().length>10;
  const enabled=env.OPENROUTER_EXPANDED_FREE_CONFIRMED==="true"&&(!model.nvidia||env.NVIDIA_TRIAL_TERMS_CONFIRMED==="true");
  return {configured,enabled,ready:configured&&enabled,model:model.model,provider:"OpenRouter 免费模型",liveApiProbe:false,protection:"每次调用核实零美元密钥及免费目录；固定模型；失败即停止"};
}
export function configStatus(env) {
  const configured=typeof env.GEMINI_API_KEY==="string" && env.GEMINI_API_KEY.trim().length>10;
  const enabled=env.GEMINI_FREE_TIER_CONFIRMED==="true";
  return {configured,enabled,ready:configured&&enabled,model:MODEL,liveApiProbe:false,notice:"免费项目须由所有者在 Google AI Studio 核实；本服务不会开通计费或自动切换付费模型。"};
}
// Evaluate the effective transport, not the original logical route's provider.
export function paidTransport(env,id){
 return Object.hasOwn(paidRoutes,id)||tackleActive(env,id)||(hubActive(env,id)&&hubPaid(id));
}
export function modelsStatus(env) {
  const gemini=configStatus(env);
  const deepseek={configured:validAMDKey(env.AMD_API_KEY),model:DEEPSEEK,provider:"AMD Radeon Cloud",enabled:env.AMD_FREE_TIER_CONFIRMED==="true",protection:"Token Factory 每日免费点数，北京时间 00:00 重置；仅个人非生产开发测试，不共享，不自动重试或回退",liveApiProbe:false,adapterRevision:4};
  const doubao={configured:typeof env.ARK_API_KEY==="string"&&env.ARK_API_KEY.trim().length>10,model:ARK_MODEL,provider:"火山方舟",quotaType:"一次性免费额度（非每日重置）",enabled:env.ARK_FREE_ONLY_CONFIRMED==="true"||env.ARK_LIMIT_400000_CONFIRMED==="true",protection:env.ARK_FREE_ONLY_CONFIRMED==="true"?"所有者确认安心体验模式":env.ARK_LIMIT_400000_CONFIRMED==="true"?"所有者确认400000 Token累计硬限额；非安心体验模式":"未确认",liveQuotaProbe:false};
  const result={gemini,deepseek:{...deepseek,ready:deepseek.configured&&deepseek.enabled},doubao:{...doubao,ready:doubao.configured&&doubao.enabled},...Object.fromEntries(Object.entries(extraFreeModels).map(([name,model])=>[name,extraStatus(env,model)])),liveApiProbe:false};
  for(const id of claudeIds)result[id]={configured:false,enabled:false,ready:false,provider:"TackleKey",model:claude[id][1],liveApiProbe:false};
  for(const id of Object.keys(hubModels))if(hubActive(env,id))result[id]={configured:true,enabled:true,ready:true,model:hubModels[id],provider:"AIHubMix",paid:hubPaid(id),liveApiProbe:false,protection:"备用供应商；独有型号仍可直接点名。预付余额按量计费或固定零价，不自动充值。"};
  for(const id of Object.keys(tackleModels))if(tackleActive(env,id))result[id]={configured:true,enabled:true,ready:true,model:tackleModels[id],provider:"TackleKey",paid:true,liveApiProbe:false,protection:"主力供应商；使用预付人民币余额，不自动充值。明确拒绝后仅切换已验证同型号备线。"};
  for(const id of Object.keys(routes)){
    const provider=migratedProvider(env,id);
    if(!provider)continue;
    if(tackleActive(env,id)&&hubActive(env,id)&&hubPaid(id)){
      result[id].fallback={provider_id:"aihubmix",model:hubModels[id],verified:env.AIHUBMIX_VERIFIED_IDS?.includes(id)===true};
    }
    const verified=provider==="tacklekey"?env.TACKLEKEY_VERIFIED_IDS:env.AIHUBMIX_VERIFIED_IDS;
    if(isClaude(id))result[id].verified=verified?.includes(id)===true;
    if(!verified?.includes(id)){
      result[id].catalogOnly=true;
      result[id].protection="付费目录同款，尚未通过账户短答测试，调用可能产生费用。";
    }
  }
  if(env.SOLAR_PAID_ONLY==="true")for(const id of Object.keys(routes)){
    if(!paidTransport(env,id))Object.assign(result[id],{enabled:false,ready:false,paid:false,protection:"仅启用三家已验证付费线路"});
  }
  return result;
}

export const TIERS=Object.freeze(["stable","flaky","experimental"]);
export function enabledTiers(env={}) {
  const value=env.MCP_ENABLED_TIERS;
  if(value===undefined||value===null||value==="")return new Set(["stable"]);
  if(typeof value!=="string")return new Set();
  const items=value.split(",").map(v=>v.trim());
  if(items.length===1&&items[0]==="all")return new Set(TIERS);
  if(items.some(v=>!TIERS.includes(v)))return new Set();
  return new Set(items);
}
export const legacyToolsEnabled=env=>typeof env.PANEL_LEGACY_TOOLS==="boolean"?env.PANEL_LEGACY_TOOLS:env.MCP_LEGACY_PER_MODEL_TOOLS==="true";
const providerOf=m=>m.siliconflow?"siliconflow":m.orca?"orcarouter":m.nim?"nvidia":m.amd?"amd":m.google?"gemini":m.zai?"zai":m.groq?"groq":m.cloudflare?"cloudflare":"openrouter";
export const routes=Object.freeze(Object.fromEntries(Object.entries({
  ...Object.fromEntries(claudeIds.map(id=>[id,{tier:"experimental",model:claude[id][1],provider:"tacklekey"}])),
  gemini:{tier:"stable",model:MODEL,provider:"gemini"},
  doubao:{tier:"experimental",model:ARK_MODEL,provider:"ark"},
  deepseek:{tier:"flaky",model:DEEPSEEK,provider:"amd"},
  ...Object.fromEntries(Object.entries(extraFreeModels).map(([id,m])=>[id,{tier:m.tier,model:m.model,provider:providerOf(m)}]))
}).map(([id,m])=>[id,Object.freeze({id,...m})])));
const quotaNotes=Object.freeze({
 gemini:"Gemini/Google 项目 RPM、TPM、RPD 由官方控制台报告；未知余额不猜测。",
 nvidia:"官方免费开发者计划；账号验证、限流和条款适用，非永久保证。",
 siliconflow:"仅固定零价型号，限流以硅基流动控制台为准。",
 groq:"Groq Free 账户请求及 Token 限额；实际余额以官方控制台为准。",
 cloudflare:"Workers Free 全账号共享每日 10000 Neurons；未报告实际余额。",
 amd:"Token Factory 共享每日免费点数，北京时间 00:00 重置；不是美元或 Token 余额。",
 orcarouter:"免费模型每日请求上限 UTC 00:00 重置，免费容量与输入长度限制；官方不提供实际剩余计数。",
 openrouter:"零美元密钥及免费端点；免费请求共享每日限额，UTC 00:00 重置。",
 ark:"一次性免费额度；已确认累计 400000 Token 硬上限时不代表剩余额度。",
 zai:"官方固定免费模型；实际额度以账户为准。"
});
// Owner's explicit per-route opt-in can allow only that route outside the
// environment's default tiers. No sibling route or provider is activated.
export function routeAvailability(env,route){
 if(env.SOLAR_PAID_ONLY==="true"&&!paidTransport(env,route.id))return {enabledByTier:false,ownerEnabled:false,tierOptIn:false,disabledByOwner:true};
 if(isClaude(route.id)&&!migratedActive(env,route.id))return {enabledByTier:false,ownerEnabled:false,tierOptIn:false,disabledByOwner:true};
 const allowed=enabledTiers(env),preference=env.ROUTE_PREFERENCES?.[route.id];
 const sfOptIn=route.tier!=="stable"&&route.provider==="siliconflow"&&env.SILICONFLOW_FREE_CONFIRMED==="true"&&(!extraFreeModels[route.id].paid||env.SILICONFLOW_PAID_CONFIRMED==="true");
 const tierOptIn=allowed.size>0&&(preference?.enabled===true&&preference?.tierOptIn===true||!preference&&(sfOptIn||migratedActive(env,route.id)));
 const enabledByTier=allowed.has(route.tier)||tierOptIn;
 return {enabledByTier,ownerEnabled:preference?.enabled!==false&&enabledByTier,tierOptIn,disabledByOwner:preference?.enabled===false};
}
export function routeStatuses(env,health={},now=Date.now(),budgets={},sharedPaidBudget,{namedMcp=false}={}) {
 const raw=modelsStatus(env);
 const publicHealth=h=>{
  const until=Number(h?.cooldown_until)||0;
  return {updated_at:h?.updated_at??null,consecutive_failures:h?.consecutive_failures??0,last_status:h?.last_status??null,last_error_code:h?.last_error_code??null,cooldown_until:until,cooldown_seconds:Math.max(0,Math.ceil((until-now)/1000))};
 };
 return Object.fromEntries(Object.values(routes).map(route=>{
  const r=raw[route.id],availability=routeAvailability(env,route),{enabledByTier,ownerEnabled,disabledByOwner}=availability;
  const migrated=migratedProvider(env,route.id),primaryId=migrated??route.provider;
  const shared=r.paid&&!migrated&&sharedPaidBudget?{available:sharedPaidBudget.available===true,...(sharedPaidBudget.available===true?{unlimited:sharedPaidBudget.unlimited===true,dayLeft:sharedPaidBudget.dayLeft,monthLeft:sharedPaidBudget.monthLeft,affordable:sfBudgetCanFit(route.id,"x",outputLimit(env,1024),sharedPaidBudget)}:{})}:undefined;
  // Explicit paid calls still require a working ledger.
  const sharedBlocked=shared&&(shared.available!==true||(!namedMcp&&!shared.affordable));
  const stateFor=(h,verified=true)=>disabledByOwner?"disabled_by_owner":!enabledByTier?"disabled_by_tier":!r.configured?"unconfigured":!r.enabled||!verified?"not_confirmed":h.cooldown_until>now?"cooldown":shared&&shared.available!==true?"budget_unavailable":budgets[route.id]?.exhausted||sharedBlocked?"budget_exhausted":"ready";
  const primaryHealth=publicHealth(routeHealthFor(health,route.id,primaryId));
  const primaryState=stateFor(primaryHealth,r.verified!==false);
  const primary={provider_id:primaryId,provider:r.provider??"Google AI Studio 免费项目",model:r.model,verified:r.verified!==false&&!r.catalogOnly,ready:primaryState==="ready"&&r.ready,state:primaryState,health:primaryHealth};
  let fallback;
  if(r.fallback){
    const h=publicHealth(routeHealthFor(health,route.id,r.fallback.provider_id)),state=stateFor(h,r.fallback.verified===true);
    fallback={...r.fallback,provider:"AIHubMix",state,ready:state==="ready",health:h};
  }
  // A verified identical standby can be the effective available route while
  // the primary is cooling. Its success never represents primary health.
  const primaryHasFailure=primary.health.consecutive_failures>0;
  const effective=fallback?.ready&&(primary.state==="cooldown"||primaryHasFailure||!primary.verified)?fallback:primary;
  const backupEffective=effective===fallback;
  const legacy=legacyRouteHealth(health,route.id,primaryId);
  const actualVerification=actualProviderVerification(env,route.id,effective.provider_id,effective.model,effective.health,now);
  const historicalVerification=effective.ready&&!r.catalogOnly?historicalProviderVerification(env,route.id,effective.provider_id,effective.model,effective.health,legacy,now):undefined;
  return [route.id,{...r,route_id:route.id,provider_id:effective.provider_id,provider:effective.provider,model:effective.model,quota_note:migrated||r.paid?r.protection:quotaNotes[route.provider],tier:route.tier,...availability,
    ...(fallback?{primary,fallback,usingFallback:backupEffective}:{}),
    ...(legacy?{legacyHealth:{provider_id:null,ambiguous:true,...publicHealth(legacy)}}:{}),
    ...(actualVerification?{actualVerification}:{}),...(historicalVerification?{historicalVerification}:{}),
    ...(backupEffective?{verified:true,catalogOnly:false}:{}),
    ...(shared?{sharedPaidBudget:shared}:{}),...(r.paid?{...(!migrated?{paid_model:"paid:"+route.id}:{}),requiresExplicitPayment:!migrated,autoPaidEnabled:migrated}:{}),
    ready:effective.ready,state:effective.state,
    ...(budgets[route.id]?{budget:budgets[route.id]}:{}),
    health:effective.health}];
 }));
}
export function resolveRoute(model,provider) {
 if(typeof model!=="string"||!model.trim()||model.length>200||provider!==undefined&&(typeof provider!=="string"||!provider.trim()||provider.length>100))return null;
 const normalized=model.trim().toLowerCase(),given=provider?.trim().toLowerCase();
 const aliases={google:"gemini",nim:"nvidia",doubao:"ark","google ai studio":"gemini","nvidia nim":"nvidia","cloudflare workers ai":"cloudflare","amd radeon cloud":"amd"};
 const p=given&&Object.hasOwn(aliases,given)?aliases[given]:given;
 const matches=Object.values(routes).filter(r=>(r.id===normalized||r.model.toLowerCase()===normalized)&&(!p||r.provider===p));
 return matches.length===1?matches[0]:null;
}
// Preserve automatic selection unless the owner names distinct model routes.
// Multiple models at the same API provider can still independently analyze;
// actual provider identity and duplicate logical model checks are done after
// route migration, not from the old static route registry.
export function siriCrossCheckTargets(env={},requested) {
 const raw=requested===undefined?env.SIRI_CROSS_CHECK_TARGETS:requested;
 if(requested===undefined&&(raw===undefined||raw===null||raw===""))return undefined;
 const ids=requested===undefined&&typeof raw==="string"?raw.split(",").map(v=>v.trim()):raw;
 if(!Array.isArray(ids)||ids.length<2||ids.length>MAX_CROSS_CHECK_MODELS||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=="string"||!Object.hasOwn(routes,id)))return null;
 return [...ids];
}
export function validPrompt(prompt,env={}){return typeof prompt==="string"&&prompt.trim().length>0&&prompt.length<=maxPromptChars(env);}
// Only trusted internal numeric probe presets; user MCP parameters cannot override the output limit.
export function outputLimit(env,fallback){const n=env.INTERNAL_SMOKE_MAX_TOKENS;return n===8||n===128?n:fallback;}
export const validAccessToken=env=>typeof env.MCP_ACCESS_TOKEN==="string"&&env.MCP_ACCESS_TOKEN.trim().length>=32;

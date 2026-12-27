const MODEL = "gemini-3.5-flash-lite";
const MAX_PROMPT = 12000;
const ARK_MODEL = "coze-2-2-turbo-261215";
const DEEPSEEK = "DeepSeek-V4.1-Flash";
const AMD_ENDPOINT = "https://developer.amd.com.cn/radeon/api/v1/chat/completions";
export const validAMDKey = key => typeof key==="string" && /^rc-[!-~]{9,509}$/.test(key.trim());
export const validNVIDIAKey = key => typeof key==="string" && /^nvapi-[!-~]{12,506}$/.test(key.trim());
const NVIDIA_ENDPOINT = "https://integrate.api.nvidia.com/v1/chat/completions";
export const extraFreeModels = Object.freeze({
  gemini_helium: {model:"gemini-helium",label:"Google Gemini Helium",purpose:"复杂日常分析、代码与长任务",google:true,thinking:"LOW"},
  gemini_hydrogen: {model:"gemini-4-hydrogen",label:"Google Gemini Hydrogen",purpose:"高效通用问答与编程",google:true,thinking:"LOW"},
  amd_qwen4: {model:"Qwen4-35B-A3B",label:"通义千问 Qwen4 35B A3B",purpose:"中文长文本、代码与推理",amd:true,amdEffort:"none"},
  amd_qwen_flash: {model:"Qwen3.8-Flash-Next",label:"通义千问 Qwen3.8 Flash Next",purpose:"快速中文与日常任务",amd:true,amdEffort:"none"},
  amd_mimo: {model:"MiMo-V2.6-Flash",label:"小米 MiMo V2.6 Flash",purpose:"复杂分析与编程",amd:true,amdEffort:"low",amdMax:4096},
  amd_hy: {model:"Hy4.1-flash",label:"腾讯混元 Hy4.1 Flash",purpose:"中文理解与问答",amd:true,amdEffort:"none"},
  amd_muse: {model:"Muse-Glimmer-1.5-30B",label:"Meta Muse Glimmer 1.5 30B",purpose:"长文本推理与跨语言分析",amd:true,amdEffort:"low",amdMax:4096},
  cf_llama4: {model:"@cf/meta/llama-4-scout-17b-16e-instruct",label:"Meta Llama 4 Scout",purpose:"多语言文本分析与理解",cloudflare:true},
  cf_granite: {model:"@cf/ibm-granite/granite-4.0-h-micro",label:"IBM Granite 4.0 H Micro",purpose:"轻量结构化信息提取与指令执行",cloudflare:true},
  cf_llama_33: {model:"@cf/meta/llama-3.3-70b-instruct-fp8-fast",label:"Meta Llama 3.3 70B",purpose:"通用问答与多语言文本分析",cloudflare:true},
  cf_mistral_small: {model:"@cf/mistralai/mistral-small-3.1-24b-instruct",label:"Mistral Small 3.1 24B",purpose:"通用长文本与多语言分析",cloudflare:true},
  cf_qwen_coder: {model:"@cf/qwen/qwen2.5-coder-32b-instruct",label:"Qwen 2.5 Coder 32B",purpose:"代码生成、技术分析与调试",cloudflare:true},
  nemotron_ultra: {model:"nvidia/nemotron-3-ultra-550b-a55b:free",label:"NVIDIA Nemotron 3 Ultra",purpose:"复杂文本推理",nvidia:true},
  nemotron_lightning: {model:"nvidia/nemotron-3.5-lightning:free",label:"NVIDIA Nemotron 3.5 Lightning",purpose:"快速日常问答",nvidia:true},
  nemotron_super_vl: {model:"nvidia/nemotron-3.5-super-vl:free",label:"NVIDIA Nemotron 3.5 Super VL",purpose:"多模态模型；此 MCP 接口仅接收文本",nvidia:true},
  nim_bolt: {model:"nvidia/nemotron-3.5-bolt-e4b",label:"NVIDIA Nemotron 3.5 Bolt E4B · NIM",purpose:"小型快速对话与推理",nim:true},
  nim_ultra: {model:"nvidia/nemotron-3-ultra-550b-a55b",label:"NVIDIA Nemotron 3 Ultra · NIM",purpose:"复杂推理；官方直连独立入口",nim:true},
  nim_lightning: {model:"nvidia/nemotron-3.5-lightning-30b-a3b",label:"NVIDIA Nemotron 3.5 Lightning · NIM",purpose:"高吞吐日常问答；官方直连独立入口",nim:true},
  nim_super_vl: {model:"nvidia/nemotron-3.5-super-vl-120b-a12b",label:"NVIDIA Nemotron 3.5 Super VL · NIM",purpose:"多模态推理；本 MCP 仅接收文本",nim:true},
  nim_nano_omni: {model:"nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",label:"NVIDIA Nemotron 3 Nano Omni · NIM",purpose:"多模态推理；本 MCP 仅接收文本",nim:true},
  glm_53: {model:"z-ai/glm-5.3:free",label:"智谱 GLM 5.3",purpose:"中文、代码与复杂分析"},
  gemma_4: {model:"Gemma-4-31B-IT",label:"Google Gemma 4 31B",purpose:"通用文本分析",amd:true},
  amd_glm_53_flash: {model:"GLM-5.3-Flash",label:"智谱 GLM 5.3 Flash",purpose:"GLM 5.3 的快速独立版本，不是完整 GLM 5.3",amd:true},
  gemma_26: {model:"gemma-4-26b-a4b-it",label:"Google Gemma 4 26B",purpose:"轻量快速文本分析",google:true},
  intellect_4: {model:"prime-intellect/intellect-4:free",label:"Prime Intellect INTELLECT-4",purpose:"基于 DeepSeek 的开源长任务推理"},
  particle_1: {model:"particle-ai/particle-1:free",label:"Particle AI Particle-1",purpose:"基于 DeepSeek V4.1 Flash 的高效编码模型"},
  flint_11: {model:"recursive/flint-v1.1:free",label:"Recursive Flint 1.1",purpose:"代码、调试与技术分析"},
  liquid_lfm3: {model:"liquid/lfm-3-1.7b:free",label:"LiquidAI LFM3",purpose:"轻量文本问答"},
  nemotron_nano_omni: {model:"nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",label:"NVIDIA Nemotron 3 Nano Omni",purpose:"多模态模型；此 MCP 仅接收文本",nvidia:true},
  glm_47_flash: {model:"@cf/zai-org/glm-4.7-flash",label:"智谱 GLM 4.7 Flash",purpose:"中文、编程与通用分析",cloudflare:true},
  qwen_38: {model:"qwen/qwen3.8-27b",label:"Qwen 3.8 27B",purpose:"通义千问；快速中文与编程分析",groq:true},
  gpt_oss_120b: {model:"openai/gpt-oss-120b",label:"GPT-OSS 120B",purpose:"开源推理模型，使用 Groq 独立免费额度，不调用 OpenAI GPT API",groq:true},
  gpt_oss_20b: {model:"openai/gpt-oss-20b",label:"GPT-OSS 20B",purpose:"轻量快速开源推理，使用 Groq 独立免费额度",groq:true}
});
const promptSchema={type:"object",properties:{prompt:{type:"string",minLength:1,maxLength:MAX_PROMPT}},required:["prompt"],additionalProperties:false};
const tools = [
  {name:"models_status",description:"检查所有模型的配置和启用状态，不访问外部 API；状态不代表实时可用。",inputSchema:{type:"object",properties:{},additionalProperties:false}},
  {name:"deepseek_ask",description:"通过 AMD Radeon Cloud Token Factory 固定调用 DeepSeek V4.1 Flash。仅限本人非生产开发、学习及评估；须经用户同意，严禁个人、机密或其他敏感信息。免费日额度耗尽即停止，不回退、不重试。",inputSchema:promptSchema},
  {name:"doubao_ask",description:"通过火山方舟 Coze-2.2-Turbo（豆包系列）分析问题，仅在所有者确认安心体验模式或预留免费额度的 40 万 Token 累计硬限额后启用；不使用联网插件、知识库或显式缓存。须经用户同意，不发送敏感信息。",inputSchema:promptSchema},
  {name:"gemini_status", description:"检查Gemini MCP 服务配置状态，不调用 Google、不消耗 Gemini API 额度。",inputSchema:{type:"object",properties:{},additionalProperties:false}},
  {name:"gemini_ask",description:"经用户同意后，将指定问题发送到 Google Gemini Flash-Lite，获取独立分析。不要发送密码、API 密钥、代理凭据或敏感个人信息。仅在免费项目确认启用后可用。",inputSchema:{type:"object",properties:{prompt:{type:"string",minLength:1,maxLength:MAX_PROMPT}},required:["prompt"],additionalProperties:false}}
  ,{name:"free_models_status",description:"读取当前 OpenRouter 零美元密钥限额、每日免费请求余额、已配置模型的实时免费目录；不调用任何生成模型，不发送问题。配额或目录不可用时不猜测。",inputSchema:{type:"object",properties:{},additionalProperties:false}}
  ,...Object.entries(extraFreeModels).map(([name,model])=>({name:name+"_ask",description:"通过 "+(model.nim?"NVIDIA NIM 官方开发免费接口":model.amd?"AMD Radeon Cloud Token Factory":model.google?"Google AI Studio":model.zai?"智谱官方 API":model.groq?"Groq 免费层":model.cloudflare?"Cloudflare Workers AI 免费层":"OpenRouter")+" 调用 "+model.label+" 的固定免费版，"+model.purpose+"。仅在用户同意后发送非敏感问题；禁止付费、联网插件、自动切换和重试。"+(model.nim?" 仅本人非生产开发、原型评估；不能公开共享服务，禁止个人或机密信息。":model.amd?" 仅本人非生产开发、学习及评估；不能共享服务，严禁个人或机密数据。":model.nvidia?" NVIDIA 免费接口可能记录请求，严禁隐私或机密数据。":""),inputSchema:promptSchema}))
];
function extraStatus(env,model) {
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
export function modelsStatus(env) {
  const gemini=configStatus(env);
  const deepseek={configured:validAMDKey(env.AMD_API_KEY),model:DEEPSEEK,provider:"AMD Radeon Cloud",enabled:env.AMD_FREE_TIER_CONFIRMED==="true",protection:"Token Factory 每日免费点数，北京时间 00:00 重置；仅个人非生产开发测试，不共享，不自动重试或回退",liveApiProbe:false,adapterRevision:4};
  const doubao={configured:typeof env.ARK_API_KEY==="string"&&env.ARK_API_KEY.trim().length>10,model:ARK_MODEL,provider:"火山方舟",quotaType:"一次性免费额度（非每日重置）",enabled:env.ARK_FREE_ONLY_CONFIRMED==="true"||env.ARK_LIMIT_400000_CONFIRMED==="true",protection:env.ARK_FREE_ONLY_CONFIRMED==="true"?"所有者确认安心体验模式":env.ARK_LIMIT_400000_CONFIRMED==="true"?"所有者确认400000 Token累计硬限额；非安心体验模式":"未确认",liveQuotaProbe:false};
  return {gemini,deepseek:{...deepseek,ready:deepseek.configured&&deepseek.enabled},doubao:{...doubao,ready:doubao.configured&&doubao.enabled},...Object.fromEntries(Object.entries(extraFreeModels).map(([name,model])=>[name,extraStatus(env,model)])),liveApiProbe:false};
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
    const r=await fetcher("https://developer.amd.com.cn/radeon/api/v1/usage?include_recent=false",{headers:{Authorization:"Bearer "+env.AMD_API_KEY.trim()},signal:AbortSignal.timeout(10000),redirect:"error"});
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
    const r=await fetcher("https://developer.amd.com.cn/radeon/api/v1/models",{headers:{Authorization:"Bearer "+env.AMD_API_KEY.trim()},signal:AbortSignal.timeout(10000),redirect:"error"});
    if(!r.ok)return {httpStatus:r.status};
    const list=(await r.json()).data;
    return {httpStatus:r.status,count:Array.isArray(list)?list.length:null,freeCount:Array.isArray(list)?list.filter(m=>m?.free===true).length:null,entries:[DEEPSEEK,...Object.values(extraFreeModels).filter(m=>m.amd).map(m=>m.model)].map(model=>amdCatalogEvidence(list,model)),quota:await amdQuotaStatus(env,fetcher)};
  }catch{return {error:"catalog_unavailable"};}
}
async function amdModel(model,request,body,env,id,fetcher) {
  if(!request.headers.get("x-solar-verified-owner")) return rpc(id,content("需要已通过验证的部署者身份",true));
  if(!validAMDKey(env.AMD_API_KEY)||env.AMD_FREE_TIER_CONFIRMED!=="true") return rpc(id,content("AMD Token Factory 密钥或个人免费开发测试条款尚未确认；未发起外部请求。",true));
  const prompt=body.params.arguments?.prompt;
  if(typeof prompt!=="string"||!prompt.trim()||prompt.length>MAX_PROMPT) return rpc(id,content("请输入 1–12000 字符的非敏感测试问题",true));
  const config=Object.values(extraFreeModels).find(m=>m.amd&&m.model===model);
  const officialReportedIds=new Set();
  try {
    // New AMD routes check current exact model catalog + daily points hard cap.
    // Catalog free=false is observed even for existing zero-dollar AMD routes;
    // official Token Factory terms and /usage docs distinguish points from money.
    if(config?.amdEffort){
      const catalog=await fetcher("https://developer.amd.com.cn/radeon/api/v1/models",{headers:{Authorization:"Bearer "+env.AMD_API_KEY.trim()},signal:AbortSignal.timeout(10000),redirect:"error"});
      if(!catalog.ok)return rpc(id,content("无法核实 AMD 免费模型目录（HTTP "+catalog.status+"）；未调用模型。",true));
      const list=(await catalog.json()).data;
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
      const requiredPts=(promptPts??0)*new TextEncoder().encode(prompt).length+(completionPts??0)*(config.amdMax??1024);
      if(!quota.verified||quota.remainingPoints<=0||quota.remainingPoints<requiredPts)return rpc(id,content("AMD 每日免费点数未知或不足；未发起推理。",true));
    }
    const res=await fetcher(AMD_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.AMD_API_KEY.trim()},
      body:JSON.stringify({model,messages:[{role:"user",content:prompt}],max_tokens:config?.amdMax??(model==="GLM-5.3-Flash"?2048:1024),...(config?.amdEffort?{reasoning_effort:config.amdEffort}:model===DEEPSEEK?{reasoning_effort:"none"}:model==="GLM-5.3-Flash"?{reasoning_effort:"low"}:{}),stream:false}),signal:AbortSignal.timeout(45000),redirect:"error"});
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
    if(typeof answer!=="string"||!answer.trim()){
      const finish=["stop","length","tool_calls","content_filter"].includes(data.choices?.[0]?.finish_reason)?data.choices[0].finish_reason:"未知";
      return rpc(id,content("AMD 返回指定模型但文本为空；结束原因："+finish+"；未重试。",true));
    }
    return rpc(id,content({provider:"AMD Radeon Cloud",model,reportedModel:reported,answer,usage:{inputTokens:data.usage?.prompt_tokens??null,outputTokens:data.usage?.completion_tokens??null,costUSD:0}}));
  }catch{return rpc(id,content("AMD 连接失败或超时；未自动重试或切换。",true));}
}
async function otherModel(name,request,body,env,id,fetcher) {
  if(!request.headers.get("x-solar-verified-owner")) return rpc(id,content("需要已通过验证的部署者身份",true));
  const status=modelsStatus(env).doubao;
  if(!status.ready) return rpc(id,content("模型尚未完成密钥与免费额度确认；未发起外部请求。",true));
  const prompt=body.params.arguments?.prompt;
  if(typeof prompt!=="string"||!prompt.trim()||prompt.length>MAX_PROMPT) return rpc(id,content("请输入 1–12000 字符的问题",true));
  try {
    const url="https://ark.cn-beijing.volces.com/api/v3/responses";
    const key=env.ARK_API_KEY;
    const payload={model:ARK_MODEL,input:[{role:"user",content:[{type:"input_text",text:prompt}]}],max_output_tokens:1024,stream:false,store:false,caching:{type:"disabled"},tools:[]};
    const res=await fetcher(url,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+key.trim()},body:JSON.stringify(payload),signal:AbortSignal.timeout(30000)});
    if(!res.ok) return rpc(id,content("模型接口返回 HTTP "+res.status+"；可能是权限、额度或模型不可用。未自动重试或切换模型。",true));
    const data=await res.json(),answer=data.output?.filter(item=>item.type==="message"&&item.role==="assistant").flatMap(item=>item.content??[]).filter(part=>part.type==="output_text"&&typeof part.text==="string").map(part=>part.text).join("\n");
    if(typeof answer!=="string"||!answer.trim()) return rpc(id,content("模型未返回可用文本",true));
    return rpc(id,content({provider:status.provider,model:status.model,answer,usage:{inputTokens:data.usage?.input_tokens??null,outputTokens:data.usage?.output_tokens??null}}));
  } catch {return rpc(id,content("连接失败或超时；未自动重试。",true));}
}
// Strict default-deny preflight: only literal :free models with zero published prices.
function isZeroPrice(pricing) {
  const zero=v=>(typeof v==="string"&&v.trim()!==""||typeof v==="number")&&Number.isFinite(Number(v))&&Number(v)===0;
  if(!pricing||!zero(pricing.prompt)||!zero(pricing.completion)) return false;
  return Object.entries(pricing).every(([key,value])=>key==="overrides"?(value==null||Array.isArray(value)&&value.length===0):value==null||zero(value));
}
async function extraModel(name,request,body,env,id,fetcher) {
  if(!request.headers.get("x-solar-verified-owner")) return rpc(id,content("需要已通过验证的部署者身份",true));
  const model=extraFreeModels[name];
  const ready=model&&extraStatus(env,model).ready;
  if(model?.amd)return amdModel(model.model,request,body,env,id,fetcher);
  if(!model||!ready) return rpc(id,content("模型未完成免费额度或条款确认；未请求外部 API。",true));
  const prompt=body.params.arguments?.prompt;
  if(typeof prompt!=="string"||!prompt.trim()||prompt.length>MAX_PROMPT) return rpc(id,content("请输入 1–12000 字符的问题",true));
  try {
    if(model.nim) {
      const payload={model:model.model,messages:[{role:"user",content:prompt}],max_tokens:2048,stream:false,...(name==="nim_nano_omni"?{reasoning_budget:1024}:{chat_template_kwargs:{enable_thinking:false}})};
      const res=await fetcher(NVIDIA_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.NVIDIA_API_KEY.trim()},body:JSON.stringify(payload),signal:AbortSignal.timeout(45000),redirect:"error"});
      if(!res.ok)return rpc(id,content("NVIDIA NIM HTTP "+res.status+"；免费额度、权限或模型不可用；未重试或转付费。",true));
      const data=await res.json(),answer=data.choices?.[0]?.message?.content;
      if(data.error||data.model!==model.model||typeof answer!=="string"||!answer.trim())return rpc(id,content("NVIDIA NIM 未返回指定模型的有效文本；未重试。",true));
      return rpc(id,content({provider:"NVIDIA NIM",model:model.model,answer,usage:{inputTokens:data.usage?.prompt_tokens??null,outputTokens:data.usage?.completion_tokens??null}}));
    }
    if(model.cloudflare) {
      const url="https://api.cloudflare.com/client/v4/accounts/"+env.CLOUDFLARE_ACCOUNT_ID.trim()+"/ai/run/"+model.model;
      const payload={messages:[{role:"user",content:prompt}],stream:false,max_tokens:1024};
      const res=await fetcher(url,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.CLOUDFLARE_API_TOKEN.trim()},body:JSON.stringify(payload),signal:AbortSignal.timeout(45000),redirect:"error"});
      if(!res.ok)return rpc(id,content("Cloudflare Workers AI HTTP "+res.status+"；免费额度、权限或模型不可用；未重试或转付费。",true));
      const data=await res.json(),result=data?.result;
      if(data?.success!==true||!result)return rpc(id,content("Cloudflare 未返回成功结果；未重试。",true));
      const answer=result.choices?.[0]?.message?.content??result.response;
      if(typeof answer!=="string"||!answer.trim())return rpc(id,content("Cloudflare 未返回可用文本；未重试。",true));
      return rpc(id,content({provider:"Cloudflare Workers AI",model:model.model,answer,usage:{inputTokens:result.usage?.prompt_tokens??null,outputTokens:result.usage?.completion_tokens??null}}));
    }
    if(model.zai||model.groq) {
      const url=model.zai?"https://api.z.ai/api/paas/v4/chat/completions":"https://api.groq.com/openai/v1/chat/completions";
      const key=model.zai?env.ZAI_API_KEY:env.GROQ_API_KEY;
      const payload={model:model.model,messages:[{role:"user",content:prompt}],stream:false,...(model.groq?{max_completion_tokens:1024}:{max_tokens:1024})};
      const res=await fetcher(url,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+key.trim()},body:JSON.stringify(payload),signal:AbortSignal.timeout(45000)});
      if(!res.ok) return rpc(id,content((model.zai?"Z.ai":"Groq")+" 免费 API HTTP "+res.status+"；未自动重试或切换。",true));
      const data=await res.json(),answer=data.choices?.[0]?.message?.content;
      if(typeof answer!=="string"||!answer.trim())return rpc(id,content("官方免费模型未返回可用文本；未重试。",true));
      return rpc(id,content({provider:model.zai?"Z.ai 官方免费模型":"Groq 免费层",model:model.model,answer,usage:{inputTokens:data.usage?.prompt_tokens??null,outputTokens:data.usage?.completion_tokens??null}}));
    }
    if(model.google) {
      const res=await fetcher("https://generativelanguage.googleapis.com/v1beta/models/"+model.model+":generateContent",{
        method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":env.GEMINI_API_KEY.trim()},
        body:JSON.stringify({contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:model.thinking?2048:1024,thinkingConfig:{thinkingLevel:model.thinking??"MINIMAL"}}}),
        signal:AbortSignal.timeout(45000),redirect:"error"
      });
      if(!res.ok) return rpc(id,content("Google 免费 API HTTP "+res.status+"；未重试或切换。",true));
      const data=await res.json(),answer=data.candidates?.[0]?.content?.parts?.filter(p=>!p.thought&&typeof p.text==="string").map(p=>p.text).join("\n");
      if(!answer) return rpc(id,content("Google 未返回文本；未重试。",true));
      return rpc(id,content({provider:"Google AI Studio 免费项目",model:model.model,answer,usage:{inputTokens:data.usageMetadata?.promptTokenCount??null,outputTokens:data.usageMetadata?.candidatesTokenCount??null}}));
    }
    const auth={Authorization:"Bearer "+env.OPENROUTER_API_KEY.trim()};
    const keyRes=await fetcher("https://openrouter.ai/api/v1/key",{headers:auth,signal:AbortSignal.timeout(10000)});
    if(!keyRes.ok) return rpc(id,content("无法核实零美元密钥（HTTP "+keyRes.status+"）；未调用模型。",true));
    const key=(await keyRes.json()).data;
    if(!key||key.limit!==0||key.limit_remaining!==0) return rpc(id,content("密钥不是已确认的零美元限额；未调用模型。",true));
    if(Number.isInteger(key.free_model_daily_requests?.remaining)&&key.free_model_daily_requests.remaining<=0) return rpc(id,content("OpenRouter 今日免费请求已用尽（UTC 00:00 重置）；未调用模型。",true));
    const catalogRes=await fetcher("https://openrouter.ai/api/v1/models",{signal:AbortSignal.timeout(10000)});
    if(!catalogRes.ok) return rpc(id,content("无法核实免费模型目录（HTTP "+catalogRes.status+"）；未调用模型。",true));
    const catalog=(await catalogRes.json()).data;
    if(!model.model.endsWith(":free")||!Array.isArray(catalog)||!catalog.some(m=>m.id===model.model&&isZeroPrice(m.pricing))) return rpc(id,content("指定模型已下架、不可用或不再确认免费；已停止。",true));
    const endpointsRes=await fetcher("https://openrouter.ai/api/v1/models/"+model.model+"/endpoints",{signal:AbortSignal.timeout(10000)});
    if(!endpointsRes.ok) return rpc(id,content("无法核实免费端点（HTTP "+endpointsRes.status+"）；未调用模型。",true));
    const endpoints=(await endpointsRes.json()).data?.endpoints;
    if(!Array.isArray(endpoints)||!endpoints.some(e=>isZeroPrice(e.pricing)&&!(typeof e.status==="number"&&e.status<0&&e.uptime_last_30m===0))) return rpc(id,content("当前没有健康且可核实零费用的供应端点；未调用模型。",true));
    const res=await fetcher("https://openrouter.ai/api/v1/chat/completions",{
      method:"POST",headers:{"Content-Type":"application/json",...auth},
      body:JSON.stringify({model:model.model,messages:[{role:"user",content:prompt}],max_tokens:1536,stream:false,provider:{allow_fallbacks:false,max_price:{prompt:0,completion:0,request:0,image:0}}}),
      signal:AbortSignal.timeout(45000)
    });
    if(!res.ok) {
      const details=await res.json().catch(()=>null),meta=details?.error?.metadata;
      const limitSource=typeof meta?.limit_source==="string"&&meta.limit_source.startsWith("openrouter_")?"OpenRouter 平台限额":typeof meta?.provider_code==="number"||typeof meta?.provider_code==="string"?"上游提供商限流或拒绝":res.status===404?"无符合当前免费路由条件的端点":res.status===429?"平台或上游临时限流":"服务请求失败";
      const retry=res.headers.get("retry-after"),delay=retry&&/^\d+$/.test(retry)?("；可在 "+retry+" 秒后手动再试"):"";
      return rpc(id,content("免费模型 HTTP "+res.status+"："+limitSource+delay+"；未自动重试或切换模型。",true));
    }
    const data=await res.json();
    if(data.error) return rpc(id,content("免费模型返回错误；未自动重试或切换模型。",true));
    const answer=data.choices?.[0]?.message?.content;
    if(typeof answer!=="string"||!answer.trim()) return rpc(id,content("模型未返回可用文本；未重试。",true));
    return rpc(id,content({provider:"OpenRouter 免费模型",model:model.model,answer,usage:{inputTokens:data.usage?.prompt_tokens??null,outputTokens:data.usage?.completion_tokens??null,costUSD:data.usage?.cost??null}}));
  } catch {return rpc(id,content("免费验证或模型连接失败；未自动重试。",true));}
}
async function freeModelsStatus(request,env,id,fetcher) {
  if(!request.headers.get("x-solar-verified-owner")) return rpc(id,content("需要已通过验证的部署者身份",true));
  if(!env.OPENROUTER_API_KEY||env.OPENROUTER_EXPANDED_FREE_CONFIRMED!=="true") return rpc(id,content("尚未启用免费模型",true));
  try {
    const keyResponse=await fetcher("https://openrouter.ai/api/v1/key",{headers:{Authorization:"Bearer "+env.OPENROUTER_API_KEY.trim()},signal:AbortSignal.timeout(10000)});
    if(!keyResponse.ok) return rpc(id,content("无法查询 OpenRouter 限额（HTTP "+keyResponse.status+"）",true));
    const k=(await keyResponse.json()).data;
    const catalogResponse=await fetcher("https://openrouter.ai/api/v1/models",{signal:AbortSignal.timeout(10000)});
    if(!catalogResponse.ok) return rpc(id,content("无法读取免费目录（HTTP "+catalogResponse.status+"）",true));
    const catalog=(await catalogResponse.json()).data;
    const requested=Object.values(extraFreeModels).filter(m=>!m.nim&&!m.amd&&!m.google&&!m.zai&&!m.groq&&!m.cloudflare);
    const listed=requested.map(m=>({model:m.model,listedFree:Array.isArray(catalog)&&catalog.some(item=>item.id===m.model&&isZeroPrice(item.pricing))}));
    return rpc(id,content({zeroDollarLimit:k?.limit===0&&k?.limit_remaining===0,usageUSD:typeof k?.usage==="number"?k.usage:null,dailyFreeRequests:k?.free_model_daily_requests?{used:k.free_model_daily_requests.used??null,limit:k.free_model_daily_requests.limit??null,remaining:k.free_model_daily_requests.remaining??null}:null,listed,amdCatalog:await amdCatalogStatus(env,fetcher),nvidiaDirect:Object.values(extraFreeModels).filter(m=>m.nim).map(m=>extraStatus(env,m)),amdDirect:modelsStatus(env).deepseek,amdModels:[modelsStatus(env).deepseek,...Object.values(extraFreeModels).filter(m=>m.amd).map(m=>extraStatus(env,m))],googleDirect:Object.values(extraFreeModels).filter(m=>m.google).map(m=>m.model),otherDirect:Object.values(extraFreeModels).filter(m=>m.zai||m.groq||m.cloudflare).map(m=>({model:m.model,provider:m.cloudflare?"Cloudflare Workers AI":m.zai?"Z.ai":"Groq"})),notice:"目录仅代表价格与挂牌状态，不代表实际推理可用；不会自动调用、重试或付费。"}));
  } catch{return rpc(id,content("免费目录或限额查询失败；未调用模型。",true));}
}
const content=(v,isError=false)=>({content:[{type:"text",text:typeof v==="string"?v:JSON.stringify(v)}],...(isError?{isError:true}:{})});
const rpc=(id,result)=>Response.json({jsonrpc:"2.0",id,result},{headers:{"Cache-Control":"no-store"}});
const error=(id,code,message)=>Response.json({jsonrpc:"2.0",id,error:{code,message}},{headers:{"Cache-Control":"no-store"}});
export async function mcp(request,env,fetcher=fetch) {
  if(request.method!=="POST") return new Response("MCP endpoint: POST only",{status:405,headers:{Allow:"POST"}});
  let body;
  try {
    const raw=await request.text(); if(raw.length>60000) return error(null,-32600,"Request too large");
    body=JSON.parse(raw);
  } catch {return error(null,-32700,"Invalid JSON");}
  if(!body||body.jsonrpc!=="2.0"||typeof body.method!=="string") return error(body?.id??null,-32600,"Invalid request");
  const id=body.id??null;
  if(body.method==="server/discover") return rpc(id,{supportedVersions:["2026-07-28"],capabilities:{tools:{}}});
  if(body.method==="initialize") return rpc(id,{protocolVersion:["2024-11-05","2025-03-26","2025-06-18","2025-11-25"].includes(body.params?.protocolVersion)?body.params.protocolVersion:"2025-11-25",capabilities:{tools:{}},serverInfo:{name:"Solar MCP",version:"2.1.0"}});
  if(body.method==="notifications/initialized") return new Response(null,{status:202});
  if(body.method==="ping") return rpc(id,{});
  if(body.method==="tools/list") return rpc(id,{tools});
  if(body.method!=="tools/call") return error(id,-32601,"Method not found");
  if(body.params?.name==="free_models_status") return freeModelsStatus(request,env,id,fetcher);
  if(body.params?.name==="models_status") return rpc(id,content(modelsStatus(env)));
  if(body.params?.name==="deepseek_ask") return amdModel(DEEPSEEK,request,body,env,id,fetcher);
  if(body.params?.name==="doubao_ask") return otherModel(body.params.name,request,body,env,id,fetcher);
  const extraName=typeof body.params?.name==="string"&&body.params.name.endsWith("_ask")?body.params.name.slice(0,-4):"";
  if(Object.hasOwn(extraFreeModels,extraName)) return extraModel(extraName,request,body,env,id,fetcher);
  if(body.params?.name==="gemini_status") return rpc(id,content(configStatus(env)));
  if(body.params?.name!=="gemini_ask") return rpc(id,content("未知工具",true));
  // The transport authenticates access and injects a trusted owner identity.
  if(!request.headers.get("x-solar-verified-owner")) return rpc(id,content("需要已通过验证的部署者身份",true));
  if(!configStatus(env).ready) return rpc(id,content("Gemini 尚未启用：请安全配置 GEMINI_API_KEY，并确认项目未绑定计费后启用 GEMINI_FREE_TIER_CONFIRMED。未发起 Google 请求。",true));
  const prompt=body.params.arguments?.prompt;
  if(typeof prompt!=="string"||!prompt.trim()||prompt.length>MAX_PROMPT) return rpc(id,content("请输入 1–12000 字符的问题",true));
  try {
    const res=await fetcher("https://generativelanguage.googleapis.com/v1beta/models/"+MODEL+":generateContent",{
      method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":env.GEMINI_API_KEY.trim()},
      body:JSON.stringify({contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:1024,thinkingConfig:{thinkingLevel:"MINIMAL"}}}),
      signal:AbortSignal.timeout(30000)
    });
    if(!res.ok) {
      const msgs={400:"请求无效",401:"密钥无效",403:"API 权限或免费额度不可用",404:"模型不可用",429:"额度或频率限制"};
      return rpc(id,content("Gemini API "+res.status+"："+(msgs[res.status]??"请求失败")+"。未重试或切换模型。",true));
    }
    const data=await res.json();
    const answer=data.candidates?.[0]?.content?.parts?.filter(p=>!p.thought&&typeof p.text==="string").map(p=>p.text).join("\n");
    if(!answer) return rpc(id,content("Gemini 未返回可用文本",true));
    return rpc(id,content({model:MODEL,answer,usage:{inputTokens:data.usageMetadata?.promptTokenCount??null,outputTokens:data.usageMetadata?.candidatesTokenCount??null}}));
  } catch {return rpc(id,content("Gemini 连接失败或超时；未自动重试。",true));}
}

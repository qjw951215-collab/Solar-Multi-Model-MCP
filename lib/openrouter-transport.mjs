// OpenRouter's official free-model preflight and one guarded inference.
// https://openrouter.ai/docs/guides/routing/model-variants/free
// https://openrouter.ai/docs/api_reference/models
// https://openrouter.ai/docs/cookbook/administration/usage-accounting
const BASE="https://openrouter.ai/api/v1";
const tokenCount=n=>Number.isSafeInteger(n)&&n>=0?n:null;
const zero=v=>(typeof v==="string"&&v.trim()!==""||typeof v==="number")&&Number.isFinite(Number(v))&&Number(v)===0;
export function isZeroPrice(pricing) {
 if(!pricing||!zero(pricing.prompt)||!zero(pricing.completion))return false;
 return Object.entries(pricing).every(([key,value])=>key==="overrides"?(value==null||Array.isArray(value)&&value.length===0):value==null||zero(value));
}
// Accept only the routable ID or the canonical checkpoint reference from the
// exact zero-priced catalog entry already checked for this request. Never
// infer an alias by deleting ":free", comparing suffixes, or accepting families.
function canonicalFor(entry){
 const alias=entry?.canonical_slug;
 return typeof alias==="string"&&alias.length<=200&&/^[a-z0-9][a-z0-9_.-]*\/[a-z0-9][a-z0-9_.-]*(?::free)?$/i.test(alias)?alias:null;
}
export function openRouterFreeResult(data,requested,entry){
 if(!data||typeof data!=="object"||data.error)return {error:"免费模型返回错误；未自动重试或切换模型。"};
 if(!requested.endsWith(":free")||entry?.id!==requested||!isZeroPrice(entry.pricing))return {error:"免费模型未通过固定零价目录验证；未重试。"};
 const exact=data.model===requested,alias=!exact&&data.model===canonicalFor(entry)&&typeof data.model==="string";
 if(!exact&&!alias)return {error:"免费模型返回型号与指定免费目录不符；未重试。"};
 const cost=data.usage?.cost;
 // Cost is normally reported, but the official SDK example marks it
 // optional. A missing receipt is NOT a zero cost. For the exact :free
 // identity only, accept it after all preflights and report unknown cost;
 // a different canonical alias requires an explicit 0. A nonzero/malformed
 // charge or BYOK (which may bill outside OpenRouter) always fails closed.
 if(data.usage?.is_byok===true||cost!=null&&!zero(cost)||alias&&!zero(cost))
  return {error:"免费模型未返回可接受的零费用证明；未自动重试或切换模型。"};
 const choice=data.choices?.[0],msg=choice?.message,answer=msg?.content;
 if(!Array.isArray(data.choices)||data.choices.length!==1||!choice||choice.index!=null&&choice.index!==0||
    msg?.tool_calls||msg?.function_call||choice.finish_reason!=null&&!["stop","length"].includes(choice.finish_reason)||
    typeof answer!=="string"||!answer.trim())
  return {error:"模型未返回可用文本；未重试。"};
 return {answer,usage:{inputTokens:tokenCount(data.usage?.prompt_tokens),outputTokens:tokenCount(data.usage?.completion_tokens),costUSD:cost==null?null:0}};
}
export async function openRouterFreeChat({model,key,prompt,maxTokens,fetcher}){
 const auth={Authorization:"Bearer "+key.trim()};
 const keyRes=await fetcher(BASE+"/key",{headers:auth,signal:AbortSignal.timeout(10000),redirect:"manual"});
 if(!keyRes.ok)return {error:"无法核实零美元密钥（HTTP "+keyRes.status+"）；未调用模型。"};
 const info=(await keyRes.json()).data;
 if(!info||info.limit!==0||info.limit_remaining!==0)return {error:"密钥不是已确认的零美元限额；未调用模型。"};
 if(Number.isInteger(info.free_model_daily_requests?.remaining)&&info.free_model_daily_requests.remaining<=0)return {error:"OpenRouter 今日免费请求已用尽（UTC 00:00 重置）；未调用模型。"};
 const catalogRes=await fetcher(BASE+"/models",{signal:AbortSignal.timeout(10000),redirect:"manual"});
 if(!catalogRes.ok)return {error:"无法核实免费模型目录（HTTP "+catalogRes.status+"）；未调用模型。"};
 const catalog=(await catalogRes.json()).data;
 const entry=Array.isArray(catalog)?catalog.find(m=>m?.id===model&&isZeroPrice(m.pricing)):undefined;
 if(!model.endsWith(":free")||!entry)return {error:"指定模型已下架、不可用或不再确认免费；已停止。"};
 const endpointsRes=await fetcher(BASE+"/models/"+model+"/endpoints",{signal:AbortSignal.timeout(10000),redirect:"manual"});
 if(!endpointsRes.ok)return {error:"无法核实免费端点（HTTP "+endpointsRes.status+"）；未调用模型。"};
 const endpoints=(await endpointsRes.json()).data?.endpoints;
 if(!Array.isArray(endpoints)||!endpoints.some(e=>isZeroPrice(e?.pricing)&&!(typeof e.status==="number"&&e.status<0&&e.uptime_last_30m===0)))return {error:"当前没有健康且可核实零费用的供应端点；未调用模型。"};
 const res=await fetcher(BASE+"/chat/completions",{
  method:"POST",headers:{"Content-Type":"application/json",...auth},
  body:JSON.stringify({model,messages:[{role:"user",content:prompt}],...(Number.isSafeInteger(maxTokens)?{max_tokens:maxTokens}:{}),stream:false,provider:{allow_fallbacks:false,max_price:{prompt:0,completion:0,request:0,image:0}}}),
  redirect:"manual"
 });
 if(!res.ok){
  const details=await res.json().catch(()=>null),meta=details?.error?.metadata;
  const limitSource=typeof meta?.limit_source==="string"&&meta.limit_source.startsWith("openrouter_")?"OpenRouter 平台限额":typeof meta?.provider_code==="number"||typeof meta?.provider_code==="string"?"上游提供商限流或拒绝":res.status===404?"无符合当前免费路由条件的端点":res.status===429?"平台或上游临时限流":"服务请求失败";
  const retry=res.headers.get("retry-after"),delay=retry&&/^\d+$/.test(retry)?("；可在 "+retry+" 秒后手动再试"):"";
  return {error:"免费模型 HTTP "+res.status+"："+limitSource+delay+"；未自动重试或切换模型。"};
 }
 return openRouterFreeResult(await res.json(),model,entry);
}

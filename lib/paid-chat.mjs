// Fixed labels only. Never persist response bodies, reasoning, or vendor errors.
export const failures=Object.freeze({
 INVALID_JSON:'响应格式异常', API_ERROR:'接口返回业务错误', WRONG_MODEL:'返回型号不匹配',
 MISSING_MODEL:'响应缺少型号', EMPTY_ANSWER:'未返回正文', REASONING_ONLY:'仅返回推理内容',
 OUTPUT_LIMIT:'输出已截断且无正文', OUTPUT_TRUNCATED:'输出已截断（有部分正文）', FILTERED:'内容被过滤', NETWORK:'网络连接异常', TIMEOUT:'请求超时',
 STREAM_INCOMPLETE:'流式响应未完整结束', STREAM_SIZE_LIMIT:'流式响应超出安全大小', STREAM_UNSUPPORTED:'流式响应包含不受支持的内容或结束状态'
});
export function failed(provider,code){
 return {error:provider+' '+failures[code]+' SOLAR_DIAGNOSTIC='+code};
}
const tokenCount=v=>Number.isSafeInteger(v)&&v>=0?v:null;
export function chatUsage(u={},costUSD){
 return {inputTokens:tokenCount(u?.prompt_tokens),outputTokens:tokenCount(u?.completion_tokens),...(tokenCount(u?.total_tokens)!==null?{totalTokens:tokenCount(u.total_tokens)}:{}),...(costUSD!==undefined?{costUSD}:{})};
}
// For a verified identity and a single non-stream response, honor documented
// final statuses. Omitted status remains compatible with older transports;
// explicitly incomplete or filtered responses cannot masquerade as complete.
export function completedText(provider,{answer,finish,usage={},reasoning=false,filtered=false,unsupported=false}){
 const meta={usage,...(finish==="length"?{truncated:true}:{})};
 if(filtered||finish==="content_filter")return {...failed(provider,"FILTERED"),usage};
 if(unsupported||finish!=null&&!["stop","length"].includes(finish))return {...failed(provider,"STREAM_INCOMPLETE"),usage};
 if(typeof answer==="string"&&answer.trim())return {answer,...meta};
 return {...failed(provider,finish==="length"?"OUTPUT_LIMIT":reasoning?"REASONING_ONLY":"EMPTY_ANSWER"),...meta};
}
export function compatibleChoice(data,provider,matches,{allowMissingModel=false,costUSD}={}){
 if(!data||typeof data!=="object"||Array.isArray(data)||data.error)return failed(provider,"API_ERROR");
 if(data.model==null&&!allowMissingModel)return failed(provider,"MISSING_MODEL");
 if(data.model!=null&&(typeof data.model!=="string"||!matches(data.model)))return failed(provider,"WRONG_MODEL");
 const choice=data.choices?.[0],msg=choice?.message;
 if(!Array.isArray(data.choices)||data.choices.length!==1||!choice||choice.index!=null&&choice.index!==0||!msg||msg.role!=null&&msg.role!=="assistant")return failed(provider,"STREAM_UNSUPPORTED");
 const answer=Array.isArray(msg.content)?msg.content.filter(p=>p?.type==="text"&&typeof p.text==="string").map(p=>p.text).join(""):msg.content;
 return completedText(provider,{answer,finish:choice.finish_reason,usage:chatUsage(data.usage,costUSD),reasoning:!!(msg.reasoning_content||msg.reasoning),filtered:!!msg.refusal,unsupported:!!(msg.tool_calls||msg.function_call)});
}
// Trusted in-process accounting only. No client-supplied headers/JSON and no
// prompts or answer text are attached to this map.
const completedResponses=new WeakMap();
export function recordCompletionMetadata(response,metadata){completedResponses.set(response,metadata);return response}
export function reportedCompletionMetadata(response){return completedResponses.get(response)}
export async function readAnswer(res,provider,matches,completionMetadata=false,native=false){
 let data;
 try{
  if(native){
   const reader=res.body?.getReader();if(!reader)return failed(provider,'INVALID_JSON');
   let bytes=0,raw='';const decoder=new TextDecoder();
   try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>16*1024*1024)return failed(provider,'STREAM_SIZE_LIMIT');raw+=decoder.decode(value,{stream:true})}
   data=JSON.parse(raw+decoder.decode())}finally{try{void reader.cancel().catch(()=>{})}catch{}reader.releaseLock()}
  }else data=await res.json();
 }catch(e){
  if(e instanceof SyntaxError)return failed(provider,'INVALID_JSON');
  throw e;
 }
 if(data?.error)return failed(provider,'API_ERROR');
 if(!data?.model)return failed(provider,'MISSING_MODEL');
 if(!matches(data.model))return failed(provider,'WRONG_MODEL');
 const choice=data.choices?.[0],msg=choice?.message,parts=msg?.content;
 if(choice?.finish_reason==='content_filter'||msg?.refusal)return {...failed(provider,'FILTERED'),...(completionMetadata?{usage:data.usage??{}}:{})};
 if(!Array.isArray(data.choices)||data.choices.length!==1||choice?.index!=null&&choice.index!==0||msg?.role!=null&&msg.role!=="assistant"||msg?.tool_calls||msg?.function_call||choice?.finish_reason!=null&&!["length","stop"].includes(choice.finish_reason))return {...failed(provider,"STREAM_UNSUPPORTED"),...(completionMetadata?{usage:data.usage??{}}:{})};
 const answer=Array.isArray(parts)?parts.filter(p=>p?.type==='text'&&typeof p.text==='string').map(p=>p.text).join(''):parts;
 const length=choice?.finish_reason==='length';
 const meta=completionMetadata?{usage:data.usage??{},...(length?{truncated:true}:{})}:{};
 if(typeof answer==='string'&&answer.trim())return {answer,usage:data.usage??{},...(completionMetadata&&length?{truncated:true}:{})};
 if(length)return {...failed(provider,'OUTPUT_LIMIT'),...meta};
 return {...failed(provider,msg?.reasoning_content||msg?.reasoning?'REASONING_ONLY':'EMPTY_ANSWER'),...meta};
}
export function requestFailure(provider,e){
 return failed(provider,['AbortError','TimeoutError'].includes(e?.name)?'TIMEOUT':'NETWORK');
}
// Definitive HTTP rejections only. A timeout, 5xx, content policy refusal,
 // malformed or empty success may already have incurred a charge.
export const canFailover = status => [401,402,404,429].includes(status);
// Replay only an explicit limit refusal. Unknown completion or billing never triggers a replay.
export async function recoverLimited(first,again,alternate,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 if(first.httpStatus!==429)return first;
 if(alternate)return alternate();
 const hint=first.retryAfter;
 if(hint!=null&&!/^[01]$/.test(hint))return first;
 await sleep(1000);
 return again();
}

// Error metadata only: a provider can send HTTP refusal headers and then
// stall its error body. Do not hold a user task indefinitely parsing an error.
// This deadline and byte bound apply ONLY to error metadata, never inference.
export async function readMetadataJson(res,{maxBytes=64*1024,timeoutMs=2500}={}){
 const reader=res.body?.getReader();if(!reader)return null;
 let timer,bytes=0,body='';const decoder=new TextDecoder();
 try{
  const deadline=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),timeoutMs)});
  for(;;){
   const chunk=await Promise.race([reader.read(),deadline]);if(!chunk)return null;
   if(chunk.done)break;bytes+=chunk.value.byteLength;if(bytes>maxBytes)return null;
   body+=decoder.decode(chunk.value,{stream:true});
  }
  return JSON.parse(body+decoder.decode());
 }catch{return null}finally{clearTimeout(timer);try{void reader.cancel().catch(()=>{})}catch{}try{reader.releaseLock()}catch{}}
}
// Only a fixed reason is surfaced. Never log or forward raw vendor messages or headers.
export async function httpFailure(provider,res){
 let reason='',refusalCode;
 if(res.status===403){
  let message='';
  try{
   const body=await readMetadataJson(res);
   message=[body?.error?.code,body?.error?.type,body?.error?.message,body?.message]
    .filter(x=>typeof x==='string').join(' ').slice(0,4096);
  }catch{}
  const rules=[
   [/region|country|地区|地域|国家/i,'地区限制','PROVIDER_REGION_RESTRICTED'],
   [/insufficient[_ ](?:user[_ ]quota|balance|quota)|余额不足|额度不足|quota.exceeded/i,'余额或额度不足','PROVIDER_QUOTA_REFUSAL'],
   [/ip[_ ]?(?:address|not|denied|allow|whitelist)|IP.{0,5}(限制|白名单)/i,'IP 限制','PROVIDER_IP_RESTRICTED'],
   [/model[_ ]?(?:not[_ ]?(?:allowed|permitted|authorized)|access|permission|restricted)|access.{0,32}model|模型.{0,15}(权限|无权|限制|禁止|不允许|白名单)|无权.{0,16}模型|令牌.{0,20}模型|模型范围/i,'密钥模型权限受限','PROVIDER_MODEL_RESTRICTED'],
   [/group|分组/i,'分组权限受限','PROVIDER_GROUP_RESTRICTED'],
   [/verification|认证|实名/i,'账户验证要求','PROVIDER_ACCOUNT_VERIFICATION']
  ];
  const hit=rules.find(([pattern])=>pattern.test(message));
  reason='（'+(hit?.[1]??'访问被拒，原因未确认')+'）';refusalCode=hit?.[2];
 }
 return {error:provider+' HTTP '+res.status+reason,httpStatus:res.status,retryAfter:res.headers?.get?.('retry-after'),...(refusalCode?{refusalCode}:{})};
}

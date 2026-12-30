// SiliconFlow's CN Chat Completions API supports SSE for text generation.
// https://docs.siliconflow.cn/docs/api/chat-completions-post
// One upstream request; no local wall-clock deadline, retry or model switching.
// Network, upstream and host/client connection limits still apply.
import {failed,requestFailure} from "./paid-chat.mjs";
import {optionalTokens} from "./output-policy.mjs";
const PROVIDER="SiliconFlow";
const fail=code=>failed(PROVIDER,code);
const MAX_STREAM_BYTES=2*1024*1024,MAX_ANSWER=128000;
const reasoningModels=new Set(["moonshotai/Kimi-K2.7-Code","Pro/moonshotai/Kimi-K2.6","Qwen/Qwen3.8-27B","Qwen/Qwen3-8B","zai-org/GLM-5.3","zai-org/GLM-5.3-Flash","deepseek-ai/DeepSeek-V4.1-Flash","deepseek-ai/DeepSeek-V4-Pro"]);
// Official catalog and API documentation advertise these exact image-capable
// models. This is documentation evidence, not account/channel verification.
// https://cloud.siliconflow.cn/open/models?types=chat
// https://docs.siliconflow.cn/docs/api/chat-completions-post (Kimi K2.7 image example)
// https://docs.siliconflow.cn/docs/usercases/use-siliconcloud-in-openmanus (Pro K2.6 vision)
// https://docs.siliconflow.cn/docs/userguide/capabilities/vision (inline base64)
// Never add these documentation-only capabilities to automatic media routing.
const documentedImageModels=new Set([
 "moonshotai/Kimi-K2.7-Code","Pro/moonshotai/Kimi-K2.6",
 "Qwen/Qwen3.8-27B","zai-org/GLM-5.3-Flash",
 "deepseek-ai/DeepSeek-V4.1-Flash","tencent/Hy4.1-flash"
]);
const imageTypes=Object.freeze(["image"]),noTypes=Object.freeze([]);
export function sfDocumentedMediaTypes(model){
 return documentedImageModels.has(model)?imageTypes:noTypes;
}
// Caller must enforce explicit model/provider selection, media consent, and
// the shared request parser's data length, format and dimension validation.
// Do not accept network URLs or a caller-supplied data URL; construct the
// upstream-only data URI from the validated internal bytes here, once.
export function sfMediaContent(model,prompt,media){
 if(media==null)return prompt;
 const {mimeType,data,image}=media;
 const validMime=mimeType==="image/png"||mimeType==="image/jpeg";
 if(!documentedImageModels.has(model)||image!==true||!validMime||typeof data!=="string"||
   data.length<12||data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))
  throw Error("SiliconFlow 图片参数或指定型号不受支持；未发起请求。");
 let start;
 try{start=atob(data.slice(0,12))}catch{throw Error("SiliconFlow 图片格式无效；未发起请求。")}
 const expected=mimeType==="image/png"?[137,80,78,71,13,10,26,10]:[255,216,255];
 if(!expected.every((v,i)=>start.charCodeAt(i)===v))throw Error("SiliconFlow 图片格式无效；未发起请求。");
 return [{type:"text",text:prompt},{type:"image_url",image_url:{url:"data:"+mimeType+";base64,"+data}}];
}
export function sfRequest(model,prompt,key,maxTokens,traceId,signal,native=false,media){
 return {url:"https://api.siliconflow.cn/v1/chat/completions",init:{
  method:"POST",redirect:"error",...(signal?{signal}:{}),
  headers:{"Content-Type":"application/json",Accept:"text/event-stream",
   Authorization:"Bearer "+key.trim(),"X-Trace-Id":traceId},
  body:JSON.stringify({model,messages:[{role:"user",content:sfMediaContent(model,prompt,media)}],stream:true,...(native?(reasoningModels.has(model)?{enable_thinking:true}:{}):(["THUDM/GLM-Z1-9B-0414","tencent/Hunyuan-MT-7B","tencent/Hy4.1-flash","meituan-longcat/LongCat-2.0"].includes(model)?{}:{enable_thinking:false})),...optionalTokens("max_tokens",maxTokens)})
 }};
}
const validCount=n=>Number.isSafeInteger(n)&&n>=0;
function safeUsage(raw){
 if(!raw||!validCount(raw.prompt_tokens)||!validCount(raw.completion_tokens)||!Number.isSafeInteger(raw.prompt_tokens+raw.completion_tokens))return null;
 const {prompt_tokens,completion_tokens,total_tokens}=raw;
 if(total_tokens!==undefined&&total_tokens!==prompt_tokens+completion_tokens)return null;
 const cached=raw.prompt_tokens_details?.cached_tokens;
 return {prompt_tokens,completion_tokens,...(total_tokens===undefined?{}:{total_tokens}),...(validCount(cached)&&cached<=prompt_tokens?{prompt_tokens_details:{cached_tokens:cached}}:{})};
}
function release(reader){
 try{void reader.cancel().catch(()=>{})}catch{}
 try{reader.releaseLock()}catch{}
}
// Only a correctly identified, terminal response can settle the usage ledger.
// A broken or incomplete stream may already have incurred charges; do not
// publish partial fragments as a verified answer or replay the upstream call.
function completed(answer,usage,finish,reasoning,refusal,native){
 const metadata={usage:safeUsage(usage),...(finish==="length"?{truncated:true}:{})};
 if(refusal||finish==="content_filter")return {...fail("FILTERED"),...metadata};
 // A length-ended reasoning-capable stream can contain unmarked draft prose.
 // Do not guess that it is a final answer, replay, or expose it in native mode.
 if(native&&finish==="length")return {...fail("OUTPUT_LIMIT"),...metadata};
 if(typeof answer==="string"&&answer.trim())return {answer,...metadata};
 if(finish==="length")return {...fail("OUTPUT_LIMIT"),...metadata};
 return {...fail(reasoning?"REASONING_ONLY":"EMPTY_ANSWER"),...metadata};
}
async function readSFStream(response,model,native){
 const maxBytes=native?256*1024*1024:MAX_STREAM_BYTES,maxAnswer=native?4*1024*1024:MAX_ANSWER;
 const reader=response.body?.getReader();
 if(!reader)return fail("STREAM_INCOMPLETE");
 const decoder=new TextDecoder();
 let buffer="",answer="",usage=null,finish=null,reasoning=false,refusal=false,done=false,seen=false,bytes=0,errorCode=null;
 const reject=code=>{errorCode=code;throw Error(code)};
 const line=raw=>{
  if(!raw.startsWith("data:"))return;
  const payload=raw.slice(5).trim();
  if(payload==="[DONE]"){done=true;return}
  if(!payload)return;
  let item;try{item=JSON.parse(payload)}catch{return reject("INVALID_JSON")}
  if(!item||typeof item!=="object"||item.error||item.code&&item.code!==200)reject("API_ERROR");
  if(item.model!=null){
   if(item.model!==model)reject("WRONG_MODEL");
   seen=true;
  }
  if(item.usage!=null)usage=item.usage;
  if(item.choices!=null&&(!Array.isArray(item.choices)||item.choices.length>1))reject("STREAM_UNSUPPORTED");
  for(const choice of item.choices??[]){
   if(!choice||choice.index!=null&&choice.index!==0||choice.message!=null)reject("STREAM_UNSUPPORTED");
   const delta=choice.delta??{};
   if(typeof delta!=="object"||Array.isArray(delta)||delta.tool_calls!=null||delta.function_call!=null||delta.role!=null&&delta.role!=="assistant")reject("STREAM_UNSUPPORTED");
   if(finish!=null&&(choice.finish_reason!=null||delta.content!=null||delta.reasoning_content!=null||delta.reasoning!=null||delta.refusal!=null||delta.role!=null))reject("STREAM_UNSUPPORTED");
   if([delta.reasoning_content,delta.reasoning,delta.refusal].some(v=>v!=null&&typeof v!=="string"))reject("STREAM_UNSUPPORTED");
   if(delta.reasoning_content||delta.reasoning)reasoning=true;
   if(delta.refusal)refusal=true;
   if(typeof delta.content==="string")answer+=delta.content;
   else if(Array.isArray(delta.content)){
    for(const part of delta.content){if(part?.type!=="text"||typeof part.text!=="string")reject("STREAM_UNSUPPORTED");answer+=part.text}
   }else if(delta.content!=null)reject("STREAM_UNSUPPORTED");
   if(choice.finish_reason!=null)finish=choice.finish_reason;
  }
  if(answer.length>maxAnswer)reject("STREAM_SIZE_LIMIT");
 };
 try{
  while(!done){
   const chunk=await reader.read();
   if(chunk.done){buffer+=decoder.decode();break}
   bytes+=chunk.value.byteLength;
   if(bytes>maxBytes)reject("STREAM_SIZE_LIMIT");
   buffer+=decoder.decode(chunk.value,{stream:true});
   let end;
   while(!done&&(end=buffer.indexOf("\n"))!==-1){if(end>2*1024*1024)reject("STREAM_SIZE_LIMIT");line(buffer.slice(0,end).trimEnd());buffer=buffer.slice(end+1)}
   if(buffer.length>2*1024*1024)reject("STREAM_SIZE_LIMIT");
  }
  if(!done&&buffer.trim())line(buffer.trimEnd());
  if(!done)return fail("STREAM_INCOMPLETE");
  if(!seen)return fail("MISSING_MODEL");
  if(!["stop","length","content_filter"].includes(finish))return fail("STREAM_UNSUPPORTED");
  return completed(answer,usage,finish,reasoning,refusal,native);
 }catch(e){return errorCode?fail(errorCode):requestFailure(PROVIDER,e)}
 finally{release(reader)}
}
async function boundedJSON(response,native){
 const maxBytes=native?16*1024*1024:MAX_STREAM_BYTES;
 const reader=response.body?.getReader();
 if(!reader)return {failure:fail("INVALID_JSON")};
 let bytes=0,body="";const decoder=new TextDecoder();
 try{
  while(true){const chunk=await reader.read();if(chunk.done)break;bytes+=chunk.value.byteLength;if(bytes>maxBytes)return {failure:fail("STREAM_SIZE_LIMIT")};body+=decoder.decode(chunk.value,{stream:true})}
  return {data:JSON.parse(body+decoder.decode())};
 }catch(e){return {failure:e instanceof SyntaxError?fail("INVALID_JSON"):requestFailure(PROVIDER,e)}}
 finally{release(reader)}
}
export async function sfResponseDetailed(response,model,{native=false}={}){
 const maxAnswer=native?4*1024*1024:MAX_ANSWER;
 if(response.headers.get("content-type")?.toLowerCase().includes("text/event-stream"))return readSFStream(response,model,native);
 // Some upstream responses still return JSON. Decode that response once; do
 // not resend the inference request to obtain a different response format.
 const {data,failure}=await boundedJSON(response,native);
 if(failure)return failure;
 if(data?.error)return fail("API_ERROR");
 if(!data?.model)return fail("MISSING_MODEL");
 if(data.model!==model)return fail("WRONG_MODEL");
 if(!Array.isArray(data.choices)||data.choices.length!==1)return fail("API_ERROR");
 const choice=data.choices[0],msg=choice?.message,answer=msg?.content,finish=choice?.finish_reason;
 if(choice?.index!=null&&choice.index!==0||msg?.role!=null&&msg.role!=="assistant"||msg?.tool_calls||msg?.function_call||
  (finish!=null&&!["stop","length","content_filter"].includes(finish)))return fail("API_ERROR");
 if(typeof answer==="string"&&answer.length>maxAnswer)return fail("STREAM_SIZE_LIMIT");
 return completed(answer,data.usage,finish,msg?.reasoning_content||msg?.reasoning,msg?.refusal,native);
}
export async function sfResponse(response,model){
 const result=await sfResponseDetailed(response,model);
 return result.error?null:result;
}

// SiliconFlow's CN Chat Completions API supports SSE for text generation.
// https://docs.siliconflow.cn/docs/api/chat-completions-post
// One upstream request; no local wall-clock deadline, retry or model switching.
// Network, upstream and host/client connection limits still apply.
import {failed,requestFailure} from "./paid-chat.mjs";
const PROVIDER="SiliconFlow";
const fail=code=>failed(PROVIDER,code);
const MAX_STREAM_BYTES=2*1024*1024,MAX_ANSWER=128000;
export function sfRequest(model,prompt,key,maxTokens,traceId){
 return {url:"https://api.siliconflow.cn/v1/chat/completions",init:{
  method:"POST",redirect:"error",
  headers:{"Content-Type":"application/json",Accept:"text/event-stream",
   Authorization:"Bearer "+key.trim(),"X-Trace-Id":traceId},
  body:JSON.stringify({model,messages:[{role:"user",content:prompt}],stream:true,...(["THUDM/GLM-Z1-9B-0414","tencent/Hunyuan-MT-7B","tencent/Hy4.1-flash","meituan-longcat/LongCat-2.0"].includes(model)?{}:{enable_thinking:false}),max_tokens:maxTokens})
 }};
}
// Only a correctly identified, terminal response can settle the usage ledger.
// A broken or incomplete stream may already have incurred charges; do not
// publish partial fragments as a verified answer or replay the upstream call.
function completed(answer,usage,finish,reasoning,refusal){
 const metadata={usage:usage??null,...(finish==="length"?{truncated:true}:{})};
 if(refusal||finish==="content_filter")return {...fail("FILTERED"),...metadata};
 if(typeof answer==="string"&&answer.trim())return {answer,...metadata};
 if(finish==="length")return {...fail("OUTPUT_LIMIT"),...metadata};
 return {...fail(reasoning?"REASONING_ONLY":"EMPTY_ANSWER"),...metadata};
}
async function readSFStream(response,model){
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
  if(item.usage&&typeof item.usage==="object")usage=item.usage;
  if(item.choices!=null&&!Array.isArray(item.choices))reject("STREAM_UNSUPPORTED");
  for(const choice of item.choices??[]){
   if(!choice||choice.index!=null&&choice.index!==0||choice.delta?.tool_calls||choice.delta?.function_call||choice.message?.tool_calls)reject("STREAM_UNSUPPORTED");
   const delta=choice.delta??{};
   if(delta.reasoning_content||delta.reasoning)reasoning=true;
   if(delta.refusal)refusal=true;
   if(typeof delta.content==="string")answer+=delta.content;
   else if(Array.isArray(delta.content)){
    for(const part of delta.content)if(part?.type==="text"&&typeof part.text==="string")answer+=part.text;
   }
   if(choice.finish_reason!=null){
    if(finish!=null&&finish!==choice.finish_reason)reject("STREAM_UNSUPPORTED");
    finish=choice.finish_reason;
   }
  }
  if(answer.length>MAX_ANSWER)reject("STREAM_SIZE_LIMIT");
 };
 try{
  while(!done){
   const chunk=await reader.read();
   if(chunk.done){buffer+=decoder.decode();break}
   bytes+=chunk.value.byteLength;
   if(bytes>MAX_STREAM_BYTES)reject("STREAM_SIZE_LIMIT");
   buffer+=decoder.decode(chunk.value,{stream:true});
   let end;
   while(!done&&(end=buffer.indexOf("\n"))!==-1){line(buffer.slice(0,end).trimEnd());buffer=buffer.slice(end+1)}
  }
  if(!done&&buffer.trim())line(buffer.trimEnd());
  if(!done)return fail("STREAM_INCOMPLETE");
  if(!seen)return fail("MISSING_MODEL");
  if(!["stop","length","content_filter"].includes(finish))return fail("STREAM_UNSUPPORTED");
  return completed(answer,usage,finish,reasoning,refusal);
 }catch(e){return errorCode?fail(errorCode):requestFailure(PROVIDER,e)}
 finally{try{await reader.cancel()}catch{}reader.releaseLock()}
}
export async function sfResponseDetailed(response,model){
 if(response.headers.get("content-type")?.toLowerCase().includes("text/event-stream"))return readSFStream(response,model);
 // Some upstream responses still return JSON. Decode that response once; do
 // not resend the inference request to obtain a different response format.
 let data;
 try{data=await response.json()}catch(e){return e instanceof SyntaxError?fail("INVALID_JSON"):requestFailure(PROVIDER,e)}
 if(data?.error)return fail("API_ERROR");
 if(!data?.model)return fail("MISSING_MODEL");
 if(data.model!==model)return fail("WRONG_MODEL");
 const choice=data.choices?.[0],msg=choice?.message,answer=msg?.content,finish=choice?.finish_reason;
 if(msg?.tool_calls||msg?.function_call||
  (finish!=null&&!["stop","length","content_filter"].includes(finish)))return fail("API_ERROR");
 if(typeof answer==="string"&&answer.length>MAX_ANSWER)return fail("STREAM_SIZE_LIMIT");
 return completed(answer,data.usage,finish,msg?.reasoning_content||msg?.reasoning,msg?.refusal);
}
export async function sfResponse(response,model){
 const result=await sfResponseDetailed(response,model);
 return result.error?null:result;
}

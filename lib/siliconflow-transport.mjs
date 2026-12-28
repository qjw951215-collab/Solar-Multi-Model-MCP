// SiliconFlow's CN Chat Completions API supports both JSON and SSE.
// One upstream request, no automatic retries or endpoint/model switching.
// Only a fixed, caller-generated UUID is reported for diagnostics.
import {nimStreamResult as readChatStream} from "./nim-stream.mjs";
export function sfRequest(model,prompt,key,maxTokens,traceId){
 // Keep the known-working JSON mode for other routes. DeepSeek also supports
 // SSE; use it for the V4.1 Flash route to mirror the official chat workflow.
 const stream=model==="deepseek-ai/DeepSeek-V4.1-Flash";
 return {url:"https://api.siliconflow.cn/v1/chat/completions",init:{
  method:"POST",redirect:"error",signal:AbortSignal.timeout(45000),
  headers:{"Content-Type":"application/json",Accept:stream?"text/event-stream":"application/json",
   Authorization:"Bearer "+key.trim(),"X-Trace-Id":traceId},
  body:JSON.stringify({model,messages:[{role:"user",content:prompt}],stream,...(["THUDM/GLM-Z1-9B-0414","tencent/Hunyuan-MT-7B","tencent/Hy4.1-flash","meituan-longcat/LongCat-2.0"].includes(model)?{}:{enable_thinking:false}),max_tokens:maxTokens})
 }};
}
export async function sfResponse(response,model){
 if(response.headers.get("content-type")?.toLowerCase().includes("text/event-stream")){
  return readChatStream(response,new Set([model]));
 }
 try{
  const data=await response.json(),choice=data.choices?.[0],answer=choice?.message?.content;
  if(data.error||data.model!==model||choice?.message?.tool_calls||choice?.message?.function_call||
   (choice?.finish_reason!=null&&!["stop","length"].includes(choice.finish_reason))||
   typeof answer!=="string"||!answer.trim())return null;
  return {answer,usage:data.usage??null};
 }catch{return null;}
}

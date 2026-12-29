// SiliconFlow's CN Chat Completions API supports both JSON and SSE.
// One upstream request, no automatic retries or endpoint/model switching.
// Only a fixed, caller-generated UUID is reported for diagnostics.
import {nimStreamResult as readChatStream} from "./nim-stream.mjs";
import {failed} from "./paid-chat.mjs";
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
export async function sfResponseDetailed(response,model){
 if(response.headers.get("content-type")?.toLowerCase().includes("text/event-stream")){
  const result=await readChatStream(response,new Set([model]));
  return result??failed("SiliconFlow","EMPTY_ANSWER");
 }
 let data;
 try{data=await response.json()}catch{return failed("SiliconFlow","INVALID_JSON")}
 if(data?.error)return failed("SiliconFlow","API_ERROR");
 if(!data?.model)return failed("SiliconFlow","MISSING_MODEL");
 if(data.model!==model)return failed("SiliconFlow","WRONG_MODEL");
 const choice=data.choices?.[0],msg=choice?.message,answer=msg?.content;
 if(choice?.finish_reason==="content_filter"||msg?.refusal)return failed("SiliconFlow","FILTERED");
 if(msg?.tool_calls||msg?.function_call||
  (choice?.finish_reason!=null&&!["stop","length"].includes(choice.finish_reason)))return failed("SiliconFlow","API_ERROR");
 if(typeof answer==="string"&&answer.trim())return {answer,usage:data.usage??null};
 if(choice?.finish_reason==="length")return failed("SiliconFlow","OUTPUT_LIMIT");
 return failed("SiliconFlow",msg?.reasoning_content||msg?.reasoning?"REASONING_ONLY":"EMPTY_ANSWER");
}
export async function sfResponse(response,model){
 const result=await sfResponseDetailed(response,model);
 return result.error?null:result;
}

// NVIDIA hosted developer routes. One pinned request; no retries, fallback or
// alternate endpoints. Keep only final text and validated numeric metering.
// API reference: https://build.nvidia.com/nvidia/nemotron-3.5-super-vl-120b-a12b/apireference
import {nimStreamResult} from "./nim-stream.mjs";
import {completedText,chatUsage} from "./paid-chat.mjs";
const ENDPOINT="https://integrate.api.nvidia.com/v1/chat/completions";
const incomplete=code=>({error:"NVIDIA NIM 未返回指定模型的有效完整文本；未重试。 NIM_DIAGNOSTIC="+code});
const textPart=part=>part?.type==="text"&&typeof part.text==="string"?part.text:"";
function finalText(value){
 if(typeof value==="string")return value;
 if(Array.isArray(value))return value.map(textPart).join("");
 return "";
}
export function nimJsonResult(data,allowed,onFailure=()=>{},native=false){
 const fail=code=>{onFailure(code);return null;};
 if(!data||typeof data!=="object"||Array.isArray(data)||data.error)return fail("UPSTREAM_ERROR");
 if(typeof data.model!=="string"||!data.model)return fail("MISSING_MODEL");
 if(!allowed.has(data.model))return fail("WRONG_MODEL");
 if(!Array.isArray(data.choices)||data.choices.length!==1)return fail("UNEXPECTED_CHOICE");
 const choice=data.choices[0],msg=choice?.message;
 if(!choice||choice.index!=null&&choice.index!==0||!msg||msg.role!=null&&msg.role!=="assistant")return fail("UNEXPECTED_CHOICE");
 if(msg.tool_calls||msg.function_call)return fail("TOOL_CALL");
 const answer=finalText(msg.content);
 if(!["stop","length"].includes(choice.finish_reason))return fail("UNSUPPORTED_FINISH");
 if(!answer.trim()&&choice.finish_reason!=="length")return fail("EMPTY_ANSWER");
 if(answer.length>(native?2*1024*1024:128000))return fail("SIZE_LIMIT");
 return {answer,usage:data.usage,...(choice.finish_reason==="length"?{truncated:true}:{})};
}
export async function nimChat({name,model,key,prompt,maxTokens,native=false,fetcher}){
 const requestModel=model.nimRequestModel??model.model,allowed=new Set([requestModel,model.model]),stream=model.nimStream===true;
 const options=native?{}:model.nimReasoning?{reasoning_effort:model.nimReasoning}:model.standardChat?{}:name==="nim_nano_omni"?{reasoning_budget:1024}:{chat_template_kwargs:{enable_thinking:false}};
 const payload={model:requestModel,messages:[{role:"user",content:prompt}],...(Number.isSafeInteger(maxTokens)?{max_tokens:maxTokens}:{}),stream,...(stream&&name!=="nim_step5"?{stream_options:{include_usage:true}}:{}),...options};
 let res;
 try{
  res=await fetcher(ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+key.trim(),Accept:stream?"text/event-stream":"application/json"},body:JSON.stringify(payload),redirect:"manual"});
 }catch{return {error:"NVIDIA NIM 连接失败或超时；未重试。"};}
 if(!res.ok||res.status===202){
  try{await res.body?.cancel()}catch{}
  return {error:"NVIDIA NIM HTTP "+res.status+"；免费额度、权限或模型未就绪；未重试或转付费。"};
 }
 let parsed,diagnostic="EMPTY_ANSWER";
 const note=code=>{diagnostic=code;};
 // Honor actual response content type, but use equivalent fixed model, answer
 // and finish checks for both JSON and SSE. No stream reconnect or replay.
 if(res.headers.get("Content-Type")?.toLowerCase().includes("text/event-stream"))
  parsed=await nimStreamResult(res,allowed,note,native);
 else{
  try{parsed=nimJsonResult(await res.json(),allowed,note,native);}catch{diagnostic="INVALID_JSON";}
 }
 if(!parsed)return incomplete(diagnostic);
 return completedText("NVIDIA NIM",{answer:parsed.answer,finish:parsed.truncated?"length":"stop",usage:chatUsage(parsed.usage)});
}

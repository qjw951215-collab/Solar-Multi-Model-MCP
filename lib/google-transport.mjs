// Google GenerateContent is used for both the primary and extra Google routes.
// https://aistudio.google.com/api-reference/generate-content#Resource:GenerateContentResponse
import {googleFailure} from "./google-diagnostics.mjs";
import {completedText,failed} from "./paid-chat.mjs";
const tokenCount=n=>Number.isSafeInteger(n)&&n>=0?n:null;
const safeSum=(a,b)=>a!==null&&b!==null&&Number.isSafeInteger(a+b)?a+b:null;
export function googleUsage(metadata){
 const m=metadata??{};
 const invalid=k=>m[k]!=null&&tokenCount(m[k])===null;
 const prompt=tokenCount(m.promptTokenCount),tool=invalid("toolUsePromptTokenCount")?null:tokenCount(m.toolUsePromptTokenCount)??0;
 const input=safeSum(prompt,tool); // cachedContentTokenCount is already part of promptTokenCount
 const candidate=tokenCount(m.candidatesTokenCount),thought=tokenCount(m.thoughtsTokenCount);
 const sum=safeSum(candidate,thought??0);
 const reported=tokenCount(m.totalTokenCount);
 let output=!invalid("candidatesTokenCount")&&!invalid("thoughtsTokenCount")?sum:null;
 // The provider's authoritative aggregate includes input, tool-use prompt,
 // candidates, and thinking. It may recover an omitted component. Never
 // manufacture a split if the reported aggregate contradicts known counts.
 if(reported!==null&&input!==null){
  const remainder=reported-input;
  const lower=safeSum(candidate??0,thought??0);
  if(remainder<0||lower===null||remainder<lower||
   candidate!==null&&thought!==null&&remainder!==sum||
   invalid("candidatesTokenCount")||invalid("thoughtsTokenCount"))
   return {inputTokens:input,outputTokens:null,totalTokens:null};
  output=remainder;
 }
 const total=reported!==null?reported:safeSum(input,output);
 return {inputTokens:input,outputTokens:output,totalTokens:total};
}
const googleContents=(prompt,media)=>[{role:"user",parts:[{text:prompt},...(media?[{inlineData:{mimeType:media.mimeType,data:media.data}}]:[])]}];
export async function googleMediaCount({model,key,prompt,media,fetcher}){
 const res=await fetcher("https://generativelanguage.googleapis.com/v1beta/models/"+model+":countTokens",{
  method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":key.trim()},
  body:JSON.stringify({contents:googleContents(prompt,media)}),signal:AbortSignal.timeout(10000),redirect:"manual"
 });
 if(!res.ok)return {error:await googleFailure(res)};
 const count=(await res.json()).totalTokens;
 // countTokens estimates input; add headroom for provider framing/media processing.
 if(!Number.isSafeInteger(count)||count<1||count>64000)return {error:"媒体 Token 预检失败或内容过长；未调用模型。"};
 return {reserve:Math.ceil(count*1.25)+512};
}
export async function googleChat({model,key,prompt,maxTokens,thinkingLevel,signal,fetcher,media,paidHub=false}){
 const base=paidHub?"https://aihubmix.com/gemini":"https://generativelanguage.googleapis.com";
 const res=await fetcher(base+"/v1beta/models/"+model+":generateContent",{
  method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":key.trim()},
  body:JSON.stringify({contents:googleContents(prompt,media),generationConfig:{...(Number.isSafeInteger(maxTokens)?{maxOutputTokens:maxTokens}:{}),...(thinkingLevel?{thinkingConfig:{thinkingLevel}}:{})}}),
  signal,redirect:"manual"
 });
 if(!res.ok)return {error:await googleFailure(res)};
 const data=await res.json(),provider=paidHub?"AIHubMix":"Google";
 if(!data||data.error)return failed(provider,"API_ERROR");
 // The fixed model URL is authoritative if an older transport omits its
 // version. If present, accept the exact ID (optionally models/ prefix),
 // not an unexplained different model/generation.
 if(data.modelVersion!=null&&(typeof data.modelVersion!=="string"||data.modelVersion.replace(/^models\//,"")!==model))return failed(provider,"WRONG_MODEL");
 const candidate=data.candidates?.[0],parts=candidate?.content?.parts;
 const answer=Array.isArray(parts)?parts.filter(p=>!p.thought&&typeof p.text==="string").map(p=>p.text).join("\n"):"";
 const finish=candidate?.finishReason;
 const filtered=!!(data.promptFeedback?.blockReason&&data.promptFeedback.blockReason!=="BLOCK_REASON_UNSPECIFIED")||["SAFETY","RECITATION","BLOCKLIST","PROHIBITED_CONTENT","SPII","IMAGE_SAFETY","IMAGE_PROHIBITED_CONTENT","ESCALATION","PUP_LIMITED_DISABLED"].includes(finish);
 const status=finish==="STOP"?"stop":["MAX_TOKENS","CONTINUATION"].includes(finish)?"length":finish;
 return completedText(provider,{answer,finish:status,usage:googleUsage(data.usageMetadata),filtered,reasoning:Array.isArray(parts)&&parts.some(p=>p?.thought===true),unsupported:Array.isArray(data.candidates)&&data.candidates.length>1||Array.isArray(parts)&&parts.some(p=>p?.functionCall||p?.functionResponse)});
}

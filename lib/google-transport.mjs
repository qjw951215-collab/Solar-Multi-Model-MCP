// Google GenerateContent is used for both the primary and extra Google routes.
// https://aistudio.google.com/api-reference/generate-content#Resource:GenerateContentResponse
import {googleFailure} from "./google-diagnostics.mjs";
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
 const data=await res.json(),answer=data.candidates?.[0]?.content?.parts?.filter(p=>!p.thought&&typeof p.text==="string").map(p=>p.text).join("\n");
 if(paidHub&&data.modelVersion&&data.modelVersion!==model)return {error:"AIHubMix 返回型号不匹配 SOLAR_DIAGNOSTIC=WRONG_MODEL"};
 if(!answer?.trim())return {error:"Google 未返回文本；未重试。"};
 return {answer,usage:googleUsage(data.usageMetadata)};
}

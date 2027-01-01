// Optional, separately authorized SiliconFlow specialist skills. Fixed model IDs,
// no automatic selection, retries, paid routes or data access. Current price is
// owner-attested, not a provider-enforced zero-cost guarantee.
import {createHash,timingSafeEqual} from "node:crypto";
import {validSiliconFlowKey,validPrompt} from "./config-schema.mjs";
import {parseSiriMedia} from "./siri-media.mjs";
import {readBoundedJson,MiB,maxTextBody} from "./request-limits.mjs";
const root="https://api.siliconflow.cn/v1";
const fixed={
  sf_ocr:{model:"PaddlePaddle/PaddleOCR-VL-1.5",endpoint:"/chat/completions",kind:"ocr"},
  sf_transcribe:{model:"FunAudioLLM/SenseVoiceSmall",endpoint:"/audio/transcriptions",kind:"asr"},
  sf_embed:{model:"BAAI/bge-m3",endpoint:"/embeddings",kind:"embed"},
  sf_rerank:{model:"BAAI/bge-reranker-v2-m3",endpoint:"/rerank",kind:"rerank"},
};
export const SF_SKILL_MODELS=Object.freeze(Object.fromEntries(Object.entries(fixed).map(([name,spec])=>[name,spec.model])));
const consent={type:"boolean",const:true,description:"仅在用户明确授权发送本次提供的非敏感测试数据至硅基流动时填写 true。"};
const text={type:"string",minLength:1};
const txts={type:"array",minItems:1,maxItems:64,items:text};
const imageTypes=["image/jpeg","image/png"];
const audioTypes=["audio/mpeg","audio/mp4","audio/wav"];
const media=(types)=>({type:"object",properties:{mime_type:{type:"string",enum:types},data:{type:"string",description:"已取得用户本次授权的非敏感附件原始 Base64，不接收 URL、文件ID或 Data URI。"}},required:["mime_type","data"],additionalProperties:false});
const purpose={
 sf_ocr:"读取图片内文字。仅识别单张用户显式提供的图像，不是整份 PDF 解析。",
 sf_transcribe:"明确授权的音频转文本，不提供说话人标注。",
 sf_embed:"返回用户明确提供的文本的完整 BGE-M3 向量，不建立向量库，不自动检索文件。",
 sf_rerank:"为用户明确提供的 query 和候选文本排序，仅返回输入索引与得分。",
};
const properties={sf_ocr:{image:media(imageTypes)},sf_transcribe:{audio:media(audioTypes)},sf_embed:{input:txts},sf_rerank:{query:text,documents:txts,top_n:{type:"integer",minimum:1,maximum:64}}};
const required={sf_ocr:["image"],sf_transcribe:["audio"],sf_embed:["input"],sf_rerank:["query","documents"]};
const exact=(model)=>({type:"string",const:model});
const schema=(name,spec)=>({type:"object",properties:{provider:exact("siliconflow"),model:exact(spec.model),allow_external_data:consent,...properties[name]},required:["provider","model","allow_external_data",...required[name]],additionalProperties:false});
const tools=Object.entries(fixed).map(([name,spec])=>({name,description:purpose[name]+" 固定型号 "+spec.model+"；需部署者确认该型号当前官方零价及账号可用范围。价格可能变化，非技术保证零费用。禁止敏感/私有文件或邮箱、不得自动调用、付费回退或重发。",inputSchema:schema(name,spec),annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true}}));
export const isSFSkill=name=>Object.hasOwn(fixed,name);
// Compare only inside the server. Managed provider settings have already
// resolved the effective key before this executes, so a key replacement cannot
// inherit the earlier account's price/catalog attestation.
function attestedEffectiveKey(env){
 const expected=env.SOLAR_SF_SKILLS_KEY_SHA256;
 if(!validSiliconFlowKey(env.SILICONFLOW_API_KEY)||typeof expected!=="string"||!/^[a-f0-9]{64}$/.test(expected))return false;
 const actual=createHash("sha256").update(env.SILICONFLOW_API_KEY.trim(),"utf8").digest();
 return timingSafeEqual(actual,Buffer.from(expected,"hex"));
}
function verifiedModels(env){
 // Per-model allowlist; existing provider-wide confirmation alone is insufficient.
 // An explicit UTC timestamp avoids silently keeping a stale pricing attestation.
 const ts=env.SOLAR_SF_SKILLS_PRICE_CONFIRMED_AT;
 const tsMs=typeof ts==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(ts)?Date.parse(ts):NaN;
 if(!attestedEffectiveKey(env)||env.SILICONFLOW_FREE_CONFIRMED!=="true"||!Number.isFinite(tsMs)||tsMs>Date.now()||Date.now()-tsMs>=24*60*60*1000||typeof env.SOLAR_SF_SKILLS_CONFIRMED_MODELS!=="string")return new Set();
 return new Set(env.SOLAR_SF_SKILLS_CONFIRMED_MODELS.split(",").map(s=>s.trim()).filter(Boolean));
}
export function availableSFSkills(env){const allowed=verifiedModels(env);return tools.filter(t=>allowed.has(fixed[t.name].model))}
const safeText=(x,env)=>validPrompt(x,env);
const safeTextList=(x,env)=>Array.isArray(x)&&x.length>=1&&x.length<=64&&x.every(s=>safeText(s,env));
function prepare(name,args,env){
 const spec=fixed[name],tool=tools.find(t=>t.name===name);
 if(!Object.keys(args).every(k=>Object.hasOwn(tool.inputSchema.properties,k))||args.provider!=="siliconflow"||args.model!==spec.model||args.allow_external_data!==true)return null;
 let body;
 if(spec.kind==="ocr"||spec.kind==="asr"){
  const field=spec.kind==="ocr"?"image":"audio",m=parseSiriMedia(args[field],env);
  if(!m||(spec.kind==="ocr"?!(m.image&&imageTypes.includes(m.mimeType)):!audioTypes.includes(m.mimeType)))return null;
  if(spec.kind==="ocr"){
   body={model:spec.model,messages:[{role:"user",content:[{type:"image_url",image_url:{url:"data:"+m.mimeType+";base64,"+m.data}},{type:"text",text:"OCR:"}]}],stream:false};
  } else {
   const binary=atob(m.data),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
   if(btoa(binary)!==m.data)return null;
   body=new FormData();
   body.append("model",spec.model);
   const suffix={"audio/mpeg":"mp3","audio/mp4":"m4a","audio/wav":"wav"}[m.mimeType];
   body.append("file",new Blob([bytes],{type:m.mimeType}),"audio."+suffix);
  }
 }else if(spec.kind==="embed"){
  if(!safeTextList(args.input,env))return null;
  body={model:spec.model,input:args.input,encoding_format:"float"};
 }else{
  if(!safeText(args.query,env)||!safeTextList(args.documents,env))return null;
  const top=args.top_n??args.documents.length;
  if(!Number.isInteger(top)||top<1||top>args.documents.length)return null;
  body={model:spec.model,query:args.query,documents:args.documents,top_n:top,return_documents:false};
 }
 if(spec.kind!=="asr"&&spec.kind!=="ocr"&&new TextEncoder().encode(JSON.stringify(body)).byteLength>maxTextBody(env))return null;
 return body;
}
const safeCount=n=>Number.isSafeInteger(n)&&n>=0;
const validObject=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
function resultData(spec,body,d){
 if(!validObject(d)||d.error||d.code!==undefined&&d.code!==200||d.model!==undefined&&d.model!==spec.model)return null;
 if(spec.kind==="ocr"){
  if(d.model!==spec.model||!Array.isArray(d.choices)||d.choices.length!==1)return null;
  const c=d.choices[0];
  if(!c||c.finish_reason!=="stop"||c.message?.tool_calls||typeof c.message?.content!=="string")return null;
  return {text:c.message.content};
 }
 if(spec.kind==="asr"){
  // Official ASR success format intentionally lacks model metadata.
  return typeof d.text==="string"?{text:d.text}:null;
 }
 if(spec.kind==="embed"){
  if(d.model!==spec.model||d.object!=="list"||!Array.isArray(d.data)||d.data.length!==body.input.length)return null;
  const vectors=Array(body.input.length),seen=new Set();
  for(const e of d.data){
   if(!validObject(e)||e.object!=="embedding"||!safeCount(e.index)||e.index>=vectors.length||seen.has(e.index)||!Array.isArray(e.embedding)||e.embedding.length!==1024||!e.embedding.every(Number.isFinite))return null;
   seen.add(e.index);vectors[e.index]=e.embedding;
  }
  return {embeddings:vectors};
 }
 if(!Array.isArray(d.results)||d.results.length!==body.top_n)return null;
 const seen=new Set(),results=[];
 let prev=Infinity;
 for(const e of d.results){
  if(!validObject(e)||!safeCount(e.index)||e.index>=body.documents.length||seen.has(e.index)||!Number.isFinite(e.relevance_score)||e.relevance_score<0||e.relevance_score>1||e.relevance_score>prev)return null;
  seen.add(e.index);prev=e.relevance_score;results.push({index:e.index,relevance_score:e.relevance_score});
 }
 return {results};
}
export async function callSFSkill(name,args,env,fetcher,signal){
 const spec=fixed[name];
 const base={provider:"siliconflow",model:spec.model,pricing_basis:"owner_attested_zero_price_not_guaranteed"};
 const fail=(code,trace_id,http_status)=>({ok:false,...base,code,...(trace_id?{trace_id}:{}),...(http_status?{http_status}:{}),retry:false});
 if(!verifiedModels(env).has(spec.model))return fail("SKILL_DISABLED_OR_PRICE_CONFIRMATION_STALE");
 let prepared;
 try{prepared=prepare(name,args,env)}catch{return fail("INVALID_SKILL_ARGUMENTS")}
 if(!prepared)return fail("INVALID_SKILL_ARGUMENTS");
 if(signal?.aborted)return fail("CANCELLED_BEFORE_DISPATCH");
 const trace_id=crypto.randomUUID(),headers={Authorization:"Bearer "+env.SILICONFLOW_API_KEY.trim(),"X-Trace-Id":trace_id,Accept:"application/json"};
 if(spec.kind!=="asr")headers["Content-Type"]="application/json";
 let res;
 try{res=await fetcher(root+spec.endpoint,{method:"POST",redirect:"error",headers,body:spec.kind==="asr"?prepared:JSON.stringify(prepared),...(signal?{signal}:{})})}
 catch{return fail("SKILL_DISPATCH_UNKNOWN_NO_RETRY",trace_id)}
 if(!res.ok){try{void res.body?.cancel().catch(()=>{})}catch{}return fail("SKILL_HTTP_ERROR_NO_RETRY",trace_id,res.status)}
 let result;
 try{
  const d=await readBoundedJson(res,16*MiB);
  result=resultData(spec,prepared,d);
 }catch{return fail("SKILL_RESPONSE_UNKNOWN_NO_RETRY",trace_id)}
 if(!result)return fail("INVALID_SKILL_RESPONSE_NO_RETRY",trace_id);
 return {ok:true,...base,trace_id,...result};
}

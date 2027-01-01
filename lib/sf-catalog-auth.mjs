// Owner-initiated authentication/catalog check, not inference or balance.
// https://docs.siliconflow.cn/docs/api/models-get (GET /v1/models?sub_type=chat)
import {validSiliconFlowKey} from "./config-schema.mjs";
import {hubModels,validHubKey} from "./aihubmix.mjs";
import {freeSF,paidSF} from "./siliconflow.mjs";
import {readMetadataJson} from "./paid-chat.mjs";
const sfIds={...freeSF,...Object.fromEntries(Object.entries(paidSF).map(([route,v])=>[route,v[0]]))};
export const checkSiliconFlowCatalog=(env,fetcher=fetch,signal)=>checkCatalog(env.SILICONFLOW_API_KEY,validSiliconFlowKey,"https://api.siliconflow.cn/v1/models?sub_type=chat",sfIds,fetcher,signal);
// The existing chat-only check remains unchanged for its established callers.
// This owner-only UI check reuses the same chat GET for OCR; other subtypes
// are queried once each. Directory visibility never establishes pricing.
const skillTypes=Object.freeze([
 {route_id:"sf_ocr",model_id:"PaddlePaddle/PaddleOCR-VL-1.5",sub_type:"chat"},
 {route_id:"sf_transcribe",model_id:"FunAudioLLM/SenseVoiceSmall",sub_type:"speech-to-text"},
 {route_id:"sf_embed",model_id:"BAAI/bge-m3",sub_type:"embedding"},
 {route_id:"sf_rerank",model_id:"BAAI/bge-reranker-v2-m3",sub_type:"reranker"}
]);
export async function checkSiliconFlowCatalogWithSkills(env,fetcher=fetch,signal){
 const key=env.SILICONFLOW_API_KEY, url="https://api.siliconflow.cn/v1/models?sub_type=";
 const [ocr,...others]=skillTypes;
 const chat=await checkCatalog(key,validSiliconFlowKey,url+"chat",{...sfIds,[ocr.route_id]:ocr.model_id},fetcher,signal);
 const row=(spec,result)=>({...spec,present:result.ok?result.models.find(x=>x.route_id===spec.route_id)?.present??null:null,...(result.httpStatus?{httpStatus:result.httpStatus}:{}),...(result.ok?{}:{reason:result.reason})});
 const skills=[row(ocr,chat)];
 let stop=!chat.ok;
 for(const spec of others){
  if(stop||signal?.aborted){skills.push({...spec,present:null,reason:"not_checked"});continue}
  const result=await checkCatalog(key,validSiliconFlowKey,url+spec.sub_type,{[spec.route_id]:spec.model_id},fetcher,signal);
  skills.push(row(spec,result));
  if([401,429].includes(result.httpStatus))stop=true;
 }
 return {...chat,...(chat.ok?{models:chat.models.filter(x=>x.route_id!==ocr.route_id)}:{}),skills};
}
// AIHubMix intentionally uses the official token-scoped legacy catalogue,
// not the public management catalogue. See https://docs.aihubmix.com/en/api/Models-API.
export const checkAIHubMixCatalog=(env,fetcher=fetch,signal)=>checkCatalog(env.AIHUBMIX_API_KEY,validHubKey,"https://aihubmix.com/v1/models",hubModels,fetcher,signal);
async function checkCatalog(key,validKey,url,ids,fetcher,signal){
 if(!validKey(key))return {ok:false,authentication:"unknown",reason:"not_configured"};
 try{
  const timeout=AbortSignal.timeout(10000);
  const res=await fetcher(url,{method:"GET",headers:{Authorization:"Bearer "+key.trim()},redirect:"error",signal:signal?AbortSignal.any([signal,timeout]):timeout});
  if(!res.ok)return {ok:false,authentication:res.status===401?"rejected":"unknown",httpStatus:res.status,reason:res.status===401?"unauthorized":res.status===403?"forbidden":res.status===429?"rate_limited":res.status>=500?"upstream_unavailable":"catalog_error"};
  const data=await readMetadataJson(res,{maxBytes:2*1024*1024,timeoutMs:10000});
  if(!Array.isArray(data?.data)||data.data.some(x=>typeof x?.id!=="string"))return {ok:false,authentication:"unknown",httpStatus:res.status,reason:"catalog_error"};
  const visible=new Set(data.data.map(x=>x.id));
  return {ok:true,authentication:"accepted",httpStatus:res.status,models:Object.entries(ids).map(([route_id,model_id])=>({route_id,model_id,present:visible.has(model_id)}))};
 }catch{return {ok:false,authentication:"unknown",reason:"network_or_timeout"}}
}

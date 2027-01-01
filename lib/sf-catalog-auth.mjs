// Owner-initiated authentication/catalog check, not inference or balance.
// https://docs.siliconflow.cn/docs/api/models-get (GET /v1/models?sub_type=chat)
import {validSiliconFlowKey} from "./config-schema.mjs";
import {hubModels,validHubKey} from "./aihubmix.mjs";
import {freeSF,paidSF} from "./siliconflow.mjs";
import {readMetadataJson} from "./paid-chat.mjs";
const sfIds={...freeSF,...Object.fromEntries(Object.entries(paidSF).map(([route,v])=>[route,v[0]]))};
export const checkSiliconFlowCatalog=(env,fetcher=fetch,signal)=>checkCatalog(env.SILICONFLOW_API_KEY,validSiliconFlowKey,"https://api.siliconflow.cn/v1/models?sub_type=chat",sfIds,fetcher,signal);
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

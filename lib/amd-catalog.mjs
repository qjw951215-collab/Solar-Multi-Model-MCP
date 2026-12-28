// AMD suggests caching /models briefly instead of spending RPM on every inference.
// In-memory metadata only, scoped to a fingerprint of the deployment's current key.
// Never store keys, prompts, answers or failed responses; per-request quotas stay fresh.
const URL="https://developer.amd.com.cn/radeon/api/v1/models";
const TTL=120000, MAX_ENTRIES=8;
const cache=new Map();
export async function amdCatalog(key,fetcher,{cacheEnabled=true,now=Date.now()}={}){
 const fingerprint=cacheEnabled?Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key.trim()))),b=>b.toString(16).padStart(2,"0")).join(""):null;
 if(fingerprint){
  const old=cache.get(fingerprint);
  if(old&&old.expires>now)return old.value;
  if(old)cache.delete(fingerprint);
 }
 const r=await fetcher(URL,{headers:{Authorization:"Bearer "+key.trim()},signal:AbortSignal.timeout(10000),redirect:"manual"});
 if(!r.ok)return {httpStatus:r.status,list:null};
 const data=(await r.json()).data;
 const list=Array.isArray(data)?data.map(m=>({id:m?.id,free:m?.free,pricing:{prompt:m?.pricing?.prompt,completion:m?.pricing?.completion},architecture:{input_modalities:m?.architecture?.input_modalities,output_modalities:m?.architecture?.output_modalities},providers:Array.isArray(m?.providers)?m.providers.map(p=>({externalId:p?.externalId})):[]})):null;
 const value={httpStatus:r.status,list};
 if(fingerprint&&list&&list.length<=2048){
  for(const [id,e] of cache)if(e.expires<=now)cache.delete(id);
  while(cache.size>=MAX_ENTRIES)cache.delete(cache.keys().next().value);
  cache.set(fingerprint,{value,expires:now+TTL});
 }
 return value;
}

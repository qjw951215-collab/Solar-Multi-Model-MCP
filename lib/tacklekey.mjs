// Exact catalog IDs verified through TackleKey's default-group playground.
// Migration requires a separately verified API Key. No aliases or fallback.
import {INTERNAL_SIRI_MEDIA} from './siri-media.mjs';
export const tackleModels=Object.freeze({
 amd_qwen4:'qwen/qwen4-35b-a3b',
 amd_mimo:'xiaomi/mimo-v2.6-flash',
 gemma_26:'google/gemma-4-26b-a4b-it',
 gemma_4:'google/gemma-4-31b-it',
 cf_llama_33:'meta-llama/llama-3.3-70b-instruct',
 nim_lightning:'nvidia/nemotron-3.5-lightning',
 liquid_lfm3:'liquid/lfm-3-1.7b',
 cf_mistral_small:'mistralai/mistral-small-3.1-24b-instruct',
 cf_qwen_coder:'qwen/qwen-2.5-coder-32b-instruct',
 nemotron_ultra:'nvidia/nemotron-3-ultra-550b-a55b',
 intellect_4:'prime-intellect/intellect-4',
 particle_1:'particle-ai/particle-1',
 gpt_oss_20b:'openai/gpt-oss-20b'
});
export const validTackleKey=key=>typeof key==='string'&&/^sk-[a-zA-Z0-9_-]{12,509}$/.test(key);
export const tackleConfigured=env=>env.TACKLEKEY_CONFIRMED==='true'&&validTackleKey(env.TACKLEKEY_API_KEY);
export const tackleActive=(env,id)=>tackleConfigured(env)&&!env[INTERNAL_SIRI_MEDIA]&&Object.hasOwn(tackleModels,id)&&Array.isArray(env.TACKLEKEY_VERIFIED_IDS)&&env.TACKLEKEY_VERIFIED_IDS.includes(id);
export const tackleModelMatches=(id,reported)=>Object.hasOwn(tackleModels,id)&&typeof reported==='string'&&reported.trim().toLowerCase()===tackleModels[id];
export async function tackleChat({id,key,prompt,maxTokens=1024,fetcher=fetch,timeoutMs=45000}){
 const model=tackleModels[id];
 if(!model||!validTackleKey(key))return {error:'TackleKey 密钥或型号未获授权'};
 try {
  const res=await fetcher('https://api.tacklekey.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model,messages:[{role:'user',content:prompt}],max_tokens:maxTokens,stream:false}),signal:AbortSignal.timeout(timeoutMs),redirect:'manual'});
  if(!res.ok)return {error:'TackleKey HTTP '+res.status+'；未重试',httpStatus:res.status};
  const data=await res.json(),answer=data.choices?.[0]?.message?.content;
  if(data.error||!tackleModelMatches(id,data.model)||typeof answer!=='string'||!answer.trim())return {error:'TackleKey 未返回指定型号的有效文本；未重试'};
  const u=data.usage??{},number=x=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0?x:null;
  return {answer,usage:{inputTokens:number(u.prompt_tokens),outputTokens:number(u.completion_tokens),totalTokens:number(u.total_tokens),costUSD:null}};
 }catch{return {error:'TackleKey 请求失败或超时；未重试'};}
}

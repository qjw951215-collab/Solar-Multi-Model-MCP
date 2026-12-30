import {optionalTokens} from './output-policy.mjs';
import {readTackleStream} from './tackle-stream.mjs';
import {claudeModels,isClaude} from './claude.mjs';
import {readAnswer,requestFailure,httpFailure} from './paid-chat.mjs';
import {INTERNAL_SIRI_MEDIA,imagePrompt,sonnetVisionVerified} from './siri-media.mjs';
// Positive input/output prices in /api/v1/models. Account access is checked on use.
export const hubAdditions=Object.freeze({
 ...claudeModels(2),
 sf_qwen3_8b:'Qwen/Qwen3-8B',sf_hunyuan_mt:'tencent/Hunyuan-MT-7B',sf_glm_z1:'THUDM/GLM-Z1-9B-0414'
});
export const hubModels=Object.freeze({
 ...hubAdditions,
 gemini:'gemini-3.5-flash-lite',doubao:'coze-2-2-turbo',gemini_helium:'gemini-helium',gemini_hydrogen:'gemini-4-hydrogen',
 amd_qwen4:'qwen4-35b-a3b',amd_mimo:'mimo-v2.6-flash',cf_llama4:'llama-4-scout',cf_llama_33:'llama-3.3-70b',
 cf_mistral_small:'chutesai/Mistral-Small-3.1-24B-Instruct-2503',cf_qwen_coder:'Qwen/Qwen2.5-Coder-32B-Instruct',
 nemotron_ultra:'nemotron-3-ultra-550b-a55b-free',nemotron_super_vl:'nemotron-3.5-super-vl-free',
 nim_minimax_m31:'minimax-m3.1-flash',nim_step5:'step-5-preview',nim_inkling_small:'inkling-2-small',
 nim_lightning:'nemotron-3.5-lightning-free',nim_nano_omni:'nemotron-3-nano-omni-30b-a3b-reasoning-free',
 gemma_4:'gemma-4-31b-it-free',gemma_26:'gemma-4-26b-a4b-it',intellect_4:'intellect-4-free',
 particle_1:'particle-1-free',flint_11:'flint-v1.1-free',liquid_lfm3:'lfm-3-1.7b-free',glm_47_flash:'glm-4.7-flash-free',
 gpt_oss_120b:'gpt-oss-120b',orca_deepseek:'deepseek-v4.1-flash-1214',gpt_oss_20b:'gpt-oss-20b'
});
export const validHubKey=key=>typeof key==='string'&&/^sk-[a-zA-Z0-9_-]{12,509}$/.test(key);
export const hubConfigured=env=>env.AIHUBMIX_CONFIRMED==='true'&&validHubKey(env.AIHUBMIX_API_KEY);
export const hubActive=(env,id)=>hubConfigured(env)&&(env.SOLAR_PAID_ONLY!=="true"||hubPaid(id))&&(!env[INTERNAL_SIRI_MEDIA]||env.SOLAR_PAID_ONLY==='true'&&(id==='cf_llama4'||id==='gemini'||id==='claude_sonnet_56'&&env[INTERNAL_SIRI_MEDIA].image===true&&sonnetVisionVerified(env,'aihubmix')))&&Object.hasOwn(hubModels,id)&&(Array.isArray(env.AIHUBMIX_VERIFIED_IDS)&&env.AIHUBMIX_VERIFIED_IDS.includes(id)||
 env.SOLAR_PAID_ONLY==='true'&&Object.hasOwn(hubAdditions,id));
export const hubPaid=id=>Object.hasOwn(hubModels,id)&&!hubModels[id].endsWith('-free');
export const hubRoute=(r,env)=>r&&hubActive(env,r.id)?{...r,provider:'aihubmix',model:hubModels[r.id]}:r;
const extraAliases={
 doubao:['coze-2-2-turbo-261215'],cf_llama4:['llama-4-scout-17b-16e-instruct'],
 cf_llama_33:['llama-3.3-70b-instruct','llama-3.3-70b-instruct-fp8-fast','llama-3.3-70b-versatile'],
 cf_mistral_small:['mistral-small-3.1-24b-instruct','mistral-small-3.1-24b-instruct-2503'],
 nim_lightning:['nemotron-3.5-lightning-30b-a3b'],nemotron_super_vl:['nemotron-3.5-super-vl-120b-a12b']
};
const normalize=s=>String(s).trim().toLowerCase().split('/').at(-1).replace(/(?:-free|:free)$/,'');
export function hubModelMatches(id,reported){
 if(typeof reported!=='string'||!Object.hasOwn(hubModels,id))return false;
 if(isClaude(id))return reported.trim()===hubModels[id];
 return [hubModels[id],...(extraAliases[id]??[])].some(m=>normalize(m)===normalize(reported));
}
export async function hubChat({id,key,prompt,media,maxTokens=1024,fetcher=fetch,signal,native=false,completionMetadata=native}){
 const model=hubModels[id];
 if(!model||!validHubKey(key))return {error:'AIHubMix 密钥或型号未获授权'};
 try {
  if(!hubPaid(id)){
   const cat=await fetcher('https://aihubmix.com/api/v1/models',{signal:AbortSignal.timeout(10000),redirect:'manual'});
   if(!cat.ok)return {error:'AIHubMix 免费目录不可用；未推理'};
   const item=(await cat.json()).data?.find(x=>x.model_id===model);
   if(item?.retire_stage!=='active'||item.pricing?.input!==0||item.pricing?.output!==0)return {error:'AIHubMix 该型号非当前零价；未推理'};
  }
  const stream=native&&isClaude(id);
  const res=await fetcher('https://aihubmix.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',...(stream?{Accept:'text/event-stream, application/json'}:{})},body:JSON.stringify({model,messages:[{role:'user',content:imagePrompt(prompt,media)}],...optionalTokens('max_tokens',maxTokens),stream,...(stream?{stream_options:{include_usage:true}}:{})}),signal,redirect:'manual'});
  if(!res.ok)return await httpFailure('AIHubMix',res);
  const matches=reported=>hubModelMatches(id,reported);
  const result=stream&&res.headers.get('content-type')?.toLowerCase().includes('text/event-stream')?await readTackleStream(res,matches,{native,provider:'AIHubMix'}):await readAnswer(res,'AIHubMix',matches,completionMetadata,native);
  if(result.error&&!result.usage)return result;
  const {answer,usage:u={}}=result,number=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0?x:null;
  return {...(result.error?{error:result.error}:{answer}),usage:{inputTokens:number(u.prompt_tokens),outputTokens:number(u.completion_tokens),...(native?{totalTokens:number(u.total_tokens)}:{}),costUSD:hubPaid(id)?number(u.cost_usd):0},...(result.truncated?{truncated:true}:{})};
 }catch(e){return requestFailure('AIHubMix',e)}
}

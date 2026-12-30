import {readTackleStream} from './tackle-stream.mjs';
import {hubActive} from './aihubmix.mjs';
import {claudeModels,isClaude} from './claude.mjs';
import {readAnswer,requestFailure,httpFailure} from './paid-chat.mjs';
import {INTERNAL_SIRI_MEDIA,imagePrompt,sonnetVisionVerified} from './siri-media.mjs';
// TackleKey default group paid catalog. Never use :free, :batch or :tee variants.
export const tackleAdditions=Object.freeze({
 ...claudeModels(1),
 nim_inkling_mini:'thinkingmachines/inkling-2-mini',nemotron_super_vl:'nvidia/nemotron-3.5-super-vl',
 glm_47_flash:'z-ai/glm-4.7-flash',amd_muse:'meta/muse-glimmer-1.5'
});
export const tackleBackup=Object.freeze({
 gemini:'google/gemini-3.5-flash-lite',gemini_helium:'google/gemini-helium',
 gemini_hydrogen:'google/gemini-4-hydrogen',cf_llama4:'meta-llama/llama-4-scout',
 nim_minimax_m31:'minimax/minimax-m3.1-flash',nim_inkling_small:'thinkingmachines/inkling-2-small',
 gpt_oss_120b:'openai/gpt-oss-120b',orca_deepseek:'deepseek/deepseek-v4.1-flash-1214'
});
export const tackleModels=Object.freeze({
 ...tackleAdditions,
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
export const tackleActive=(env,id)=>tackleConfigured(env)&&(!env[INTERNAL_SIRI_MEDIA]||env.SOLAR_PAID_ONLY==='true'&&(id==='nemotron_super_vl'||id==='claude_sonnet_56'&&env[INTERNAL_SIRI_MEDIA].image===true&&sonnetVisionVerified(env,'tacklekey')))&&Object.hasOwn(tackleModels,id)&&(Array.isArray(env.TACKLEKEY_VERIFIED_IDS)&&env.TACKLEKEY_VERIFIED_IDS.includes(id)||
 env.SOLAR_PAID_ONLY==='true'&&Object.hasOwn(tackleAdditions,id)&&!(isClaude(id)&&hubActive(env,id)&&env.AIHUBMIX_VERIFIED_IDS?.includes(id)));
export const tackleModelMatches=(id,reported)=>typeof reported==='string'&&reported.trim().toLowerCase()===(tackleModels[id]??tackleBackup[id]);
// Official gateway advertises SSE; ordinary Claude text gets one streamed
// request and a longer bounded deadline. Caller can retain non-stream mode.
export const tackleTextTimeout=(longText)=>longText?300000:45000;
export async function tackleChat({id,key,prompt,media,maxTokens=1024,fetcher=fetch,stream=false,timeoutMs=tackleTextTimeout(stream)}){
 const model=tackleModels[id]??tackleBackup[id];
 if(!model||!validTackleKey(key))return {error:'TackleKey 密钥或型号未获授权'};
 const deadline=AbortSignal.timeout(timeoutMs);
 try {
  const res=await fetcher('https://api.tacklekey.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',Accept:stream?'text/event-stream, application/json':'application/json'},body:JSON.stringify({model,messages:[{role:'user',content:imagePrompt(prompt,media)}],max_tokens:maxTokens,stream,...(stream?{stream_options:{include_usage:true}}:{})}),signal:deadline,redirect:'manual'});
  if(!res.ok)return await httpFailure('TackleKey',res);
  // Some compatible channels send JSON even when stream was requested. Accept
  // that same response, never retry a failed or incomplete request.
  const matches=reported=>tackleModelMatches(id,reported);
  const result=res.headers.get('content-type')?.toLowerCase().includes('text/event-stream')?await readTackleStream(res,matches):await readAnswer(res,'TackleKey',matches,true);
  if(result.error&&!result.usage)return result;
  const u=result.usage??{},number=x=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0?x:null;
  const usage={inputTokens:number(u.prompt_tokens),outputTokens:number(u.completion_tokens),totalTokens:number(u.total_tokens),costUSD:null};
  return {...(result.error?{error:result.error}:{answer:result.answer}),usage,...(result.truncated?{truncated:true}:{})};
 }catch(e){
  if(deadline.aborted&&['AbortError','TimeoutError'].includes(e?.name))return {error:'TackleKey 请求超过本地 '+Math.round(timeoutMs/1000)+' 秒等待上限；未自动重试 SOLAR_DIAGNOSTIC=TIMEOUT'};
  return requestFailure('TackleKey',e)
 }
}

// Token limits for authenticated requests, separate from storage/transport guards.
// Quota-off means no artificial per-inference cap. Use the exact model's
// documented capacity where available, otherwise omit optional limits and let
// the upstream channel choose. Never invent a max-output value from context alone.
// The public BYOK protection and tiny explicit internal health tests are unchanged.
export const nativeOutput=env=>env.SOLAR_LOCAL_QUOTAS==="off"&&!env.INTERNAL_SMOKE_MAX_TOKENS;
export const probeOutput=env=>[8,128].includes(env.INTERNAL_SMOKE_MAX_TOKENS)?env.INTERNAL_SMOKE_MAX_TOKENS:null;
export const nativeClaudeMax=128000; // https://platform.claude.com/docs/en/build-with-claude/thinking/reference/configuration
export const nativeGeminiMax=65536;  // https://aihubmix.com/compare/gemini-3.5-flash-lite/qwen3.8-max
// SiliconFlow's API specifically documents max_tokens against context length,
// with input/system headroom: https://docs.siliconflow.cn/docs/userguide/faqs/misc
// Catalog: https://cloud.siliconflow.cn/open/models?types=chat
// The Kimi/Qwen exact models have a 256K context. For 1M-context models whose
// dedicated output ceiling is not confirmed, omit the optional limit instead.
const sfContext=Object.freeze({sf_kimi_code:256000,sf_kimi_26:256000,sf_qwen:256000});
// Exact upstream model documentation (not promises of a reseller's channel):
// https://api-docs.deepseek.com/api/create-chat-completion/
// https://longcat.chat/platform/docs/api/chat.html
// https://docs.bigmodel.cn/cn/guide/models/vlm/glm-5.3-flash
// https://help.aliyun.com/en/model-studio/qwen3-8-27b
const sfMax=Object.freeze({sf_deepseek:393216,sf_deepseek_pro:393216,sf_longcat:131072,sf_glm_flash:131072,sf_qwen:131072});
export function sfOutputTokens(env,id,prompt,mediaReserve=0){
 const probe=probeOutput(env);if(probe!==null)return probe;
 if(!nativeOutput(env))return 1024;
 const context=sfContext[id];
 // Reserve provider-recommended ~10K, plus actual input and documented
 // maximum thinking budget that can share this window. Never fill context.
 if(context){const available=context-10000-new TextEncoder().encode(prompt).length-32768-mediaReserve;return available>0?Math.min(available,sfMax[id]??available):null;}
 return sfMax[id]??null;
}
export function aggregatorOutputTokens(env,id,legacy){
 const probe=probeOutput(env);if(probe!==null)return probe;
 if(!nativeOutput(env))return legacy;
 if(id.startsWith("claude_"))return nativeClaudeMax;
 if(id==="gemini")return nativeGeminiMax;
 if(id==="orca_deepseek")return 393216;
 return null;
}
export function directOutputTokens(env,legacy,nativeMax=null){
 const probe=probeOutput(env);if(probe!==null)return probe;
 return nativeOutput(env)?nativeMax:legacy;
}
// For accounting only, a conservative estimated upper reservation for
// provider-native omitted cap. These figures never limit dispatch or answer.
export const estimateNativeOutput=(cap,legacy)=>cap??Math.max(legacy,65536);
export const optionalTokens=(key,tokens)=>Number.isSafeInteger(tokens)&&tokens>0?{[key]:tokens}:{};

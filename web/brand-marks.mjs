// Provider marks identify the actual route; model marks identify the model
// family. Never infer a client identity from a provider or a model.
import * as brandBundle from "./brand-assets.mjs";
const {brandAssets}=brandBundle;
const providers={
 siliconflow:"siliconflow", "siliconflow 免费模型":"siliconflow", "硅基流动":"siliconflow",
 gemini:"google","google ai studio":"google","google ai studio 免费项目":"google",
 ark:"volcengine","火山方舟":"volcengine",zai:"zai","z.ai":"zai",
 groq:"groq","groq 免费层":"groq",cloudflare:"cloudflare","cloudflare workers ai":"cloudflare",
 openrouter:"openrouter","openrouter 免费模型":"openrouter",
 amd:"amd","amd radeon cloud":"amd",nvidia:"nvidia","nvidia nim":"nvidia",
 tacklekey:"tacklekey",aihubmix:"aihubmix",orcarouter:"orcarouter"
};
const routeFamilies={
 nim_inkling_small:"thinkingmachines",nim_inkling_mini:"thinkingmachines",intellect_4:"prime-intellect",particle_1:"particle",flint_11:"recursive",
 claude_opus_56:"claude",claude_sonnet_56:"claude",claude_fable_52:"claude",claude_haiku_55:"claude",
 gemini:"gemini",gemini_helium:"gemini",gemini_hydrogen:"gemini",doubao:"coze",
 deepseek:"deepseek",orca_deepseek:"deepseek",sf_deepseek:"deepseek",sf_deepseek_pro:"deepseek",
 amd_qwen4:"qwen",amd_qwen_flash:"qwen",cf_qwen_coder:"qwen",qwen_38:"qwen",sf_qwen:"qwen",sf_qwen3_8b:"qwen",
 amd_mimo:"mimo",amd_hy:"hunyuan",sf_hy_flash:"hunyuan",sf_hunyuan_mt:"hunyuan",
 amd_muse:"meta",cf_llama4:"meta",cf_llama_33:"meta",cf_granite:"ibm",cf_mistral_small:"mistral",
 nemotron_ultra:"nvidia",nemotron_lightning:"nvidia",nemotron_super_vl:"nvidia",nemotron_nano_omni:"nvidia",
 nim_bolt:"nvidia",nim_ultra:"nvidia",nim_lightning:"nvidia",nim_super_vl:"nvidia",nim_nano_omni:"nvidia",
 nim_minimax_m31:"minimax",nim_step5:"stepfun",glm_53:"zai",amd_glm_53_flash:"zai",glm_47_flash:"zai",
 sf_glm_flash:"zai",sf_glm:"zai",sf_glm_z1:"zai",gemma_4:"gemma",gemma_26:"gemma",
 liquid_lfm3:"liquid",sf_kimi_code:"kimi",sf_kimi_26:"kimi",sf_longcat:"longcat",
 gpt_oss_120b:"openai",gpt_oss_20b:"openai"
};
const clients={chatgpt:"openai",claude:"claude",gemini:"gemini",doubao:"doubao",deepseek:"deepseek",cursor:"cursor",copilot:"copilot",cherry:"cherry"};
const known=(obj,key)=>Object.hasOwn(obj,key)?obj[key]:null;
export function providerMark(provider){return known(providers,String(provider??"").toLowerCase().trim())}
export function modelMark(route,provider){return known(routeFamilies,String(route??"").replace(/_ask$/,""))??providerMark(provider)}
export function clientMark(family){return known(clients,family)}
export function brandUri(key){if(key==="tacklekey")return "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iOCIgZmlsbD0iIzE3NTZiZCIvPjxwYXRoIGQ9Ik00IDloMTFtLTUuNSAwdjE1TTE4IDh2MTZtMC03IDktOW0tOSA3IDkgOSIgc3Ryb2tlPSJ3aGl0ZSIgc3Ryb2tlLXdpZHRoPSIyLjgiIGZpbGw9Im5vbmUiLz48L3N2Zz4=";return key&&Object.hasOwn(brandAssets,key)?brandAssets[key].uri:null}
export function brandInitials(key,label=""){
 if(key==="orcarouter")return "OR";
 const str=String(label??"").trim();
 return (str.match(/[A-Za-z0-9]/g)??[]).slice(0,2).join("").toUpperCase()||"AI";
}
export function modelMarks(route,provider){
 const main=known(routeFamilies,String(route??"").replace(/_ask$/,"")),via=providerMark(provider);
 return {main,via:via&&via!==main?via:null};
}


// At most one shared fetch per successful fallback load. Never fetch a provider,
// send user data, or block rendering on the fallback bundle.
let fallbackRequest=null;
export function makeBrandFallbackLoader(url,fetcher=fetch){
 let pending=null;
 return async key=>{
  if(!key||!url)return null;
  if(!pending){
   const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
   pending=Promise.resolve().then(()=>fetcher(url,{credentials:"same-origin",cache:"force-cache",signal:controller.signal})).then(r=>r.ok?r.json():null).catch(()=>null).then(value=>{if(!value||typeof value!=="object")pending=null;return value}).finally(()=>clearTimeout(timeout));
  }
  const rows=await pending;
  const uri=rows&&Object.hasOwn(rows,key)?rows[key]:null;
  return typeof uri==="string"&&/^data:image\/(?:svg\+xml|png);base64,[A-Za-z0-9+/=]+$/.test(uri)?uri:null;
 };
}
export async function brandFallbackUri(key){
 const original=brandUri(key);
 if(!original||original.startsWith("data:"))return original;
 fallbackRequest??=makeBrandFallbackLoader(brandBundle.brandFallbackUrl);
 return fallbackRequest(key);
}

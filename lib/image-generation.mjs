// Explicit, owner-authorized SiliconFlow image generation/editing.
// Official contract: https://api-docs.siliconflow.cn/docs/api/images-generations-post
// Synchronous references stay inline; never publicly upload. The separate
// opt-in background job may temporarily seal authorized references at rest.
import {validSiliconFlowKey,validPrompt} from "./config-schema.mjs";
import {parseSiriMedia} from "./siri-media.mjs";
import {mediaLimits,readBoundedJson} from "./request-limits.mjs";
const senseSizes=["2720x1536","1536x2720","2496x1664","1664x2496","2336x1760","1760x2336","2048x2048"];
const kolorSizes=["1024x1024","960x1280","768x1024","720x1440","720x1280"];
const models=Object.freeze({
 "sensenova/SenseNova-U1.6-8B-MoT":{maxReferences:4,sizes:senseSizes,defaultSize:"2048x2048"},
 "Qwen/Qwen-Image-Edit-2509":{maxReferences:3,editOnly:true},
 "Qwen/Qwen-Image-Edit":{maxReferences:1,editOnly:true},
 "Kwai-Kolors/Kolors":{maxReferences:1,sizes:kolorSizes,defaultSize:"1024x1024"}
});
const ids=Object.keys(models);
export const imageGenerationTool={name:"generate_image",description:"使用硅基流动指定生图/图生图/编辑模型。可能按量计费，须由用户明确授权，allow_paid=true。可直接附上用户授权的非敏感 JPEG/PNG Base64 原始附件，需 allow_media=true。不发送个人、机密资料或密钥；不公开上传、不自动重试、不自动充值。结果 URL 有效期一小时。长任务首次执行前先检查 tools/list，若 submit_image_job 可用可选择后台模式；同步超时不能确定计费或结果，禁止换新任务重发。",inputSchema:{type:"object",properties:{
 provider:{type:"string",enum:["siliconflow"]},model:{type:"string",enum:ids},prompt:{type:"string",minLength:1,maxLength:4000000},
 references:{type:"array",maxItems:4,items:{type:"object",properties:{mime_type:{type:"string",enum:["image/jpeg","image/png"]},data:{type:"string",description:"用户授权的非敏感附件原始 Base64；不要提供网络 URL 或 Data URI。"}},required:["mime_type","data"],additionalProperties:false}},
 allow_media:{type:"boolean"},allow_paid:{type:"boolean"},image_size:{type:"string",enum:[...senseSizes,...kolorSizes]},negative_prompt:{type:"string",maxLength:4000000},num_inference_steps:{type:"integer",minimum:1,maximum:100},seed:{type:"integer",minimum:0,maximum:9999999999}
},required:["provider","model","prompt","allow_paid"],additionalProperties:false}};
// Public deployments retain their existing budget defaults. Image billing is
// per image, not token based, so do not bypass a deployment's local budget.
export function imageGenerationEnabled(env){
 return validSiliconFlowKey(env.SILICONFLOW_API_KEY)&&env.SILICONFLOW_FREE_CONFIRMED==="true"&&env.SILICONFLOW_PAID_CONFIRMED==="true"&&env.SOLAR_LOCAL_QUOTAS==="off";
}
const allowed=new Set(Object.keys(imageGenerationTool.inputSchema.properties));
export function validateImageGeneration(args,env){
 if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).some(k=>!allowed.has(k))||args.provider!=="siliconflow"||!Object.hasOwn(models,args.model)||args.allow_paid!==true||!validPrompt(args.prompt,env))return null;
 const spec=models[args.model],refs=args.references??[];
 if(!Array.isArray(refs)||refs.length>spec.maxReferences||(spec.editOnly&&!refs.length)||refs.length&&args.allow_media!==true)return null;
 if(Object.hasOwn(args,"allow_media")&&typeof args.allow_media!=="boolean")return null;
 if(Object.hasOwn(args,"negative_prompt")&&(typeof args.negative_prompt!=="string"||(args.negative_prompt&&!validPrompt(args.negative_prompt,env))))return null;
 if(args.num_inference_steps!==undefined&&(!Number.isInteger(args.num_inference_steps)||args.num_inference_steps<1||args.num_inference_steps>100))return null;
 if(args.seed!==undefined&&(!Number.isSafeInteger(args.seed)||args.seed<0||args.seed>9999999999))return null;
 if(args.image_size!==undefined&&!spec.sizes?.includes(args.image_size))return null;
 const images=[];let total=0;
 for(const ref of refs){
  const valid=parseSiriMedia(ref,env);
  if(!valid?.image)return null;
  total+=valid.data.length/4*3-(valid.data.endsWith("==")?2:valid.data.endsWith("=")?1:0);
  if(total>mediaLimits(env).maxBytes)return null;
  images.push({url:"data:"+valid.mimeType+";base64,"+valid.data});
 }
 return {model:args.model,prompt:args.prompt,...(spec.sizes?{image_size:args.image_size??spec.defaultSize}:{}),...(images.length?{images}:{}),...(args.negative_prompt?{negative_prompt:args.negative_prompt}:{}),...(args.num_inference_steps!==undefined?{num_inference_steps:args.num_inference_steps}:{}),...(args.seed!==undefined?{seed:args.seed}:{})};
}
const safeUrl=value=>{
 if(typeof value!=="string"||value.length>8192)return false;
 try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password&&!!u.hostname}catch{return false}
};
// Async storage has a stricter result contract than the synchronous response:
// never fetch the URL, reject local/literal hosts, and clamp stored lifetime
// to one hour from actual dispatch (not one hour from receiving the result).
// Recognizable signed URL deadlines may shorten it still further.
export function asyncImageExpiry(url,admittedAt){
 if(!safeUrl(url)||!Number.isSafeInteger(admittedAt))return null;
 const u=new URL(url),host=u.hostname.toLowerCase();
 if(u.port||u.hash||!host.includes('.')||!/^[a-z0-9.-]+$/.test(host)||/^[0-9.]+$/.test(host)||/(^|\.)(localhost|local|internal|lan|home|localdomain|invalid|test)$/.test(host))return null;
 if(!host.split('.').every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x)))return null;
 let deadline=admittedAt+3600000;
 const q=new Map();for(const [k,v] of u.searchParams){const k2=k.toLowerCase();if(q.has(k2)&&['expires','x-amz-date','x-amz-expires','x-oss-date','x-oss-expires','x-goog-date','x-goog-expires','se'].includes(k2))return null;q.set(k2,v)}
 if(q.has('expires')){const v=q.get('expires');if(!/^\d{10,13}$/.test(v))return null;const n=Number(v);deadline=Math.min(deadline,v.length<=10?n*1000:n)}
 for(const p of ['x-amz','x-oss','x-goog']){
  if(!q.has(p+'-date')&&!q.has(p+'-expires'))continue;
  const date=q.get(p+'-date')??'',secs=q.get(p+'-expires')??'';
  if(!/^\d{8}T\d{6}Z$/.test(date)||!/^\d{1,8}$/.test(secs))return null;
  const at=Date.parse(date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6,8)+'T'+date.slice(9,11)+':'+date.slice(11,13)+':'+date.slice(13,15)+'Z');
  if(!Number.isFinite(at)||new Date(at).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'')!==date)return null;deadline=Math.min(deadline,at+Number(secs)*1000)
 }
 if(q.has('se')){const n=Date.parse(q.get('se'));if(!Number.isFinite(n))return null;deadline=Math.min(deadline,n)}
 return Number.isSafeInteger(deadline)&&deadline>Date.now()?deadline:null;
}
export async function generateImage(payload,env,fetcher,signal){
 const model=payload.model,provider="SiliconFlow",traceId=crypto.randomUUID();
 const fail=(code,httpStatus)=>({ok:false,code,model,provider,trace_id:traceId,...(httpStatus?{http_status:httpStatus}:{})});
 let res;
 try{res=await fetcher("https://api.siliconflow.cn/v1/images/generations",{method:"POST",redirect:"error",...(signal?{signal}:{}),headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.SILICONFLOW_API_KEY.trim(),"X-Trace-Id":traceId},body:JSON.stringify(payload)})}
 catch{return fail("IMAGE_REQUEST_FAILED_NO_RETRY")}
 if(!res.ok){try{await res.body?.cancel()}catch{}return fail("IMAGE_HTTP_ERROR",res.status)}
 let data;try{data=await readBoundedJson(res,65536)}catch{return fail("IMAGE_INVALID_RESPONSE")}
 if(data?.error||!Array.isArray(data?.images)||data.images.length!==1||!safeUrl(data.images[0]?.url))return fail("IMAGE_INVALID_RESPONSE");
 return {ok:true,model,provider,trace_id:traceId,images:[{url:data.images[0].url}],expires_in_seconds:3600};
}

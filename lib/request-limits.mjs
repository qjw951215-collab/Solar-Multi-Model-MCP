// Finite transport/memory limits, not a model context or inference quota.
// Cloudflare isolates have 128 MiB shared memory; buffered JSON, Base64 and
// provider request copies require a lower explicit aggregate admission bound.
export const MiB=1024*1024;
export const DEFAULT_PROMPT_CHARS=2000000;
export const MAX_CROSS_CHECK_MODELS=64;
function integer(env,key,floor,ceiling,fallback){
 const raw=env[key];
 if(typeof raw!=="string"||!/^\d+$/.test(raw))return fallback;
 const n=Number(raw);return Number.isSafeInteger(n)&&n>=floor&&n<=ceiling?n:fallback;
}
export const maxPromptChars=(env={})=>integer(env,"SOLAR_TEXT_MAX_CHARS",1,4000000,DEFAULT_PROMPT_CHARS);
export const maxTextBody=(env={})=>integer(env,"SOLAR_TEXT_BODY_MAX_BYTES",1024,16*MiB,8*MiB);
export function mediaLimits(env={}){
 return {maxBytes:integer(env,"SOLAR_MEDIA_MAX_BYTES",1024,12*MiB,8*MiB),
  maxDimension:integer(env,"SOLAR_IMAGE_MAX_DIMENSION",1,8192,4096),
  maxPixels:integer(env,"SOLAR_IMAGE_MAX_PIXELS",1,40000000,16777216)};
}
export function maxMcpBody(env={}){
 return Math.min(20*MiB,maxTextBody(env)+4*Math.ceil(mediaLimits(env).maxBytes/3)+4096);
}
export const maxSiriBody=maxMcpBody;
export class RequestBodyError extends Error{
 constructor(code){super(code);this.code=code;this.status=code==="BODY_TOO_LARGE"?413:400}
}
export async function readBoundedJson(request,maxBytes,{withSize=false}={}){
 const len=request.headers.get("content-length");
 if(len!==null&&Number(len)>maxBytes)throw new RequestBodyError("BODY_TOO_LARGE");
 const reader=request.body?.getReader();
 if(!reader)throw new RequestBodyError("INVALID_JSON");
 const decoder=new TextDecoder("utf-8",{fatal:true});let raw="",size=0;
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;
   if(size>maxBytes)throw new RequestBodyError("BODY_TOO_LARGE");
   raw+=decoder.decode(value,{stream:true});
  }
  const body=JSON.parse(raw+decoder.decode());return withSize?{body,size}:body;
 }catch(e){
  try{void reader.cancel().catch(()=>{})}catch{}
  if(e instanceof RequestBodyError)throw e;
  throw new RequestBodyError("INVALID_JSON");
 }finally{reader.releaseLock()}
}
// Bound in-flight model requests without reducing the caller's target set.
export async function mapBounded(items,limit,fn){
 const result=Array(items.length);let next=0;
 await Promise.all(Array.from({length:Math.min(items.length,Math.max(1,limit))},async()=>{
  for(;;){const i=next++;if(i>=items.length)return;result[i]=await fn(items[i],i)}
 }));
 return result;
}

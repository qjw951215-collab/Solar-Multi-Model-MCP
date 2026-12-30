// Common private media capability. Authenticated explicit media requests are
// validated in memory; never persist media, place it in prompt text or log it.
// The dispatch marker is trusted and minted only after explicit consent.
export const INTERNAL_SIRI_REQUEST=Symbol("solar-siri-request");
export const INTERNAL_SIRI_MEDIA=Symbol("solar-private-siri-media");
export const INTERNAL_MEDIA_RESERVE=Symbol("solar-private-media-token-reservation");
import {mediaLimits,maxSiriBody} from "./request-limits.mjs";
import {sfDocumentedMediaTypes} from "./siliconflow-transport.mjs";
import {paidSF} from "./siliconflow.mjs";
export const MAX_MEDIA_BYTES=mediaLimits().maxBytes;
export const MAX_SIRI_BODY=maxSiriBody();
export const MEDIA_MIME_TYPES=Object.freeze(["image/jpeg","image/png","application/pdf","audio/mpeg","audio/mp4","audio/wav","video/mp4"]);
const types=new Set(MEDIA_MIME_TYPES);
const magic=(b,offset,values)=>values.every((v,i)=>b.charCodeAt(offset+i)===v);
const ascii=(b,offset,s)=>b.slice(offset,offset+s.length)===s;
function dimensions(b,type){
 if(type==="image/png"){
  if(b.length<24||!magic(b,0,[137,80,78,71,13,10,26,10])||!ascii(b,12,"IHDR"))return null;
  const u32=i=>b.charCodeAt(i)*16777216+b.charCodeAt(i+1)*65536+b.charCodeAt(i+2)*256+b.charCodeAt(i+3);
  return [u32(16),u32(20)];
 }
 if(!magic(b,0,[255,216,255]))return null;
 for(let i=2;i+8<b.length;){
  if(b.charCodeAt(i++)!==255)return null;
  while(b.charCodeAt(i)===255)i++;
  const marker=b.charCodeAt(i++);
  if(marker===217||marker===218)return null;
  if(marker===1||marker>=208&&marker<=215)continue;
  const len=b.charCodeAt(i)*256+b.charCodeAt(i+1);
  if(len<2||i+len>b.length)return null;
  if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&len>=8)
   return [b.charCodeAt(i+5)*256+b.charCodeAt(i+6),b.charCodeAt(i+3)*256+b.charCodeAt(i+4)];
  i+=len;
 }
 return null;
}
export function parseSiriMedia(value,env={}){
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).some(k=>!["mime_type","data"].includes(k)))return null;
 const {mime_type:mimeType,data}=value,limits=mediaLimits(env);
 if(!types.has(mimeType)||typeof data!=="string"||!data.length||data.length>4*Math.ceil(limits.maxBytes/3)||data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))return null;
 const byteLength=data.length/4*3-(data.endsWith("==")?2:data.endsWith("=")?1:0);
 if(byteLength<8||byteLength>limits.maxBytes)return null;
 const image=mimeType.startsWith("image/");
 let bytes;
 // Validate the file header without allocating a duplicate decoded video/PDF.
 // JPEG SOF can occur after metadata, so it alone requires scanning all bytes.
 try{bytes=atob(mimeType==="image/jpeg"?data:data.slice(0,32))}catch{return null}
 if(image){
  const size=dimensions(bytes,mimeType);
  if(!size||size.some(n=>!Number.isSafeInteger(n)||n<1||n>limits.maxDimension)||size[0]*size[1]>limits.maxPixels)return null;
 }else if(mimeType==="application/pdf"&&!ascii(bytes,0,"%PDF-")||
  mimeType==="audio/wav"&&!(ascii(bytes,0,"RIFF")&&ascii(bytes,8,"WAVE"))||
  ["audio/mp4","video/mp4"].includes(mimeType)&&!ascii(bytes,4,"ftyp")||
  mimeType==="audio/mpeg"&&!(ascii(bytes,0,"ID3")||bytes.charCodeAt(0)===255&&(bytes.charCodeAt(1)&224)===224))return null;
 return Object.freeze({mimeType,data,image});
}
export function imagePrompt(prompt,media){
 if(!media)return prompt;
 if(!media.image)throw Error("Image required");
 return [{type:"text",text:prompt},{type:"image_url",image_url:{url:"data:"+media.mimeType+";base64,"+media.data}}];
}
export function sfExplicitImageRoute(route,media){return media?.image===true&&sfDocumentedMediaTypes(paidSF[route]?.[0]).includes("image");}
export function allowedMediaRoute(route,media,paidOnly=false){
 if(sfExplicitImageRoute(route,media))return true; // never inserted into mediaOrder
 if(paidOnly&&(route==="nemotron_super_vl"||route==="claude_sonnet_56"))return media.image;
 return route==="gemini"||route==="cf_llama4"&&media.image;
}
// Image admission reserve is deliberately conservative for bounded 2048px
// inputs; actual provider usage, if returned, settles the same daily ledger.
export const cloudflareImageReserve=16384;

// Vision is a separate capability, not inferred from a text smoke test.
// Managed provider records bind verification to the saved credential;
// deployment-owned environments can explicitly set the corresponding flag.
export function sonnetVisionVerified(env,provider){
 const prefix=provider==="tacklekey"?"TACKLEKEY":provider==="aihubmix"?"AIHUBMIX":null;
 return !!prefix&&env[prefix+"_SONNET_VISION_VERIFIED"]==="true"&&env[prefix+"_VERIFIED_IDS"]?.includes("claude_sonnet_56")===true;
}
export function mediaOrder(paidOnly,image){
 if(!image)return ["gemini"];
 return paidOnly?["claude_sonnet_56","nemotron_super_vl","gemini","cf_llama4"]:["cf_llama4","gemini"];
}

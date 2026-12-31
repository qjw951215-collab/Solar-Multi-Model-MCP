import {validAccessToken} from "./config-schema.mjs";

const enc=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("");
const tokenPattern=/^[a-fA-F0-9]{64}$/;
const keyId=/^[a-f0-9]{32}$/;
async function same(a,b){
 const A=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(String(a??"")))),B=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(String(b??""))));
 return A.reduce((d,x,i)=>d|(x^B[i]),0)===0;
}
const normalized=v=>String(v??"").trim().toLowerCase();
const distinct=async (token,env)=>!await same(normalized(token),normalized(env.MCP_ACCESS_TOKEN))&&!await same(normalized(token),normalized(env.SIRI_ACCESS_TOKEN))&&!await same(normalized(token),normalized(env.SOLAR_WEB_ADMIN_PASSWORD));
// Advanced custom input must itself be a high-quality independently random
// 256-bit value. Pattern checks reject obvious weak inputs; they cannot prove
// randomness and must never replace the default CSPRNG generation.
function customRandomToken(value){
 if(typeof value!=="string"||value.length!==64||!tokenPattern.test(value))return null;
 const v=value.toLowerCase(),counts=new Map();
 for(const c of v)counts.set(c,(counts.get(c)||0)+1);
 if(counts.size<12||Math.max(...counts.values())>12||/(.)\1{7}/.test(v))return null;
 for(let period=1;period<=32;period++)if([...v].every((c,i)=>c===v[i%period]))return null;
 return v;
}
function matchesConfiguredSecret(token,env){
 // Never allow custom pairing keys to reuse an existing administrator,
 // application, cryptographic service, or upstream provider credential.
 return Object.entries(env).some(([name,value])=>typeof value==="string"&&/(?:_KEY|_TOKEN|_SECRET|_PASSWORD)$/.test(name)&&normalized(value)===token);
}
const scopedHash=async token=>hex(await crypto.subtle.digest("SHA-256",enc.encode("xt-dialogue-code-v1:"+token)));
const v2Only=env=>env.XT_CONNECTION_CODE_V2_ONLY==="true";
// Custom content is optional, never a standalone credential. A fresh CSPRNG
// value supplies 256 bits of unpredictability, even for a short chosen text.
async function customContentToken(value){
 if(typeof value!=="string")return null;
 const text=value.trim().normalize("NFC");
 if(!text||[...text].length>128||/[\p{Cc}\p{Cf}]/u.test(text))return null;
 const seed=crypto.getRandomValues(new Uint8Array(32));
 const context=enc.encode("xt-custom-connection-v2:"+text);
 const bytes=new Uint8Array(seed.length+context.length);bytes.set(seed);bytes.set(context,seed.length);
 return hex(await crypto.subtle.digest("SHA-256",bytes));
}

async function legacyDialogueConfigured(env){
 const key=env.SOLAR_DIALOGUE_TOKEN;
 return validAccessToken(env)&&typeof key==="string"&&key.length===64&&tokenPattern.test(key)&&
  !await same(key.toLowerCase(),normalized(env.MCP_ACCESS_TOKEN))&&
  !await same(key.toLowerCase(),normalized(env.SIRI_ACCESS_TOKEN));
}
// A fresh owner can activate XT simply by issuing its own scoped credential.
// Legacy key configuration is independent; no key means the surface is disabled.
export async function dialogueConfigured(env){
 if(!validAccessToken(env))return false;
 if(!v2Only(env)&&await legacyDialogueConfigured(env))return true;
 if(!env.DB)return false;
 try{return Boolean((await env.DB.prepare("SELECT 1 FROM dialogue_connection_codes WHERE revoked_at IS NULL AND format_version >= ? LIMIT 1").bind(v2Only(env)?2:1).all()).results?.[0])}
 catch{return false}
}
// Only called for the dialogue service. A missing schema/storage fails closed
// for issued keys but must not break the independently provisioned legacy key.
export async function dialogueCredentialKind(req,env){
 if(new URL(req.url).pathname!=="/api/dialogue"||!validAccessToken(env))return null;
 const auth=req.headers.get("Authorization")??"";
 if(auth.length!==71||!/^Bearer [a-fA-F0-9]{64}$/.test(auth))return null;
 const token=auth.slice(7);
 if(!v2Only(env)&&await legacyDialogueConfigured(env)&&await same(token,env.SOLAR_DIALOGUE_TOKEN))return "legacy";
 if(!await distinct(token,env)||!env.DB)return null;
 try{
  const row=(await env.DB.prepare("SELECT id FROM dialogue_connection_codes WHERE token_hash=? AND revoked_at IS NULL AND format_version >= ?").bind(await scopedHash(token),v2Only(env)?2:1).all()).results?.[0];
  return row?"issued":null;
 }catch{return null}
}
export async function dialogueAuthorized(req,env){return Boolean(await dialogueCredentialKind(req,env))}

// Connect only to the exact authenticated browser origin; no caller-provided
// URL, userinfo, redirects, query, fragment or non-HTTPS origins.
function endpointForOrigin(origin){
 try{
  if(typeof origin!=="string"||origin.length>512)return null;
  const u=new URL(origin);
  if(u.protocol!=="https:"||u.origin!==origin||u.username||u.password||u.port)return null;
  const host=u.hostname;
  if(!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(host)||/\.(?:localhost|local|internal|lan|home)$/i.test(host))return null;
  return u.origin+"/api/dialogue";
 }catch{return null}
}
function encodeCode(endpoint,token,version){
 let binary="";for(const b of enc.encode(JSON.stringify({endpoint,token})))binary+=String.fromCharCode(b);
 return (version===2?"XT2.":"XT1.")+btoa(binary).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
}
function safeLabel(label){
 if(typeof label!=="string")return null;
 const v=label.trim().normalize("NFC");
 // Do not allow URL, control characters, or an entire raw token in a label.
 return /^[\p{L}\p{N} _.-]{1,40}$/u.test(v)?v:null;
}
const keys=(v,expected)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===expected.length&&expected.every(k=>Object.hasOwn(v,k));
const fail=(reason,status=400)=>({status,body:{ok:false,reason}});
const ok=fields=>({status:200,body:{ok:true,...fields}});

// Caller must independently verify an authenticated owner session and exact
// same origin, and use bounded JSON before invoking this private action.
export async function manageDialogueCodes(env,value,origin){
 const endpoint=endpointForOrigin(origin);
 if(!env.DB)return fail("storage_unavailable",503);
 try{
  if(value?.action==="list"&&keys(value,["action"])){
   const rows=(await env.DB.prepare("SELECT id,label,created_at FROM dialogue_connection_codes WHERE revoked_at IS NULL AND format_version >= ? ORDER BY created_at DESC,id").bind(v2Only(env)?2:1).all()).results??[];
   return ok({configured:await dialogueConfigured(env),can_issue:validAccessToken(env),secure_origin:!!endpoint,codes:rows.map(({id,label,created_at})=>({id,label,created_at}))});
  }
  if(value?.action==="revoke"&&keys(value,["action","id"])&&typeof value.id==="string"&&keyId.test(value.id)){
   // Revocation remains available even without a usable legacy key.
   await env.DB.prepare("UPDATE dialogue_connection_codes SET revoked_at=? WHERE id=? AND revoked_at IS NULL").bind(Date.now(),value.id).run();
   return ok({id:value.id});
  }
  if(value?.action==="issue"&&(keys(value,["action","label","confirmed"])||keys(value,["action","label","confirmed","custom_token"])||keys(value,["action","label","confirmed","custom_content"]))&&value.confirmed===true){
   const label=safeLabel(value.label);
   if(!label)return fail("invalid_label");
   if(!validAccessToken(env))return fail("dialogue_not_configured",503);
   if(!endpoint)return fail("https_origin_required");
   const custom=Object.hasOwn(value,"custom_token"),content=Object.hasOwn(value,"custom_content");
   if(custom&&v2Only(env))return fail("legacy_custom_token_disabled");
   const token=content?await customContentToken(value.custom_content):custom?customRandomToken(value.custom_token):hex(crypto.getRandomValues(new Uint8Array(32)));
   if(!token)return fail(content?"invalid_custom_content":"invalid_custom_token");
   const version=custom?1:2;
   if(matchesConfiguredSecret(token,env)||!await distinct(token,env))return fail(custom?"token_unavailable":"generation_failed",custom?400:503);
   const digest=await scopedHash(token);
   const exists=(await env.DB.prepare("SELECT id FROM dialogue_connection_codes WHERE token_hash=?").bind(digest).all()).results?.[0];
   if(exists)return fail(custom?"token_unavailable":"generation_failed",custom?400:503);
   const id=hex(crypto.getRandomValues(new Uint8Array(16))),created_at=Date.now();
   // Check uniqueness against both active and revoked credentials. A revoked
   // custom token may not be issued again and silently resurrect an old code.
   try{await env.DB.prepare("INSERT INTO dialogue_connection_codes(id,label,token_hash,created_at,format_version) VALUES(?,?,?,?,?)").bind(id,label,digest,created_at,version).run()}
   catch{if((await env.DB.prepare("SELECT id FROM dialogue_connection_codes WHERE token_hash=?").bind(digest).all()).results?.[0])return fail(custom?"token_unavailable":"generation_failed",custom?400:503);throw Error("storage")}

   // Returned exactly once. Subsequent listing/revocation never returns the credential.
   return ok({code:encodeCode(endpoint,token,version),entry:{id,label,created_at}});
  }
  return fail("invalid_request");
 }catch{return fail("storage_unavailable",503)}
}

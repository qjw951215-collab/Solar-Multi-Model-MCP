// Only the owner UI creates a confirmation. Never output the key or digest.
import {createHash,createHmac,timingSafeEqual} from "node:crypto";
import {validSiliconFlowKey} from "./config-schema.mjs";
import {checkSiliconFlowCatalogWithSkills} from "./sf-catalog-auth.mjs";
import {SF_SKILL_MODELS} from "./sf-skills.mjs";
const allIds=Object.values(SF_SKILL_MODELS);
const keyDigest=env=>validSiliconFlowKey(env.SILICONFLOW_API_KEY)?createHash("sha256").update(env.SILICONFLOW_API_KEY.trim(),"utf8").digest("hex"):null;
const canon=ids=>allIds.filter(id=>ids.includes(id));
const distinct=ids=>Array.isArray(ids)&&ids.length>0&&new Set(ids).size===ids.length&&ids.every(x=>allIds.includes(x));
const configured=env=>env.DB&&env.SILICONFLOW_FREE_CONFIRMED==="true"&&keyDigest(env)&&typeof env.MCP_SETTINGS_ENCRYPTION_KEY==="string"&&/^[a-fA-F0-9]{64}$/.test(env.MCP_SETTINGS_ENCRYPTION_KEY);
const sign=(env,digest,time,visible)=>createHmac("sha256",Buffer.from(env.MCP_SETTINGS_ENCRYPTION_KEY,"hex")).update("solar-sf-skill-confirm-v1\n"+digest+"\n"+time+"\n"+visible).digest("hex");
const same=(a,b)=>typeof a==="string"&&typeof b==="string"&&/^[a-f0-9]{64}$/.test(a)&&/^[a-f0-9]{64}$/.test(b)&&timingSafeEqual(Buffer.from(a,"hex"),Buffer.from(b,"hex"));
export function issueSFSkillChallenge(env,skills,now=Date.now()){
 if(!configured(env))return null;
 const models=canon(skills.filter(x=>x.present===true).map(x=>x.model_id));
 if(!models.length)return null;
 const visible=models.join(","),issued_at=String(now);
 return {visible,issued_at,challenge:sign(env,keyDigest(env),issued_at,visible)};
}
function confirmArgs(env,form,now){
 if(!configured(env)||!form||![...form.keys()].every(k=>["visible","issued_at","challenge","models","confirmed"].includes(k))||["visible","issued_at","challenge","confirmed"].some(k=>form.getAll(k).length!==1)||form.get("confirmed")!=="yes")return null;
 const v=form.get("visible"),at=form.get("issued_at"),challenge=form.get("challenge"),selected=form.getAll("models");
 const visible=typeof v==="string"?v.split(","):[];
 if(!distinct(visible)||canon(visible).join(",")!==v||!distinct(selected)||!selected.every(id=>visible.includes(id))||!/^\d{13}$/.test(at))return null;
 const issuedAt=Number(at);
 if(!Number.isSafeInteger(issuedAt)||issuedAt>now||now-issuedAt>=5*60*1000)return null;
 const digest=keyDigest(env);
 if(!same(challenge,sign(env,digest,at,v)))return null;
 return {digest,issuedAt,models:canon(selected)};
}
export async function saveSFSkillConfirmation(env,form,{reload=async()=>env,fetcher=fetch,signal,now=Date.now()}={}){
 const accepted=confirmArgs(env,form,now);
 if(!accepted)return {ok:false,reason:"confirmation_invalid_or_stale"};
 // Stop stale/replayed forms before the provider GETs as well as at the
 // atomic write; the latter still protects against a concurrent owner update.
 try{
  const row=(await env.DB.prepare("SELECT confirmed_at FROM solar_sf_skill_confirmation WHERE id=1").bind().all()).results?.[0];
  if(row&&(!Number.isSafeInteger(row.confirmed_at)||row.confirmed_at>=accepted.issuedAt))return {ok:false,reason:"confirmation_already_replaced"};
 }catch{return {ok:false,reason:"confirmation_storage_unavailable"}}
 // Revalidate actual directory on explicitly confirmed save, never infer price.
 const checked=await checkSiliconFlowCatalogWithSkills(env,fetcher,signal);
 if(!accepted.models.every(model=>checked.skills.some(x=>x.model_id===model&&x.present===true)))return {ok:false,reason:"catalog_not_verified"};
 const fresh=await reload();
 if(!configured(fresh)||!same(accepted.digest,keyDigest(fresh)))return {ok:false,reason:"effective_key_changed"};
 if(signal?.aborted||Date.now()-accepted.issuedAt>=5*60*1000)return {ok:false,reason:"confirmation_invalid_or_stale"};
 try{
  // A stale/replayed confirmation cannot replace a newer owner decision.
  const result=await env.DB.prepare("INSERT INTO solar_sf_skill_confirmation(id,key_sha256,models,confirmed_at) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET key_sha256=excluded.key_sha256,models=excluded.models,confirmed_at=excluded.confirmed_at WHERE excluded.confirmed_at>solar_sf_skill_confirmation.confirmed_at").bind(accepted.digest,JSON.stringify(accepted.models),accepted.issuedAt).run();
  if(Number(result.meta?.changes??result.changes??0)!==1)return {ok:false,reason:"confirmation_already_replaced"};
  return {ok:true,models:accepted.models};
 }catch{return {ok:false,reason:"confirmation_storage_unavailable"}}
}
// Persist a newer disabled tombstone, not a delete: an older signed page
// cannot re-enable skills after revocation, including when env defaults exist.
export async function disableSFSkills(env){
 if(!env.DB)return {ok:false};
 try{
  const now=Date.now(),digest=keyDigest(env)??"0".repeat(64);
  const result=await env.DB.prepare("INSERT INTO solar_sf_skill_confirmation(id,key_sha256,models,confirmed_at) VALUES(1,?,'[]',?) ON CONFLICT(id) DO UPDATE SET key_sha256=excluded.key_sha256,models=excluded.models,confirmed_at=excluded.confirmed_at WHERE excluded.confirmed_at>=solar_sf_skill_confirmation.confirmed_at").bind(digest,now).run();
  return {ok:Number(result.meta?.changes??result.changes??0)===1};
 }catch{return {ok:false}}
}
const disabled=env=>({...env,SOLAR_SF_SKILLS_CONFIRMED_MODELS:"",SOLAR_SF_SKILLS_PRICE_CONFIRMED_AT:undefined,SOLAR_SF_SKILLS_KEY_SHA256:undefined});
export async function loadSFSkillConfirmation(env){
 if(!env.DB)return disabled(env);
 try{
  const row=(await env.DB.prepare("SELECT key_sha256,models,confirmed_at FROM solar_sf_skill_confirmation WHERE id=1").bind().all()).results?.[0];
  if(!row)return env;
  let ids;try{ids=JSON.parse(row.models)}catch{return disabled(env)}
  if(!distinct(ids)||!Number.isSafeInteger(row.confirmed_at)||row.confirmed_at<0||row.confirmed_at>Date.now()||!same(row.key_sha256,keyDigest(env)))return disabled(env);
  return {...env,SOLAR_SF_SKILLS_CONFIRMED_MODELS:canon(ids).join(","),SOLAR_SF_SKILLS_PRICE_CONFIRMED_AT:new Date(row.confirmed_at).toISOString(),SOLAR_SF_SKILLS_KEY_SHA256:row.key_sha256};
 }catch{return disabled(env)}
}

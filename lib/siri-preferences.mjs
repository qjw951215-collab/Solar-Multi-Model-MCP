import {migratedActive} from './verified-providers.mjs';
import {MAX_CROSS_CHECK_MODELS} from "./request-limits.mjs";
import {routes,extraFreeModels,routeAvailability} from "./config-schema.mjs";
import {preferSF,preferredRoute} from "./selection.mjs";
import {loadRoutePreferences} from "./route-preferences.mjs";
export const defaultSiriPreference={mode:"auto",primary:null,reviewers:[]};
const siriProviders=new Set(["groq","cloudflare","orcarouter","openrouter","gemini","siliconflow"]);
// Developer-only AMD/NIM and one-time trials are not eligible for daily Siri.
export function siriSelectable(id,env){
 const r=routes[id];
 return !!r&&preferredRoute(r,env)===r&&(migratedActive(env,id)||siriProviders.has(r.provider)&&!extraFreeModels[id]?.nvidia&&
  (!extraFreeModels[id]?.paid||preferSF(env)));
}
export function parseSiriPreference(value){
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).some(k=>!["mode","primary","reviewers"].includes(k))||!Array.isArray(value.reviewers))return null;
 if(value.mode==="auto")return value.primary===null&&value.reviewers.length===0?{...defaultSiriPreference}:null;
 if(value.mode!=="custom"||typeof value.primary!=="string"||!Object.hasOwn(routes,value.primary)||value.reviewers.length>=MAX_CROSS_CHECK_MODELS||
  value.reviewers.some(id=>typeof id!=="string"||!Object.hasOwn(routes,id))||new Set([value.primary,...value.reviewers]).size!==value.reviewers.length+1)return null;
 return {mode:"custom",primary:value.primary,reviewers:[...value.reviewers]};
}
export async function readSiriPreference(env){
 if(!env.DB)return {...defaultSiriPreference};
 const r=await env.DB.prepare("SELECT config_json FROM siri_preferences WHERE id=1").bind().all();
 const row=r.results?.[0];
 if(!row)return {...defaultSiriPreference};
 const parsed=parseSiriPreference(JSON.parse(row.config_json));
 if(!parsed)throw Error("Invalid Siri configuration");
 return parsed;
}
export async function updateSiriPreference(env,args){
 const parsed=parseSiriPreference(args);
 if(!parsed)return {ok:false,reason:"invalid_siri_setting"};
 if(!env.DB)return {ok:false,reason:"storage_unavailable"};
 try{
  const state=await loadRoutePreferences(env);
  if(parsed.mode==="custom"&&[parsed.primary,...parsed.reviewers].some(id=>!siriSelectable(id,state)||!routeAvailability(state,routes[id]).ownerEnabled))return {ok:false,reason:"siri_model_not_enabled"};
  await env.DB.prepare("INSERT INTO siri_preferences(id,config_json,updated_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET config_json=excluded.config_json,updated_at=excluded.updated_at").bind(JSON.stringify(parsed),Date.now()).run();
  return {ok:true,settings:parsed};
 }catch{return {ok:false,reason:"storage_unavailable"}}
}

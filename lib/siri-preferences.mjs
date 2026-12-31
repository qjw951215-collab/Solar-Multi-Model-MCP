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
// New settings share the existing DB row. Legacy rows retain their old
// semantics until the owner explicitly saves one section for native XT.
export function splitSiriPreference(value){
 const old=parseSiriPreference(value);
 if(old)return {version:2,quick:{...old,reviewers:[]},complex:old,native:{quick:false,complex:false}};
 if(!value||typeof value!=="object"||Array.isArray(value)||value.version!==2||
  Object.keys(value).some(k=>!["version","quick","complex","native"].includes(k)))return null;
 const quick=parseSiriPreference(value.quick),complex=parseSiriPreference(value.complex),native=value.native;
 if(!quick||quick.reviewers.length||!complex||!native||typeof native!=="object"||Array.isArray(native)||
  Object.keys(native).length!==2||typeof native.quick!=="boolean"||typeof native.complex!=="boolean")return null;
 return {version:2,quick,complex,native:{quick:native.quick,complex:native.complex}};
}
async function rawPreference(env){
 if(!env.DB)return null;
 const row=(await env.DB.prepare("SELECT config_json FROM siri_preferences WHERE id=1").bind().all()).results?.[0];
 return row?.config_json??null;
}
export async function readSiriSettings(env){
 const raw=await rawPreference(env);
 const split=splitSiriPreference(raw===null?defaultSiriPreference:JSON.parse(raw));
 if(!split)throw Error("Invalid Siri configuration");
 return split;
}
// Keep the existing accessor/API shape for older consumers.
export async function readSiriPreference(env){
 return (await readSiriSettings(env)).complex;
}
export function siriPreferenceFor(settings,plan){
 return plan.count===1?settings.quick:settings.complex;
}
export async function updateSiriPreference(env,args){
 const section=args&&["quick","complex"].includes(args.section)?args.section:null;
 const candidate=section?Object.fromEntries(Object.entries(args).filter(([key])=>key!=="section")):args;
 const parsed=parseSiriPreference(candidate);
 if(!parsed||section==="quick"&&parsed.reviewers.length)return {ok:false,reason:"invalid_siri_setting"};
 if(!env.DB)return {ok:false,reason:"storage_unavailable"};
 try{
  const state=await loadRoutePreferences(env);
  if(parsed.mode==="custom"&&[parsed.primary,...parsed.reviewers].some(id=>!siriSelectable(id,state)||!routeAvailability(state,routes[id]).ownerEnabled))return {ok:false,reason:"siri_model_not_enabled"};
  // Optimistic compare-and-swap: saving one section cannot overwrite a
  // simultaneous change to the other. A retry only reads/writes settings,
  // never calls a provider.
  for(let attempt=0;attempt<4;attempt++){
   const raw=await rawPreference(state);
   const existing=raw===null?defaultSiriPreference:JSON.parse(raw);
   const split=splitSiriPreference(existing);
   if(!split)throw Error("Invalid Siri configuration");
   let next=parsed;
   if(section){
    next={...split,[section]:parsed,native:{...split.native,[section]:true}};
   }else if(existing.version===2){
    // An old client submitting its whole former setting still updates both
    // branches. It cannot accidentally turn off an explicit native setting.
    next={...split,quick:{...parsed,reviewers:[]},complex:parsed};
   }
   const encoded=JSON.stringify(next),now=Date.now();
   const result=raw===null?
    await state.DB.prepare("INSERT INTO siri_preferences(id,config_json,updated_at) VALUES(1,?,?) ON CONFLICT(id) DO NOTHING").bind(encoded,now).run():
    await state.DB.prepare("UPDATE siri_preferences SET config_json=?,updated_at=? WHERE id=1 AND config_json=?").bind(encoded,now,raw).run();
   if(Number(result.meta?.changes??result.changes)>0)return {ok:true,settings:section?next:parsed};
  }
  return {ok:false,reason:"storage_unavailable"};
 }catch{return {ok:false,reason:"storage_unavailable"}}
}

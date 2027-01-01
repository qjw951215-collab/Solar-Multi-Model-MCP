import {routes,routeStatuses,extraFreeModels} from "./config-schema.mjs";
import {loadRoutePreferences} from "./route-preferences.mjs";
import {readRouteHealth} from "./route-health.mjs";
import {readRouteBudgets,readSharedPaidBudget,canRouteFit} from "./route-budgets.mjs";
import {healthRank,isDuplicate,preferSF,preferredChoices} from "./selection.mjs";
import {INTERNAL_SIRI_MEDIA,INTERNAL_MEDIA_RESERVE,allowedMediaRoute,cloudflareImageReserve} from "./siri-media.mjs";

// Server-only capability. An external MCP caller cannot forge it in JSON.
export const INTERNAL_DIALOGUE_PREFERENCE=Symbol("solar-dialogue-preference");
export const defaultDialoguePreference=Object.freeze({mode:"auto",model:null,fallback:false});
export function parseDialoguePreference(v){
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==3||!Object.hasOwn(v,"mode")||!Object.hasOwn(v,"model")||typeof v.fallback!=="boolean")return null;
 if(v.mode==="auto")return v.model===null&&v.fallback===false?{...defaultDialoguePreference}:null;
 if(v.mode!=="fixed"||typeof v.model!=="string"||!Object.hasOwn(routes,v.model))return null;
 return {mode:"fixed",model:v.model,fallback:v.fallback};
}
export async function readDialoguePreference(env){
 if(!env.DB)throw Error("Dialogue preference storage unavailable");
 const row=(await env.DB.prepare("SELECT config_json FROM dialogue_preferences WHERE id=1").bind().all()).results?.[0];
 if(!row)return {...defaultDialoguePreference};
 const parsed=parseDialoguePreference(JSON.parse(row.config_json));
 if(!parsed)throw Error("Invalid Dialogue configuration");
 return parsed;
}
// Check local readiness, not a live probe. Existing adapters perform the final
// authorization, cost/health guards and actual provider resolution at dispatch.
export function dialogueSelectable(id,statuses,env,prompt="x",media,now=Date.now()){
 const route=routes[id],s=statuses[id];
 if(!route||!s?.ownerEnabled||!s.ready||s.catalogOnly||s.verified===false||isDuplicate(id,env)||healthRank(s,now)>(media?1:2))return false;
 // Developer-evaluation providers may be used through the existing explicit
 // MCP interface, not configured as a daily dialogue default.
 if(["amd","nvidia"].includes(s.provider_id)||extraFreeModels[id]?.nvidia&&!s.paid)return false;
 if(extraFreeModels[id]?.paid&&!preferSF(env))return false;
 if(env.SOLAR_PAID_ONLY==="true"&&!s.paid)return false;
 if(media&&!allowedMediaRoute(id,media,env.SOLAR_PAID_ONLY==="true"))return false;
 return canRouteFit(route,s,prompt,media?{...env,[INTERNAL_MEDIA_RESERVE]:cloudflareImageReserve}:env);
}
export function dialogueSummary(pref,statuses,env,now=Date.now()){
 if(!pref)return null;
 const selectable=Object.keys(routes).filter(id=>dialogueSelectable(id,statuses,env,"x",undefined,now));
 const fixedReady=pref.mode==="fixed"&&selectable.includes(pref.model);
 const auto=preferredChoices(statuses,now,"请介绍量子计算",env).find(r=>pref.mode==="auto"||dialogueSelectable(r.id,statuses,env,"x",undefined,now));
 const effective=fixedReady?pref.model:pref.mode==="auto"||pref.fallback?auto?.id??null:null;
 return {...pref,selectable,effective,effectiveProvider:effective?statuses[effective].provider:null};
}
export async function updateDialoguePreference(env,value){
 const parsed=parseDialoguePreference(value);
 if(!parsed)return {ok:false,reason:"invalid_dialogue_setting"};
 if(!env.DB)return {ok:false,reason:"storage_unavailable"};
 try{
  const now=Date.now(),state=await loadRoutePreferences(env);
  const [health,budgets,paid]=await Promise.all([readRouteHealth(state.DB),readRouteBudgets(state.DB,now,state),readSharedPaidBudget(state)]);
  if(parsed.mode==="fixed"&&!dialogueSelectable(parsed.model,routeStatuses(state,health,now,budgets,paid),state,"x",undefined,now))
   return {ok:false,reason:"dialogue_model_not_available"};
  await state.DB.prepare("INSERT INTO dialogue_preferences(id,config_json,updated_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET config_json=excluded.config_json,updated_at=excluded.updated_at").bind(JSON.stringify(parsed),now).run();
  return {ok:true,settings:parsed};
 }catch{return {ok:false,reason:"storage_unavailable"}}
}

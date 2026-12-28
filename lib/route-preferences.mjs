import {routes, enabledTiers, legacyToolsEnabled} from "./config-schema.mjs";
export async function loadRoutePreferences(env){
 if(!env.DB)throw Error("route preference storage unavailable");
 const [result,panel]=await Promise.all([env.DB.prepare("SELECT route_id,enabled,tier_opt_in FROM route_preferences").bind().all(),env.DB.prepare("SELECT legacy_tools FROM panel_preferences WHERE id=1").bind().all()]);
 const preferences=Object.fromEntries((result.results??[]).filter(r=>Object.hasOwn(routes,r.route_id)).map(r=>[r.route_id,{enabled:r.enabled===1,tierOptIn:r.tier_opt_in===1}]));
 const row=panel.results?.[0];
 return {...env,ROUTE_PREFERENCES:preferences,...(row?{PANEL_LEGACY_TOOLS:row.legacy_tools===1}:{})};
}
export async function updateRoutePreference(env,args){
 if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).some(k=>!["route_id","enabled","confirm_tier"].includes(k))||typeof args.route_id!=="string"||!Object.hasOwn(routes,args.route_id)||typeof args.enabled!=="boolean"||args.confirm_tier!==undefined&&typeof args.confirm_tier!=="boolean")return {ok:false,reason:"invalid_route"};
 const allowed=enabledTiers(env),route=routes[args.route_id],outside=!allowed.has(route.tier);
 if(!allowed.size&&args.enabled)return {ok:false,reason:"invalid_tiers"};
 if(args.enabled&&outside&&args.confirm_tier!==true)return {ok:false,reason:"tier_confirmation_required"};
 if(!env.DB)return {ok:false,reason:"storage_unavailable"};
 try{
  await env.DB.prepare("INSERT INTO route_preferences(route_id,enabled,tier_opt_in,updated_at) VALUES(?,?,?,?) ON CONFLICT(route_id) DO UPDATE SET enabled=excluded.enabled,tier_opt_in=excluded.tier_opt_in,updated_at=excluded.updated_at").bind(route.id,args.enabled?1:0,args.enabled&&outside?1:0,Date.now()).run();
  return {ok:true,route_id:route.id,enabled:args.enabled};
 }catch{return {ok:false,reason:"storage_unavailable"}}
}

export async function updatePanelPreference(env,args){
 if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).length!==1||typeof args.legacy_tools!=="boolean")return {ok:false,reason:"invalid_setting"};
 if(!env.DB)return {ok:false,reason:"storage_unavailable"};
 try{
  await env.DB.prepare("INSERT INTO panel_preferences(id,legacy_tools,updated_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET legacy_tools=excluded.legacy_tools,updated_at=excluded.updated_at").bind(args.legacy_tools?1:0,Date.now()).run();
  return {ok:true,legacy_tools:args.legacy_tools};
 }catch{return {ok:false,reason:"storage_unavailable"}}
}

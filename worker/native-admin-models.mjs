// Native-admin metadata only, invoked by a private named WorkerEntrypoint.
// Separate from public MCP and owner web routes. No inference or secret export.
import {loadProviderSettings} from './provider-settings.mjs';
import {loadRoutePreferences} from '../lib/route-preferences.mjs';
import {readRouteHealth} from '../lib/route-health.mjs';
import {readRouteBudgets,readSharedPaidBudget} from '../lib/route-budgets.mjs';
import {monitorModels} from '../lib/mcp-monitor.mjs';
const E=new TextEncoder(),b64=/^[A-Za-z0-9_-]+$/;
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
const parse=s=>JSON.parse(new TextDecoder().decode(decode(s)));
let pinned;
async function loadPinned(raw){
 if(typeof raw!=='string'||raw.length>1024)throw Error('Invalid pin');
 if(pinned?.raw===raw)return pinned.promise;
 const record={raw,promise:(async()=>{
  const jwk=JSON.parse(raw);
  if(jwk.kty!=='EC'||jwk.crv!=='P-256'||jwk.d||typeof jwk.kid!=='string'||! /^[A-Za-z0-9_-]{43}$/.test(jwk.kid))throw Error('Invalid pin');
  return {kid:jwk.kid,key:await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify'])};
 })()};pinned=record;
 try{return await record.promise}catch(e){if(pinned===record)pinned=undefined;throw e}
}
async function verifyNativeModelProof(env,proof,now,scope,argsHash=null){
 try{
  if(env.JT_NATIVE_MODEL_ADMIN_ENABLED!=='true'||env.MCP_HUB_CLIENT_ID!=='solar'||!env.PUBLIC_ORIGIN||env.PUBLIC_ORIGIN!==env.MCP_HUB_PUBLIC_URL||typeof proof!=='string'||proof.length>2048)return false;
  const a=proof.split('.');if(a.length!==3||a.some(x=>!b64.test(x))||a[0].length>256||decode(a[2]).length!==64)return false;
  const h=parse(a[0]);if(!h||Object.keys(h).length!==3||h.alg!=='ES256'||h.typ!=='jt-native-admin+jwt'||! /^[A-Za-z0-9_-]{43}$/.test(h.kid??''))return false;
  const pin=await loadPinned(env.JT_NATIVE_HUB_PUBLIC_JWK);
  if(h.kid!==pin.kid||!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pin.key,decode(a[2]),E.encode(a[0]+'.'+a[1])))return false;
  const p=parse(a[1]),n=Math.floor(now/1000);
  return !!p&&Object.keys(p).length===(argsHash===null?7:8)&&p.iss===env.MCP_HUB_ISSUER&&p.sub===env.MCP_HUB_OWNER_SUB&&!!env.MCP_HUB_OWNER_SUB&&p.aud==='solar:native-admin'&&p.destination===env.PUBLIC_ORIGIN&&p.scope===scope&&(argsHash===null||p.args_hash===argsHash)&&Number.isSafeInteger(p.iat)&&Number.isSafeInteger(p.exp)&&p.iat<=n&&p.exp>n&&p.exp-p.iat===30;
 }catch{return false}
}
export const authorizeNativeModels=(env,proof,now=Date.now())=>verifyNativeModelProof(env,proof,now,'models:read');
export async function authorizeNativeModelIntent(env,proof,scope,args,now=Date.now()){
 if(env.JT_NATIVE_MODEL_INTENTS_ENABLED!=='true'||!['models:route:prepare','models:route:status'].includes(scope)||!args||typeof args!=='object'||Array.isArray(args))return false;
 const canonical=JSON.stringify(Object.fromEntries(Object.keys(args).sort().map(k=>[k,args[k]])));
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',E.encode(canonical)));
 const hash=btoa(String.fromCharCode(...digest)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 return verifyNativeModelProof(env,proof,now,scope,hash);
}
const states=new Set(['ready','cooldown','disabled_by_owner','disabled_by_tier','unconfigured','not_confirmed','budget_unavailable','budget_exhausted']);
const healthStates=new Set(['ok','auth_error','not_found','rate_limited','upstream_error','request_error']);
const bounded=(v,n)=>typeof v==='string'&&v.length<=n?v:null;
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
export function nativeModelProjection(rows,now=Date.now()){
 if(!Array.isArray(rows)||rows.length>128)throw Error('Invalid model metadata');
 return {source:'configuration_and_local_health_only',as_of:new Date(now).toISOString(),models:rows.map(m=>{
  if(typeof m?.tool!=='string'||! /^[A-Za-z0-9_-]{1,80}$/.test(m.tool))throw Error('Invalid route');
  return {id:m.tool,name:bounded(m.label,120)??m.tool,model:bounded(m.model,200),maker:bounded(m.maker,100),provider:bounded(m.provider,100),provider_id:bounded(m.provider_id,50),state:states.has(m.state)?m.state:'unknown',enabled:m.ownerEnabled===true,configured:m.keyConfigured===true,paid:m.paid===true,health:{status:healthStates.has(m.health?.last_status)?m.health.last_status:null,verifiedAt:count(m.actualVerification?.verified_at),observedAt:count(m.health?.updated_at),errorCode:count(m.health?.last_error_code),cooldownUntil:count(m.health?.cooldown_until)}};
 })};
}
export async function nativeModelsOverview(env,proof,{now=Date.now,load=loadProviderSettings}={}){
 if(!await authorizeNativeModels(env,proof,now()))throw Error('Native overview denied');
 const state=await load(env);if(state.error||!state.env.DB)throw Error('Model metadata unavailable');
 const [preferred,health,budgets,shared]=await Promise.all([loadRoutePreferences(state.env),readRouteHealth(state.env.DB),readRouteBudgets(state.env.DB,now(),state.env),readSharedPaidBudget(state.env)]);
 const result=nativeModelProjection(monitorModels(preferred,health,budgets,shared),now());
 if(env.JT_NATIVE_MODEL_INTENTS_ENABLED==='true'){
  try{
   await state.env.DB.prepare('SELECT 1 FROM native_model_route_intents LIMIT 0').all();
   const revisions=(await state.env.DB.prepare('SELECT route_id,updated_at FROM route_preferences').all()).results??[];
   const map=new Map(revisions.map(r=>[r.route_id,count(r.updated_at)]));
   result.models=result.models.map(m=>({...m,routeIntentAvailable:!map.has(m.id)||map.get(m.id)!==null,revision:map.get(m.id)??null}));
  }catch{/* Fail closed: no new action capability exposed. */}
 }
 return result;
}

// Optional private model administrative detail RPC; independent from the
// public MCP and the existing authenticated model-owner configuration forms.
import {authorizeNativeModels} from './native-admin-models.mjs';
import {loadProviderSettings,publicProviderStatus,providerDefinitions} from './provider-settings.mjs';
import {validAccessToken,routeStatuses,routes} from '../lib/config-schema.mjs';
import {loadRoutePreferences} from '../lib/route-preferences.mjs';
import {readRouteHealth} from '../lib/route-health.mjs';
import {readRouteBudgets,readSharedPaidBudget} from '../lib/route-budgets.mjs';
import {readSiriSettings,siriSelectable} from '../lib/siri-preferences.mjs';
import {readDialoguePreference,dialogueSummary} from '../lib/dialogue-preferences.mjs';
import {readOfficialQuotaSnapshots} from '../lib/official-quota-snapshots.mjs';
import {readSFBalance} from '../lib/sf-balance.mjs';
import {readNativeInvocationHistory} from '../lib/mcp-monitor.mjs';
import {readNativeJobMetadata} from '../lib/async-jobs.mjs';
import {appReleaseRepository,readAppUpdate} from '../lib/app-release.mjs';

const owner='solar-owner';
const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
const routeId=id=>typeof id==='string'&&Object.hasOwn(routes,id)?id:null;
const quiet=async fn=>{try{return await fn()}catch{return null}};
const routeIds=xs=>Array.isArray(xs)?xs.map(routeId).filter(Boolean).slice(0,128):[];
function dialogueView(raw){
 if(!raw)return null;
 return {mode:raw.mode,model:routeId(raw.model),fallback:raw.fallback===true,selectable:routeIds(raw.selectable),effective:routeId(raw.effective)};
}
function siriView(raw,selectable){
 if(!raw)return null;
 const section=s=>({mode:s.mode,primary:routeId(s.primary),reviewers:routeIds(s.reviewers)});
 return {quick:section(raw.quick),complex:section(raw.complex),native:{quick:raw.native.quick===true,complex:raw.native.complex===true},selectable};
}
function providerView(state,health,now){
 return publicProviderStatus(state,health,now).filter(p=>Object.hasOwn(providerDefinitions,p.id)).map(p=>({
  id:p.id,name:providerDefinitions[p.id].label,configured:p.configured===true,enabled:p.enabled===true,managed:p.managed===true,corrupt:p.corrupt===true,updatedAt:count(p.updatedAt)
 })).slice(0,32);
}
// Only numeric official quota metrics with a fixed label vocabulary, not
// arbitrary owner-entered notes. An unsupported format is simply omitted.
const labels=new Set(['总可用余额','账户可用余额','账户余额','官方账户余额','官方余额','可用余额','当前余额','余额','剩余余额','账户累计使用','总消耗','今日已用','已使用','官方日上限','日上限','每日额度','额度上限','配额上限','剩余','剩余额度','剩余次数','剩余配额','请求上限','RPM','TPM','RPD','官方RPM','官方TPM','官方RPD']);
const amount=/^(?:(?:[¥￥$€£]|(?:CNY|USD|EUR) )?-?\d{1,12}(?:,\d{3})*(?:\.\d{1,12})?)(?:\s*\/\s*\d{1,12}(?:,\d{3})*(?:\.\d{1,12})?)?(?:\s*(?:次|点|元|美元|人民币|tokens?|neurons?|requests?|RPM|TPM|RPD))?(?:…|\.\.\.)?$/i;
const safeRows=rows=>Array.isArray(rows)?rows.filter(r=>labels.has(r?.label)&&typeof r.value==='string'&&r.value.length<=60&&amount.test(r.value)).map(r=>({label:r.label,value:r.value})).slice(0,12):[];
function balanceView(snapshots,sf){
 const entries=[];
 for(const [providerId,s] of Object.entries(snapshots??{})){
  if(!['official_api','official_console'].includes(s?.source))continue;
  const rows=safeRows(s.rows);
  if(rows.length)entries.push({providerId,source:s.source,checkedAt:count(s.checkedAt),stale:s.stale===true,rows});
 }
 if(sf){
  const rows=safeRows([{label:'官方账户余额',value:'¥'+sf.balance}]);
  if(rows.length){
   const previous=entries.findIndex(r=>r.providerId==='siliconflow');
   const next={providerId:'siliconflow',source:'official_console',checkedAt:count(sf.checkedAt),stale:sf.stale===true,rows};
   if(previous<0)entries.push(next);else if((next.checkedAt??0)>=(entries[previous].checkedAt??0))entries[previous]=next;
  }
 }
 return entries.slice(0,16);
}
// Expose aggregate XT compatibility/release metadata only. Never select
// credential hashes, human labels, code IDs, raw connection codes, private
// repository names or downloads in the native read-only projection.
async function nativeXtMetadata(env){
 const versionOnly=env.XT_CONNECTION_CODE_V2_ONLY==='true';
 const [overview,release]=await Promise.all([
  quiet(async()=>{const r=(await env.DB.prepare("SELECT count(*) AS n, max(created_at) AS newest FROM dialogue_connection_codes WHERE revoked_at IS NULL AND format_version>=?").bind(versionOnly?2:1).all()).results?.[0];if(!r||count(r.n)===null)return null;return {activeCount:r.n,newestCreatedAt:count(r.newest)}}),
  readAppUpdate(env)
 ]);
 return {source:'local_xt_configuration',connection:{available:overview!==null,activeCount:overview?.activeCount??null,newestCreatedAt:overview?.newestCreatedAt??null,versionOnly,endpointPath:'/api/dialogue'},release:{configured:!!appReleaseRepository(env),manifest:release?{version:release.version,build:release.build,sizeBytes:release.size_bytes}:null}};
}
export async function nativeModelsDetails(env,proof,{now=Date.now,load=loadProviderSettings}={}){
 // Additional independent, disabled-by-default detail switch. A valid
 // read proof never authorizes any provider check/inference or setting write.
 if(env.JT_NATIVE_MODEL_DETAILS_ENABLED!=='true'||!validAccessToken(env)||!await authorizeNativeModels(env,proof,now()))throw Error('Native details denied');
 const t=now(),state=await load(env);
 if(state.error||!state.env.DB)throw Error('Model details unavailable');
 const [preferred,health,budgets,shared,siri,dialogue,official,sf,history,jobs,xt]=await Promise.all([
  loadRoutePreferences(state.env),readRouteHealth(state.env.DB),readRouteBudgets(state.env.DB,t,state.env),readSharedPaidBudget(state.env),
  quiet(()=>readSiriSettings(state.env)),quiet(()=>readDialoguePreference(state.env)),quiet(()=>readOfficialQuotaSnapshots(state.env,t)),quiet(()=>readSFBalance(state.env,t)),
  readNativeInvocationHistory(state.env,owner,t),readNativeJobMetadata(state.env,owner,t),nativeXtMetadata(state.env)
 ]);
 const statuses=routeStatuses(preferred,health,t,budgets,shared);
 const selectable=Object.keys(routes).filter(id=>siriSelectable(id,preferred)&&statuses[id]?.ownerEnabled===true);
 const result={source:'configuration_and_local_history_only',as_of:new Date(t).toISOString(),providers:providerView(state,health,t),
  settings:{dialogue:dialogueView(dialogueSummary(dialogue,statuses,preferred,t)),siri:siriView(siri,selectable)},
  balances:balanceView(official,sf),balancesAvailable:official!==null,history,jobs,xt};
 if(!await authorizeNativeModels(env,proof,now()))throw Error('Native details denied');
 return result;
}

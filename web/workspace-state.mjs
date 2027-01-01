import {displayModelName,compactModelSearch} from './model-display.mjs';
import {modelMaker,makerAliases} from '../lib/model-makers.mjs';
import {modelDisplayState,actualModelVerification,historicalModelVerification,modelVerificationFloor,verificationStale} from './monitor-state.mjs';
export const modelStateTabs=Object.freeze(['state-enabled','state-verified','state-pending']);
export const isModelStateTab=tab=>modelStateTabs.includes(tab);
export const navigationTab=tab=>isModelStateTab(tab)?'overview':tab;
const tabs=new Set(['overview','models','siri','xt','quota','history','settings',...modelStateTabs]);
const aliases={home:'overview',tasks:'siri',task:'siri',balance:'quota',records:'history'};
export function parseTab(url){
 const u=new URL(url,'https://solar.invalid');
 const value=(u.searchParams.get('tab')??u.searchParams.get('page')??u.hash.slice(1)??'').toLowerCase();
 const id=aliases[value]??value;
 return tabs.has(id)?id:'overview';
}
// Homepage pending is a read-only interpretation of the latest matching health
// and event metadata. A route intentionally turned off never needs action.
// Checking/running events are not health evidence; don't let them manufacture or
// clear an issue until a terminal observation arrives.
const issue=(kind,reason,at=0)=>({kind,reason,at});
const fixedIssues={
 unconfigured:'缺少 API 配置',not_confirmed:'使用权限尚未确认',
 budget_exhausted:'预算不足',budget_unavailable:'预算状态未知'
};
const lastFailure={
 rate_limited:'上次限流',auth_error:'上次鉴权失败',
 not_found:'上次模型不存在',upstream_error:'上次上游异常'
};
const providerRefusalReasons={PROVIDER_REGION_RESTRICTED:'供应商地区限制',PROVIDER_QUOTA_REFUSAL:'供应商报告余额或额度不足',PROVIDER_IP_RESTRICTED:'供应商 IP 限制',PROVIDER_MODEL_RESTRICTED:'模型权限受限',PROVIDER_GROUP_RESTRICTED:'供应商分组权限受限',PROVIDER_ACCOUNT_VERIFICATION:'账户验证要求'};
const knownFailure=(e)=>{
 const code=e?.error_code??'';
 if(Object.hasOwn(providerRefusalReasons,code))return providerRefusalReasons[code];
 if(code==='HTTP_429'||code==='PRECHECK_HTTP_429')return '上次限流';
 if(/^(?:PRECHECK_)?HTTP_401$/.test(code))return '上次鉴权失败';
 if(/^(?:PRECHECK_)?HTTP_403$/.test(code))return '上次供应商拒绝 · 原因待核对';
 if(code==='HTTP_404'||code==='PRECHECK_HTTP_404')return '上次模型不存在';
 if(e?.state==='blocked')return '上次请求被拦截';
 return '上次调用失败';
};
export function modelAttention(m,event,now){
 if(m.ownerEnabled!==true||m.state==='disabled_by_owner'||m.state==='disabled_by_tier')return null;
 const h=m.health??{},at=h.updated_at??0;
 // An absolute server timestamp is authoritative. Legacy snapshots may have
 // only a remaining duration; label it as of the observation, not a timer.
 if(m.state==='cooldown'){
  const until=h.cooldown_until;
  if(Number.isFinite(until)&&until>0&&Number.isFinite(now)){
   const seconds=Math.max(0,Math.ceil((until-now)/1000));
   if(seconds>0)return issue('waiting','冷却中 · 约剩余 '+(seconds>=60?Math.ceil(seconds/60)+' 分钟':seconds+' 秒'),at);
   return issue('review',(lastFailure[h.last_status]??'上次失败')+' · 冷却已结束',at);
  }
  return issue('waiting',Number.isFinite(h.cooldown_seconds)&&h.cooldown_seconds>0?'冷却中 · 上次读取剩余 '+h.cooldown_seconds+' 秒':'冷却状态待更新',at);
 }
 if(fixedIssues[m.state])return issue('action',fixedIssues[m.state],at);
 if(m.state!=='ready')return issue('action','状态待确认',at);
 if(!m.configured)return issue('action','缺少 API 配置',at);
 const sameEvent=event&&event.tool===m.tool+'_ask'&&event.model===m.model&&event.provider===m.provider&&(event.updated_at??0)>=modelVerificationFloor(m)?event:null;
 const current=sameEvent&&['success','error','blocked'].includes(sameEvent.state)?sameEvent:null;
 if(current?.state==='success'&&current.dispatched===1&&(!m.catalogOnly||actualModelVerification(m)))return verificationStale(current.updated_at,now)?issue('review','历史成功 · 待核对',current.updated_at):null;
 if(sameEvent&&['unknown','interrupted'].includes(sameEvent.state))return issue('review','上次结果未知 · 待核对',sameEvent.updated_at??at);
 if(current&&current.state!=='success'){
  const sameFailure=(current.updated_at??0)===at&&h.last_status&&h.last_status!=='ok';
  const reason=sameFailure&&!/^(?:PRECHECK_)?HTTP_403$/.test(current.error_code??'')&&!Object.hasOwn(providerRefusalReasons,current.error_code??'')?lastFailure[h.last_status]??knownFailure(current):knownFailure(current);
  return issue('review',reason+(reason==='上次限流'&&h.cooldown_until>0&&h.cooldown_until<=now?' · 冷却已结束':' · 待复核'),current.updated_at??at);
 }
 if(h.last_status&&h.last_status!=='ok'||h.consecutive_failures>0){
  const reason=lastFailure[h.last_status]??'上次调用失败';
  return issue('review',reason+(h.last_status==='rate_limited'&&h.cooldown_until>0&&h.cooldown_until<=now?' · 冷却已结束':' · 待复核'),at);
 }
 if(actualModelVerification(m))return verificationStale(at,now)?issue('review','历史成功 · 待核对',at):null;
 if(historicalModelVerification(m))return issue('review','历史实测 · 时间未知',0);
 if(m.catalogOnly||h.last_status!=='ok')return issue('review',m.catalogOnly?'目录已发现 · 尚未验证':'尚未实测 · 待验证',at);
 return verificationStale(at,now)?issue('review','历史成功 · 待核对',at):null;
}
export function modelAttentionSummary(models,latest,now){
 const enabled=models.filter(m=>m.ownerEnabled===true&&m.state!=='disabled_by_owner'&&m.state!=='disabled_by_tier');
 const pending=[],verified=[];
 for(const m of enabled){
  const status=modelAttention(m,latest.get(m.tool),now);
  if(status)pending.push({model:m,...status});else verified.push(m);
 }
 const priority={action:0,waiting:1,review:2};
 pending.sort((a,b)=>priority[a.kind]-priority[b.kind]||b.at-a.at||a.model.tool.localeCompare(b.model.tool));
 return {enabled:enabled.length,verified:verified.length,pending,enabledModels:enabled,verifiedModels:verified};
}
// Present a single snapshot's exact mutually exclusive verified/pending
// subsets without reclassifying rows or inventing a fresh health probe.
export function modelStateRows(summary,tab,query=''){
 const issues=new Map(summary.pending.map(p=>[p.model.tool,p]));
 const models=tab==='state-pending'?summary.pending.map(p=>p.model):tab==='state-verified'?summary.verifiedModels:tab==='state-enabled'?summary.enabledModels:[];
 return models.filter(m=>tab==='state-pending'||matchesModel(modelRowVM(m),{query})).map(model=>{
  const issue=issues.get(model.tool);
  if(!issue)return {model,kind:'verified',badge:'已验证可用',reason:model.catalogOnly&&actualModelVerification(model)?'真实调用成功 · 未单独后台短答':historicalModelVerification(model)?'历史后台实测通过 · 未重新探测':''};
  const unverified=issue.reason==='目录已发现 · 尚未验证'||issue.reason==='尚未实测 · 待验证';
  return {model,kind:issue.kind,badge:issue.kind==='waiting'?'等待':issue.kind==='action'?'需处理':unverified?'待验证':'待复核',
   reason:unverified?(model.catalogOnly?'仅目录收录':'尚未实测'):issue.reason.replace(/ · 待复核$/,'')};
 });
}
export function modelRowVM(m,e,healthEvent=e,now){
 const maker=m.maker??modelMaker(m.tool);
 const displayed=modelDisplayState(m,e,now);
 const state=m.catalogOnly&&m.state==='ready'&&!actualModelVerification(m)&&displayed==='已就绪 · 未实测'?'待实测 · 目录已发现':displayed;
 const tone=state==='已验证可用'?'healthy':m.state==='cooldown'||state.includes('失败')||state.includes('拦截')?'caution':'';
 const name=displayModelName(m);
 const search=[name,m.short,m.model,m.tool,maker??'',makerAliases[maker]??'',m.provider,m.provider==='SiliconFlow'?'硅基流动':''].join(' ').toLowerCase();
 return {attention:!!modelAttention(m,healthEvent,now),tool:m.tool,name,maker:maker??'开发者未确认',provider:m.provider,state,tone,ownerEnabled:m.ownerEnabled,configured:!!m.keyConfigured,paid:!!m.paid,warning:!!m.budget?.warning&&!m.budget?.exhausted,search};
}
export function sameRowVM(a,b){return a===b||Object.keys(a).every(k=>a[k]===b[k]);}
export function matchesModel(row,{query='',group='all',provider='',availability='',billing=''}={}){
 return (!query||(row.search.includes(query.trim().toLowerCase())||compactModelSearch(row.name).includes(compactModelSearch(query.trim()))))&&
 (!provider||row.provider===provider)&&(!billing||(billing==='paid')===row.paid)&&
 (group==='all'||(group==='primary')===!!row.ownerEnabled)&&
 (!availability||(availability==='ready'?row.ownerEnabled===true&&!row.attention&&row.state!=='已关闭'&&row.state!=='未启用':availability==='off'?!row.ownerEnabled:row.attention));
}

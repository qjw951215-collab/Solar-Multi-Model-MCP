"use client";
import {version as releaseVersion} from "../package.json";
import {tideRibbonPath} from "../lib/web-brand.mjs";
import {memo,useEffect,useState,useMemo,useCallback,useRef,useSyncExternalStore} from "react";
import {failures} from "../lib/paid-chat.mjs";
import {clientLabels,displayClient} from "../lib/client-display.mjs";
import {brandUri,brandFallbackUri,brandInitials,modelMarks,providerMark,clientMark} from "./brand-marks.mjs";
import {routes} from "../lib/config-schema.mjs";
import {modelGroups,orbitPrimary,orbitFleet} from "../lib/orbit-primary.mjs";
import {mergeMonitorSnapshot,actualActiveAttempts,observedActive,modelDisplayState,summaryInterval,liveInterval,pollMode,monitorNeedsSummary,QUOTA_INTERVAL,QUOTA_SNAPSHOT_INTERVAL,mergeQuotaOfficialSnapshots,quotaCacheFresh,quotaClock,dashboardChanged,createMonitorClock} from "./monitor-state.mjs";
import {fixedQuotaRows} from "./quota-reset.mjs";
import {quotaPresentation,quotaOrder} from "./quota-display.mjs";
import {displayModelName,displayEventModelName,displayTaskModelName} from "./model-display.mjs";
import {modelMaker} from "../lib/model-makers.mjs";
import {modelRowVM,sameRowVM,matchesModel,parseTab,modelAttentionSummary,modelStateRows,isModelStateTab,navigationTab} from "./workspace-state.mjs";
import {PageHeading,SectionHeading,SectionGroup,Surface,Status,RowValue,SearchField} from "./design-system";
import {DialogueConnectionCodePanel} from "./dialogue-connection-codes";
type Budget={usageOnly?:boolean;unlimited?:boolean;utcDay:string;maxCalls:number|null;maxTokens:number|null;calls:number;tokens:number;callsRemaining:number|null;tokensRemaining:number|null;exhausted:boolean;warning:boolean};
type Model={maker?:string|null;catalogOnly?:boolean;tool:string;model:string;label:string;short:string;provider:string;group:string;configured:boolean;keyConfigured?:boolean;ownerEnabled?:boolean;enabledByTier?:boolean;tierOptIn?:boolean;siriSelectable?:boolean;paid?:boolean;tier?:string;state?:string;health?:{cooldown_seconds:number;last_status?:string|null;cooldown_until?:number|null;consecutive_failures?:number;updated_at?:number|null};budget?:Budget};
type Event={billing_uncertain?:boolean;client_family?:string;id:string;tool:string;model:string;provider:string;state:string;started_at:number;updated_at:number;dispatched:number;duration_ms:number|null;input_tokens:number|null;output_tokens:number|null;cost_usd:number|null;error_code:string|null};
type Stats={attempts:number;calls:number;success:number;errors:number;blocked:number;inputTokens:number;outputTokens:number;inputReported:number;outputReported:number;knownCostUSD:number|null;costReported:number};
type OfficialQuotaSnapshot={source:"official_console"|"official_api";checkedAt:number;stale:boolean;rows:{label:string;value:string}[]};
type Quota={billingMode?:"paid"|"free";officialSnapshotWritable?:boolean;officialSnapshot?:OfficialQuotaSnapshot|null;id:string;provider:string;url:string;note:string;state:string;unit?:string;limit?:number;used?:number;remaining?:number;usedTokens?:number|null;reset?:string;zeroDollarLimit?:boolean;local24h?:{calls:number;inputTokens:number|null;outputTokens:number|null}|null;officialRemaining?:null;localPaidBudget?:{available:boolean;unlimited?:boolean;day?:string;dayLeft?:number;monthLeft?:number;pending?:number}};
type QuotaData={providers:Quota[];serverTime:number;receivedAt:number};
type QuotaClockData=Pick<QuotaData,"serverTime"|"receivedAt">;
type TaskRoute={route_id:string;model:string;provider:string;provider_id:string;verified:boolean;sameModelBackup?:string|null};
type TaskProfile={id:string;label:string;primary:TaskRoute|null;backup:TaskRoute|null};
type Snapshot={healthRevision?:string;liveHealthRevision?:string;tasks?:TaskProfile[]|null;view?:string;historyIncluded?:boolean;activeEvents?:Event[];recentCompleted?:Event|null;siliconflowBudgetAvailable?:boolean;sfBalance?:SFBalance|null;siliconflow?:{dailyCost?:number;monthlyCost?:number;unlimited?:boolean;day:string;dayLeft:number;monthLeft:number;pending:number;models:{name:string;calls:number;cost:number}[]};lastClient?:string|null;models:Model[];events:Event[];latest:Event[];stats:Stats;todayStats?:Stats;failureStats?:{count:number;since:number;dayStart:number;nextReset:number};serverTime:number;historyDays:number;settings?:{legacyTools:boolean;serviceTools?:{tools:string[];model_job:boolean;workflow_job:boolean;image_job:boolean;sync_recovery:string;async_recovery:string;scope:string};siri?:SiriSettings|null;siriQuick?:string|null;dialogue?:DialogueSettings|null}};
type DialogueSettings={mode:"auto"|"fixed";model:string|null;fallback:boolean;selectable:string[];effective:string|null;effectiveProvider:string|null};
type SFBalance={balance:string;checkedAt:number;stale:boolean;source:string};
type SiriRouteSettings={mode:"auto"|"custom";primary:string|null;reviewers:string[]};
type SiriSettings=SiriRouteSettings & {quick?:SiriRouteSettings;complex?:SiriRouteSettings;native?:{quick:boolean;complex:boolean}};
type StateTab="state-enabled"|"state-verified"|"state-pending";
type Tab="overview"|"models"|"siri"|"xt"|"quota"|"history"|"settings"|StateTab;
// Use the package release as the single dashboard version source.
const displayVersion=releaseVersion.split(".").slice(0,2).join(".");
const displayBrand=`JT 多模型 ${displayVersion}`;
const tabs:{id:Tab;label:string}[]=[{id:"overview",label:"首页"},{id:"models",label:"模型"},{id:"siri",label:"任务"},{id:"quota",label:"余额"},{id:"history",label:"历史"},{id:"xt",label:"XT 接入"}];
const labels:Record<string,string>={checking:"检查额度",running:"调用中",success:"成功",error:"失败",blocked:"已拦截",interrupted:"结果未知",unknown:"结果未知"};
const colors:Record<string,string>={"SiliconFlow":"#b4a0ff","Google AI Studio":"#82aeff","火山方舟":"#ffc17f","Z.ai":"#cc9aff","Groq":"#6bead9","Cloudflare Workers AI":"#ff9c54","OpenRouter":"#94bed1","OrcaRouter":"#76d6fb","AMD Radeon Cloud":"#ff8297","NVIDIA NIM":"#a2e87a"};
const groups=[{id:"primary",label:"已启用",desc:"可参与调度 · 实际可用性与实测状态如下"},{id:"backup",label:"已关闭",desc:"开启后可参与调度 · 不改变任务的优先顺序"}] as const;
const fmt=(n?:number|null)=>n==null?"—":n.toLocaleString("zh-CN");
const cost=(n?:number|null)=>n==null?"未报告":n===0?"$0":"$"+n.toFixed(8).replace(/0+$/,"");
const duration=(n?:number|null)=>n==null?"—":n<1000?n+" ms":(n/1000).toFixed(2)+" s";
const eventClientLabel=(family?:string)=>family==="admin_probe"?"后台验证":family&&family!=="other"?(clientLabels as Record<string,string>)[family]??"未识别客户端":"未识别客户端";
const clockFormat=new Intl.DateTimeFormat("zh-CN",{hour12:false,hour:"2-digit",minute:"2-digit",second:"2-digit"});
const clock=(n:number)=>clockFormat.format(n);
const refusalLabels:Record<string,string>={PROVIDER_REGION_RESTRICTED:"供应商地区限制",PROVIDER_QUOTA_REFUSAL:"供应商报告额度或余额不足",PROVIDER_IP_RESTRICTED:"供应商 IP 限制",PROVIDER_MODEL_RESTRICTED:"模型权限受限",PROVIDER_GROUP_RESTRICTED:"供应商分组受限",PROVIDER_ACCOUNT_VERIFICATION:"账户验证要求"};
const stateLabel=(e?:Event)=>!e?"暂无记录":refusalLabels[e.error_code??""]??(e.error_code?.startsWith("CHAT_")?(failures[e.error_code.slice(5)]??"响应异常"):e.error_code==="HTTP_401"?"供应商鉴权失败":e.error_code==="HTTP_403"?"供应商访问拒绝":e.error_code==="HTTP_402"?"供应商付款要求":e.error_code==="HTTP_429"?"暂时限流":e.error_code==="HTTP_503"?"暂不可用":e.error_code==="BUDGET_EXHAUSTED"?"预算拦截":e.error_code==="PRECHECK_BLOCKED"?"免费检查拦截":e.error_code?.startsWith("PRECHECK_HTTP_")?"上游检查失败 HTTP "+e.error_code.slice(14):e.error_code==="PRECHECK_NETWORK_ERROR"?"上游检查连接失败":labels[e.state]??e.state);
const active=(e?:Event)=>!!e&&["checking","running"].includes(e.state);
const tierOf=(m:Model)=>m.tier??(routes as Record<string,{tier:string}>)[m.tool]?.tier??"experimental";
const modelState=(m:Model,e?:Event)=>modelRowVM(m,e,e,Date.now()).state;
const makerOf=(m:Model)=>m.maker??modelMaker(m.tool)??"开发者未确认";
const providerTitle=(p:string)=>p==="SiliconFlow"?"硅基流动":p;
const stars=Array.from({length:94},(_,i)=>({cx:(31+i*137.31)%640,cy:(17+i*87.19)%480,r:i%9===0?1.3:.65,opacity:(i%7+2)/16}));
const units:Record<string,string>={requests:"次",points:"点",tokens:"Token",neurons:"Neurons"};
const qfmt=(n?:number|null,u?:string)=>n==null?"—":u==="points"?n.toLocaleString("zh-CN",{maximumFractionDigits:8}):fmt(n);
function Icon({id}:{id:string}){
 const paths:Record<string,React.ReactNode>={
 hub:<><path d="M12 3v18M3 12h18"/><rect x="3" y="3" width="18" height="18" rx="3"/></>,
 settings:<><path d="M3 6h10m4 0h4M3 12h4m4 0h10M3 18h10m4 0h4"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="18" r="2"/></>,
 refresh:<path d="M20 10a8 8 0 1 0-.7 6M20 4v6h-6"/>,
 pause:<path d="M8 5v14M16 5v14" strokeWidth="3"/>,play:<path d="M6 4l13 8-13 8Z"/>,
 overview:<path d="M3 10l9-7 9 7v11h-6v-7H9v7H3z"/>,siri:<path d="M2 12h3l3-6 4 12 4-12 3 6h3"/>,xt:<><rect x="6" y="3" width="10" height="18" rx="2.5"/><path d="M10 17h2m6-9 4-4m-4 0h4v4"/></>,models:<><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,quota:<><rect x="3" y="6" width="17" height="12" rx="3"/><path d="M22 10v4M7 10v4m4-4v4m4-4v4"/></>,history:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>};
 return <svg className="nav-icon" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[id]}</svg>;
}
// The badge is decorative beside a readable label. Provider and model marks
// remain distinct even when a third-party router serves the model.
function useBrandImage(mark:string|null){
 const [retry,setRetry]=useState<{mark:string|null;uri:string|null}|null>(null);
 const current=useRef(mark);current.current=mark;
 const known=retry?.mark===mark?retry:null;
 const uri=known?known.uri:brandUri(mark);
 const fail=()=>{
  // Immediately keep the existing initial badge visible while the original
  // exact image is recovered from the same-origin fallback pack.
  setRetry({mark,uri:null});
  if(known||!mark)return;
  void brandFallbackUri(mark).then(recovered=>{if(current.current===mark)setRetry(previous=>previous?.mark===mark?{mark,uri:recovered}:previous)});
 };
 return {uri,fail};
}
function Mark({mark,label="",lazy=false}:{mark:string|null;label?:string;lazy?:boolean}){
 const {uri,fail}=useBrandImage(mark);
 return uri?<img src={uri} onError={fail} alt="" draggable={false} decoding="async" loading={lazy?"lazy":"eager"}/>:<span>{brandInitials(mark,label)}</span>;
}
const BrandBadge=memo(function BrandBadge({provider,route,lit=false,compact=false,lazy=false}:{provider:string;route?:string;lit?:boolean;compact?:boolean;lazy?:boolean}){
 const {main,via}=route?modelMarks(route,provider):{main:providerMark(provider),via:null};
 return <span className={"brand-badge"+(lit?" brand-live":"")+(compact?" brand-compact":"")} aria-hidden="true" data-brand={main??"unknown"} title={provider}><Mark mark={main} label={route?(modelMaker(route)??"AI"):provider} lazy={lazy}/>{via&&<span className="brand-via" data-provider-brand={via}><Mark mark={via} label={provider} lazy={lazy}/></span>}</span>;
});
function VectorBrand({mark,x,y,size,label="",lit=false}:{mark:string|null;x:number;y:number;size:number;label?:string;lit?:boolean}){
 const {uri,fail}=useBrandImage(mark);
 return <g aria-hidden="true" className={lit?"vector-brand brand-live":"vector-brand"} data-brand={mark??"unknown"}><circle cx={x} cy={y} r={size/2+2} fill="#f4f8fb"/>{uri?<image href={uri} onError={fail} x={x-size/2} y={y-size/2} width={size} height={size} preserveAspectRatio="xMidYMid meet"/>:<text x={x} y={y+size*.19} textAnchor="middle" fontSize={size*.58} fontWeight="750" fill="#203446">{brandInitials(mark,label)}</text>}</g>;
}
const quotaChecked=(n:number)=>new Date(n).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false});
function OfficialQuotaEditor({q,onSaved,primaryIndex=-1,inline=false}:{q:Quota;onSaved:(provider:string,snapshot:OfficialQuotaSnapshot)=>void;primaryIndex?:number;inline?:boolean}){
 const old=q.officialSnapshot,[editing,setEditing]=useState(false),[value,setValue]=useState(""),[source,setSource]=useState<OfficialQuotaSnapshot["source"]>("official_console"),[saving,setSaving]=useState(false),[error,setError]=useState("");
 function begin(){setValue(old?.rows.map(r=>r.label+"："+r.value).join("\n")??"");setSource(old?.source??"official_console");setError("");setEditing(true)}
 async function save(e:React.FormEvent){e.preventDefault();setError("");const lines=value.split(/\r?\n/).filter(x=>x.trim());const rows=lines.map(line=>{const at=line.indexOf("：");return {label:at<0?"":line.slice(0,at).trim(),value:at<0?"":line.slice(at+1).trim()}});if(!rows.length||rows.length>12||rows.some(r=>!r.label||!r.value)){setError("请按每行 标签：值 填写，最多12行。");return}setSaving(true);try{const r=await fetch("/api/official-quotas",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({provider:q.id,source,rows})});if(!r.ok)throw Error("无法保存，请检查内容、登录和存储。");const result=await r.json();if(!result.ok||!result.snapshot)throw Error("未确认保存成功");onSaved(q.id,result.snapshot);setEditing(false)}catch(e){setError(e instanceof Error?e.message:"保存失败")}finally{setSaving(false)}}
 return <div className={"official-quota"+(inline?" official-quota-inline":"")}>{!inline&&<div className="official-quota-head"><small>{old?(old.source==="official_console"?"官方控制台":"官方 API")+" · "+(old.stale?"上次核对":"今日核对"):"官方快照 · 待核对"}</small>{old&&<small>{quotaChecked(old.checkedAt)} 北京时间</small>}</div>}
 {old?.rows.map((r,i)=>i===primaryIndex?null:<div className="official-quota-line" key={i}><small>{r.label}</small><b>{r.value}</b></div>)}
 <small>仅记录官方显示的数据，不代表实时剩余；过期记录将保留核对时间。</small>
 {editing?<form className="official-quota-form" onSubmit={save}><label>来源<select value={source} onChange={e=>setSource(e.target.value as OfficialQuotaSnapshot["source"])}><option value="official_console">官方控制台</option><option value="official_api">官方 API</option></select></label><label>每行 标签：值<textarea aria-label={"官方额度记录 — "+q.provider} value={value} onChange={e=>setValue(e.target.value)} rows={5} maxLength={2400} placeholder="每日上限：100 次"/></label><small>仅限已核对的额度数据，请勿填入密钥、账号或其他凭证。</small>{error&&<small role="alert">{error}</small>}<div><button type="button" onClick={()=>setEditing(false)} disabled={saving}>取消</button><button type="submit" disabled={saving}>{saving?"保存中…":"保存官方记录"}</button></div></form>:<button type="button" onClick={begin}>更新官方记录</button>}
 </div>
}
type QuotaMetric={value:string;label:string;status:string;source?:string|null;checkedAt?:number|null;qualifier?:string|null;kind?:string};
function PaidQuotaRow({provider,title=provider,url,metric,children,resetContext}:{provider:string;title?:string;url:string;metric:QuotaMetric;children:React.ReactNode;resetContext?:{q:Quota;clock:QuotaClockData}}){
 const [expanded,setExpanded]=useState(false);
 const fresh=metric.status==="今日已核对"||metric.status==="实时只读";
 const stale=metric.status.includes("待更新")||metric.status.includes("更新失败");
 const label=metric.kind==="balance"?"官方余额":metric.kind==="live"||metric.kind==="remaining"?"官方剩余":metric.kind==="limit"?"官方上限":metric.kind==="rate"?"官方速率":"官方余额未知";
 return <details className="quota-row paid-quota-row" data-quota-provider={provider} onToggle={e=>setExpanded(e.currentTarget.open)}>
 <summary><BrandBadge provider={provider}/><div className="paid-quota-name"><b>{title}</b><small className={fresh?"paid-fresh":stale?"paid-stale":""}>{metric.status}</small><small>{metric.checkedAt!=null?new Date(metric.checkedAt).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false})+" 核对":"尚未核对"}</small></div><div className="paid-quota-value"><strong data-quota-primary data-kind={metric.kind??"balance"}>{metric.value}</strong><small>{label}</small></div><span className="chevron">›</span></summary>
 <div className="quota-detail paid-quota-detail">
 {metric.checkedAt!=null&&<small>核对时间：{quotaChecked(metric.checkedAt)} 北京时间</small>}
 <small>{metric.source??"官方数据待核对"} · {metric.label}{metric.qualifier?" · "+metric.qualifier:""}</small>
 {expanded&&resetContext&&<QuotaResetDetail q={resetContext.q} clock={resetContext.clock}/>}
 {children}<a href={url} target="_blank" rel="noreferrer">官方额度 ↗</a>
 </div></details>
}
function ProviderQuotaCard({q,clock,onSaved,refreshFailed=false}:{q:Quota;clock:QuotaClockData;refreshFailed?:boolean;onSaved:(provider:string,snapshot:OfficialQuotaSnapshot)=>void}){
 const metric=quotaPresentation(q,clock.serverTime),live=q.state==="live"&&metric.kind==="live",unit=units[q.unit??""]??"",local=q.local24h;
 const observed=local&&(local.inputTokens!=null||local.outputTokens!=null)?fmt((local.inputTokens??0)+(local.outputTokens??0))+" Token":"暂无已报告 Token";
 return <PaidQuotaRow provider={q.provider} url={q.url} resetContext={fixedQuotaRows([q],clock.serverTime).length?{q,clock}:undefined} metric={live&&refreshFailed?{...metric,status:"上次读取 · 更新失败"}:metric}>
 {live&&q.limit!=null&&q.limit>0&&<><div className="quota-track" aria-label="剩余额度"><span style={{width:Math.max(0,Math.min(100,100*(q.remaining??0)/q.limit))+"%"}}/></div><small>总额 {qfmt(q.limit,q.unit)} {unit} · 已用 {qfmt(q.used,q.unit)} {unit}</small></>}
 {q.state==="limit_only"&&metric.kind!=="limit"&&q.limit!=null&&<small>官方上限 {qfmt(q.limit,q.unit)} {unit} · 实际剩余以官方为准</small>}
 {q.usedTokens!=null&&<small>账户今日已用 {fmt(q.usedTokens)} Token</small>}
 <small>本 MCP 最近24小时：{observed}{local==null?"":" · "+fmt(local.calls)+" 次调用"}</small>
 <small>{q.note}{q.reset&&!fixedQuotaRows([q],clock.serverTime).length?" · "+q.reset+" 重置":""}</small>
 {q.officialSnapshotWritable&&<OfficialQuotaEditor q={q} onSaved={onSaved}/>}
 </PaidQuotaRow>
}
function FreeQuotaRow({q,onSaved,clock}:{q:Quota;clock:QuotaClockData;onSaved:(provider:string,snapshot:OfficialQuotaSnapshot)=>void}){
 const [expanded,setExpanded]=useState(false),hasReset=fixedQuotaRows([q],clock.serverTime).length>0;
 const live=q.state==="live",unit=units[q.unit??""]??"",local=q.local24h;
 const observed=local&&(local.inputTokens!=null||local.outputTokens!=null)?fmt((local.inputTokens??0)+(local.outputTokens??0))+" Token":"暂无已报告 Token";
 const primary=q.id==="siliconflow"&&q.localPaidBudget?.available&&q.localPaidBudget.dayLeft!=null?"¥"+q.localPaidBudget.dayLeft.toFixed(4):q.id==="siliconflow"&&q.state==="console"?"官方余额未知":live?qfmt(q.remaining,q.unit)+" "+unit:q.state==="limit_only"?qfmt(q.limit,q.unit)+" "+unit:q.state==="unconfigured"?"未配置":q.state==="disabled"?"未启用":q.state==="standby"?"备用":q.state==="pending_live"?"待读取":q.state==="unavailable"?"未知":q.state==="unprotected"?"非零美元限额":"查看官方";
 return <details className="quota-row" data-quota-id={q.id} onToggle={e=>setExpanded(e.currentTarget.open)}>
 <summary><BrandBadge provider={q.provider}/><div><b>{q.provider}</b><small>{q.id==="siliconflow"&&q.localPaidBudget?q.localPaidBudget.unlimited?"按量计费 · 本地无上限":"本地今日预算 · 官方余额未知":live?"实际剩余":q.state==="limit_only"?"已确认上限 · 余额未知":"账户额度"}</small>{q.officialSnapshot&&<small>{q.officialSnapshot.stale?"官方上次核对":"官方今日已核对"}</small>}</div><strong className={live?"quota-live":q.state==="unprotected"?"quota-warn":""}>{primary}</strong><span className="chevron">›</span></summary>
 {live&&q.limit!=null&&q.limit>0&&<div className="quota-track" aria-label="剩余额度"><span style={{width:Math.max(0,Math.min(100,100*(q.remaining??0)/q.limit))+"%"}}/></div>}
 <div className="quota-detail"><small>{live?"总额 "+qfmt(q.limit,q.unit)+" "+unit+" · 已用 "+qfmt(q.used,q.unit):q.state==="limit_only"?"已确认上限 · 实际余额未知":q.state==="console"?"实时余额未开放给本服务":q.state==="pending_live"?"官方实时余额尚待读取":q.state==="unprotected"?"请确认零美元保护，否则禁止调用":q.state==="unavailable"?"未将未知余额显示为 0":""}{q.reset&&!hasReset?" · "+q.reset+" 重置":""}</small>
 {expanded&&hasReset&&<QuotaResetDetail q={q} clock={clock}/>}
 {q.usedTokens!=null&&<small>账户今日已用 {fmt(q.usedTokens)} Token</small>}
  {q.localPaidBudget&&<small>{q.localPaidBudget.unlimited?"本地只记录费用。Siri 付费备用、后台测试和 MCP 点名付费均不设金额上限。":q.localPaidBudget.available?"仅语音备用与后台测试受预算约束（北京时间）：今日剩余 ¥"+(q.localPaidBudget.dayLeft??0).toFixed(4)+" / 0.65 · 本月剩余 ¥"+(q.localPaidBudget.monthLeft??0).toFixed(4)+" / 20 · "+(q.localPaidBudget.pending??0)+" 笔未结算预留":"本地付费预算未知，不能视为有余额。官方账户实际额度未知。"}</small>}
 <small>本 MCP 最近24小时：{observed}{local==null?"":" · "+fmt(local.calls)+" 次调用"}</small>
 <small>{q.note}</small>{q.officialSnapshotWritable&&<OfficialQuotaEditor q={q} onSaved={onSaved}/>}<a href={q.url} target="_blank" rel="noreferrer">官方额度 ↗</a></div>
 </details>;
}
// Calendar countdowns are derived from the most recent server timestamp.
 // Mounted only inside the expanded provider row; no additional polling or inference.
function QuotaResetDetail({q,clock}:{q:Quota;clock:QuotaClockData}){
 const [now,setNow]=useState(()=>quotaClock(clock.serverTime,clock.receivedAt,Date.now()));
 useEffect(()=>{
  const tick=()=>setNow(quotaClock(clock.serverTime,clock.receivedAt,Date.now()));
  tick();const interval=window.setInterval(()=>{if(document.visibilityState==="visible")tick()},1000);
  document.addEventListener("visibilitychange",tick);
  return()=>{clearInterval(interval);document.removeEventListener("visibilitychange",tick)};
 },[clock.serverTime,clock.receivedAt]);
 const reset=fixedQuotaRows([q],now)[0]?.reset;
 if(!reset)return null;
 return <div className="quota-reset-detail" data-reset-provider={q.id}>
  <div className="quota-reset-row">
   <div className="quota-reset-name"><b>每日额度重置</b><time dateTime={new Date(reset.nextAt).toISOString()} title={reset.beijingDate+" "+reset.beijingTime+"（北京时间）"}>北京时间 · 每日 {reset.beijingTime}</time><small>{reset.scope}{q.state==="disabled"?" · 当前不可用":""}</small></div>
   <div className="quota-reset-value"><strong role="timer" aria-live="off">{reset.countdown}</strong><small>距下次重置</small></div>
  </div>
  <small className="reset-disclaimer">{q.id==="google"?"随美国太平洋时区自动调整夏令时。":""}计划重置时间，不代表额度已恢复或模型可用。 <a href={reset.source} target="_blank" rel="noreferrer">官方规则 ↗</a></small>
 </div>;
}
function QuotaPanel({paused,sfSnapshot,sfUsage,sfBudgetAvailable,onSFSave,cache}:{paused:boolean;sfSnapshot:SFBalance|null;sfUsage:Snapshot["siliconflow"];sfBudgetAvailable?:boolean;onSFSave:()=>Promise<unknown>;cache:React.MutableRefObject<QuotaData|null>}){
 const [data,setData]=useState<QuotaData|null>(()=>cache.current),[loading,setLoading]=useState(false),[err,setErr]=useState("");
 const busy=useRef(false),controller=useRef<AbortController|null>(null);
 const refresh=useCallback(async()=>{
  if(busy.current)return;busy.current=true;setLoading(true);
  const req=new AbortController();controller.current=req;let fullFinished=false;
  // On a cold quota page, show local/official saved metadata first. The full
  // read runs in parallel and is the only request that probes official APIs.
  if(!cache.current)void (async()=>{try{
   const r=await fetch("/api/quotas?view=quick",{credentials:"same-origin",cache:"no-store",signal:req.signal});if(!r.ok)return;
   const quick=await r.json();if(!fullFinished&&!req.signal.aborted&&controller.current===req)setData({...quick,receivedAt:Date.now()});
  }catch{/* full response remains authoritative */}})();
  const timeout=setTimeout(()=>req.abort(),15000);
  try{
   const r=await fetch("/api/quotas",{credentials:"same-origin",cache:"no-store",signal:req.signal});if(!r.ok)throw Error(r.status===401?"请先登录":"额度读取失败 "+r.status);
   const v={...await r.json(),receivedAt:Date.now()};fullFinished=true;
   if(!req.signal.aborted){const merged=mergeQuotaOfficialSnapshots(v,cache.current,{newerOnly:true});cache.current=merged;setData(merged);setErr("")}
  }catch(e){if(controller.current===req)setErr(req.signal.aborted?"额度读取超时":e instanceof Error?e.message:"额度读取失败")}
  finally{clearTimeout(timeout);fullFinished=true;req.abort();if(controller.current===req){busy.current=false;controller.current=null;setLoading(false)}}
 },[cache]);
 useEffect(()=>()=>{controller.current?.abort();controller.current=null;busy.current=false},[]);
 useEffect(()=>{if(paused)return;let stop=false,t:ReturnType<typeof setTimeout>,generation=0;async function tick(){const g=++generation;if(stop||document.visibilityState!=="visible")return;if(!quotaCacheFresh(cache.current,Date.now()))await refresh();if(!stop&&g===generation&&document.visibilityState==="visible"){const remaining=QUOTA_INTERVAL-(Date.now()-(cache.current?.receivedAt??0));t=setTimeout(tick,remaining>0?Math.max(1000,remaining):QUOTA_INTERVAL)}}void tick();const visible=()=>{clearTimeout(t);generation++;if(document.visibilityState==="visible")void tick()};document.addEventListener("visibilitychange",visible);return()=>{stop=true;generation++;clearTimeout(t);document.removeEventListener("visibilitychange",visible)}},[paused,refresh,cache]);
 // Only an open, visible, unpaused balance tab observes fresh D1 snapshots.
 // The quick endpoint never queries providers; avoid duplicate full refreshes
 // and do not reset row disclosure/editor state or the full cache age.
 useEffect(()=>{
  if(paused)return;
  let stopped=false,t:ReturnType<typeof setTimeout>,request:AbortController|null=null;
  const schedule=()=>{clearTimeout(t);if(!stopped&&document.visibilityState==="visible")t=setTimeout(tick,QUOTA_SNAPSHOT_INTERVAL)};
  async function tick(){
   if(stopped||document.visibilityState!=="visible"||request)return;
   if(!cache.current||busy.current){schedule();return}
   const req=new AbortController();request=req;
   const timeout=setTimeout(()=>req.abort(),5000);
   try{
    const r=await fetch("/api/quotas?view=quick",{credentials:"same-origin",cache:"no-store",signal:req.signal});
    if(!r.ok)return;
    const v=await r.json();
    if(!stopped&&!req.signal.aborted&&document.visibilityState==="visible"&&cache.current){
     const d=cache.current,next=mergeQuotaOfficialSnapshots(d,v);
     if(next!==d){cache.current=next;setData(next)}
    }
   }catch{/* A quick read does not change the last verified display. */}
   finally{clearTimeout(timeout);if(request===req){request=null;schedule()}}
  }
  const visible=()=>{clearTimeout(t);if(document.visibilityState==="visible"){if(!request)void tick()}else{request?.abort();request=null}};
  schedule();document.addEventListener("visibilitychange",visible);
  return()=>{stopped=true;clearTimeout(t);request?.abort();request=null;document.removeEventListener("visibilitychange",visible)};
 },[paused,cache]);
 const onSaved=(provider:string,snapshot:OfficialQuotaSnapshot)=>{const d=cache.current;if(d){const next={...d,providers:d.providers.map(p=>p.id===provider?{...p,officialSnapshot:snapshot}:p)};cache.current=next;setData(next)}};
 const ordered=data?quotaOrder(data.providers,data.serverTime):[];
 const sf=ordered.find(q=>q.id==="siliconflow");
 const paid=ordered.filter(q=>q.id!=="siliconflow"&&q.billingMode==="paid");
 const showSF=!data||sf?.billingMode==="paid";
 const free=data?[...data.providers].filter(q=>q.billingMode!=="paid").sort((a,b)=>Number(["live","pending_live"].includes(b.state))-Number(["live","pending_live"].includes(a.state))):[];
 return <section className="page-panel" aria-label="额度">
 <PageHeading title="余额" description="官方余额与免费额度分开显示" action={<button disabled={loading} onClick={()=>void refresh()}>{loading?"读取中…":"刷新"}</button>}/>
 {err&&<p className="alert" role="alert">{err}；{data?"下方为上次快照。":"余额未知。"}</p>}
 {(showSF||paid.length>0)&&<><SectionHeading title="付费平台余额" action={<small>每日核对 · 北京时间</small>}/>
 <Surface className="quota-list paid-quota-list">
 {showSF&&<SFBalanceCard snapshot={sfSnapshot} usage={sfUsage} onSaved={onSFSave} quota={sf} onQuotaSaved={onSaved} full/>}
 {paid.map(q=><ProviderQuotaCard key={q.id} q={q} onSaved={onSaved} clock={data!} refreshFailed={!!err||!quotaCacheFresh(data!,Date.now())}/>)}
 </Surface></>}
 {sfBudgetAvailable===false&&<p className="alert">暂时无法读取硅基流动用量。</p>}
 {data?<>{free.length>0&&<><SectionHeading title="免费 API 额度"/><Surface className="quota-list">{free.map(q=><FreeQuotaRow key={q.id} q={q} onSaved={onSaved} clock={data}/>)}</Surface></>}<p className="page-note">更新 {clock(data.serverTime)} · 只读查询，不调用模型。余额不同币种不相加；本地统计不等同官方账单。</p></>:<p className="empty">{loading?"正在读取提供商余额…":"点击刷新额度。"}</p>}
 </section>;
}
function ModelDetail({m,e,onClose,onHistory,onRefresh,onToggle,pending,readOnly=false}:{m:Model;e?:Event;onClose:()=>void;onHistory:()=>void;onRefresh:()=>Promise<unknown>;onToggle:()=>void;pending:boolean;readOnly?:boolean}){
 const b=m.budget,[editing,setEditing]=useState(false),[calls,setCalls]=useState(String(b?.maxCalls??20)),[tokens,setTokens]=useState(String(b?.maxTokens??50000)),[saving,setSaving]=useState(false),[error,setError]=useState("");
 const save=async(ev:React.FormEvent)=>{ev.preventDefault();if(readOnly)return;setSaving(true);setError("");try{
  const r=await fetch("/api/budgets",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({route_id:m.tool,max_calls:Number(calls),max_tokens:Number(tokens)})});
  if(!r.ok)throw Error("无法保存预算，请检查范围。");await onRefresh();setEditing(false);
 }catch(e){setError(e instanceof Error?e.message:"保存失败")}finally{setSaving(false)}};
 return <div className="selected surface"><div className="selected-head"><BrandBadge provider={m.provider} route={m.tool}/><div className="selected-title"><b title={m.model}>{displayModelName(m)}</b><small>{makerOf(m)} · API {providerTitle(m.provider)}</small><small className="selected-model-status">{modelState(m,e)}{m.state==="cooldown"?" · 剩余 "+(m.health?.cooldown_seconds??0)+" 秒":""}</small></div><button aria-label="关闭模型详情" onClick={onClose}>×</button></div>
 <div className="selected-model-id"><small>模型 ID</small><code>{m.model}</code></div><div className="selected-model-id"><small>最近健康记录（非实时探测）</small><small>{m.health?.updated_at?new Date(m.health.updated_at).toLocaleString("zh-CN",{hour12:false}):"无可确认时间"}</small>{(e?.billing_uncertain||e?.state==="unknown"||e?.state==="interrupted")&&<small role="status">上次结果及计费可能未知，请先核对调用记录与供应商，勿重复发送。</small>}</div><div className="selected-stats"><span>上次耗时<strong>{duration(e?.duration_ms)}</strong></span><span>Token<strong>{fmt(e?.input_tokens)} / {fmt(e?.output_tokens)}</strong></span><span>费用<strong>{cost(e?.cost_usd)}</strong></span></div>
 {b&&<section className="budget-detail" aria-label="本地每日预算"><div className="budget-head"><b>{b.usageOnly?"今日用量":"每日保护预算"}</b>{!readOnly&&!b.usageOnly&&<button className="text-button" onClick={()=>{setCalls(String(b.maxCalls??20));setTokens(String(b.maxTokens??50000));setEditing(v=>!v)}}>{editing?"取消":"编辑"}</button>}</div>
 {b.maxCalls==null||b.maxTokens==null?<p>今日已调用 {fmt(b.calls)} 次 · {fmt(b.tokens)} Token · 本地不限次数和每日 Token</p>:<div className="budget-meters"><div><small>调用次数</small><strong>{fmt(b.calls)} / {fmt(b.maxCalls)}</strong><div className={"meter "+(b.warning?"warn":"")}><span style={{width:Math.min(100,b.calls/b.maxCalls*100)+"%"}}/></div></div><div><small>计入 Token</small><strong>{fmt(b.tokens)} / {fmt(b.maxTokens)}</strong><div className={"meter "+(b.warning?"warn":"")}><span style={{width:Math.min(100,b.tokens/b.maxTokens*100)+"%"}}/></div></div></div>}
 {b.warning&&<p className="budget-warning">{b.exhausted?"预算不足，已阻止新调用。":"预算即将用尽。"}</p>}
 <small className="budget-note">UTC 00:00 重新统计 · 实际用量以供应商为准。</small>
 {!readOnly&&editing&&<form className="budget-form" onSubmit={save}><label>每日调用上限<input type="number" min="1" max="1000" required value={calls} onChange={e=>setCalls(e.target.value)}/></label><label>每日 Token 上限<input type="number" min="1" max="2000000" required value={tokens} onChange={e=>setTokens(e.target.value)}/></label><button disabled={saving} type="submit">{saving?"保存中…":"保存预算"}</button></form>}
 {error&&<p className="alert" role="alert">{error}</p>}</section>}
 <div className="detail-actions"><button className="text-button" onClick={onHistory}>查看调用记录 ›</button>{!readOnly&&m.ownerEnabled!==undefined&&<button className="text-button" disabled={pending} onClick={onToggle}>{m.ownerEnabled?"关闭模型":"启用模型"}</button>}</div></div>;
}
function Sky({models,primaryIds,latest,activeByModel,online,selected,choose,recentRoute,center,centerFamily}:{models:Model[];primaryIds:Set<string>;latest:Map<string,Event>;activeByModel:Map<string,Event>;online:boolean;selected:string;choose:(id:string)=>void;recentRoute:string;center:string;centerFamily:string}){
 const lit=(m:Model)=>online&&activeByModel.has(m.tool);
 // Primary planets keep recognizable orbits; other genuine activity gets an outer slot.
 const slots=[[-65,240,164],[-25,248,170],[25,248,170],[65,240,164],[115,240,164],[155,248,170],[205,248,170],[245,240,164]];
 const label=(m:Model)=>{
  const name=displayModelName(m);
  return name.length>14?name.slice(0,13)+"…":name;
 };
 const positions=models.map((m,i)=>{const [deg,rx,ry]=slots[i],a=deg*Math.PI/180;return {...m,x:320+Math.cos(a)*rx,y:239+Math.sin(a)*ry,rad:primaryIds.has(m.tool)?20:15}});
 const live=positions.filter(lit),previous=live.length===0?positions.find(m=>m.tool===recentRoute):undefined;
 const tunnel=(m:typeof positions[number],mode:"live"|"recent")=>{
  const color=colors[m.provider]??"#92c8ff",returning=mode==="recent";
  const outer="M 320 239 L "+m.x+" "+m.y,flow=returning?"M "+m.x+" "+m.y+" L 320 239":outer;
  return <g key={m.tool+"-"+mode} aria-label={(returning?"刚完成响应 ":"实时调用 ")+displayModelName(m)} data-line={mode}>
   <path d={outer} fill="none" stroke={color} strokeWidth="17" strokeLinecap="round" opacity=".14"/>
   <path d={outer} fill="none" stroke="var(--tunnel-glow)" strokeWidth="8" strokeLinecap="round" opacity=".40" className="tunnel-glow"/>
   <path d={outer} fill="none" stroke="var(--tunnel-core)" strokeWidth="3" strokeLinecap="round" opacity=".8"/>
   {<><path d={flow} fill="none" stroke="#edfbff" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="8 14" className={returning?"tunnel-return":"tunnel-flow"}/>{[0,.45,.9].map((delay,i)=><circle key={i} className="orbit-signal" r={i===0?5.6:3.3} fill={i===0?"#fff":"#a2f7ff"} opacity=".95" style={{filter:"drop-shadow(0 0 8px #39dcff)"}}><animateMotion dur="1.55s" begin={delay+"s"} repeatCount={returning?"2":"indefinite"} path={flow}/></circle>)}</>}
   <circle cx={m.x} cy={m.y} r={m.rad+8} stroke="var(--tunnel-core)" strokeWidth="2.5" fill="none" opacity=".85"/>
  </g>;
 };
 return <svg className="sky" viewBox="0 0 640 480" aria-label="太阳系 MCP 模型真实调用连接">
 <defs>
 <radialGradient id="space"><stop stopColor="var(--sky-center)"/><stop offset=".55" stopColor="var(--sky-mid)"/><stop offset="1" stopColor="var(--sky-edge)" stopOpacity="0"/></radialGradient>
 <radialGradient id="sun" cx="48%" cy="32%" r="72%"><stop stopColor="#21394e"/><stop offset=".65" stopColor="#101c30"/><stop offset="1" stopColor="#050b16"/></radialGradient>
 <radialGradient id="sun-glow"><stop stopColor="#67e9ff" stopOpacity=".24"/><stop offset="1" stopColor="#7593ff" stopOpacity="0"/></radialGradient>
 <linearGradient id="core-ring" x1="0%" y1="100%" x2="100%" y2="0%"><stop stopColor="#6579ff"/><stop offset=".55" stopColor="#7ff9f1"/><stop offset="1" stopColor="#e0faff"/></linearGradient>
 <pattern id="sky-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M 24 0 H 0 V 24" fill="none" stroke="var(--orbit)" strokeWidth=".35" opacity=".20"/></pattern>
 {Object.entries(colors).map(([p,c],i)=><radialGradient key={p} id={"planet"+i} cx="28%" cy="20%" r="90%"><stop stopColor={c}/><stop offset=".85" stopColor="#142137"/></radialGradient>)}
 </defs>
 <rect width="640" height="480" fill="url(#space)" /><rect width="640" height="480" fill="url(#sky-grid)" />{stars.map((s,i)=><circle key={i} {...s} fill="var(--star)"/>)}
 {[105,147,185,238].map((r,i)=><ellipse key={i} cx="320" cy="239" rx={r} ry={r*.74} fill="none" stroke="var(--orbit)" strokeWidth={i===3?1.1:.65} strokeOpacity={i===3?".6":".38"} />)}
 <g aria-hidden="true" stroke="var(--orbit)" opacity=".7" fill="none">
  <path d="M24 72V24H72M568 24H616V72M24 408V456H72M568 456H616V408" strokeWidth="1.8"/>
  {Array.from({length:36},(_,i)=>{const a=i*Math.PI/18,r=215,inner=i%3===0?201:208;return <line key={i} x1={320+inner*Math.cos(a)} y1={239+inner*.76*Math.sin(a)} x2={320+r*Math.cos(a)} y2={239+r*.76*Math.sin(a)} strokeWidth={i%3===0?1.7:.8}/>})}
 </g>
 <text x="34" y="43" fill="var(--planet-text)" opacity=".55" fontSize="13" letterSpacing="2.5">LIVE TOPOLOGY</text><text x="606" y="441" textAnchor="end" fill="var(--planet-text)" opacity=".55" fontSize="12" letterSpacing="2">MCP / SIGNAL</text>
 {previous&&tunnel(previous,"recent")}
 {live.map(m=>tunnel(m,"live"))}
 <g className="core-node">
  <circle cx="320" cy="239" r="106" fill="url(#sun-glow)"/>
  <circle cx="320" cy="239" r="75" stroke="url(#core-ring)" strokeOpacity=".32" strokeWidth="1.2" fill="none"/>
  <path d="M320 168 A71 71 0 0 1 391 239 M320 310 A71 71 0 0 1 249 239" stroke="url(#core-ring)" strokeWidth="3" strokeLinecap="round" fill="none" opacity=".9"/>
  <path d="M320 178 L373 208 L373 270 L320 300 L267 270 L267 208 Z" fill="url(#sun)" stroke="url(#core-ring)" strokeWidth="1.8"/>
  <path d="M320 184 L367 211 L367 267 L320 294 L273 267 L273 211 Z" fill="none" stroke="#98e8f8" strokeOpacity=".22" strokeWidth="1"/>
  {clientMark(centerFamily)?<VectorBrand mark={clientMark(centerFamily)} x={320} y={221} size={24}/>:<text x="320" y="222" textAnchor="middle" fill="#91a7bc" fontSize="10" fontWeight="600" letterSpacing="2">CLIENT</text>}
  <text x="320" y={clientMark(centerFamily)?254:248} textAnchor="middle" fill="#efffff" fontSize={center.length>7?15:center.length>5?17:24} fontWeight="800">{center}</text>
  <text x="320" y={clientMark(centerFamily)?273:268} textAnchor="middle" fill="#8de9e5" fontSize="11" fontWeight="600" letterSpacing="3">MCP</text>
 </g>
 {positions.map(m=>{const marks=modelMarks(m.tool,m.provider),e=activeByModel.get(m.tool)??latest.get(m.tool),color=colors[m.provider]??"#a5b5f3",idx=Object.keys(colors).indexOf(m.provider),glow=lit(m),chosen=selected===m.tool;return <g key={m.tool} className="planet" role="button" tabIndex={0} aria-label={displayModelName(m)+" "+modelState(m,e)} aria-pressed={chosen} onClick={()=>choose(m.tool)} onKeyDown={ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();choose(m.tool)}}}><circle cx={m.x} cy={m.y} r="42" fill="transparent"/>{(glow||chosen)&&<circle cx={m.x} cy={m.y} r={m.rad+7} stroke={e?.state==="error"?"#ffaaaa":color} strokeWidth="2" fill="none" className={glow?"planet-pulse":""}/>}<circle cx={m.x} cy={m.y} r={m.rad} stroke={chosen?"white":color} strokeWidth={glow?2:1} fill={idx>=0?"url(#planet"+idx+")":color} opacity={glow||chosen||m.configured?1:.38}/>{m.provider==="Cloudflare Workers AI"&&<ellipse cx={m.x} cy={m.y} rx={m.rad+7} ry="5" fill="none" stroke={color} strokeOpacity=".6" transform={"rotate(-25 "+m.x+" "+m.y+")"}/>}<VectorBrand mark={marks.main} x={m.x} y={m.y} size={m.rad+6} label={m.provider} lit={glow}/>{marks.via&&<VectorBrand mark={marks.via} x={m.x+m.rad*.78} y={m.y+m.rad*.74} size={12} label={m.provider} lit={glow}/>}<text x={m.x} y={m.y+m.rad+24} textAnchor="middle" fontSize={19} textLength={label(m).length>11?132:undefined} lengthAdjust="spacingAndGlyphs" fill="var(--planet-text)" className="planet-label">{label(m)}</text></g>})}
 </svg>;
}
// Polling often changes only serverTime. Keep the same SVG and motion
// elements while all rendered values and their accessible labels match.
const Orbit=memo(Sky,(a,b)=>a.online===b.online&&a.center===b.center&&a.centerFamily===b.centerFamily&&a.selected===b.selected&&
 a.choose===b.choose&&a.recentRoute===b.recentRoute&&a.models.length===b.models.length&&
 a.models.every((m,i)=>m===b.models[i]&&a.primaryIds.has(m.tool)===b.primaryIds.has(m.tool)&&
 a.activeByModel.get(m.tool)===b.activeByModel.get(m.tool)&&a.latest.get(m.tool)===b.latest.get(m.tool)));
function SFBalanceCard({snapshot,usage,onSaved,quota,onQuotaSaved,full=false}:{snapshot:SFBalance|null;usage:Snapshot["siliconflow"];onSaved:()=>Promise<unknown>;quota?:Quota;onQuotaSaved?:(provider:string,snapshot:OfficialQuotaSnapshot)=>void;full?:boolean}){
 const [editing,setEditing]=useState(false),[value,setValue]=useState(""),[saving,setSaving]=useState(false),[notice,setNotice]=useState("");
 const save=async(e:React.FormEvent)=>{
  e.preventDefault();setSaving(true);setNotice("");
  try{
   const r=await fetch("/api/sf-balance",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({balance:value.trim()})});
   if(!r.ok)throw Error("无法保存余额，请填写官方控制台显示的金额");
   if(!await onSaved())throw Error("余额已记录，请刷新确认显示");
   setEditing(false);setNotice("余额已更新");
  }catch(e){setNotice(e instanceof Error?e.message:"保存失败")}finally{setSaving(false)}
 };
 const date=snapshot?new Date(snapshot.checkedAt).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false}):"";
 const local=(v?:number)=>v==null?"—":"¥"+v.toFixed(5);
 const editor=<>
 <details className="sf-update" open={editing} onToggle={e=>setEditing(e.currentTarget.open)}><summary>记录官方余额</summary><form onSubmit={save}><label>官方显示余额（人民币）<input aria-label="官方显示余额（人民币）" inputMode="decimal" placeholder="12.3456…" value={value} onChange={e=>setValue(e.target.value)} required/></label><button type="submit" disabled={saving}>{saving?"保存中…":"保存余额快照"}</button></form></details>
 {notice&&<p role="status">{notice}</p>}</>;
 const spend=<>
 <div className="sf-spend"><div><small>今日 MCP 费用预估</small><b>{local(usage?.dailyCost)}</b></div><div><small>本月 MCP 费用预估</small><b>{local(usage?.monthlyCost)}</b></div></div>
 <small>费用含未结算预留，仅本 MCP 记录；不等同于官方余额或账单。</small></>;
 if(full)return <PaidQuotaRow provider="SiliconFlow" title="硅基流动" url="https://cloud.siliconflow.cn/me/expensebill" metric={{value:snapshot?"¥"+snapshot.balance:"待查询",label:"官方账户余额快照",status:snapshot?(snapshot.stale?"上次记录 · 今日待更新":"今日已核对"):"待查询",checkedAt:snapshot?.checkedAt,source:snapshot?"官方控制台":null,kind:snapshot?"balance":"unknown"}}>
 {spend}
 {usage?.models?.length>0&&<details className="spend quota-sf-breakdown"><summary><div><b>本月预估费用明细</b><small>按用量估算，非账户余额</small></div><strong>{local(usage.monthlyCost)}</strong><span className="chevron">›</span></summary><div className="quota-detail">{usage.models.map(m=><div className="spend-row" key={m.name}><span>{m.name}</span><small>{m.calls} 次</small><b>¥{m.cost.toFixed(5)}</b></div>)}<small>含 {usage.pending} 笔预留，以官方账单为准。</small></div></details>}
 {quota?.localPaidBudget&&<small>{quota.localPaidBudget.unlimited?"本地只记录费用，不设本地消费上限；官方余额以平台为准。":quota.localPaidBudget.available?"本地语音及后台剩余预算：今日 ¥"+(quota.localPaidBudget.dayLeft??0).toFixed(4)+"，本月 ¥"+(quota.localPaidBudget.monthLeft??0).toFixed(4):"本地付费预算暂不可读，不视为有余额。"}</small>}
 <div className="official-quota"><div className="official-quota-line"><small>官方账户余额</small><b>{snapshot?"¥"+snapshot.balance:"待查询"}</b></div><small>仅记录官方显示的数据，不代表实时剩余。</small>{editor}</div>
 {quota?.officialSnapshotWritable&&onQuotaSaved&&<OfficialQuotaEditor q={quota} onSaved={onQuotaSaved}/>}
 </PaidQuotaRow>;
 return <section className="surface sf-balance ds-overview-balance" aria-label="硅基流动额度">
 <div className="ds-balance-hero"><BrandBadge provider="SiliconFlow"/><div><b>硅基流动</b><small>{snapshot?(snapshot.stale?"官方上次核对":"今日已核对")+" · 北京时间":"官方余额待查询"}</small></div><strong>{snapshot?"¥"+snapshot.balance:"待查询"}</strong></div>
 <details className="ds-balance-more"><summary>余额详情与更新 <span className="chevron">›</span></summary>
 {snapshot&&<small>核对时间：{date}（北京时间）</small>}{spend}{editor}<a href="https://cloud.siliconflow.cn/me/expensebill" target="_blank" rel="noreferrer">官方余额 ↗</a>
 </details></section>;
}

function SiriPanel({config,section,native,models,onSaved}:{config:SiriRouteSettings|null;section:"quick"|"complex";native:boolean;models:Model[];onSaved:()=>Promise<unknown>}){
 const quick=section==="quick",title=quick?"语音问答":"复杂问题";
 const [mode,setMode]=useState(config?.mode??"auto"),[main,setMain]=useState(config?.primary??""),[reviewers,setReviewers]=useState<string[]>(quick?[]:config?.reviewers??[]),[saving,setSaving]=useState(false),[notice,setNotice]=useState(""),[reviewSearch,setReviewSearch]=useState("");
 const configKey=JSON.stringify(config);
 useEffect(()=>{if(config){setMode(config.mode);setMain(config.primary??"");setReviewers(quick?[]:config.reviewers)}},[configKey,quick]);
 const eligible=modelGroups(models.filter(m=>m.siriSelectable===true&&m.ownerEnabled===true)).primary;
 const rows=[...eligible,...models.filter(m=>[main,...reviewers].includes(m.tool)&&!eligible.some(x=>x.tool===m.tool))];
 const label=(m:Model)=>displayModelName(m)+" · "+makerOf(m)+" · API "+providerTitle(m.provider)+(m.paid?" · 付费":"")+(!m.ownerEnabled?" · 已关闭":m.state!=="ready"?" · "+modelState(m):"");
 const reviewerRows=rows.filter(m=>m.tool!==main&&(reviewers.includes(m.tool)||modelRowVM(m).search.includes(reviewSearch.trim().toLowerCase())));
 const canSave=config!==null&&(mode==="auto"||eligible.some(m=>m.tool===main)&&(quick||reviewers.every(id=>id!==main&&eligible.some(m=>m.tool===id))));
 const save=async()=>{
  if(!canSave||saving)return;
  setSaving(true);setNotice("");
  try{
   const body=mode==="auto"?{section,mode:"auto",primary:null,reviewers:[]}:{section,mode:"custom",primary:main,reviewers:quick?[]:reviewers};
   const r=await fetch("/api/siri-settings",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
   if(!r.ok)throw Error(r.status===401?"请重新登录":"无法保存 Siri 设置，请确认模型已启用");
   const snap=await onSaved();if(!snap)throw Error("设置已保存，刷新确认未完成");
   setNotice("已保存，下次"+title+"生效");
  }catch(e){setNotice(e instanceof Error?e.message:"保存失败")}finally{setSaving(false)}
 };
 return <div className="siri-settings" aria-label={title+"设置"}><SectionHeading title={title+"设置"}/>
 {config===null?<p role="status">正在读取 Siri 设置，或设置服务暂未就绪。</p>:<>
 <div className="segmented" role="group" aria-label={title+"模式"}>{(["auto","custom"] as const).map(v=><button key={v} aria-pressed={mode===v} className={mode===v?"segment-active":""} onClick={()=>setMode(v)}>{v==="auto"?"自动选择":"自定义"}</button>)}</div>
 {mode==="auto"&&<SectionGroup title={quick?"问答模型":"主模型与协同验证"}><div className="siri-auto-info"><Icon id="siri"/><div><b>{quick?"自动选择快速模型":"自动匹配协同模型"}</b><small>{quick?"日常语音只调用一条健康线路。":"复杂问题按用途选择主力与不同协同模型。仅输出成功回答。"}</small></div></div></SectionGroup>}
 {mode==="custom"&&<><label>{quick?"问答模型":"主模型"}<select aria-label={quick?"Siri 语音问答模型":"Siri 复杂问题主模型"} value={main} onChange={e=>{setMain(e.target.value);setReviewers(v=>v.filter(id=>id!==e.target.value))}}><option value="">请选择</option>{rows.map(m=><option key={m.tool} value={m.tool} disabled={!eligible.some(v=>v.tool===m.tool)}>{label(m)}</option>)}</select></label>
 {!quick&&<fieldset><legend>协同模型 <small>已选 {reviewers.length} / {eligible.filter(m=>m.tool!==main).length}</small></legend><p>复杂问题调用已选的健康协同模型；主模型暂不可用时，仅从已选健康模型中替代。每条已授权付费线路独立计费。</p><input type="search" aria-label="搜索协同模型" placeholder="搜索协同模型或供应商" value={reviewSearch} onChange={e=>setReviewSearch(e.target.value)}/><div className="siri-choices">{reviewerRows.map(m=><label key={m.tool} className="siri-choice"><BrandBadge provider={m.provider} route={m.tool}/><span><b>{displayModelName(m)}</b><small>{makerOf(m)} · API {providerTitle(m.provider)}{m.paid?" · 付费":""} · {modelState(m)}</small></span><input type="checkbox" checked={reviewers.includes(m.tool)} disabled={!reviewers.includes(m.tool)&&(!eligible.some(v=>v.tool===m.tool))} onChange={e=>setReviewers(v=>e.target.checked?[...v,m.tool]:v.filter(id=>id!==m.tool))}/></label>)}{!reviewerRows.length&&<p className="empty">没有符合条件的协同模型。</p>}</div></fieldset>}</>}
 <Surface className="siri-card"><b>{native?"MCP Siri 设置已独立生效":"保存后独立应用于 MCP Siri"}</b><p>此设置影响 Siri 快捷指令及 XT 的 MCP 模式 Siri，不影响 XT 内文字聊天或 API 直连模式。{native?"":"原生 XT 在首次保存本项前仍沿用 APP 模型设置。"}</p></Surface>
 <button className="primary-button" disabled={!canSave||saving} onClick={()=>void save()}>{saving?"保存中…":"保存"+title+"设置"}</button>{notice&&<p role="status">{notice}</p>}
 </>}
 </div>;
}
function TaskRoutes({tasks,models}:{tasks:Snapshot["tasks"];models:Model[]}){
 const names=useMemo(()=>new Map(models.map(m=>[m.tool,m])),[models]);
 const label=(r:TaskRoute)=>displayTaskModelName(r,names.get(r.route_id));
 const company=(r:TaskRoute)=>names.get(r.route_id)?.maker??modelMaker(r.route_id)??"开发者未确认";
 const describe=(r:TaskRoute)=>company(r)+" · API "+providerTitle(r.provider);
 const state=(r:TaskRoute)=>r.verified?"上次推理已验证":"可选 · 本次未实测";
 const details=(t:TaskProfile)=><div key={t.id} className="task-detail">
 {t.primary&&<div className="task-detail-row"><BrandBadge provider={t.primary.provider} route={t.primary.route_id}/><div><small>当前优先 · {state(t.primary)}</small><b>{label(t.primary)}</b><small>{describe(t.primary)}</small>{t.primary.sameModelBackup&&<small>已验证同款备用线路：{t.primary.sameModelBackup==="aihubmix"?"AIHubMix":t.primary.sameModelBackup}</small>}</div></div>}
 {t.backup?<div className="task-detail-row"><BrandBadge provider={t.backup.provider} route={t.backup.route_id}/><div><small>下一可选模型 · {state(t.backup)}</small><b>{label(t.backup)}</b><small>{describe(t.backup)}</small></div></div>:<small>暂无可选备用模型。</small>}
 </div>;
 if(tasks===undefined)return <p role="status" className="page-note">正在读取任务分工…</p>;
 if(tasks===null)return <p className="page-note">当前部署未启用三家付费任务分工；按当前已授权的模型自动调度。</p>;
 const long=tasks.find(t=>t.id==="long"),translate=tasks.find(t=>t.id==="translate");
 // Keep the compact approved layout when both tasks share a primary, but
 // never conceal different backup policies or future translation recovery.
 const combine=!!long?.primary&&long.primary.route_id===translate?.primary?.route_id&&long.primary.provider_id===translate?.primary?.provider_id;
 return <><SectionHeading title="按用途分配模型" action={<small>自动选择</small>}/><Surface className="task-list">
 {tasks.filter(t=>t.id!=="voice"&&(!combine||t.id!=="translate")).map(t=><details key={t.id} className="task-row"><summary>
 <span className="task-label">{combine&&t.id==="long"?"长文 / 翻译":t.label}</span>
 <div className="task-primary">{t.primary?<><b>{label(t.primary)}</b><small>{describe(t.primary)}</small>{!t.primary.verified&&<small>可选 · 未实测</small>}</>:<b>暂无可用主力</b>}</div>
 <span className="chevron">›</span></summary>
 {combine&&t.id==="long"?<><small className="task-subtitle">长文处理</small>{details(t)}<small className="task-subtitle">翻译</small>{details(translate!)}</>:details(t)}
 <small className="task-detail-note">按当前状态与典型任务预览；实际问题、预算或健康变化可能影响选择。不额外调用模型或自动重试。</small>
 </details>)}
 </Surface><p className="page-note">未启用、冷却、目录未验证及有失败记录的线路不参与此自动分工。点名模型保持独立。</p></>;
}
type AppUpdate={version:string;build:number;download_url:string;sha256:string;size_bytes:number;release_notes:string};
type AppReleaseStatus={app_release_configured:boolean;app_update:AppUpdate|null};
function AppReleasePanel(){
 const [status,setStatus]=useState<AppReleaseStatus|null>(null),[pending,setPending]=useState(true),[notice,setNotice]=useState(""),[confirmed,setConfirmed]=useState(false);
 const [draft,setDraft]=useState({version:"",build:"",download_url:"",sha256:"",size_bytes:"",release_notes:""});
 const fill=(m:AppUpdate|null)=>setDraft(m?{...m,build:String(m.build),size_bytes:String(m.size_bytes)}:{version:"",build:"",download_url:"",sha256:"",size_bytes:"",release_notes:""});
 useEffect(()=>{const c=new AbortController();fetch("/api/app-release",{cache:"no-store",credentials:"same-origin",signal:c.signal}).then(r=>{if(!r.ok)throw Error();return r.json()}).then((v:AppReleaseStatus)=>{setStatus(v);fill(v.app_update)}).catch(()=>{if(!c.signal.aborted)setNotice("暂时无法读取 APP 更新信息，请刷新页面。")}).finally(()=>{if(!c.signal.aborted)setPending(false)});return ()=>c.abort()},[]);
 const save=async(action:"save"|"clear")=>{
  if(!confirmed||pending)return;setPending(true);setNotice("");
  try{
   const body=action==="clear"?{action,confirmed:true}:{action,confirmed:true,manifest:{...draft,build:Number(draft.build),size_bytes:Number(draft.size_bytes)}};
   const r=await fetch("/api/app-release",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
   if(!r.ok)throw Error(r.status===401?"请重新登录。":"未保存，请核对版本、校验值和专用仓库链接。");
   const result=await r.json();setStatus(v=>v?{...v,app_update:result.app_update}:v);fill(result.app_update);setConfirmed(false);setNotice(action==="clear"?"已停止向 APP 提供更新信息。":"更新信息已保存；APP 下次检查时可查看。");
  }catch(e){setNotice(e instanceof Error?e.message:"保存未完成。")}finally{setPending(false)}
 };
 const update=(k:keyof typeof draft,value:string)=>setDraft(v=>({...v,[k]:value}));
 return <><div className="settings-section-title"><SectionHeading title="APP 更新"/></div>
 <Surface className="settings-card app-release-panel">
 <h3>Solar 对话 APP 更新</h3>
 <div className="app-release-summary"><span><small>已确认的发行版本</small><b>{status?.app_update?status.app_update.version+" ("+status.app_update.build+")":status?"暂无":"待读取"}</b></span>{status?.app_update&&<a className="action-link" href={status.app_update.download_url} target="_blank" rel="noopener noreferrer">下载 ›</a>}</div>
 <small>仅提供已审核的发行包地址，仍需自行合法签名安装。不会静默安装或发送 GitHub 凭据。</small>
 <details className="app-release-details"><summary>管理发行版本 <span className="chevron">›</span></summary>
 {!status?.app_release_configured?<p>先在自己的服务私有配置中设置 SOLAR_APP_RELEASE_REPOSITORY（owner/repo），不可复用别人的仓库或口令。</p>:<div className="app-release-fields">
 <label>版本号<input aria-label="APP 发行版本" value={draft.version} placeholder="1.4.0" onChange={e=>update("version",e.target.value)} maxLength={32}/></label>
 <label>构建号<input aria-label="APP 构建号" inputMode="numeric" value={draft.build} onChange={e=>update("build",e.target.value)}/></label>
 <label>GitHub 发行包 HTTPS 地址<input aria-label="APP 下载地址" type="url" autoComplete="off" value={draft.download_url} onChange={e=>update("download_url",e.target.value)} maxLength={512}/></label>
 <label>SHA-256<input aria-label="APP SHA-256" autoComplete="off" value={draft.sha256} onChange={e=>update("sha256",e.target.value)} maxLength={64}/></label>
 <label>发行包大小（字节）<input aria-label="APP 发行包大小" inputMode="numeric" value={draft.size_bytes} onChange={e=>update("size_bytes",e.target.value)}/></label>
 <label>更新说明<textarea aria-label="APP 更新说明" value={draft.release_notes} onChange={e=>update("release_notes",e.target.value)} maxLength={600} rows={3}/></label>
 <label className="release-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>我已核对自己的仓库发行包、CI 校验值和大小。</span></label>
 <button className="primary-button" disabled={!confirmed||pending} onClick={()=>void save("save")}>保存更新信息</button>
 {status.app_update&&<button disabled={!confirmed||pending} onClick={()=>void save("clear")}>撤下更新信息</button>}
 </div>}
 </details>
 {notice&&<p role="status" className="release-notice">{notice}</p>}
 </Surface></>;
}
function DialogueWorkspace({config,models,onSaved,initialOpen=false}:{config:DialogueSettings|null;models:Model[];onSaved:()=>Promise<unknown>;initialOpen?:boolean}){
 const [open,setOpen]=useState(initialOpen),[mode,setMode]=useState<"auto"|"fixed">(config?.mode??"auto"),[main,setMain]=useState(config?.model??""),[fallback,setFallback]=useState(config?.fallback??false),[saving,setSaving]=useState(false),[notice,setNotice]=useState("");
 const preferenceKey=JSON.stringify(config&&[config.mode,config.model,config.fallback]);
 useEffect(()=>{if(config){setMode(config.mode);setMain(config.model??"");setFallback(config.fallback)}},[preferenceKey]);
 const eligible=models.filter(m=>config?.selectable.includes(m.tool));
 const rows=[...eligible,...models.filter(m=>m.tool===main&&!eligible.some(x=>x.tool===m.tool))];
 const effective=models.find(m=>m.tool===config?.effective),selected=models.find(m=>m.tool===main);
 const canSave=!!config&&(mode==="auto"||eligible.some(m=>m.tool===main));
 const save=async()=>{
  if(!canSave)return;setSaving(true);setNotice("");
  try{
   const body=mode==="auto"?{mode:"auto",model:null,fallback:false}:{mode:"fixed",model:main,fallback};
   const r=await fetch("/api/dialogue-settings",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
   if(!r.ok)throw Error(r.status===401?"请重新登录":"无法保存，所选模型可能已不可用");
   if(!await onSaved())throw Error("设置已保存，刷新确认未完成");
   setNotice("已保存 · APP 下次提问生效");
  }catch(e){setNotice(e instanceof Error?e.message:"保存失败")}finally{setSaving(false)}
 };
 return <section className="dialogue-workspace" aria-label="APP 对话模型管理">
 <SectionHeading title="APP 对话" action={<button className="text-button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?"收起":"管理 ›"}</button>}/>
 <Surface className="task-list dialogue-summary">
 <button className="siri-summary-row dialogue-summary-row" onClick={()=>setOpen(v=>!v)} aria-expanded={open}><span><b>{config?.mode==="fixed"?"指定模型":"智能调度"}</b><small>{config?.mode==="fixed"?(config.fallback?"不可用时自动选择":"不可用时停止"):"按当前任务匹配"}</small></span><div><b>{(effective?displayModelName(effective):undefined)??(config?"暂无可用模型":"等待同步")}</b><small>{effective?makerOf(effective)+" · API "+providerTitle(config?.effectiveProvider??effective.provider):"不影响 Siri"}</small></div><span className="chevron">›</span></button>
 </Surface>
 {open&&<Surface className="dialogue-panel">
 {!config?<p role="status">设置暂未就绪，请刷新或重新登录。</p>:<>
 <div className="segmented" role="group" aria-label="APP 对话模式">{(["auto","fixed"] as const).map(v=><button key={v} aria-pressed={mode===v} className={mode===v?"segment-active":""} onClick={()=>{setMode(v);setNotice("")}}>{v==="auto"?"智能调度":"指定模型"}</button>)}</div>
 {mode==="fixed"?<><label className="dialogue-select">指定模型<select aria-label="APP 指定模型" value={main} onChange={e=>setMain(e.target.value)}><option value="">请选择已就绪模型</option>{main&&!rows.some(m=>m.tool===main)&&<option value={main} disabled>已保存的模型暂不可用</option>}{rows.map(m=><option key={m.tool} value={m.tool} disabled={!eligible.some(v=>v.tool===m.tool)}>{displayModelName(m)} · {makerOf(m)} · API {providerTitle(m.provider)}{m.paid?" · 付费":""}{!eligible.some(x=>x.tool===m.tool)?" · 不可用":""}</option>)}</select></label>
 {selected&&<div className="dialogue-choice-detail"><BrandBadge provider={selected.provider} route={selected.tool}/><span><b>{displayModelName(selected)}</b><small>{makerOf(selected)} · API {providerTitle(selected.provider)}{selected.paid?" · 付费":" · 免费"}</small></span></div>}
 <label className="dialogue-fallback"><span><b>不可用时改用智能调度</b><small>包括模型冷却、关闭或不支持附件。只在发起请求前选择，不重复发送失败请求。</small></span><input type="checkbox" checked={fallback} onChange={e=>setFallback(e.target.checked)}/></label>
 </>:<p className="page-note">按文字内容和附件能力选择当前健康模型，保留现有计费和调度规则。上方为日常问答预览。</p>}
 <button className="primary-button" disabled={!canSave||saving} onClick={()=>void save()}>{saving?"保存中…":"保存 APP 设置"}</button>
 <small>仅影响 XT 的 MCP 模式 App 内对话；Siri 使用独立语音设置，不更改其他 MCP 客户端或模型总开关。</small>{notice&&<p role="status">{notice}</p>}
 </>}
 </Surface>}
 </section>;
}
function SiriWorkspace({config,models,quick,onSaved}:{config:SiriSettings|null;models:Model[];quick?:string|null;onSaved:()=>Promise<unknown>}){
 const m=models.find(m=>m.tool===quick);
 const quickConfig=config?.quick??(config?{...config,reviewers:[]}:null),complexConfig=config?.complex??config;
 const complexMain=models.find(m=>m.tool===complexConfig?.primary);
 const [quickOpen,setQuickOpen]=useState(false),[complexOpen,setComplexOpen]=useState(false);
 const allOpen=quickOpen&&complexOpen;
 return <><SectionHeading title="Siri 语音助手" action={<button className="text-button" aria-expanded={allOpen} onClick={()=>{setQuickOpen(!allOpen);setComplexOpen(!allOpen)}}>{allOpen?"全部收起":"全部展开 ›"}</button>}/>
 <Surface className="task-list siri-summary">
 <button className="siri-summary-row" onClick={()=>setQuickOpen(v=>!v)} aria-expanded={quickOpen}><span><b>语音问答</b><small>{m?makerOf(m)+" · API "+providerTitle(m.provider):"未读取可用模型"}</small></span><div><b>{m?displayModelName(m):quick===null?"暂无可用主力":"等待同步"}</b><small>{quickConfig?.mode==="custom"?"自定义":"自动选择"}</small></div><span className="chevron">›</span></button>
 <button className="siri-summary-row" onClick={()=>setComplexOpen(v=>!v)} aria-expanded={complexOpen}><span><b>复杂问题</b><small>主模型与协同验证</small></span><div><b>{complexConfig?.mode==="custom"?((complexMain?displayModelName(complexMain):undefined)??"自定义选择"):"按用途选择"}</b><small>{complexConfig?.mode==="custom"?"协同 "+complexConfig.reviewers.length+" 个":"自动选择"}</small></div><span className="chevron">›</span></button>
 </Surface>
 {quickOpen&&<SiriPanel key="quick" section="quick" config={quickConfig} native={config?.native?.quick===true} models={models} onSaved={onSaved}/>}
 {complexOpen&&<SiriPanel key="complex" section="complex" config={complexConfig} native={config?.native?.complex===true} models={models} onSaved={onSaved}/>}
 </>;
}
function Details({children,close}:{children:React.ReactNode;close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const el=ref.current!;el.showModal();
  return ()=>el.close();
 },[]);
 return <dialog className="detail-sheet" ref={ref} aria-label="模型详情" onCancel={close}
  onClick={e=>{if(e.target===e.currentTarget)close()}}>{children}</dialog>;
}
const dateFormat=new Intl.DateTimeFormat("zh-CN",{month:"2-digit",day:"2-digit"});
const stamp=(v:number)=>dateFormat.format(v)+" "+clock(v);
const MonitorFooter=memo(function MonitorFooter({store}:{store:ReturnType<typeof createMonitorClock>}){const now=useSyncExternalStore(store.subscribe,store.get);return <footer><span className="footer-brand">{displayBrand} · 正式版</span>不记录提问和回答 {now?" · "+clock(now):""}</footer>});
type ModelRowProps={m:Model;vm:ReturnType<typeof modelRowVM>;selected:boolean;lit:boolean;pending:boolean;choose:(id:string)=>void;toggle:(m:Model)=>Promise<void>};
const ModelRow=memo(function ModelRow({m,vm,selected,lit,pending,choose,toggle}:ModelRowProps){return <div><div className="model-row"><button className="model" onClick={()=>choose(vm.tool)} aria-pressed={selected}><BrandBadge provider={vm.provider} route={vm.tool} lit={lit} lazy/><span className="model-identity"><b>{vm.name}</b><small>{vm.maker} · API {providerTitle(vm.provider)}</small><span className={"model-state "+vm.tone}>{vm.state}{vm.warning?" · 预算将尽":""} · {vm.paid?"付费":"免费"}</span></span><span className="chevron">›</span></button>{vm.ownerEnabled!==undefined&&<button className={"model-switch "+(vm.ownerEnabled?"on":"")+(vm.ownerEnabled&&!vm.configured?" waiting":"")} role="switch" aria-checked={vm.ownerEnabled} aria-label={(vm.ownerEnabled?"关闭 ":"启用 ")+vm.name} disabled={pending} onClick={()=>void toggle(m)}><span/></button>}</div></div>},(a,b)=>a.selected===b.selected&&a.lit===b.lit&&a.pending===b.pending&&a.choose===b.choose&&a.toggle===b.toggle&&a.m.enabledByTier===b.m.enabledByTier&&a.m.tier===b.m.tier&&sameRowVM(a.vm,b.vm));
const emptyModels:Model[]=[],emptyEvents:Event[]=[];
export default function Solar(){
 const embedded=document.documentElement.hasAttribute("data-hub-embedded");
 const [dashboardCount,setDashboardCount]=useState(8);
 const quotaCache=useRef<QuotaData|null>(null);
 const [footerClock]=useState(createMonitorClock);
 const [topologyOpen,setTopologyOpen]=useState(false);
 const [stateSearch,setStateSearch]=useState("");
 const [modelGroup,setModelGroup]=useState<"all"|"primary"|"backup">("all");
 const [provider,setProvider]=useState(""),[availability,setAvailability]=useState(""),[pageSize,setPageSize]=useState(25);
 const [hubConfigured,setHubConfigured]=useState(false);
 useEffect(()=>{const c=new AbortController();void fetch("/api/hub-link",{credentials:"same-origin",cache:"no-store",signal:c.signal}).then(r=>r.ok?r.json():null).then(r=>{if(!c.signal.aborted)setHubConfigured(r?.configured===true)}).catch(()=>{});return ()=>c.abort()},[]);
 const [data,setData]=useState<Snapshot|null>(null),[online,setOnline]=useState(false),[paused,setPaused]=useState(false),[error,setError]=useState(""),[selected,setSelected]=useState(""),[tab,setTab]=useState<Tab>(()=>parseTab(location.href) as Tab),[filter,setFilter]=useState("all"),[historyModel,setHistoryModel]=useState(""),[search,setSearch]=useState(""),[billingFilter,setBillingFilter]=useState(""),[historySearch,setHistorySearch]=useState(""),[historyClient,setHistoryClient]=useState(""),[historyRange,setHistoryRange]=useState("today"),[resettingFailures,setResettingFailures]=useState(false),[resetConfirm,setResetConfirm]=useState(false),[resetNotice,setResetNotice]=useState(""),[expanded,setExpanded]=useState<Record<string,boolean>>({primary:true,backup:true}),[orbitPage,setOrbitPage]=useState(0),[pending,setPending]=useState(""),[toggleError,setToggleError]=useState(""),[copyState,setCopyState]=useState(""),[settingsPending,setSettingsPending]=useState(false),[settingsError,setSettingsError]=useState("");
 useEffect(()=>setPageSize(25),[filter,historyModel,historySearch,historyClient,historyRange,tab]);
 // Respect the operating system live, including changes while this page is open.
 useEffect(()=>{document.documentElement.dataset.theme="auto";try{localStorage.removeItem("solar-theme")}catch{}},[]);
 const [centerMode,setCenterMode]=useState(()=>{try{const v=localStorage.getItem("solar-center-mode")??"auto";return v==="auto"||Object.hasOwn(clientLabels,v)&&!["other","multi"].includes(v)?v:"auto"}catch{return "auto"}});
 const selectCenter=(v:string)=>{setCenterMode(v);try{localStorage.setItem("solar-center-mode",v)}catch{}};
 const monitorTab=navigationTab(tab);
 const view=tab==="history"?"history":"summary";
 const viewRef=useRef(view);viewRef.current=view;
 const dataRef=useRef<Snapshot|null>(null),lastSummaryAt=useRef(0);
 const inFlight=useRef<{view:string;task:Promise<Snapshot|null>;controller:AbortController}|null>(null);
 const liveInFlight=useRef<{task:Promise<Snapshot|null>;controller:AbortController}|null>(null);
 const accept=useCallback((next:any)=>{
   const previous=dataRef.current;
   const merged=mergeMonitorSnapshot(previous,next) as Snapshot|null;
   if(merged){dataRef.current=merged;footerClock.set(merged.serverTime);if(next.view!=="live"||dashboardChanged(previous,merged))setData(merged);setOnline(true);setError("")}
   return merged;
 },[footerClock]);
 const refresh=useCallback(async()=>{
   const requested=view,old=inFlight.current;if(old?.view===requested)return old.task;
   // Foreground navigation/manual refresh should not wait behind a slow
   // background metadata read. Abort obsolete reads, never a settings write.
   old?.controller.abort();liveInFlight.current?.controller.abort();
   const queued=requested==="summary"&&!dataRef.current?(window as any).__solarBoot:null;
   if(queued)delete (window as any).__solarBoot;
   const boot=queued?.controller.signal.aborted?null:queued;
   const controller:AbortController=boot?.controller??new AbortController();let timedOut=false;
   const timeout=setTimeout(()=>{timedOut=true;controller.abort()},15000);
   const task=(async()=>{try{
     const r=boot?await boot.response:await fetch("/api/monitor?view="+requested,{cache:"no-store",credentials:"same-origin",signal:controller.signal});if(!r){if(!controller.signal.aborted)throw Error("监控数据暂不可用");if(viewRef.current===requested){setOnline(false);setError("监控读取超时")}return null}if(!r.ok)throw Error(r.status===401?"请先登录":"监控数据暂不可用 "+r.status);
     const next=await r.json();if(controller.signal.aborted||viewRef.current!==requested)return null;lastSummaryAt.current=Date.now();return accept(next);
   }catch(e){if(viewRef.current===requested&&(!controller.signal.aborted||timedOut)){setOnline(false);setError(timedOut?"监控读取超时":e instanceof Error?e.message:"刷新失败")}return null}finally{clearTimeout(timeout)}})();
   inFlight.current={view:requested,task,controller};try{return await task}finally{if(inFlight.current?.task===task)inFlight.current=null}
 },[view,accept]);
 const refreshLive=useCallback(async()=>{
   if(inFlight.current)return inFlight.current.task;
   if(liveInFlight.current)return liveInFlight.current.task;
   const controller=new AbortController();let timedOut=false;
   const timeout=setTimeout(()=>{timedOut=true;controller.abort()},10000);
   const task=(async()=>{try{
     const r=await fetch("/api/monitor?view=live",{cache:"no-store",credentials:"same-origin",signal:controller.signal});if(!r.ok)throw Error(r.status===401?"请先登录":"实时状态暂不可用 "+r.status);
     const next=await r.json();return controller.signal.aborted?null:accept(next);
   }catch(e){if(!controller.signal.aborted||timedOut){setOnline(false);setError(timedOut?"实时读取超时":e instanceof Error?e.message:"实时刷新失败")}return null}finally{clearTimeout(timeout)}})();
   liveInFlight.current={task,controller};try{return await task}finally{if(liveInFlight.current?.task===task)liveInFlight.current=null}
 },[accept]);
 useEffect(()=>()=>{inFlight.current?.controller.abort();liveInFlight.current?.controller.abort()},[]);
 useEffect(()=>{
   // Reuse a recent snapshot on navigation. Only history needs a larger
   // snapshot; live pages observe activity and route-health changes at the original cadence.
   if(inFlight.current&&inFlight.current.view!==view){inFlight.current.controller.abort();inFlight.current=null}
   if(paused||monitorTab!=="overview"&&monitorTab!=="history"&&monitorTab!=="models")liveInFlight.current?.controller.abort();
   if(paused){if(monitorTab==="history"&&dataRef.current?.historyIncluded!==true)void refresh();return}
   let stop=false,t:ReturnType<typeof setTimeout>,generation=0;
   const liveTab=monitorTab==="overview"||monitorTab==="history"||monitorTab==="models";
   async function tick(){
     const g=++generation;if(stop||document.visibilityState!=="visible")return;
     const mode=pollMode(dataRef.current,view,Date.now()-lastSummaryAt.current,liveTab);
     let snap=mode==="summary"?await refresh():mode==="live"?await refreshLive():dataRef.current;
     if(stop||g!==generation||document.visibilityState!=="visible")return;
     // Re-read the authoritative model status immediately on a health change.
     // Never infer that an active cooldown or configuration issue was cleared.
     if(mode==="live"&&monitorNeedsSummary(snap))snap=await refresh();
     if(stop||g!==generation||document.visibilityState!=="visible")return;
     const hot=!!snap&&(observedActive(snap).length>0||(snap.recentCompleted? snap.serverTime-snap.recentCompleted.updated_at<20000:snap.events.some(e=>e.dispatched===1&&snap.serverTime-e.updated_at<20000)));
     const remaining=Math.max(1000,summaryInterval-(Date.now()-lastSummaryAt.current));
     t=setTimeout(()=>void tick(),liveTab?liveInterval(hot):mode==="summary"&&!snap?summaryInterval:remaining);
   }
   const visibility=()=>{clearTimeout(t);generation++;if(document.visibilityState==="visible")void tick();else liveInFlight.current?.controller.abort()};
   document.addEventListener("visibilitychange",visibility);void tick();
   return()=>{stop=true;generation++;clearTimeout(t);document.removeEventListener("visibilitychange",visibility)};
 },[refresh,refreshLive,paused,monitorTab,view]);
 const models=data?.models??emptyModels,stats=data?.stats,todayStats=data?.todayStats,events=data?.events??emptyEvents,now=data?.serverTime??0;
 const failureStats=data?.failureStats;const failureSince=failureStats?.since??0;const todayStart=failureStats?.dayStart??Math.floor((now+28800000)/86400000)*86400000-28800000;
 const currentFailure=(e:Event)=>e.state!=="error"||e.updated_at>=failureSince;
 const latest=useMemo(()=>new Map((data?.latest??[]).filter(e=>data?.models.some(m=>m.tool+"_ask"===e.tool&&m.model===e.model&&m.provider===e.provider)).map(e=>[e.tool.replace(/_(?:ask|probe)$/,""),e])),[data?.latest,data?.models]);
 const realEvents:Event[]=useMemo(()=>observedActive(data),[data?.activeEvents,data?.latest,data?.models]);
 const actualEvents:Event[]=useMemo(()=>actualActiveAttempts(data),[data?.activeEvents,data?.latest]);
 const activeByModel=useMemo(()=>new Map(realEvents.map(e=>[e.tool.replace(/_(?:ask|probe)$/,""),e])),[realEvents]);
 const eventFor=(id:string)=>activeByModel.get(id)??latest.get(id);
 const activeModels=models.filter(m=>active(eventFor(m.tool))),current=models.find(m=>m.tool===selected),detail=eventFor(selected);
 const primary:Model[]=useMemo(()=>orbitPrimary(models),[models]);
 const groupsAll=useMemo(()=>modelGroups(models),[models]);
 const primaryIds=useMemo(()=>new Set(primary.map(m=>m.tool)),[primary]);
 const lastCompleted=data?.recentCompleted??events.filter(e=>e.dispatched===1&&(e.state==="success"||e.state==="error")).sort((a,b)=>b.updated_at-a.updated_at)[0];
 const lastModel=models.find(m=>lastCompleted&&m.tool+"_ask"===lastCompleted.tool&&m.model===lastCompleted.model&&m.provider===lastCompleted.provider);
 const realActive=online&&!paused?activeModels.filter(m=>activeByModel.has(m.tool)):[];
 const recent=!!lastCompleted&&online&&!paused&&now-lastCompleted.updated_at>=0&&now-lastCompleted.updated_at<9000;
 const center=displayClient(online&&!paused?realEvents.map(e=>e.client_family??"other"):[],recent?lastCompleted?.client_family??"other":null,data?.lastClient??null,centerMode);
 const centerLabel=(clientLabels as Record<string,string>)[center.family]??"Solar";
 const centerCaption=center.source==="manual"?"手动标记":center.source==="active"?"当前调用客户端":center.source==="recent"?"最近调用客户端":center.source==="last"?"最近连接客户端":"等待识别客户端";
 const fleet:Model[]=topologyOpen?orbitFleet(primary,realActive,recent?lastModel:null):[];
 const orbitPages=Math.max(1,Math.ceil(fleet.length/8)),page=Math.min(orbitPage,orbitPages-1);
 const skyModels:Model[]=fleet.slice(page*8,(page+1)*8);
 const choose=useCallback((id:string)=>setSelected(v=>v===id?"":id),[]);
 useEffect(()=>{if(navigationTab(tab)!=="overview"||!selected)return;const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setSelected("")};window.addEventListener("keydown",close);return()=>window.removeEventListener("keydown",close)},[selected,tab]);
 const setNavigation=(next:Tab,write=true)=>{if(write){const u=new URL(location.href);u.searchParams.delete("page");u.searchParams.set("tab",next);u.hash="";if(u.href!==location.href)history.pushState({solarStateFromHome:tab==="overview"&&isModelStateTab(next)},"",u)}setResetConfirm(false);setStateSearch("");if(next!=="overview")setTopologyOpen(false);setTab(next);setSelected("");if(next==="history"){setHistoryModel("");setFilter("all");setHistorySearch("");setHistoryClient("");setHistoryRange("today")}window.scrollTo({top:0,behavior:"instant"})};
 const navigate=(next:Tab)=>setNavigation(next);
 const returnHome=()=>{if(isModelStateTab(tab)&&history.state?.solarStateFromHome===true)history.back();else navigate("overview")};
 useEffect(()=>{const pop=()=>setNavigation(parseTab(location.href) as Tab,false);window.addEventListener("popstate",pop);window.addEventListener("hashchange",pop);return()=>{window.removeEventListener("popstate",pop);window.removeEventListener("hashchange",pop)}},[]);
 const showHistoryFor=(id="")=>{navigate("history");setTopologyOpen(false);setHistoryModel(id);setFilter("all");setHistorySearch("");setHistoryClient("");setHistoryRange("today");setTab("history");setSelected("");window.scrollTo({top:0,behavior:"instant"})};
 const filtered=useMemo(()=>tab!=="history"?emptyEvents:events.filter(e=>(!historyModel||(e.tool===historyModel+"_ask"||e.tool===historyModel+"_probe"))&&(filter==="all"||e.state===filter)&&(!historyClient||e.client_family===historyClient)&&(historyRange!=="24h"||e.started_at>=now-86400000)&&(historyRange!=="today"||(e.started_at>=todayStart&&currentFailure(e)))&&(!historySearch.trim()||[e.model,e.provider,e.tool,eventClientLabel(e.client_family),models.find(m=>m.tool+"_ask"===e.tool)?.label].join(" ").toLowerCase().includes(historySearch.trim().toLowerCase()))),[tab,events,models,historyModel,filter,historyClient,historyRange,now,todayStart,failureSince,historySearch]);
 const toggleModel=useCallback(async(m:Model)=>{
  const enabled=!m.ownerEnabled,confirmTier=enabled&&m.enabledByTier===false;
  if(confirmTier&&!window.confirm("此模型属于 "+tierOf(m)+" 分级，可能限流或试用额度有限。仅启用此模型，不扩大其他模型权限。硅基流动优先模式可能产生费用。继续？"))return;
  setPending(m.tool);setToggleError("");
  try{
   const r=await fetch("/api/routes",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({route_id:m.tool,enabled,confirm_tier:confirmTier})});
   if(!r.ok)throw Error(r.status===401?"请重新登录":r.status===503?"设置存储不可用":"无法保存模型开关");
   // Await any earlier poll before pulling the newly saved server state.
   if(inFlight.current)await inFlight.current.task;
   const snap=await refresh();
   if(!snap||snap.models.find(x=>x.tool===m.tool)?.ownerEnabled!==enabled)throw Error("模型开关已保存，状态刷新失败，请刷新确认");
  }catch(e){setToggleError(e instanceof Error?e.message:"设置失败")}finally{setPending("")}
 },[refresh]);
 const copyEndpoint=async()=>{
  try{await navigator.clipboard.writeText(location.origin+"/mcp");setCopyState("已复制")}catch{setCopyState("请长按地址复制")}
 };
 const resetFailures=async()=>{
  if(resettingFailures||!resetConfirm)return;setResetConfirm(false);
  setResettingFailures(true);setResetNotice("");
  try{
   const r=await fetch("/api/failure-reset",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirm:true})});
   if(!r.ok||!(await r.json()).ok)throw Error("无法清零，请检查登录和存储后重试");
   if(inFlight.current)await inFlight.current.task;
   const next=await refresh();if(!next?.failureStats)throw Error("清零已保存，请刷新确认");
   setResetNotice("统计已清零；今天新增的失败将重新计数");
  }catch(e){setResetNotice(e instanceof Error?e.message:"清零失败")}finally{setResettingFailures(false)}
 };
 const toggleLegacy=async()=>{
  const enabled=!data?.settings?.legacyTools;
  if(enabled&&!window.confirm("仅为旧 MCP 客户端展示当前已启用模型的独立工具，不增加其他模型权限。继续？"))return;
  setSettingsPending(true);setSettingsError("");
  try{
   const r=await fetch("/api/settings",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({legacy_tools:enabled})});
   if(!r.ok)throw Error("无法保存兼容设置");
   await refresh();
  }catch(e){setSettingsError(e instanceof Error?e.message:"设置失败")}finally{setSettingsPending(false)}
 };
 const providers=useMemo(()=>[...new Set(models.map(m=>m.provider))].sort(),[models]);
 const filtering=!!(search.trim()||provider||availability||billingFilter);
 const rowVMs=useMemo(()=>new Map(models.map(m=>[m.tool,modelRowVM(m,activeByModel.get(m.tool)??latest.get(m.tool),latest.get(m.tool),now)])),[models,activeByModel,latest,now]);
 const available=models.filter(m=>m.state==="ready"&&!m.catalogOnly&&!m.health?.consecutive_failures).length;
 const matches=useMemo(()=>tab!=="models"&&!(embedded&&tab==="overview")?emptyModels:models.filter(m=>matchesModel(rowVMs.get(m.tool)!,{query:search,provider,availability,billing:billingFilter})),[tab,embedded,models,rowVMs,billingFilter,provider,availability,search]);
 const grouped=useMemo(()=>modelGroups(matches),[matches]);
 const recentRows=embedded?[...new Map([...actualEvents,...events,...(data?.latest??[]),...(lastCompleted?[lastCompleted]:[])].filter(e=>e.dispatched===1&&currentFailure(e)).map(e=>[e.id,e])).values()].sort((a,b)=>b.updated_at-a.updated_at).slice(0,5):[...actualEvents,...events.filter(e=>!actualEvents.some(a=>a.id===e.id)&&currentFailure(e))].slice(0,3);
 const attention=useMemo(()=>modelAttentionSummary(models,latest,now),[models,latest,now]);
 const stateRows=useMemo(()=>isModelStateTab(tab)?modelStateRows(attention,tab,stateSearch):[],[attention,tab,stateSearch]);
 const costs=data?.siliconflow;
 const paidTotal=costs?.models.reduce((total,m)=>total+m.cost,0);
 const connText=error?"连接异常":paused?"已暂停":data?"实时连接":"连接中";
 return <main className="solar">
 <header className="hero-head centered-tide-header">
  <div className="centered-tide-brand">
   <img className="tide-ribbon" src={tideRibbonPath} alt="" aria-hidden="true" decoding="async" width={520} height={128}/>
   <h1><span className="brand-text">JT 多模型<small>{displayVersion}</small></span></h1>
  </div>
  {hubConfigured&&<a className="hub-switch" href="/hub" aria-label="返回总控制台" title="返回总控制台" referrerPolicy="no-referrer"><Icon id="hub"/><span>总控制台</span></a>}
  <div className="controls">
   <button className="signal" aria-label={paused?"继续自动刷新":"暂停自动刷新"} title={paused?"继续自动刷新":"暂停自动刷新"} onClick={()=>setPaused(v=>!v)}>
    <i className={online&&!paused?"green":""}/>{online&&!paused?"在线":connText}<Icon id={paused?"play":"pause"}/>
   </button>
   {tab!=="quota"&&<button aria-label={embedded?"刷新多模型监控数据":"刷新数据"} title={embedded?"刷新多模型监控数据":"刷新数据"} onClick={()=>void refresh()}><Icon id="refresh"/></button>}
   <button className="settings-link" title="设置" aria-label="设置" aria-current={tab==="settings"?"page":undefined} onClick={()=>navigate(tab==="settings"?"overview":"settings")}><span aria-hidden="true">⋯</span></button>
  </div>
 </header>
 {error&&<p className="alert" role="alert">{error}，保留上次数据。</p>}
 {tab==="overview"&&<div className="overview">
 {embedded&&<section className="embedded-model-dashboard" aria-label="多模型控制台">
 <PageHeading title="多模型" description="统一管理多模型接入与运行状态；验证记录不是实时探测。"/>
 <div className="embedded-metrics" aria-label="真实运行指标">
  <button onClick={()=>navigate("state-verified")}><span className="metric-icon"><Icon id="siri"/></span><span><small>近期实测</small><strong>{data?attention.verified+" / "+attention.enabled:"—"}</strong></span></button>
  <button onClick={()=>showHistoryFor()}><span className="metric-icon"><Icon id="overview"/></span><span><small>今日请求成功率</small><strong>{todayStats&&todayStats.calls>0?(todayStats.success/todayStats.calls*100).toFixed(1)+"%":"—"}</strong></span></button>
  <button onClick={()=>showHistoryFor(lastCompleted?.tool.replace(/_(?:ask|probe)$/,"")??"")}><span className="metric-icon"><Icon id="history"/></span><span><small>最近响应</small><strong>{duration(lastCompleted?.duration_ms)}</strong></span></button>
  <button onClick={()=>navigate("quota")}><span className="metric-icon"><Icon id="quota"/></span><span><small>硅基流动余额{data?.sfBalance?.stale?" · 旧记录":""}</small><strong>{data?.sfBalance?.balance??"—"}</strong></span></button>
 </div>
 <div className="embedded-filter">
  <SearchField placeholder="搜索模型、开发公司或 API" label="搜索总控台模型" value={search} onChange={v=>{setSearch(v);setDashboardCount(8)}}/>
  <select aria-label="筛选 API 平台" value={provider} onChange={e=>{setProvider(e.target.value);setDashboardCount(8)}}><option value="">全部 API 平台</option>{providers.map(p=><option key={p} value={p}>{providerTitle(p)}</option>)}</select>
  <select aria-label="筛选模型状态" value={availability} onChange={e=>{setAvailability(e.target.value);setDashboardCount(8)}}><option value="">全部状态</option><option value="ready">已验证可用</option><option value="issue">待处理</option><option value="off">未启用</option></select>
  <button className="embedded-refresh" aria-label="刷新模型状态" onClick={()=>void refresh()}><Icon id="refresh"/></button>
 </div>
 <div className="embedded-list-heading"><h3>模型列表 {data?"("+matches.length+")":""}</h3><button className="text-button" onClick={()=>navigate("models")}>全部管理 ›</button></div>
 {toggleError&&<p className="alert" role="alert">{toggleError}</p>}
 <Surface className="embedded-model-table">
  <div className="embedded-table-head" aria-hidden="true"><span>模型 / 开发公司</span><span>API 平台</span><span>状态 / 计费</span><span>最近响应</span><span>启用</span></div>
  {matches.slice(0,dashboardCount).map(m=>{const vm=rowVMs.get(m.tool)!;const event=latest.get(m.tool);return <div className="embedded-model-row" key={m.tool}>
   <button className="embedded-model-name" onClick={()=>choose(m.tool)} aria-pressed={selected===m.tool}><BrandBadge provider={vm.provider} route={vm.tool} lit={online&&!paused&&activeByModel.has(m.tool)} lazy/><span><b>{vm.name}</b><small>{vm.maker}<span className="embedded-mobile-provider"> · {providerTitle(vm.provider)}</span></small></span></button>
   <span className="embedded-provider">{providerTitle(vm.provider)}</span>
   <span className={"embedded-model-status "+vm.tone}><span><i/>{vm.ownerEnabled===false?"未启用":vm.state}</span><small>{vm.paid?"付费":"免费"}{vm.warning?" · 预算告警":""}</small></span>
   <span className="embedded-response">{duration(event?.duration_ms)}</span>
   {vm.ownerEnabled!==undefined?<button className={"model-switch "+(vm.ownerEnabled?"on":"")+(vm.ownerEnabled&&!vm.configured?" waiting":"")} role="switch" aria-checked={vm.ownerEnabled} aria-label={(vm.ownerEnabled?"关闭 ":"启用 ")+vm.name} disabled={!!pending} onClick={()=>void toggleModel(m)}><span/></button>:<span className="embedded-response">—</span>}
  </div>})}
  {!matches.length&&<p className="empty">{data?"没有符合条件的模型":"正在读取模型…"}</p>}
  {matches.length>dashboardCount&&<button className="embedded-more text-button" onClick={()=>setDashboardCount(n=>n+8)}>显示更多 · {matches.length-dashboardCount} 款</button>}
 </Surface>
 </section>}
 <section className="focus-status" aria-label="模型服务">
 <PageHeading title="首页" description="运行状态与近期调用"/>
 <Surface className="service-state"><i className={online&&!paused?"green":""}/><div><b role="heading" aria-level={2}>{online&&!paused?"服务运行正常":connText}</b><small>{data?new Set(groupsAll.primary.map(m=>m.provider)).size+" 家供应商"+(embedded?"":" · "+groupsAll.primary.length+" 款已启用"):"正在读取服务状态"}</small></div><button className="text-button" onClick={()=>navigate("models")}>详情 ›</button></Surface>
 <SectionGroup title="模型状态" action={embedded?undefined:<button className="text-button" onClick={()=>navigate("models")}>管理模型 ›</button>}>
 <Surface className="focus-metrics">
 <button data-state-link="state-enabled" onClick={()=>navigate("state-enabled")}><strong>{data?attention.enabled:"—"}</strong><small>已启用 <span aria-hidden="true">›</span></small></button>
 <button data-state-link="state-verified" onClick={()=>navigate("state-verified")}><strong>{data?attention.verified:"—"}</strong><small>近期实测 <span aria-hidden="true">›</span></small></button>
 <button data-state-link="state-pending" onClick={()=>navigate("state-pending")}><strong>{data?attention.pending.length:"—"}</strong><small>待处理 <span aria-hidden="true">›</span></small></button>
 </Surface></SectionGroup>
 </section>
 <section className="focus-stream">
 <SectionHeading title="最近调用" action={<button className="text-button" onClick={()=>showHistoryFor()}>全部历史 ›</button>}/>
 <Surface className="recent-list">
 {recentRows.map(e=><button className="call" key={e.id} onClick={()=>showHistoryFor(e.tool.replace(/_(?:ask|probe)$/,""))}>
 <BrandBadge provider={e.provider} route={e.tool} lit={online&&!paused&&actualEvents.some(v=>v.id===e.id)}/><span className="call-main"><b>{displayEventModelName(e,models)}</b><small>{modelMaker(e.tool.replace(/_probe$/,"_ask"))??"开发者未确认"} · API {providerTitle(e.provider)}</small><small className="client-meta" title={clock(e.started_at)+" · 客户端 "+eventClientLabel(e.client_family)}>{clock(e.started_at)} · {!embedded&&"客户端 "}<Mark mark={clientMark(e.client_family??"")} label={eventClientLabel(e.client_family)}/>{eventClientLabel(e.client_family)}</small></span>
 <RowValue value={duration(e.duration_ms)} caption={stateLabel(e)} tone={e.state==="success"?"success":e.state==="error"||e.state==="blocked"?"warning":"neutral"}/><span className="chevron">›</span></button>)}
 {!recentRows.length&&<p className="empty">{data?"暂无调用记录":"正在同步调用记录…"}</p>}
 </Surface>
 </section>
 <details className="surface topology" open={topologyOpen} onToggle={e=>setTopologyOpen(e.currentTarget.open)}><summary><span>太阳系实时拓扑</span><small>{centerCaption} · {centerLabel}</small><span className="chevron">›</span></summary>
 {topologyOpen&&<section className="hero">
  <div className="orbit-head">
   <div><span className="kicker">01 / LIVE NETWORK</span><h2>模型星系</h2><p>{paused?"监控已暂停":!online?connText:actualEvents.length?actualEvents.length+" 个请求进行中":recent&&lastModel?displayModelName(lastModel)+" · "+stateLabel(lastCompleted):"暂无进行中的请求"}</p></div>
   <button className="ready-link" onClick={()=>navigate("models")}><span>路由就绪</span><strong>{data?available+" / "+models.length:"—"}</strong><span className="ready-arrow">↗</span></button>
  </div>
  <Orbit models={skyModels} primaryIds={primaryIds} latest={latest} activeByModel={activeByModel} online={online&&!paused} selected={selected} choose={choose} recentRoute={recent?lastModel?.tool??"":""} center={centerLabel} centerFamily={center.family}/>
  <div className="orbit-caption"><span><i className={online&&!paused&&realEvents.length?"green":""}/>{centerCaption} · <b>{centerLabel}</b></span><span>主力 <b>{primary.length}</b> · 备选 <b>{models.length-primary.length}</b></span></div>
  <div className="node-directory" aria-label="当前节点组">{skyModels.map(m=><button key={m.tool} aria-label={"查看 "+displayModelName(m)+"："+modelState(m,eventFor(m.tool))} onClick={()=>choose(m.tool)}><BrandBadge provider={m.provider} route={m.tool} lit={online&&!paused&&activeByModel.has(m.tool)} compact/><span>{displayModelName(m)}</span></button>)}</div>
  {orbitPages>1&&<div className="orbit-pager"><button onClick={()=>setOrbitPage(Math.max(0,page-1))} disabled={page===0} aria-label="上一组主力模型">‹</button><span>节点组 {String(page+1).padStart(2,"0")} / {String(orbitPages).padStart(2,"0")}</span><button onClick={()=>setOrbitPage(Math.min(orbitPages-1,page+1))} disabled={page===orbitPages-1} aria-label="下一组主力模型">›</button></div>}
 </section>}
 </details>
 <section className="focus-summary" aria-label="今日统计">
 <SectionHeading title="今日统计" action={<small>北京时间 00:00 重置</small>}/>
 <Surface><div className="metrics">
 <article><small>今日调用</small><strong>{fmt(todayStats?.calls)}</strong></article>
 <article><small>今日成功</small><strong className="positive">{fmt(todayStats?.success)}</strong></article>
 <article><small>今日失败{failureStats&&failureStats.since>failureStats.dayStart?"（清零后）":""}</small><strong className={failureStats?.count?"negative":""}>{fmt(failureStats?.count)}</strong></article>
 <article><small>今日 Token</small><strong>{todayStats&&(todayStats.inputReported+todayStats.outputReported)>0?fmt(todayStats.inputTokens+todayStats.outputTokens):"—"}</strong></article>
 </div> </Surface></section>

 </div>}
 {isModelStateTab(tab)&&<section className="page-panel model-state-page" data-state-page={tab} aria-labelledby="model-state-title">
 <button className="text-button state-back" onClick={returnHome}><span aria-hidden="true">‹</span> 返回首页</button>
 <header className="section-head ds-page-heading state-page-heading">
 <div><h2 id="model-state-title">{tab==="state-enabled"?"已启用模型":tab==="state-verified"?"已验证可用":"待处理模型"}</h2><p>{tab==="state-enabled"?"所有已启用模型，包含健康及待处理状态。":tab==="state-verified"?"近 24 小时有成功记录，且未出现更新失败或未知结果。历史成功仍保留，不等于当前在线。":"仅显示已启用且需要复核或处理的模型。"}</p></div>
 <strong className={"state-page-count "+(tab==="state-verified"?"positive":tab==="state-pending"?"state-amber":"")} aria-live="polite">{data?(tab==="state-enabled"?attention.enabled:tab==="state-verified"?attention.verified:attention.pending.length)+" 款":"—"}</strong>
 </header>
 {tab!=="state-pending"&&<SearchField placeholder="搜索模型、开发公司、API 平台" label="搜索当前状态模型" value={stateSearch} onChange={setStateSearch}/>}
 {!data?<Surface><p className="empty" role="status">{error?"模型状态暂不可用，请刷新。":"正在读取模型状态…"}</p></Surface>:stateRows.length?<Surface className="state-model-list"><div role="list" aria-label="当前状态模型">{stateRows.map(({model:m,kind,badge,reason})=><div role="listitem" key={m.tool}><button className="state-model-row" data-route={m.tool} onClick={()=>choose(m.tool)} aria-haspopup="dialog"><BrandBadge provider={m.provider} route={m.tool} lazy/><span className="state-model-name"><b>{displayModelName(m)}</b><small>{makerOf(m)} · API {providerTitle(m.provider)}</small>{reason&&<small className="state-model-reason">{reason}</small>}</span><span className={"state-model-badge "+(kind==="verified"?"positive":"state-amber")} data-kind={kind}>{badge}</span><span className="chevron" aria-hidden="true">›</span></button></div>)}</div></Surface>:<Surface><p className="empty" role="status">{stateSearch.trim()?"没有符合搜索条件的模型":tab==="state-pending"?"没有待处理模型":tab==="state-verified"?"暂无已验证可用的模型":"暂无已启用模型"}</p></Surface>}
 <p className="state-page-note">{!online||paused?(data?"保留上次状态 · ":"状态未同步 · "):""}{tab==="state-pending"?"记录随真实状态更新，不会自动调用模型。":"仅查看当前状态，点选详情不会发起调用。"}{stateSearch.trim()?" · 当前显示 "+stateRows.length+" 款":""}</p>
 </section>}
  {tab==="models"&&<section className="page-panel model-catalog-page"><PageHeading title="模型" description="启用即参与调度；关闭不会改变任务优先顺序"/>{toggleError&&<p className="alert" role="alert">{toggleError}</p>}<div className="model-catalog-tools" aria-label="搜索和筛选模型"><SearchField placeholder="搜索模型、开发公司、API 平台" label="搜索模型或提供商" value={search} onChange={setSearch}/><div className="ds-filter-row">
 <select aria-label="供应商" value={provider} onChange={e=>setProvider(e.target.value)}>
 <option value="">全部 API 平台</option>{providers.map(p=><option key={p}>{p}</option>)}</select>
 <select aria-label="实测状态" value={availability} onChange={e=>setAvailability(e.target.value)}><option value="">全部状态</option><option value="ready">已验证可用</option><option value="issue">待处理</option><option value="off">未启用</option></select><select aria-label="计费类型" value={billingFilter} onChange={e=>setBillingFilter(e.target.value)}><option value="">免费 / 付费</option><option value="free">免费</option><option value="paid">付费</option></select></div>
 <div className="segmented model-segments" aria-label="模型分组">{(["all","primary","backup"] as const).map(id=><button key={id} className={modelGroup===id?"segment-active":""} aria-pressed={modelGroup===id} onClick={()=>setModelGroup(id)}>{id==="all"?"全部 "+matches.length:id==="primary"?"已启用 "+grouped.primary.length:"已关闭 "+grouped.backup.length}</button>)}</div>
 {filtering&&<button className="text-button" onClick={()=>{setProvider("");setAvailability("");setSearch("");setBillingFilter("")}}>清除筛选</button>}</div>
 {!matches.length&&<p className="empty">{data?"没有符合条件的模型":"正在读取模型…"}</p>}
 {groups.filter(t=>modelGroup==="all"||modelGroup===t.id).map(t=>{const items=grouped[t.id],opened=filtering||!!expanded[t.id];if(!items.length&&filtering)return null;return <div className="surface model-group" aria-label={t.label} key={t.id}><button className="group-head" disabled={filtering} aria-expanded={opened} onClick={()=>setExpanded(v=>({...v,[t.id]:!v[t.id]}))}><div><b>{t.label} <small>{items.length}</small></b><p>{t.desc}</p></div>{!filtering&&<span className={"chevron "+(opened?"down":"")}>›</span>}</button>{opened&&<div className="model-list">{items.length?items.map(m=><ModelRow key={m.tool} m={m} vm={rowVMs.get(m.tool)!} selected={selected===m.tool} lit={online&&!paused&&activeByModel.has(m.tool)} pending={!!pending} choose={choose} toggle={toggleModel}/>):<p className="empty">{t.id==="backup"?"没有关闭的模型":"暂无模型。"}</p>}</div>}</div>})}
 </section>}

 {tab==="siri"&&<section className="page-panel siri-page"><PageHeading title="任务" description="不同问题交给最适合的 AI"/><DialogueWorkspace config={data?.settings?.dialogue??null} models={models} onSaved={refresh}/><TaskRoutes tasks={data?.tasks} models={models}/><SiriWorkspace config={data?.settings?.siri??null} quick={data?.settings?.siriQuick} models={models} onSaved={refresh}/></section>}
 {tab==="xt"&&<section className="page-panel xt-connect-page"><PageHeading title="XT 接入" description="专用连接码 · MCP 模式 App 对话模型管理"/>
 <Surface className="dialogue-panel xt-connect-card"><DialogueConnectionCodePanel initialOpen/></Surface>
 <DialogueWorkspace config={data?.settings?.dialogue??null} models={models} onSaved={refresh} initialOpen/>
 </section>}
 {tab==="quota"&&<QuotaPanel cache={quotaCache} paused={paused} sfSnapshot={data?.sfBalance??null} sfUsage={data?.siliconflow} sfBudgetAvailable={data?.siliconflowBudgetAvailable} onSFSave={refresh}/>}
 {current&&<Details close={()=>setSelected("")}>
  <ModelDetail key={current.tool} m={current} e={detail} onClose={()=>setSelected("")} onHistory={()=>showHistoryFor(current.tool)} onRefresh={refresh} onToggle={()=>void toggleModel(current)} pending={!!pending} readOnly={isModelStateTab(tab)}/>
  {toggleError&&<p className="alert" role="alert">{toggleError}</p>}
 </Details>}
 {tab==="settings"&&<section className="page-panel settings-grid">
 <PageHeading title="设置" description={`连接、供应商与账户安全 · ${displayBrand}`}/><AppReleasePanel/><div className="settings-section-title"><SectionHeading title="连接"/></div>
 <div className="surface settings-card"><h3>MCP 连接地址</h3><p>复制到支持 MCP 的客户端。</p><code>{location.origin}/mcp</code><button onClick={()=>void copyEndpoint()}>{copyState||"复制地址"}</button></div>
 <div className="surface settings-card" aria-label="MCP 工具与断线恢复"><h3>工具与断线恢复</h3>{data?.settings?.serviceTools?<><p>当前服务公开 {data.settings.serviceTools.tools.length} 个工具（只读检查，不产生模型费用）。</p><div className="settings-row"><b>后台文本</b><Status tone={data.settings.serviceTools.model_job?"success":"neutral"}>{data.settings.serviceTools.model_job?"可用":"未启用"}</Status></div><div className="settings-row"><b>后台协同</b><Status tone={data.settings.serviceTools.workflow_job?"success":"neutral"}>{data.settings.serviceTools.workflow_job?"可用":"未启用"}</Status></div><div className="settings-row"><b>后台图片</b><Status tone={data.settings.serviceTools.image_job?"success":"neutral"}>{data.settings.serviceTools.image_job?"可用":"未启用"}</Status></div><details><summary>查看实际工具</summary><p>{data.settings.serviceTools.tools.join(" · ")}</p></details><p>{data.settings.serviceTools.async_recovery}</p><small>{data.settings.serviceTools.sync_recovery} 客户端若未显示可用工具，请刷新工具列表。</small></>:<p>工具能力暂未返回，请刷新状态或在客户端调用 models_status（include_tools=true）。</p>}</div>
 <div className="settings-section-title"><SectionHeading title="API 供应商" action={<a href="/setup">管理 ›</a>}/></div><Surface className="provider-list">{providers.map(p=>{const rows=models.filter(m=>m.provider===p);return <a className="provider-row" href="/setup" key={p}><BrandBadge provider={p}/><div><b>{p}</b><small>{rows.length} 款模型 · {rows.filter(m=>m.ownerEnabled).length} 款已启用</small></div><Status tone={rows.some(m=>m.keyConfigured)?"success":"neutral"}>{rows.some(m=>m.keyConfigured)?"已配置":"待配置"}</Status><span className="chevron">›</span></a>})}<p><a href="/setup">打开 API 密钥管理 ›</a></p></Surface><div className="settings-section-title"><SectionHeading title="外观"/></div>
 <div className="surface settings-card"><h3>界面外观</h3><p>自动跟随 iPhone 或电脑的系统浅色 / 深色模式，无需手动刷新。</p><span className="status-label">跟随系统</span></div>
 <div className="surface settings-card"><h3>星系中心</h3><p>只改变本机星系图的显示名称。</p><label>中心显示 <select className="search" aria-label="中心显示" value={centerMode} onChange={e=>selectCenter(e.target.value)}><option value="auto">自动识别（推荐）</option>{Object.entries(clientLabels).filter(([id])=>!["other","multi"].includes(id)).map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label><small>客户端名称由连接元数据报告，并非其内部模型版本或身份认证。</small></div>
 <div className="settings-section-title"><SectionHeading title="安全与兼容"/></div><div className="surface settings-card"><h3>客户端兼容</h3><div className="settings-row"><div><b>旧版独立模型工具</b><small>默认公开 4 个核心工具；其他工具随已授权配置显示。开启后，旧客户端可使用当前已启用模型的 *_ask 入口。</small></div>{data?.settings&&<button className={"model-switch "+(data.settings.legacyTools?"on":"")} role="switch" aria-checked={data.settings.legacyTools} aria-label="旧版独立模型工具" disabled={settingsPending} onClick={()=>void toggleLegacy()}><span/></button>}</div>{settingsError&&<p role="alert" className="alert">{settingsError}</p>}<p>修改兼容设置或模型开关后，客户端可能需要刷新工具列表。不会改变模型的启用或计费设置。</p></div>
 <div className="surface settings-card"><h3>安全与会话</h3><p>仅监控此 MCP；提示词、回答及明文 API 密钥不会写入调用日志。关闭模型不会清除密钥、记录或冷却状态。</p><form method="post" action="/logout"><button type="submit">退出登录</button></form></div>
 </section>}

 {tab==="history"&&<section className="page-panel"><PageHeading title="历史" description="真实请求 · 不存储提示词或回答"/>
 <SectionHeading title="统计" action={<small>北京时间 00:00 重置</small>}/>
 <Surface className="history-stats"><div className="metrics"><article><small>今日调用</small><strong>{fmt(todayStats?.calls)}</strong></article><article><small>今日失败</small><strong className={failureStats?.count?"negative":""}>{fmt(failureStats?.count)}</strong></article></div>
 <div className="ds-failure-reset"><small>{failureStats&&failureStats.since>failureStats.dayStart?"清零于 "+quotaChecked(failureStats.since-1)+" 北京时间":"历史记录、费用及冷却保留"}</small>{!resetConfirm&&<button disabled={!failureStats||resettingFailures} className="text-button" onClick={()=>setResetConfirm(true)}>{resettingFailures?"清零中…":"清零失败计数"}</button>}</div>
 {resetConfirm&&<div className="reset-confirm" role="group" aria-label="确认清零"><b>确认清零今日失败计数？</b><p>新失败重新计数。历史、费用和冷却状态不会删除。</p><div><button onClick={()=>setResetConfirm(false)}>取消</button><button className="text-button" onClick={()=>void resetFailures()}>确认清零</button></div></div>}
 {resetNotice&&<small className="summary-extra" role="status">{resetNotice}</small>}
 <details className="ds-rolling-summary"><summary><b>近 24 小时统计</b><span className="chevron">›</span></summary><div className="metrics">
 <article><small>调用次数</small><strong>{fmt(stats?.calls)}</strong></article><article><small>成功</small><strong className="positive">{fmt(stats?.success)}</strong></article><article><small>实际失败</small><strong className={stats?.errors?"negative":""}>{fmt(stats?.errors)}</strong></article><article><small>Token 用量</small><strong>{stats&&(stats.inputReported+stats.outputReported)>0?fmt(stats.inputTokens+stats.outputTokens):"—"}</strong></article>
 </div>{stats&&stats.success+stats.errors>0&&<div className="telemetry-track" aria-label={"已结束请求成功率 "+Math.round(100*stats.success/(stats.success+stats.errors))+"%"}><span style={{width:100*stats.success/(stats.success+stats.errors)+"%"}}/></div>}
 {!!stats?.costReported&&<small className="summary-extra">已报告费用 {cost(stats.knownCostUSD)}</small>}</details>
</Surface>
 <SearchField placeholder="搜索模型、供应商、客户端" label="搜索调用记录" value={historySearch} onChange={setHistorySearch}/>
 <div className="ds-filter-row"><select aria-label="时间范围" value={historyRange} onChange={e=>setHistoryRange(e.target.value)}><option value="today">今日（北京时间）</option><option value="24h">最近 24 小时</option><option value="all">最近 {data?.historyDays??7} 天</option></select><select aria-label="筛选客户端" value={historyClient} onChange={e=>setHistoryClient(e.target.value)}><option value="">全部客户端</option>{[...new Set(events.map(e=>e.client_family??"other"))].map(c=><option key={c} value={c}>{eventClientLabel(c)}</option>)}</select><select aria-label="筛选模型" value={historyModel} onChange={e=>setHistoryModel(e.target.value)}><option value="">全部模型</option>{models.map(m=><option key={m.tool} value={m.tool}>{displayModelName(m)} · {m.provider}</option>)}</select><select aria-label="筛选状态" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">全部状态</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
 {data?.historyIncluded===false&&<p className="page-note">正在读取完整最近7天记录…</p>}
 <SectionHeading title="最新请求" action={<small>{paused?"已暂停":"实时更新"}</small>}/><div className="surface history-list">{filtered.length?filtered.slice(0,pageSize).map(e=><details key={e.id} className="history-item"><summary><BrandBadge provider={e.provider} route={e.tool} lit={online&&!paused&&actualEvents.some(v=>v.id===e.id)}/><div><b>{displayEventModelName(e,models)}</b><small>{stamp(e.started_at)} · {eventClientLabel(e.client_family)} · API {providerTitle(e.provider)}</small><small className="history-caption">查看请求详情</small></div><RowValue value={duration(e.duration_ms)} caption={stateLabel(e)} tone={e.state==="success"?"success":e.state==="error"||e.state==="blocked"?"warning":"neutral"}/><span className="chevron">›</span></summary><div className="history-detail"><small>模型开发者：{modelMaker(e.tool.replace(/_probe$/,"_ask"))??"未确认"} · API 平台：{providerTitle(e.provider)}</small><small style={{overflowWrap:"anywhere"}}>模型 ID：{e.model}</small><small>耗时 {duration(e.duration_ms)} · Token {fmt(e.input_tokens)} / {fmt(e.output_tokens)} · {cost(e.cost_usd)}</small>{e.error_code&&<small>错误代码：{e.error_code}</small>}{e.billing_uncertain&&<small role="status">结果或计费可能未知；请先核对供应商账单，勿重复发送。</small>}</div></details>):<p className="empty">暂无符合条件的调用记录。</p>}</div>
 {filtered.length>pageSize&&<button className="more" onClick={()=>setPageSize(n=>n+25)}>再看 {Math.min(25,filtered.length-pageSize)} 条</button>}
 </section>}
 <MonitorFooter store={footerClock}/>
 <nav className="navigation" aria-label="监控导航">{tabs.map(t=><button key={t.id} aria-current={navigationTab(tab)===t.id?"page":undefined} onClick={()=>navigate(t.id)} className={(navigationTab(tab)===t.id?"nav-active ":"")}><Icon id={t.id}/>{t.label}</button>)}</nav>
 </main>;
}

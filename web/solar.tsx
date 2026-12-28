"use client";
import {memo,useEffect,useState,useMemo,useCallback,useRef} from "react";
import {clientLabels,displayClient} from "../lib/client-display.mjs";
import {routes} from "../lib/config-schema.mjs";
import {modelGroups,orbitPrimary,orbitFleet} from "../lib/orbit-primary.mjs";
import {mergeMonitorSnapshot,observedActive,modelDisplayState,summaryInterval,liveInterval} from "./monitor-state.mjs";
type Budget={usageOnly?:boolean;unlimited?:boolean;utcDay:string;maxCalls:number|null;maxTokens:number|null;calls:number;tokens:number;callsRemaining:number|null;tokensRemaining:number|null;exhausted:boolean;warning:boolean};
type Model={tool:string;model:string;label:string;short:string;provider:string;group:string;configured:boolean;keyConfigured?:boolean;ownerEnabled?:boolean;enabledByTier?:boolean;tierOptIn?:boolean;siriSelectable?:boolean;paid?:boolean;tier?:string;state?:string;health?:{cooldown_seconds:number;last_status?:string|null;consecutive_failures?:number;updated_at?:number|null};budget?:Budget};
type Event={client_family?:string;id:string;tool:string;model:string;provider:string;state:string;started_at:number;updated_at:number;dispatched:number;duration_ms:number|null;input_tokens:number|null;output_tokens:number|null;cost_usd:number|null;error_code:string|null};
type Stats={attempts:number;calls:number;success:number;errors:number;blocked:number;inputTokens:number;outputTokens:number;inputReported:number;outputReported:number;knownCostUSD:number|null;costReported:number};
type Quota={id:string;provider:string;url:string;note:string;state:string;unit?:string;limit?:number;used?:number;remaining?:number;usedTokens?:number|null;reset?:string;zeroDollarLimit?:boolean;local24h?:{calls:number;inputTokens:number|null;outputTokens:number|null}|null;officialRemaining?:null;localPaidBudget?:{available:boolean;unlimited?:boolean;day?:string;dayLeft?:number;monthLeft?:number;pending?:number}};
type QuotaData={providers:Quota[];serverTime:number};
type Snapshot={view?:string;historyIncluded?:boolean;activeEvents?:Event[];recentCompleted?:Event|null;siliconflowBudgetAvailable?:boolean;sfBalance?:SFBalance|null;siliconflow?:{dailyCost?:number;monthlyCost?:number;unlimited?:boolean;day:string;dayLeft:number;monthLeft:number;pending:number;models:{name:string;calls:number;cost:number}[]};lastClient?:string|null;models:Model[];events:Event[];latest:Event[];stats:Stats;serverTime:number;historyDays:number;settings?:{legacyTools:boolean;siri?:SiriSettings|null}};
type SFBalance={balance:string;checkedAt:number;stale:boolean;source:string};
type SiriSettings={mode:"auto"|"custom";primary:string|null;reviewers:string[]};
type Tab="overview"|"models"|"quota"|"history"|"settings";
const tabs:{id:Tab;label:string}[]=[{id:"overview",label:"星系"},{id:"models",label:"模型"},{id:"quota",label:"额度"},{id:"history",label:"记录"}];
const labels:Record<string,string>={checking:"检查额度",running:"调用中",success:"成功",error:"失败",blocked:"已拦截",interrupted:"中断"};
const colors:Record<string,string>={"SiliconFlow":"#c0a1ff","Google AI Studio":"#87bfff","火山方舟":"#ffa978","Z.ai":"#c5adff","Groq":"#68e2c4","Cloudflare Workers AI":"#fc9567","OpenRouter":"#abb5e9","OrcaRouter":"#7aa6ee","AMD Radeon Cloud":"#ef7777","NVIDIA NIM":"#8bd460"};
const groups=[{id:"primary",label:"主力模型",desc:"已启用 · 硅基流动优先；实际可用性见各模型状态"},{id:"backup",label:"备选模型",desc:"未启用 · 开启后自动移入主力"}] as const;
const fmt=(n?:number|null)=>n==null?"—":n.toLocaleString("zh-CN");
const cost=(n?:number|null)=>n==null?"未报告":n===0?"$0":"$"+n.toFixed(8).replace(/0+$/,"");
const duration=(n?:number|null)=>n==null?"—":n<1000?n+" ms":(n/1000).toFixed(2)+" s";
const clock=(n:number)=>new Date(n).toLocaleTimeString("zh-CN",{hour12:false});
const stateLabel=(e?:Event)=>!e?"暂无记录":e.error_code==="HTTP_429"?"暂时限流":e.error_code==="HTTP_503"?"暂不可用":e.error_code==="BUDGET_EXHAUSTED"?"预算拦截":e.error_code==="PRECHECK_BLOCKED"?"免费检查拦截":e.error_code?.startsWith("PRECHECK_HTTP_")?"上游检查失败 HTTP "+e.error_code.slice(14):e.error_code==="PRECHECK_NETWORK_ERROR"?"上游检查连接失败":labels[e.state]??e.state;
const active=(e?:Event)=>!!e&&["checking","running"].includes(e.state);
const tierOf=(m:Model)=>m.tier??(routes as Record<string,{tier:string}>)[m.tool]?.tier??"experimental";
const modelState=(m:Model,e?:Event)=>modelDisplayState(m,e);
const stars=Array.from({length:94},(_,i)=>({cx:(31+i*137.31)%640,cy:(17+i*87.19)%480,r:i%9===0?1.3:.65,opacity:(i%7+2)/16}));
const units:Record<string,string>={requests:"次",points:"点",tokens:"Token",neurons:"Neurons"};
const qfmt=(n?:number|null,u?:string)=>n==null?"—":u==="points"?n.toLocaleString("zh-CN",{maximumFractionDigits:8}):fmt(n);
function Icon({id}:{id:string}){
 const paths:Record<string,React.ReactNode>={
 settings:<><path d="M3 6h10m4 0h4M3 12h4m4 0h10M3 18h10m4 0h4"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="18" r="2"/></>,
 refresh:<path d="M20 10a8 8 0 1 0-.7 6M20 4v6h-6"/>,
 pause:<path d="M8 5v14M16 5v14" strokeWidth="3"/>,play:<path d="M6 4l13 8-13 8Z"/>,
 overview:<><circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(-35 12 12)"/></>,models:<><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,quota:<><rect x="3" y="6" width="17" height="12" rx="3"/><path d="M22 10v4M7 10v4m4-4v4m4-4v4"/></>,history:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>};
 return <svg className="nav-icon" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[id]}</svg>;
}
function QuotaRow({q}:{q:Quota}){
 const live=q.state==="live",unit=units[q.unit??""]??"",local=q.local24h;
 const observed=local&&(local.inputTokens!=null||local.outputTokens!=null)?fmt((local.inputTokens??0)+(local.outputTokens??0))+" Token":"暂无已报告 Token";
 const primary=q.id==="siliconflow"&&q.localPaidBudget?.available&&q.localPaidBudget.dayLeft!=null?"¥"+q.localPaidBudget.dayLeft.toFixed(4):q.id==="siliconflow"&&q.state==="console"?"官方余额未知":live?qfmt(q.remaining,q.unit)+" "+unit:q.state==="limit_only"?qfmt(q.limit,q.unit)+" "+unit:q.state==="unconfigured"?"未配置":q.state==="disabled"?"未启用":q.state==="standby"?"备用":q.state==="unavailable"?"未知":q.state==="unprotected"?"非零美元限额":"查看官方";
 return <details className="quota-row">
 <summary><div><b>{q.provider}</b><small>{q.id==="siliconflow"&&q.localPaidBudget?q.localPaidBudget.unlimited?"按量计费 · 本地无上限":"本地今日预算 · 官方余额未知":live?"实际剩余":q.state==="limit_only"?"已确认上限 · 余额未知":"账户额度"}</small></div><strong className={live?"quota-live":q.state==="unprotected"?"quota-warn":""}>{primary}</strong><span className="chevron">›</span></summary>
 {live&&q.limit!=null&&q.limit>0&&<div className="quota-track" aria-label="剩余额度"><span style={{width:Math.max(0,Math.min(100,100*(q.remaining??0)/q.limit))+"%"}}/></div>}
 <div className="quota-detail"><small>{live?"总额 "+qfmt(q.limit,q.unit)+" "+unit+" · 已用 "+qfmt(q.used,q.unit):q.state==="limit_only"?"已确认上限 · 实际余额未知":q.state==="console"?"实时余额未开放给本服务":q.state==="unprotected"?"请确认零美元保护，否则禁止调用":q.state==="unavailable"?"未将未知余额显示为 0":""}{q.reset?" · "+q.reset+" 重置":""}</small>
 {q.usedTokens!=null&&<small>账户今日已用 {fmt(q.usedTokens)} Token</small>}
  {q.localPaidBudget&&<small>{q.localPaidBudget.unlimited?"本地只记录费用。Siri 付费备用、后台测试和 MCP 点名付费均不设金额上限。":q.localPaidBudget.available?"仅语音备用与后台测试受预算约束（北京时间）：今日剩余 ¥"+(q.localPaidBudget.dayLeft??0).toFixed(4)+" / 0.65 · 本月剩余 ¥"+(q.localPaidBudget.monthLeft??0).toFixed(4)+" / 20 · "+(q.localPaidBudget.pending??0)+" 笔未结算预留":"本地付费预算未知，不能视为有余额。官方账户实际额度未知。"}</small>}
 <small>本 MCP 最近24小时：{observed}{local==null?"":" · "+fmt(local.calls)+" 次调用"}</small>
 <small>{q.note}</small><a href={q.url} target="_blank" rel="noreferrer">官方额度 ↗</a></div>
 </details>;
}
function QuotaPanel({paused,children}:{paused:boolean;children:React.ReactNode}){
 const [data,setData]=useState<QuotaData|null>(null),[loading,setLoading]=useState(false),[err,setErr]=useState("");
 const refresh=useCallback(async(signal?:AbortSignal)=>{setLoading(true);try{const r=await fetch("/api/quotas",{credentials:"same-origin",cache:"no-store",signal});if(!r.ok)throw Error(r.status===401?"请先登录":"额度读取失败 "+r.status);const v=await r.json();if(!signal?.aborted){setData(v);setErr("")}}catch(e){if(!signal?.aborted)setErr(e instanceof Error?e.message:"额度读取失败")}finally{if(!signal?.aborted)setLoading(false)}},[]);
 useEffect(()=>{if(paused)return;const controller=new AbortController();let t:ReturnType<typeof setTimeout>;async function tick(){if(controller.signal.aborted)return;if(document.visibilityState==="visible")await refresh(controller.signal);if(!controller.signal.aborted)t=setTimeout(tick,120000)}void tick();return()=>{controller.abort();clearTimeout(t)}},[paused,refresh]);
 const ordered=data?[...data.providers].sort((a,b)=>Number(b.state==="live")-Number(a.state==="live")):[];
 return <section className="page-panel" aria-label="额度">
 <div className="section-head"><div><h2>额度</h2><p>按提供商查看用量和剩余额度</p></div><button disabled={loading} onClick={()=>void refresh()}>{loading?"读取中…":"刷新"}</button></div>
 {children}
 {err&&<p className="alert" role="alert">{err}；{data?"下方为上次快照。":"余额未知。"}</p>}
 {data?<><div className="surface quota-list">{ordered.map(q=><QuotaRow key={q.id} q={q}/>)}</div><p className="page-note">更新 {clock(data.serverTime)} · 只读查询，不调用模型。Token、次数、点数不可相加；本地统计不是账户剩余。</p></>:<p className="empty">{loading?"正在读取提供商余额…":"点击刷新额度。"}</p>}
 </section>;
}
function ModelDetail({m,e,onClose,onHistory,onRefresh,onToggle,pending}:{m:Model;e?:Event;onClose:()=>void;onHistory:()=>void;onRefresh:()=>Promise<unknown>;onToggle:()=>void;pending:boolean}){
 const b=m.budget,[editing,setEditing]=useState(false),[calls,setCalls]=useState(String(b?.maxCalls??20)),[tokens,setTokens]=useState(String(b?.maxTokens??50000)),[saving,setSaving]=useState(false),[error,setError]=useState("");
 const save=async(ev:React.FormEvent)=>{ev.preventDefault();setSaving(true);setError("");try{
  const r=await fetch("/api/budgets",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({route_id:m.tool,max_calls:Number(calls),max_tokens:Number(tokens)})});
  if(!r.ok)throw Error("无法保存预算，请检查范围。");await onRefresh();setEditing(false);
 }catch(e){setError(e instanceof Error?e.message:"保存失败")}finally{setSaving(false)}};
 return <div className="selected surface"><div className="selected-head"><div><b>{m.label}</b><small>{m.provider} · {modelState(m,e)}{m.state==="cooldown"?" · 剩余 "+(m.health?.cooldown_seconds??0)+" 秒":""}</small></div><button aria-label="关闭模型详情" onClick={onClose}>×</button></div>
 <div className="selected-stats"><span>上次耗时<strong>{duration(e?.duration_ms)}</strong></span><span>Token<strong>{fmt(e?.input_tokens)} / {fmt(e?.output_tokens)}</strong></span><span>费用<strong>{cost(e?.cost_usd)}</strong></span></div>
 {b&&<section className="budget-detail" aria-label="本地每日预算"><div className="budget-head"><b>{b.usageOnly?"今日用量":"每日保护预算"}</b>{!b.usageOnly&&<button className="text-button" onClick={()=>{setCalls(String(b.maxCalls??20));setTokens(String(b.maxTokens??50000));setEditing(v=>!v)}}>{editing?"取消":"编辑"}</button>}</div>
 {b.maxCalls==null||b.maxTokens==null?<p>今日已调用 {fmt(b.calls)} 次 · {fmt(b.tokens)} Token · 本地不限次数和每日 Token</p>:<div className="budget-meters"><div><small>调用次数</small><strong>{fmt(b.calls)} / {fmt(b.maxCalls)}</strong><div className={"meter "+(b.warning?"warn":"")}><span style={{width:Math.min(100,b.calls/b.maxCalls*100)+"%"}}/></div></div><div><small>计入 Token</small><strong>{fmt(b.tokens)} / {fmt(b.maxTokens)}</strong><div className={"meter "+(b.warning?"warn":"")}><span style={{width:Math.min(100,b.tokens/b.maxTokens*100)+"%"}}/></div></div></div>}
 {b.warning&&<p className="budget-warning">{b.exhausted?"预算不足，已阻止新调用。":"预算即将用尽。"}</p>}
 <small className="budget-note">UTC 00:00 重新统计 · 实际用量以供应商为准。</small>
 {editing&&<form className="budget-form" onSubmit={save}><label>每日调用上限<input type="number" min="1" max="1000" required value={calls} onChange={e=>setCalls(e.target.value)}/></label><label>每日 Token 上限<input type="number" min="1" max="2000000" required value={tokens} onChange={e=>setTokens(e.target.value)}/></label><button disabled={saving} type="submit">{saving?"保存中…":"保存预算"}</button></form>}
 {error&&<p className="alert" role="alert">{error}</p>}</section>}
 <div className="detail-actions"><button className="text-button" onClick={onHistory}>查看调用记录 ›</button>{m.ownerEnabled!==undefined&&<button className="text-button" disabled={pending} onClick={onToggle}>{m.ownerEnabled?"关闭模型":"启用模型"}</button>}</div></div>;
}
function Sky({models,primaryIds,latest,activeByModel,online,selected,choose,recentRoute,center}:{models:Model[];primaryIds:Set<string>;latest:Map<string,Event>;activeByModel:Map<string,Event>;online:boolean;selected:string;choose:(id:string)=>void;recentRoute:string;center:string}){
 const lit=(m:Model)=>online&&activeByModel.has(m.tool);
 // Primary planets keep recognizable orbits; other genuine activity gets an outer slot.
 const slots=[[-90,220,172],[0,221,145],[54,194,149],[126,194,149],[180,221,145],[-41,237,183],[-139,237,183],[90,233,187]];
 const label=(m:Model)=>{
  const name=m.short.split(" · ")[0].replace(/ NIM$/,"").replace("DeepSeek V","DeepSeek ");
  return name.length>14?name.slice(0,13)+"…":name;
 };
 const positions=models.map((m,i)=>{const [deg,rx,ry]=slots[i],a=deg*Math.PI/180;return {...m,x:320+Math.cos(a)*rx,y:239+Math.sin(a)*ry,rad:primaryIds.has(m.tool)?19:15}});
 const live=positions.filter(lit),previous=live.length===0?positions.find(m=>m.tool===recentRoute):undefined;
 const tunnel=(m:typeof positions[number],mode:"live"|"recent")=>{
  const color=colors[m.provider]??"#92c8ff",returning=mode==="recent";
  const outer="M 320 239 L "+m.x+" "+m.y,flow=returning?"M "+m.x+" "+m.y+" L 320 239":outer;
  return <g key={m.tool+"-"+mode} aria-label={(returning?"刚完成响应 ":"实时调用 ")+m.label} data-line={mode}>
   <path d={outer} fill="none" stroke={color} strokeWidth="24" strokeLinecap="round" opacity=".17"/>
   <path d={outer} fill="none" stroke="var(--tunnel-glow)" strokeWidth="12" strokeLinecap="round" opacity=".45" className="tunnel-glow"/>
   <path d={outer} fill="none" stroke="var(--tunnel-core)" strokeWidth="6" strokeLinecap="round" opacity=".8"/>
   {<><path d={flow} fill="none" stroke="#edfbff" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="8 14" className={returning?"tunnel-return":"tunnel-flow"}/>{[0,.45,.9].map((delay,i)=><circle key={i} className="orbit-signal" r={i===0?5.6:3.3} fill={i===0?"#fff":"#a2f7ff"} opacity=".95" style={{filter:"drop-shadow(0 0 8px #39dcff)"}}><animateMotion dur="1.55s" begin={delay+"s"} repeatCount={returning?"2":"indefinite"} path={flow}/></circle>)}</>}
   <circle cx={m.x} cy={m.y} r={m.rad+8} stroke="var(--tunnel-core)" strokeWidth="2.5" fill="none" opacity=".85"/>
  </g>;
 };
 return <svg className="sky" viewBox="0 0 640 480" aria-label="太阳系 MCP 模型真实调用连接">
 <defs>
 <radialGradient id="space"><stop stopColor="var(--sky-center)"/><stop offset=".55" stopColor="var(--sky-mid)"/><stop offset="1" stopColor="var(--sky-edge)" stopOpacity="0"/></radialGradient>
 <radialGradient id="sun" cx="34%" cy="27%" r="80%"><stop stopColor="#fff6d6"/><stop offset=".42" stopColor="#ffcf82"/><stop offset=".78" stopColor="#f79b47"/><stop offset="1" stopColor="#d85e2d"/></radialGradient>
 <radialGradient id="sun-glow"><stop stopColor="#f3b45e" stopOpacity=".25"/><stop offset="1" stopColor="#f3b45e" stopOpacity="0"/></radialGradient>
 {Object.entries(colors).map(([p,c],i)=><radialGradient key={p} id={"planet"+i} cx="28%" cy="20%" r="90%"><stop stopColor={c}/><stop offset=".85" stopColor="#142137"/></radialGradient>)}
 </defs>
 <rect width="640" height="480" fill="url(#space)" />{stars.map((s,i)=><circle key={i} {...s} fill="var(--star)"/>)}
 {[{rx:111,ry:85},{rx:185,ry:143},{rx:226,ry:163},{rx:247,ry:181}].map((o,i)=><ellipse key={i} cx="320" cy="239" rx={o.rx} ry={o.ry} fill="none" stroke="var(--orbit)" strokeOpacity={i===0?".2":".48"} strokeDasharray={i===3?"2 8":undefined}/>)}
 {previous&&tunnel(previous,"recent")}
 {live.map(m=>tunnel(m,"live"))}
 <circle cx="320" cy="239" r="85" fill="url(#sun-glow)"/><circle cx="320" cy="239" r="49" fill="#ffb975" opacity=".12"/><circle cx="320" cy="239" r="48" fill="url(#sun)" style={{filter:"drop-shadow(0 0 18px #f7ad63)"}}/><text x="320" y="239" textAnchor="middle" fill="#401f0b" fontSize={center.length>7?15:center.length>5?18:23} fontWeight="800">{center}</text><text x="320" y="259" textAnchor="middle" fill="#582b16" fontSize="14" fontWeight="600">MCP</text>
 {positions.map(m=>{const e=activeByModel.get(m.tool)??latest.get(m.tool),color=colors[m.provider]??"#a5b5f3",idx=Object.keys(colors).indexOf(m.provider),glow=lit(m),chosen=selected===m.tool;return <g key={m.tool} className="planet" role="button" tabIndex={0} aria-label={m.label+" "+modelState(m,e)} aria-pressed={chosen} onClick={()=>choose(m.tool)} onKeyDown={ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();choose(m.tool)}}}><circle cx={m.x} cy={m.y} r="50" fill="transparent"/>{(glow||chosen||active(e))&&<circle cx={m.x} cy={m.y} r={m.rad+7} stroke={e?.state==="error"?"#ffaaaa":color} strokeWidth="2" fill="none" className={glow?"planet-pulse":""}/>}<circle cx={m.x} cy={m.y} r={m.rad} stroke={chosen?"white":color} strokeWidth={glow?2:1} fill={idx>=0?"url(#planet"+idx+")":color} opacity={glow||chosen||m.configured?1:.52}/>{m.provider==="Cloudflare Workers AI"&&<ellipse cx={m.x} cy={m.y} rx={m.rad+7} ry="5" fill="none" stroke={color} strokeOpacity=".6" transform={"rotate(-25 "+m.x+" "+m.y+")"}/>}<text x={m.x} y={m.y+m.rad+25} textAnchor="middle" fontSize={21} textLength={label(m).length>11?145:undefined} lengthAdjust="spacingAndGlyphs" fill="var(--planet-text)" className="planet-label">{label(m)}</text></g>})}
 </svg>;
}
// Polling often changes only serverTime. Keep the same SVG and motion
// elements while all rendered values and their accessible labels match.
const Orbit=memo(Sky,(a,b)=>a.online===b.online&&a.center===b.center&&a.selected===b.selected&&
 a.choose===b.choose&&a.recentRoute===b.recentRoute&&a.models.length===b.models.length&&
 a.models.every((m,i)=>m===b.models[i]&&a.primaryIds.has(m.tool)===b.primaryIds.has(m.tool)&&
 a.activeByModel.get(m.tool)===b.activeByModel.get(m.tool)&&a.latest.get(m.tool)===b.latest.get(m.tool)));
function SFBalanceCard({snapshot,usage,onSaved}:{snapshot:SFBalance|null;usage:Snapshot["siliconflow"];onSaved:()=>Promise<unknown>}){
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
 return <section className="surface sf-balance" aria-label="硅基流动额度">
 <div className="section-head"><div><h2>硅基流动额度</h2><p>官方账户余额快照</p></div><a href="https://cloud.siliconflow.cn/me/expensebill" target="_blank" rel="noreferrer">官方余额 ›</a></div>
 <div className="sf-balance-main"><strong>{snapshot?"¥"+snapshot.balance:"待查询"}</strong><small>{snapshot?(snapshot.stale?"上次记录 · 今日待更新":"今日已核对"):"官方余额接口已停止服务"}</small></div>
 {snapshot&&<small>核对时间：{date}（北京时间）</small>}
 <div className="sf-spend"><div><small>今日 MCP 费用预估</small><b>{local(usage?.dailyCost)}</b></div><div><small>本月 MCP 费用预估</small><b>{local(usage?.monthlyCost)}</b></div></div>
 <small>费用含未结算预留，仅本 MCP 记录；不等同于官方余额或账单。</small>
 <details className="sf-update" open={editing} onToggle={e=>setEditing(e.currentTarget.open)}><summary>记录官方余额</summary><form onSubmit={save}><label>官方显示余额（人民币）<input aria-label="官方显示余额（人民币）" inputMode="decimal" placeholder="12.3456…" value={value} onChange={e=>setValue(e.target.value)} required/></label><button type="submit" disabled={saving}>{saving?"保存中…":"保存余额快照"}</button></form></details>
 {notice&&<p role="status">{notice}</p>}
 </section>;
}
function SiriPanel({config,models,onSaved}:{config:SiriSettings|null;models:Model[];onSaved:()=>Promise<unknown>}){
 const [mode,setMode]=useState(config?.mode??"auto"),[main,setMain]=useState(config?.primary??""),[reviewers,setReviewers]=useState<string[]>(config?.reviewers??[]),[saving,setSaving]=useState(false),[notice,setNotice]=useState("");
 const configKey=JSON.stringify(config);
 useEffect(()=>{if(config){setMode(config.mode);setMain(config.primary??"");setReviewers(config.reviewers)}},[configKey]);
 const eligible=modelGroups(models.filter(m=>m.siriSelectable===true&&m.ownerEnabled===true)).primary;
 const rows=[...eligible,...models.filter(m=>[main,...reviewers].includes(m.tool)&&!eligible.some(x=>x.tool===m.tool))];
 const label=(m:Model)=>m.short+" · "+m.provider+(m.paid?" · 付费":"")+(!m.ownerEnabled?" · 已关闭":m.state!=="ready"?" · "+modelState(m):"");
 const canSave=config!==null&&(mode==="auto"||eligible.some(m=>m.tool===main)&&reviewers.every(id=>id!==main&&eligible.some(m=>m.tool===id)));
 const save=async()=>{
  if(!canSave)return;
  setSaving(true);setNotice("");
  try{
   const body=mode==="auto"?{mode:"auto",primary:null,reviewers:[]}:{mode:"custom",primary:main,reviewers};
   const r=await fetch("/api/siri-settings",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
   if(!r.ok)throw Error(r.status===401?"请重新登录":"无法保存 Siri 设置，请确认模型已启用");
   const snap=await onSaved();if(!snap)throw Error("设置已保存，刷新确认未完成");
   setNotice("已保存，下次 Siri 提问生效");
  }catch(e){setNotice(e instanceof Error?e.message:"保存失败")}finally{setSaving(false)}
 };
 return <div className="surface settings-card siri-settings"><h3>Siri 模型管理</h3><p>仅控制语音快捷指令，不改变普通 MCP、全局模型开关或额度。自动模式优先健康的硅基流动模型（已启用付费优先时可能产生费用）。</p>
 {config===null?<p role="status">正在读取 Siri 设置，或设置服务暂未就绪。</p>:<>
 <label>选择模式<select aria-label="Siri 模式" value={mode} onChange={e=>setMode(e.target.value as "auto"|"custom")}><option value="auto">自动调度</option><option value="custom">自选主模型与协同模型</option></select></label>
 {mode==="custom"&&<><label>主模型<select aria-label="Siri 主模型" value={main} onChange={e=>{setMain(e.target.value);setReviewers(v=>v.filter(id=>id!==e.target.value))}}><option value="">请选择</option>{rows.map(m=><option key={m.tool} value={m.tool} disabled={!eligible.some(v=>v.tool===m.tool)}>{label(m)}</option>)}</select></label>
 <fieldset><legend>协同模型（最多 3 个）</legend><p>复杂问题才会调用协同模型；主模型暂不可用时，仅从已选且健康的模型中替代。</p>{rows.filter(m=>m.tool!==main).map(m=><label key={m.tool} className="siri-choice"><input type="checkbox" checked={reviewers.includes(m.tool)} disabled={!reviewers.includes(m.tool)&&(reviewers.length>=3||!eligible.some(v=>v.tool===m.tool))} onChange={e=>setReviewers(v=>e.target.checked?[...v,m.tool]:v.filter(id=>id!==m.tool))}/><span>{label(m)}</span></label>)}</fieldset></>}
 <button disabled={!canSave||saving} onClick={()=>void save()}>{saving?"保存中…":"保存 Siri 设置"}</button>{notice&&<p role="status">{notice}</p>}
 </>}
 </div>;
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
const stamp=(v:number)=>new Date(v).toLocaleDateString("zh-CN",{month:"2-digit",day:"2-digit"})+" "+clock(v);
export default function Solar(){
 const [provider,setProvider]=useState(""),[availability,setAvailability]=useState(""),[pageSize,setPageSize]=useState(25);
 const [data,setData]=useState<Snapshot|null>(null),[online,setOnline]=useState(false),[paused,setPaused]=useState(false),[error,setError]=useState(""),[selected,setSelected]=useState(""),[tab,setTab]=useState<Tab>("overview"),[filter,setFilter]=useState("all"),[historyModel,setHistoryModel]=useState(""),[search,setSearch]=useState(""),[expanded,setExpanded]=useState<Record<string,boolean>>({primary:true,backup:true}),[orbitPage,setOrbitPage]=useState(0),[pending,setPending]=useState(""),[toggleError,setToggleError]=useState(""),[copyState,setCopyState]=useState(""),[settingsPending,setSettingsPending]=useState(false),[settingsError,setSettingsError]=useState("");
 useEffect(()=>setPageSize(25),[filter,historyModel,tab]);
 const [centerMode,setCenterMode]=useState(()=>{try{const v=localStorage.getItem("solar-center-mode")??"auto";return v==="auto"||Object.hasOwn(clientLabels,v)&&!["other","multi"].includes(v)?v:"auto"}catch{return "auto"}});
 const selectCenter=(v:string)=>{setCenterMode(v);try{localStorage.setItem("solar-center-mode",v)}catch{}};
 const view=tab==="history"?"history":"summary";
 const viewRef=useRef(view);viewRef.current=view;
 const dataRef=useRef<Snapshot|null>(null),lastSummaryAt=useRef(0);
 const inFlight=useRef<{view:string;task:Promise<Snapshot|null>}|null>(null);
 const liveInFlight=useRef<Promise<any>|null>(null);
 const accept=useCallback((next:any)=>{
   const merged=mergeMonitorSnapshot(dataRef.current,next) as Snapshot|null;
   if(merged){dataRef.current=merged;setData(merged);setOnline(true);setError("")}return merged;
 },[]);
 const refresh=useCallback(async()=>{
   const requested=view,old=inFlight.current;if(old?.view===requested)return old.task;
   const task=(async()=>{try{
     const r=await fetch("/api/monitor?view="+requested,{cache:"no-store",credentials:"same-origin"});if(!r.ok)throw Error(r.status===401?"请先登录":"监控数据暂不可用 "+r.status);
     const next=await r.json();if(viewRef.current!==requested)return null;lastSummaryAt.current=Date.now();return accept(next);
   }catch(e){if(viewRef.current===requested){setOnline(false);setError(e instanceof Error?e.message:"刷新失败")}return null}})();
   inFlight.current={view:requested,task};try{return await task}finally{if(inFlight.current?.task===task)inFlight.current=null}
 },[view,accept]);
 const refreshLive=useCallback(async()=>{
   if(liveInFlight.current)return liveInFlight.current;
   const task=(async()=>{try{
     const r=await fetch("/api/monitor?view=live",{cache:"no-store",credentials:"same-origin"});if(!r.ok)throw Error(r.status===401?"请先登录":"实时状态暂不可用 "+r.status);
     return accept(await r.json());
   }catch(e){setOnline(false);setError(e instanceof Error?e.message:"实时刷新失败");return null}})();
   liveInFlight.current=task;try{return await task}finally{if(liveInFlight.current===task)liveInFlight.current=null}
 },[accept]);
 useEffect(()=>{
   // Opening/unhiding a page always refreshes the summary immediately; then
   // inexpensive foreground activity polls detect even very short calls.
   if(paused){if(tab==="history")void refresh();return}
   let stop=false,t:ReturnType<typeof setTimeout>,generation=0;
   async function tick(full=false){
     const g=++generation;if(stop||document.visibilityState!=="visible")return;
     const needsSummary=full||!dataRef.current||Date.now()-lastSummaryAt.current>=summaryInterval;
     const snap=await (needsSummary?refresh():refreshLive());
     if(stop||g!==generation||document.visibilityState!=="visible")return;
     const hot=!!snap&&(observedActive(snap).length>0||(snap.recentCompleted? snap.serverTime-snap.recentCompleted.updated_at<20000:snap.events.some(e=>e.dispatched===1&&snap.serverTime-e.updated_at<20000)));
     t=setTimeout(()=>void tick(),tab==="overview"||tab==="history"?liveInterval(hot):summaryInterval);
   }
   const visibility=()=>{clearTimeout(t);generation++;if(document.visibilityState==="visible")void tick(true)};
   document.addEventListener("visibilitychange",visibility);void tick(true);
   return()=>{stop=true;generation++;clearTimeout(t);document.removeEventListener("visibilitychange",visibility)}
 },[refresh,refreshLive,paused,tab]);
 const models=data?.models??[],stats=data?.stats,events=data?.events??[],now=data?.serverTime??0;
 const latest=useMemo(()=>new Map((data?.latest??[]).filter(e=>data?.models.some(m=>m.tool+"_ask"===e.tool&&m.model===e.model&&m.provider===e.provider)).map(e=>[e.tool.replace(/_ask$/,""),e])),[data]);
 const realEvents:Event[]=useMemo(()=>observedActive(data),[data]);
 const activeByModel=useMemo(()=>new Map(realEvents.map(e=>[e.tool.replace(/_ask$/,""),e])),[realEvents]);
 const eventFor=(id:string)=>activeByModel.get(id)??latest.get(id);
 const activeModels=models.filter(m=>active(eventFor(m.tool))),current=models.find(m=>m.tool===selected),detail=eventFor(selected);
 const primary:Model[]=orbitPrimary(models);
 const primaryIds=new Set(primary.map(m=>m.tool));
 const lastCompleted=data?.recentCompleted??events.filter(e=>e.dispatched===1&&(e.state==="success"||e.state==="error")).sort((a,b)=>b.updated_at-a.updated_at)[0];
 const lastModel=models.find(m=>lastCompleted&&m.tool+"_ask"===lastCompleted.tool&&m.model===lastCompleted.model&&m.provider===lastCompleted.provider);
 const realActive=online&&!paused?activeModels.filter(m=>activeByModel.has(m.tool)):[];
 const recent=!!lastCompleted&&online&&!paused&&now-lastCompleted.updated_at>=0&&now-lastCompleted.updated_at<9000;
 const center=displayClient(online&&!paused?realEvents.map(e=>e.client_family??"other"):[],recent?lastCompleted?.client_family??"other":null,data?.lastClient??null,centerMode);
 const centerLabel=(clientLabels as Record<string,string>)[center.family]??"Solar";
 const centerCaption=center.source==="manual"?"手动标记":center.source==="active"?"当前调用客户端":center.source==="recent"?"最近调用客户端":center.source==="last"?"最近连接客户端":"等待识别客户端";
 const fleet:Model[]=orbitFleet(primary,realActive,recent?lastModel:null);
 const orbitPages=Math.max(1,Math.ceil(fleet.length/8)),page=Math.min(orbitPage,orbitPages-1);
 const skyModels:Model[]=fleet.slice(page*8,(page+1)*8);
 const choose=useCallback((id:string)=>setSelected(v=>v===id?"":id),[]);
 useEffect(()=>{if(tab!=="overview"||!selected)return;const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setSelected("")};window.addEventListener("keydown",close);return()=>window.removeEventListener("keydown",close)},[selected,tab]);
 const navigate=(next:Tab)=>{setTab(next);setSelected("");if(next==="history"){setHistoryModel("");setFilter("all")}window.scrollTo({top:0,behavior:"instant"})};
 const showHistoryFor=(id="")=>{setHistoryModel(id);setFilter("all");setTab("history");setSelected("");window.scrollTo({top:0,behavior:"instant"})};
 const filtered=events.filter(e=>(!historyModel||e.tool===historyModel+"_ask")&&(filter==="all"||e.state===filter));
 const toggleModel=async(m:Model)=>{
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
 };
 const copyEndpoint=async()=>{
  try{await navigator.clipboard.writeText(location.origin+"/mcp");setCopyState("已复制")}catch{setCopyState("请长按地址复制")}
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
 const providers=[...new Set(models.map(m=>m.provider))].sort();
 const filtering=!!(search.trim()||provider||availability);
 const available=models.filter(m=>m.state==="ready").length;
 const matches=models.filter(m=>(!provider||provider===m.provider)&&(!availability||
  (availability==="ready"?m.state==="ready":availability==="off"?!m.ownerEnabled:m.ownerEnabled&&m.state!=="ready"))).filter(m=>[m.short,m.label,m.provider,m.tool].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
 const grouped=modelGroups(matches);
 const costs=data?.siliconflow;
 const paidTotal=costs?.models.reduce((total,m)=>total+m.cost,0);
 const connText=error?"连接异常":paused?"已暂停":data?"实时连接":"连接中";
 return <main className="solar">
 <header className="hero-head">
  <h1><span className="logo" aria-hidden="true"/>Solar MCP</h1>
  <div className="controls">
   <button className="signal" aria-label={paused?"继续自动刷新":"暂停自动刷新"} title={paused?"继续自动刷新":"暂停自动刷新"} onClick={()=>setPaused(v=>!v)}>
    <i className={online&&!paused?"green":""}/>{online&&!paused?"在线":connText}<Icon id={paused?"play":"pause"}/>
   </button>
   {tab!=="quota"&&<button aria-label="刷新数据" title="刷新数据" onClick={()=>void refresh()}><Icon id="refresh"/></button>}
   <button className="settings-link" title="管理中心" aria-label="管理中心" aria-current={tab==="settings"?"page":undefined} onClick={()=>navigate(tab==="settings"?"overview":"settings")}><Icon id="settings"/></button>
  </div>
 </header>
 {error&&<p className="alert" role="alert">{error}，保留上次数据。</p>}
 {tab==="overview"&&<div className="overview">
 <section className="hero surface">
  <div className="orbit-head">
   <div><h2>模型星系</h2><p>{paused?"监控已暂停":!online?connText:realEvents.length?realEvents.length+" 个请求进行中":recent&&lastModel?lastModel.short+" · "+stateLabel(lastCompleted):"暂无进行中的请求"}</p></div>
   <button className="ready-link" onClick={()=>navigate("models")}>{data?available+" / "+models.length+" 就绪":"加载中"} <span>›</span></button>
  </div>
  <Orbit models={skyModels} primaryIds={primaryIds} latest={latest} activeByModel={activeByModel} online={online&&!paused} selected={selected} choose={choose} recentRoute={recent?lastModel?.tool??"":""} center={centerLabel}/>
  <div className="orbit-caption"><span>{centerCaption} · {centerLabel}</span><span>主力 {primary.length} · 备选 {models.length-primary.length}</span></div>
  {orbitPages>1&&<div className="orbit-pager"><button onClick={()=>setOrbitPage(Math.max(0,page-1))} disabled={page===0} aria-label="上一组主力模型">‹</button><span>主力星球 {page+1} / {orbitPages}</span><button onClick={()=>setOrbitPage(Math.min(orbitPages-1,page+1))} disabled={page===orbitPages-1} aria-label="下一组主力模型">›</button></div>}
 </section>
 <SFBalanceCard snapshot={data?.sfBalance??null} usage={data?.siliconflow} onSaved={refresh}/>
 <section className="surface summary" aria-label="最近24小时">
  <h2>近 24 小时</h2>
  <div className="metrics">
   <article><small>调用次数</small><strong>{fmt(stats?.calls)}</strong></article>
   <article><small>成功</small><strong className="positive">{fmt(stats?.success)}</strong></article>
   <article><small>失败</small><strong className={stats?.errors?"negative":""}>{fmt(stats?.errors)}</strong></article>
   <article><small>Token 用量</small><strong>{stats&&(stats.inputReported+stats.outputReported)>0?fmt(stats.inputTokens+stats.outputTokens):"—"}</strong></article>
  </div>
  {!!stats?.costReported&&<small>已报告费用 {cost(stats.knownCostUSD)}</small>}
 </section>
 <section className="surface recent">
  <div className="section-head"><h2>最近调用</h2><button className="text-button" onClick={()=>showHistoryFor()}>全部记录 ›</button></div>
  {events.slice(0,3).map(e=><button className="call" key={e.id} onClick={()=>showHistoryFor(e.tool.replace(/_ask$/,""))}>
   <i style={{background:colors[e.provider]??"#82aaff"}}/><span><b>{(models.find(m=>m.tool+"_ask"===e.tool)?.short??e.model).split(" · ")[0]}</b><small>{e.provider} · {clock(e.started_at)}</small></span>
   <span className={"tag "+e.state}>{stateLabel(e)}</span></button>)}
  {!events.length&&<p className="empty">{data?"暂无调用记录":"正在同步调用记录…"}</p>}
 </section>
 </div>}
  {tab==="models"&&<section className="page-panel"><div className="section-head"><div><h2>模型 <span className="muted">{filtering?matches.length+" / ":""}{models.length||"—"}</span></h2><p>{available} 条就绪 · 点按模型查看详情</p></div><button className="text-button" onClick={()=>navigate("settings")}>Siri 管理 ›</button></div>{toggleError&&<p className="alert" role="alert">{toggleError}</p>}<div className="search-tools"><input className="search" type="search" placeholder="搜索模型或提供商" aria-label="搜索模型或提供商" value={search} onChange={e=>setSearch(e.target.value)}/>
 <select aria-label="供应商" value={provider} onChange={e=>setProvider(e.target.value)}>
 <option value="">全部供应商</option>{providers.map(p=><option key={p}>{p}</option>)}</select>
 <select aria-label="可用状态" value={availability} onChange={e=>setAvailability(e.target.value)}><option value="">全部状态</option><option value="ready">已就绪</option><option value="issue">待处理</option><option value="off">未启用</option></select></div>
 {filtering&&<button className="text-button" onClick={()=>{setProvider("");setAvailability("");setSearch("")}}>清除筛选</button>}
 {!matches.length&&<p className="empty">{data?"没有符合条件的模型":"正在读取模型…"}</p>}
 {groups.map(t=>{const items=grouped[t.id],opened=filtering||!!expanded[t.id];if(!items.length&&filtering)return null;return <div className="surface model-group" aria-label={t.label} key={t.id}><button className="group-head" disabled={filtering} aria-expanded={opened} onClick={()=>setExpanded(v=>({...v,[t.id]:!v[t.id]}))}><div><b>{t.label} <small>{items.length}</small></b><p>{t.desc}</p></div>{!filtering&&<span className={"chevron "+(opened?"down":"")}>›</span>}</button>{opened&&<div className="model-list">{items.length?items.map(m=><div key={m.tool}><div className="model-row"><button className="model" onClick={()=>choose(m.tool)} aria-pressed={selected===m.tool}><i style={{background:colors[m.provider]??"#9badc9"}}/><span><b>{m.short.split(" · ")[0]}</b><small>{m.provider}{m.paid===true?" · 付费":""} · {modelState(m,eventFor(m.tool))}{m.budget?.warning&&!m.budget.exhausted?" · 预算将尽":""}</small></span><span className="chevron">›</span></button>{m.ownerEnabled!==undefined&&<button className={"model-switch "+(m.ownerEnabled?"on":"")+(m.ownerEnabled&&!m.configured?" waiting":"")} role="switch" aria-checked={m.ownerEnabled} aria-label={(m.ownerEnabled?"关闭 ":"启用 ")+m.short} disabled={!!pending} onClick={()=>void toggleModel(m)}><span/></button>}</div></div>):<p className="empty">暂无模型。</p>}</div>}</div>})}
 </section>}

 {tab==="quota"&&<QuotaPanel paused={paused}>
  {costs&&<details className="surface spend"><summary><div><b>硅基流动 · 本月预估费用</b><small>按用量估算，非账户余额</small></div><strong>¥{paidTotal?.toFixed(5)}</strong><span className="chevron">›</span></summary>
   <div className="quota-detail">{costs.models.map(m=><div className="spend-row" key={m.name}><span>{m.name}</span><small>{m.calls} 次</small><b>¥{m.cost.toFixed(5)}</b></div>)}
    <small>{costs.unlimited?"本地无消费上限，自动选模和交叉验证也可能收费。":"后台与语音剩余额度：今日 ¥"+costs.dayLeft.toFixed(4)+"，本月 ¥"+costs.monthLeft.toFixed(4)} 按北京时间统计，含 {costs.pending} 笔预留，以官方账单为准。</small>
   </div></details>}
  {data?.siliconflowBudgetAvailable===false&&<p className="alert">暂时无法读取硅基流动用量。</p>}
 </QuotaPanel>}
 {current&&<Details close={()=>setSelected("")}>
  <ModelDetail key={current.tool} m={current} e={detail} onClose={()=>setSelected("")} onHistory={()=>showHistoryFor(current.tool)} onRefresh={refresh} onToggle={()=>void toggleModel(current)} pending={!!pending}/>
  {toggleError&&<p className="alert" role="alert">{toggleError}</p>}
 </Details>}
 {tab==="settings"&&<section className="page-panel settings-grid">
 <div className="section-head"><div><h2>管理中心</h2><p>连接、API 和客户端兼容</p></div></div>
 <SiriPanel config={data?.settings?.siri??null} models={models} onSaved={refresh}/>
 <div className="surface settings-card"><h3>MCP 连接地址</h3><p>复制到支持 MCP 的客户端。</p><code>{location.origin}/mcp</code><button onClick={()=>void copyEndpoint()}>{copyState||"复制地址"}</button></div>
 <div className="surface settings-card"><h3>API 密钥管理</h3><p>管理各提供商的安全密钥、免费确认与启停。密钥不展示、不发送给客户端。</p><a href="/setup" className="action-link">打开 API 管理 ›</a></div>
 <div className="surface settings-card"><h3>星系中心</h3><p>只改变本机星系图的显示名称。</p><label>中心显示 <select className="search" aria-label="中心显示" value={centerMode} onChange={e=>selectCenter(e.target.value)}><option value="auto">自动识别（推荐）</option>{Object.entries(clientLabels).filter(([id])=>!["other","multi"].includes(id)).map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label><small>客户端名称由连接元数据报告，并非其内部模型版本或身份认证。</small></div>
 <div className="surface settings-card"><h3>客户端兼容</h3><div className="settings-row"><div><b>旧版独立模型工具</b><small>默认仅 3 个核心工具。开启后，旧客户端可使用当前已启用模型的 *_ask 入口。</small></div>{data?.settings&&<button className={"model-switch "+(data.settings.legacyTools?"on":"")} role="switch" aria-checked={data.settings.legacyTools} aria-label="旧版独立模型工具" disabled={settingsPending} onClick={()=>void toggleLegacy()}><span/></button>}</div>{settingsError&&<p role="alert" className="alert">{settingsError}</p>}<p>修改兼容设置或模型开关后，客户端可能需要刷新工具列表。不会启用收费模型。</p></div>
 <div className="surface settings-card"><h3>安全与会话</h3><p>仅监控此 MCP；提示词、回答及明文 API 密钥不会写入调用日志。关闭模型不会清除密钥、记录或冷却状态。</p><form method="post" action="/logout"><button type="submit">退出登录</button></form></div>
 </section>}

 {tab==="history"&&<section className="page-panel"><div className="section-head"><div><h2>调用记录</h2><p>最近 {data?.historyDays??7} 天 · 仅元数据</p></div></div>
 <div className="filters"><select aria-label="筛选模型" value={historyModel} onChange={e=>setHistoryModel(e.target.value)}><option value="">全部模型</option>{models.map(m=><option key={m.tool} value={m.tool}>{m.short} · {m.provider}</option>)}</select><select aria-label="筛选状态" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">全部状态</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
 {data?.historyIncluded===false&&<p className="page-note">正在读取完整最近7天记录…</p>}
 <div className="surface history-list">{filtered.length?filtered.slice(0,pageSize).map(e=><details key={e.id} className="history-item"><summary><i style={{background:colors[e.provider]??"#9badc9"}}/><div><b>{models.find(m=>m.tool+"_ask"===e.tool)?.short??e.model}</b><small>{stamp(e.started_at)} · {e.provider}</small></div><span className={"tag "+e.state}>{stateLabel(e)}</span><span className="chevron">›</span></summary><div className="history-detail"><small>耗时 {duration(e.duration_ms)} · Token {fmt(e.input_tokens)} / {fmt(e.output_tokens)} · {cost(e.cost_usd)}</small>{e.error_code&&<small>错误代码：{e.error_code}</small>}</div></details>):<p className="empty">暂无符合条件的调用记录。</p>}</div>
 {filtered.length>pageSize&&<button className="more" onClick={()=>setPageSize(n=>n+25)}>再看 {Math.min(25,filtered.length-pageSize)} 条</button>}
 </section>}
 <footer>不记录提问和回答 {data?" · "+clock(now):""}</footer>
 <nav className="navigation" aria-label="监控导航">{tabs.map(t=><button key={t.id} aria-current={tab===t.id?"page":undefined} onClick={()=>navigate(t.id)} className={tab===t.id?"nav-active":""}><Icon id={t.id}/>{t.label}</button>)}</nav>
 </main>;
}

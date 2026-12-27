"use client";
import {useEffect,useState,useMemo,useCallback} from "react";
type Model={tool:string;model:string;label:string;short:string;provider:string;group:string;configured:boolean;tier?:string;state?:string;health?:{cooldown_seconds:number}};
type Event={id:string;tool:string;model:string;provider:string;state:string;started_at:number;updated_at:number;dispatched:number;duration_ms:number|null;input_tokens:number|null;output_tokens:number|null;cost_usd:number|null;error_code:string|null};
type Stats={attempts:number;calls:number;success:number;errors:number;blocked:number;inputTokens:number;outputTokens:number;inputReported:number;outputReported:number;knownCostUSD:number|null;costReported:number};
type Quota={id:string;provider:string;url:string;note:string;state:string;unit?:string;limit?:number;used?:number;remaining?:number;usedTokens?:number|null;reset?:string;zeroDollarLimit?:boolean;local24h?:{calls:number;inputTokens:number|null;outputTokens:number|null}|null};
type QuotaData={providers:Quota[];serverTime:number};
type Snapshot={models:Model[];events:Event[];latest:Event[];stats:Stats;serverTime:number;historyDays:number};
const labels:Record<string,string>={checking:"检查额度",running:"调用中",success:"成功",error:"失败",blocked:"已拦截",interrupted:"中断"};
const colors:Record<string,string>={"Google AI Studio":"#87bfff","火山方舟":"#ffa978","Z.ai":"#c5adff","Groq":"#68e2c4","Cloudflare Workers AI":"#fc9567","OpenRouter":"#abb5e9","AMD Radeon Cloud":"#ef7777","NVIDIA NIM":"#8bd460"};
const fmt=(n?:number|null)=>n==null?"—":n.toLocaleString("zh-CN");
const cost=(n?:number|null)=>n==null?"未报告":n===0?"$0":"$"+n.toFixed(8).replace(/0+$/,"");
const duration=(n?:number|null)=>n==null?"—":n<1000?n+" ms":(n/1000).toFixed(2)+" s";
const clock=(n:number)=>new Date(n).toLocaleTimeString("zh-CN",{hour12:false});
const stateLabel=(e?:Event)=>!e?"暂无记录":e.error_code==="HTTP_429"?"暂时限流":e.error_code==="HTTP_503"?"暂不可用":e.error_code==="PRECHECK_BLOCKED"?"免费检查拦截":labels[e.state]??e.state;
const active=(e?:Event)=>!!e&&["checking","running"].includes(e.state);
const stars=Array.from({length:60},(_,i)=>({x:(31+i*137.31)%640,y:(17+i*87.19)%610,r:i%9===0?1.4:.6,opacity:(i%8+2)/13}));
const units:Record<string,string>={requests:"次",points:"点",tokens:"Token",neurons:"Neurons"};
const qfmt=(n?:number|null,u?:string)=>n==null?"—":u==="points"?n.toLocaleString("zh-CN",{maximumFractionDigits:8}):fmt(n);
function QuotaRow({q}:{q:Quota}){
 const live=q.state==="live",unit=units[q.unit??""]??"",local=q.local24h;
 const observed=local&&(local.inputTokens!=null||local.outputTokens!=null)?fmt((local.inputTokens??0)+(local.outputTokens??0))+" Token":"暂无已报告 Token";
 const primary=live?qfmt(q.remaining,q.unit)+" "+unit:q.state==="limit_only"?qfmt(q.limit,q.unit)+" "+unit:q.state==="unconfigured"?"未配置":q.state==="disabled"?"未启用":q.state==="standby"?"备用":q.state==="unavailable"?"暂无法读取":q.state==="unprotected"?"非零美元限额":"查看官方额度";
 return <article className="quota-row">
 <div className="quota-title"><b>{q.provider}</b><a href={q.url} target="_blank" rel="noreferrer">官方额度 ↗</a></div>
 <strong className={live?"quota-live":q.state==="unprotected"?"quota-warn":""}>{primary}</strong>
 <small>{live?"剩余 / 总额 "+qfmt(q.limit,q.unit)+" "+unit+" · 已用 "+qfmt(q.used,q.unit):q.state==="limit_only"?"已确认上限 · 实际余额未知":q.state==="console"?"实时余额未开放给本服务":q.state==="unprotected"?"请确认零美元保护，否则禁止调用":q.state==="unavailable"?"未将未知余额显示为 0":""}{q.reset?" · "+q.reset+" 重置":""}</small>
 {live&&q.limit!=null&&q.limit>0&&<div className="quota-track" aria-label="剩余额度"><span style={{width:Math.max(0,Math.min(100,100*(q.remaining??0)/q.limit))+"%"}}/></div>}
 {q.usedTokens!=null&&<small>账户今日已用 {fmt(q.usedTokens)} Token</small>}
 <small>本 MCP 最近24小时：{observed}{local==null?"":" · "+fmt(local.calls)+" 次调用"}</small>
 <small>{q.note}</small>
 </article>;
}
function QuotaPanel({paused}:{paused:boolean}){
 const [data,setData]=useState<QuotaData|null>(null),[loading,setLoading]=useState(false),[err,setErr]=useState(""),[expanded,setExpanded]=useState(false);
 const refresh=useCallback(async(signal?:AbortSignal)=>{setLoading(true);try{const r=await fetch("/api/quotas",{credentials:"same-origin",cache:"no-store",signal});if(!r.ok)throw Error(r.status===401?"请先登录":"额度读取失败 "+r.status);const v=await r.json();if(!signal?.aborted){setData(v);setErr("")}}catch(e){if(!signal?.aborted)setErr(e instanceof Error?e.message:"额度读取失败")}finally{if(!signal?.aborted)setLoading(false)}},[]);
 useEffect(()=>{if(paused)return;const controller=new AbortController();let t:ReturnType<typeof setTimeout>;async function tick(){if(controller.signal.aborted)return;if(document.visibilityState==="visible")await refresh(controller.signal);if(!controller.signal.aborted)t=setTimeout(tick,120000)}void tick();return()=>{controller.abort();clearTimeout(t)}},[paused,refresh]);
 const primary=data?.providers.filter(q=>["amd","openrouter","ark"].includes(q.id))??[],others=data?.providers.filter(q=>!["amd","openrouter","ark"].includes(q.id))??[];
 return <section className="panel clean-list quotas" aria-label="免费额度">
 <div className="section-head"><h2>剩余免费额度</h2><button disabled={loading} onClick={()=>void refresh()}>{loading?"读取中…":"刷新额度"}</button></div>
 {err&&<p className="alert" role="alert">{err}；{data?"下方为上次快照。":"余额未知。"}</p>}
 {data?<><div className="quota-grid">{primary.map(q=><QuotaRow key={q.id} q={q}/>)}</div><button className="quota-toggle" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?"收起其他提供商":"查看其他提供商"} ({others.length})</button>{expanded&&<div className="quota-grid">{others.map(q=><QuotaRow key={q.id} q={q}/>)}</div>}<p className="quota-foot">更新 {clock(data.serverTime)} · 只读查询，不调用模型。Token、次数、点数不可相加；本地统计不是账户剩余。</p></>:<p className="empty">{loading?"正在读取提供商余额…":"点击刷新额度。"}</p>}
 </section>;
}
export default function Solar(){
 const [data,setData]=useState<Snapshot|null>(null),[online,setOnline]=useState(false),[paused,setPaused]=useState(false),[error,setError]=useState(""),[selected,setSelected]=useState(""),[showNames,setShowNames]=useState(false),[showModels,setShowModels]=useState(false),[showHistory,setShowHistory]=useState(false),[filter,setFilter]=useState("all");
 const refresh=useCallback(async()=>{try{const r=await fetch("/api/monitor",{cache:"no-store",credentials:"same-origin"});if(!r.ok)throw Error(r.status===401?"请先登录":"监控数据暂不可用 "+r.status);setData(await r.json());setOnline(true);setError("")}catch(e){setOnline(false);setError(e instanceof Error?e.message:"刷新失败")}},[]);
 useEffect(()=>{let stop=false,t:ReturnType<typeof setTimeout>;async function tick(){if(stop)return;if(document.visibilityState==="visible")await refresh();if(!stop&&!paused)t=setTimeout(tick,2500)}void tick();return()=>{stop=true;clearTimeout(t)}},[refresh,paused]);
 const models=data?.models??[],stats=data?.stats,events=data?.events??[],now=data?.serverTime??0;
 const latest=useMemo(()=>new Map((data?.latest??[]).filter(e=>data?.models.some(m=>m.tool+"_ask"===e.tool&&m.model===e.model&&m.provider===e.provider)).map(e=>[e.tool.replace(/_ask$/,""),e])),[data]);
 const activeModels=models.filter(m=>active(latest.get(m.tool))),current=models.find(m=>m.tool===selected),detail=latest.get(selected);
 const positions=useMemo(()=>{const direct=models.filter(m=>m.group==="direct"),router=models.filter(m=>m.group==="router");return [direct.slice(0,Math.ceil(direct.length/2)),direct.slice(Math.ceil(direct.length/2)),router].flatMap((g,k)=>g.map((m,i)=>{const a=-Math.PI/2+(i+(k===1?.5:0))*Math.PI*2/Math.max(1,g.length),r=[102,174,255][k];return {...m,x:320+Math.cos(a)*r,y:305+Math.sin(a)*r,rad:k===2?10:direct.length>20?10:14}}))},[models]);
 const lit=(m:Model)=>{const e=latest.get(m.tool);return online&&!!e&&e.dispatched===1&&(active(e)||now-e.updated_at<15000)};
 const choose=(id:string)=>setSelected(v=>v===id?"":id);
 const filtered=events.filter(e=>(!selected||e.tool===selected+"_ask")&&(filter==="all"||e.state===filter));
 const visible=showHistory?filtered:filtered.slice(0,3);
 return <main className="solar"><header className="hero-head"><div><p className="kicker">SOLAR MCP</p><h1>模型星系</h1></div><div className="header-actions"><a href="/setup">API 管理</a><button onClick={()=>setPaused(v=>!v)}>{paused?"继续":"暂停"}</button></div></header>
 <div className="signal"><span><i className={online&&!paused?"green":""}/>{error?"连接异常":paused?"已暂停":data?"实时连接":"连接中"}</span><button onClick={()=>void refresh()}>刷新</button></div>
 {error&&<p className="alert" role="alert">{error}，保留上次数据。</p>}
 <QuotaPanel paused={paused}/>
 <section className="hero panel"><div className="orbit-head"><div><h2>{activeModels.length?activeModels.length+" 个模型正在调用":data?"当前空闲":"正在连接"}</h2><p>{activeModels.length?activeModels.map(m=>m.short).join(" · "):"真实调用才会点亮行星"}</p></div><button aria-pressed={showNames} onClick={()=>setShowNames(v=>!v)}>{showNames?"隐藏名称":"显示名称"}</button></div>
 <svg className="sky" viewBox="0 0 640 610" aria-label="太阳系模型监控">
 <defs><radialGradient id="space"><stop stopColor="#182b47"/><stop offset="1" stopColor="#060b15"/></radialGradient><radialGradient id="sun"><stop stopColor="#fff4cd"/><stop offset=".65" stopColor="#ffc078"/><stop offset="1" stopColor="#d67542"/></radialGradient>
 {Object.entries(colors).map(([p,c],i)=><radialGradient key={p} id={"planet"+i} cx="32%" cy="25%" r="85%"><stop stopColor={c}/><stop offset=".9" stopColor="#1b263f"/></radialGradient>)}</defs>
 <rect width="640" height="610" fill="url(#space)"/>{stars.map((s,i)=><circle key={i} {...s} fill="#c5ddff"/>)}
 {[102,174,255].map(r=><circle key={r} cx="320" cy="305" r={r} fill="none" stroke="#6a82a3" strokeOpacity=".35" strokeDasharray="2 7"/>)}
 {positions.filter(lit).map(m=><g key={m.tool}><line x1="320" y1="305" x2={m.x} y2={m.y} stroke={colors[m.provider]} strokeWidth="2" opacity=".8"/><circle className="orbit-signal" r="4" fill={colors[m.provider]}><animateMotion dur="1.7s" repeatCount="indefinite" path={"M 320 305 L "+m.x+" "+m.y}/></circle></g>)}
 <circle cx="320" cy="305" r="54" fill="#ffb975" opacity=".1"/><circle cx="320" cy="305" r="43" fill="#ffb975" opacity=".15"/><circle cx="320" cy="305" r="34" fill="url(#sun)" style={{filter:"drop-shadow(0 0 18px #f7ad63)"}}/><text x="320" y="306" textAnchor="middle" fill="#401f0b" fontSize="19" fontWeight="800">GPT</text><text x="320" y="322" textAnchor="middle" fill="#582b16" fontSize="10">MCP</text>
 {positions.map(m=>{const e=latest.get(m.tool),color=colors[m.provider]??"#a5b5f3",idx=Object.keys(colors).indexOf(m.provider),glow=lit(m),chosen=selected===m.tool;return <g key={m.tool} className="planet" role="button" tabIndex={0} aria-label={m.label+" "+(e?stateLabel(e):"暂无记录")} aria-pressed={chosen} onClick={()=>choose(m.tool)} onKeyDown={ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();choose(m.tool)}}}><title>{m.label}</title><circle cx={m.x} cy={m.y} r={m.rad+15} fill="transparent"/>{(glow||chosen||active(e))&&<circle cx={m.x} cy={m.y} r={m.rad+6} stroke={e?.state==="error"?"#ffaaaa":color} strokeWidth="2" fill="none" className={glow?"planet-pulse":""}/>}<circle cx={m.x} cy={m.y} r={m.rad} stroke={chosen?"white":color} strokeWidth={glow?2:1} fill={idx>=0?"url(#planet"+idx+")":color} opacity={glow||chosen?1:.65}/>{(showNames||glow||chosen||active(e))&&<text x={m.x} y={m.y+m.rad+17} textAnchor="middle" fontSize="13" fill={glow||chosen?"#fff":"#c0d3ed"} className="planet-label">{m.short}</text>}</g>})}
 </svg><div className="orbit-caption"><span>{models.length?models.length+" 个模型":"—"}</span><span>点选行星查看模型</span><span>外环 OpenRouter</span></div>
 {current&&<div className="selected"><div><b>{current.label}</b><small>{current.provider} · {current.state==="disabled_by_tier"?"分级未启用":current.state==="cooldown"?"冷却中 "+current.health?.cooldown_seconds+"s":current.state==="not_confirmed"?"免费条件未确认":detail?stateLabel(detail):current.configured?"已配置":"未配置"}</small></div><button onClick={()=>setSelected("")}>关闭</button><div className="selected-stats"><span>耗时 <strong>{duration(detail?.duration_ms)}</strong></span><span>Token <strong>{fmt(detail?.input_tokens)} / {fmt(detail?.output_tokens)}</strong></span><span>费用 <strong>{cost(detail?.cost_usd)}</strong></span></div></div>}
 </section>
 <section className="summary" aria-label="最近24小时"><article><small>调用 / 24h</small><strong>{fmt(stats?.calls)}</strong></article><article><small>成功</small><strong>{fmt(stats?.success)}</strong></article><article><small>已用 Token / 24h</small><strong>{stats&&(stats.inputReported+stats.outputReported)>0?fmt(stats.inputTokens+stats.outputTokens):"—"}</strong></article><article><small>已报告费用</small><strong>{stats?.costReported?cost(stats.knownCostUSD):"—"}</strong></article></section>
 <section className="panel clean-list"><div className="section-head"><h2>{current?current.short+" 调用记录":"最近调用"}</h2><button aria-expanded={showHistory} onClick={()=>setShowHistory(v=>!v)}>{showHistory?"收起":"全部记录"}</button></div>
 {showHistory&&<div className="filters"><select aria-label="筛选状态" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">全部状态</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>{selected&&<button onClick={()=>setSelected("")}>全部模型</button>}<small>失败 {fmt(stats?.errors)} · 拦截 {fmt(stats?.blocked)}</small></div>}
 {visible.length?visible.map(e=><div className="history-row" key={e.id}><i style={{background:colors[e.provider]??"#9badc9"}}/><div><b>{models.find(m=>m.tool+"_ask"===e.tool)?.short??e.model}</b><small>{clock(e.started_at)} · {e.provider} · {duration(e.duration_ms)}{showHistory?" · "+fmt(e.input_tokens)+" / "+fmt(e.output_tokens)+" Token · "+cost(e.cost_usd):""}{showHistory&&e.error_code?" · "+e.error_code:""}</small></div><span className={"tag "+e.state}>{stateLabel(e)}</span></div>):<p className="empty">暂无{selected?"该模型的":""}调用；记录会自动出现。</p>}
 </section>
 <section className="panel clean-list"><button className="disclosure" aria-expanded={showModels} onClick={()=>setShowModels(v=>!v)}><span><b>全部模型</b> <small>{models.length||"—"}</small></span><span>{showModels?"收起":"展开"}</span></button>
 {showModels&&<div className="model-grid">{models.map(m=>{const e=latest.get(m.tool);return <button key={m.tool} onClick={()=>choose(m.tool)} aria-pressed={selected===m.tool} className={selected===m.tool?"model chosen":"model"}><i style={{background:colors[m.provider]??"#9badc9"}}/><span><b>{m.short}</b><small>{m.provider} · {m.tier??""}</small></span><em className={"tag "+(e?.state??"")}>{m.state==="disabled_by_tier"?"分级未启用":m.state==="cooldown"?"冷却中 "+m.health?.cooldown_seconds+"s":m.state==="not_confirmed"?"免费条件未确认":e?stateLabel(e):m.configured?"已配置":"未配置"}</em></button>})}</div>}
 </section>
 <footer>仅监控本 MCP · 最近 {data?.historyDays??7} 天 · 不记录问题和回答 {data?" · "+clock(now):""}</footer>
 </main>
}

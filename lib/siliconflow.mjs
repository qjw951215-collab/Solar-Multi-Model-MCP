import {failures,readMetadataJson} from "./paid-chat.mjs";
// Half-microyuan units. Round each request up to the next unit.
// https://www.siliconflow.cn/pricing — input/output/cache per token in ledger units.
// Reserve at peak uncached rates. Apply discounts only upon confirmed usage.
const unit=2_000_000, dayCap=1_300_000, monthCap=40_000_000;
export const freeSF=Object.freeze({
 sf_qwen3_8b:"Qwen/Qwen3-8B",
 sf_hunyuan_mt:"tencent/Hunyuan-MT-7B",
 sf_glm_z1:"THUDM/GLM-Z1-9B-0414"
});
export const paidSF=Object.freeze({
 sf_kimi_code:["moonshotai/Kimi-K2.7-Code","Kimi K2.7 Code",13,54,2.6],
 sf_kimi_26:["Pro/moonshotai/Kimi-K2.6","Kimi K2.6 Pro",13,54,2.2],
 sf_deepseek:["deepseek-ai/DeepSeek-V4.1-Flash","DeepSeek V4.1 Flash",4,16,0.08],
 sf_glm_flash:["zai-org/GLM-5.3-Flash","GLM 5.3 Flash",1.6,5.6,0.46],
 sf_glm:["zai-org/GLM-5.3","GLM 5.3",16,56,4],
 sf_qwen:["Qwen/Qwen3.8-27B","Qwen3.8 27B",6,24],
 sf_deepseek_pro:["deepseek-ai/DeepSeek-V4-Pro","DeepSeek V4 Pro",24,48,2],
 sf_hy_flash:["tencent/Hy4.1-flash","Hy4.1 Flash",1,4,0.04],
 sf_longcat:["meituan-longcat/LongCat-2.0","LongCat 2.0",10,40,0.2]
});
export const paidRoutes=Object.fromEntries(Object.entries(paidSF).map(([id,[model,label]])=>[id,{
 model,label:label+" · 硅基流动（付费）",tier:"experimental",siliconflow:true,paid:true,purpose:"限额付费备用"
}]));
const dateCN=now=>new Date(now+28800000).toISOString().slice(0,10);
export const schema="CREATE TABLE IF NOT EXISTS solar_sf_cost (id TEXT PRIMARY KEY, day TEXT NOT NULL, route TEXT NOT NULL, cost INTEGER NOT NULL CHECK(cost>=0), pending INTEGER NOT NULL)";
const valley=ms=>{
 const hour=new Date(ms+28800000).getUTCHours();
 return hour>=2&&hour<8;
};
export function amount(id,input,output,cached=0,discount=false){
 const [,,inRate,outRate,cacheRate=inRate]=paidSF[id];
 const hit=Number.isSafeInteger(cached)&&cached>=0&&cached<=input?cached:0;
 const cents=(input-hit)*Math.round(inRate*100)+output*Math.round(outRate*100)+hit*Math.round(cacheRate*100);
 return Math.ceil(cents/(id==="sf_deepseek"&&discount?200:100));
}
// One peak-rate reservation formula for both selection and the atomic ledger.
export function sfReservationUnits(id,prompt,maxTokens){
 if(!Object.hasOwn(paidSF,id)||typeof prompt!=="string"||!Number.isSafeInteger(maxTokens)||maxTokens<1)return null;
 return amount(id,new TextEncoder().encode(prompt).length+512,maxTokens+512);
}
export function sfBudgetCanFit(id,prompt,maxTokens,budget){
 if(budget?.available===true&&budget.unlimited===true)return sfReservationUnits(id,prompt,maxTokens)!==null;
 if(budget?.available!==true||!Number.isFinite(budget.dayLeft)||!Number.isFinite(budget.monthLeft)||budget.dayLeft<0||budget.monthLeft<0)return false;
 const cost=sfReservationUnits(id,prompt,maxTokens);
 return cost!==null&&cost<=Math.min(Math.round(budget.dayLeft*unit),Math.round(budget.monthLeft*unit));
}
export async function rejectSF(db,ticket){
 // Only a definitive HTTP refusal, never a timeout or ambiguous generation.
 await db.prepare("UPDATE solar_sf_cost SET cost=0,pending=0 WHERE id=? AND route=? AND pending=1").bind(ticket.key,ticket.id).run();
}
export async function holdSF(db,id,prompt,maxTokens,now=Date.now(),usageOnly=false){
 if(!db||!Object.hasOwn(paidSF,id))return null;
 const day=dateCN(now),month=day.slice(0,7),key=crypto.randomUUID();
 const cost=sfReservationUnits(id,prompt,maxTokens);
 if(cost===null)return null;
 await db.prepare(schema).bind().run();
 // Account for all charges even when local spending limits are off.
 if(usageOnly===true){
  const r=await db.prepare("INSERT INTO solar_sf_cost(id,day,route,cost,pending) VALUES(?,?,?,?,1)").bind(key,day,id,cost).run();
  return (r?.meta?.changes??r?.changes)===1?{key,id,started:now}:null;
 }
 // Check both shared limits and reserve in a single SQLite write.
 const r=await db.prepare(`INSERT INTO solar_sf_cost(id,day,route,cost,pending)
 SELECT ?,?,?,?,1 WHERE
 (SELECT COALESCE(SUM(cost),0) FROM solar_sf_cost WHERE day=?)+?<=?
 AND (SELECT COALESCE(SUM(cost),0) FROM solar_sf_cost WHERE day LIKE ?)+?<=?`)
 .bind(key,day,id,cost,day,cost,dayCap,month+"%",cost,monthCap).run();
 return (r?.meta?.changes??r?.changes)===1?{key,id,started:now}:null;
}
export async function settleSF(db,ticket,usage,now=Date.now()){
 const a=usage?.prompt_tokens,b=usage?.completion_tokens,total=usage?.total_tokens;
 if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||b<1||!Number.isSafeInteger(a+b)||total!==undefined&&total!==a+b)return;
 const reduced=valley(ticket.started)&&valley(now)&&dateCN(ticket.started)===dateCN(now);
 const cached=usage.prompt_tokens_details?.cached_tokens;
 await db.prepare("UPDATE solar_sf_cost SET cost=?,pending=0 WHERE id=? AND pending=1")
 .bind(amount(ticket.id,a,b,cached,reduced),ticket.key).run();
}
export async function readSF(db,now=Date.now()){
 const day=dateCN(now);
 let rows;
 try{rows=await db.prepare(`SELECT route, SUM(cost) monthly,SUM(CASE WHEN day=? THEN cost ELSE 0 END) daily,
 SUM(pending) pending, COUNT(*) calls FROM solar_sf_cost WHERE day LIKE ? GROUP BY route`).bind(day,day.slice(0,7)+"%").all();}
 catch(error){
  // A fresh BYOK DB may not yet have a paid ledger. A specifically absent
  // table means no local reservations, never a known provider balance.
  if(!/no such table:\s*(?:main\.)?solar_sf_cost\b/i.test(String(error?.message??"")))throw error;
  rows={results:[]};
 }
 const sum=k=>rows.results.reduce((n,r)=>n+r[k],0);
 return {day,dailyCost:sum("daily")/unit,monthlyCost:sum("monthly")/unit,dayLeft:Math.max(0,dayCap-sum("daily"))/unit,monthLeft:Math.max(0,monthCap-sum("monthly"))/unit,
 pending:sum("pending"),models:rows.results.map(r=>({name:paidSF[r.route]?.[1]??r.route,calls:r.calls,cost:r.monthly/unit}))};
}

// Only return fixed labels and a bounded delay. Never echo upstream text.
export function sfWait(headers,now=Date.now()){
 const raw=headers.get("retry-after")?.trim();
 if(!raw)return 0;
 const seconds=/^\d+$/.test(raw)?Number(raw):Math.ceil((Date.parse(raw)-now)/1000);
 return Number.isFinite(seconds)&&seconds>0?Math.min(seconds,86400):0;
}
export async function sfLimit(response){
 const seconds=sfWait(response.headers);
 let msg="";
 try{
  const value=await readMetadataJson(response);
  const message=value?.error?.message??value?.message??value?.error;
  if(typeof message==="string")msg=message.slice(0,2048);
 }catch{}
 const rules=[
  ["RPM",/\brpm\b|requests? per minute|每分钟请求/i],
  ["TPM",/\btpm\b|tokens? per minute|每分钟\s*token/i],
  ["RPH",/\brph\b|requests? per hour|每小时请求/i],
  ["RPD",/\brpd\b|requests? per day|每日请求/i],
  ["TPD",/\btpd\b|tokens? per day|每日\s*token/i],
  ["CONCURRENCY",/concurren|并发/i],["CAPACITY",/overload|capacity|负载|繁忙/i],
  ["IP",/\bip (address|limit|rate)|IP限制/i]
 ];
 const matches=rules.filter(([,re])=>re.test(msg));
 const type=matches.length===1?matches[0][0]:"UNKNOWN";
 const limit=response.headers.get("x-ratelimit-limit-requests")??msg.match(/\b(?:rpm(?: limit)?|requests? per minute(?: limit)?)\s*[:=]\s*(\d+)\b/i)?.[1];
 const ceiling=type==="RPM"&&/^\d{1,8}$/.test(limit)?" Limit="+Number(limit):"";
 return "SiliconFlow HTTP 429 "+type+ceiling+(seconds?" Retry-After="+seconds:"");
}
export function sfTestMessage(result){
 const original=result?.result?.content?.[0]?.text;
 const trace=typeof original==="string"&&original.match(/ Trace-ID=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/);
 const raw=trace?original.slice(0,trace.index):original;
 const suffix=trace?" 请求追踪 ID："+trace[1]:"";
 const m=typeof raw==="string"&&raw.match(/^SiliconFlow HTTP 429 (RPM|TPM|RPH|RPD|TPD|CONCURRENCY|CAPACITY|IP|UNKNOWN)(?: Limit=(\d{1,8}))?(?: Retry-After=(\d{1,5}))?$/);
 if(m){
  const labels={RPM:"每分钟请求数",TPM:"每分钟 Token 数",RPH:"每小时请求数",RPD:"每日请求数",TPD:"每日 Token 数",CONCURRENCY:"并发数",CAPACITY:"服务负载",IP:"IP 限制",UNKNOWN:"未识别具体限制"};
  return "HTTP 429 · "+labels[m[1]]+(m[2]?" · 上游报告上限 "+Number(m[2])+" RPM":"")+(m[3]?" · 上游建议等待 "+Number(m[3])+" 秒":"")+"。请等监控面板显示冷却结束后再测试。"+suffix;
 }
 if(raw==="SiliconFlow HTTP 401")return "HTTP 401 · 密钥无效或失效，请先使用只读目录检查；不重试。"+suffix;
 if(typeof raw==="string"&&/^SiliconFlow HTTP 403(?:（[^）]+）)?$/.test(raw))return raw+"。请核对官方账户权限或额度；不重试。"+suffix;
 if(raw==="SiliconFlow HTTP 402")return "HTTP 402 · 请核对硅基流动账户是否欠费。"+suffix;
 if(typeof raw==="string"&&raw.startsWith("route_cooldown:"))return "线路冷却中，本次未请求上游。";
 if(typeof raw==="string"&&raw.startsWith("budget_exhausted:"))return "本地预算不足，未发出请求。";
 const detail=typeof raw==="string"&&raw.match(/^SiliconFlow .+ SOLAR_DIAGNOSTIC=([A-Z_]+)$/)?.[1];
 if(Object.hasOwn(failures,detail))return "硅基流动："+failures[detail]+"。未自动重试。"+suffix;
 return "未收到有效响应，请查看监控记录"+suffix;
}

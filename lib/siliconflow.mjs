// Half-microyuan units. Round each request up to the next unit.
// Upper tariff (no cache or low-traffic discount). No provider balance access.
const unit=2_000_000, dayCap=1_300_000, monthCap=40_000_000;
export const paidSF=Object.freeze({
 sf_kimi_code:["moonshotai/Kimi-K2.7-Code","Kimi K2.7 Code",13,54],
 sf_kimi_26:["Pro/moonshotai/Kimi-K2.6","Kimi K2.6 Pro",13,54],
 sf_deepseek:["deepseek-ai/DeepSeek-V4.1-Flash","DeepSeek V4.1 Flash",4,16],
 sf_glm_flash:["zai-org/GLM-5.3-Flash","GLM 5.3 Flash",1.6,5.6],
 sf_glm:["zai-org/GLM-5.3","GLM 5.3",16,56],
 sf_qwen:["Qwen/Qwen3.8-27B","Qwen3.8 27B",6,24]
});
export const paidRoutes=Object.fromEntries(Object.entries(paidSF).map(([id,[model,label]])=>[id,{
 model,label:label+" · 硅基流动（付费）",tier:"experimental",siliconflow:true,paid:true,purpose:"限额付费备用"
}]));
const dateCN=now=>new Date(now+28800000).toISOString().slice(0,10);
export const schema="CREATE TABLE IF NOT EXISTS solar_sf_cost (id TEXT PRIMARY KEY, day TEXT NOT NULL, route TEXT NOT NULL, cost INTEGER NOT NULL CHECK(cost>=0), pending INTEGER NOT NULL)";
const amount=(id,input,output)=>Math.ceil(input*paidSF[id][2]+output*paidSF[id][3]);
export async function holdSF(db,id,prompt,maxTokens,now=Date.now()){
 if(!db||!Object.hasOwn(paidSF,id))return null;
 const day=dateCN(now),month=day.slice(0,7),key=crypto.randomUUID();
 const cost=amount(id,new TextEncoder().encode(prompt).length+512,maxTokens+512);
 await db.prepare(schema).bind().run();
 // Check both shared limits and reserve in a single SQLite write.
 const r=await db.prepare(`INSERT INTO solar_sf_cost(id,day,route,cost,pending)
 SELECT ?,?,?,?,1 WHERE
 (SELECT COALESCE(SUM(cost),0) FROM solar_sf_cost WHERE day=?)+?<=?
 AND (SELECT COALESCE(SUM(cost),0) FROM solar_sf_cost WHERE day LIKE ?)+?<=?`)
 .bind(key,day,id,cost,day,cost,dayCap,month+"%",cost,monthCap).run();
 return (r?.meta?.changes??r?.changes)===1?{key,id}:null;
}
export async function settleSF(db,ticket,usage){
 const a=usage?.prompt_tokens,b=usage?.completion_tokens,total=usage?.total_tokens;
 if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||b<1||!Number.isSafeInteger(a+b)||total!==undefined&&total!==a+b)return;
 await db.prepare("UPDATE solar_sf_cost SET cost=?,pending=0 WHERE id=? AND pending=1")
 .bind(amount(ticket.id,a,b),ticket.key).run();
}
export async function readSF(db,now=Date.now()){
 const day=dateCN(now);
 const rows=await db.prepare(`SELECT route, SUM(cost) monthly,SUM(CASE WHEN day=? THEN cost ELSE 0 END) daily,
 SUM(pending) pending, COUNT(*) calls FROM solar_sf_cost WHERE day LIKE ? GROUP BY route`).bind(day,day.slice(0,7)+"%").all();
 const sum=k=>rows.results.reduce((n,r)=>n+r[k],0);
 return {day,dayLeft:Math.max(0,dayCap-sum("daily"))/unit,monthLeft:Math.max(0,monthCap-sum("monthly"))/unit,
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
  const value=await response.json();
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
 return "SiliconFlow HTTP 429 "+type+(seconds?" Retry-After="+seconds:"");
}
export function sfTestMessage(result){
 const raw=result?.result?.content?.[0]?.text;
 const m=typeof raw==="string"&&raw.match(/^SiliconFlow HTTP 429 (RPM|TPM|RPH|RPD|TPD|CONCURRENCY|CAPACITY|IP|UNKNOWN)(?: Retry-After=(\d{1,5}))?$/);
 if(m){
  const labels={RPM:"每分钟请求数",TPM:"每分钟 Token 数",RPH:"每小时请求数",RPD:"每日请求数",TPD:"每日 Token 数",CONCURRENCY:"并发数",CAPACITY:"服务负载",IP:"IP 限制",UNKNOWN:"未识别具体限制"};
  return "HTTP 429 · "+labels[m[1]]+(m[2]?" · 上游建议等待 "+Number(m[2])+" 秒":"")+"。请等监控面板显示冷却结束后再测试。";
 }
 if(typeof raw==="string"&&raw.startsWith("route_cooldown:"))return "线路冷却中，本次未请求上游。";
 if(typeof raw==="string"&&raw.startsWith("budget_exhausted:"))return "本地预算不足，未发出请求。";
 return "未收到有效响应，请查看监控记录";
}

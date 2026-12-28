// A provider-independent view model. Only published values are displayed:
// actual remaining balances, then a verified snapshot, then a confirmed limit.
// No arithmetic on official snapshot strings, currency conversion, or guessed zeros.
const unitNames={requests:"次",points:"点",tokens:"Token",neurons:"Neurons",cny:"元",usd:"美元"};
const numeric=n=>typeof n==="number"&&Number.isFinite(n)&&n>=0;
const format=(n,u)=>n.toLocaleString("zh-CN",{maximumFractionDigits:u==="points"?8:6})+(u?" "+(unitNames[u]??u):"");
const balanceLabel=/^(?:(?:官方|当前|总|账户|可用|剩余|人民币|美元)\s*)*余额(?:\s*[（(][^）)]+[）)])?$/i;
const remainingLabel=/^(?:(?:官方|当前|实际|今日|每日|免费|账户|可用|共享)\s*)*剩余(?:额度|配额|次数|点数|Token|Neurons|请求数)?(?:\s*[（(][^）)]+[）)])?$/i;
const rateLabel=/^(?:(?:官方|账户|当前|最高|每分钟|模型|共享)\s*)*(?:速率上限|请求上限|RPM|最高 RPM|限速|每分钟请求)$/i;
const limitLabel=/^(?:(?:官方|账号|账户|每日|今日|日|免费|共享)\s*)*(?:额度上限|配额上限|请求上限|上限|额度|总额|总配额|总额度)$/i;
const currency=/^(?:[¥￥$€£]\s*\d[\d,.]*(?:…|\.\.\.)?|(?:CNY|USD|EUR)\s+\d[\d,.]*(?:…|\.\.\.)?)/i;
const actualString=v=>typeof v==="string"&&v.trim().length>0&&v.trim().length<=60&&!/未知|未展示|未公布|未提供|不公开|暂不可|待核对|unknown|n\/a|not available/i.test(v);
const snapshotType=(r)=>{
 if(!actualString(r?.value))return null;
 const label=r.label.trim();
 if(balanceLabel.test(label)||/^(?:available|current|remaining|account|total)\s+balance$/i.test(label))return currency.test(r.value.trim())||/元|美元|人民币|USD|CNY/i.test(r.value)?"balance":"remaining";
 if(remainingLabel.test(label)||/^(?:remaining|available)\s+(?:quota|credits|requests|tokens|points)$/i.test(label))return currency.test(r.value.trim())?"balance":"remaining";
 if(rateLabel.test(label)||/^(?:rate limit|max(?:imum)? rpm)$/i.test(label)||/^(?:官方|最高|当前|账户|共享|模型|每分钟|限流|速率|请求)\s*[^:：]*\b(?:RPM|TPM)\b/i.test(label))return "rate";
 if(limitLabel.test(label)||/^(?:daily|total)\s+(?:limit|quota)$/i.test(label))return "limit";
 return null;
};
function brief(value){
 // Keep full source value in the detailed row. Move only a trailing source
 // qualifier to its own line when it follows a compact amount.
 const s=value.trim(),m=s.match(/^(.+?)\s*[（(]([^）)]+)[）)]$/);
 return m&&m[1].length<=30?{value:m[1],qualifier:m[2]}:{value:s,qualifier:null};
}
export function quotaPresentation(q,serverTime){
 const snapshot=q.officialSnapshot,rows=snapshot?.rows??[];
 if(q.state==="live"&&numeric(q.remaining))return {kind:"live",value:format(q.remaining,q.unit),label:"官方实际剩余",status:"实时只读",source:"官方 API",checkedAt:Number.isFinite(serverTime)?serverTime:null,qualifier:null,primaryIndex:-1};
 // Never turn an unprotected key's allowance into a usable balance.
 if(q.state==="unprotected")return {kind:"unknown",value:"需核对",label:"零美元保护未确认",status:"不允许调用",source:null,checkedAt:null,qualifier:null,primaryIndex:-1};
 const ranked=["balance","remaining","rate","limit"];
 for(const type of ranked){
  const index=rows.findIndex(r=>snapshotType(r)===type);
  if(index<0)continue;
  const row=rows[index];
  const shown=brief(row.value);
  const qualifier=type==="limit"?" · 实际剩余未知":type==="rate"?" · 非余额":"";
  const state=q.state==="disabled"?"已停用 · ":q.state==="unconfigured"?"未配置 · ":q.state==="standby"?"备用 · ":"";
  return {kind:type,...shown,label:row.label+qualifier,status:state+(snapshot.stale?"上次记录 · 今日待更新":"今日已核对"),source:snapshot.source==="official_api"?"官方 API":"官方控制台",checkedAt:snapshot.checkedAt,primaryIndex:index};
 }
 if(q.state==="limit_only"&&numeric(q.limit))return {kind:"limit",value:format(q.limit,q.unit),label:"已确认上限 · 实际剩余未知",status:"非剩余额度",source:"官方规则",checkedAt:null,qualifier:null,primaryIndex:-1};
 const status=q.state==="unconfigured"?"未配置":q.state==="disabled"?"已停用":q.state==="standby"?"备用":q.state==="unavailable"?"暂无法读取":"待查询";
 return {kind:"unknown",value:"余额未知",label:"官方实际剩余",status,source:snapshot?(snapshot.source==="official_api"?"官方 API":"官方控制台"):null,checkedAt:snapshot?.checkedAt??null,qualifier:null,primaryIndex:-1};
}
export function quotaOrder(providers,serverTime){
 const rank=q=>q.id==="siliconflow"?0:({balance:1,live:2,remaining:2,limit:3,rate:4,unknown:5})[quotaPresentation(q,serverTime).kind];
 return [...providers].sort((a,b)=>rank(a)-rank(b));
}

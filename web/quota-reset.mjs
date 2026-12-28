// Published/verified daily quota schedules only. Their countdown is a calendar
// calculation, not a probe, balance, availability guarantee or local budget.
const schedules=Object.freeze({
 amd:Object.freeze({zone:"Asia/Shanghai",scope:"共享免费点数",source:"https://developer.amd.com.cn/radeon/tokenfactory"}),
 cloudflare:Object.freeze({zone:"UTC",scope:"共享每日 Neurons",source:"https://developers.cloudflare.com/workers-ai/platform/pricing/"}),
 openrouter:Object.freeze({zone:"UTC",scope:"免费模型共享日请求",source:"https://openrouter.ai/docs/api_reference/limits"}),
 orcarouter:Object.freeze({zone:"UTC",scope:"免费工作区日请求",source:"https://docs.orcarouter.ai/operations/errors"}),
 google:Object.freeze({zone:"America/Los_Angeles",scope:"项目 / 模型每日请求（RPD）",source:"https://aistudio.google.com/docs/rate-limits"})
});
const formatters=new Map();
function parts(epoch,zone){
 let f=formatters.get(zone);
 if(!f){f=new Intl.DateTimeFormat("en-GB",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});formatters.set(zone,f);}
 return Object.fromEntries(f.formatToParts(epoch).filter(x=>x.type!=="literal").map(x=>[x.type,Number(x.value)]));
}
function offsetAt(epoch,zone){
 const p=parts(epoch,zone);
 return Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second)-Math.floor(epoch/1000)*1000;
}
function nextMidnight(now,zone){
 const p=parts(now,zone),wall=Date.UTC(p.year,p.month-1,p.day+1);
 // Solve the wall-clock midnight in its IANA timezone. Use the offset
 // at the *next* midnight, not today's offset (DST may change meanwhile).
 let instant=wall;
 for(let i=0;i<3;i++)instant=wall-offsetAt(instant,zone);
 return instant;
}
const pad=n=>String(n).padStart(2,"0");
export function formatCountdown(ms){
 const s=Math.max(0,Math.ceil(ms/1000));
 return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(pad).join(":");
}
export function fixedQuotaReset(providerId,now){
 if(!Object.hasOwn(schedules,providerId)||!Number.isFinite(now)||!Number.isFinite(new Date(now).getTime()))return null;
 const policy=schedules[providerId],nextAt=nextMidnight(now,policy.zone),p=parts(nextAt,"Asia/Shanghai");
 return {...policy,nextAt,beijingTime:pad(p.hour)+":"+pad(p.minute),beijingDate:p.year+"-"+pad(p.month)+"-"+pad(p.day),countdown:formatCountdown(nextAt-now)};
}
export function fixedQuotaRows(providers,now){
 return providers.filter(p=>p.state!=="unconfigured"&&p.state!=="standby")
  .map(p=>({provider:p,reset:fixedQuotaReset(p.id,now)})).filter(x=>x.reset!==null)
  .sort((a,b)=>a.reset.nextAt-b.reset.nextAt||a.provider.id.localeCompare(b.provider.id));
}

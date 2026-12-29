import {hubActive,hubModels,hubConfigured} from './aihubmix.mjs';
import {tackleActive,tackleModels,tackleConfigured} from './tacklekey.mjs';
import {migratedProvider,migratedActive,aggregatorId} from './verified-providers.mjs';
import {isDuplicate} from "./selection.mjs";
import {snapshotProviders} from "./official-quota-snapshots.mjs";
// Owner-only read-only quota probes. Never dispatch inference, expose secrets,
// guess a remaining value from local history, or convert points into money.
import {modelsStatus,extraFreeModels,amdQuotaStatus} from './gemini-mcp.mjs';
const integer=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
const money=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
async function routerQuota(env,fetcher){
 try{
  const r=await fetcher('https://openrouter.ai/api/v1/key',{method:'GET',headers:{Authorization:'Bearer '+env.OPENROUTER_API_KEY.trim()},signal:AbortSignal.timeout(10000),redirect:'manual'});
  if(!r.ok)return {state:'unavailable',httpStatus:r.status};
  const k=(await r.json()).data, q=k?.free_model_daily_requests;
  const limit=integer(q?.limit),used=integer(q?.used),remaining=integer(q?.remaining);
  const protectedKey=k?.limit===0&&k?.limit_remaining===0;
  if(limit===null||used===null||remaining===null||remaining>limit||used>limit)return {state:'unavailable',zeroDollarLimit:protectedKey};
  return {state:protectedKey?'live':'unprotected',unit:'requests',limit,used,remaining,zeroDollarLimit:protectedKey,usageUSD:money(k?.usage),reset:'UTC 00:00'};
 }catch{return {state:'unavailable'};}
}
async function radeonQuota(env,fetcher){
 const a=await amdQuotaStatus(env,fetcher);
 if(!a.verified)return {state:'unavailable',httpStatus:a.httpStatus??null};
 return {state:'live',unit:'points',limit:a.limitPoints,used:a.usedPoints,remaining:a.remainingPoints,usedTokens:integer(a.todayTokens),reset:'北京时间 00:00'};
}
async function orcaQuota(fetcher){
 try{
  const r=await fetcher('https://api.orcarouter.ai/api/free-package/public',{method:'GET',signal:AbortSignal.timeout(10000),redirect:'manual'});
  if(!r.ok)return {state:'unavailable',httpStatus:r.status};
  const d=(await r.json()).data,route=d?.models?.find(x=>x.free_alias===extraFreeModels.orca_deepseek.model&&x.is_free_tier===true),tiers=route?.tiers??d?.free_tier?.tiers;
  const cap=integer(tiers?.find(t=>t.min_paid_usd===0)?.rpd);
  if(d?.active!==true||!route||cap===null||cap===0)return {state:'unavailable'};
  return {state:'limit_only',unit:'requests',limit:cap,reset:'UTC 00:00'};
 }catch{return {state:'unavailable'};}
}
const routeKeys=Object.keys(extraFreeModels);
export async function providerQuotas(env,fetcher=fetch,sharedPaidBudget,{probeLive=true}={}){
 const s=modelsStatus(env),router=routeKeys.filter(k=>!['siliconflow','orca','amd','google','nim','zai','groq','cloudflare'].some(f=>extraFreeModels[k][f]));
 const group=f=>routeKeys.filter(k=>extraFreeModels[k][f]);
 const defs=[
  {id:'aihubmix',provider:'AIHubMix',keys:Object.keys(hubModels).filter(id=>migratedProvider(env,id)==='aihubmix'),url:'https://console.aihubmix.com/topup?lang=zh-CN',note:'预充值余额、每日免费额度以官方控制台为准；不会自动充值。'},
  {id:'tacklekey',provider:'TackleKey',keys:Object.keys(tackleModels).filter(id=>tackleActive(env,id)),url:'https://tacklekey.com/wallet',note:'账户人民币预付余额与独立密钥限额，官方账单为准；不自动充值。'},
  {id:'amd',provider:'AMD Radeon Cloud',keys:['deepseek',...group('amd')],url:'https://developer.amd.com.cn/radeon/tokenfactory',note:'共享每日免费点数；不是 Token 余额或美元。'},
  {id:'orcarouter',provider:'OrcaRouter',keys:group('orca'),url:'https://www.orcarouter.ai/console/token',note:'当前官方零充值档上限；实际余额不公开，不能由本地记录推算。'},
  {id:'openrouter',provider:'OpenRouter',keys:router,url:'https://openrouter.ai/activity',note:'所有免费模型共享每日请求数；个别模型仍可能限流。'},
  {id:'ark',provider:'火山方舟',keys:['doubao'],url:'https://console.volcengine.com/ark',note:'一次性免费额度，不每日重置；实际剩余在官方控制台。'},
  {id:'google',provider:'Google AI Studio',keys:['gemini',...group('google')],url:'https://aistudio.google.com/rate-limit?timeRange=last-28-days',note:'项目及模型的 RPM、TPM、RPD 等限额；实际剩余请看官方控制台。'},
  {id:'groq',provider:'Groq',keys:group('groq'),url:'https://console.groq.com/settings/limits',note:'各模型及账户的请求/Token 限额；实际剩余请看官方控制台。'},
  {id:'cloudflare',provider:'Cloudflare Workers AI',keys:group('cloudflare'),url:'https://dash.cloudflare.com',note:'官方 Workers Free 共享日额度，实际 Neurons 余额请看控制台。'},
  {id:'nim',provider:'NVIDIA NIM',keys:group('nim'),url:'https://build.nvidia.com',note:'官方免费开发者计划；账号验证与密钥配置完成后才能调用。'},
  {id:'siliconflow',provider:'SiliconFlow',keys:group('siliconflow'),url:'https://cloud.siliconflow.cn/me/account/ak',note:'官方账户余额与速率额度未知；免费入口和付费备用线路分开。费用为本地估计，实际金额以平台账单为准。'},
  {id:'zai',provider:'Z.ai',keys:group('zai'),url:'https://z.ai/manage-apikey/apikey-list',note:'密钥仅作备用，目前无独立调用入口。'}
 ];
 const consolidated=hubConfigured(env)&&env.AIHUBMIX_VERIFIED_IDS?.length||tackleConfigured(env)&&env.TACKLEKEY_VERIFIED_IDS?.length;
 const shown=env.SOLAR_PAID_ONLY==='true'?defs.filter(d=>aggregatorId(d.id)||d.id==='siliconflow'):consolidated?defs.filter(d=>d.id==='aihubmix'||d.id==='tacklekey'&&tackleConfigured(env)||d.keys.some(id=>!isDuplicate(id,env)&&!migratedActive(env,id))):defs.filter(d=>d.id!=='tacklekey'||tackleConfigured(env));
 return Promise.all(shown.map(async ({keys,...d})=>{
  d.officialSnapshotWritable=snapshotProviders.has(d.id);
  if(env.SOLAR_PAID_ONLY==='true')d.note='仅使用按量付费线路，余额以官方账单为准，不自动充值。';
  keys=keys.filter(id=>(env.SOLAR_PAID_ONLY!=="true"||s[id]?.paid)&&!isDuplicate(id,env)&&(aggregatorId(d.id)?migratedProvider(env,id)===d.id:!migratedActive(env,id)));
  // Provider-level classification is driven by the actual enabled routes, not a browser allowlist. Mixed free/paid providers belong in the paid balance group.
  d.billingMode=env.SOLAR_PAID_ONLY==="true"||keys.some(id=>s[id]?.paid===true&&s[id]?.enabled===true)?"paid":"free";
  const ready=keys.some(k=>s[k]?.ready===true),configured=keys.some(k=>s[k]?.configured===true);
  if(d.id==='zai'&&!keys.length)return {...d,state:'standby'};
  if(d.id==='siliconflow'){
   const localPaidBudget=env.SILICONFLOW_PAID_CONFIRMED==='true'?sharedPaidBudget?.available===true?{available:true,...(sharedPaidBudget.unlimited===true?{unlimited:true}:{}),day:sharedPaidBudget.day,dayLeft:sharedPaidBudget.dayLeft,monthLeft:sharedPaidBudget.monthLeft,pending:sharedPaidBudget.pending}:{available:false}:undefined;
   return {...d,state:ready?'console':configured?'disabled':'unconfigured',localPaidBudget,officialRemaining:null};
  }
  if(!ready)return {...d,state:configured?'disabled':'unconfigured'};
  if(!probeLive&&['amd','openrouter','orcarouter'].includes(d.id))return {...d,state:'pending_live'};
  const result=d.id==='amd'?await radeonQuota(env,fetcher):d.id==='openrouter'?await routerQuota(env,fetcher):d.id==='orcarouter'?await orcaQuota(fetcher):d.id==='ark'&&env.ARK_LIMIT_400000_CONFIRMED==='true'&&env.ARK_FREE_ONLY_CONFIRMED!=='true'?{state:'limit_only',limit:400000,unit:'tokens'}:d.id==='cloudflare'?{state:'limit_only',limit:10000,unit:'neurons',reset:'UTC 00:00'}:{state:'console'};
  return {...d,...result};
 }));
}

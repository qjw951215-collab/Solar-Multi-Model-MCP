// Optional, read-only official account balance adapters. Never call inference here.
// AIHubMix official contract: https://docs.aihubmix.com/cn/api/Cli
// TackleKey uses New API: https://docs.newapi.pro/en/docs/api/management/token-management/usage-token-get
// Verify account-quota response against official console before opt-in.
// SiliconFlow's old account API is deprecated; preserve saved observations.
import {recordOfficialQuotaSnapshot} from './official-quota-snapshots.mjs';

const THROTTLE_MS=10000, TIMEOUT_MS=4000, MAX_BYTES=65536;
const secret=(v)=>typeof v==='string'&&v.trim().length>=8;
const eligible=(env,id)=>id==='aihubmix'?env.SOLAR_AIHUBMIX_BALANCE_SYNC==='true'&&secret(env.AIHUBMIX_MANAGEMENT_KEY):
 id==='tacklekey'?env.SOLAR_TACKLEKEY_BALANCE_SYNC==='true'&&secret(env.TACKLEKEY_API_KEY):false;
async function claim(env,id,now){
 const r=await env.DB.prepare("INSERT INTO official_balance_sync_attempts(provider,attempted_at) VALUES(?,?) ON CONFLICT(provider) DO UPDATE SET attempted_at=excluded.attempted_at WHERE official_balance_sync_attempts.attempted_at<=?").bind(id,now,now-THROTTLE_MS).run();
 return Number(r.meta?.changes??r.changes)===1;
}
async function boundedJSON(res){
 if(!res.ok||!res.body||Number(res.headers.get('Content-Length')??0)>MAX_BYTES)return null;
 const reader=res.body.getReader(),decoder=new TextDecoder();let total=0,body='';
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BYTES){await reader.cancel();return null}body+=decoder.decode(value,{stream:true})}
  return JSON.parse(body+decoder.decode());
 }finally{reader.releaseLock()}
}
function formatQuota(quota){
 if(!Number.isSafeInteger(quota)||quota<0)return null;
 // Exactly 500000 quota units per USD; preserve six fractional digits
 // without deriving balance from usage or key allowance.
 const units=BigInt(quota)*2n;
 const whole=units/1000000n,frac=String(units%1000000n).padStart(6,'0').replace(/0+$/,'').padEnd(2,'0');
 return '$'+whole+'.'+frac;
}
async function aihubmixRows(env,fetcher){
 const res=await fetcher('https://aihubmix.com/api/user/self',{
  method:'GET',headers:{Authorization:env.AIHUBMIX_MANAGEMENT_KEY.trim(),'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(TIMEOUT_MS)
 });
 const json=await boundedJSON(res);
 if(json?.success!==true)return null;
 const balance=formatQuota(json.data?.quota);
 if(balance===null)return null;
 const rows=[{label:'总可用余额',value:balance}];
 const spent=formatQuota(json.data?.used_quota);
 if(spent!==null)rows.push({label:'账户累计使用',value:spent});
 return rows;
}
function tackleAmount(quota,status){
 if(!Number.isSafeInteger(quota)||quota<0||status?.quota_display_type!=='CNY'||status.display_in_currency!==true
 ||!Number.isSafeInteger(status.quota_per_unit)||status.quota_per_unit<=0
 ||typeof status.usd_exchange_rate!=='number'||!Number.isFinite(status.usd_exchange_rate)||status.usd_exchange_rate<=0)return null;
 // CNY conversion uses current official status only, never a guessed rate.
 // Limit precision explicitly to eight decimal places; the underlying account
 // quota is independent of the inference token's own limit or used allowance.
 const value=quota/status.quota_per_unit*status.usd_exchange_rate;
 if(!Number.isFinite(value)||value>Number.MAX_SAFE_INTEGER)return null;
 return '¥'+value.toFixed(8).replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '.00');
}
async function tackleRows(env,fetcher){
 const signal=AbortSignal.timeout(TIMEOUT_MS);
 const [statusResponse,usageResponse]=await Promise.all([
  fetcher('https://api.tacklekey.com/api/status',{method:'GET',redirect:'error',signal}),
  fetcher('https://api.tacklekey.com/api/usage/token/',{method:'GET',headers:{Authorization:'Bearer '+env.TACKLEKEY_API_KEY.trim()},redirect:'error',signal})
 ]);
 const [status,usage]=await Promise.all([boundedJSON(statusResponse),boundedJSON(usageResponse)]);
 if(status?.success!==true||usage?.code!==true)return null;
 // Never accept data.total_available; that is the API token's own allowance.
 const balance=tackleAmount(usage.data?.user_quota?.total_available,status.data);
 return balance===null?null:[{label:'账户可用余额',value:balance}];
}
async function syncOne(env,id,fetcher,now,{trailing=false,clock=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 if(!eligible(env,id)||!env.DB)return;
 try{
  if(!await claim(env,id,now)){
   if(!trailing)return; // Full page refresh never waits for a throttled probe.
   // A completion inside the throttle window still deserves a trailing read.
   // Concurrent workers may wait once, but only the winner of the persistent
   // claim can issue the GET; no looping retries or long-lived jobs.
   const last=(await env.DB.prepare("SELECT attempted_at FROM official_balance_sync_attempts WHERE provider=?").bind(id).all()).results?.[0]?.attempted_at;
   if(!Number.isSafeInteger(last))return;
   await sleep(Math.min(THROTTLE_MS+25,Math.max(1,last+THROTTLE_MS+25-clock())));
   if(!await claim(env,id,clock()))return;
  }
  const rows=await (id==='aihubmix'?aihubmixRows:tackleRows)(env,fetcher);
  if(!rows)return;
  await recordOfficialQuotaSnapshot(env,{provider:id,source:'official_api',rows},Date.now());
 }catch{/* Preserve last good snapshot on every failure; no logging of payload/key. */}
}
export async function refreshOfficialBalances(env,ids=['aihubmix','tacklekey'],fetcher=fetch,now=Date.now(),options={}){
 await Promise.all([...new Set(ids)].filter(id=>eligible(env,id)).map(id=>syncOne(env,id,fetcher,now,options)));
}
export function deferOfficialBalances(defer,env,ids,fetcher){
 if(typeof defer!=='function'||![...ids].some(id=>eligible(env,id)))return;
 try{defer(refreshOfficialBalances(env,ids,fetcher,Date.now(),{trailing:true}))}catch{/* Balance read must not change the inference result. */}
}

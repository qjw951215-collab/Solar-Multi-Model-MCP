// Only owner-verified official quota observations, never credentials,
// inference calls or local estimates. Separate from live quota responses.
export const snapshotProviders=new Set(['amd','openrouter','orcarouter','cloudflare','google','groq','nim','ark','siliconflow','aihubmix','tacklekey']);
const sources=new Set(['official_console','official_api']);
const cnDay=ms=>new Date(ms+28800000).toISOString().slice(0,10);
const secret=/(?:https?:\/\/|Bearer\s|\b(?:sk-|gsk_|nvapi-|AIza|or-|ghp_)[\w-]{4,}|[\w.+-]+@[\w.-]+\.[a-z]{2,}|[a-z0-9_-]{40,})/i;
function safeText(s,max){return typeof s==='string'&&s===s.trim()&&s.length>0&&s.length<=max&&!/[\x00-\x1f\x7f]/.test(s)&&!secret.test(s)}
function validRows(rows){return Array.isArray(rows)&&rows.length>0&&rows.length<=12&&rows.every(r=>r&&typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).length===2&&safeText(r.label,70)&&safeText(r.value,120))}
function parse(r,now){
 try{const rows=JSON.parse(r.rows_json);
 if(!snapshotProviders.has(r.provider)||!sources.has(r.source)||!validRows(rows)||!Number.isSafeInteger(r.checked_at)||r.checked_at<0||r.checked_at>now)return null;
 return {rows,source:r.source,checkedAt:r.checked_at,stale:cnDay(r.checked_at)!==cnDay(now)};
 }catch{return null}
}
export async function readOfficialQuotaSnapshots(env,now=Date.now()){
 if(!env.DB)return {};
 const result=await env.DB.prepare("SELECT provider,rows_json,source,checked_at FROM official_quota_snapshots").bind().all();
 return Object.fromEntries((result.results??[]).map(r=>[r.provider,parse(r,now)]).filter(([,s])=>s));
}
export async function recordOfficialQuotaSnapshot(env,args,now=Date.now()){
 if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).length!==3||!snapshotProviders.has(args.provider)||!sources.has(args.source)||!validRows(args.rows))return {ok:false,reason:'invalid_snapshot'};
 if(!env.DB)return {ok:false,reason:'storage_unavailable'};
 try{
 const rows_json=JSON.stringify(args.rows);
 await env.DB.prepare("INSERT INTO official_quota_snapshots(provider,rows_json,source,checked_at) VALUES(?,?,?,?) ON CONFLICT(provider) DO UPDATE SET rows_json=excluded.rows_json,source=excluded.source,checked_at=excluded.checked_at WHERE excluded.checked_at>=official_quota_snapshots.checked_at").bind(args.provider,rows_json,args.source,now).run();
 const snapshot=(await readOfficialQuotaSnapshots(env,Date.now()))[args.provider];
 return snapshot?{ok:true,snapshot}:{ok:false,reason:'storage_unavailable'};
 }catch{return {ok:false,reason:'storage_unavailable'}}
}

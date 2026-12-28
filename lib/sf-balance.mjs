// SiliconFlow retired /user/info on 2026-08-14. Do not use unsupported
// private console endpoints or infer a real balance from local spending.
// The owner (or an authorized daily browser check) records the figure shown
// on the official console, preserving displayed truncation if any.
const dateCN=now=>new Date(now+28800000).toISOString().slice(0,10);
const validBalance=value=>typeof value==="string"&&/^-?\d{1,12}(?:\.\d{1,12})?…?$/.test(value);
export async function readSFBalance(env,now=Date.now()){
 if(!env.DB)return null;
 const result=await env.DB.prepare("SELECT balance_text,checked_at FROM sf_balance_snapshot WHERE id=1").bind().all();
 const r=result.results?.[0];
 if(!r||!validBalance(r.balance_text)||!Number.isSafeInteger(r.checked_at)||r.checked_at>now)return null;
 return {balance:r.balance_text,checkedAt:r.checked_at,stale:dateCN(r.checked_at)!==dateCN(now),source:"official_console_snapshot"};
}
export async function recordSFBalance(env,args,now=Date.now()){
 if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).length!==1||!validBalance(args.balance))return {ok:false,reason:"invalid_balance"};
 if(!env.DB)return {ok:false,reason:"storage_unavailable"};
 try{
  await env.DB.prepare("INSERT INTO sf_balance_snapshot(id,balance_text,checked_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET balance_text=excluded.balance_text,checked_at=excluded.checked_at").bind(args.balance,now).run();
  return {ok:true,snapshot:await readSFBalance(env,now)};
 }catch{return {ok:false,reason:"storage_unavailable"}}
}

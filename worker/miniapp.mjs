// A separate, revocable, read-only credential. Never accepts an MCP password,
// OAuth access token, or owner browser cookie at the native API.
import {quotaPresentation,quotaOrder} from '../web/quota-display.mjs';
import {fixedQuotaRows} from '../web/quota-reset.mjs';
import {providerMark,modelMarks,brandInitials} from '../web/brand-marks.mjs';
import {modelDisplayState} from '../web/monitor-state.mjs';

const DAY=86400000, PAIR_TTL=10*60000, SESSION_TTL=30*DAY;
const enc=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const pairPattern=/^[a-f0-9]{48}$/;
const sessionPattern=/^solar-view-[a-f0-9]{64}$/;
async function hash(secret,value){
 const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(await crypto.subtle.sign('HMAC',k,enc.encode('miniapp-read-v1:'+value)));
}
export async function createPair(env,now=Date.now()){
 // Replacing old unused pair codes prevents indefinite accumulation.
 const code=random(24);
 await env.DB.batch([
  env.DB.prepare("DELETE FROM miniapp_read_sessions WHERE kind='pair' OR expires_at<=?").bind(now),
  env.DB.prepare("INSERT INTO miniapp_read_sessions(token_hash,kind,created_at,expires_at) VALUES(?,'pair',?,?)").bind(await hash(env.MCP_ACCESS_TOKEN,code),now,now+PAIR_TTL)
 ]);
 return code;
}
export async function redeemPair(env,code,now=Date.now()){
 if(typeof code!=='string'||!pairPattern.test(code))return null;
 const token='solar-view-'+random(32);
 const row=await env.DB.prepare("UPDATE miniapp_read_sessions SET token_hash=?,kind='session',created_at=?,expires_at=? WHERE token_hash=? AND kind='pair' AND expires_at>? RETURNING expires_at").bind(await hash(env.MCP_ACCESS_TOKEN,token),now,now+SESSION_TTL,await hash(env.MCP_ACCESS_TOKEN,code),now).first();
 return row?{token,expiresAt:row.expires_at}:null;
}
export async function readSession(req,env,now=Date.now()){
 const token=(req.headers.get('Authorization')??'').replace(/^Bearer /,'');
 if(!sessionPattern.test(token))return null;
 const key=await hash(env.MCP_ACCESS_TOKEN,token);
 const row=await env.DB.prepare("SELECT expires_at FROM miniapp_read_sessions WHERE token_hash=? AND kind='session' AND expires_at>?").bind(key,now).first();
 if(!row)return null;
 // Sliding 30 days only when fewer than seven remain; normal reads do not write.
 if(row.expires_at-now<7*DAY){
  const renewed=await env.DB.prepare("UPDATE miniapp_read_sessions SET expires_at=? WHERE token_hash=? AND kind='session' AND expires_at>? RETURNING expires_at").bind(now+SESSION_TTL,key,now).first();
  if(!renewed)return null;
  return {key,expiresAt:renewed.expires_at};
 }
 return {key,expiresAt:row.expires_at};
}
export async function revokeSession(env,key){await env.DB.prepare("DELETE FROM miniapp_read_sessions WHERE token_hash=? AND kind='session'").bind(key).run();}
export async function revokeAll(env){await env.DB.prepare('DELETE FROM miniapp_read_sessions').run();}
export function modelView(snapshot){
 const latest=new Map((snapshot.latest??[]).map(x=>[x.tool,x]));
 return {...snapshot,models:(snapshot.models??[]).map(m=>{
  const mark=modelMarks(m.tool,m.provider);
  return {...m,displayState:modelDisplayState(m,latest.get(m.tool+'_ask')),brand:mark.main,brandLabel:brandInitials(mark.main,m.label),providerBrand:mark.via??providerMark(m.provider)};
 })};
}
export function quotaView(snapshot,sfBalance){
 const resets=new Map(fixedQuotaRows(snapshot.providers,snapshot.serverTime).map(x=>[x.provider.id,x.reset]));
 return {...snapshot,providers:quotaOrder(snapshot.providers,snapshot.serverTime).map(q=>{
  const mark=providerMark(q.provider);
  let metric=quotaPresentation(q,snapshot.serverTime);
  if(q.id==='siliconflow'&&sfBalance)metric={kind:'balance',value:'¥'+sfBalance.balance,label:'官方账户余额',status:sfBalance.stale?'上次记录 · 今日待更新':'今日已核对',checkedAt:sfBalance.checkedAt};
  return {...q,metric,resetPlan:resets.get(q.id)??null,brand:mark,brandLabel:brandInitials(mark,q.provider)};
 })};
}

import {createPair,redeemPair,readSession,revokeSession,revokeAll,modelView,quotaView} from './miniapp.mjs';
import {readSFBalance} from '../lib/sf-balance.mjs';
import {fingerprintedAsset,assetContentType,immutableAssetCache} from "../lib/web-assets.mjs";
import {recordOfficialQuotaSnapshot} from "../lib/official-quota-snapshots.mjs";
import {recordSFBalance} from "../lib/sf-balance.mjs";
import {updateSiriPreference} from "../lib/siri-preferences.mjs";
import {sfTestMessage,freeSF,paidSF} from "../lib/siliconflow.mjs";
import {INTERNAL_PAID_DISPATCH} from "../lib/gemini-mcp.mjs";
import {siriApi} from "../lib/siri-api.mjs";
import {clientFamily} from '../lib/client-display.mjs';
import {OAuthProvider,AuthorizationError} from '@cloudflare/workers-oauth-provider';
import {monitoredMcp,monitorSnapshot,quotaSnapshot,resetMonitorFailures} from '../lib/mcp-monitor.mjs';
import {loadProviderSettings,publicProviderStatus,applyProviderChange,testHubModels,testTackleModels} from './provider-settings.mjs';
import {updateRouteBudget} from "../lib/route-budgets.mjs";
import {updateRoutePreference,updatePanelPreference} from '../lib/route-preferences.mjs';
import {validAccessToken} from '../lib/config-schema.mjs';
import {settingsBody} from './settings-page.mjs';
const owner='solar-owner';
const scope='mcp:invoke';
const enc=new TextEncoder();
const security={'Cache-Control':'no-store, private','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
const secure=(headers={})=>{const h=new Headers(headers);for(const [k,v] of Object.entries(security))h.set(k,v);return h};
const respond=(body,status=200,headers={})=>new Response(body,{status,headers:secure(headers)});
const html=(title,body,status=200,headers={})=>respond('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+title+'</title><link rel="stylesheet" href="/design-tokens.css"><style>*{box-sizing:border-box}body{font:15px/1.55 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;background:var(--bg);color:var(--text);max-width:520px;margin:32px auto;padding:var(--space-4)}h1{font-size:var(--page-title);letter-spacing:-.035em}a{color:var(--blue)}input,button,select{font:inherit;padding:12px;border-radius:var(--control-radius);border:1px solid var(--line-hi);min-height:var(--tap)}input:not([type=checkbox]){width:100%;box-sizing:border-box;background:var(--panel);color:var(--text);margin:12px 0}label{display:block;margin-bottom:12px}input[type=checkbox]{accent-color:var(--blue);min-height:auto}button{background:var(--blue);color:var(--button-ink);margin-right:8px;cursor:pointer;border:0;font-weight:650}p{line-height:1.6}small{color:var(--muted)}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--panel);padding:16px;border:1px solid var(--line);border-radius:var(--radius)}</style>'+body,status,{...Object.fromEntries(new Headers(headers)), 'Content-Type':'text/html; charset=utf-8'});
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const validToken=validAccessToken;
async function same(a,b){const A=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(String(a??'')))),B=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(String(b??''))));return crypto.subtle.timingSafeEqual?crypto.subtle.timingSafeEqual(A,B):A.reduce((d,x,i)=>d|(x^B[i]),0)===0}
async function mac(secret,message){const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',key,enc.encode(message)))}
const sessionCookie='__Host-solar_session';
const maxSessionMs=30*86400000;
async function session(req,env){if(!validToken(env))return false;const value=(req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(sessionCookie+'='))?.slice(sessionCookie.length+1);if(!value)return false;const [exp,sig]=value.split('.');if(!/^\d{10,13}$/.test(exp)||Number(exp)<=Date.now()||Number(exp)>Date.now()+maxSessionMs||!sig)return false;return same(sig,await mac(env.MCP_ACCESS_TOKEN,'session:'+exp))}
async function setSession(env,remember=false){const ttl=remember?maxSessionMs:86400000;const exp=String(Date.now()+ttl);return sessionCookie+'='+exp+'.'+await mac(env.MCP_ACCESS_TOKEN,'session:'+exp)+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+Math.floor(ttl/1000)}
const loginPage=(next='/monitor')=>html('Solar MCP 登录','<h1>🪐 Solar MCP</h1><p>这是你独立部署的私人 MCP。请输入自己的访问口令。</p><form method="post" action="/login"><input type="hidden" name="next" value="'+escape(next)+'"><input type="password" name="token" autocomplete="current-password" minlength="32" required placeholder="访问口令"><label><input type="checkbox" name="remember" value="yes" checked> 保持登录 30 天（仅在自己的设备上使用）</label><button>登录</button></form>');
// Use a validated OAuth continuation link: form-action 'self' must not be relaxed for the password form.
function continueOAuth(redirectTo,headers){const target=new URL(redirectTo);if(target.protocol!=='https:'&&!(target.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(target.hostname)))return respond('Invalid redirect',400);const h=secure(headers);const page=html('继续 OAuth 授权','<h1>授权步骤已完成</h1><p>继续返回你发起授权的客户端：</p><p><a rel="noreferrer" href="'+escape(target.href)+'">返回客户端</a></p>',200,h);const finalHeaders=new Headers(page.headers);finalHeaders.set('Referrer-Policy','no-referrer');return new Response(page.body,{status:200,headers:finalHeaders})}
function sameOrigin(req){const origin=req.headers.get('Origin');return !origin||origin===new URL(req.url).origin}
async function form(req){if(!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))throw Error('form required');const reader=req.body?.getReader();if(!reader)throw Error('body required');let total=0,str='';const decoder=new TextDecoder();for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>8192){await reader.cancel();throw Error('body too large')}str+=decoder.decode(value,{stream:true})}str+=decoder.decode();return new URLSearchParams(str)}
function withOwner(req){const headers=new Headers(req.headers);headers.delete('x-solar-verified-owner');headers.set('x-solar-verified-owner',owner);headers.delete('Authorization');headers.delete('Cookie');return new Request(req,{headers})}
const apiHandler={async fetch(req,env,ctx){
 if(!validToken(env))return respond('Not configured',503);
 if(ctx.props?.userId!==owner||!ctx.auth?.scope?.includes(scope)||!await same(ctx.props?.version,await mac(env.MCP_ACCESS_TOKEN,'oauth-owner-v1')))return respond('Forbidden',403);
 if(new URL(req.url).pathname!='/mcp')return respond('Not found',404);
 if(!sameOrigin(req))return respond('Forbidden',403);
 const method=req.method;
 if(method!=='POST')return respond('POST required',405,{Allow:'POST'});
 if(!req.headers.get('Content-Type')?.startsWith('application/json'))return respond('JSON required',415);
 // Bound payload before cloned JSON parsing in the monitor.
 if(Number(req.headers.get('Content-Length')||'0')>65000)return respond('Too large',413);
 const reader=req.body?.getReader();if(!reader)return respond('Missing body',400);let total=0;const chunks=[];for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>65000){await reader.cancel();return respond('Too large',413)}chunks.push(value)}
 const bytes=new Uint8Array(total);let off=0;for(const c of chunks){bytes.set(c,off);off+=c.byteLength}
 const state=await loadProviderSettings(env);
 // OAuth registration name is cosmetic, never an identity/security claim.
 let family="other";
 try{const registered=await env.OAUTH_PROVIDER.lookupClient(ctx.auth.clientId);family=clientFamily(registered?.clientName)}catch{}
 if(family==="other")family=clientFamily(req.headers.get("User-Agent"));
 return monitoredMcp(withOwner(new Request(req.url,{method:'POST',body:bytes,headers:req.headers})),state.env,fetch,undefined,family);
}};
async function siri(req,env){
 const result=await siriApi(req,env,{load:async e=>(await loadProviderSettings(e)).env});
 return new Response(result.body,{status:result.status,headers:secure(result.headers)});
}
const defaultHandler={async fetch(req,env){
 const url=new URL(req.url),path=url.pathname,m=req.method;
 if(path==='/health')return respond('OK',200,{'Content-Type':'text/plain'});
 if(path==='/ready'){
  if(m!=='GET')return respond('Method not allowed',405);
 if(path==='/design-tokens.css'){const a=await env.ASSETS.fetch(req);return respond(a.body,a.status,{'Content-Type':'text/css; charset=utf-8'})}
  const unavailable=()=>respond('UNAVAILABLE',503,{'Content-Type':'text/plain'});
  if(!validToken(env))return unavailable();
  // Public liveness remains cheap; readiness is owner-only to avoid read quota abuse.
  const authorization=req.headers.get('Authorization')??'';
  if(!await session(req,env)&&!await same(authorization,'Bearer '+env.MCP_ACCESS_TOKEN))return respond('Unauthorized',401);
  if(!env.DB||!env.OAUTH_KV)return unavailable();
  try{
   // Binding/schema/readability probe only; no provider inference, writes or secret values.
   for(const table of ['mcp_invocations','solar_provider_settings','route_health','route_preferences','panel_preferences','route_budget_limits','route_daily_usage','mcp_client_display','siri_preferences','sf_balance_snapshot','official_quota_snapshots','monitor_failure_reset','miniapp_read_sessions'])await env.DB.prepare('SELECT 1 FROM '+table+' LIMIT 0').all();
   await env.OAUTH_KV.get('solar-readiness-v1');
   const state=await loadProviderSettings(env);
   return state.error==='storage_unavailable'?unavailable():respond('READY',200,{'Content-Type':'text/plain'});
  }catch{return unavailable()}
 }
 if(path==='/api/siri')return siri(req,env);
 // Never honor a supplied identity header; the public route is independently authorized.
 if(!validToken(env))return html('尚未配置','<h1>Solar MCP 已部署</h1><p>管理员需要在 Worker Secrets 中设置访问口令后才能登录。</p>',503);
 if(path==='/authorize'){
  const oauth=env.OAUTH_PROVIDER;
  try{
   if(m==='GET'){
    const ar=await oauth.parseAuthRequest(req),details=await oauth.describeConsent(ar),consent=await oauth.beginConsent(ar);
    const signedScopes=[scope,'offline_access'];
    const h=secure(consent.headers);h.set('Content-Type','text/html; charset=utf-8');
    return new Response('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Solar MCP 授权</title><link rel="stylesheet" href="/design-tokens.css"><style>*{box-sizing:border-box}body{font:15px/1.55 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;background:var(--bg);color:var(--text);max-width:520px;margin:32px auto;padding:var(--space-4)}h1{font-size:var(--page-title);letter-spacing:-.035em}a{color:var(--blue)}input,button,select{font:inherit;padding:12px;border-radius:var(--control-radius);border:1px solid var(--line-hi);min-height:var(--tap)}input:not([type=checkbox]){width:100%;box-sizing:border-box;background:var(--panel);color:var(--text);margin:12px 0}label{display:block;margin-bottom:12px}input[type=checkbox]{accent-color:var(--blue);min-height:auto}button{background:var(--blue);color:var(--button-ink);margin-right:8px;cursor:pointer;border:0;font-weight:650}p{line-height:1.6}small{color:var(--muted)}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--panel);padding:16px;border:1px solid var(--line);border-radius:var(--radius)}</style><h1>授权 Solar MCP</h1><p>客户端：<strong>'+escape(details.clientName)+'</strong>（注册名称不可作为身份保证）</p><p>发布域：'+escape(details.clientDomain||'未验证')+'</p><p>授权回调：<strong>'+escape(details.redirectHost)+'</strong></p><p>权限：'+escape(signedScopes.join('、'))+'，允许该客户端调用你配置的模型，使用你的免费额度。仅在你主动发起连接时批准。</p><form method="post" action="/authorize"><input type="hidden" name="handle" value="'+escape(consent.handle)+'"><input type="password" name="token" autocomplete="current-password" placeholder="独立版访问口令"><p><button name="decision" value="approve">允许</button> <button name="decision" value="deny">拒绝</button></p></form>',{headers:h});
   }
   if(m==='POST'&&sameOrigin(req)){
    const f=await form(req),handle=String(f.get('handle')||'');
    if(f.get('decision')==='deny'){const d=await oauth.denyConsent(req,handle);return new Response(null,{status:302,headers:secure(d.headers)})}
    if(f.get('decision')!=='approve'||!await same(f.get('token'),env.MCP_ACCESS_TOKEN))return html('访问被拒绝','<p>口令错误。返回上一页或重新连接。</p>',401);
    const approved=await oauth.approveConsent(req,handle,{scope:[scope,'offline_access']});
    const {redirectTo}=await oauth.completeAuthorization({request:approved.request,userId:owner,metadata:{},scope:approved.request.scope,props:{userId:owner,version:await mac(env.MCP_ACCESS_TOKEN,'oauth-owner-v1')}});
    return continueOAuth(redirectTo,approved.headers);
   }
   return respond('Method not allowed',405);
  }catch(e){if(e instanceof AuthorizationError&&e.redirectTo)return respond(null,302,{Location:e.redirectTo});return html('授权失败','<p>授权请求无效或已过期，请重新连接。</p>',400);}
 }
 if(path==='/login'&&m==='POST'&&sameOrigin(req)){
  try{const f=await form(req);if(!await same(f.get('token'),env.MCP_ACCESS_TOKEN))return html('登录失败','<p>访问口令错误。</p><a href="/">重试</a>',401);return respond(null,303,{Location:['/setup','/miniapp/link'].includes(f.get('next'))?f.get('next'):'/monitor','Set-Cookie':await setSession(env,f.get('remember')==='yes')})}catch{return respond('Invalid request',400)}
 }
 if(path==='/logout'&&m==='POST'&&sameOrigin(req))return respond(null,303,{Location:'/','Set-Cookie':sessionCookie+'=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'});
 // Separate browser-only pairing surface, using the same owner session and design tokens.
 if(path==='/miniapp/link'){
  if(!await session(req,env))return m==='GET'?loginPage('/miniapp/link'):respond('Unauthorized',401);
  if(m!=='GET'&&m!=='POST')return respond('Method not allowed',405);
  let notice='';
  if(m==='POST'){
   if(req.headers.get('Origin')!==url.origin)return respond('Forbidden',403);
   try{
    const f=await form(req);
    if(f.get('action')==='pair'){
     const code=await createPair(env);
     notice='<h2>一次性配对码</h2><p>10 分钟内在微信小程序中粘贴下方代码。仅使用一次。</p><input aria-label="一次性配对码" readonly value="'+escape(code)+'"><small>请勿转发，此码用于授权查看私人数据。</small>';
    }else if(f.get('action')==='revoke'&&f.get('confirm')==='yes'){await revokeAll(env);notice='<p role="status">所有小程序授权已撤销。</p>'}
    else return respond('Invalid action',400);
   }catch{return respond('配对服务暂不可用',503)}
  }
  return html('SolarOS · 小程序授权','<h1>微信小程序授权</h1><p>仅允许查看模型状态、额度、Siri 设置和调用记录。不能调用模型、编辑设置或读取 API 密钥。</p>'+notice+'<form method="post"><button name="action" value="pair">生成配对码</button></form><hr><form method="post"><label><input type="checkbox" name="confirm" value="yes" required> 确认撤销所有小程序会话</label><button name="action" value="revoke">撤销小程序授权</button></form><p><a href="/monitor">返回 SolarOS</a></p>');
 }
 if(path.startsWith('/api/miniapp/')){
  const out=(data,status=200)=>respond(JSON.stringify(data),status,{'Content-Type':'application/json; charset=utf-8'});
  try{
   if(path==='/api/miniapp/pair'&&m==='POST'){
    if(!req.headers.get('Content-Type')?.startsWith('application/json'))return out({error:'json_required'},415);
    const reader=req.body?.getReader();if(!reader)return out({error:'invalid_request'},400);
    let total=0,raw='';const decoder=new TextDecoder();
    for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>512){await reader.cancel();return out({error:'too_large'},413)}raw+=decoder.decode(value,{stream:true})}
    let code;try{code=JSON.parse(raw+decoder.decode()).code}catch{return out({error:'invalid_request'},400)}
    const paired=await redeemPair(env,code);
    return paired?out(paired):out({error:'invalid_or_expired_pair'},401);
   }
   const grant=await readSession(req,env);if(!grant)return out({error:'authentication_required'},401);
   if(path==='/api/miniapp/logout'&&m==='POST'){await revokeSession(env,grant.key);return out({ok:true})}
   if(m!=='GET')return out({error:'method_not_allowed'},405);
   const state=await loadProviderSettings(env);
   if(path==='/api/miniapp/overview'||path==='/api/miniapp/history'){
    const view=path.endsWith('/history')?'history':'summary';
    const target=new URL('/api/monitor?view='+view,url);
    const result=await monitorSnapshot(withOwner(new Request(target)),state.env);
    if(!result.ok)return out({error:'storage_unavailable'},result.status);
    return out({...modelView(await result.json()),sessionExpiresAt:grant.expiresAt});
   }
   if(path==='/api/miniapp/quotas'){
    const result=await quotaSnapshot(withOwner(new Request(new URL('/api/quotas',url))),state.env);
    if(!result.ok)return out({error:'storage_unavailable'},result.status);
    return out({...quotaView(await result.json(),await readSFBalance(state.env)),sessionExpiresAt:grant.expiresAt});
   }
   return out({error:'not_found'},404);
  }catch{return out({error:'storage_unavailable'},503)}
 }
 if(path==='/api/monitor'&&m==='GET'){if(!await session(req,env))return respond('Unauthorized',401);if(url.searchParams.get('view')==='live')return monitorSnapshot(withOwner(req),env);const state=await loadProviderSettings(env);return monitorSnapshot(withOwner(req),state.env)}
 if(path==='/api/quotas'&&m==='GET'){if(!await session(req,env)||!sameOrigin(req))return respond('Unauthorized',401);const state=await loadProviderSettings(env);return quotaSnapshot(withOwner(req),state.env)}
 if((path==='/api/routes'||path==='/api/settings'||path==='/api/budgets'||path==='/api/siri-settings'||path==='/api/sf-balance'||path==='/api/official-quotas'||path==='/api/failure-reset')&&m==='POST'){
  if(!await session(req,env))return respond('Unauthorized',401);
  if(req.headers.get('Origin')!==url.origin)return respond('Forbidden',403);
  if(!req.headers.get('content-type')?.startsWith('application/json'))return respond('JSON required',415);
  try{
   const reader=req.body?.getReader();if(!reader)return respond('Missing body',400);
   let total=0,text='';const decoder=new TextDecoder();
   for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>(path==='/api/official-quotas'?8192:2048)){await reader.cancel();return respond('Too large',413)}text+=decoder.decode(value,{stream:true})}
   const payload=JSON.parse(text+decoder.decode());
   const result=path==="/api/failure-reset"?await resetMonitorFailures(withOwner(new Request(req.url)),env,payload):await (path==="/api/routes"?updateRoutePreference:path==="/api/budgets"?updateRouteBudget:path==="/api/siri-settings"?updateSiriPreference:path==="/api/sf-balance"?recordSFBalance:path==="/api/official-quotas"?recordOfficialQuotaSnapshot:updatePanelPreference)(path==="/api/siri-settings"?(await loadProviderSettings(env)).env:env,payload);
   return respond(JSON.stringify(result),result.ok?200:result.reason==='storage_unavailable'?503:400,{'Content-Type':'application/json'});
  }catch{return respond('Invalid request',400);}
 }
 if(['/setup/aihub-test','/setup/tackle-test'].includes(path)&&m==='POST'){
  if(!await session(req,env)||req.headers.get('Origin')!==url.origin)return respond('Forbidden',403);
  try{
   const f=await form(req),ids=String(f.get('models')??'').split(',');
   const tackle=path==='/setup/tackle-test',label=tackle?'TackleKey':'AIHubMix';
   const result=await (tackle?testTackleModels:testHubModels)(env,ids);
   const rows=(result.results??[]).map(x=>'<li>'+escape(x.model)+'：'+(x.ok?'成功（已切换）':escape(x.error))+'；输入 '+escape(x.usage?.inputTokens??'未知')+'、输出 '+escape(x.usage?.outputTokens??'未知')+'</li>').join('');
   return html(label+' 测试','<h1>'+label+' 同型号验证</h1><p>'+escape(result.ok?'成功路线已切换；其他原接口保持不变。':result.reason)+'</p><ul>'+rows+'</ul><a href="/setup">返回配置</a>',result.ok?200:400);
  }catch{return respond('Invalid or unavailable test',400)}
 }
 if(path==='/setup/sf-test'&&m==='POST'){
  if(!await session(req,env)||req.headers.get('Origin')!==url.origin)return respond('Forbidden',403);
  const testForm=await form(req),model=testForm.get('model'),mode=testForm.get('test_mode')??'short';
  if(!['short','normal'].includes(mode))return respond('Invalid test mode',400);
  const cap=mode==='normal'?128:8,prompt=mode==='normal'?'Explain in two short sentences why the sky looks blue.':'Reply only OK';
  if(!Object.hasOwn(freeSF,model)&&!Object.hasOwn(paidSF,model))return respond('Invalid model',400);
  const state=await loadProviderSettings(env);
  const internal=withOwner(new Request(new URL('/mcp',req.url),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'ask_model',arguments:{model,prompt}}})}));
  const result=await (await monitoredMcp(internal,{...state.env,INTERNAL_SMOKE_MAX_TOKENS:cap,[INTERNAL_PAID_DISPATCH]:Object.hasOwn(paidSF,model)},fetch,undefined,'solar')).json();
  const ok=!result.error&&result.result&&!result.result.isError;
  return html('硅基流动测试','<h1>'+model+'</h1><p>'+(ok?'已收到有效模型响应':sfTestMessage(result))+'</p><a href="/setup">返回配置</a>');
 }
 if(path==='/setup/save'&&m==='POST'){
  if(!await session(req,env))return respond('Unauthorized',401);
  if(req.headers.get('Origin')!==url.origin)return respond('Forbidden',403);
  try{
   const f=await form(req);
   if(!await same(f.get('token'),env.MCP_ACCESS_TOKEN))return respond(null,303,{Location:'/setup?result=reauth'});
   const result=await applyProviderChange(env,f);
   return respond(null,303,{Location:'/setup?result='+encodeURIComponent(result.ok?'saved':result.reason)});
  }catch{return respond(null,303,{Location:'/setup?result=storage_unavailable'})}
 }
 if(m!=='GET')return respond('Method not allowed',405);
 if(path==='/design-tokens.css'){const a=await env.ASSETS.fetch(req);return respond(a.body,a.status,{'Content-Type':'text/css; charset=utf-8'})}
 if(path==='/'||path==='/monitor'||path==='/setup'){
  if(!await session(req,env))return loginPage(path==='/setup'?'/setup':'/monitor');
  if(path==='/setup'){
   const state=await loadProviderSettings(env);return html('API 密钥管理',settingsBody(publicProviderStatus(state),state,url.searchParams.get('result')||''));
  }
  const a=await env.ASSETS.fetch(new Request(new URL('/index.html',url)));return new Response(a.body,{status:a.status,headers:secure(a.headers)});
 }
 if((['/app.js','/app.css','/app.js.LEGAL.txt'].includes(path)||fingerprintedAsset(path))&&await session(req,env)){
  const a=await env.ASSETS.fetch(req),h=secure(a.headers);if(a.ok&&fingerprintedAsset(path)){h.set('Cache-Control',immutableAssetCache);h.set('Content-Type',assetContentType(path))}return new Response(a.body,{status:a.status,headers:h})
 }
 return respond('Not found',404);
}};
export default {fetch(req,env,ctx){
 const url=new URL(req.url),origin=url.origin;
 if(env.PUBLIC_ORIGIN&&env.PUBLIC_ORIGIN!==origin)return respond('Unknown host',421);
 const oauth=new OAuthProvider({apiRoute:'/mcp',apiHandler,defaultHandler,authorizeEndpoint:'/authorize',tokenEndpoint:'/oauth/token',clientRegistrationEndpoint:'/oauth/register',scopesSupported:[scope,'offline_access'],requiredScopes:[scope],resourceMetadata:{resource:origin+'/mcp',authorization_servers:[origin]},accessTokenTTL:3600,refreshTokenTTL:2592000,clientRegistrationTTL:7776000,clientIdMetadataDocumentEnabled:false});
 return oauth.fetch(req,env,ctx);
}};

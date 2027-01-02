import {WorkerEntrypoint} from 'cloudflare:workers';
import {nativeModelsOverview} from './native-admin-models.mjs';
import {nativeModelsDetails} from './native-admin-model-details.mjs';
import {prepareNativeRouteIntent,nativeRouteIntentStatus,ownerRouteIntent,decideOwnerRouteIntent} from './native-model-route-intents.mjs';
import {embedAdminHtml,embeddedAdminRequest} from '../lib/hub-embed.mjs';
import {readRouteHealth} from '../lib/route-health.mjs';
import {SolarModelJob,workflowScheduler,cleanupBackgroundJobs} from "./background-jobs.mjs";
export {SolarModelJob};

import {createSolarHubSession,validSolarHubSession,clearSolarHubSession} from "../lib/solar-hub-session.mjs";
import {createHubRp} from "../lib/hub-rp.mjs";
import {hubDestination,solarHubConfig,localWebPassword} from "../lib/hub-link.mjs";
import {renderLoginPage} from "../lib/web-login.mjs";
import {tideBrandHead} from "../lib/web-brand.mjs";
import {fingerprintedAsset,assetContentType,immutableAssetCache,dashboardPolicy} from "../lib/web-assets.mjs";
import {recordOfficialQuotaSnapshot} from "../lib/official-quota-snapshots.mjs";
import {recordSFBalance} from "../lib/sf-balance.mjs";
import {appReleaseRepository,readAppUpdate,updateAppRelease} from "../lib/app-release.mjs";
import {updateDialoguePreference} from "../lib/dialogue-preferences.mjs";
import {updateSiriPreference} from "../lib/siri-preferences.mjs";
import {issueSFSkillChallenge,saveSFSkillConfirmation,disableSFSkills} from "../lib/sf-skill-confirmation.mjs";
import {checkSiliconFlowCatalogWithSkills,checkAIHubMixCatalog} from "../lib/sf-catalog-auth.mjs";
import {sfTestMessage,freeSF,paidSF} from "../lib/siliconflow.mjs";
import {nativeOutput} from '../lib/output-policy.mjs';
import {migratedActive} from '../lib/verified-providers.mjs';
import {INTERNAL_PAID_DISPATCH} from "../lib/gemini-mcp.mjs";
import {siriApi} from "../lib/siri-api.mjs";
import {manageDialogueCodes} from "../lib/dialogue-connection-codes.mjs";
import {readBoundedJson} from "../lib/request-limits.mjs";
import {clientFamily} from '../lib/client-display.mjs';
import {OAuthProvider,AuthorizationError} from '@cloudflare/workers-oauth-provider';
import {monitoredMcp,monitorSnapshot,quotaSnapshot,resetMonitorFailures} from '../lib/mcp-monitor.mjs';
import {loadProviderSettings,publicProviderStatus,applyProviderChange,testHubModels,testTackleModels,testAggregatorVision} from './provider-settings.mjs';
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
const html=(title,body,status=200,headers={})=>respond('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+title+'</title>'+tideBrandHead+'<link rel="stylesheet" href="/design-tokens.css"><style>*{box-sizing:border-box}body{font:15px/1.55 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;background-color:var(--bg);background-image:var(--canvas);background-attachment:fixed;color:var(--text);max-width:520px;margin:32px auto;padding:var(--space-4)}h1{font-size:var(--page-title);letter-spacing:-.035em}a{color:var(--blue)}input,button,select{font:inherit;padding:12px;border-radius:var(--control-radius);border:1px solid var(--line-hi);min-height:var(--tap)}input:not([type=checkbox]){width:100%;box-sizing:border-box;background:var(--panel);color:var(--text);margin:12px 0}label{display:block;margin-bottom:12px}input[type=checkbox]{accent-color:var(--blue);min-height:auto}button{background:var(--blue);color:var(--button-ink);margin-right:8px;cursor:pointer;border:0;font-weight:650}p{line-height:1.6}small{color:var(--muted)}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--panel);padding:16px;border:1px solid var(--line);border-radius:var(--radius)}</style>'+body,status,{...Object.fromEntries(new Headers(headers)), 'Content-Type':'text/html; charset=utf-8'});
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const validToken=validAccessToken;
async function same(a,b){const A=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(String(a??'')))),B=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(String(b??''))));return crypto.subtle.timingSafeEqual?crypto.subtle.timingSafeEqual(A,B):A.reduce((d,x,i)=>d|(x^B[i]),0)===0}
async function mac(secret,message){const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',key,enc.encode(message)))}
const sessionCookie='__Host-solar_session';
const maxSessionMs=30*86400000;
async function session(req,env){if(!validToken(env))return false;const cfg=solarHubConfig(env);const enabled=createHubRp(cfg).enabled;if(await validSolarHubSession(cfg,enabled,req.headers.get('Cookie')))return true;const password=localWebPassword(env,enabled);if(!password)return false;const value=(req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(sessionCookie+'='))?.slice(sessionCookie.length+1);if(!value)return false;const [exp,sig]=value.split('.');if(!/^\d{10,13}$/.test(exp)||Number(exp)<=Date.now()||Number(exp)>Date.now()+maxSessionMs||!sig)return false;return same(sig,await mac(password,'session:'+exp))}
async function setSession(password,remember=false){const ttl=remember?maxSessionMs:86400000;const exp=String(Date.now()+ttl);return sessionCookie+'='+exp+'.'+await mac(password,'session:'+exp)+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+Math.floor(ttl/1000)}
const loginPage=(next='/monitor',invalid=false,remember=true,hubEnabled=false,localEnabled=true,independentPassword=false)=>respond(renderLoginPage({next,invalid,remember,hubEnabled,localEnabled,independentPassword}),invalid?401:200,{'Content-Type':'text/html; charset=utf-8'});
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
 // Authenticated requests are bounded and parsed exactly once by monitoredMcp.
 const state=await loadProviderSettings(env);
 // OAuth registration name is cosmetic, never an identity/security claim.
 let family="other";
 try{const registered=await env.OAUTH_PROVIDER.lookupClient(ctx.auth.clientId);family=clientFamily(registered?.clientName)}catch{}
 if(family==="other")family=clientFamily(req.headers.get("User-Agent"));
 return monitoredMcp(withOwner(req),{...state.env,SOLAR_ASYNC_SCHEDULER:workflowScheduler(env)},fetch,undefined,family,p=>ctx.waitUntil(p));
}};
async function siri(req,env,ctx,dialogue=false){
 const result=await siriApi(req,env,{dialogue,load:async e=>(await loadProviderSettings(e)).env,defer:p=>ctx.waitUntil(p)});
 return new Response(result.body,{status:result.status,headers:secure(result.headers)});
}
const rawDefaultHandler={async fetch(req,env,ctx){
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
   for(const table of ['mcp_invocations','solar_provider_settings','route_health','route_preferences','panel_preferences','route_budget_limits','route_daily_usage','mcp_client_display','siri_preferences','sf_balance_snapshot','official_quota_snapshots','monitor_failure_reset','dialogue_preferences','app_release_manifest','dialogue_connection_codes'])await env.DB.prepare('SELECT 1 FROM '+table+' LIMIT 0').all();
   await env.DB.prepare('SELECT format_version FROM dialogue_connection_codes LIMIT 0').all();
   await env.OAUTH_KV.get('solar-readiness-v1');
   const state=await loadProviderSettings(env);
   return state.error==='storage_unavailable'?unavailable():respond('READY',200,{'Content-Type':'text/plain'});
  }catch{return unavailable()}
 }
 if(path==='/api/siri')return siri(req,env,ctx);
 if(path==='/api/dialogue')return siri(req,env,ctx,true);
 // Never honor a supplied identity header; the public route is independently authorized.
 if(!validToken(env))return html('尚未配置','<h1>Solar MCP 已部署</h1><p>管理员需要在 Worker Secrets 中设置访问口令后才能登录。</p>',503);
 const hubConfig=solarHubConfig(env),hubRp=createHubRp(hubConfig),localPassword=localWebPassword(env,hubRp.enabled);
 if(path==='/sso/login'||path==='/sso/callback')return hubRp.handle(req,{createSession:identity=>createSolarHubSession(hubConfig,identity)});
 if(path==='/authorize'){
  const oauth=env.OAUTH_PROVIDER;
  try{
   if(m==='GET'){
    const ar=await oauth.parseAuthRequest(req),details=await oauth.describeConsent(ar),consent=await oauth.beginConsent(ar);
    const signedScopes=[scope,'offline_access'];
    const h=secure(consent.headers);h.set('Content-Type','text/html; charset=utf-8');
    return new Response('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Solar MCP 授权</title>'+tideBrandHead+'<link rel="stylesheet" href="/design-tokens.css"><style>*{box-sizing:border-box}body{font:15px/1.55 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;background-color:var(--bg);background-image:var(--canvas);background-attachment:fixed;color:var(--text);max-width:520px;margin:32px auto;padding:var(--space-4)}h1{font-size:var(--page-title);letter-spacing:-.035em}a{color:var(--blue)}input,button,select{font:inherit;padding:12px;border-radius:var(--control-radius);border:1px solid var(--line-hi);min-height:var(--tap)}input:not([type=checkbox]){width:100%;box-sizing:border-box;background:var(--panel);color:var(--text);margin:12px 0}label{display:block;margin-bottom:12px}input[type=checkbox]{accent-color:var(--blue);min-height:auto}button{background:var(--blue);color:var(--button-ink);margin-right:8px;cursor:pointer;border:0;font-weight:650}p{line-height:1.6}small{color:var(--muted)}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--panel);padding:16px;border:1px solid var(--line);border-radius:var(--radius)}</style><h1>授权 Solar MCP</h1><p>客户端：<strong>'+escape(details.clientName)+'</strong>（注册名称不可作为身份保证）</p><p>发布域：'+escape(details.clientDomain||'未验证')+'</p><p>授权回调：<strong>'+escape(details.redirectHost)+'</strong></p><p>权限：'+escape(signedScopes.join('、'))+'，允许该客户端调用你已授权并配置的模型。免费额度与预付费余额可能被消耗；已授权付费线路可能产生费用。仅在你主动发起连接并认可相应计费条件时批准。</p><form method="post" action="/authorize"><input type="hidden" name="handle" value="'+escape(consent.handle)+'"><input type="password" name="token" autocomplete="current-password" placeholder="独立版访问口令"><p><button name="decision" value="approve">允许</button> <button name="decision" value="deny">拒绝</button></p></form>',{headers:h});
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
 if(path==='/login'&&m==='POST'&&sameOrigin(req)&&req.headers.get('Sec-Fetch-Site')!=='cross-site'){
  try{const f=await form(req);if(!localPassword||!await same(f.get('token'),localPassword))return loginPage(f.get('next'),true,f.get('remember')==='yes',hubRp.enabled,!!localPassword,env.SOLAR_WEB_ADMIN_PASSWORD!==undefined);return respond(null,303,{Location:f.get('next')==='/setup'?'/setup':'/monitor','Set-Cookie':await setSession(localPassword,f.get('remember')==='yes')})}catch{return respond('Invalid request',400)}
 }
 if(path==='/logout'&&m==='POST'&&sameOrigin(req)&&req.headers.get('Sec-Fetch-Site')!=='cross-site'){const r=respond(null,303,{Location:'/','Set-Cookie':sessionCookie+'=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'});r.headers.append('Set-Cookie',clearSolarHubSession());return r;}
 if(path==='/api/hub-link'&&m==='GET'){
  if(!await session(req,env)||!sameOrigin(req))return respond('Unauthorized',401);
  return respond(JSON.stringify({configured:!!hubDestination(env)}),200,{'Content-Type':'application/json'});
 }
 if(path==='/hub'&&m==='GET'){
  if(!await session(req,env))return respond('Unauthorized',401);
  const destination=hubDestination(env);return destination?respond(null,303,{Location:destination}):respond('Not configured',404);
 }
 // Exact one-operation owner confirmation; no native proof can approve it.
 if(/^\/native-route-approve\/[A-Za-z0-9_-]{43}$/.test(path)){
  if(req.headers.get('Sec-Fetch-Dest')==='iframe')return respond('Independent owner confirmation requires its own page',403);
  if(env.JT_NATIVE_MODEL_INTENTS_ENABLED!=='true'||!hubRp.enabled&&env.SOLAR_WEB_ADMIN_PASSWORD===undefined||url.search||!['GET','POST'].includes(m))return respond('Not found',404);
  if(!await session(req,env))return m==='GET'?html('独立模型登录','<h1>请先独立登录模型后台</h1><p>登录后返回本页核对精确操作。未登录不展示内容，也不执行修改。</p><p><a href="/sso/login?view=models" target="_blank" rel="noopener noreferrer">登录模型后台</a></p><a href="'+escape(path)+'">重新检查本次请求</a>'):respond('Unauthorized',401);
  const intentId=path.split('/').at(-1),csrf=await mac(env.MCP_ACCESS_TOKEN,'native-route-intent-csrf-v1:'+intentId+':'+(req.headers.get('Cookie')??''));
  try{
   let intent=await ownerRouteIntent(env,intentId);
   if(m==='POST'){
    if(req.headers.get('Origin')!==url.origin||req.headers.get('Sec-Fetch-Site')==='cross-site')return respond('Forbidden',403);
    const fields=await form(req);
    if([...fields.keys()].some(k=>!['csrf','decision','confirm'].includes(k)||fields.getAll(k).length!==1)||!await same(fields.get('csrf'),csrf)||!['allow','deny'].includes(fields.get('decision'))||fields.get('decision')==='allow'&&fields.get('confirm')!=='yes')return respond('Explicit owner confirmation required',403);
    intent=await decideOwnerRouteIntent(env,intentId,fields.get('decision'));
   }
   const info='<h1>模型线路独立确认</h1><p>线路：<strong>'+escape(intent.route_id)+'</strong></p><p>操作：'+(intent.enabled?'启用':'停用')+'此线路</p><p>本操作不会调用模型、充值或更改 API 密钥。启用已授权付费线路以后仍可能产生费用。</p>';
   const states={approved:'已完成',denied:'已拒绝',expired:'已过期',stale:'配置已变化，请返回总控台刷新后重新确认'};
   const end='<p><a href="/hub">返回总控制台</a></p>';
   if(intent.state!=='pending')return html('线路操作状态',info+'<p>'+escape(states[intent.state]??'状态不可用')+'</p>'+end);
   return html('独立模型线路确认',info+(intent.confirm_tier?'<p>此请求包含明确的模型等级启用确认。</p>':'')+'<form method="post"><input type="hidden" name="csrf" value="'+escape(csrf)+'"><label><input type="checkbox" name="confirm" value="yes"> 我确认仅执行以上线路设置</label><button type="submit" name="decision" value="deny">拒绝</button><button type="submit" name="decision" value="allow">明确批准</button></form>'+end);
  }catch{return respond('Route intent unavailable or denied',400)}
 }
 if(path==='/api/dialogue-codes'){
  if(!await session(req,env))return respond('Unauthorized',401);
  if(m!=='POST')return respond('Method not allowed',405,{Allow:'POST'});
  if(req.headers.get('Origin')!==url.origin||req.headers.get('Sec-Fetch-Site')==='cross-site')return respond('Forbidden',403);
  if(req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')return respond('JSON required',415);
  try{
   const result=await manageDialogueCodes(env,await readBoundedJson(req,2048),url.origin);
   return respond(JSON.stringify(result.body),result.status,{'Content-Type':'application/json','Referrer-Policy':'no-referrer'});
  }catch(e){return respond('Invalid request',e?.status===413?413:400)}
 }
 if(path==='/api/app-release'&&m==='GET'){
  if(!await session(req,env)||!sameOrigin(req))return respond('Unauthorized',401);
  return respond(JSON.stringify({app_release_configured:!!appReleaseRepository(env),app_update:await readAppUpdate(env)}),200,{'Content-Type':'application/json'});
 }
 if(path==='/api/monitor'&&m==='GET'){if(!await session(req,env))return respond('Unauthorized',401);if(url.searchParams.get('view')==='live')return monitorSnapshot(withOwner(req),env);const state=await loadProviderSettings(env);return monitorSnapshot(withOwner(req),{...state.env,SOLAR_ASYNC_SCHEDULER:workflowScheduler(env)})}
 if(path==='/api/quotas'&&m==='GET'){if(!await session(req,env)||!sameOrigin(req))return respond('Unauthorized',401);const state=await loadProviderSettings(env);return quotaSnapshot(withOwner(req),state.env)}
 if((path==='/api/routes'||path==='/api/settings'||path==='/api/budgets'||path==='/api/siri-settings'||path==='/api/dialogue-settings'||path==='/api/app-release'||path==='/api/sf-balance'||path==='/api/official-quotas'||path==='/api/failure-reset')&&m==='POST'){
  if(!await session(req,env))return respond('Unauthorized',401);
  if(req.headers.get('Origin')!==url.origin)return respond('Forbidden',403);
  if(!req.headers.get('content-type')?.startsWith('application/json'))return respond('JSON required',415);
  try{
   const reader=req.body?.getReader();if(!reader)return respond('Missing body',400);
   let total=0,text='';const decoder=new TextDecoder();
   for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>(['/api/official-quotas','/api/app-release','/api/siri-settings'].includes(path)?8192:2048)){await reader.cancel();return respond('Too large',413)}text+=decoder.decode(value,{stream:true})}
   const payload=JSON.parse(text+decoder.decode());
   const result=path==="/api/failure-reset"?await resetMonitorFailures(withOwner(new Request(req.url)),env,payload):await (path==="/api/routes"?updateRoutePreference:path==="/api/budgets"?updateRouteBudget:path==="/api/siri-settings"?updateSiriPreference:path==="/api/dialogue-settings"?updateDialoguePreference:path==="/api/app-release"?updateAppRelease:path==="/api/sf-balance"?recordSFBalance:path==="/api/official-quotas"?recordOfficialQuotaSnapshot:updatePanelPreference)(["/api/siri-settings","/api/dialogue-settings"].includes(path)?(await loadProviderSettings(env)).env:env,payload);
   return respond(JSON.stringify(result),result.ok?200:result.reason==='storage_unavailable'?503:400,{'Content-Type':'application/json'});
  }catch{return respond('Invalid request',400);}
 }
 if(['/setup/aihub-test','/setup/tackle-test'].includes(path)&&m==='POST'){
  if(!await session(req,env)||req.headers.get('Origin')!==url.origin)return respond('Forbidden',403);
  try{
   const f=await form(req),ids=String(f.get('models')??'').split(',');
   const tackle=path==='/setup/tackle-test',label=tackle?'TackleKey':'AIHubMix';
   const mode=f.get('test_mode')??'text';
   if(!['text','vision'].includes(mode)||mode==='vision'&&(f.get('consent')!=='yes'||ids.length!==1||ids[0]!=='claude_sonnet_56'))return respond('Invalid vision test or missing explicit consent',400);
   const requestFetch=(url,init={})=>fetch(url,{...init,signal:init.signal?AbortSignal.any([req.signal,init.signal]):req.signal});
   const probe={owner,defer:p=>ctx.waitUntil(p),balanceFetcher:fetch,clientSignal:req.signal};
   const result=mode==='vision'?await testAggregatorVision(env,tackle?'tacklekey':'aihubmix',requestFetch,probe):await (tackle?testTackleModels:testHubModels)(env,ids,requestFetch,probe);
   const rows=(result.results??[]).map(x=>'<li>'+escape(x.model)+'：'+(x.ok?(mode==='vision'?'图片内容验证通过':'短答验证通过'):escape(x.error))+(Number.isInteger(x.httpStatus)?' · HTTP '+escape(x.httpStatus):'')+'；输入 '+escape(x.usage?.inputTokens??'未知')+'、输出 '+escape(x.usage?.outputTokens??'未知')+(Number.isSafeInteger(x.usage?.totalTokens)?'、总计 '+escape(x.usage.totalTokens):'')+'</li>').join('');
   return html(label+' 测试','<h1>'+label+' 同型号验证</h1><p>'+escape(result.ok?'本次通过 '+(result.results??[]).filter(x=>x.ok).length+' / '+(result.results??[]).length+(mode==='vision'?'。图片能力单独验证；不发送用户文件。':'。Claude 优先使用 TackleKey，AIHubMix 为备用。'):result.reason)+'</p><ul>'+rows+'</ul><a href="/setup">返回配置</a>',result.ok?200:400);
  }catch{return respond('Invalid or unavailable test',400)}
 }
 if(['/setup/sf-catalog','/setup/aihub-catalog'].includes(path)&&m==='POST'){
  if(!await session(req,env)||req.headers.get('Origin')!==url.origin||req.headers.get('Sec-Fetch-Site')==='cross-site')return respond('Forbidden',403);
  try{
   const f=await form(req);if(f.get('confirm')!=='yes'||[...f.keys()].some(k=>k!=='confirm'))return respond('Invalid catalogue check',400);
   const state=await loadProviderSettings(env),sf=path==='/setup/sf-catalog',label=sf?'硅基流动':'AIHubMix',result=await (sf?checkSiliconFlowCatalogWithSkills:checkAIHubMixCatalog)(state.env,fetch,req.signal);
   const messages={not_configured:'尚未配置有效格式的密钥；未发送请求。',unauthorized:'官方鉴权返回 HTTP 401：请核对密钥是否已失效。'+(sf?'硅基流动旧版密钥于 2027-01-01 失效，请在官方后台核对后自行更新。':'请在 AIHubMix 官方后台核对密钥。'),forbidden:'官方返回 HTTP 403：权限或访问条件待核对；不据此推断余额。',rate_limited:'目录暂时限流，不自动重试。',upstream_unavailable:'官方目录暂不可用，不自动重试。',network_or_timeout:'目录检查未完成，鉴权状态未知。',catalog_error:'未取得有效官方目录，鉴权状态未知。'};
   const rows=(result.models??[]).map(x=>'<li>'+escape(x.model_id)+'：'+(x.present?'目录可见':'目录未列出')+'</li>').join('');
   const skillRows=(result.skills??[]).map(x=>'<li>'+escape(x.model_id)+'：'+(x.present===true?'目录可见':x.present===false?'目录未列出':escape(x.reason==='not_checked'?'未继续检查':messages[x.reason]??'目录状态未知'))+(Number.isInteger(x.httpStatus)?' · HTTP '+escape(x.httpStatus):'')+'</li>').join('');
   const challenge=sf?issueSFSkillChallenge(state.env,result.skills??[]):null;
   const confirmation=challenge?'<form method="post" action="/setup/sf-skills-confirm"><input type="hidden" name="visible" value="'+escape(challenge.visible)+'"><input type="hidden" name="issued_at" value="'+escape(challenge.issued_at)+'"><input type="hidden" name="challenge" value="'+escape(challenge.challenge)+'"><p>请核对官方最新价目。只选择本次目录可见且当前确认零价、账号可用的技能。价格可能变化，确认有效 24 小时，不自动刷新，不保证实际零收费。</p>'+challenge.visible.split(',').map(model=>'<label style="display:block"><input type="checkbox" name="models" value="'+escape(model)+'"> '+escape(model)+'</label>').join('')+'<label style="display:block"><input type="checkbox" name="confirmed" value="yes" required> 我已核对所选技能当前官方价格为零且账号可用。</label><button>确认并启用所选独立技能</button></form>':'';
   const detail=result.ok?'官方 GET 已接受当前密钥，以下为已知型号在目录中的可见状态。':messages[result.reason]??'目录状态未知';
   return html(label+'只读目录检查','<h1>'+escape(label)+'只读目录检查</h1><p>'+escape(detail)+(Number.isInteger(result.httpStatus)?' · HTTP '+escape(result.httpStatus):'')+'</p><p>未发起模型推理；不代表当前账户余额、调用权限或真实模型可用性。未改变配置、余额或模型。</p><ul>'+rows+'</ul>'+(sf?'<h2>独立技能目录（仅可见性）</h2><p>以下结果不证明零价、推理权限或实际可用；未自动启用任何技能。</p><ul>'+skillRows+'</ul>'+confirmation:'')+'<a href="/setup">返回配置</a>');
  }catch{return respond('Invalid or unavailable catalog check',400)}
 }
 if(path==='/setup/sf-skills-disable'&&m==='POST'){
  if(!await session(req,env)||req.headers.get('Origin')!==url.origin||req.headers.get('Sec-Fetch-Site')==='cross-site')return respond('Forbidden',403);
  try{
   const f=await form(req);
   if(f.get('confirm')!=='yes'||[...f.keys()].length!==1)return respond('Invalid skill disable',400);
   const result=await disableSFSkills((await loadProviderSettings(env)).env);
   return html('独立技能停用','<h1>独立技能停用</h1><p>'+escape(result.ok?'已停用全部四项新增技能；原模型不变，未发起外部请求。':'未完成停用，请稍后检查。')+'</p><a href="/setup">返回配置</a>',result.ok?200:400);
  }catch{return respond('Invalid or unavailable skill disable',400)}
 }
 if(path==='/setup/sf-skills-confirm'&&m==='POST'){
  if(!await session(req,env)||req.headers.get('Origin')!==url.origin||req.headers.get('Sec-Fetch-Site')==='cross-site')return respond('Forbidden',403);
  try{
   const f=await form(req),state=await loadProviderSettings(env);
   const result=await saveSFSkillConfirmation(state.env,f,{reload:async()=>(await loadProviderSettings(env)).env,fetcher:fetch,signal:req.signal});
   return html('独立技能确认','<h1>独立技能确认</h1><p>'+escape(result.ok?'已保存所选技能的独立确认，未调用推理或修改原模型。请刷新客户端工具目录。':'确认未保存，请返回只读目录重新核对。')+'</p><a href="/setup">返回配置</a>',result.ok?200:400);
  }catch{return respond('Invalid or unavailable skill confirmation',400)}
 }
 if(path==='/setup/sf-test'&&m==='POST'){
  if(!await session(req,env)||req.headers.get('Origin')!==url.origin)return respond('Forbidden',403);
  const testForm=await form(req),model=testForm.get('model');
  if((env.SOLAR_PAID_ONLY==="true"||!Object.hasOwn(freeSF,model))&&!Object.hasOwn(paidSF,model))return respond('Invalid model',400);
  const state=await loadProviderSettings(env),allowNative=nativeOutput(state.env);
  const mode=testForm.get('test_mode')??(allowNative?'native':'short');
  if(!['short','normal','native'].includes(mode)||mode==='native'&&!allowNative)return respond('Invalid test mode',400);
  // A migrated free route is not a SiliconFlow test. Do not charge another
  // provider or switch to another model from this exact owner diagnostic.
  if(migratedActive(state.env,model))return html('硅基流动测试','<h1>'+escape(model)+'</h1><p>该型号当前已迁移至其他提供商，未调用 API。</p><a href="/setup">返回配置</a>',400);
  const cap=mode==='native'?null:mode==='normal'?128:8,prompt=mode==='normal'?'Explain in two short sentences why the sky looks blue.':'Reply only OK';
  const paid=Object.hasOwn(paidSF,model),pinned=mode==='native'&&paid?'paid:'+model:model;
  const internal=withOwner(new Request(new URL('/mcp',req.url),{method:'POST',signal:req.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'ask_model',arguments:{model:pinned,provider:'siliconflow',prompt}}})}));
  const result=await (await monitoredMcp(internal,{...state.env,...(cap===null?{}:{INTERNAL_SMOKE_MAX_TOKENS:cap}),[INTERNAL_PAID_DISPATCH]:paid},fetch,undefined,'solar',p=>ctx.waitUntil(p))).json();
  let answer;try{if(!result.error&&!result.result?.isError)answer=JSON.parse(result.result?.content?.[0]?.text??'null')}catch{}
  const exact=answer?.provider==='SiliconFlow'&&answer.model===(paid?paidSF[model][0]:freeSF[model]);
  const ok=exact&&!answer.truncated&&typeof answer.answer==='string'&&!!answer.answer.trim();
  const detail=ok?'已收到有效模型响应':exact&&answer.truncated?'输出已截断，未确认完整响应；未自动重试。':sfTestMessage(result);
  const metered=answer?.usage?'；输入 '+escape(answer.usage.inputTokens??'未知')+'、输出 '+escape(answer.usage.outputTokens??'未知'):'';
  return html('硅基流动测试','<h1>'+escape(model)+'</h1><p>'+escape(detail)+metered+'</p><a href="/setup">返回配置</a>');
 }
 if(path==='/setup/save'&&m==='POST'){
  if(!await session(req,env))return respond('Unauthorized',401);
  if(req.headers.get('Origin')!==url.origin)return respond('Forbidden',403);
  try{
   const f=await form(req);
   if(!localPassword||!await same(f.get('token'),localPassword))return respond(null,303,{Location:'/setup?result=reauth'});
   if(f.get('key')&&await same(String(f.get('key')),localPassword))return respond(null,303,{Location:'/setup?result=invalid_key'});
   const result=await applyProviderChange(env,f);
   return respond(null,303,{Location:'/setup?result='+encodeURIComponent(result.ok?'saved':result.reason)});
  }catch{return respond(null,303,{Location:'/setup?result=storage_unavailable'})}
 }
 if(m!=='GET')return respond('Method not allowed',405);
 if(path==='/design-tokens.css'){const a=await env.ASSETS.fetch(req);return respond(a.body,a.status,{'Content-Type':'text/css; charset=utf-8'})}
 if(path==='/'||path==='/monitor'||path==='/setup'){
  if(!await session(req,env))return loginPage(path==='/setup'?'/setup':'/monitor',false,true,hubRp.enabled,!!localPassword,env.SOLAR_WEB_ADMIN_PASSWORD!==undefined);
  if(path==='/setup'){
   const state=await loadProviderSettings(env),health=await readRouteHealth(env.DB).catch(()=>({}));return html('API 密钥管理',settingsBody(publicProviderStatus(state,health),{...state,editable:state.editable&&!!localPassword,localReauthEnabled:!!localPassword,hubConfigured:!!hubDestination(env)},url.searchParams.get('result')||''));
  }
  const a=await env.ASSETS.fetch(new Request(new URL('/index.html',url))),h=secure(a.headers);h.set("Content-Security-Policy",dashboardPolicy(security["Content-Security-Policy"]));return new Response(a.body,{status:a.status,headers:h});
 }
 if((['/app.js','/app.css','/app.js.LEGAL.txt'].includes(path)||fingerprintedAsset(path))&&await session(req,env)){
  const a=await env.ASSETS.fetch(req),h=secure(a.headers);if(a.ok&&fingerprintedAsset(path)){h.set('Cache-Control',immutableAssetCache);h.set('Content-Type',assetContentType(path))}return new Response(a.body,{status:a.status,headers:h})
 }
 return respond('Not found',404);
}};
const defaultHandler={async fetch(req,env,ctx){const out=await rawDefaultHandler.fetch(req,env,ctx),u=new URL(req.url);if(['/','/monitor','/setup','/setup/aihub-test','/setup/tackle-test','/setup/sf-test','/setup/sf-catalog','/setup/aihub-catalog','/setup/sf-skills-confirm','/setup/sf-skills-disable'].includes(u.pathname)&&embeddedAdminRequest(req,env,u.origin)&&await session(req,env))return await embedAdminHtml(req,out,env,u.origin);return out}};
export default {scheduled(_controller,env,ctx){ctx.waitUntil(cleanupBackgroundJobs(env))},fetch(req,env,ctx){
 const url=new URL(req.url),origin=url.origin;
 if(env.PUBLIC_ORIGIN&&env.PUBLIC_ORIGIN!==origin)return respond('Unknown host',421);
 const oauth=new OAuthProvider({apiRoute:'/mcp',apiHandler,defaultHandler,authorizeEndpoint:'/authorize',tokenEndpoint:'/oauth/token',clientRegistrationEndpoint:'/oauth/register',scopesSupported:[scope,'offline_access'],requiredScopes:[scope],resourceMetadata:{resource:origin+'/mcp',authorization_servers:[origin]},accessTokenTTL:3600,refreshTokenTTL:2592000,clientRegistrationTTL:7776000,clientIdMetadataDocumentEnabled:false});
 return oauth.fetch(req,env,ctx);
}};

// Named service-binding read capability; not exposed by HTTP or MCP.
export class JTNativeModelAdmin extends WorkerEntrypoint {
 async models(proof){return nativeModelsOverview(this.env,proof)}
 async details(proof){return nativeModelsDetails(this.env,proof)}
 async prepareRouteIntent(proof,args){return prepareNativeRouteIntent(this.env,proof,args)}
 async routeIntentStatus(proof,args){return nativeRouteIntentStatus(this.env,proof,args)}
}

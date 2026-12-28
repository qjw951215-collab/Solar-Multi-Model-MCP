import {sfTestMessage,paidSF} from "../lib/siliconflow.mjs";
import {INTERNAL_PAID_DISPATCH} from "../lib/gemini-mcp.mjs";
import {siriVoiceCandidates,siriVoiceReply,siriVoiceUnavailable} from "../lib/siri-voice.mjs";
import {siriGoogleDiagnostic} from "../lib/google-diagnostics.mjs";
import {clientFamily} from '../lib/client-display.mjs';
import {OAuthProvider,AuthorizationError} from '@cloudflare/workers-oauth-provider';
import {monitoredMcp,monitorSnapshot,quotaSnapshot} from '../lib/mcp-monitor.mjs';
import {loadProviderSettings,publicProviderStatus,applyProviderChange} from './provider-settings.mjs';
import {updateRouteBudget} from "../lib/route-budgets.mjs";
import {updateRoutePreference,updatePanelPreference} from '../lib/route-preferences.mjs';
import {validAccessToken,siriCrossCheckTargets} from '../lib/config-schema.mjs';
import {settingsBody} from './settings-page.mjs';
const owner='solar-owner';
const scope='mcp:invoke';
const enc=new TextEncoder();
const security={'Cache-Control':'no-store, private','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
const secure=(headers={})=>{const h=new Headers(headers);for(const [k,v] of Object.entries(security))h.set(k,v);return h};
const respond=(body,status=200,headers={})=>new Response(body,{status,headers:secure(headers)});
const html=(title,body,status=200,headers={})=>respond('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+title+'</title><style>body{font:16px system-ui;background:#07101e;color:#e9f2ff;max-width:520px;margin:48px auto;padding:20px}a{color:#aaddff}input,button{font:inherit;padding:12px;border-radius:10px;border:1px solid #46627f}input:not([type=checkbox]){width:100%;box-sizing:border-box;background:#122238;color:white;margin:12px 0}label{display:block;margin-bottom:12px}input[type=checkbox]{accent-color:#b6dcff}button{background:#b6dcff;color:#14273e;margin-right:8px;cursor:pointer}p{line-height:1.6}small{color:#b2c6df}</style>'+body,status,{...Object.fromEntries(new Headers(headers)), 'Content-Type':'text/html; charset=utf-8'});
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
// Siri has a separate, revocable capability: invoke only the three existing
// guarded tools. It cannot log in, authorize OAuth, read keys or change settings.
const siriJson=(data,status=200)=>respond(JSON.stringify(data),status,{'Content-Type':'application/json; charset=utf-8'});
async function siri(req,env){
 const fail=(reply,status)=>siriJson({ok:false,reply},status);
 if(!validToken(env)||typeof env.SIRI_ACCESS_TOKEN!=='string'||!/^[a-f0-9]{64}$/i.test(env.SIRI_ACCESS_TOKEN)||await same(env.SIRI_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN))return fail('Jarvis 尚未启用。',503);
 if(req.method!=='POST')return fail('请使用 POST。',405);
 if(!sameOrigin(req))return fail('请求来源不允许。',403);
 const auth=req.headers.get('Authorization')||'';
 if(auth.length!==71||!auth.startsWith('Bearer ')||!await same(auth.slice(7),env.SIRI_ACCESS_TOKEN))return fail('Jarvis 访问口令无效。',401);
 if(!req.headers.get('Content-Type')?.startsWith('application/json'))return fail('需要 JSON 请求。',415);
 if(Number(req.headers.get('Content-Length')||'0')>12000)return fail('请求过长。',413);
 let body;
 try{
  const reader=req.body?.getReader();if(!reader)return fail('缺少请求。',400);
  const decoder=new TextDecoder();let size=0,raw='';
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>12000){await reader.cancel();return fail('请求过长。',413)}raw+=decoder.decode(value,{stream:true})}
  body=JSON.parse(raw+decoder.decode());
 }catch{return fail('请求格式错误。',400)}
 if(!body||typeof body!=='object'||Array.isArray(body))return fail('请求格式错误。',400);
 const mode=body.mode??'ask',voice=env.SIRI_VOICE_ASSISTANT==='true'||mode==='voice';
 let name,args;
 if(mode==='status'&&Object.keys(body).every(k=>k==='mode')){
  name='models_status';args={include_disabled:false};
 }else if(mode==='ask'||mode==='cross_check'||mode==='voice'){
  if(typeof body.prompt!=='string'||!body.prompt.trim()||body.prompt.length>2000)return fail('请输入 1 到 2000 字的非敏感问题。',400);
  const prompt=body.prompt.trim()+'\n请用简短、适合语音朗读的中文回答。';
  if(mode==='ask'){
   if(!Object.keys(body).every(k=>['mode','model','prompt'].includes(k)))return fail('请求参数无效。',400);
   const model=body.model??'gemini';if(typeof model!=='string'||!/^[a-z0-9_]{1,64}$/.test(model))return fail('模型编号无效。',400);
   // The Siri shortcut token is not a general paid-tool authorization. Only the
   // guarded voice standby may spend within the owner's opted-in shared CNY cap.
   if(Object.hasOwn(paidSF,model))return fail('该付费线路仅能在语音免费模型不可用时按授权备用。',403);
   name='ask_model';args={model,prompt};
  }else{
   if(!Object.keys(body).every(k=>['mode','prompt','targets'].includes(k)))return fail('请求参数无效。',400);
   if(mode==='voice'&&body.targets!==undefined)return fail('请求参数无效。',400);
   const targets=voice&&body.targets===undefined?undefined:siriCrossCheckTargets(env,body.targets);
   if(targets===null)return fail('请指定两家不同提供商的 stable 模型编号；未调用模型。',400);
   name='cross_check';args={prompt,max_models:2,...(targets?{targets}:{})};
  }
 }else return fail('不支持该操作。',400);
 try{
  const state=await loadProviderSettings(env);
  // Never forward external auth/cookies/identity headers. Reuse all current
  // persistent budgets, route preferences, cooldowns and monitoring.
  const internal=withOwner(new Request(new URL('/mcp',req.url),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}));
  // Within the voice-only feature, query the existing guarded status first,
  // then choose distinct ready providers; no retry, paid standby only if explicitly enabled and no free candidate.
  if(voice&&(mode==='voice'||mode==='cross_check')){
   const call=async(name,arguments_,timeout,authorizedPaid=false)=>{
    const boundedFetch=(input,init={})=>fetch(input,{...init,signal:AbortSignal.any([init.signal??AbortSignal.timeout(timeout),AbortSignal.timeout(timeout)])});
    // One wall-clock deadline per guarded tool, shared across every outbound step.
    const deadline=AbortSignal.timeout(timeout);
    const fetchWithin=(input,init={})=>boundedFetch(input,{...init,signal:AbortSignal.any([deadline,...(init.signal?[init.signal]:[])])});
    const request=withOwner(new Request(new URL('/mcp',req.url),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:arguments_}})}));
    const res=await monitoredMcp(request,authorizedPaid?{...state.env,[INTERNAL_PAID_DISPATCH]:true}:state.env,fetchWithin,undefined,'solar');
    const data=await res.json();
    if(!res.ok||data.error||data.result?.isError)return null;
    try{return JSON.parse(data.result.content[0].text)}catch{return null}
   };
   const statuses=await call('models_status',{include_disabled:false},2500);
   const selected=statuses?siriVoiceCandidates(statuses,args.targets,args.prompt,state.env):[];
   const approvedStandby=selected.length===1&&!args.targets&&Object.hasOwn(paidSF,selected[0])?selected[0]:null;
   const result=await siriVoiceReply(args.prompt,selected,async(model,prompt,timeout)=>(await call('ask_model',{model,prompt},timeout,model===approvedStandby))?.answer,{statuses,env:state.env});
   return siriJson({ok:result.answered,reply:result.reply});
  }
  const response=await monitoredMcp(internal,state.env,fetch,undefined,'solar');
  const data=await response.json();
  const genericFailure='请求未完成。模型可能未启用、限流、额度不足或暂时不可用；未自动重试或切换模型。';
  if(data.error||!response.ok)return voice?siriJson({ok:false,reply:siriVoiceUnavailable}):fail(genericFailure,503);
  const raw=data.result?.content?.[0]?.text;
  if(data.result?.isError){
   if(voice)return siriJson({ok:false,reply:siriVoiceUnavailable});
   if(mode==='ask'){
    const diagnostic=siriGoogleDiagnostic(raw);
    return fail(diagnostic?'调用失败（'+diagnostic+'），未重试或切换模型。':genericFailure,503);
   }
   if(mode!=='cross_check')return fail(genericFailure,503);
  }
  let value;
  try{value=JSON.parse(raw)}catch{return fail(genericFailure,503)}
  if(mode==='status'){
   const all=Object.values(value).filter(v=>v&&typeof v==='object'&&typeof v.state==='string');
   return siriJson({ok:true,reply:'当前 '+all.length+' 条已启用路线，其中 '+all.filter(v=>v.ready===true).length+' 条就绪；上游实际剩余额度以提供商为准。',cross_check_targets:siriCrossCheckTargets(env)??null,voice_assistant:voice});
  }
  if(mode==='cross_check'){
   const rows=value.results;
   if(!Array.isArray(rows))return fail('无法读取多模型结果。',502);
   const reply=rows.map(r=>{
    if(r.status==='ok'&&typeof r.answer==='string')return r.model+'：'+r.answer.slice(0,1800);
    const diagnostic=siriGoogleDiagnostic(r.error);
    return r.model+'：调用失败'+(diagnostic?'（'+diagnostic+'）':'')+'，未重试。';
   }).join('\n\n');
   if(data.result?.isError)return fail(reply||genericFailure,503);
   return siriJson({ok:true,reply,partial:rows.some(r=>r.status!=='ok')});
  }
  if(typeof value.answer!=='string'||!value.answer.trim())return fail('模型没有返回有效文本。',502);
  return siriJson({ok:true,reply:value.answer.slice(0,3600),model:value.model});
 }catch{return voice?siriJson({ok:false,reply:siriVoiceUnavailable}):fail('Jarvis 暂时不可用；未重试。',503)}
}
const defaultHandler={async fetch(req,env){
 const url=new URL(req.url),path=url.pathname,m=req.method;
 if(path==='/health')return respond('OK',200,{'Content-Type':'text/plain'});
 if(path==='/ready'){
  if(m!=='GET')return respond('Method not allowed',405);
  const unavailable=()=>respond('UNAVAILABLE',503,{'Content-Type':'text/plain'});
  if(!validToken(env))return unavailable();
  // Public liveness remains cheap; readiness is owner-only to avoid read quota abuse.
  const authorization=req.headers.get('Authorization')??'';
  if(!await session(req,env)&&!await same(authorization,'Bearer '+env.MCP_ACCESS_TOKEN))return respond('Unauthorized',401);
  if(!env.DB||!env.OAUTH_KV)return unavailable();
  try{
   // Binding/schema/readability probe only; no provider inference, writes or secret values.
   for(const table of ['mcp_invocations','solar_provider_settings','route_health','route_preferences','panel_preferences','route_budget_limits','route_daily_usage','mcp_client_display'])await env.DB.prepare('SELECT 1 FROM '+table+' LIMIT 0').all();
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
    return new Response('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Solar MCP 授权</title><style>body{font:16px system-ui;background:#07101e;color:#e9f2ff;max-width:480px;padding:20px;margin:40px auto}input,button{font:inherit;padding:12px;margin:10px 0;border-radius:9px}p{line-height:1.6}</style><h1>授权 Solar MCP</h1><p>客户端：<strong>'+escape(details.clientName)+'</strong>（注册名称不可作为身份保证）</p><p>发布域：'+escape(details.clientDomain||'未验证')+'</p><p>授权回调：<strong>'+escape(details.redirectHost)+'</strong></p><p>权限：'+escape(signedScopes.join('、'))+'，允许该客户端调用你配置的模型，使用你的免费额度。仅在你主动发起连接时批准。</p><form method="post" action="/authorize"><input type="hidden" name="handle" value="'+escape(consent.handle)+'"><input type="password" name="token" autocomplete="current-password" placeholder="独立版访问口令"><p><button name="decision" value="approve">允许</button> <button name="decision" value="deny">拒绝</button></p></form>',{headers:h});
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
  try{const f=await form(req);if(!await same(f.get('token'),env.MCP_ACCESS_TOKEN))return html('登录失败','<p>访问口令错误。</p><a href="/">重试</a>',401);return respond(null,303,{Location:f.get('next')==='/setup'?'/setup':'/monitor','Set-Cookie':await setSession(env,f.get('remember')==='yes')})}catch{return respond('Invalid request',400)}
 }
 if(path==='/logout'&&m==='POST'&&sameOrigin(req))return respond(null,303,{Location:'/','Set-Cookie':sessionCookie+'=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'});
 if(path==='/api/monitor'&&m==='GET'){if(!await session(req,env))return respond('Unauthorized',401);if(url.searchParams.get('view')==='live')return monitorSnapshot(withOwner(req),env);const state=await loadProviderSettings(env);return monitorSnapshot(withOwner(req),state.env)}
 if(path==='/api/quotas'&&m==='GET'){if(!await session(req,env)||!sameOrigin(req))return respond('Unauthorized',401);const state=await loadProviderSettings(env);return quotaSnapshot(withOwner(req),state.env)}
 if((path==='/api/routes'||path==='/api/settings'||path==='/api/budgets')&&m==='POST'){
  if(!await session(req,env))return respond('Unauthorized',401);
  if(req.headers.get('Origin')!==url.origin)return respond('Forbidden',403);
  if(!req.headers.get('content-type')?.startsWith('application/json'))return respond('JSON required',415);
  try{
   const reader=req.body?.getReader();if(!reader)return respond('Missing body',400);
   let total=0,text='';const decoder=new TextDecoder();
   for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>2048){await reader.cancel();return respond('Too large',413)}text+=decoder.decode(value,{stream:true})}
   const result=await (path==="/api/routes"?updateRoutePreference:path==="/api/budgets"?updateRouteBudget:updatePanelPreference)(env,JSON.parse(text+decoder.decode()));
   return respond(JSON.stringify(result),result.ok?200:result.reason==='storage_unavailable'?503:400,{'Content-Type':'application/json'});
  }catch{return respond('Invalid request',400);}
 }
 if(path==='/setup/sf-test'&&m==='POST'){
  if(!await session(req,env)||req.headers.get('Origin')!==url.origin)return respond('Forbidden',403);
  const testForm=await form(req),model=testForm.get('model'),mode=testForm.get('test_mode')??'short';
  if(!['short','normal'].includes(mode))return respond('Invalid test mode',400);
  const cap=mode==='normal'?128:8,prompt=mode==='normal'?'Explain in two short sentences why the sky looks blue.':'Reply only OK';
  if(!['sf_qwen3_8b','sf_kimi_26','sf_kimi_code','sf_glm','sf_glm_flash','sf_deepseek','sf_qwen'].includes(model))return respond('Invalid model',400);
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
 if(path==='/'||path==='/monitor'||path==='/setup'){
  if(!await session(req,env))return loginPage(path==='/setup'?'/setup':'/monitor');
  if(path==='/setup'){
   const state=await loadProviderSettings(env);return html('API 密钥管理',settingsBody(publicProviderStatus(state),state,url.searchParams.get('result')||''));
  }
  const a=await env.ASSETS.fetch(new Request(new URL('/index.html',url)));return new Response(a.body,{status:a.status,headers:secure(a.headers)});
 }
 if(['/app.js','/app.css','/app.js.LEGAL.txt'].includes(path)&&await session(req,env)){
  const a=await env.ASSETS.fetch(req);return new Response(a.body,{status:a.status,headers:secure(a.headers)})
 }
 return respond('Not found',404);
}};
export default {fetch(req,env,ctx){
 const url=new URL(req.url),origin=url.origin;
 if(env.PUBLIC_ORIGIN&&env.PUBLIC_ORIGIN!==origin)return respond('Unknown host',421);
 const oauth=new OAuthProvider({apiRoute:'/mcp',apiHandler,defaultHandler,authorizeEndpoint:'/authorize',tokenEndpoint:'/oauth/token',clientRegistrationEndpoint:'/oauth/register',scopesSupported:[scope,'offline_access'],requiredScopes:[scope],resourceMetadata:{resource:origin+'/mcp',authorization_servers:[origin]},accessTokenTTL:3600,refreshTokenTTL:2592000,clientRegistrationTTL:7776000,clientIdMetadataDocumentEnabled:false});
 return oauth.fetch(req,env,ctx);
}};

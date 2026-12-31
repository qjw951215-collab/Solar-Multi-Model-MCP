import {localJobScheduler} from "./lib/async-runner.mjs";
import {clearExpiredJobs,asyncEnabled} from "./lib/async-jobs.mjs";

import {createSolarHubSession,validSolarHubSession,clearSolarHubSession} from "./lib/solar-hub-session.mjs";
import {createHubRp,exactOrigin} from "./lib/hub-rp.mjs";
import {hubDestination,solarHubConfig,localWebPassword} from "./lib/hub-link.mjs";
import {renderLoginPage} from "./lib/web-login.mjs";
import {tideBrandHead,tideAdminHeader} from "./lib/web-brand.mjs";
import {fingerprintedAsset,assetContentType,immutableAssetCache,dashboardPolicy} from "./lib/web-assets.mjs";
import {recordOfficialQuotaSnapshot} from "./lib/official-quota-snapshots.mjs";
import {recordSFBalance} from "./lib/sf-balance.mjs";
import {appReleaseRepository,readAppUpdate,updateAppRelease} from "./lib/app-release.mjs";
import {updateDialoguePreference} from "./lib/dialogue-preferences.mjs";
import {updateSiriPreference} from "./lib/siri-preferences.mjs";
import {clientFamily,safeClientFamily} from './lib/client-display.mjs';
import {createServer} from 'node:http';
import {timingSafeEqual,createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {monitoredMcp,monitorSnapshot,quotaSnapshot,resetMonitorFailures} from './lib/mcp-monitor.mjs';
import {updateRouteBudget} from "./lib/route-budgets.mjs";
import {updateRoutePreference,updatePanelPreference} from './lib/route-preferences.mjs';
import {validAccessToken} from './lib/config-schema.mjs';
import {siriApi,siriAuthorized,dialogueConfigured,dialogueAuthorized} from './lib/siri-api.mjs';
import {manageDialogueCodes} from './lib/dialogue-connection-codes.mjs';
import {maxSiriBody,maxMcpBody,RequestBodyError} from './lib/request-limits.mjs';
import {createDB} from './lib/sqlite.mjs';
const localFile=(path)=>fileURLToPath(new URL(path,import.meta.url));
function same(a,b){const x=Buffer.from(a||''),y=Buffer.from(b||'');return x.length===y.length&&timingSafeEqual(x,y)}
const headers={"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY","Content-Security-Policy":"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
function html(title,body){return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+title+'</title>'+tideBrandHead+'<link rel="stylesheet" href="/design-tokens.css"><style>*{box-sizing:border-box}body{font:15px/1.55 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;background-color:var(--bg);background-image:var(--canvas);background-attachment:fixed;color:var(--text);max-width:520px;margin:32px auto;padding:var(--space-4)}h1{font-size:var(--page-title);letter-spacing:-.035em}a{color:var(--blue)}input,button,select{font:inherit;padding:12px;border-radius:var(--control-radius);border:1px solid var(--line-hi);min-height:var(--tap)}input:not([type=checkbox]){width:100%;box-sizing:border-box;background:var(--panel);color:var(--text);margin:12px 0}label{display:block;margin-bottom:12px}input[type=checkbox]{accent-color:var(--blue);min-height:auto}button{background:var(--blue);color:var(--button-ink);margin-right:8px;cursor:pointer;border:0;font-weight:650}p{line-height:1.6}small{color:var(--muted)}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--panel);padding:16px;border:1px solid var(--line);border-radius:var(--radius)}</style>'+body}
const setup=(hubConfigured=false)=>html('模型配置',tideAdminHeader('模型配置',{hubConfigured})+'<p>在你自己的服务器 .env 或 Secret 管理器中设置 API Key。网页不会显示、接收或存储模型密钥。</p><pre>GEMINI_API_KEY / GEMINI_FREE_TIER_CONFIRMED\nARK_API_KEY / ARK_FREE_ONLY_CONFIRMED\nOPENROUTER_API_KEY / OPENROUTER_EXPANDED_FREE_CONFIRMED\nAMD_API_KEY / AMD_FREE_TIER_CONFIRMED\nNVIDIA_TRIAL_TERMS_CONFIRMED\nNVIDIA_API_KEY / NVIDIA_DIRECT_FREE_CONFIRMED\nZAI_API_KEY / ZAI_FREE_TIER_CONFIRMED\nGROQ_API_KEY / GROQ_FREE_TIER_CONFIRMED\nCLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN / CLOUDFLARE_FREE_TIER_CONFIRMED</pre><p>确认各提供商免费额度后再启用；重启服务。OpenRouter 必须使用 0 美元限额。调用 models_status 查看配置，默认只启用 stable 路由；设置 MCP_ENABLED_TIERS=all 才允许所有分级。</p><form method="post" action="/logout"><button>退出登录</button></form>');
const assets={'/app.js':['dist/app.js','text/javascript; charset=utf-8'],'/app.css':['dist/app.css','text/css; charset=utf-8']};
async function bodyOf(req,limit=65536){
 if(Number(req.headers["content-length"]||0)>limit){req.resume();throw new RequestBodyError("BODY_TOO_LARGE")}
 let size=0;const chunks=[];
 for await(const c of req.iterator({destroyOnReturn:false})){size+=c.length;if(size>limit){req.resume();throw new RequestBodyError("BODY_TOO_LARGE")}chunks.push(c)}
 return Buffer.concat(chunks,size)
}
const paidSetup=(hubConfigured=false)=>html('付费模型配置',tideAdminHeader('付费模型配置',{hubConfigured})+'<p>仅使用硅基流动、TackleKey 和 AIHubMix。密钥在本地环境或密钥管理器中配置。使用逗号分隔已验证的路由编号，不要填写密钥到网页。</p><pre>SILICONFLOW_API_KEY / SILICONFLOW_PAID_CONFIRMED / SILICONFLOW_FREE_CONFIRMED（兼容开关）<br>TACKLEKEY_API_KEY / TACKLEKEY_CONFIRMED / TACKLEKEY_VERIFIED_IDS<br>AIHUBMIX_API_KEY / AIHUBMIX_CONFIRMED / AIHUBMIX_VERIFIED_IDS</pre>');
export function makeServer(config=process.env,{fetcher=fetch,DB:providedDB}={}){
 const token=config.MCP_ACCESS_TOKEN?.trim();
 if(!validAccessToken(config))throw Error('Set your own MCP_ACCESS_TOKEN (at least 32 random characters).');
 const owned=providedDB?null:createDB(config.DB_PATH),env={...(config===process.env?{SOLAR_PAID_ONLY:"true",SOLAR_SF_PRIORITY:"paid"}:{}),...config,DB:providedDB??owned.DB};
 for(const key of ['AIHUBMIX_VERIFIED_IDS','TACKLEKEY_VERIFIED_IDS']){
  if(typeof env[key]==='string')env[key]=env[key].split(',').map(id=>id.trim()).filter(Boolean);
 }
 env.SOLAR_ASYNC_SCHEDULER=localJobScheduler(env,fetcher);
 void clearExpiredJobs(env).catch(()=>{});
 const cleanupTimer=setInterval(()=>clearExpiredJobs(env).catch(()=>{}),3600000);cleanupTimer.unref();

 const hubConfig=solarHubConfig(env),hubRp=createHubRp(hubConfig,{fetcher}),localPassword=localWebPassword(env,hubRp.enabled);
 const localLogin=(invalid=false)=>renderLoginPage({rememberDays:1,allowRemember:false,invalid,hubEnabled:hubRp.enabled,localEnabled:!!localPassword,independentPassword:env.SOLAR_WEB_ADMIN_PASSWORD!==undefined});
 // A browser session is signed and expires on the server, independent of Cookie Max-Age.
 const ttl=86400000, sign=exp=>createHmac('sha256',localPassword).update('solar-mcp-web-session-v2:'+exp).digest('hex');
 const flags='Path=/; HttpOnly; SameSite=Strict'+(config.COOKIE_SECURE==='true'||hubRp.enabled?'; Secure':'');
 const sessionValid=value=>{
  if(!localPassword)return false;
  const [exp,sig,...rest]=String(value??'').split('.');
  const now=Date.now();
  return !rest.length&&/^\d{13}$/.test(exp)&&Number(exp)>now&&Number(exp)<=now+ttl&&/^[0-9a-f]{64}$/.test(sig??'')&&same(sig,sign(exp));
 };
 const server=createServer(async(req,res)=>{
 const client=new AbortController();
 res.once("close",()=>{if(!res.writableFinished)client.abort()});
 const respond=(status,body='',extra={})=>{res.writeHead(status,{...headers,...extra});res.end(body)};
 try {
   const url=new URL(req.url,'http://localhost'),path=url.pathname;
   const method=req.method;
   const browserAuth=sessionValid((req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('solar_session='))?.slice(14))||await validSolarHubSession(hubConfig,hubRp.enabled,req.headers.cookie);
   const bearerAuth=same(req.headers.authorization,'Bearer '+token);
   const sameOrigin=()=>{
     if(!req.headers.origin)return true;
     try{const o=new URL(req.headers.origin);return o.host===req.headers.host&&['http:','https:'].includes(o.protocol)&&(config.COOKIE_SECURE!=='true'&&!hubRp.enabled||o.protocol==='https:'||env.MCP_HUB_TEST_LOOPBACK==='true')}catch{return false}
   };
   if(path==='/design-tokens.css'&&method==='GET')return respond(200,await readFile(localFile('dist/design-tokens.css')),{'Content-Type':'text/css; charset=utf-8'});
   if(path==='/health'&&method==='GET')return respond(200,'OK',{'Content-Type':'text/plain'});
   if(path==='/ready'&&method==='GET'){
     if(!browserAuth&&!bearerAuth)return respond(401,'Unauthorized');
     try{
       for(const table of ['mcp_invocations','route_health','route_preferences','route_budget_limits','route_daily_usage','panel_preferences','mcp_client_display','monitor_failure_reset','dialogue_preferences','app_release_manifest','dialogue_connection_codes'])await env.DB.prepare('SELECT 1 FROM '+table+' LIMIT 0').bind().all();
       return respond(200,'READY',{'Content-Type':'text/plain'});
     }catch{return respond(503,'UNAVAILABLE',{'Content-Type':'text/plain'})}
   }
   if(path==='/sso/login'||path==='/sso/callback'){
     if(!hubRp.enabled)return respond(503,'Hub SSO not configured');
     const publicOrigin=exactOrigin(env.MCP_HUB_PUBLIC_URL,env.MCP_HUB_TEST_LOOPBACK==='true');
     if(!publicOrigin||req.headers.host!==publicOrigin.host)return respond(400,'Invalid SSO host');
     const request=new Request(publicOrigin.origin+path+url.search,{method,headers:{cookie:String(req.headers.cookie??'')},signal:client.signal});
     const result=await hubRp.handle(request,{createSession:identity=>createSolarHubSession(hubConfig,identity)});
     const responseHeaders=Object.fromEntries(result.headers);delete responseHeaders['set-cookie'];
     const cookies=result.headers.getSetCookie();if(cookies.length)responseHeaders['Set-Cookie']=cookies;
     return respond(result.status,Buffer.from(await result.arrayBuffer()),responseHeaders);
   }
   if(path==='/login'&&method==='POST'){
     if(!sameOrigin()||req.headers['sec-fetch-site']==='cross-site')return respond(403,'Forbidden');
     const data=new URLSearchParams((await bodyOf(req,4096)).toString());
     if(!localPassword||!same(data.get('token'),localPassword))return respond(401,localLogin(true),{'Content-Type':'text/html; charset=utf-8'});
     const exp=String(Date.now()+ttl);
     return respond(303,'',{Location:'/monitor','Set-Cookie':'solar_session='+exp+'.'+sign(exp)+'; '+flags+'; Max-Age=86400'});
   }
   if(path==='/logout'&&method==='POST'){
     if(!sameOrigin()||req.headers['sec-fetch-site']==='cross-site')return respond(403,'Forbidden');
     return respond(303,'',{Location:'/','Set-Cookie':['solar_session=; '+flags+'; Max-Age=0',clearSolarHubSession()]});
   }
   if(path==='/api/siri'||path==='/api/dialogue'){
     const dialogue=path==='/api/dialogue';
     const failed=(status,reply)=>respond(status,JSON.stringify({ok:false,reply,...(dialogue?{client:'Solar Dialogue'}:{})}),{'Content-Type':'application/json'});
     const toRequest=(bytes)=>new Request('http://localhost'+path,{method:method,signal:client.signal,headers:{'content-type':String(req.headers['content-type']||''),authorization:String(req.headers.authorization||''),...(typeof req.headers['x-solar-dialogue-protocol']==='string'?{'x-solar-dialogue-protocol':req.headers['x-solar-dialogue-protocol']}:{}),...(typeof req.headers['x-xt-client-hint']==='string'?{'x-xt-client-hint':req.headers['x-xt-client-hint']}:{})},...(bytes?{body:bytes}:{})});
     if(!sameOrigin())return dialogue?failed(403,'请求来源不允许。'):respond(403,'Forbidden');
     if(method!=='POST')return dialogue?failed(405,'请使用 POST。'):respond(405,'POST required',{Allow:'POST'});
     if(dialogue&&!await dialogueConfigured(env))return failed(503,'Solar 对话尚未启用。');
     if(!await (dialogue?dialogueAuthorized:siriAuthorized)(toRequest(),env))return failed(401,dialogue?'Solar 对话访问口令无效。':'Jarvis 访问口令无效。');
     let bytes;try{bytes=await bodyOf(req,maxSiriBody(env))}catch{return failed(413,'请求过长。')}
     const result=await siriApi(toRequest(bytes),env,{dialogue,fetcher,owner:'local-owner',defer:p=>void p.catch(()=>{})});
     return respond(result.status,Buffer.from(await result.arrayBuffer()),{'Content-Type':'application/json',...(result.headers.get('Server-Timing')?{'Server-Timing':result.headers.get('Server-Timing')}:{})});
   }
   if(path==='/mcp'){
     // MCP uses bearer only; a website cookie cannot dispatch models, and cross-origin browser origins are rejected.
     if(!bearerAuth)return respond(401,'Unauthorized',{'WWW-Authenticate':'Bearer'});
     if(req.headers.origin)return respond(403,'Browser cross-origin MCP requests are disabled');
     if(method!=='POST')return respond(405,'POST required',{Allow:'POST'});
     if(!String(req.headers['content-type']||'').startsWith('application/json'))return respond(415,'JSON required');
     const mcpHeaders={'content-type':'application/json','x-solar-verified-owner':'local-owner'};
     for(const name of ['mcp-protocol-version','mcp-method','mcp-name'])if(typeof req.headers[name]==='string')mcpHeaders[name]=req.headers[name];
     let bytes;try{bytes=await bodyOf(req,maxMcpBody(env))}catch(e){if(e.code==="BODY_TOO_LARGE")return respond(413,JSON.stringify({jsonrpc:"2.0",id:null,error:{code:-32600,message:"Request body exceeds transport limit"}}),{'Content-Type':'application/json'});throw e}
     const request=new Request('http://localhost/mcp',{method:'POST',signal:client.signal,headers:mcpHeaders,body:bytes});
     const result=await monitoredMcp(request,env,fetcher,undefined,safeClientFamily(req.headers['x-solar-client-family'])!=='other'?safeClientFamily(req.headers['x-solar-client-family']):clientFamily(req.headers['user-agent']),p=>void p.catch(()=>{}));
     return respond(result.status,Buffer.from(await result.arrayBuffer()),{'Content-Type':result.headers.get('content-type')||'application/json'});
   }
   if((path==='/api/routes'||path==='/api/settings'||path==='/api/budgets'||path==='/api/siri-settings'||path==='/api/dialogue-settings'||path==='/api/app-release'||path==='/api/sf-balance'||path==='/api/official-quotas'||path==='/api/failure-reset')&&method==='POST'){
     if(!browserAuth)return respond(401,'Unauthorized');
     let origin;try{origin=new URL(req.headers.origin)}catch{return respond(403,'Forbidden')}
     if(origin.host!==req.headers.host||!['http:','https:'].includes(origin.protocol)||(config.COOKIE_SECURE==='true'&&origin.protocol!=='https:'))return respond(403,'Forbidden');
     if(!String(req.headers['content-type']||'').startsWith('application/json'))return respond(415,'JSON required');
     const payload=JSON.parse((await bodyOf(req,["/api/official-quotas","/api/app-release","/api/siri-settings"].includes(path)?8192:2048)).toString());
     const result=path==="/api/failure-reset"?await resetMonitorFailures(new Request("http://localhost/api/failure-reset",{headers:{"x-solar-verified-owner":"local-owner"}}),env,payload):await (path==="/api/routes"?updateRoutePreference:path==="/api/budgets"?updateRouteBudget:path==="/api/siri-settings"?updateSiriPreference:path==="/api/dialogue-settings"?updateDialoguePreference:path==="/api/app-release"?updateAppRelease:path==="/api/sf-balance"?recordSFBalance:path==="/api/official-quotas"?recordOfficialQuotaSnapshot:updatePanelPreference)(env,payload);
     return respond(result.ok?200:result.reason==='storage_unavailable'?503:400,JSON.stringify(result),{'Content-Type':'application/json'});
   }
   if(path==='/api/hub-link'&&method==='GET'){
     if(!browserAuth||!sameOrigin())return respond(401,'Unauthorized');
     return respond(200,JSON.stringify({configured:!!hubDestination(env)}),{'Content-Type':'application/json'});
   }
   if(path==='/hub'&&method==='GET'){
     if(!browserAuth)return respond(401,'Unauthorized');
     const destination=hubDestination(env);return destination?respond(303,'',{Location:destination}):respond(404,'Not configured');
   }
   if(path==='/api/dialogue-codes'){
     if(!browserAuth)return respond(401,'Unauthorized');
     if(method!=='POST')return respond(405,'Method not allowed',{Allow:'POST'});
     let origin;try{origin=new URL(req.headers.origin)}catch{return respond(403,'Forbidden')}
     if(origin.origin!==req.headers.origin||origin.host!==req.headers.host||!sameOrigin()||req.headers['sec-fetch-site']==='cross-site')return respond(403,'Forbidden');
     if(String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase()!=='application/json')return respond(415,'JSON required');
     try{
       const payload=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await bodyOf(req,2048)));
       const result=await manageDialogueCodes(env,payload,origin.origin);
       return respond(result.status,JSON.stringify(result.body),{'Content-Type':'application/json'});
     }catch(e){return respond(e?.status===413?413:400,'Invalid request')}
   }
   if(path==='/api/app-release'&&method==='GET'){
     if(!browserAuth||!sameOrigin())return respond(401,'Unauthorized');
     return respond(200,JSON.stringify({app_release_configured:!!appReleaseRepository(env),app_update:await readAppUpdate(env)}),{'Content-Type':'application/json'});
   }
   if(path==='/api/monitor'||path==='/api/quotas'){
     if(!browserAuth&&!bearerAuth)return respond(401,'Unauthorized');
     if(method!=='GET')return respond(405,'GET required');
     const result=await (path==='/api/quotas'?quotaSnapshot:monitorSnapshot)(new Request('http://localhost'+path+url.search,{headers:{'x-solar-verified-owner':'local-owner'}}),env,fetcher);
     return respond(result.status,Buffer.from(await result.arrayBuffer()),{'Content-Type':'application/json'});
   }
   if(method!=='GET')return respond(405,'GET required');
   if(path==='/'||path==='/monitor'||path==='/setup'){
     if(!browserAuth)return respond(200,localLogin(),{'Content-Type':'text/html; charset=utf-8'});
     return respond(200,path==='/setup'?(env.SOLAR_PAID_ONLY==='true'?paidSetup(!!hubDestination(env)):setup(!!hubDestination(env))):await readFile(localFile('dist/index.html')),{'Content-Type':'text/html; charset=utf-8',...(path==='/setup'?{}:{'Content-Security-Policy':dashboardPolicy(headers['Content-Security-Policy'])})});
   }
   if(fingerprintedAsset(path)&&browserAuth){try{return respond(200,await readFile(localFile('dist'+path)),{'Content-Type':assetContentType(path),'Cache-Control':immutableAssetCache})}catch{return respond(404,'Not found')}}
   if(Object.hasOwn(assets,path)&&browserAuth){const [file,type]=assets[path];return respond(200,await readFile(localFile(file)),{'Content-Type':type})}
   return respond(404,'Not found');
 }catch{return respond(400,'Invalid request or service unavailable')}
 });
 server.on('close',()=>{clearInterval(cleanupTimer);if(asyncEnabled(env))void env.SOLAR_ASYNC_SCHEDULER.close().catch(()=>{}).finally(()=>owned?.close());else owned?.close()});
 return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const server=makeServer(); const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||8787);
 server.listen(port,host,()=>console.log('Solar MCP listening at http://'+host+':'+port));
}

import assert from 'node:assert/strict';
import {Miniflare} from 'miniflare-test';
import {readFile} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
const origin='https://solar.example',owner='test-only-'+randomBytes(32).toString('hex');
let mockCalls=0,mockStatus=429;
const mf=new Miniflare({outboundService:async req=>{mockCalls++;const url=new URL(req.url);assert.equal(url.hostname,'generativelanguage.googleapis.com');assert.equal(req.method,'POST');return mockStatus===200?Response.json({candidates:[{content:{parts:[{text:'synthetic mock reply'}]}}]}):new Response('synthetic upstream response',{status:mockStatus})},modules:true,scriptPath:'.worker-build/index.js',compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],kvNamespaces:['OAUTH_KV'],d1Databases:['DB'],bindings:{MCP_ACCESS_TOKEN:owner,MCP_SETTINGS_ENCRYPTION_KEY:randomBytes(32).toString('hex')},serviceBindings:{ASSETS:async req=>{const path=new URL(req.url).pathname;return new Response(await readFile('dist'+(path==='/'?'/index.html':path)),{headers:{'Content-Type':path.endsWith('.html')?'text/html':'text/plain'}})}}});
const r=(path,opts={})=>mf.dispatchFetch(origin+path,{redirect:'manual',...opts});
const post=(path,data,headers={})=>r(path,{method:'POST',body:new URLSearchParams(data),headers});
const json=(path,data,headers={})=>r(path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
try{
 const db=await mf.getD1Database('DB');const sql=(await readFile('drizzle/0000_mcp_invocation_monitor.sql','utf8')).replaceAll('--> statement-breakpoint','');for(const stmt of sql.split(';'))if(stmt.trim())await db.prepare(stmt).run();await db.prepare(await readFile('drizzle/0001_solar_provider_settings.sql','utf8')).run();await db.prepare(await readFile('drizzle/0002_route_health.sql','utf8')).run();
 assert.equal((await r('/health')).status,200);
 assert.equal((await r('/monitor')).headers.get('referrer-policy'),'same-origin');
 const blocked=await json('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},{'x-solar-verified-owner':'solar-owner'});
 assert.equal(blocked.status,401);assert.ok(blocked.headers.get('www-authenticate'));
 assert.equal((await r('/api/monitor',{headers:{'x-solar-verified-owner':'solar-owner'}})).status,401);
 assert.equal((await r('/api/quotas',{headers:{'x-solar-verified-owner':'solar-owner'}})).status,401);
 assert.equal((await post('/login',{token:'wrong'})).status,401);
 assert.equal((await post('/login',{token:owner},{Origin:'https://bad.example'})).status,405);
 const login=await post('/login',{token:owner},{Origin:origin});assert.equal(login.status,303);
 assert.match(login.headers.get('set-cookie'),/Max-Age=86400/);
 const remembered=await post('/login',{token:owner,remember:'yes'},{Origin:origin});assert.equal(remembered.status,303);assert.match(remembered.headers.get('set-cookie'),/Max-Age=2592000/);
 const sess=remembered.headers.get('set-cookie').split(';')[0];assert.ok(!sess.includes(owner));assert.equal((await r('/monitor',{headers:{cookie:sess}})).status,200);
 const snap=await(await r('/api/monitor',{headers:{cookie:sess}})).json();assert.equal(snap.models.length,36);
 const quotas=await(await r('/api/quotas',{headers:{cookie:sess}})).json();assert.equal(quotas.providers.length,8);assert.equal(quotas.providers.find(p=>p.id==='amd').state,'unconfigured');assert.equal((await r('/api/quotas',{headers:{cookie:sess,Origin:'https://bad.example'}})).status,401);
 assert.equal((await json('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},{cookie:sess})).status,401);
 const meta=await(await r('/.well-known/oauth-authorization-server')).json();assert.equal(meta.issuer,origin);assert.ok(meta.registration_endpoint);
 const reg=await json('/oauth/register',{client_name:'Local test',redirect_uris:['https://client.example/callback'],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']});assert.ok([200,201].includes(reg.status),await reg.clone().text());const client=await reg.json();
 const verifier=randomBytes(32).toString('base64url'),challenge=createHash('sha256').update(verifier).digest('base64url');
 const q=new URLSearchParams({response_type:'code',client_id:client.client_id,redirect_uri:'https://client.example/callback',code_challenge:challenge,code_challenge_method:'S256',scope:'mcp:invoke offline_access',state:'test-state',resource:origin+'/mcp'});
 const page=await r('/authorize?'+q);assert.equal(page.status,200,await page.clone().text());
 const body=await page.text(),handle=body.match(/name="handle" value="([^"]+)"/)?.[1];assert.ok(handle);
 const cookie=page.headers.get('set-cookie').split(';')[0];assert.ok(cookie);
 const forgery=await post('/authorize',{handle,token:owner,decision:'approve'});assert.notEqual(forgery.status,302);
 const approved=await post('/authorize',{handle,token:owner,decision:'approve'},{cookie});assert.equal(approved.status,200,await approved.clone().text());assert.equal(approved.headers.get('referrer-policy'),'no-referrer');const link=(await approved.text()).match(/href="([^"]+)"/)[1].replace(/&#(\d+);/g,(_,x)=>String.fromCharCode(Number(x)));const red=new URL(link);assert.equal(red.hostname,'client.example');const code=red.searchParams.get('code');assert.ok(code);
 const exchange=await post('/oauth/token',{grant_type:'authorization_code',client_id:client.client_id,code,code_verifier:verifier,redirect_uri:'https://client.example/callback',resource:origin+'/mcp'});assert.equal(exchange.status,200,await exchange.clone().text());
 const tok=await exchange.json();assert.equal((await r('/api/quotas',{headers:{Authorization:'Bearer '+tok.access_token}})).status,401);const result=await json('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},{Authorization:'Bearer '+tok.access_token});assert.equal(result.status,200,await result.clone().text());assert.equal((await result.json()).result.tools.length,3);
 const blockedOrigin=await json('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},{Authorization:'Bearer '+tok.access_token,Origin:'https://bad.example'});assert.equal(blockedOrigin.status,403);
 const called=await json('/mcp',{jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'ask_model',arguments:{model:'gemini',prompt:'Synthetic, no external request'}}},{Authorization:'Bearer '+tok.access_token});assert.ok((await called.json()).result.isError);
 const data=await(await r('/api/monitor',{headers:{cookie:sess}})).json();assert.equal(data.stats.blocked,1);assert.equal(data.stats.calls,0);
 // Dashboard credentials stay write-only. Owner password and exact same-origin
 // are required even when the browser has a valid monitor session.
 const settings=await r('/setup',{headers:{cookie:sess}});assert.equal(settings.status,200);const setupText=await settings.text();assert.match(setupText,/API 密钥管理/);assert.match(setupText,/Google AI Studio/);assert.match(setupText,/Cloudflare Workers AI/);assert.match(setupText,/AMD Radeon Cloud/);assert.match(setupText,/NVIDIA NIM 官方直连/);assert.ok(!setupText.includes(owner));
 const creds={provider:'gemini',action:'save',key:'synthetic-test-key-never-real',confirmed:'yes',token:owner};
 assert.equal((await post('/setup/save',creds,{Origin:origin})).status,401);
 assert.equal((await post('/setup/save',creds,{cookie:sess,Origin:'https://bad.example'})).status,403);
 assert.equal((await post('/setup/save',creds,{cookie:sess})).status,403);
 assert.match((await post('/setup/save',{...creds,token:'wrong'},{cookie:sess,Origin:origin})).headers.get('location'),/reauth/);
 assert.match((await post('/setup/save',{...creds,confirmed:''},{cookie:sess,Origin:origin})).headers.get('location'),/confirm_free/);
 assert.match((await post('/setup/save',{...creds,provider:'__proto__'},{cookie:sess,Origin:origin})).headers.get('location'),/invalid_action/);
 assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM solar_provider_settings').first()).n,0);
 const save=await post('/setup/save',creds,{cookie:sess,Origin:origin});assert.match(save.headers.get('location'),/saved/);
 const stored=await db.prepare('SELECT iv,ciphertext FROM solar_provider_settings WHERE provider=?').bind('gemini').first();assert.ok(stored.iv.length>12&&stored.ciphertext.length>30);assert.ok(!JSON.stringify(stored).includes(creds.key));assert.ok(!JSON.stringify(stored).includes(owner));
 const modelStatus=async()=>JSON.parse((await(await json('/mcp',{jsonrpc:'2.0',id:7,method:'tools/call',params:{name:'models_status',arguments:{include_disabled:true}}},{Authorization:'Bearer '+tok.access_token})).json()).result.content[0].text);
 assert.equal((await modelStatus()).gemini.ready,true);
 // Real D1 cooldown row blocks a configured mock key before any upstream call.
 const mockAsk=()=>json('/mcp',{jsonrpc:'2.0',id:10,method:'tools/call',params:{name:'ask_model',arguments:{model:'gemini',prompt:'Synthetic mock request'}}},{Authorization:'Bearer '+tok.access_token});
 const first429=await mockAsk();const firstValue=await first429.json();assert.equal(firstValue.result.isError,true);assert.equal(mockCalls,1,JSON.stringify(firstValue));
 const health=await modelStatus();assert.equal(health.gemini.state,'cooldown');assert.equal(health.gemini.health.last_error_code,429);assert.equal(health.gemini.health.consecutive_failures,1);
 const cooled=await json('/mcp',{jsonrpc:'2.0',id:9,method:'tools/call',params:{name:'ask_model',arguments:{model:'gemini',prompt:'Synthetic blocked by cooldown'}}},{Authorization:'Bearer '+tok.access_token});
 assert.match((await cooled.json()).result.content[0].text,/route_cooldown/);
 const coolingMonitor=await(await r('/api/monitor',{headers:{cookie:sess}})).json();assert.equal(coolingMonitor.models.find(m=>m.tool==='gemini').state,'cooldown');assert.equal(coolingMonitor.stats.calls,1);assert.equal(mockCalls,1);
 await db.prepare('UPDATE route_health SET cooldown_until=? WHERE route_id=?').bind(Date.now()-1,'gemini').run();
 mockStatus=200;const recoveredCall=await mockAsk();assert.equal((await recoveredCall.json()).result.isError,undefined);assert.equal(mockCalls,2);
 assert.equal((await modelStatus()).gemini.health.consecutive_failures,0);assert.equal((await modelStatus()).gemini.health.last_status,'ok');
 const amdCreds={...creds,provider:'amd',key:'rc-synthetic-test-key-never-real'};
 assert.equal((await modelStatus()).deepseek.ready,false);
 assert.match((await post('/setup/save',amdCreds,{cookie:sess,Origin:origin})).headers.get('location'),/saved/);
 assert.equal((await modelStatus()).deepseek.state,'disabled_by_tier');assert.equal((await modelStatus()).deepseek.configured,true);
 const amdStatus=await(await r('/api/monitor',{headers:{cookie:sess}})).json();
 assert.equal(amdStatus.models.find(m=>m.tool==='deepseek').provider,'AMD Radeon Cloud');
 assert.ok(!(await(await r('/setup',{headers:{cookie:sess}})).text()).includes(amdCreds.key));
 assert.match((await post('/setup/save',{provider:'amd',action:'disable',token:owner},{cookie:sess,Origin:origin})).headers.get('location'),/saved/);
 assert.equal((await modelStatus()).deepseek.ready,false);

 const rendered=await(await r('/setup',{headers:{cookie:sess}})).text();assert.ok(!rendered.includes(creds.key));assert.ok(!rendered.includes(stored.ciphertext));assert.match(rendered,/网页加密配置/);
 const after=await(await r('/api/monitor',{headers:{cookie:sess}})).json();assert.equal(after.models.find(x=>x.tool==='gemini').configured,true);
 // An OAuth bearer cannot edit settings even with the correct password.
 assert.equal((await post('/setup/save',creds,{Authorization:'Bearer '+tok.access_token,Origin:origin})).status,401);
 const deny=await post('/setup/save',{provider:'gemini',action:'disable',token:owner},{cookie:sess,Origin:origin});assert.match(deny.headers.get('location'),/saved/);assert.equal((await modelStatus()).gemini.ready,false);
 const stillBlocked=await json('/mcp',{jsonrpc:'2.0',id:8,method:'tools/call',params:{name:'ask_model',arguments:{model:'gemini',prompt:'Synthetic, blocked before external request'}}},{Authorization:'Bearer '+tok.access_token});assert.ok((await stillBlocked.json()).result.isError);
 const noRestore=await post('/setup/save',{provider:'gemini',action:'restore',token:owner},{cookie:sess,Origin:origin});assert.match(noRestore.headers.get('location'),/confirm_restore/);
 const restore=await post('/setup/save',{provider:'gemini',action:'restore',restore:'yes',token:owner},{cookie:sess,Origin:origin});assert.match(restore.headers.get('location'),/saved/);assert.equal((await modelStatus()).gemini.configured,false);
 // Ciphertext corruption is fail closed across the providers.
 await post('/setup/save',creds,{cookie:sess,Origin:origin});
 await db.prepare('UPDATE solar_provider_settings SET ciphertext=? WHERE provider=?').bind('tampered','gemini').run();assert.equal((await modelStatus()).gemini.ready,false);
 const degraded=await(await r('/setup',{headers:{cookie:sess}})).text();assert.match(degraded,/加密存储异常/);
 await db.prepare('DELETE FROM solar_provider_settings').run();

 console.log('Worker integration passed: owner login, D1, OAuth DCR/PKCE, CSRF, authenticated MCP, unauthorized denial, monitor, provider settings encryption/auth/toggles/restore/corruption, no external model calls.');
}finally{await mf.dispose()}

import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile,readdir} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
const origin='https://solar.example',owner='test-only-'+randomBytes(32).toString('hex');
const siriToken=randomBytes(32).toString('hex'),dialogueToken=randomBytes(32).toString('hex');
const asyncTest=process.env.SOLAR_TEST_ASYNC==='true';
let mockCalls=0,mockStatus=429,orcaStatus=200,tackleTextCalls=0,tackleLength=false;
const mf=new Miniflare(convertV4MiniflareOptions({outboundService:async req=>{mockCalls++;const url=new URL(req.url);if(url.hostname==='api.tacklekey.com'){
 if(req.method==='GET')return Response.json({});
 tackleTextCalls++;const b=await req.json(),model='anthropic/claude-sonnet-5.6';assert.equal(b.model,model);
 if(b.max_tokens===128){assert.equal(b.stream,false);return Response.json({model,choices:[{message:{content:'OK'}}]})}
 assert.equal(b.stream,true);assert.equal(b.max_tokens,16384);assert.equal(b.stream_options.include_usage,true);
 return new Response([{model,choices:[{index:0,delta:{reasoning_content:'synthetic hidden reasoning'}}]},{model,choices:[{index:0,delta:tackleLength?{}:{content:'synthetic complete streamed answer'},finish_reason:tackleLength?'length':'stop'}]},{model,choices:[],usage:tackleLength?{prompt_tokens:423,completion_tokens:16384,total_tokens:16807}:{prompt_tokens:21,completion_tokens:7,total_tokens:28}}].map(x=>'data: '+JSON.stringify(x)+'\n\n').join('')+'data: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});
 }if(url.hostname==='api.orcarouter.ai'){
 const model='deepseek/deepseek-v4.1-flash-1214-free';
 if(url.pathname==='/v1/models'){assert.equal(req.method,'GET');assert.equal(req.headers.get('Authorization'),null);return Response.json({data:[{id:model,pricing:{request:'0.000000'}}]})}
 assert.equal(req.method,'POST');assert.equal(url.pathname,'/v1/chat/completions');assert.equal(req.headers.get('Authorization'),'Bearer synthetic-orca-key-not-real');assert.equal(req.headers.get('X-OrcaRouter-Include-Cost'),'true');assert.equal((await req.json()).model,model);
 return orcaStatus===200?Response.json({model,choices:[{message:{content:'synthetic Orca reply'}}],usage:{prompt_tokens:3,completion_tokens:2,cost_usd:0}}):new Response('synthetic private reason',{status:orcaStatus});
 }if(url.hostname==='integrate.api.nvidia.com'){
 const model='thinkingmachines/inkling-2-small',body=await req.json();assert.equal(req.method,'POST');assert.equal(url.pathname,'/v1/chat/completions');assert.equal(body.model,model);assert.equal(body.reasoning_effort,'low');assert.equal(body.stream,true);assert.equal(req.headers.get('Authorization'),'Bearer nvapi-synthetic-key-not-real');
 const frames=[{model,choices:[{index:0,delta:{reasoning_content:'private reasoning'}}]},{model,choices:[{index:0,delta:{content:'OK'},finish_reason:'stop'}]},{model,choices:[],usage:{prompt_tokens:3,completion_tokens:2}}];
 return new Response(frames.map(f=>'data: '+JSON.stringify(f)+'\n\n').join('')+'data: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});
 }assert.equal(req.method,'POST');if(url.hostname==='api.cloudflare.com'){const body=await req.json();if(url.pathname.endsWith('/llama-4-scout-17b-16e-instruct')){assert.equal(body.messages[0].content[1].type,'image_url');assert.match(body.messages[0].content[1].image_url.url,/^data:image\/png;base64,/);return Response.json({success:true,result:{response:'synthetic image reply',usage:{prompt_tokens:50,completion_tokens:3}}})}return Response.json({success:true,result:{response:'synthetic Llama reply'}});}if(url.hostname==='api.groq.com'){const body=await req.json();assert.ok(['openai/gpt-oss-20b','qwen/qwen3.8-27b'].includes(body.model));return Response.json({choices:[{message:{content:'synthetic GPT-OSS reply'}}]})}assert.equal(url.hostname,'generativelanguage.googleapis.com');if(url.pathname.endsWith(':countTokens')){const b=await req.json();assert.ok(['image/png','application/pdf'].includes(b.contents[0].parts[1].inlineData.mimeType));return Response.json({totalTokens:20})}return mockStatus===200?Response.json({candidates:[{content:{parts:[{text:'synthetic mock reply'}]}}]}):mockStatus===400?Response.json({error:{status:'FAILED_PRECONDITION',message:'User location is not supported for the API use.',details:[{secret:'synthetic-upstream-private'}]}},{status:400}):new Response('synthetic upstream response',{status:mockStatus})},modules:true,scriptPath:'.worker-build/index.js',compatibilityDate:'2026-12-24',compatibilityFlags:['nodejs_compat','global_fetch_strictly_public'],kvNamespaces:['OAUTH_KV'],d1Databases:['DB'],...(asyncTest?{workflows:{SOLAR_MODEL_JOBS:{name:'solar-model-jobs-fixture',className:'SolarModelJob'}}}:{}),bindings:{...(asyncTest?{SOLAR_ASYNC_JOBS:'true',SOLAR_ASYNC_ENCRYPTION_KEY:'b'.repeat(64)}:{}),MCP_ACCESS_TOKEN:owner,SIRI_ACCESS_TOKEN:siriToken,TACKLEKEY_CLAUDE_SONNET_56_MAX_TOKENS:'16384',SOLAR_DIALOGUE_TOKEN:dialogueToken,SOLAR_APP_RELEASE_REPOSITORY:'example-owner/solar-dialogue-demo',SIRI_CROSS_CHECK_TARGETS:"cf_llama_33,gpt_oss_20b",MCP_SETTINGS_ENCRYPTION_KEY:randomBytes(32).toString('hex')},serviceBindings:{ASSETS:async req=>{const path=new URL(req.url).pathname;return new Response(await readFile('dist'+(path==='/'?'/index.html':path)),{headers:{'Content-Type':path.endsWith('.html')?'text/html':'text/plain'}})}}}));
const r=(path,opts={})=>mf.dispatchFetch(origin+path,{redirect:'manual',...opts});
const post=(path,data,headers={})=>r(path,{method:'POST',body:new URLSearchParams(data),headers});
const json=(path,data,headers={})=>r(path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
try{
 assert.equal((await r('/health')).status,200);
 const tokens=await r('/design-tokens.css');assert.equal(tokens.status,200);assert.match(tokens.headers.get('content-type'),/text\/css/);assert.match(await tokens.text(),/--page-title/);
 const readyHeaders={Authorization:'Bearer '+owner};
 assert.equal((await r('/ready')).status,401);
 assert.equal((await r('/ready',{headers:readyHeaders})).status,503); // no D1 migrations yet
 const db=await mf.getD1Database('DB');const sql=(await readFile('drizzle/0000_mcp_invocation_monitor.sql','utf8')).replaceAll('--> statement-breakpoint','');for(const stmt of sql.split(';'))if(stmt.trim())await db.prepare(stmt).run();await db.prepare(await readFile('drizzle/0001_solar_provider_settings.sql','utf8')).run();await db.prepare(await readFile('drizzle/0002_route_health.sql','utf8')).run();for(const migration of ['drizzle/0003_route_preferences.sql','drizzle/0004_daily_route_budgets.sql','drizzle/0005_client_display.sql','drizzle/0006_monitor_indexes.sql','drizzle/0007_siri_preferences.sql','drizzle/0008_official_quota_snapshots.sql','drizzle/0009_monitor_failure_reset.sql'])for(const stmt of (await readFile(migration,'utf8')).split(';'))if(stmt.trim())await db.prepare(stmt).run();
 // Retire existing mini-program pairing codes and sessions without touching other tables.
 for(const stmt of (await readFile('drizzle/0010_miniapp_read_sessions.sql','utf8')).split(';'))if(stmt.trim())await db.prepare(stmt).run();
 await db.prepare("INSERT INTO miniapp_read_sessions VALUES ('retired-pair','pair',1,9999999999999),('retired-session','session',1,9999999999999)").run();
 await db.prepare(await readFile('drizzle/0011_remove_miniapp_read_sessions.sql','utf8')).run();
 await db.prepare((await readFile('drizzle/0012_official_balance_sync.sql','utf8')).replace(/^--[^\n]*\n/, '')).run();
 // Upgrade from the old family constraint while preserving prior client rows.
 await db.prepare("INSERT INTO mcp_client_display(scope,event_id,family,updated_at) VALUES('migration-test','old-client','solar',?)").bind(Date.now()).run();
 for(const stmt of (await readFile('drizzle/0013_dialogue_client_display.sql','utf8')).replace(/^--[^\n]*\n/,'').split(';'))if(stmt.trim())await db.prepare(stmt).run();
 assert.equal((await db.prepare("SELECT family FROM mcp_client_display WHERE scope='migration-test'").first()).family,'solar');
 await db.prepare("DELETE FROM mcp_client_display WHERE scope='migration-test'").run();
 await db.prepare((await readFile('drizzle/0014_dialogue_preferences.sql','utf8')).replace(/^--[^\n]*\n/,'')).run();
 await db.prepare((await readFile('drizzle/0015_app_release_manifest.sql','utf8')).replace(/^--[^\n]*\n/,'')).run();
 await db.prepare(await readFile('drizzle/0018_dialogue_connection_codes.sql','utf8')).run();
 assert.equal((await r('/ready',{headers:readyHeaders})).status,503);
 await db.prepare(await readFile('drizzle/0019_dialogue_code_version.sql','utf8')).run();
 assert.equal(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='miniapp_read_sessions'").first(),null);
 assert.equal((await r('/health')).status,200);
 assert.equal(await(await r('/ready',{headers:readyHeaders})).text(),'READY');assert.equal(mockCalls,0);
 assert.equal((await r('/monitor')).headers.get('referrer-policy'),'same-origin');
 const blocked=await json('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},{'x-solar-verified-owner':'solar-owner'});
 assert.equal(blocked.status,401);assert.ok(blocked.headers.get('www-authenticate'));
 assert.equal((await r('/api/monitor',{headers:{'x-solar-verified-owner':'solar-owner'}})).status,401);
 assert.equal((await r('/api/quotas',{headers:{'x-solar-verified-owner':'solar-owner'}})).status,401);
 const loginForm=await r('/monitor');assert.equal(loginForm.status,200);assert.match(loginForm.headers.get('cache-control'),/no-store/);const loginHtml=await loginForm.text();assert.match(loginHtml,/name="username" type="text" autocomplete="username"/);assert.match(loginHtml,/name="token" type="password" autocomplete="current-password"/);assert.ok(!loginHtml.includes(owner));
 const wrongForm=await post('/login',{username:'SolarOS',token:'wrong-secret-that-must-not-be-echoed',next:'/setup',remember:'yes'},{Origin:origin});assert.equal(wrongForm.status,401);const wrongHtml=await wrongForm.text();assert.match(wrongHtml,/name="next" value="\/setup"/);assert.ok(!wrongHtml.includes('wrong-secret-that-must-not-be-echoed'));
 assert.equal((await post('/login',{token:'wrong'})).status,401);
 assert.equal((await post('/login',{token:owner},{Origin:'https://bad.example'})).status,405);
 const login=await post('/login',{token:owner},{Origin:origin});assert.equal(login.status,303);
 assert.match(login.headers.get('set-cookie'),/Max-Age=86400/);
 const remembered=await post('/login',{username:'SolarOS',token:owner,remember:'yes'},{Origin:origin});assert.equal(remembered.status,303);assert.match(remembered.headers.get('set-cookie'),/Max-Age=2592000/);
 const sess=remembered.headers.get('set-cookie').split(';')[0];assert.ok(!sess.includes(owner));assert.equal((await r('/monitor',{headers:{cookie:sess}})).status,200);
 const oldMiniHeaders={Authorization:'Bearer solar-view-'+randomBytes(32).toString('hex')};
 for(const path of ['/miniapp/link','/api/miniapp/overview','/api/miniapp/history','/api/miniapp/quotas']){
   assert.equal((await r(path,{headers:{cookie:sess,...oldMiniHeaders}})).status,404);
 }
 for(const path of ['/api/miniapp/pair','/api/miniapp/logout','/miniapp/link']){
   assert.equal((await json(path,{code:'a'.repeat(48)},{cookie:sess,Origin:origin,...oldMiniHeaders})).status,405);
 }
 assert.equal((await r('/api/quotas',{headers:oldMiniHeaders})).status,401);
 assert.equal((await r('/api/monitor',{headers:oldMiniHeaders})).status,401);
 assert.equal((await json('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},oldMiniHeaders)).status,401);
 assert.equal(mockCalls,0);
 const monitorResponse=await r('/monitor',{headers:{cookie:sess}});assert.match(monitorResponse.headers.get('cache-control'),/no-store/);
 const monitorHtml=await monitorResponse.text();const inlineBootstrap=monitorHtml.match(/<script>(.*?)<\/script>/)[1];assert.ok(monitorResponse.headers.get("Content-Security-Policy").includes("sha256-"+createHash("sha256").update(inlineBootstrap).digest("base64")));const versioned=[...monitorHtml.matchAll(/\/(app\.[a-f0-9]{16}\.(?:js|css))/g)].map(m=>'/'+m[1]);assert.equal(versioned.length,2);
 for(const asset of versioned){const protectedAsset=await r(asset);assert.equal(protectedAsset.status,404);const a=await r(asset,{headers:{cookie:sess}});assert.equal(a.status,200);assert.match(a.headers.get('cache-control'),/private.*immutable/);assert.ok((await a.text()).length>100)}
 const brand=(await readFile('dist/app.js','utf8')).match(/\/brand\.siliconflow\.[a-f0-9]{16}\.svg/)[0];assert.equal((await r(brand)).status,404);const brandAsset=await r(brand,{headers:{cookie:sess}});assert.equal(brandAsset.status,200);assert.match(brandAsset.headers.get('content-type'),/image\/svg\+xml/);assert.match(brandAsset.headers.get('cache-control'),/private.*immutable/);
 const fallback=(await readFile('dist/app.js','utf8')).match(/\/brand-fallback\.[a-f0-9]{16}\.json/)[0];assert.equal((await r(fallback)).status,404);const pack=await r(fallback,{headers:{cookie:sess}});assert.equal(pack.status,200);assert.match(pack.headers.get('content-type'),/application\/json/);assert.match((await pack.json()).qwen,/^data:image\/svg\+xml;base64,/);
 const beforeQuick=mockCalls;assert.equal((await r('/api/quotas?view=quick')).status,401);assert.equal((await (await r('/api/quotas?view=quick',{headers:{cookie:sess}})).json()).view,'quick');assert.equal(mockCalls,beforeQuick);
 const plain=await r('/app.js',{headers:{cookie:sess}});assert.match(plain.headers.get('cache-control'),/no-store/);
 const snap=await(await r('/api/monitor',{headers:{cookie:sess}})).json();assert.equal(snap.models.length,53);
 assert.equal(snap.failureStats.count,0);assert.equal((await json('/api/failure-reset',{confirm:true})).status,401);
 assert.equal((await json('/api/failure-reset',{confirm:true},{cookie:sess,Origin:'https://bad.example'})).status,403);
 assert.equal((await json('/api/failure-reset',{confirm:true},{cookie:sess,Origin:origin})).status,200);
 const liveView=await(await r('/api/monitor?view=live',{headers:{cookie:sess}})).json();assert.equal(liveView.view,'live');assert.ok(Array.isArray(liveView.activeEvents)&&Array.isArray(liveView.events));assert.equal(liveView.recentCompleted,null);assert.equal(Object.hasOwn(liveView,'models'),false);assert.equal(Object.hasOwn(liveView,'stats'),false);assert.equal((await r('/api/monitor?view=live')).status,401);assert.equal(mockCalls,0);
 const quotas=await(await r('/api/quotas',{headers:{cookie:sess}})).json();assert.equal(quotas.providers.length,11);assert.equal(quotas.providers.find(p=>p.id==='amd').state,'unconfigured');assert.equal((await r('/api/quotas',{headers:{cookie:sess,Origin:'https://bad.example'}})).status,401);
 assert.equal((await json('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},{cookie:sess})).status,401);
 const meta=await(await r('/.well-known/oauth-authorization-server')).json();assert.equal(meta.issuer,origin);assert.ok(meta.registration_endpoint);
 const reg=await json('/oauth/register',{client_name:'Gemini CLI',redirect_uris:['https://client.example/callback'],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']});assert.ok([200,201].includes(reg.status),await reg.clone().text());const client=await reg.json();
 const verifier=randomBytes(32).toString('base64url'),challenge=createHash('sha256').update(verifier).digest('base64url');
 const q=new URLSearchParams({response_type:'code',client_id:client.client_id,redirect_uri:'https://client.example/callback',code_challenge:challenge,code_challenge_method:'S256',scope:'mcp:invoke offline_access',state:'test-state',resource:origin+'/mcp'});
 const page=await r('/authorize?'+q);assert.equal(page.status,200,await page.clone().text());assert.match(await page.clone().text(),/免费额度与预付费余额可能被消耗/);
 const body=await page.text(),handle=body.match(/name="handle" value="([^"]+)"/)?.[1];assert.ok(handle);
 const cookie=page.headers.get('set-cookie').split(';')[0];assert.ok(cookie);
 const forgery=await post('/authorize',{handle,token:owner,decision:'approve'});assert.notEqual(forgery.status,302);
 const approved=await post('/authorize',{handle,token:owner,decision:'approve'},{cookie});assert.equal(approved.status,200,await approved.clone().text());assert.equal(approved.headers.get('referrer-policy'),'no-referrer');const link=(await approved.text()).match(/<a rel="noreferrer" href="([^"]+)"/)[1].replace(/&#(\d+);/g,(_,x)=>String.fromCharCode(Number(x)));const red=new URL(link);assert.equal(red.hostname,'client.example');const code=red.searchParams.get('code');assert.ok(code);
 const exchange=await post('/oauth/token',{grant_type:'authorization_code',client_id:client.client_id,code,code_verifier:verifier,redirect_uri:'https://client.example/callback',resource:origin+'/mcp'});assert.equal(exchange.status,200,await exchange.clone().text());
 const tok=await exchange.json();assert.equal((await r('/api/quotas',{headers:{Authorization:'Bearer '+tok.access_token}})).status,401);const result=await json('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},{Authorization:'Bearer '+tok.access_token});assert.equal(result.status,200,await result.clone().text());assert.equal((await result.json()).result.tools.length,asyncTest?9:4);
 const modernHeaders={Authorization:'Bearer '+tok.access_token,'MCP-Protocol-Version':'2026-07-28','Mcp-Method':'tools/list'};
 const modernMeta={'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}};
 const modernList=await(await json('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list',params:{_meta:modernMeta}},modernHeaders)).json();
 assert.equal(modernList.result.resultType,'complete');assert.equal(modernList.result.cacheScope,'private');
 const modernMismatch=await(await json('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list',params:{_meta:modernMeta}},{...modernHeaders,'Mcp-Method':'ping'})).json();assert.equal(modernMismatch.error.code,-32020);
 const noId=await json('/mcp',{jsonrpc:'2.0',method:'tools/call',params:{name:'ask_model',arguments:{model:'gemini',prompt:'Synthetic notification'}}},{Authorization:'Bearer '+tok.access_token});
 assert.equal(noId.status,202);assert.equal(await noId.text(),'');assert.equal(mockCalls,0);
 const blockedOrigin=await json('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},{Authorization:'Bearer '+tok.access_token,Origin:'https://bad.example'});assert.equal(blockedOrigin.status,403);
 const called=await json('/mcp',{jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'ask_model',arguments:{model:'gemini',prompt:'Synthetic, no external request'}}},{Authorization:'Bearer '+tok.access_token});assert.ok((await called.json()).result.isError);
 const data=await(await r('/api/monitor',{headers:{cookie:sess}})).json();assert.equal(data.stats.blocked,1);assert.equal(data.stats.calls,0);assert.equal(data.lastClient,'gemini');assert.equal(data.events[0].client_family,'gemini');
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
 await db.prepare('UPDATE route_health SET cooldown_until=? WHERE route_id=?').bind(Date.now()-1,'gemini@gemini').run();
 mockStatus=200;const recoveredCall=await mockAsk();assert.equal((await recoveredCall.json()).result.isError,undefined);assert.equal(mockCalls,2);
 assert.equal((await modelStatus()).gemini.health.consecutive_failures,0);assert.equal((await modelStatus()).gemini.health.last_status,'ok');
 const updateRoute=(route_id,enabled,confirm_tier=false,headers={cookie:sess,Origin:origin})=>json('/api/routes',{route_id,enabled,confirm_tier},headers);
 assert.equal((await updateRoute('gemini',false,false,{Origin:origin})).status,401);
 assert.equal((await updateRoute('gemini',false,false,{cookie:sess,Origin:'https://bad.example'})).status,403);
 assert.equal((await updateRoute('gemini',false)).status,200);assert.equal((await modelStatus()).gemini.state,'disabled_by_owner');
 assert.equal((await mockAsk()).status,200);assert.equal(mockCalls,2);
 assert.equal((await updateRoute('gemini',true)).status,200);assert.equal((await modelStatus()).gemini.ready,true);
 assert.equal((await updateRoute('deepseek',true)).status,400);
 assert.equal((await updateRoute('deepseek',true,true)).status,200);assert.equal((await modelStatus()).gemma_4.state,'disabled_by_tier');
 assert.equal((await modelStatus()).deepseek.enabledByTier,true);
 await db.prepare('DELETE FROM route_preferences WHERE route_id=?').bind('deepseek').run();
 assert.equal((await json('/api/settings',{legacy_tools:true},{cookie:sess,Origin:'https://bad.example'})).status,403);
 assert.equal((await json('/api/settings',{legacy_tools:true},{cookie:sess,Origin:origin})).status,200);
 assert.equal((await(await json('/mcp',{jsonrpc:'2.0',id:11,method:'tools/list'},{Authorization:'Bearer '+tok.access_token})).json()).result.tools.length,asyncTest?15:10);
 assert.equal((await json('/api/settings',{legacy_tools:false},{cookie:sess,Origin:origin})).status,200);
 const budget=(max_calls,max_tokens,headers={cookie:sess,Origin:origin})=>json('/api/budgets',{route_id:'gemini',max_calls,max_tokens},headers);
 assert.equal((await budget(2,50000,{Origin:origin})).status,401);
 assert.equal((await budget(2,50000,{cookie:sess,Origin:'https://bad.example'})).status,403);
 assert.equal((await budget(0,50000)).status,400);
 assert.equal((await budget(2,50000)).status,200);assert.equal((await modelStatus()).gemini.state,'budget_exhausted');
 assert.equal((await(await mockAsk()).json()).result.isError,true);assert.equal(mockCalls,2);
 assert.equal((await budget(20,50000)).status,200);assert.equal((await modelStatus()).gemini.ready,true);
 assert.equal((await modelStatus()).gemini.budget.calls,2);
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
 // A single corrupt ciphertext is isolated, while no verifiable managed row fails closed globally.
 await post('/setup/save',creds,{cookie:sess,Origin:origin});
 await post('/setup/save',amdCreds,{cookie:sess,Origin:origin});
 assert.equal((await updateRoute('deepseek',true,true)).status,200);
 await db.prepare('UPDATE solar_provider_settings SET ciphertext=? WHERE provider=?').bind('tampered','gemini').run();
 const partialCorruption=await modelStatus();assert.equal(partialCorruption.gemini.ready,false);assert.equal(partialCorruption.deepseek.ready,true);
 assert.equal((await r('/ready',{headers:readyHeaders})).status,200);
 const isolated=await(await r('/setup',{headers:{cookie:sess}})).text();assert.match(isolated,/已隔离/);
 assert.match((await post('/setup/save',{...creds,key:''},{cookie:sess,Origin:origin})).headers.get('location'),/missing_key/);
 await db.prepare('UPDATE solar_provider_settings SET ciphertext=? WHERE provider=?').bind('tampered','amd').run();
 const wholeCorruption=await modelStatus();assert.equal(wholeCorruption.gemini.ready,false);assert.equal(wholeCorruption.deepseek.ready,false);
 assert.equal((await r('/ready',{headers:readyHeaders})).status,503);
 const degraded=await(await r('/setup',{headers:{cookie:sess}})).text();assert.match(degraded,/加密存储异常/);
 await db.prepare('DELETE FROM solar_provider_settings').run();
 await db.prepare('DELETE FROM route_preferences WHERE route_id=?').bind('deepseek').run();

 // Siri is scoped to the guarded tools, not owner management or OAuth.
 const siriAuth={Authorization:'Bearer '+siriToken};
 const beforeSiri=mockCalls;
 assert.equal((await json('/api/siri',{mode:'status'})).status,401);
 assert.equal((await json('/api/siri',{mode:'status'},{Authorization:'Bearer '+owner})).status,401);
 assert.equal((await json('/api/siri',{mode:'status'},{...siriAuth,Origin:'https://bad.example'})).status,403);
 assert.equal((await json('/api/siri',{mode:'status',tool:'free_models_status'},siriAuth)).status,400);
 assert.equal((await json('/mcp',{jsonrpc:'2.0',id:20,method:'tools/list'},siriAuth)).status,401);
 assert.equal((await r('/api/monitor',{headers:siriAuth})).status,401);
 assert.equal((await json('/api/budgets',{route_id:'gemini',max_calls:999,max_tokens:999999},siriAuth)).status,401);
 const siriStatus=await json('/api/siri',{mode:'status'},siriAuth);
 assert.equal(siriStatus.status,200);const siriState=await siriStatus.json();assert.equal(siriState.ok,true);assert.deepEqual(siriState.cross_check_targets,['cf_llama_33','gpt_oss_20b']);assert.equal(mockCalls,beforeSiri);
 assert.equal((await json('/api/siri',{mode:'ask',prompt:'x'.repeat(2000001)},siriAuth)).status,400);
 const deniedSiri=await json('/api/siri',{mode:'ask',model:'gemini',prompt:'Synthetic blocked request'},siriAuth);
 assert.equal(deniedSiri.status,503);assert.equal(mockCalls,beforeSiri);
 assert.match((await post('/setup/save',creds,{cookie:sess,Origin:origin})).headers.get('location'),/saved/);
 const crossSiri=await json('/api/siri',{mode:'cross_check',prompt:'Synthetic no second provider'},siriAuth);
 assert.equal(crossSiri.status,503);assert.equal(mockCalls,beforeSiri);
 mockStatus=200;
 const askSiri=await json('/api/siri',{mode:'ask',prompt:'Synthetic mock request'},siriAuth);
 assert.equal(askSiri.status,200,await askSiri.clone().text());assert.equal((await askSiri.json()).reply,'synthetic mock reply');assert.equal(mockCalls,beforeSiri+1);
 const budgetAfterSiri=await modelStatus();assert.equal(budgetAfterSiri.gemini.budget.calls,3);
 const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3l8AAAAASUVORK5CYII=';
 const mediaBefore=mockCalls;
 const mediaReq={mode:'media',model:'gemini',prompt:'Synthetic image question',media:{mime_type:'image/png',data:image},consent:true};
 assert.equal((await json('/api/siri',{...mediaReq,consent:false},siriAuth)).status,400);
 assert.equal((await json('/api/siri',{...mediaReq,model:'sf_glm'},siriAuth)).status,400);
 assert.equal(mockCalls,mediaBefore);
 const mediaResult=await json('/api/siri',mediaReq,siriAuth);
 assert.equal(mediaResult.status,200,await mediaResult.clone().text());assert.equal((await mediaResult.json()).reply,'synthetic mock reply');
 assert.equal(mockCalls,mediaBefore+2); // one free countTokens, one inference.
 assert.equal((await modelStatus()).gemini.budget.calls,4);
 const pdfBefore=mockCalls;
 const pdf=Buffer.from('%PDF-1.7\nsynthetic test file').toString('base64');
 const pdfResult=await json('/api/siri',{...mediaReq,prompt:'Synthetic PDF question',media:{mime_type:'application/pdf',data:pdf}},siriAuth);
 assert.equal(pdfResult.status,200,await pdfResult.clone().text());assert.equal((await pdfResult.json()).ok,true);assert.equal(mockCalls,pdfBefore+2);
 const mediaLogs=await(await r('/api/monitor',{headers:{cookie:sess}})).json();
 assert.ok(!JSON.stringify(mediaLogs).includes(image));assert.ok(!JSON.stringify(mediaLogs).includes('Synthetic image question'));assert.ok(!JSON.stringify(mediaLogs).includes(pdf));

 const cfCreds={...creds,provider:'cloudflare',key:'synthetic-cloudflare-token-not-real',account:'0123456789abcdef0123456789abcdef'};
 assert.match((await post('/setup/save',cfCreds,{cookie:sess,Origin:origin})).headers.get('location'),/saved/);
 assert.equal((await modelStatus()).cf_llama_33.ready,true);
 assert.equal((await updateRoute('cf_llama4',true,true)).status,200);
 const cfMediaBefore=mockCalls;
 const cfMedia=await json('/api/siri',{...mediaReq,model:'cf_llama4'},siriAuth);
 assert.equal(cfMedia.status,200,await cfMedia.clone().text());assert.equal((await cfMedia.json()).reply,'synthetic image reply');assert.equal(mockCalls,cfMediaBefore+1);
 assert.equal((await updateRoute('cf_llama4',false)).status,200);

 mockStatus=400;
 const crossBefore=mockCalls;
 const partial=await json('/api/siri',{mode:'cross_check',prompt:'Synthetic diagnostic request',targets:['gemini','cf_llama_33']},siriAuth);
 assert.equal(partial.status,200,await partial.clone().text());
 const diagnostic=await partial.json();
 assert.equal(diagnostic.partial,true);
 assert.match(diagnostic.reply,/HTTP 400 \/ FAILED_PRECONDITION \/ Google 报告请求地区不受支持/);
 assert.match(diagnostic.reply,/synthetic Llama reply/);
 assert.ok(!diagnostic.reply.includes('synthetic-upstream-private'));
 assert.equal(mockCalls,crossBefore+2);
 const groqCreds={...creds,provider:'groq',key:'synthetic-groq-token-not-real'};
 assert.match((await post('/setup/save',groqCreds,{cookie:sess,Origin:origin})).headers.get('location'),/saved/);
 assert.equal((await modelStatus()).gpt_oss_20b.ready,true);
 const pairBefore=mockCalls;
 const actualPair=await json('/api/siri',{mode:'cross_check',prompt:'Synthetic alternate Siri pair'},siriAuth);
 assert.equal(actualPair.status,200,await actualPair.clone().text());
 const pairReply=await actualPair.json();assert.equal(pairReply.partial,false);
 assert.match(pairReply.reply,/synthetic Llama reply/);assert.match(pairReply.reply,/synthetic GPT-OSS reply/);
 assert.equal(mockCalls,pairBefore+2);
 assert.equal((await json('/api/siri',{mode:'cross_check',prompt:'Synthetic invalid pair',targets:['gpt_oss_20b','gpt_oss_20b']},siriAuth)).status,400);
 assert.equal(mockCalls,pairBefore+2);
 assert.equal((await modelStatus()).gemini.ready,true);


 const orcaCreds={...creds,provider:'orcarouter',key:'synthetic-orca-key-not-real'};
 assert.match((await post('/setup/save',orcaCreds,{cookie:sess,Origin:origin})).headers.get('location'),/saved/);
 const beforeOrca=mockCalls;
 const toggledOrca=await updateRoute('orca_deepseek',true,true);
 assert.equal(toggledOrca.status,200,await toggledOrca.clone().text());
 const newStatus=await modelStatus();assert.equal(newStatus.orca_deepseek.ready,true);
 const orcaSiri=await json('/api/siri',{mode:'ask',model:'orca_deepseek',prompt:'Synthetic Orca request'},siriAuth);
 assert.equal(orcaSiri.status,200,await orcaSiri.clone().text());assert.equal((await orcaSiri.json()).reply,'synthetic Orca reply');
 assert.equal(mockCalls,beforeOrca+2);
 const orcaMonitor=await(await r('/api/monitor',{headers:{cookie:sess}})).json();assert.ok(orcaMonitor.events.some(e=>e.model==='deepseek/deepseek-v4.1-flash-1214-free'&&e.state==='success'&&e.dispatched===1));
 const quickBefore=mockCalls;
 const quick=await json('/api/siri',{mode:'voice',prompt:'你好'},siriAuth);
 assert.equal((await quick.json()).reply,'synthetic Llama reply');assert.equal(mockCalls,quickBefore+1);
 const voiceBefore=mockCalls;
 const voice=await json('/api/siri',{mode:'voice',depth:'deep',prompt:'Synthetic voice question'},siriAuth);
 assert.equal(voice.status,200,await voice.clone().text());assert.deepEqual(await voice.json(),{ok:true,reply:'synthetic Llama reply'});
 assert.equal(mockCalls,voiceBefore+5); // four inferences + one public catalog GET
 orcaStatus=429;
 const degradedVoice=await json('/api/siri',{mode:'voice',depth:'deep',prompt:'Synthetic fallback voice question'},siriAuth);
 assert.equal(degradedVoice.status,200,await degradedVoice.clone().text());assert.deepEqual(await degradedVoice.json(),{ok:true,reply:'synthetic Llama reply'});
 const failedLogs=(await(await r('/api/monitor',{headers:{cookie:sess}})).json()).events;
 assert.ok(failedLogs.some(e=>e.model==='deepseek/deepseek-v4.1-flash-1214-free'&&e.error_code==='HTTP_429'));
 const balance={balance:'12.3456…'};
 assert.equal((await json('/api/sf-balance',balance,siriAuth)).status,401);
 assert.equal((await json('/api/sf-balance',balance,{cookie:sess,Origin:'https://bad.example'})).status,403);
 assert.equal((await json('/api/sf-balance',balance,{cookie:sess,Origin:origin})).status,200);
 assert.equal((await(await r('/api/monitor',{headers:{cookie:sess}})).json()).sfBalance.balance,balance.balance);
 const official={provider:'cloudflare',source:'official_console',rows:[{label:'今日已用',value:'123 / 10,000 Neurons'}]};
 assert.equal((await json('/api/official-quotas',official,siriAuth)).status,401);
 assert.equal((await json('/api/official-quotas',official,{cookie:sess,Origin:'https://bad.example'})).status,403);
 assert.equal((await json('/api/official-quotas',official,{cookie:sess,Origin:origin})).status,200);
 const quotaSaved=await(await r('/api/quotas',{headers:{cookie:sess}})).json();
 assert.deepEqual(quotaSaved.providers.find(p=>p.id==='cloudflare').officialSnapshot.rows,official.rows);
 const custom={mode:'custom',primary:'gpt_oss_20b',reviewers:['cf_llama_33']};
 assert.equal((await json('/api/siri-settings',custom,siriAuth)).status,401);
 assert.equal((await json('/api/siri-settings',custom,{cookie:sess,Origin:'https://bad.example'})).status,403);
 assert.equal((await json('/api/siri-settings',custom,{cookie:sess,Origin:origin})).status,200);
 const saved=(await(await r('/api/monitor',{headers:{cookie:sess}})).json()).settings.siri;
 assert.deepEqual(saved,{...custom,quick:{...custom,reviewers:[]},complex:custom,native:{quick:false,complex:false}});
 // Exercise both independently through the actual authenticated Worker route.
 // Restore the legacy fixture for the remaining historical routing tests.
 {
 const originalSiri=(await db.prepare("SELECT config_json FROM siri_preferences WHERE id=1").bind().all()).results[0].config_json;
 const splitCount=mockCalls,quick={section:"quick",mode:"custom",primary:"cf_llama_33",reviewers:[]},complex={section:"complex",mode:"custom",primary:"gpt_oss_20b",reviewers:["cf_llama_33"]};
 assert.equal((await json('/api/siri-settings',quick,{cookie:sess,Origin:origin})).status,200);
 assert.equal((await json('/api/siri-settings',complex,{cookie:sess,Origin:origin})).status,200);
 const split=(await(await r('/api/monitor',{headers:{cookie:sess}})).json()).settings.siri;
 assert.deepEqual(split.quick,{mode:"custom",primary:"cf_llama_33",reviewers:[]});
 assert.deepEqual(split.complex,custom);
 assert.deepEqual(split.native,{quick:true,complex:true});assert.equal(mockCalls,splitCount);
 await db.prepare("UPDATE siri_preferences SET config_json=? WHERE id=1").bind(originalSiri).run();
 }
 const customCount=mockCalls;
 const customReply=await json('/api/siri',{mode:'voice',prompt:'你好'},siriAuth);
 assert.equal((await customReply.json()).reply,'synthetic GPT-OSS reply');
 assert.equal(mockCalls,customCount+1);
 assert.equal((await json('/api/siri-settings',{mode:'auto',primary:null,reviewers:[]},{cookie:sess,Origin:origin})).status,200);
 await db.prepare("UPDATE route_health SET cooldown_until=? WHERE route_id IN ('gpt_oss_20b@groq','qwen_38','cf_llama_33@cloudflare','orca_deepseek@orcarouter')").bind(Date.now()+600000).run();
 const allUnavailable=await json('/api/siri',{mode:'voice',prompt:'Synthetic all unavailable'},siriAuth);
 assert.equal(allUnavailable.status,200);assert.deepEqual(await allUnavailable.json(),{ok:false,reply:'我暂时没能获得可靠答案，请稍后再问我。'});
 const nimCreds={...creds,provider:'nim',key:'nvapi-synthetic-key-not-real'};
 assert.match((await post('/setup/save',nimCreds,{cookie:sess,Origin:origin})).headers.get('location'),/saved/);
 assert.equal((await updateRoute('nim_inkling_small',true,true)).status,200);
 const beforeNim=mockCalls;
 const nimCall=await json('/mcp',{jsonrpc:'2.0',id:23,method:'tools/call',params:{name:'ask_model',arguments:{model:'nim_inkling_small',prompt:'Synthetic worker stream'}}},{Authorization:'Bearer '+tok.access_token});
 const nimResult=await nimCall.json();assert.equal(JSON.parse(nimResult.result.content[0].text).answer,'OK');assert.equal(mockCalls,beforeNim+1);
 const nimStatus=await modelStatus();assert.equal(nimStatus.nim_inkling_small.health.last_status,'ok');assert.equal(nimStatus.nim_inkling_small.budget.tokens,5);
 assert.ok(!JSON.stringify(nimResult).includes('private reasoning'));
 // Owner-only SiliconFlow diagnostic comparison: no live inference or budget changes.
 const sfCreds={...creds,provider:'siliconflow',key:'sk-synthetic-siliconflow-test-not-real',paid:'yes'};
 assert.match((await post('/setup/save',sfCreds,{cookie:sess,Origin:origin})).headers.get('location'),/saved/);
 assert.equal((await updateRoute('sf_glm',true,true)).status,200);
 const sfHeaders={cookie:sess,Origin:origin},beforeSF=mockCalls;
 const sfProbe=(mode,headers=sfHeaders)=>post('/setup/sf-test',{model:'sf_glm',...(mode?{test_mode:mode}:{})},headers);
 const forged=await(await json('/mcp',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'ask_model',arguments:{model:'sf_glm',prompt:'Synthetic unauthorized paid call'}}},{Authorization:'Bearer '+tok.access_token,'x-solar-internal-paid-dispatch':'true'})).json();
 assert.match(forged.result.content[0].text,/paid_authorization_required/);
 assert.equal((await json('/api/siri',{mode:'ask',model:'sf_glm',prompt:'Synthetic unauthorized paid call'},siriAuth)).status,403);
 assert.equal(mockCalls,beforeSF);
 assert.match(await(await r('/setup',{headers:{cookie:sess}})).text(),/128 Token/);
 assert.equal((await sfProbe('normal',{Origin:origin})).status,403);
 assert.equal((await sfProbe('unexpected')).status,400);
 assert.equal((await sfProbe('native')).status,400);
 assert.equal(mockCalls,beforeSF);
 // Preseed only the mock D1 with a fresh 429; both modes must stop locally.
 await db.prepare("INSERT INTO route_health(route_id,consecutive_failures,last_status,last_error_code,cooldown_until,updated_at) VALUES('sf_glm',1,'rate_limited',429,?,?)").bind(Date.now()+600000,Date.now()).run();
 assert.match(await(await sfProbe()).text(),/冷却/);
 assert.match(await(await sfProbe('normal')).text(),/冷却/);
 assert.equal(mockCalls,beforeSF);
 const sfLedger=await db.prepare("SELECT COUNT(*) n FROM solar_sf_cost WHERE route='sf_glm'").first();
 assert.equal(sfLedger.n,0);

 // Dedicated app endpoint with an independent bearer and metadata label.
 // XT pairing codes: authenticated console origin only, zero inference on
 // issuance/list/status, scoped revocation and no legacy/master disclosure.
 const codeOwner={cookie:sess,Origin:origin},codeBefore=mockCalls;
 const issueCode={action:"issue",label:"XT fixture",confirmed:true};
 const codePost=(payload,headers=codeOwner)=>json('/api/dialogue-codes',payload,headers);
 assert.equal((await codePost(issueCode,{Origin:origin})).status,401);
 assert.equal((await codePost(issueCode,{Authorization:'Bearer '+owner,Origin:origin})).status,401);
 assert.equal((await codePost(issueCode,{cookie:sess})).status,403);
 assert.equal((await codePost(issueCode,{cookie:sess,Origin:'https://bad.example'})).status,403);
 assert.equal((await codePost({...issueCode,custom_token:"qjw951215"})).status,400);
 const issuedResponse=await codePost(issueCode);assert.equal(issuedResponse.status,200);assert.match(issuedResponse.headers.get('cache-control'),/no-store/);
 const issuedCode=await issuedResponse.json();assert.match(issuedCode.code,/^XT2\.[A-Za-z0-9_-]+$/);
 const scoped=JSON.parse(Buffer.from(issuedCode.code.slice(4),'base64url').toString('utf8'));assert.equal(scoped.endpoint,origin+'/api/dialogue');assert.match(scoped.token,/^[a-f0-9]{64}$/);assert.notEqual(scoped.token,dialogueToken);
 const codeAuth={Authorization:'Bearer '+scoped.token};
 const codeList=await(await codePost({action:'list'})).json();assert.equal(codeList.codes[0].id,issuedCode.entry.id);assert.ok(!JSON.stringify(codeList).includes(scoped.token));assert.ok(!JSON.stringify(codeList).includes(dialogueToken));
 const digestRow=await db.prepare("SELECT token_hash FROM dialogue_connection_codes WHERE id=?").bind(issuedCode.entry.id).first();assert.equal(digestRow.token_hash,createHash('sha256').update('xt-dialogue-code-v1:'+scoped.token).digest('hex'));
 assert.equal((await json('/api/dialogue',{mode:'status'},codeAuth)).status,200);
 const codeVoice=await(await json('/api/dialogue',{mode:'status'},{...codeAuth,'X-Solar-Dialogue-Protocol':'2','X-XT-Client-Hint':'voice'})).json();assert.equal(codeVoice.voice_capabilities,true);
 assert.equal((await json('/api/dialogue',{mode:'ask',model:'gemini',prompt:'synthetic forbidden override'},codeAuth)).status,400);
 assert.equal((await json('/api/siri',{mode:'status'},codeAuth)).status,401);
 assert.equal((await json('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},codeAuth)).status,401);
 assert.equal((await codePost({action:'list'},codeAuth)).status,401);
 assert.equal((await json('/api/dialogue-settings',{mode:'auto',model:null,fallback:false},codeAuth)).status,401);
 assert.equal((await r('/api/monitor',{headers:codeAuth})).status,401);
 assert.equal((await codePost({action:'revoke',id:issuedCode.entry.id})).status,200);
 assert.equal((await json('/api/dialogue',{mode:'status'},codeAuth)).status,401);
 assert.equal((await json('/api/dialogue',{mode:'status'},{Authorization:'Bearer '+dialogueToken})).status,200);
 assert.equal(mockCalls,codeBefore);
 const dialogueAuth={Authorization:'Bearer '+dialogueToken},beforeDialogue=mockCalls;
 for(const h of [{},siriAuth,{Authorization:'Bearer '+owner}])assert.equal((await json('/api/dialogue',{mode:'status'},h)).status,401);
 assert.equal((await json('/api/siri',{mode:'status'},dialogueAuth)).status,401);
 assert.equal((await json('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},dialogueAuth)).status,401);
 assert.equal((await r('/api/monitor',{headers:dialogueAuth})).status,401);
 assert.equal((await json('/api/routes',{route_id:'gemini',enabled:false},dialogueAuth)).status,401);
 assert.equal((await json('/api/dialogue',{mode:'voice',prompt:'synthetic forbidden mode'},dialogueAuth)).status,400);
 assert.equal((await json('/api/dialogue',{mode:'cross_check',prompt:'synthetic forbidden mode'},dialogueAuth)).status,400);
 assert.equal((await json('/api/dialogue',{mode:'status'},{...dialogueAuth,Origin:'https://bad.example'})).status,403);
 const statusBefore=await db.prepare('SELECT COUNT(*) n FROM mcp_invocations').first(),clientBefore=await db.prepare("SELECT family,updated_at FROM mcp_client_display WHERE event_id='last'").all();
 const dialogueState=await(await json('/api/dialogue',{mode:'status'},dialogueAuth)).json();assert.equal(dialogueState.ok,true);assert.equal(dialogueState.client,'Solar Dialogue');assert.equal(typeof dialogueState.reply,'string');assert.equal(mockCalls,beforeDialogue);
 assert.deepEqual(await db.prepare('SELECT COUNT(*) n FROM mcp_invocations').first(),statusBefore);
 assert.deepEqual((await db.prepare("SELECT family,updated_at FROM mcp_client_display WHERE event_id='last'").all()).results,clientBefore.results);
 mockStatus=200;
 const dialogueText=await json('/api/dialogue',{mode:'ask',model:'gemini',prompt:'private dialogue test question'},dialogueAuth);assert.equal(dialogueText.status,200,await dialogueText.clone().text());const dialogueReply=await dialogueText.json();assert.equal(dialogueReply.client,'Solar Dialogue');assert.equal(dialogueReply.reply,'synthetic mock reply');assert.equal(mockCalls,beforeDialogue+1);
 assert.equal((await updateRoute('cf_llama4',true,true)).status,200);
 assert.equal((await json('/api/dialogue',{...mediaReq,model:'cf_llama4',consent:false},dialogueAuth)).status,400);assert.equal(mockCalls,beforeDialogue+1);
 const dialogueMedia=await json('/api/dialogue',{...mediaReq,model:'cf_llama4',prompt:'private dialogue test media'},dialogueAuth);assert.equal(dialogueMedia.status,200,await dialogueMedia.clone().text());assert.equal((await dialogueMedia.json()).client,'Solar Dialogue');assert.equal(mockCalls,beforeDialogue+2);
 const dialogueLogs=await(await r('/api/monitor',{headers:{cookie:sess}})).json();assert.equal(dialogueLogs.events.filter(e=>e.client_family==='dialogue'&&e.state==='success').length,2);
 for(const item of [dialogueToken,'private dialogue test question','private dialogue test media',image,'synthetic image reply'])assert.ok(!JSON.stringify(dialogueLogs).includes(item));

 // Owner UI selects the App independently and only before dispatch.
 const fixedApp={mode:'fixed',model:'cf_llama_33',fallback:false},appOwner={cookie:sess,Origin:origin};
 await db.prepare("DELETE FROM route_health WHERE route_id='cf_llama_33@cloudflare'").run();
 assert.equal((await json('/api/dialogue-settings',fixedApp,dialogueAuth)).status,401);
 assert.equal((await json('/api/dialogue-settings',fixedApp,siriAuth)).status,401);
 assert.equal((await json('/api/dialogue-settings',fixedApp,{...appOwner,Origin:'https://bad.example'})).status,403);
 assert.equal((await json('/api/dialogue-settings',fixedApp,appOwner)).status,200);
 const appSettings=await(await r('/api/monitor',{headers:{cookie:sess}})).json();assert.equal(appSettings.settings.dialogue.model,'cf_llama_33');assert.equal(appSettings.settings.siri.mode,'auto');
 const appCalls=mockCalls;
 const appStatus=await(await json('/api/dialogue',{mode:'status'},dialogueAuth)).json();assert.equal(appStatus.dialogue.model,'cf_llama_33');assert.equal(mockCalls,appCalls);
 const appAsk={mode:'ask',model:'auto',prompt:'Synthetic APP routing'};
 assert.equal((await(await json('/api/dialogue',appAsk,dialogueAuth)).json()).reply,'synthetic Llama reply');assert.equal(mockCalls,appCalls+1);
 assert.equal((await(await json('/api/siri',{...appAsk,model:'gemini'},siriAuth)).json()).reply,'synthetic mock reply');assert.equal(mockCalls,appCalls+2);
 assert.equal((await json('/api/dialogue',{...mediaReq,model:'auto'},dialogueAuth)).status,503);assert.equal(mockCalls,appCalls+2);
 assert.equal((await json('/api/dialogue-settings',{...fixedApp,fallback:true},appOwner)).status,200);
 assert.equal((await(await json('/api/dialogue',{...mediaReq,model:'auto'},dialogueAuth)).json()).reply,'synthetic image reply');assert.equal(mockCalls,appCalls+3);
 assert.equal((await updateRoute('cf_llama_33',false)).status,200);
 const fallbackText=await json('/api/dialogue',appAsk,dialogueAuth);assert.equal(fallbackText.status,200,await fallbackText.clone().text());assert.equal((await fallbackText.json()).reply,'synthetic mock reply');assert.equal(mockCalls,appCalls+4);
 assert.equal((await json('/api/dialogue-settings',fixedApp,appOwner)).status,400);
 assert.equal((await json('/api/dialogue-settings',{mode:'auto',model:null,fallback:false},appOwner)).status,200);

 // App release metadata only: separate owner settings and read-only App status.
 const modelCallBeforeUpdate=mockCalls;
 assert.equal((await r('/api/app-release',{headers:dialogueAuth})).status,401);
 const release=await(await r('/api/app-release',{headers:{cookie:sess}})).json();assert.deepEqual(release,{app_release_configured:true,app_update:null});
 const manifest={version:'1.4.0',build:5,download_url:'https://github.com/example-owner/solar-dialogue-demo/releases/download/v1.4.0/SolarDialogue.ipa',sha256:'b'.repeat(64),size_bytes:123456,release_notes:'Synthetic release'};
 const saveRelease={action:'save',confirmed:true,manifest};
 assert.equal((await json('/api/app-release',saveRelease,dialogueAuth)).status,401);
 assert.equal((await json('/api/app-release',saveRelease,{...appOwner,Origin:'https://bad.example'})).status,403);
 assert.equal((await json('/api/app-release',saveRelease,appOwner)).status,200);
 assert.deepEqual((await(await json('/api/dialogue',{mode:'status'},dialogueAuth)).json()).app_update,manifest);
 assert.deepEqual((await(await r('/api/app-release',{headers:{cookie:sess}})).json()).app_update,manifest);
 assert.equal((await json('/api/app-release',{action:'clear',confirmed:true},dialogueAuth)).status,401);
 assert.equal((await json('/api/app-release',{action:'clear',confirmed:true},appOwner)).status,200);
 assert.equal((await(await json('/api/dialogue',{mode:'status'},dialogueAuth)).json()).app_update,null);assert.equal(mockCalls,modelCallBeforeUpdate);

 // The exact production OAuth /mcp entry aggregates a single Claude SSE
 // response. Owner smoke remains short and non-streaming.
 const tackleCreds={...creds,provider:'tacklekey',key:'sk-synthetic-tackle-stream-key',confirmed:'yes'};
 assert.match((await post('/setup/save',tackleCreds,{cookie:sess,Origin:origin})).headers.get('location'),/saved/);
 const tackleTest=await post('/setup/tackle-test',{models:'claude_sonnet_56'},{cookie:sess,Origin:origin});assert.equal(tackleTest.status,200,await tackleTest.clone().text());assert.equal(tackleTextCalls,1);
 assert.equal((await updateRoute('claude_sonnet_56',true,true)).status,200);
 const streamed=await json('/mcp',{jsonrpc:'2.0',id:99,method:'tools/call',params:{name:'ask_model',arguments:{model:'claude_sonnet_56',provider:'tacklekey',prompt:'Synthetic longer request'}}},{Authorization:'Bearer '+tok.access_token});
 const streamResult=await streamed.json();assert.equal(JSON.parse(streamResult.result.content[0].text).answer,'synthetic complete streamed answer');assert.equal(tackleTextCalls,2);
 const tlogs=await(await r('/api/monitor',{headers:{cookie:sess}})).json();
 assert.ok(tlogs.events.some(e=>e.provider==='TackleKey'&&e.state==='success'&&e.input_tokens===21&&e.output_tokens===7));
 assert.ok(!JSON.stringify(tlogs).includes('synthetic hidden reasoning'));assert.ok(!JSON.stringify(tlogs).includes('synthetic complete streamed answer'));
 tackleLength=true;
 const length=await json('/mcp',{jsonrpc:'2.0',id:100,method:'tools/call',params:{name:'ask_model',arguments:{model:'claude_sonnet_56',provider:'tacklekey',prompt:'Synthetic completed length response'}}},{Authorization:'Bearer '+tok.access_token});
 const lengthResult=await length.json();assert.equal(lengthResult.result.isError,true);assert.match(lengthResult.result.content[0].text,/SOLAR_DIAGNOSTIC=OUTPUT_LIMIT$/);assert.equal(tackleTextCalls,3);
 const afterLength=await(await r('/api/monitor',{headers:{cookie:sess}})).json();
 assert.ok(afterLength.events.some(e=>e.provider==='TackleKey'&&e.state==='error'&&e.error_code==='CHAT_OUTPUT_LIMIT'&&e.input_tokens===423&&e.output_tokens===16384&&e.cost_usd===null));
 assert.ok(!JSON.stringify(afterLength).includes('synthetic hidden reasoning'));
 if(asyncTest){
  for(const migration of ['drizzle/0016_async_jobs.sql','drizzle/0017_async_workflow_progress.sql'])for(const stmt of (await readFile(migration,'utf8')).split(';'))if(stmt.trim())await db.prepare(stmt).run();
  mockStatus=200;await updateRoute('gemini',true,true);
  const asyncCall=async(name,args)=>JSON.parse((await(await json('/mcp',{jsonrpc:'2.0',id:8,method:'tools/call',params:{name,arguments:args}},{Authorization:'Bearer '+tok.access_token})).json()).result.content[0].text);
  const before=mockCalls,params={request_id:'worker-fixture-job-12345',model:'gemini',provider:'gemini',prompt:'private async worker fixture',accept_ephemeral_storage:true};
  const job=await asyncCall('submit_model_job',params);assert.ok(job.accepted,JSON.stringify(job));let row;for(let i=0;i<100;i++){row=await asyncCall('model_job_status',{job_id:job.job_id});if(row.terminal)break;await new Promise(r=>setTimeout(r,100))}
  assert.equal(row.state,'completed',JSON.stringify(row));assert.match(JSON.stringify((await asyncCall('model_job_result',{job_id:job.job_id})).result),/synthetic mock reply/);assert.equal((await asyncCall('submit_model_job',params)).job_id,job.job_id);assert.equal(mockCalls,before+1);assert.ok(!JSON.stringify((await db.prepare('SELECT * FROM solar_async_payloads').all()).results).includes(params.prompt));assert.equal((await updateRoute('cf_llama_33',true,true)).status,200);const workflowPrompt='public synthetic async workflow fixture';const plan=await asyncCall('model_workflow',{mode:'plan',prompt:workflowPrompt,targets:[{route_id:'gemini',provider_id:'gemini'}],synthesizer:{route_id:'cf_llama_33',provider_id:'cloudflare'}});assert.ok(plan.ok,JSON.stringify(plan));assert.equal(mockCalls,before+1);const workflow={request_id:'worker-workflow-fixture-12345',prompt:workflowPrompt,steps:plan.steps,authorize:true,allow_paid:false,allow_share:true,accept_ephemeral_storage:true};const w=await asyncCall('submit_workflow_job',workflow);assert.ok(w.accepted,JSON.stringify(w));for(let i=0;i<100;i++){row=await asyncCall('model_job_status',{job_id:w.job_id});if(row.terminal)break;await new Promise(r=>setTimeout(r,100))}assert.equal(row.state,'completed',JSON.stringify(row));assert.equal(row.kind,'workflow');assert.equal(row.admitted_steps,2);assert.equal(row.settled_steps,2);const wr=await asyncCall('model_job_result',{job_id:w.job_id});assert.equal(JSON.parse(wr.result.content[0].text).answer,'synthetic Llama reply');assert.equal((await asyncCall('submit_workflow_job',workflow)).job_id,w.job_id);assert.equal(mockCalls,before+3);assert.ok(!JSON.stringify((await db.prepare('SELECT * FROM solar_async_payloads').all()).results).includes(workflowPrompt));console.log('Background multi-model Workflow OAuth entry verified; plan zero calls and exact two steps.');
  // Provider 503 is not a definitive refusal or proof of non-payment.
  // Reconnect by original request ID, never submit a second inference.
  mockStatus=503;
  const failedParams={...params,request_id:'worker-fixture-unknown-12345'},callsBeforeUnknown=mockCalls;
  const uncertain=await asyncCall('submit_model_job',failedParams);assert.ok(uncertain.accepted);
  for(let i=0;i<100;i++){row=await asyncCall('model_job_status',{request_id:failedParams.request_id});if(row.terminal)break;await new Promise(r=>setTimeout(r,100))}
  assert.equal(row.state,'unknown',JSON.stringify(row));assert.equal(row.charge_unknown,true);
  assert.equal((await asyncCall('model_job_result',{request_id:failedParams.request_id})).job_id,uncertain.job_id);
  assert.equal((await asyncCall('submit_model_job',failedParams)).job_id,uncertain.job_id);
  assert.equal(mockCalls,callsBeforeUnknown+1);mockStatus=200;
  console.log('Worker 503 outcome retained as unknown; original request ID recovered, no duplicate dispatch.');
 }
 console.log('Worker integration passed: owner login, D1, OAuth DCR/PKCE, CSRF, MCP, provider settings, Siri quick/deep and private image/PDF mock, no external model calls.');
}finally{await mf.dispose()}

// Separate paid Worker integration with the identical build, encrypted saved
// provider records, real owner session/Origin checks and synthetic outbound.
let visionCalls=0,visionRefusal=false,sfNativeTruncated=false,sfCatalogCalls=0,sfCatalogStatus=200,hubCatalogCalls=0;const sfNativeCalls=[];
const paidMF=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'.worker-build/index.js',compatibilityDate:'2026-12-24',compatibilityFlags:['nodejs_compat','global_fetch_strictly_public'],kvNamespaces:['OAUTH_KV'],d1Databases:['DB'],
 bindings:{MCP_ACCESS_TOKEN:owner,SIRI_ACCESS_TOKEN:siriToken,MCP_SETTINGS_ENCRYPTION_KEY:randomBytes(32).toString('hex'),SOLAR_PAID_ONLY:'true',SOLAR_LOCAL_QUOTAS:'off',MCP_ENABLED_TIERS:'all'},
 outboundService:async req=>{
  if(req.method==='GET'){
   const u=new URL(req.url);
   if(u.hostname==='aihubmix.com'&&u.pathname==='/v1/models'){hubCatalogCalls++;assert.equal(req.headers.get('Authorization'),'Bearer sk-synthetic-hub-catalog-test-not-real');return Response.json({data:[{id:'claude-sonnet-5-6'}]});}
   if(u.hostname==='api.siliconflow.cn'&&u.pathname==='/v1/models'){sfCatalogCalls++;assert.ok(['chat','speech-to-text','embedding','reranker'].includes(u.searchParams.get('sub_type')));assert.equal(req.headers.get('Authorization'),'Bearer sk-synthetic-siliconflow-test-not-real');return sfCatalogStatus===200?Response.json({data:[{id:'zai-org/GLM-5.3'},{id:'PaddlePaddle/PaddleOCR-VL-1.5'},{id:'BAAI/bge-m3'}]}):new Response(null,{status:sfCatalogStatus});}
   return Response.json({}); // deferred official balance metadata, no inference
  }
  const url=new URL(req.url),body=await req.json();
  if(url.hostname==='api.siliconflow.cn'){
   assert.equal(body.model,'zai-org/GLM-5.3');assert.equal(body.stream,true);
   sfNativeCalls.push(body.max_tokens);
   return Response.json({model:body.model,choices:[{message:{content:'OK'},finish_reason:sfNativeTruncated?'length':'stop'}],usage:{prompt_tokens:7,completion_tokens:3,total_tokens:10}});
  }
  visionCalls++;assert.equal(url.hostname,'api.tacklekey.com');
  assert.equal(body.model,'anthropic/claude-sonnet-5.6');
  if(visionRefusal)return new Response(null,{status:429});
  const media=Array.isArray(body.messages[0].content);
  if(media)assert.match(body.messages[0].content[1].image_url.url,/^data:image\/png;base64,/);
  const admin=media&&body.messages[0].content[0].text.startsWith('Identify the dominant color');
  if(admin)assert.equal(body.max_tokens,128000);
  return Response.json({model:body.model,choices:[{message:{content:media?(admin?'RED BLUE':'synthetic image result'):'OK'},finish_reason:'stop'}]});
 },serviceBindings:{ASSETS:async()=>new Response('synthetic')}}));
const paidR=(path,opts={})=>paidMF.dispatchFetch(origin+path,{redirect:'manual',...opts});
const paidPost=(path,data,headers={})=>paidR(path,{method:'POST',body:new URLSearchParams(data),headers});
const paidJson=(path,data,headers={})=>paidR(path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
try{
 const db=await paidMF.getD1Database('DB');
 for(const f of (await readdir('drizzle')).filter(f=>f.endsWith('.sql')).sort())for(const stmt of (await readFile('drizzle/'+f,'utf8')).replaceAll('--> statement-breakpoint','').replace(/^--[^\n]*\n/gm,'').split(';'))if(stmt.trim())await db.prepare(stmt).run();
 assert.equal((await paidJson('/api/dialogue',{mode:'status'},{Authorization:'Bearer '+siriToken})).status,503);
 const login=await paidPost('/login',{token:owner},{Origin:origin}),cookie=login.headers.get('set-cookie').split(';')[0],auth={cookie,Origin:origin};
 // This independent Worker has no SOLAR_DIALOGUE_TOKEN: a console-created
 // scoped key activates access; revoking the last key disables it again.
 const freshList=await(await paidJson('/api/dialogue-codes',{action:'list'},auth)).json();
 assert.equal(freshList.configured,false);assert.equal(freshList.can_issue,true);
 const fresh=await(await paidJson('/api/dialogue-codes',{action:'issue',label:'fresh XT',confirmed:true},auth)).json();assert.ok(fresh.ok);
 const freshToken=JSON.parse(Buffer.from(fresh.code.slice(4),'base64url').toString('utf8')).token;
 const freshAuth={Authorization:'Bearer '+freshToken};
 assert.equal((await paidJson('/api/dialogue',{mode:'status'},freshAuth)).status,200);
 assert.equal((await paidJson('/api/dialogue-codes',{action:'revoke',id:fresh.entry.id},auth)).status,200);
 assert.equal((await paidJson('/api/dialogue',{mode:'status'},freshAuth)).status,503);
 assert.equal(visionCalls,0);assert.deepEqual(sfNativeCalls,[]);

 const save=await paidPost('/setup/save',{provider:'tacklekey',action:'save',confirmed:'yes',key:'sk-synthetic-vision-worker-key',token:owner },auth);
 assert.match(save.headers.get('location'),/saved/);
 const sfSave=await paidPost('/setup/save',{provider:'siliconflow',action:'save',confirmed:'yes',paid:'yes',key:'sk-synthetic-siliconflow-test-not-real',token:owner},auth);
 assert.match(sfSave.headers.get('location'),/saved/);
 assert.equal((await paidJson('/api/routes',{route_id:'sf_glm',enabled:true,confirm_tier:true},auth)).status,200);
 const setup=await(await paidR('/setup',{headers:{cookie}})).text();
 assert.match(setup,/JT 多模型 2\.3 · 私人管理/);assert.match(setup,/value="native" selected/);
 assert.match(setup,/只读检查密钥与模型目录/);
 assert.equal((await paidPost('/setup/sf-catalog',{confirm:'yes'},{Origin:origin})).status,403);
 assert.equal((await paidPost('/setup/sf-catalog',{confirm:'yes'},{cookie,Origin:'https://evil.example'})).status,403);
 assert.equal(sfCatalogCalls,0);
 const checked=await(await paidPost('/setup/sf-catalog',{confirm:'yes'},auth)).text();
 assert.match(checked,/官方 GET 已接受当前密钥/);assert.match(checked,/zai-org\/GLM-5.3：目录可见/);assert.match(checked,/PaddlePaddle\/PaddleOCR-VL-1.5：目录可见/);assert.match(checked,/FunAudioLLM\/SenseVoiceSmall：目录未列出/);assert.match(checked,/BAAI\/bge-m3：目录可见/);assert.doesNotMatch(checked,/sk-synthetic-siliconflow-test-not-real/);
 sfCatalogStatus=401;const invalid=await(await paidPost('/setup/sf-catalog',{confirm:'yes'},auth)).text();assert.match(invalid,/HTTP 401/);
 assert.equal(sfCatalogCalls,5);assert.deepEqual(sfNativeCalls,[]);assert.equal(visionCalls,0);
 const nativeProbe=(mode)=>paidPost('/setup/sf-test',{model:'sf_glm',...(mode?{test_mode:mode}:{})},auth);
 assert.match(await(await nativeProbe()).text(),/已收到有效模型响应/);
 assert.deepEqual(sfNativeCalls,[undefined]);
 assert.match(await(await nativeProbe('short')).text(),/已收到有效模型响应/);
 assert.match(await(await nativeProbe('normal')).text(),/已收到有效模型响应/);
 assert.deepEqual(sfNativeCalls,[undefined,8,128]);
 sfNativeTruncated=true;
 const partial=await(await nativeProbe('native')).text();assert.match(partial,/输出已截断/);assert.doesNotMatch(partial,/已收到有效模型响应/);
 assert.deepEqual(sfNativeCalls,[undefined,8,128,undefined]);sfNativeTruncated=false;
 const route=await paidJson('/api/routes',{route_id:'claude_sonnet_56',enabled:true,confirm_tier:true},auth);assert.equal(route.status,200);
 const path='/setup/tackle-test',form={models:'claude_sonnet_56',test_mode:'vision',consent:'yes'};
 assert.equal((await paidPost(path,form,{Origin:origin})).status,403);
 assert.equal((await paidPost(path,form,{...auth,Origin:'https://bad.example'})).status,403);
 assert.equal((await paidPost(path,{...form,consent:'no'},auth)).status,400);
 assert.equal((await paidPost(path,form,auth)).status,400);assert.equal(visionCalls,0);
 assert.equal((await paidPost(path,{models:'claude_sonnet_56'},auth)).status,200);assert.equal(visionCalls,1);
 assert.match(await (await paidR('/setup',{headers:{cookie}})).text(),/同意付费 · 测试 Sonnet 图片/);
 const media={mode:'media',model:'auto',prompt:'Synthetic private sample',media:{mime_type:'image/png',data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3l8AAAAASUVORK5CYII='},consent:true};
 const siriHeaders={Authorization:'Bearer '+siriToken};
 assert.equal((await (await paidJson('/api/siri',media,siriHeaders)).json()).ok,false);assert.equal(visionCalls,1);
 const vision=await paidPost(path,form,auth);assert.match(await vision.text(),/图片内容验证通过/);assert.equal(visionCalls,2);
 assert.match(await (await paidR('/setup',{headers:{cookie}})).text(),/图片能力：已单独验证/);
 const auto=await (await paidJson('/api/siri',media,siriHeaders)).json();assert.equal(auto.ok,true);assert.equal(auto.provider,'TackleKey');assert.equal(auto.reply,'synthetic image result');assert.equal(visionCalls,3);
 const status=await (await paidJson('/api/siri',{mode:'status'},siriHeaders)).json();assert.ok(status.media.models.includes('claude_sonnet_56'));
 const logs=await (await paidR('/api/monitor',{headers:{cookie}})).json();assert.ok(!JSON.stringify(logs).includes(media.media.data));assert.ok(!JSON.stringify(logs).includes(media.prompt));assert.ok(logs.events.some(e=>e.provider==='TackleKey'&&e.model==='anthropic/claude-sonnet-5.6'));
 visionRefusal=true;assert.equal((await (await paidJson('/api/siri',media,siriHeaders)).json()).ok,false);assert.equal(visionCalls,4);
 const hubSaved=await paidPost('/setup/save',{provider:'aihubmix',action:'save',confirmed:'yes',key:'sk-synthetic-hub-catalog-test-not-real',token:owner},auth);
 assert.match(hubSaved.headers.get('location'),/saved/);
 const hubBefore=hubCatalogCalls;
 assert.equal((await paidPost('/setup/aihub-catalog',{confirm:'yes'},{Origin:origin})).status,403);
 const catalog=await(await paidPost('/setup/aihub-catalog',{confirm:'yes'},auth)).text();
 assert.match(catalog,/claude-sonnet-5-6：目录可见/);assert.doesNotMatch(catalog,/sk-synthetic-hub-catalog-test-not-real/);assert.equal(hubCatalogCalls,hubBefore+1);
 console.log('Paid Worker Sonnet vision integration passed: separate encrypted capability, owner consent/CSRF, auto image and no replay or payload logging.');
}finally{await paidMF.dispose()}

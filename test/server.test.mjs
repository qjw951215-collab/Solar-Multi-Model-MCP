import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {makeServer} from '../server.mjs';
import {createDB} from '../lib/sqlite.mjs';
import {spawn} from 'node:child_process';
import {createHmac} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
const token='test-token-only-not-a-real-secret-000000000000';
const auth={authorization:'Bearer '+token,'content-type':'application/json'};
async function fixture(t,vars={},fetcher=()=>{throw Error('unexpected external call')}){
 const {DB,close}=createDB(':memory:');
 const server=makeServer({MCP_ACCESS_TOKEN:token,...vars},{DB,fetcher});
 server.listen(0,'127.0.0.1'); await once(server,'listening');
 t.after(()=>{server.closeAllConnections();server.close();close()});
 return 'http://127.0.0.1:'+server.address().port;
}
const rpc=(base,method,params={},headers=auth)=>fetch(base+'/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
test('fail closed without strong access token',()=>assert.throws(()=>makeServer({MCP_ACCESS_TOKEN:'short'})));
test('MCP Bearer authentication and forged identity rejection; 4 tools listed',async t=>{
 const base=await fixture(t);
 assert.equal((await rpc(base,'tools/list',{}, {'content-type':'application/json','x-solar-verified-owner':'local-owner'})).status,401);
 assert.equal((await rpc(base,'tools/list',{}, {...auth,origin:'https://evil.invalid'})).status,403);
 const r=await (await rpc(base,'tools/list')).json();assert.equal(r.result.tools.length,4);
 assert.equal((await rpc(base,'initialize',{protocolVersion:'2025-11-25'})).status,200);
 assert.equal((await fetch(base+'/api/monitor')).status,401);
 const snap=await(await fetch(base+'/api/monitor',{headers:auth})).json();assert.equal(snap.models.length,53);assert.equal(snap.events.length,0);
});
test('web password login, cookie not allowed to dispatch MCP, assets protected',async t=>{
 const base=await fixture(t);
 assert.equal((await fetch(base+'/app.js')).status,404);
 const nativeForm=await fetch(base+'/monitor');const nativeHtml=await nativeForm.text();assert.match(nativeHtml,/name="username" type="text" autocomplete="username"/);assert.match(nativeHtml,/name="token" type="password" autocomplete="current-password"/);assert.ok(!nativeHtml.includes(token));
 const wrong=await fetch(base+'/login',{method:'POST',body:new URLSearchParams({token:'bad'}),redirect:'manual'});assert.equal(wrong.status,401);
 const r=await fetch(base+'/login',{method:'POST',body:new URLSearchParams({token}),redirect:'manual'});assert.equal(r.status,303);
 const cookie=r.headers.get('set-cookie').split(';')[0];assert.ok(!cookie.includes(token));
 assert.equal((await fetch(base+'/monitor',{headers:{cookie}})).status,200);
 assert.equal((await fetch(base+'/app.js',{headers:{cookie}})).status,200);
 assert.equal((await fetch(base+'/api/monitor',{headers:{cookie}})).status,200);
 assert.equal((await rpc(base,'tools/list',{}, {'content-type':'application/json',cookie})).status,401);
});
test('disabled call recorded without outbound network; mock authorized call records one real dispatch',async t=>{
 const base=await fixture(t,{GEMINI_API_KEY:'mock-fake-key-00000',GEMINI_FREE_TIER_CONFIRMED:'true'},async()=>Response.json({candidates:[{content:{parts:[{text:'TEST_ONLY'}]}}],usageMetadata:{promptTokenCount:8,candidatesTokenCount:4}}));
 const blocked=await(await rpc(base,'tools/call',{name:'ask_model',arguments:{model:'doubao',prompt:'synthetic'}})).json();assert.equal(blocked.result.isError,true);
 const good=await(await rpc(base,'tools/call',{name:'ask_model',arguments:{model:'gemini',prompt:'synthetic'}})).json();assert.equal(good.result.isError,undefined);
 const d=await(await fetch(base+'/api/monitor',{headers:auth})).json();assert.equal(d.stats.calls,1);assert.equal(d.stats.blocked,1);assert.equal(d.stats.inputTokens,8);assert.ok(!JSON.stringify(d).includes('TEST_ONLY'));assert.ok(!JSON.stringify(d).includes('synthetic'));
});
test('stdio forwards client list to same server',async t=>{
 const base=await fixture(t);
 const child=spawn(process.execPath,['stdio.mjs'],{env:{...process.env,MCP_ACCESS_TOKEN:token,MCP_URL:base+'/mcp'},stdio:['pipe','pipe','pipe']});
 let output='';child.stdout.on('data',v=>output+=v);
 child.stdin.end(JSON.stringify({jsonrpc:'2.0',id:18,method:'tools/list'})+'\n');
 const [code]=await once(child,'exit');assert.equal(code,0);assert.equal(JSON.parse(output).result.tools.length,4);
});

test('quota endpoint requires owner and returns only safe allowance metadata, never inference',async t=>{
 let calls=0;const base=await fixture(t,{OPENROUTER_API_KEY:'test-synthetic-fake-key',OPENROUTER_EXPANDED_FREE_CONFIRMED:'true'},async(url,opts)=>{calls++;assert.equal(opts.method,'GET');return Response.json({data:{limit:0,limit_remaining:0,free_model_daily_requests:{used:2,limit:50,remaining:48},key:'test-synthetic-fake-key'}})});
 assert.equal((await fetch(base+'/api/quotas',{headers:{'x-solar-verified-owner':'local-owner'}})).status,401);assert.equal(calls,0);
 const login=await fetch(base+'/login',{method:'POST',body:new URLSearchParams({token}),redirect:'manual'});const cookie=login.headers.get('set-cookie').split(';')[0];
 const r=await fetch(base+'/api/quotas',{headers:{cookie}});assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);
 const q=await r.json();assert.equal(q.providers.find(p=>p.id==='openrouter').remaining,48);assert.equal(calls,1);assert.ok(!JSON.stringify(q).includes('test-synthetic-fake-key'));
});
test('private web per-model preferences require authenticated same-origin writes; explicit opt-in never enables siblings',async t=>{
 let network=0;const base=await fixture(t,{GEMINI_API_KEY:'fake-gemini-key-not-real',GEMINI_FREE_TIER_CONFIRMED:'true',AMD_API_KEY:'rc-fake-amd-key-not-real',AMD_FREE_TIER_CONFIRMED:'true'},async()=>{network++;return Response.json({candidates:[{content:{parts:[{text:'mock OK'}]}}]})});
 const login=await fetch(base+'/login',{method:'POST',body:new URLSearchParams({token}),redirect:'manual'});const cookie=login.headers.get('set-cookie').split(';')[0];
 const write=(path,data,headers={cookie,origin:base})=>fetch(base+path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(data)});
 const status=async()=>JSON.parse((await(await rpc(base,'tools/call',{name:'models_status',arguments:{include_disabled:true}})).json()).result.content[0].text);
 const choose=(route_id,enabled,confirm_tier=false)=>write('/api/routes',{route_id,enabled,confirm_tier});
 assert.equal((await write('/api/routes',{route_id:'gemini',enabled:false},{origin:base})).status,401);
 assert.equal((await write('/api/routes',{route_id:'gemini',enabled:false},{cookie,origin:'https://bad.invalid'})).status,403);
 assert.equal((await write('/api/routes',{route_id:'__proto__',enabled:true})).status,400);
 assert.equal((await choose('gemini',false)).status,200);assert.equal((await status()).gemini.state,'disabled_by_owner');
 const blocked=await(await rpc(base,'tools/call',{name:'ask_model',arguments:{model:'gemini',prompt:'test'}})).json();assert.equal(blocked.result.isError,true);assert.equal(network,0);
 assert.equal((await choose('deepseek',true)).status,400);assert.equal((await status()).deepseek.state,'disabled_by_tier');
 assert.equal((await choose('deepseek',true,true)).status,200);let s=await status();assert.equal(s.deepseek.ready,true);assert.equal(s.gemma_4.state,'disabled_by_tier');
 assert.equal((await choose('deepseek',false)).status,200);assert.equal((await status()).deepseek.state,'disabled_by_owner');
 assert.equal((await choose('gemini',true)).status,200);assert.equal((await status()).gemini.ready,true);
 assert.equal((await write('/api/settings',{legacy_tools:true},{cookie,origin:'https://bad.invalid'})).status,403);
 assert.equal((await write('/api/settings',{legacy_tools:true})).status,200);
 assert.equal((await(await rpc(base,'tools/list')).json()).result.tools.length,10);
 assert.equal((await write('/api/settings',{legacy_tools:false})).status,200);
 assert.equal((await(await rpc(base,'tools/list')).json()).result.tools.length,4);
 assert.equal(network,0);
});

test("local authenticated handshake and model calls report only allowlisted display families",async t=>{
 const base=await fixture(t,{GEMINI_API_KEY:"mock-client-key-00000",GEMINI_FREE_TIER_CONFIRMED:"true"},async()=>Response.json({candidates:[{content:{parts:[{text:"OK"}]}}]}));
 await rpc(base,"initialize",{protocolVersion:"2025-11-25",clientInfo:{name:"Gemini CLI",version:"never-store-this"}});
 await rpc(base,"tools/list");
 let data=await(await fetch(base+"/api/monitor",{headers:auth})).json();
 assert.equal(data.lastClient,"gemini");
 await rpc(base,"tools/call",{name:"ask_model",arguments:{model:"gemini",prompt:"not-stored"}},{...auth,"user-agent":"Claude Code"});
 data=await(await fetch(base+"/api/monitor",{headers:auth})).json();
 assert.equal(data.lastClient,"claude");assert.equal(data.events[0].client_family,"claude");
 assert.ok(!JSON.stringify(data).includes("never-store-this"));
 await rpc(base,"initialize",{protocolVersion:"2025-11-25",clientInfo:{name:"unknown-secret-identity"}});
 data=await(await fetch(base+"/api/monitor",{headers:auth})).json();assert.equal(data.lastClient,"other");
 assert.ok(!JSON.stringify(data).includes("unknown-secret-identity"));
});

test('Node browser session expiration and readiness are server-enforced',async t=>{
 const base=await fixture(t);
 assert.equal((await fetch(base+'/health')).status,200);assert.equal((await fetch(base+'/ready')).status,401);assert.equal(await(await fetch(base+'/ready',{headers:auth})).text(),'READY');
 const r=await fetch(base+'/login',{method:'POST',body:new URLSearchParams({token}),redirect:'manual'});const cookie=r.headers.get('set-cookie').split(';')[0];
 assert.equal((await fetch(base+'/api/monitor',{headers:{cookie}})).status,200);
 const expired=String(Date.now()-1000),mac=createHmac('sha256',token).update('solar-mcp-web-session-v2:'+expired).digest('hex');
 assert.equal((await fetch(base+'/api/monitor',{headers:{cookie:'solar_session='+expired+'.'+mac}})).status,401);
 const old=createHmac('sha256',token).update('solar-mcp-web-session-v1').digest('hex');
 assert.equal((await fetch(base+'/api/monitor',{headers:{cookie:'solar_session='+old}})).status,401);
 assert.equal((await fetch(base+'/login',{method:'POST',headers:{Origin:'https://evil.invalid'},body:new URLSearchParams({token}),redirect:'manual'})).status,403);
});
test('Node modern MCP headers survive transport and paid authorization cannot be forged',async t=>{
 let calls=0;const base=await fixture(t,{MCP_ENABLED_TIERS:'all',SILICONFLOW_API_KEY:'sk-test-only-not-real',SILICONFLOW_FREE_CONFIRMED:'true',SILICONFLOW_PAID_CONFIRMED:'true',INTERNAL_PAID_DISPATCH:'true'},async()=>{calls++;throw Error('unexpected network')});
 const meta={'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}};
 const p={_meta:meta};
 const modern=await(await rpc(base,'tools/list',p,{...auth,'MCP-Protocol-Version':'2026-07-28','Mcp-Method':'tools/list'})).json();
 assert.equal(modern.result.resultType,'complete');assert.equal(modern.result.cacheScope,'private');
 const mismatch=await(await rpc(base,'tools/list',p,{...auth,'MCP-Protocol-Version':'2026-07-28','Mcp-Method':'ping'})).json();
 assert.equal(mismatch.error.code,-32020);
 const denied=await(await rpc(base,'tools/call',{name:'ask_model',arguments:{model:'sf_glm',prompt:'synthetic'}},{...auth,'x-solar-verified-owner':'local-owner','x-solar-internal-paid-dispatch':'true'})).json();
 assert.match(denied.result.content[0].text,/paid_authorization_required/);assert.equal(calls,0);
});

test('local Siri personal token gates media and shares monitored budgets without storing the input',async t=>{
 const siri='a'.repeat(64),mediaData='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3l8AAAAASUVORK5CYII=';
 const seen=[];
 const base=await fixture(t,{SIRI_ACCESS_TOKEN:siri,GEMINI_API_KEY:'mock-fake-key-00000',GEMINI_FREE_TIER_CONFIRMED:'true'},async(url,init)=>{
  const b=JSON.parse(init.body);seen.push(url);assert.equal(b.contents[0].parts[1].inlineData.data,mediaData);
  return url.endsWith(':countTokens')?Response.json({totalTokens:20}):Response.json({candidates:[{content:{parts:[{text:'synthetic media result'}]}}],usageMetadata:{promptTokenCount:20,candidatesTokenCount:4}});
 });
 const req={mode:'media',model:'gemini',consent:true,prompt:'private test question',media:{mime_type:'image/png',data:mediaData}};
 const go=(b,headers={authorization:'Bearer '+siri,'content-type':'application/json'})=>fetch(base+'/api/siri',{method:'POST',headers,body:JSON.stringify(b)});
 assert.equal((await go(req,auth)).status,401);
 assert.equal((await go({...req,consent:false})).status,400);
 assert.equal((await go({...req,model:'sf_glm'})).status,400);
 assert.equal(seen.length,0);
 const reply=await(await go(req)).json();assert.equal(reply.ok,true);assert.equal(reply.reply,'synthetic media result');assert.equal(seen.length,2);
 const monitor=await(await fetch(base+'/api/monitor',{headers:auth})).json();
 assert.equal(monitor.stats.calls,1);assert.ok(!JSON.stringify(monitor).includes(mediaData));assert.ok(!JSON.stringify(monitor).includes('private test question'));assert.ok(!JSON.stringify(monitor).includes('synthetic media result'));
 const status=JSON.parse((await(await rpc(base,'tools/call',{name:'models_status',arguments:{}})).json()).result.content[0].text);
 assert.equal(status.gemini.budget.calls,1);assert.equal(status.gemini.budget.tokens,24);
});

test('Node owner can save Siri and official balance snapshot, not via unauthenticated or cross-origin request',async t=>{
 const base=await fixture(t,{MCP_ENABLED_TIERS:'all'});
 const login=await fetch(base+'/login',{method:'POST',body:new URLSearchParams({token}),redirect:'manual'});
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const write=(path,data,headers={cookie,origin:base})=>fetch(base+path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(data)});
 const pref={mode:'custom',primary:'gpt_oss_120b',reviewers:['cf_llama_33']};
 assert.equal((await write('/api/siri-settings',pref,{})).status,401);
 assert.equal((await write('/api/siri-settings',pref,{cookie,origin:'https://evil.invalid'})).status,403);
 assert.equal((await write('/api/siri-settings',pref)).status,200);
 const balance={balance:'12.3456…'};
 assert.equal((await write('/api/sf-balance',balance,{})).status,401);
 assert.equal((await write('/api/sf-balance',balance)).status,200);
 const snap=await(await fetch(base+'/api/monitor',{headers:{cookie}})).json();
 assert.deepEqual(snap.settings.siri,pref);
 assert.equal(snap.sfBalance.balance,balance.balance);
 assert.equal(snap.stats.calls,0);
 const official={provider:'groq',source:'official_console',rows:[{label:'日上限',value:'100 次'}]};
 assert.equal((await write('/api/official-quotas',official,{})).status,401);
 assert.equal((await write('/api/official-quotas',official,{cookie,origin:'https://evil.invalid'})).status,403);
 assert.equal((await write('/api/official-quotas',official)).status,200);
 const q=await(await fetch(base+'/api/quotas',{headers:{cookie}})).json();
 assert.deepEqual(q.providers.find(p=>p.id==='groq').officialSnapshot.rows,official.rows);
});

test('Dialogue app capability is distinct from Siri/admin and only status/ask/media are available',async t=>{
 const siri='a'.repeat(64),dialogue='b'.repeat(64);
 const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3l8AAAAASUVORK5CYII=';
 let calls=0;
 const base=await fixture(t,{SIRI_ACCESS_TOKEN:siri,SOLAR_DIALOGUE_TOKEN:dialogue,SIRI_VOICE_ASSISTANT:'true',GEMINI_API_KEY:'mock-fake-key-00000',GEMINI_FREE_TIER_CONFIRMED:'true'},async(url,init)=>{
   calls++;assert.ok(!JSON.stringify(init).includes(dialogue));
   return url.endsWith(':countTokens')?Response.json({totalTokens:20}):Response.json({candidates:[{content:{parts:[{text:'private fixture answer'}]}}],usageMetadata:{promptTokenCount:20,candidatesTokenCount:4}});
 });
 const headers={authorization:'Bearer '+dialogue,'content-type':'application/json'},siriAuth={...headers,authorization:'Bearer '+siri};
 const post=(path,body,h=headers)=>fetch(base+path,{method:'POST',headers:h,body:JSON.stringify(body)});
 for(const h of [{...headers,authorization:''},siriAuth,auth])assert.equal((await post('/api/dialogue',{mode:'status'},h)).status,401);
 assert.equal((await post('/api/siri',{mode:'status'})).status,401);
 assert.equal((await rpc(base,'tools/list',{},headers)).status,401);
 assert.equal((await fetch(base+'/api/monitor',{headers})).status,401);
 assert.equal((await post('/api/routes',{route_id:'gemini',enabled:false})).status,401);
 assert.equal((await post('/api/dialogue',{mode:'voice',prompt:'private fixture'})).status,400);
 assert.equal((await post('/api/dialogue',{mode:'cross_check',prompt:'private fixture'})).status,400);
 assert.equal((await post('/api/dialogue',{mode:'status',prompt:'private fixture'})).status,400);
 const initial=await(await fetch(base+'/api/monitor',{headers:auth})).json();
 const status=await(await post('/api/dialogue',{mode:'status'})).json();assert.equal(status.ok,true);assert.equal(status.client,'Solar Dialogue');assert.equal(typeof status.reply,'string');assert.ok(status.media);
 assert.equal(calls,0);
 const after=await(await fetch(base+'/api/monitor',{headers:auth})).json();assert.equal(after.lastClient,initial.lastClient);assert.equal(after.events.length,initial.events.length);
 const ask=await(await post('/api/dialogue',{mode:'ask',model:'gemini',prompt:'private fixture question'})).json();assert.equal(ask.ok,true);assert.equal(ask.client,'Solar Dialogue');assert.equal(ask.reply,'private fixture answer');assert.equal(calls,1);
 const media={mode:'media',model:'gemini',prompt:'private fixture image',media:{mime_type:'image/png',data:image},consent:true};
 assert.equal((await post('/api/dialogue',{...media,consent:false})).status,400);assert.equal(calls,1);
 const result=await(await post('/api/dialogue',media)).json();assert.equal(result.ok,true);assert.equal(result.client,'Solar Dialogue');assert.equal(calls,3);
 const logs=await(await fetch(base+'/api/monitor',{headers:auth})).json();assert.equal(logs.events.filter(e=>e.client_family==='dialogue'&&e.state==='success').length,2);
 for(const secret of [dialogue,siri,image,'private fixture question','private fixture image','private fixture answer'])assert.ok(!JSON.stringify(logs).includes(secret));
});
test('Dialogue configuration missing, malformed or colliding with existing tokens fails closed',async t=>{
 const siri='a'.repeat(64),owner='c'.repeat(64);
 for(const setting of [undefined,'too-short',siri,siri.toUpperCase(),owner]){
   const base=await fixture(t,{MCP_ACCESS_TOKEN:owner,SIRI_ACCESS_TOKEN:siri,SOLAR_DIALOGUE_TOKEN:setting});
   const post=(path,key)=>fetch(base+path,{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({mode:'status'})});
   assert.equal((await post('/api/dialogue',setting??siri)).status,503);
   assert.equal((await post('/api/siri',siri)).status,200);
 }
});

test('SQLite migration preserves original client families and is idempotent on restart',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'solar-dialogue-fixture-')),path=join(dir,'db.sqlite');
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const old=new DatabaseSync(path);
 old.exec(readFileSync(new URL('../drizzle/0005_client_display.sql',import.meta.url),'utf8'));
 old.prepare("INSERT INTO mcp_client_display(scope,event_id,family,updated_at) VALUES('scope','last','solar',?)").run(Date.now());
 old.close();
 const fresh=createDB(path);
 assert.equal((await fresh.DB.prepare("SELECT family FROM mcp_client_display WHERE event_id='last'").bind().all()).results[0].family,'solar');
 await fresh.DB.prepare("INSERT INTO mcp_client_display(scope,event_id,family,updated_at) VALUES('scope','app','dialogue',?)").bind(Date.now()).run();
 fresh.close();
 const reopened=createDB(path);
 assert.equal((await reopened.DB.prepare("SELECT family FROM mcp_client_display WHERE event_id='app'").bind().all()).results[0].family,'dialogue');
 reopened.close();
});

test('owner dialogue setting controls legacy App auto requests, not Siri or MCP',async t=>{
 const siri='c'.repeat(64),app='d'.repeat(64),seen=[];
 const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3l8AAAAASUVORK5CYII=';
 const base=await fixture(t,{SIRI_ACCESS_TOKEN:siri,SOLAR_DIALOGUE_TOKEN:app,GEMINI_API_KEY:'mock-fake-key-00000',GEMINI_FREE_TIER_CONFIRMED:'true',CLOUDFLARE_ACCOUNT_ID:'0123456789abcdef0123456789abcdef',CLOUDFLARE_API_TOKEN:'mock-cloudflare-key-1234567890',CLOUDFLARE_FREE_TIER_CONFIRMED:'true'},async(url,init)=>{
   seen.push(String(url));
   if(String(url).includes('api.cloudflare.com'))return Response.json({success:true,result:{response:'synthetic CF answer'}});
   if(String(url).endsWith(':countTokens'))return Response.json({totalTokens:20});
   return Response.json({candidates:[{content:{parts:[{text:'synthetic Gemini answer'}]}}],usageMetadata:{promptTokenCount:20,candidatesTokenCount:4}});
 });
 const appAuth={authorization:'Bearer '+app,'content-type':'application/json'},siriAuth={...appAuth,authorization:'Bearer '+siri};
 const post=(path,payload,headers=appAuth)=>fetch(base+path,{method:'POST',headers,body:JSON.stringify(payload)});
 const login=await fetch(base+'/login',{method:'POST',body:new URLSearchParams({token}),redirect:'manual'}),cookie=login.headers.get('set-cookie').split(';')[0];
 const ownerHeaders={'content-type':'application/json',cookie,origin:base};
 const pref={mode:'fixed',model:'cf_llama_33',fallback:false};
 assert.equal((await post('/api/dialogue-settings',pref)).status,401);
 assert.equal((await post('/api/dialogue-settings',pref,siriAuth)).status,401);
 assert.equal((await post('/api/dialogue-settings',pref,{...ownerHeaders,origin:'https://bad.invalid'})).status,403);
 assert.equal((await post('/api/dialogue-settings',{...pref,prompt:'private contents'},ownerHeaders)).status,400);
 assert.equal((await post('/api/dialogue-settings',pref,ownerHeaders)).status,200);
 const saved=await(await fetch(base+'/api/monitor',{headers:auth})).json();
 assert.equal(saved.settings.dialogue.model,'cf_llama_33');assert.equal(saved.settings.dialogue.effective,'cf_llama_33');assert.equal(saved.settings.siri.mode,'auto');
 const status=await(await post('/api/dialogue',{mode:'status'})).json();assert.equal(status.dialogue.model,'cf_llama_33');assert.equal(seen.length,0);
 const ask={mode:'ask',model:'auto',prompt:'synthetic dialogue question'};
 assert.equal((await(await post('/api/dialogue',ask)).json()).reply,'synthetic CF answer');assert.equal(seen.length,1);
 // A caller cannot override the saved server preference with a different model.
 assert.equal((await(await post('/api/dialogue',{...ask,model:'gemini'})).json()).reply,'synthetic CF answer');assert.equal(seen.length,2);
 assert.equal((await(await post('/api/siri',{...ask,model:'gemini'},siriAuth)).json()).reply,'synthetic Gemini answer');assert.equal(seen.length,3);
 const m={mode:'media',model:'auto',prompt:'synthetic image',media:{mime_type:'image/png',data:image},consent:true};
 const incompatible=await post('/api/dialogue',m);assert.equal(incompatible.status,503);assert.match((await incompatible.json()).reply,/指定模型/);assert.equal(seen.length,3);
 assert.equal((await post('/api/dialogue-settings',{...pref,fallback:true},ownerHeaders)).status,200);
 const withMedia=await(await post('/api/dialogue',m)).json();assert.equal(withMedia.ok,true);assert.equal(withMedia.reply,'synthetic Gemini answer');assert.equal(seen.length,5);
 assert.equal((await post('/api/routes',{route_id:'cf_llama_33',enabled:false},ownerHeaders)).status,200);
 const switched=await(await post('/api/dialogue',ask)).json();assert.equal(switched.reply,'synthetic Gemini answer');assert.equal(seen.length,6);
 assert.equal((await post('/api/dialogue-settings',pref,ownerHeaders)).status,400);
 const s2=await(await post('/api/dialogue',{mode:'status'})).json();assert.equal(s2.dialogue.effective,'gemini');
 assert.equal((await post('/api/dialogue-settings',{mode:'auto',model:null,fallback:false},ownerHeaders)).status,200);
 assert.equal((await(await post('/api/dialogue',{mode:'status'})).json()).dialogue.mode,'auto');assert.equal(seen.length,6);
});
test('old local database upgrades without clearing Siri settings, and APP setting persists across restart',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'solar-dialogue-pref-')),path=join(dir,'db.sqlite');t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const old=new DatabaseSync(path);old.exec(readFileSync(new URL('../drizzle/0007_siri_preferences.sql',import.meta.url),'utf8'));
 const siri={mode:'custom',primary:'gemini',reviewers:[]};
 old.prepare("INSERT INTO siri_preferences(id,config_json,updated_at) VALUES(1,?,?)").run(JSON.stringify(siri),Date.now());old.close();
 let db=createDB(path);
 const {readDialoguePreference,updateDialoguePreference}=await import('../lib/dialogue-preferences.mjs'),{readSiriPreference}=await import('../lib/siri-preferences.mjs');
 assert.deepEqual(await readDialoguePreference({DB:db.DB}),{mode:'auto',model:null,fallback:false});assert.deepEqual(await readSiriPreference({DB:db.DB}),siri);
 const pref={mode:'fixed',model:'gemini',fallback:true};
 assert.equal((await updateDialoguePreference({DB:db.DB,GEMINI_API_KEY:'mock-fake-key-00000',GEMINI_FREE_TIER_CONFIRMED:'true'},pref)).ok,true);
 db.close();db=createDB(path);
 assert.deepEqual(await readDialoguePreference({DB:db.DB}),pref);assert.deepEqual(await readSiriPreference({DB:db.DB}),siri);db.close();
});

test('owner version checks and verified release metadata are read-only outside owner session',async t=>{
 const app='e'.repeat(64),repo='example-owner/solar-dialogue-demo',manifest={version:'1.4.0',build:5,download_url:'https://github.com/'+repo+'/releases/download/v1.4.0/SolarDialogue.ipa',sha256:'a'.repeat(64),size_bytes:123456,release_notes:'Synthetic release'};
 let checks=0;
 const base=await fixture(t,{SOLAR_DIALOGUE_TOKEN:app,SOLAR_APP_RELEASE_REPOSITORY:repo},async(url,init)=>{
   checks++;assert.equal(url,'https://raw.githubusercontent.com/qjw951215-collab/Solar-Multi-Model-MCP/main/package.json');assert.equal(init.method,'GET');assert.equal(new Headers(init.headers).get('authorization'),null);return Response.json({name:'solar-multi-model-mcp',version:'9.9.9'});
 });
 const appAuth={authorization:'Bearer '+app,'content-type':'application/json'};
 const post=(p,b,h=appAuth)=>fetch(base+p,{method:'POST',headers:h,body:JSON.stringify(b)});
 const getStatus=async()=>(await(await post('/api/dialogue',{mode:'status'})).json()).app_update;
 assert.equal(await getStatus(),null);assert.equal(checks,0);
 assert.equal((await fetch(base+'/api/version?check=1',{headers:appAuth})).status,401);
 assert.equal((await post('/api/app-release',{action:'save',confirmed:true,manifest})).status,401);
 assert.equal(checks,0);
 const login=await fetch(base+'/login',{method:'POST',body:new URLSearchParams({token}),redirect:'manual'}),cookie=login.headers.get('set-cookie').split(';')[0],owner={'content-type':'application/json',cookie,origin:base};
 const local=await(await fetch(base+'/api/version',{headers:{cookie}})).json();assert.equal(local.source_check,'not_checked');assert.equal(local.app_release_configured,true);assert.equal(checks,0);
 const latest=await(await fetch(base+'/api/version?check=1',{headers:{cookie}})).json();assert.equal(latest.source_version,'9.9.9');assert.equal(latest.update_available,true);assert.equal(checks,1);
 const tool=async a=>JSON.parse((await(await rpc(base,'tools/call',{name:'solar_version_status',arguments:a})).json()).result.content[0].text);
 assert.equal((await tool({})).source_check,'not_checked');assert.equal(checks,1);assert.equal((await tool({check_latest:true})).source_version,'9.9.9');assert.equal(checks,2);
 const save={action:'save',confirmed:true,manifest};
 assert.equal((await post('/api/app-release',save,{...owner,origin:'https://bad.invalid'})).status,403);
 assert.equal((await post('/api/app-release',{...save,manifest:{...manifest,download_url:manifest.download_url+'?token=bad'}},owner)).status,400);
 assert.equal((await post('/api/app-release',save,owner)).status,200);
 assert.deepEqual(await getStatus(),manifest);assert.equal(checks,2);
 assert.equal((await tool({})).app_update,undefined);
 assert.equal((await post('/api/app-release',{action:'clear',confirmed:true})).status,401);
 assert.equal((await post('/api/app-release',{action:'clear',confirmed:true},owner)).status,200);assert.equal(await getStatus(),null);assert.equal(checks,2);
});

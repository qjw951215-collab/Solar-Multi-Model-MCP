import {test} from 'node:test';
import assert from 'node:assert/strict';
import {routes,enabledTiers,routeStatuses} from './config-schema.mjs';
import {createDB} from './sqlite.mjs';
import {monitoredMcp,monitorSnapshot} from './mcp-monitor.mjs';
import {readRouteHealth,recordRouteOutcome,providerHealthKey} from './route-health.mjs';
const envKeys={GEMINI_API_KEY:"dummy-not-real-key",GEMINI_FREE_TIER_CONFIRMED:"true",GROQ_API_KEY:"dummy-not-real-groq-key",GROQ_FREE_TIER_CONFIRMED:"true",NVIDIA_API_KEY:"nvapi-dummy-not-real-key",NVIDIA_DIRECT_FREE_CONFIRMED:"true",CLOUDFLARE_API_TOKEN:"dummy-token-not-real-0000000000",CLOUDFLARE_ACCOUNT_ID:"0".repeat(32),CLOUDFLARE_FREE_TIER_CONFIRMED:"true",ARK_API_KEY:"dummy-not-real-ark-key",ARK_LIMIT_400000_CONFIRMED:"true"};
function fixture(t,vars={}){
 const {DB,close}=createDB(":memory:");t.after(close);
 const env={...envKeys,DB,...vars};
 return {DB,env,call:async(name,args,fetcher=()=>{throw Error("unexpected external request")})=>(await monitoredMcp(new Request("https://test.invalid/mcp",{method:"POST",headers:{"x-solar-verified-owner":"test"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:name==="list"?"tools/list":"tools/call",params:{name,arguments:args}})}),env,fetcher)).json()};
}
const answer=()=>Response.json({candidates:[{content:{parts:[{text:"private test answer"}]}}],usageMetadata:{promptTokenCount:4,candidatesTokenCount:2}});
const payload=r=>JSON.parse(r.result.content[0].text);
test("57 tiered routes; default stable, explicit comma list/all, invalid fails closed",async t=>{
 const {call,env}=fixture(t);
 assert.equal(Object.keys(routes).length,57);assert.equal(Object.values(routes).filter(r=>r.tier==="stable").length,6);
 assert.deepEqual([...enabledTiers({})],["stable"]);
 assert.deepEqual([...enabledTiers({MCP_ENABLED_TIERS:"stable, flaky"})],["stable","flaky"]);
 assert.equal(enabledTiers({MCP_ENABLED_TIERS:"all"}).size,3);
 assert.equal(enabledTiers({MCP_ENABLED_TIERS:"stable,unknown"}).size,0);
 assert.equal((await call("list")).result.tools.length,4);
 assert.deepEqual((await call("list")).result.tools.map(t=>t.name),["ask_model","cross_check","models_status","model_workflow"]);
 const st=payload(await call("models_status",{}));
 assert.equal(Object.values(st).filter(x=>x?.tier==="stable").length,6);
 assert.equal(st.doubao,undefined);
 const all=payload(await call("models_status",{include_disabled:true}));
 assert.equal(all.doubao.state,"disabled_by_tier");assert.equal(all.doubao.configured,true);assert.equal(all.doubao.ready,false);
 assert.equal(Object.keys(routeStatuses(env)).length,57);
 let n=0;const f=()=>{n++;throw Error("must not dispatch")};
 assert.equal((await call("ask_model",{model:"doubao",prompt:"test"},f)).result.isError,true);
 assert.equal((await call("gemini_ask",{prompt:"test"},f)).result.isError,true);assert.equal(n,0);
});
test("legacy tools are explicit and tier-filtered; all gives 44 free aliases plus 3 core, never public paid aliases",async t=>{
 const a=fixture(t,{MCP_LEGACY_PER_MODEL_TOOLS:"true"});assert.equal((await a.call("list")).result.tools.length,10);
 const b=fixture(t,{MCP_LEGACY_PER_MODEL_TOOLS:"true",MCP_ENABLED_TIERS:"all"});const names=(await b.call("list")).result.tools.map(t=>t.name);assert.equal(names.length,48);assert.ok(!names.includes("sf_glm_ask"));
 assert.equal(payload(await a.call("gemini_ask",{prompt:"test"},answer)).answer,"private test answer");
});
test("ask_model validates provider, model, prompt and unknown fields before network",async t=>{
 const {call}=fixture(t);let n=0;const f=()=>{n++;return answer()};
 for(const args of [{model:"unknown",prompt:"x"},{model:"gemini",provider:"groq",prompt:"x"},{model:"gemini",prompt:" "},{model:"gemini",prompt:1},{model:"gemini",prompt:"x",max_tokens:8},{model:"gemini",prompt:"x".repeat(2000001)},{model:"gemini",prompt:"x",provider:48}])assert.equal((await call("ask_model",args,f)).error.code,-32602);
 assert.equal(n,0);
 assert.equal(payload(await call("ask_model",{model:"gemini-3.5-flash-lite",provider:"gemini",prompt:"x"},f)).answer,"private test answer");assert.equal(n,1);
});
test("cross_check rejects invalid counts, duplicate models and disabled targets without network",async t=>{
 const {call}=fixture(t);let n=0;const f=()=>{n++;return answer()};
 for(const args of [{prompt:"x",max_models:65},{prompt:"x",max_models:1},{prompt:"x",max_models:2.5},{prompt:"x",targets:["qwen_38","qwen_38"]},{prompt:"x",targets:["gemini","doubao"]},{prompt:"x",targets:["gemini"]},{prompt:"x",targets:["gemini","nim_bolt","qwen_38"],max_models:2},{prompt:"x",targets:"gemini"},{prompt:"x",extra:true}])assert.equal((await call("cross_check",args,f)).error.code,-32602);
 assert.equal(n,0);
});
test("cross_check executes different providers concurrently and records per-route metadata, no prompt/answer",async t=>{
 const {call,DB,env}=fixture(t);
 let count=0,release;const gate=new Promise(r=>release=r);
 const f=async u=>{count++;if(count===2)release();await gate;return u.includes("googleapis")?answer():Response.json({choices:[{message:{content:"other private answer"}}],usage:{prompt_tokens:3,completion_tokens:1}})};
 const result=payload(await call("cross_check",{prompt:"never store this test prompt",targets:["gemini","qwen_38"]},f));
 assert.equal(result.results.length,2);assert.ok(result.results.every(r=>r.status==="ok"));assert.equal(count,2);
 const snap=await(await monitorSnapshot(new Request("https://test.invalid/api/monitor",{headers:{"x-solar-verified-owner":"test"}}),env)).json();
 assert.equal(snap.events.length,2);assert.equal(snap.stats.calls,2);
 const raw=JSON.stringify(await DB.prepare("SELECT * FROM mcp_invocations").bind().all());
 assert.ok(!raw.includes("never store"));assert.ok(!raw.includes("private answer"));assert.ok(!raw.includes(env.GEMINI_API_KEY));
});
test("default cross_check uses two distinct providers; explicit wider selection is accepted",async t=>{
 const {call}=fixture(t);
 const worked=async u=>u.includes("googleapis")?answer():u.includes("nvidia")?Response.json({model:routes.nim_bolt.model,choices:[{message:{content:"ok"}}]}):u.includes("groq")?Response.json({choices:[{message:{content:"ok"}}]}):Response.json({success:true,result:{response:"ok"}});
 for(const max of [undefined,3,4]){
  const args={prompt:"x",...(max?{max_models:max}:{})},r=payload(await call("cross_check",args,worked));
  assert.equal(r.results.length,max??2);assert.equal(new Set(r.results.map(x=>x.provider)).size,max??2);
 }
});
test("429/401/403/404 trigger immediate cooldown, no extra requests; status and expiry",async t=>{
 for(const [code,ms,label] of [[429,600000,"rate_limited"],[401,21600000,"auth_error"],[403,21600000,"auth_error"],[404,86400000,"not_found"]]){
  const {call,DB}=fixture(t);const start=Date.now();let sent=0;
  const args={model:"gemini",prompt:"x"};
  const bad=()=>{sent++;return new Response("private upstream error",{status:code})};
  assert.equal((await call("ask_model",args,bad)).result.isError,true);
  const h=(await readRouteHealth(DB))[providerHealthKey("gemini","gemini")];assert.equal(h.last_status,label);assert.equal(h.last_error_code,code);assert.ok(h.cooldown_until>=start+ms&&h.cooldown_until<=Date.now()+ms);
  const blocked=await call("ask_model",args,bad);assert.equal(blocked.result.isError,true);assert.match(blocked.result.content[0].text,/route_cooldown.*剩余/);assert.equal(sent,1);
  assert.equal(payload(await call("models_status",{})).gemini.state,"cooldown");
  await DB.prepare("UPDATE route_health SET cooldown_until=? WHERE route_id=?").bind(Date.now()-1,providerHealthKey("gemini","gemini")).run();
  assert.equal(payload(await call("ask_model",args,answer)).answer,"private test answer");
  const recovered=(await readRouteHealth(DB))[providerHealthKey("gemini","gemini")];assert.equal(recovered.consecutive_failures,0);assert.equal(recovered.cooldown_until,0);assert.equal(recovered.last_status,"ok");
 }
});
test("three 5xx/timeout failures atomically increment, block 30 min; concurrent failures do not lose updates",async t=>{
 const {call,DB}=fixture(t);let sent=0;
 const args={model:"gemini",prompt:"x"},f=()=>{sent++;if(sent===2)throw Error("mock timeout private");return new Response("bad",{status:503})};
 for(let i=0;i<3;i++)assert.equal((await call("ask_model",args,f)).result.isError,true);
 assert.equal((await readRouteHealth(DB))[providerHealthKey("gemini","gemini")].consecutive_failures,3);assert.ok((await readRouteHealth(DB))[providerHealthKey("gemini","gemini")].cooldown_until>Date.now()+1790000);
 await call("ask_model",args,f);assert.equal(sent,3);
 await Promise.all(Array.from({length:3},()=>recordRouteOutcome(DB,"qwen_38",503,false)));
 assert.equal((await readRouteHealth(DB)).qwen_38.consecutive_failures,3);
 assert.ok((await readRouteHealth(DB)).qwen_38.cooldown_until>Date.now()+1790000);
});
test("cross_check skips cooling routes and refuses explicitly cooling target",async t=>{
 const {call,DB}=fixture(t);
 await recordRouteOutcome(DB,providerHealthKey("gemini","gemini"),429,false);
 let n=0;let f=()=>{n++;throw Error("unexpected")};
 assert.equal((await call("cross_check",{prompt:"x",targets:["gemini","qwen_38"]},f)).error.code,-32602);assert.equal(n,0);
});
test("health records never hold credentials, prompt, response or provider error bodies",async t=>{
 const {call,DB}=fixture(t);
 await call("ask_model",{model:"gemini",prompt:"private prompt"},()=>new Response("private body",{status:429}));
 const serialized=JSON.stringify(await DB.prepare("SELECT * FROM route_health").bind().all());
 assert.ok(!serialized.includes("private"));assert.ok(!serialized.includes(envKeys.GEMINI_API_KEY));
});
test("manual smoke internal mode enforces eight output tokens for every stable adapter",async t=>{
 const {call}=fixture(t,{INTERNAL_SMOKE_MAX_TOKENS:8,SILICONFLOW_API_KEY:"sk-synthetic-test-key",SILICONFLOW_FREE_CONFIRMED:"true"});
 for(const id of Object.values(routes).filter(r=>r.tier==="stable").map(r=>r.id)){
  let calls=0;
  const r=await call("ask_model",{model:id,prompt:"Reply with OK only"},async(url,init)=>{
   calls++;const p=JSON.parse(init.body);assert.equal(p.max_tokens??p.max_completion_tokens??p.generationConfig?.maxOutputTokens,8);
   if(url.includes("googleapis"))return answer();
   if(url.includes("cloudflare"))return Response.json({success:true,result:{response:"OK"}});
   return Response.json({model:routes[id].model,choices:[{message:{content:"OK"},finish_reason:"stop"}]});
  });assert.equal(calls,1);assert.equal(r.result.isError,undefined);
 }
});

test("redirects are never followed to another endpoint or provider",async t=>{
 const {call}=fixture(t);let n=0;
 const r=await call("ask_model",{model:"gemini",prompt:"test"},async(url,init)=>{n++;assert.equal(init.redirect,"manual");return new Response(null,{status:302,headers:{Location:"https://unexpected.invalid/paid"}})});
 assert.equal(r.result.isError,true);assert.equal(n,1);
});

test("monitored production transport fails closed when persistent DB binding is missing",async()=>{
 let n=0;
 const response=await monitoredMcp(new Request("https://test.invalid/mcp",{method:"POST",headers:{"x-solar-verified-owner":"test"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"ask_model",arguments:{model:"gemini",prompt:"test"}}})}),envKeys,()=>{n++;return answer()});
 assert.equal((await response.json()).result.isError,true);assert.equal(n,0);
});
test("MCP auto and cross-check avoid failed routes, explicit targets stay pinned",async t=>{
 const {call,DB}=fixture(t);
 await recordRouteOutcome(DB,providerHealthKey("gemini","gemini"),200,true);
 await recordRouteOutcome(DB,providerHealthKey("cf_llama_33","cloudflare"),503,false);
 await recordRouteOutcome(DB,providerHealthKey("gpt_oss_20b","groq"),429,false);
 const f=async u=>u.includes("googleapis")?answer():Response.json({choices:[{message:{content:"ok"}}]});
 const one=payload(await call("ask_model",{model:"auto",prompt:"x"},f));
 assert.equal(one.model,routes.gemini.model);
 const two=payload(await call("cross_check",{prompt:"x"},f));
 assert.deepEqual(two.results.map(x=>x.route_id),["gemini","qwen_38"]);
 let n=0;const blocked=await call("ask_model",{model:"gpt_oss_20b",prompt:"x"},()=>{n++;return answer()});
 assert.ok(blocked.result.isError);assert.equal(n,0);
});
test("MCP automatic calls fail closed when only paid backups remain",async t=>{
 const {call}=fixture(t,{MCP_ENABLED_TIERS:"experimental",SILICONFLOW_API_KEY:"sk-testonlyfake123",SILICONFLOW_PAID_CONFIRMED:"true",SILICONFLOW_FREE_CONFIRMED:"true"});
 let n=0;const f=()=>{n++;return answer()};
 assert.ok((await call("ask_model",{model:"auto",prompt:"x"},f)).result.isError);
 assert.ok((await call("cross_check",{prompt:"x"},f)).result.isError);
 assert.equal(n,0);
});
test("TackleKey opt-in dispatch and monitoring use the real provider; different models at same provider can cross-check",async t=>{
 const {call,env}=fixture(t,{TACKLEKEY_API_KEY:'sk-synthetic-test-only-key',TACKLEKEY_CONFIRMED:'true',TACKLEKEY_VERIFIED_IDS:['amd_qwen4','cf_llama_33'],MCP_ENABLED_TIERS:'all'});
 let calls=0;
 const testFetch=async(url,init)=>{
  calls++;assert.equal(url,'https://api.tacklekey.com/v1/chat/completions');
  const {model}=JSON.parse(init.body);assert.ok(['qwen/qwen4-35b-a3b','meta-llama/llama-3.3-70b-instruct'].includes(model));
  return Response.json({model,choices:[{message:{content:'OK.'}}],usage:{prompt_tokens:4,completion_tokens:2}});
 };
 const answer=payload(await call("ask_model",{model:'qwen/qwen4-35b-a3b',provider:'tacklekey',prompt:'x'},testFetch));
 assert.equal(answer.provider,'TackleKey');assert.equal(answer.answer,'OK.');assert.equal(calls,1);
 const status=payload(await call('models_status',{})).amd_qwen4;
 assert.equal(status.provider_id,'tacklekey');
 const checked=payload(await call('cross_check',{prompt:'x',targets:['amd_qwen4','cf_llama_33']},testFetch));
 assert.equal(checked.results.length,2);assert.ok(checked.results.every(r=>r.status==='ok'));assert.equal(calls,3);
 const snap=await(await monitorSnapshot(new Request("https://test.invalid/api/monitor",{headers:{"x-solar-verified-owner":"test"}}),env)).json();
 assert.equal(snap.events[0].provider,'TackleKey');assert.equal(Number(snap.events[0].dispatched),1);
});


test("long prompt passes intact and single explicit media sends only once to supported model",async t=>{
 const {call}=fixture(t,{SOLAR_LOCAL_QUOTAS:"off"});
 const long="一段长文本".repeat(15000);
 let sent=0;
 let result=payload(await call("ask_model",{model:"gemini",prompt:long},async(url,init)=>{
  sent++;assert.equal(JSON.parse(init.body).contents[0].parts[0].text,long);return answer();
 }));
 assert.equal(result.answer,"private test answer");assert.equal(sent,1);
 const media={mime_type:"image/png",data:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXRsAAAAASUVORK5CYII="};
 result=await call("ask_model",{model:"gemini",prompt:"synthetic media",media},()=>{throw Error("must not dispatch without consent")});
 assert.equal(result.error.code,-32602);
 result=payload(await call("ask_model",{model:"gemini",prompt:"synthetic media",media,allow_media:true},async(url,init)=>{
  if(url.includes("countTokens"))return Response.json({totalTokens:16});
  sent++;assert.equal(JSON.parse(init.body).contents[0].parts[1].inlineData.data,media.data);return answer();
 }));
 assert.equal(result.answer,"private test answer");assert.equal(sent,2);
});

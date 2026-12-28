import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {monitoredMcp,monitorSnapshot,monitorModels} from "./mcp-monitor.mjs";
const migration=readFileSync(new URL("../drizzle/0000_mcp_invocation_monitor.sql",import.meta.url),"utf8").replaceAll("--> statement-breakpoint","");
function fixture(){
 const sqlite=new DatabaseSync(":memory:");sqlite.exec(migration);sqlite.exec(readFileSync(new URL("../drizzle/0002_route_health.sql",import.meta.url),"utf8"));sqlite.exec(readFileSync(new URL("../drizzle/0003_route_preferences.sql",import.meta.url),"utf8"));sqlite.exec(readFileSync(new URL("../drizzle/0004_daily_route_budgets.sql",import.meta.url),"utf8"));sqlite.exec(readFileSync(new URL("../drizzle/0005_client_display.sql",import.meta.url),"utf8"));
 const DB={prepare(sql){return{bind(...params){return{async run(){return sqlite.prepare(sql).run(...params)},async all(){return{results:sqlite.prepare(sql).all(...params)}},sql,params}}}},async batch(statements){return Promise.all(statements.map(s=>s.sql.trim().startsWith("SELECT")?s.all():s.run()))}};
 return {sqlite,env:{DB,MCP_ENABLED_TIERS:"all",MCP_LEGACY_PER_MODEL_TOOLS:"true",GEMINI_API_KEY:"dummy-local-key",GEMINI_FREE_TIER_CONFIRMED:"true"}};
}
const req=(name,user="owner",prompt="dummy secret prompt NEVER STORE")=>new Request("https://site.invalid/mcp",{method:"POST",headers:user?{"x-solar-verified-owner":user}:{},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:{prompt}}})});
const snap=(env,user="owner")=>monitorSnapshot(new Request("https://site.invalid/api/monitor",{headers:user?{"x-solar-verified-owner":user}:{}}),env);
test("all 48 planets configured metadata, no model request from snapshot",async()=>{const {env}=fixture();assert.equal(monitorModels(env).length,48);const r=await snap(env);assert.equal(r.status,200);const d=await r.json();assert.equal(d.events.length,0);assert.equal(d.stats.calls,0);assert.equal(d.models.length,48)});
test("real inference is visible mid-flight and retained with token counts, never prompt/answer",async()=>{const {env,sqlite}=fixture();let release;const gate=new Promise(r=>release=r);let entered;const inFlight=new Promise(r=>entered=r);const run=monitoredMcp(req("gemini_ask"),env,async()=>{entered();await gate;return Response.json({candidates:[{content:{parts:[{text:"private response NEVER STORE"}]}}],usageMetadata:{promptTokenCount:12,candidatesTokenCount:7}})});await inFlight;const during=await (await snap(env)).json();assert.equal(during.events[0].state,"running");assert.equal(during.events[0].dispatched,1);release();await run;const after=await(await snap(env)).json();assert.equal(after.events[0].state,"success");assert.equal(after.stats.calls,1);assert.equal(after.stats.success,1);assert.equal(after.stats.inputTokens,12);assert.equal(after.stats.outputTokens,7);assert.equal(after.events[0].cost_usd,null);const row=JSON.stringify(sqlite.prepare("select * from mcp_invocations").all());assert.ok(!row.includes("NEVER STORE"));assert.ok(!row.includes("dummy-local-key"));assert.ok(!row.includes('owner'));});
test("missing key is blocked, zero outbound API calls, response remains unchanged",async()=>{const {env}=fixture();let sent=0;const r=await monitoredMcp(req("gemini_ask"),{...env,GEMINI_API_KEY:""},async()=>{sent++;throw Error("unexpected")});assert.equal(sent,0);assert.equal((await r.json()).result.isError,true);const snapData=await(await snap(env)).json();assert.equal(snapData.events[0].state,"blocked");assert.equal(snapData.stats.calls,0);assert.equal(snapData.stats.blocked,1)});
test("upstream HTTP 429 recorded without storing error response",async()=>{const {env,sqlite}=fixture();const r=await monitoredMcp(req("gemini_ask"),env,async()=>new Response("PRIVATE_UPSTREAM_BODY",{status:429}));assert.equal((await r.json()).result.isError,true);const d=await(await snap(env)).json();assert.equal(d.events[0].state,"error");assert.equal(d.events[0].http_status,429);assert.equal(d.events[0].error_code,"HTTP_429");assert.ok(!JSON.stringify(sqlite.prepare("select * from mcp_invocations").all()).includes("PRIVATE_UPSTREAM_BODY"))});
test("status and unknown tools never create records; unauthenticated read denied; scopes isolated",async()=>{const {env}=fixture();await monitoredMcp(req("models_status","owner",undefined),env);await monitoredMcp(req("evil_ask"),env);await monitoredMcp(req("gemini_ask","another"),env,async()=>Response.json({candidates:[{content:{parts:[{text:"ok"}]}}]}));assert.equal((await snap(env,"")).status,401);assert.equal((await(await snap(env)).json()).events.length,0);assert.equal((await(await snap(env,"another")).json()).events.length,1)});
test("DB outage fails closed before actual MCP call",async()=>{const {env}=fixture();const broken={...env,DB:{prepare(){throw Error("db down")}}};let n=0;const r=await monitoredMcp(req("gemini_ask"),broken,async()=>{n++;return Response.json({candidates:[{content:{parts:[{text:"MCP_OK"}]}}]})});assert.equal(n,0);assert.equal(r.status,503);assert.equal((await snap(broken)).status,503)});

test("Cloudflare dispatch is logged as direct provider",async()=>{const {env}=fixture();const cf={...env,CLOUDFLARE_ACCOUNT_ID:"00000000000000000000000000000000",CLOUDFLARE_API_TOKEN:"mock-token-never-real-0000000000",CLOUDFLARE_FREE_TIER_CONFIRMED:"true"};await monitoredMcp(req("cf_qwen_coder_ask"),cf,async()=>Response.json({success:true,result:{response:"test",usage:{prompt_tokens:8,completion_tokens:3}}}));const data=await(await snap(cf)).json();assert.equal(data.stats.calls,1);assert.equal(data.events[0].provider,"Cloudflare Workers AI");assert.equal(data.events[0].input_tokens,8);assert.equal(data.events[0].state,"success");});

test("AMD DeepSeek is recorded as its own direct provider; no prompt or key is stored",async()=>{
 const {env,sqlite}=fixture();const amd={...env,AMD_API_KEY:"rc-test-only-not-real",AMD_FREE_TIER_CONFIRMED:"true"};
 await monitoredMcp(req("deepseek_ask"),amd,async()=>Response.json({model:"DeepSeek-V4.1-Flash",choices:[{message:{content:"PRIVATE_MODEL_RESULT"}}],usage:{prompt_tokens:4,completion_tokens:2}}));
 const d=await(await snap(amd)).json(),event=d.events[0];assert.equal(event.provider,"AMD Radeon Cloud");assert.equal(event.model,"DeepSeek-V4.1-Flash");assert.equal(event.state,"success");assert.equal(event.cost_usd,0);assert.equal(d.stats.calls,1);
 const row=JSON.stringify(sqlite.prepare("select * from mcp_invocations").all());assert.ok(!row.includes("NEVER STORE"));assert.ok(!row.includes("PRIVATE_MODEL_RESULT"));assert.ok(!row.includes(amd.AMD_API_KEY));
});

test("rerouted Gemma and GLM use actual providers, preserve history and new AMD Flash identifier",async()=>{
 const {env}=fixture(),a={...env,AMD_API_KEY:"rc-test-only-not-real",AMD_FREE_TIER_CONFIRMED:"true",CLOUDFLARE_ACCOUNT_ID:"0".repeat(32),CLOUDFLARE_API_TOKEN:"mock-token-never-real-0000000000",CLOUDFLARE_FREE_TIER_CONFIRMED:"true"};
 const models=monitorModels(a);
 assert.equal(models.find(x=>x.tool==="gemma_4").provider,"AMD Radeon Cloud");
 assert.equal(models.find(x=>x.tool==="glm_47_flash").provider,"Cloudflare Workers AI");
 assert.equal(models.find(x=>x.tool==="amd_glm_53_flash").model,"GLM-5.3-Flash");
 assert.equal(models.find(x=>x.tool==="glm_53").provider,"OpenRouter");
 await monitoredMcp(req("gemma_4_ask"),a,async()=>Response.json({model:"self-dploy/Gemma-4-31B-IT",choices:[{message:{content:"ok"}}]}));
 await monitoredMcp(req("glm_47_flash_ask"),a,async()=>Response.json({success:true,result:{response:"ok"}}));
 const d=await(await snap(a)).json();assert.equal(d.stats.calls,2);assert.equal(d.stats.success,2);
});
test("NIM official direct and OpenRouter routes retain independent metadata; no secrets or text",async()=>{
 const {env,sqlite}=fixture(),n={...env,NVIDIA_API_KEY:"nvapi-test-only-not-real-key",NVIDIA_DIRECT_FREE_CONFIRMED:"true"};
 const m=monitorModels(n);assert.equal(m.find(x=>x.tool==="nim_ultra").provider,"NVIDIA NIM");assert.equal(m.find(x=>x.tool==="nemotron_ultra").provider,"OpenRouter");
 const r=await monitoredMcp(req("nim_bolt_ask"),n,()=>Response.json({model:"nvidia/nemotron-3.5-bolt-e4b",choices:[{message:{content:"PRIVATE_OUTPUT"}}],usage:{prompt_tokens:3,completion_tokens:4}}));
 assert.equal((await r.json()).result.isError,undefined);
 const data=await(await snap(n)).json();assert.equal(data.events[0].provider,"NVIDIA NIM");assert.equal(data.events[0].state,"success");assert.equal(data.events[0].cost_usd,null);assert.equal(data.events[0].dispatched,1);
 const raw=JSON.stringify(sqlite.prepare("select * from mcp_invocations").all());assert.ok(!raw.includes("NEVER STORE"));assert.ok(!raw.includes("PRIVATE_OUTPUT"));assert.ok(!raw.includes(n.NVIDIA_API_KEY));
});
test("new AMD model catalog precheck is not counted as inference",async()=>{
 const {env}=fixture(),n={...env,AMD_API_KEY:"rc-test-only-not-real",AMD_FREE_TIER_CONFIRMED:"true"};let calls=0;
 const r=await monitoredMcp(req("amd_qwen4_ask"),n,async url=>{calls++;assert.ok(url.endsWith("/models"));return Response.json({data:[]})});
 assert.equal((await r.json()).result.isError,true);assert.equal(calls,1);const d=await(await snap(n)).json();assert.equal(d.stats.calls,0);assert.equal(d.events[0].state,"blocked");assert.equal(d.events[0].provider,"AMD Radeon Cloud");
});

test("NIM invalid stream saves only allowlisted diagnostic, never reasoning or upstream model identity",async()=>{
 const {env,sqlite}=fixture();const n={...env,NVIDIA_API_KEY:"nvapi-synthetic-key-not-real",NVIDIA_DIRECT_FREE_CONFIRMED:"true"};
 const r=await monitoredMcp(req("nim_super_vl_ask"),n,async()=>new Response("data: "+JSON.stringify({model:"nvidia/nemotron-3.5-super-vl-120b-a12b",choices:[{delta:{reasoning_content:"secret reasoning"},finish_reason:"stop"}]})+"\n\ndata: [DONE]\n\n",{headers:{"Content-Type":"text/event-stream"}}));
 assert.match(JSON.stringify(await r.json()),/NIM_DIAGNOSTIC=EMPTY_ANSWER/);
 const row=sqlite.prepare("SELECT error_code FROM mcp_invocations").get();assert.equal(row.error_code,"NIM_EMPTY_ANSWER");
 assert.doesNotMatch(JSON.stringify(sqlite.prepare("SELECT * FROM mcp_invocations").all()),/secret reasoning|NEVER STORE|nvapi-synthetic/);
});

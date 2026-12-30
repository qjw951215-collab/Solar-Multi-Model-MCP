import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {monitoredProviderProbe,monitoredMcp,monitorSnapshot,monitorModels,quotaSnapshot,resetMonitorFailures,beijingDayStart} from "./mcp-monitor.mjs";
import {schema as sfSchema} from "./siliconflow.mjs";
const migration=readFileSync(new URL("../drizzle/0000_mcp_invocation_monitor.sql",import.meta.url),"utf8").replaceAll("--> statement-breakpoint","");
function fixture(){
 const sqlite=new DatabaseSync(":memory:");sqlite.exec(migration);sqlite.exec(readFileSync(new URL("../drizzle/0002_route_health.sql",import.meta.url),"utf8"));sqlite.exec(readFileSync(new URL("../drizzle/0003_route_preferences.sql",import.meta.url),"utf8"));sqlite.exec(readFileSync(new URL("../drizzle/0004_daily_route_budgets.sql",import.meta.url),"utf8"));sqlite.exec(readFileSync(new URL("../drizzle/0005_client_display.sql",import.meta.url),"utf8"));sqlite.exec(readFileSync(new URL("../drizzle/0006_monitor_indexes.sql",import.meta.url),"utf8"));sqlite.exec(readFileSync(new URL("../drizzle/0007_siri_preferences.sql",import.meta.url),"utf8"));sqlite.exec(readFileSync(new URL("../drizzle/0008_official_quota_snapshots.sql",import.meta.url),"utf8"));
 sqlite.exec(readFileSync(new URL("../drizzle/0009_monitor_failure_reset.sql",import.meta.url),"utf8"));
 const queries=[];
 const DB={prepare(sql){queries.push(sql);return{bind(...params){return{async run(){return sqlite.prepare(sql).run(...params)},async all(){return{results:sqlite.prepare(sql).all(...params)}},sql,params}}}},async batch(statements){return Promise.all(statements.map(s=>s.sql.trim().startsWith("SELECT")?s.all():s.run()))}};
 return {sqlite,queries,env:{DB,MCP_ENABLED_TIERS:"all",MCP_LEGACY_PER_MODEL_TOOLS:"true",GEMINI_API_KEY:"dummy-local-key",GEMINI_FREE_TIER_CONFIRMED:"true"}};
}
const req=(name,user="owner",prompt="dummy secret prompt NEVER STORE")=>new Request("https://site.invalid/mcp",{method:"POST",headers:user?{"x-solar-verified-owner":user}:{},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:{prompt}}})});
const snap=(env,user="owner",view="")=>monitorSnapshot(new Request("https://site.invalid/api/monitor"+(view?"?view="+view:""),{headers:user?{"x-solar-verified-owner":user}:{}}),env);
test("all 53 planets configured metadata, no model request from snapshot",async()=>{const {env}=fixture();assert.equal(monitorModels(env).length,53);const r=await snap(env);assert.equal(r.status,200);const d=await r.json();assert.equal(d.events.length,0);assert.equal(d.stats.calls,0);assert.equal(d.models.length,53)});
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
 const r=await monitoredMcp(req("nim_bolt_ask"),n,()=>Response.json({model:"nvidia/nemotron-3.5-bolt-e4b",choices:[{message:{content:"PRIVATE_OUTPUT"},finish_reason:"stop"}],usage:{prompt_tokens:3,completion_tokens:4}}));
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

test("failed upstream precheck is distinguishable from local block; body and credential never logged",async()=>{
 const {env,sqlite}=fixture(),n={...env,AMD_API_KEY:"rc-precheck-http-synthetic-only-key",AMD_FREE_TIER_CONFIRMED:"true"};let calls=0;
 const r=await monitoredMcp(req("amd_qwen4_ask"),n,async url=>{calls++;assert.ok(url.endsWith("/models"));return new Response("PRIVATE_PRECHECK_BODY",{status:429})});
 assert.equal((await r.json()).result.isError,true);assert.equal(calls,1);
 const d=await(await snap(n)).json(),e=d.events[0];assert.equal(d.stats.calls,0);assert.equal(d.stats.blocked,1);
 assert.equal(e.dispatched,0);assert.equal(e.state,"blocked");assert.equal(e.http_status,429);assert.equal(e.error_code,"PRECHECK_HTTP_429");
 assert.doesNotMatch(JSON.stringify(sqlite.prepare("SELECT * FROM mcp_invocations").all()),/PRIVATE_PRECHECK_BODY|precheck-http-synthetic|NEVER STORE/);
});
test("precheck network failure is not an inference; no error message is stored",async()=>{
 const {env,sqlite}=fixture(),n={...env,AMD_API_KEY:"rc-precheck-network-test-only-key",AMD_FREE_TIER_CONFIRMED:"true"};
 await monitoredMcp(req("amd_qwen4_ask"),n,async()=>{throw Error("PRIVATE_NETWORK_ERROR")});
 const d=await(await snap(n)).json(),e=d.events[0];assert.equal(d.stats.calls,0);assert.equal(e.state,"blocked");assert.equal(e.error_code,"PRECHECK_NETWORK_ERROR");assert.equal(e.http_status,null);assert.doesNotMatch(JSON.stringify(sqlite.prepare("SELECT * FROM mcp_invocations").all()),/PRIVATE_NETWORK_ERROR/);
});
test("older real active call remains visible after newer same-model call completes; live poll queries metadata only",async()=>{
 const {env,queries}=fixture();let release,entered;const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r);
 const ok=()=>Response.json({candidates:[{content:{parts:[{text:"PRIVATE MODEL ANSWER"}]}}],usageMetadata:{promptTokenCount:2,candidatesTokenCount:2}});
 const first=monitoredMcp(req("gemini_ask"),env,async()=>{entered();await gate;return ok();},undefined,"chatgpt");await started;
 try{
  await new Promise(r=>setTimeout(r,5));await monitoredMcp(req("gemini_ask"),env,async()=>ok(),undefined,"gemini");
  queries.length=0;const live=await(await snap(env,"owner","live")).json();
  assert.equal(live.view,"live");assert.equal(live.models,undefined);assert.equal(live.stats,undefined);assert.equal(live.activeEvents.length,1);
  assert.equal(live.activeEvents[0].state,"running");assert.equal(live.activeEvents[0].client_family,"chatgpt");
  assert.equal(live.recentCompleted.state,"success");assert.equal(live.recentCompleted.client_family,"gemini");assert.notEqual(live.activeEvents[0].id,live.recentCompleted.id);
  assert.ok(queries.length>=4);assert.ok(queries.every(q=>/^SELECT/.test(q)&&(/mcp_invocations|mcp_client_display|route_health/.test(q)||q==="SELECT provider,updated_at FROM solar_provider_settings WHERE provider IN ('aihubmix','tacklekey') ORDER BY provider")));assert.ok(!queries.some(q=>/row_number|SUM\(|route_daily|ciphertext|\biv\b/i.test(q)));
  const summary=await(await snap(env,"owner","summary")).json();assert.equal(summary.latest.find(e=>e.tool==="gemini_ask").state,"success");assert.equal(summary.activeEvents.length,1);
  assert.equal(summary.activeEvents[0].id,live.activeEvents[0].id);
 }finally{release();await first;}
 const done=await(await snap(env,"owner","live")).json();assert.equal(done.activeEvents.length,0);assert.equal(done.recentCompleted.state,"success");assert.equal(done.recentCompleted.client_family,"chatgpt");assert.doesNotMatch(JSON.stringify(done),/PRIVATE MODEL ANSWER|NEVER STORE/);
});
test("live health revision follows recovery and deletion without rewriting invocation history",async()=>{
 const {env,sqlite}=fixture(),now=Date.now();
 const put=sqlite.prepare("INSERT OR REPLACE INTO route_health(route_id,consecutive_failures,last_status,last_error_code,cooldown_until,updated_at) VALUES(?,?,?,?,?,?)");
 put.run("gemini@gemini",1,"rate_limited",429,now+300000,now);
 const before=await(await snap(env,"owner","summary")).json();
 assert.equal(before.healthRevision,(await(await snap(env,"owner","live")).json()).healthRevision);
 put.run("gemini@gemini",0,"ok",null,0,now);
 const live=await(await snap(env,"owner","live")).json();
 assert.notEqual(live.healthRevision,before.healthRevision);
 assert.equal(live.models,undefined);assert.equal(live.stats,undefined);
 const recovered=await(await snap(env,"owner","summary")).json();
 assert.equal(recovered.healthRevision,live.healthRevision);
 assert.equal(recovered.models.find(m=>m.tool==="gemini").health.last_status,"ok");
 assert.deepEqual(recovered.events,before.events);
 sqlite.prepare("DELETE FROM route_health WHERE route_id=?").run("gemini@gemini");
 assert.notEqual((await(await snap(env,"owner","live")).json()).healthRevision,live.healthRevision);
});
test("summary has bounded recent history, legacy full snapshot preserved, short completion in live feed",async()=>{
 const {env,sqlite}=fixture(),now=Date.now();
 const scope=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("mcp-monitor-v1:owner"))),b=>b.toString(16).padStart(2,"0")).join("");
 const insert=sqlite.prepare("INSERT INTO mcp_invocations(id,scope,tool,model,provider,state,started_at,updated_at,dispatched) VALUES(?,?,?,?,?,?,?,?,?)");
 for(let i=0;i<20;i++)insert.run("history"+i,scope,"gemini_ask","gemini-3.5-flash-lite","Google AI Studio","success",now-180000-i,now-180000-i,1);
 insert.run("instant",scope,"gemini_ask","gemini-3.5-flash-lite","Google AI Studio","success",now-2,now-1,1);
 const hist=await(await snap(env)).json(),summary=await(await snap(env,"owner","summary")).json(),live=await(await snap(env,"owner","live")).json();
 assert.equal(hist.events.length,21);assert.equal(hist.historyIncluded,true);assert.equal(summary.events.length,12);assert.equal(summary.historyIncluded,false);assert.equal(summary.stats.calls,21);
 assert.equal(summary.latest.find(e=>e.tool==="gemini_ask").id,"instant");
 assert.equal(live.events.length,1);assert.equal(live.events[0].id,"instant");assert.equal(live.recentCompleted.id,"instant");assert.deepEqual(live.activeEvents,[]);
 const external=await(await snap(env,"another","live")).json();assert.equal(external.recentCompleted,null);assert.equal(external.events.length,0);
 assert.equal((await snap(env,"","live")).status,401);
});
test("quota snapshot shows shared local CNY separately from unknown official SiliconFlow account allowance",async()=>{
 const {env,sqlite}=fixture(),sf={...env,SILICONFLOW_API_KEY:"sk-synthetic-only-test-key",SILICONFLOW_FREE_CONFIRMED:"true",SILICONFLOW_PAID_CONFIRMED:"true"};
 sqlite.exec(sfSchema);
 const day=new Date(Date.now()+28800000).toISOString().slice(0,10);
 sqlite.prepare("INSERT INTO solar_sf_cost(id,day,route,cost,pending) VALUES(?,?,?,?,?)").run("synthetic-charge",day,"sf_deepseek",200000,1);
 const r=await quotaSnapshot(new Request("https://site.invalid/api/quotas",{headers:{"x-solar-verified-owner":"owner"}}),sf,async()=>{throw Error("No outbound requests")});
 const q=(await r.json()).providers.find(p=>p.id==="siliconflow");assert.equal(q.officialRemaining,null);assert.equal(q.remaining,undefined);
 assert.equal(q.localPaidBudget.available,true);assert.equal(q.localPaidBudget.dayLeft,0.55);assert.equal(q.localPaidBudget.monthLeft,19.9);assert.equal(q.localPaidBudget.pending,1);
 const summary=await(await snap(sf,"owner","summary")).json();assert.equal(summary.siliconflow.dayLeft,q.localPaidBudget.dayLeft);assert.equal(summary.siliconflowBudgetAvailable,true);
 // Missing ledger in a fresh owner deployment means no local reservations,
 // not a reported official balance. An actual storage error remains unknown.
 sqlite.exec("DROP TABLE solar_sf_cost");
 const quotaReq=()=>new Request("https://site.invalid/api/quotas",{headers:{"x-solar-verified-owner":"owner"}});
 const fresh=await(await quotaSnapshot(quotaReq(),sf,async()=>{throw Error("No outbound requests")})).json();
 const f=fresh.providers.find(p=>p.id==="siliconflow");assert.equal(f.officialRemaining,null);assert.equal(f.localPaidBudget.dayLeft,.65);assert.equal(f.localPaidBudget.monthLeft,20);
 const broken={...sf,DB:{...sf.DB,prepare(sql){if(sql.includes("solar_sf_cost"))throw Error("synthetic storage outage");return sf.DB.prepare(sql);}}};
 const unknown=await(await quotaSnapshot(quotaReq(),broken,async()=>{throw Error("No outbound requests")})).json();
 assert.deepEqual(unknown.providers.find(p=>p.id==="siliconflow").localPaidBudget,{available:false});
});

test("Beijing daily failure checkpoint clears display without deleting history, costs, or other scope",async()=>{
 const {env,sqlite}=fixture();const request=new Request("https://site.invalid/api/failure-reset",{headers:{"x-solar-verified-owner":"owner"}});
 const other=new Request("https://site.invalid/api/failure-reset",{headers:{"x-solar-verified-owner":"other"}});
 assert.equal(beijingDayStart(Date.parse("2026-12-28T16:00:00Z")),Date.parse("2026-12-28T16:00:00Z"));
 assert.equal(beijingDayStart(Date.parse("2026-12-28T15:59:59Z")),Date.parse("2026-12-27T16:00:00Z"));
 await monitoredMcp(req("gemini_ask"),env,async()=>new Response("private",{status:429}));
 assert.equal((await (await snap(env)).json()).failureStats.count,1);
 assert.equal((await resetMonitorFailures(other,env,{confirm:true})).ok,true);
 assert.equal((await (await snap(env)).json()).failureStats.count,1);
 assert.equal((await resetMonitorFailures(request,env,{confirm:false})).ok,false);
 assert.equal((await resetMonitorFailures(request,env,{confirm:true})).ok,true);
 const after=await (await snap(env)).json();assert.equal(after.failureStats.count,0);assert.equal(after.stats.errors,1);assert.equal(after.todayStats.errors,1);assert.equal(after.events.length,1);
 assert.equal(sqlite.prepare("SELECT count(*) n FROM mcp_invocations").get().n,1);
 assert.equal((await resetMonitorFailures(new Request("https://site.invalid"),env,{confirm:true})).ok,false);
});

test("overview starts independent D1 reads without waiting for earlier reads",async()=>{
 const {env}=fixture(),db=env.DB,prepare=db.prepare.bind(db),started=[];
 let openPrefs,openRows,enteredPrefs,enteredRows;
 const prefsGate=new Promise(r=>openPrefs=r),rowsGate=new Promise(r=>openRows=r);
 const prefsStarted=new Promise(r=>enteredPrefs=r),rowsStarted=new Promise(r=>enteredRows=r);
 db.prepare=sql=>{
   const p=prepare(sql);return {...p,bind(...args){
     const stmt=p.bind(...args);return {...stmt,async all(){
       started.push(sql);
       if(sql.startsWith("SELECT route_id,enabled,tier_opt_in")){enteredPrefs();await prefsGate}
       if(sql.startsWith("SELECT id,tool,model,provider,state,")&&sql.includes("ORDER BY started_at DESC")){enteredRows();await rowsGate}
       return stmt.all();
     }};
   }};
 };
 const response=snap(env,"owner","summary");
 try{
   await prefsStarted;await Promise.resolve();
   assert.ok(started.some(q=>q.includes("FROM route_health")));
   assert.ok(started.some(q=>q.includes("FROM route_daily_usage")));
   assert.ok(started.some(q=>q.includes("FROM panel_preferences")));
   openPrefs();
   await rowsStarted;await Promise.resolve();
   assert.ok(started.some(q=>q.includes("FROM sf_balance_snapshot")));
   assert.ok(started.some(q=>q.includes("FROM siri_preferences")));
 }finally{openPrefs();openRows()}
 assert.equal((await response).status,200);
});

test("All providers with fresh metadata remain running regardless of elapsed duration; stale final outcomes unknown",async()=>{
 const {env,sqlite}=fixture(),now=Date.now();
 const scope=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("mcp-monitor-v1:owner"))),b=>b.toString(16).padStart(2,"0")).join("");
 const insert=sqlite.prepare("INSERT INTO mcp_invocations(id,scope,tool,model,provider,state,started_at,updated_at,dispatched) VALUES(?,?,?,?,?,?,?,?,?)");
 insert.run("long",scope,"claude_sonnet_56_ask","anthropic/claude-sonnet-5.6","TackleKey","running",now-3600000,now-10000,1);
 insert.run("expired-long",scope,"claude_sonnet_56_ask","anthropic/claude-sonnet-5.6","TackleKey","running",now-340000,now-340000,1);
 insert.run("other",scope,"gemini_ask","gemini-3.5-flash-lite","Google AI Studio","running",now-3600000,now-20000,1);
 const live=await(await snap(env,"owner","live")).json(),summary=await(await snap(env,"owner","summary")).json();
 assert.deepEqual(live.activeEvents.map(e=>e.id),["long","other"]);assert.deepEqual(summary.activeEvents.map(e=>e.id),["long","other"]);
 assert.equal(summary.events.find(e=>e.id==="long").state,"running");
 assert.equal(summary.events.find(e=>e.id==="other").state,"running");
 assert.equal(summary.events.find(e=>e.id==="expired-long").state,"unknown");
 assert.equal(summary.stats.errors,0);
});

test("heartbeat keeps long inference live, then stops and preserves terminal timestamp",async t=>{
 const {env,sqlite}=fixture();
 t.mock.timers.enable({apis:["setInterval","Date"],now:Date.now()});
 let release,entered;
 const gate=new Promise(r=>release=r),inFlight=new Promise(r=>entered=r);
 const started=Date.now();
 let sent=0;
 const run=monitoredMcp(req("gemini_ask"),env,async()=>{
  sent++;entered();await gate;
  return Response.json({candidates:[{content:{parts:[{text:"ok"}]}}]});
 });
 try{
  await inFlight;
  for(let i=0;i<15;i++){t.mock.timers.tick(30000);await Promise.resolve();await Promise.resolve();await Promise.resolve();}
  const live=await(await snap(env,"owner","live")).json();
  assert.equal(sent,1);assert.equal(live.activeEvents[0].state,"running");assert.equal(live.activeEvents[0].started_at,started);
  assert.ok(live.activeEvents[0].updated_at>started+120000);
 }finally{release();await run}
 const finished=sqlite.prepare("SELECT state,updated_at FROM mcp_invocations").get();
 assert.equal(finished.state,"success");
 t.mock.timers.tick(300000);await Promise.resolve();
 assert.deepEqual(sqlite.prepare("SELECT state,updated_at FROM mcp_invocations").get(),finished);
});

test("client cancellation after dispatch retains budget, does not invent health failure, replay or usage",async()=>{
 const {env,sqlite}=fixture(),controller=new AbortController();
 const request=new Request(req("gemini_ask"),{signal:controller.signal});
 let entered;const started=new Promise(r=>entered=r);let calls=0;
 const run=monitoredMcp(request,env,async(url,init)=>{
  calls++;entered();
  return new Promise((resolve,reject)=>init.signal.addEventListener("abort",()=>reject(init.signal.reason),{once:true}));
 });
 await started;controller.abort();await run;
 const events=(await(await snap(env)).json()).events;
 assert.equal(calls,1);assert.equal(events[0].state,"unknown");assert.equal(events[0].error_code,"CLIENT_CANCELLED_UNKNOWN");
 assert.equal(events[0].input_tokens,null);assert.equal(events[0].cost_usd,null);
 assert.equal(sqlite.prepare("SELECT count(*) AS n FROM route_health").get().n,0);
 const reservation=sqlite.prepare("SELECT calls,accounted_tokens FROM route_daily_usage WHERE route_id='gemini'").get();
 assert.equal(reservation.calls,1);assert.ok(reservation.accounted_tokens>0);
});

test("actual admin probe is owner-scoped and separately labeled, with no invented usage or successful conversation",async()=>{
 const {env,sqlite}=fixture();let n=0;
 const model="anthropic/claude-sonnet-5.6",url="https://api.tacklekey.com/v1/chat/completions";
 const run=async fetcher=>{await fetcher(url,{method:"POST"});return {answer:"PRIVATE_SYNTHETIC_ANSWER",usage:{inputTokens:12,outputTokens:4,costUSD:null}}};
 const result=await monitoredProviderProbe(env,{owner:"owner",provider:"tacklekey",routeId:"claude_sonnet_56",fetcher:async()=>{n++;return new Response(null,{status:200})},run,verify:()=>"verified"});
 assert.equal(result.answer,"PRIVATE_SYNTHETIC_ANSWER");
 const failed=await monitoredProviderProbe(env,{owner:"owner",provider:"tacklekey",routeId:"claude_sonnet_56",fetcher:async()=>{n++;throw Error("PRIVATE_NETWORK")},run:async fetcher=>{try{await fetcher(url,{method:"POST"})}catch{}return {error:"TackleKey 网络连接异常 SOLAR_DIAGNOSTIC=NETWORK"}},verify:()=>"unknown"});
 assert.match(failed.error,/NETWORK/);assert.equal(n,2);
 const snapshot=await(await snap(env)).json();
 assert.equal(snapshot.stats.calls,2);assert.equal(snapshot.stats.success,1);assert.equal(snapshot.stats.errors,0);
 const success=snapshot.events.find(x=>x.state==="success"),unknown=snapshot.events.find(x=>x.state==="unknown");
 assert.equal(success.tool,"claude_sonnet_56_probe");assert.equal(success.model,model);assert.equal(success.provider,"TackleKey");assert.equal(success.client_family,"admin_probe");
 assert.equal(success.input_tokens,12);assert.equal(success.output_tokens,4);assert.equal(success.cost_usd,null);
 assert.equal(unknown.client_family,"admin_probe");assert.equal(unknown.error_code,"PROBE_OUTCOME_UNKNOWN");assert.equal(unknown.input_tokens,null);assert.equal(unknown.output_tokens,null);assert.equal(unknown.cost_usd,null);
 assert.ok(!snapshot.latest.some(e=>e.tool==="claude_sonnet_56_ask"));
 assert.equal((await(await snap(env,"other-owner")).json()).events.length,0);
 assert.doesNotMatch(JSON.stringify(sqlite.prepare("SELECT * FROM mcp_invocations").all()),/PRIVATE_SYNTHETIC_ANSWER|PRIVATE_NETWORK/);
});

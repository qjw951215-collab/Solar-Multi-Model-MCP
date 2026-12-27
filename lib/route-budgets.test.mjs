import {test} from "node:test";
import assert from "node:assert/strict";
import {createDB} from "./sqlite.mjs";
import {routes} from "./config-schema.mjs";
import {defaultsFor,reservedTokens,readRouteBudgets,reserveBudget,settleBudget,updateRouteBudget} from "./route-budgets.mjs";
import {monitoredMcp} from "./mcp-monitor.mjs";
function fixture(t,extra={}){
 const {DB,close}=createDB(":memory:");t.after(close);
 const env={DB,GEMINI_API_KEY:"test-not-real-key",GEMINI_FREE_TIER_CONFIRMED:"true",MCP_ENABLED_TIERS:"all",...extra};
 const call=async(name,args,fetcher=()=>{throw Error("unexpected network")})=>(await monitoredMcp(new Request("https://test.invalid/mcp",{method:"POST",headers:{"x-solar-verified-owner":"test"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args}})}),env,fetcher)).json();
 return {DB,env,call};
}
const good=()=>Response.json({candidates:[{content:{parts:[{text:"private mock answer"}]}}],usageMetadata:{promptTokenCount:12,candidatesTokenCount:7}});
test("daily defaults are conservative local budgets; all 40 routes and reset at UTC midnight",async t=>{
 const {DB}=fixture(t);assert.deepEqual(defaultsFor(routes.gemini),{maxCalls:20,maxTokens:50000});assert.deepEqual(defaultsFor(routes.deepseek),{maxCalls:10,maxTokens:30000});assert.deepEqual(defaultsFor(routes.doubao),{maxCalls:5,maxTokens:20000});
 const now=Date.parse("2026-12-27T23:59:59Z");const ticket=await reserveBudget(DB,routes.gemini,"hello",{},now);assert.equal(ticket.day,"2026-12-27");assert.equal((await readRouteBudgets(DB,now)).gemini.calls,1);
 assert.equal((await readRouteBudgets(DB,now+2000)).gemini.calls,0);assert.equal(Object.keys(await readRouteBudgets(DB,now)).length,40);
});
test("atomic request reservations cannot overshoot concurrently; budget increase does not reset used count",async t=>{
 const {DB,env}=fixture(t);await updateRouteBudget(env,{route_id:"gemini",max_calls:1,max_tokens:10000});
 const tickets=await Promise.all(Array.from({length:5},()=>reserveBudget(DB,routes.gemini,"hello",env)));
 assert.equal(tickets.filter(Boolean).length,1);assert.equal((await readRouteBudgets(DB)).gemini.calls,1);
 await updateRouteBudget(env,{route_id:"gemini",max_calls:2,max_tokens:10000});assert.equal((await readRouteBudgets(DB)).gemini.calls,1);
 assert.ok(await reserveBudget(DB,routes.gemini,"hello",env));assert.equal(await reserveBudget(DB,routes.gemini,"hello",env),null);
});
test("token budget admits conservative reservation only; accurate known usage settles, unknown remains charged",async t=>{
 const {DB,env}=fixture(t),prompt="测试文本",estimate=reservedTokens(routes.gemini,prompt,env);
 await updateRouteBudget(env,{route_id:"gemini",max_calls:20,max_tokens:estimate-1});assert.equal(await reserveBudget(DB,routes.gemini,prompt,env),null);
 await updateRouteBudget(env,{route_id:"gemini",max_calls:20,max_tokens:estimate*2});
 let ticket=await reserveBudget(DB,routes.gemini,prompt,env);assert.equal(ticket.tokens,estimate);
 await settleBudget(DB,ticket,true,{inputTokens:11,outputTokens:8});assert.equal((await readRouteBudgets(DB)).gemini.tokens,19);
 ticket=await reserveBudget(DB,routes.gemini,prompt,env);await settleBudget(DB,ticket,true,{});assert.equal((await readRouteBudgets(DB)).gemini.tokens,19+estimate);
 const before=(await readRouteBudgets(DB)).gemini;ticket=await reserveBudget(DB,routes.deepseek,prompt,env);await settleBudget(DB,ticket,false,null);assert.equal((await readRouteBudgets(DB)).deepseek.calls,0);assert.equal((await readRouteBudgets(DB)).deepseek.tokens,0);assert.equal((await readRouteBudgets(DB)).gemini.tokens,before.tokens);
});
test("ask_model call cap and token cap block before any external request; only metadata is stored",async t=>{
 const {env,call,DB}=fixture(t);await updateRouteBudget(env,{route_id:"gemini",max_calls:1,max_tokens:5000});let n=0;
 const f=()=>{n++;return good()};const args={model:"gemini",prompt:"never store user prompt"};
 assert.equal((await call("ask_model",args,f)).result.isError,undefined);
 const blocked=await call("ask_model",args,f);assert.equal(blocked.result.isError,true);assert.match(blocked.result.content[0].text,/budget_exhausted/);assert.equal(n,1);
 const statuses=JSON.parse((await call("models_status",{include_disabled:true})).result.content[0].text);assert.equal(statuses.gemini.state,"budget_exhausted");assert.equal(statuses.gemini.budget.tokens,19);
 const raw=JSON.stringify(await DB.prepare("SELECT * FROM route_daily_usage").bind().all());assert.ok(!raw.includes(args.prompt));assert.ok(!raw.includes("private mock answer"));assert.ok(!raw.includes(env.GEMINI_API_KEY));
});
test("cross_check never selects exhausted route and rejects explicit exhausted target",async t=>{
 const {env,call}=fixture(t,{GROQ_API_KEY:"test-fake-groq-123",GROQ_FREE_TIER_CONFIRMED:"true"});
 await updateRouteBudget(env,{route_id:"gemini",max_calls:2,max_tokens:1});let n=0;
 const res=await call("cross_check",{prompt:"test",targets:["gemini","qwen_38"]},()=>{n++;return good()});
 assert.equal(res.error.code,-32602);assert.equal(n,0);
});
test("budget precheck does not charge a route when a free provider preflight blocks",async t=>{
 const {env,call,DB}=fixture(t,{OPENROUTER_API_KEY:"test-or-key-123456",OPENROUTER_EXPANDED_FREE_CONFIRMED:"true"});
 let n=0;const res=await call("ask_model",{model:"glm_53",prompt:"test"},()=>{n++;return Response.json({data:{limit:1,limit_remaining:1}})});
 assert.equal(res.result.isError,true);assert.equal(n,1);assert.equal((await readRouteBudgets(DB)).glm_53.calls,0);
});
